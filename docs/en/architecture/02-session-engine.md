# 02 · Session engine

The engine is in [`src/run/engine.mjs`](../../../engine/src/run/engine.mjs). A **session** (in the code: *run* or
*corrida*) is the execution of an order by a team. It runs as its own internal runner process, separate from the
panel: if the panel or opensoma closes, the session continues.

## Input

The person gives the order in the app (Sessions → New session, the Office or the phone). The panel
(`panel/src/lib/fs/runs-fs.ts → startRun`) launches the internal runner with:

```
engine/bin/opensoma.mjs run "Agregá el alta de usuarios"
```

and passes the rest through the environment: `OPENSOMA_RUN_ID`, `OPENSOMA_RUN_TEAM` (which installed team works),
`OPENSOMA_RUN_FROM` (the session it starts from), `OPENSOMA_RUN_SPEC` (the specification: Notion link, URL, files or
text) and `OPENSOMA_RUN_PROJECT_TASK` (the task of the project board, the one shared across PCs, that the session
works on: it starts from the latest of the repository's main branch, stays in `state.projectTask` with its spending cap
and, when it ends, marks it as done; see `project-task.mjs` and [18](18-multi-office-proposal.md)). The runner also
accepts `--equipo`, `--desde` and `--spec` (the tests use them); the person never types it.

- Without a team, the default one works (`team.yaml`). It is stored in `state.team`; everything that later loads that
  session's team (reviews, chat with a role, observability) uses `loadTeam(projectRoot, state.team)`.
- [`src/runner/run.mjs`](../../../engine/src/runner/run.mjs) does the *preflight* (valid team, the project data its packs
  ask for, an available tool for each role, the Ollama models, the integrations' keys and accesses, and it compiles the
  team) and calls `createEngine(projectRoot).start(order, opts)`. What was unsaved in the folder does not stop it: it
  is saved as the session's starting point.

`createEngine(projectRoot, deps)` receives injectable dependencies (`runStep`, `createBoard`, `runVerify`, `log`, and
also `availableTools`, `sleep`, `readPreferences`, `pullRequestReview`, `onEvent`): the tests replace `runStep` with a
fake one and that way test the whole flow without real tools.

## How the work is ordered: `planTeam(team)`

From each role's `stage` and `flow`, `planTeam` builds. The rule: **every agent that does not plan works with the
tasks planning assigns to it on the board** (`role:<id>`); its stage says when. There is no "receives tasks" flag:
the stage is enough.

| Field | What it is |
|-------|--------|
| `runLevel` | Roles that work once per session, before the tasks (analyst, architect, tech lead…), in the flow's topological order |
| `taskProducer` | The `runLevel` one that produces `tasks` (creates the tasks on the board) |
| `taskRoles` | The "Per task" ones (`stage: task`, or reachable through the flow in an old team without stages): each one does the tasks assigned to it. First those that start them, then the `chained` |
| `chained` | Those that receive another stage mate's work (`a -> b` without a condition): each task `a` finishes goes through them (review, test…) and they can send it back to whoever did it |
| `pipeline` | The set of `taskRoles` |
| `assignable` | Whom planning assigns tasks to: `taskRoles` + `close` + `publish` |
| `close` | Closing roles (`stage: close`): documentation, final integration |
| `publish` | Delivery (`stage: publish`): at the end, with everything verified (open a PR, send a brief) |
| `askable(id)` | Whom each role can ask: any other member of the team (not configured; an old `consult:` is ignored). The agent chooses: in its step it sees each teammate with what it does, its stage and whether it already worked on that task or in the session (`roleTurn`) |

> A delivery **through git** (publish the branch, open or review a PR: what the role produces or its description says
> so, `needsGit`) in a project **without git** (`versioning: carpeta`) is not launched: it stays as "does not apply" in
> its task and in the activity (`delivery_skipped`). The other deliveries (send a brief, publish a campaign) run the
> same.
>
> **Before a delivery through git, the latest of the main branch is merged in** (`syncWithBase`): while the session
> was working, other sessions or other PCs of the project may have delivered things that touch the same files.
> opensoma fetches the remote (`freshBase`) and, if the session's branch does not have the latest of `origin/main`,
> merges it into the integrated folder. If conflicts remain, the tasks' dev resolves them (`baseConflictPrompt`, step
> `entrega-base-<role>`, event `base_synced`), opensoma closes the merge and the final verification runs again with
> everything together. That way the pull request does not reach the person with conflicts. It happened in
> wa-banking-channel: PR #3 (P-6) clashed with what P-2 and P-3 had already delivered (`scripts/verify_java.py` and
> `specs/fuentes/origen.md`, created by both sessions). Without a remote, without network or with the branch up to
> date, it is delivered as is. It is repeated on every round of the delivery.

## The cycle

![How a session runs](diagrams/session.png)

*(Editable: [`diagrams/session.drawio`](diagrams/session.drawio), opens with draw.io.)*

```
newRun  ─▶  runLevel (planning)  ─▶  board with tasks  ─▶  per task (in parallel up to limits.max_parallel):
                                                          dev ─▶ tester ─▶ reviewer ─▶ (changes_requested ↺ dev)
                                                          ─▶ integrate + verify
        ─▶  close  ─▶  final verification (verify) + report  ─▶  publish
```

- **The project's verification runs as soon as whoever did the task hands it in** (`trialVerify`), before passing it
  to whoever tests or reviews: holding the integration lock, it joins the task's branch with what is already
  integrated, runs `verify:` and undoes the join (the real integration is still at the end, with everything
  approved). If it fails, the task goes back to whoever did it with the error (the same path as a verification that
  fails on integration: `verify:<role>` in `task.attempts`), without anyone else spending a step. If it passes, it is
  kept in `task.trial` (`sha`, `base`, `ok`, `clean`): whoever tests or reviews reads in their assignment that the
  verification **already ran and passed** on that same work (they do not return it because it cannot be run in their
  environment), and on integration it is not repeated if nobody touched the task and nothing was integrated since
  (and the verification regenerated no files). If the branch cannot be joined, it is not tried: the conflict is
  solved on integration, as always. Before, the verification only ran at the end: in Aurora the dev and the tester
  used a tool that on that PC could not start the tests, the dev handed in without having run them and the tester
  returned it (22 of its 26 returns said so).
- **A return does not repeat the whole path** (`skips` and `advance` in `taskPipeline`). When someone on the path
  approves a task, how it was at that point is recorded (`task.approved[role]`, a commit). If someone else returns it
  later and whoever did it fixes it, those who had already approved it **do not review it again** as long as what
  changed since their approval is small (`SMALL_FIX_LINES`, 200 lines added plus removed, counted per file with
  `changedByFile`): whoever returned it looks at it, and it goes on to those who have not seen it yet. That count
  **leaves out the files a program writes**: the ones verification regenerates (`state.regenerated`) and the ones
  with the exact versions of the dependencies (`writtenByAProgram`: `*-lock.*`, `*.lock`, `*.sum`), where a two-line
  fix moves hundreds of lines. They do not review it again either if the fix is bigger (up to `ASKED_FIX_LINES`, 600)
  but **everything it touched is in the files named by whoever returned it** (`namesFile` on their request). If the
  fix touched something nobody asked for, or rewrote the file, they do see it again, but they get **only what changed
  since their approval** («Lo que cambió desde que la aprobaste», `task.recheck`), not the whole task. And whoever
  returned it is told they are the one looking at the fix: besides their request, they have to say if it broke
  something that was fine. Whoever returned it gets **only what changed since their return** («Lo que
  cambió desde tu devolución», `task.verifySince`), also if it writes (the tester), instead of the task's whole
  change. The project's verification still runs on integration. In Aurora 59% of a session's usage came after a
  return: the code reviewer returned a task, the dev fixed it and the tester, who had already approved it, tested it
  all over again and opened another round.
- **Reviewers only when needed** (`when_needed: true` on the role). Whoever hands out the tasks is asked to mark, on
  each one, which of those reviewers have to look at it, with `revisa:<role>` labels (or `revisa:nadie`); the task
  keeps the marks (`reviewMarks` → `task.reviewBy`) and the path skips a reviewer that is not marked. A task with
  **no** `revisa:` label is reviewed by everyone, as always: nobody goes unreviewed because whoever planned forgot.
  It does not apply to requests with their own route (there the route already says who takes part). In Aurora,
  security reviewed all 26 tasks of a session (46 million tokens) and returned 3.
- **Whoever has no tasks asks for them.** When whoever hands out the work (`taskProducer`) finishes, the engine looks at
  the board: if an `assignable` agent that is not `chained` has no task of its own, it asks whoever hands out the work
  once (`missingTasksText`, `tasks_requested` event), who creates them or explains why that one has nothing to do. If it
  still has none, a Closing or Delivery agent works with its step's task (`ensureCloseTask`); if planning left it
  several, it reads them all in its step and they are done together (`stageTaskText`, `finishOtherStageTasks`).
- `advance(state)` decides the next step according to the saved state: the engine is **resumable** (if the process
  dies, `state.json` is enough to continue; see `run-recovery.test.mjs`).
- `taskPipeline` takes each task through its chain; `arbitrate` settles it when the reviewer and the dev do not agree.
- `gates: [{ after: <role> }]` stops the session after that role until the person approves (`waitGate`). If the role is
  one of those that work per task (a reviewer, a dev), it does not stop on each task: it stops only once. With closing
  roles, when the tasks end and before the closing (`tasks:<role>`); without closing, with everything finished and
  before the delivery (`final`). The message says which role asked for it and, if there are delivery roles (publish,
  send), that what is missing is the delivery: the person approves so it goes out.
- A task's rounds are counted **per pair** (who returns → to whom, `task.returns`), and the tech lead decides once
  per pair (`task.arbitratedBy`): in a chain tester → reviewer → security, each has its own. Before, they were all
  counted together against whoever did the task: in Aurora the tester returned three times, the tech lead decided,
  and the code reviewer's first return already went to the person.
- **No agreement, in order and once each**: after the rounds the tech lead decides and there is a round with that
  decision; if there is still no agreement the person decides (`task.personDecided`) and there is another round with
  theirs; if the reviewer returns again, **nobody is asked again**: the task goes on along its path with what is
  pending written on the task. Before, after the person's answer, every new return asked the same thing again
  without end (it happened in Aurora with the code reviewer).
- `limits`: `max_attempts_per_task` (3), `max_parallel` (3), `max_steps` (150), `max_tokens` (no cap), `review_other_tool`
  (false), `idle_minutes` (10), `step_minutes`, `ask_person` (true). `max_cost_usd` is still accepted but not used: with the plans, the cost the tools report is not
  paid.

## A step: `step(state, {role, cwd, prompt, …})`

1. Checks the caps: the spending or token one a person put on the project front the session works on
   (`state.projectTask.budgetUsd` / `budgetTokens`, if there is one) the step cap (`limits.max_steps`) and the team's usage cap (`limits.max_tokens`, in tokens: it also applies with a
   single PC). Any of the three stops the session, which is resumed by raising it.
2. Chooses the tool: `toolChain(team, role)` = the role's + the fallback ones (`fallback:` or `FAILOVER_ORDER`),
   filtered by installed and without a current usage limit (`exhaustedTools()`). With `limits.review_other_tool`,
   whoever reviews a task does not use the tool of whoever did it: the author's (`authorTool`: the last good step of
   the task's owner) goes to the end of the chain. If no other one is installed or has usage left, it reviews with
   the same one. In Aurora the dev and the tester both ran on Codex, which on that PC could not start the tests: 22
   of the tester's 26 returns said so.
3. Builds the folder `.opensoma/runs/<id>/steps/NNN-<label>/` (the label is the role in planning; `<task>-<role>`,
   `cierre-<role>`, `entrega-<role>`… in the rest) with `prompt.md` (from
   [`prompts.mjs`](../../../engine/src/run/prompts.mjs)).
4. Calls the adapter's `runStep(step)` (see [04](04-tool-adapters.md)) with `onActivity` for the live view; the activity
   goes to `events.jsonl` (filtered by `activity-filter.mjs`: "I am going to read the prompt…" is not shown).
5. With the result:
   - `detectUsageLimit(res)` → marks the tool (or the model) exhausted until its reset time and **continues with the
     next one in the chain** (`failover: auto`) or waits (`failover: off`).
   - `detectAuthFailure(res)` → marks "no session" and tries another one.
   - `idle` (hung without activity) → cuts it and tries another one.
   - `detectConfigFailure(res)` (nonexistent model, without tools, invalid request) → does not retry: continues with
     another one. OpenCode and Kilo hide the cause in "Unexpected server error … ref": they run with `--print-logs` and
     `runners.mjs → opencodeCause` reads it from that line.
   - Failure without a known cause → retries once with the same one; if it repeats, continues with another one.
   - **Rescue** (`rescue` inside `step`): if the role's chain runs out of options, it adds the tools that have been
     working well in the session, with the model they worked with (each step stores its `model`), and if none worked,
     the installed ones in fallback order. Event `tool_rescue`. Detail in [14](14-failures-and-recovery.md).
   - Momentary limit of the provider → waits and retries with the same one (up to 2 times) before moving to another.
     If all of them are out of usage and there is no rescue, it waits for the first one to renew (`waiting_limit`).
   - Sandbox (Codex): if it did not let it use Docker, that role continues without a sandbox and the step is repeated;
     if the agent stopped because of the sandbox, another tool of the role that does not have one continues
     (`tool_failed`).
   - Local model (Ollama) that fails or does not close with `RESULTADO` → the role's fallback tool continues, if it has
     one (`local_escalated`).
   - If the person changed a role's tool or model while the session is running, its next step already goes with the
     new one.
6. Records `step_finished` with cost, credits, tokens and duration. Afterwards, if the role can write
   (`access: write`), its work is saved in the workspace (one commit per step).

What the agent receives in `prompt.md` (`prompts.mjs`): the order, the specification (and the **index of its sections**
with line ranges if the task names `specs/…`), its task, what is already known about the project (`project.yaml` + the
memory), the task's changes, "Qué toca este cambio" (What this change touches: impact, capped) and, for whoever reviews
or tests, how to do it without exploring (map, `buscar`, `donde_se_usa`). Detail in [06](06-board-specs-mcp.md).

Also, without anyone having to configure it in the team:

- **Planning** (`earlierBlock`): each role receives what the session's earlier ones left, their final answer
  (`state.planNotes[role]`, without `RESULTADO`/`PARA`, up to 2,000 characters; `handoff` saves it when the step ends)
  and the files they wrote (`sessionChanges`: `changedSince(startSha)` without `.opensoma/`). Before, H9's tech-lead
  looked for the architect's work in its step's raw log (`.opensoma/runs/…/output.log`), ~50 thousand tokens each
  time.
- **Returning in planning**: a planning role with a way back to an earlier one (in the Scrum team,
  `scrum-master -> product-owner: { when: changes_requested }`) returns the work to it: that role fixes it with the
  return as `feedback`, and planning goes on from there, going again through the ones that follow
  (`state.planReturns`). Whoever fixes it gets the **whole** request (`returnRequest`), not its last lines. And whoever returned it comes back with their own request and the reply of whoever fixed it (`state.planAsked`), to check it point by point in the files, as with tasks: before, they came back with nothing and it was enough for the other to say "applied". This is the rule for everything one agent says and another needs (a change request, the reply of whoever fixed it, what the decider sees when there is no agreement, what a planning role leaves to the next one): it goes through `said` (`prompts.mjs`), which keeps it whole up to 12,000 characters and, if longer, keeps the beginning and the end and says how much of the middle it skipped. The tests check it with long returns, as real agents write them (`realReturn` in `run-reviews.test.mjs`). Up to 3 rounds per pair of roles (`MAX_PLAN_RETURNS`). On the fourth, if the reviewer can write
  (`access: write`), there is **one last round**: whoever did it fixes it once more, told that it is the last
  (`state.planLast`); if changes are asked again after that, planning goes on and what is pending reaches the next
  role. The reviewer does not fix someone else's work. Only if the reviewer cannot write does the person decide. It
  happened in Aurora: the analyst returned the backlog to the Product Owner three times, each with new
  dependencies, and the session ended up asking the person something
  an agent could fix. Before, the condition was offered but not followed: the reviewer, to get someone to fix things,
  asked questions, and whoever answers a question does not modify files, so it kept asking until it was blocked. That
  is why a role with a way back is told, next to the questions, that a question is only for asking.
  **It also works without the written way back** (`implicitPlanBack`): a planning role with no return in its flow can
  hand the work back to any of those who planned before it, with `RESULTADO: changes_requested` and a `PARA: <role>`
  line (without `PARA`, it goes to the previous one). So a team whose `team.yaml` lost that path (it happened in
  Aurora with the scrum team, when saving it from the app) does not end up asking the person to apply the changes.
- **Closing** (`changedBlock` in `closePrompt`): the list of files created or changed in the session, to work on that
  and not go through the whole project (wa-banking-channel's documenter spent ~4.5 M tokens per step). Without git
  (teams in a folder) the list is not there and the step continues as before.
- **Closing hands work back too** (`closeReturnTargets`, `closeBack`, `closeReturnBlock` in `closePrompt`): a closing
  role that, while doing its part, finds something wrong in the integrated work (whoever documents sees that a response
  is not the one the specification asks for) ends with `RESULTADO: changes_requested` and a `PARA: <role>` line.
  Whoever did it fixes it on the integrated work (`deliveryFixPrompt` with `close`, step `cierre-correccion-<role>`,
  commit `<role>: cambios pedidos por <closing role>`) and the same closing role **does its part again**, with what it
  asked for and what it was answered. Before, closing had no way back: it could only mention it in its answer and the
  session delivered anyway. **Who it can hand work back to** is not configured: those who write and worked before it
  (the ones doing the tasks and the closing roles already done); without `PARA`, whoever does the tasks. If the team
  wrote its own paths (`documentador -> dev: { when: changes_requested }`), those apply. It does not depend on which
  roles the team has or on its trade. The final verification runs after closing, as always, on the fixed work. The
  rounds are kept in `state.closeReturns` and `state.closeHistory`.

## Not getting stuck: escalate, decide and solve on its own

Before blocking a task or the delivery, the engine tries what an experienced team would do:

- **Escalate to a more capable tool** (`strongerRole`, `escalate`): if a role cannot solve the conflicts when
  integrating, pass the verification or what a reviewer sends back, the last round is done by the most capable tool
  **in its own chain** (`STRENGTH`: Claude Code > Codex > Cursor > Copilot > OpenCode > Kiro), among the installed and
  signed-in ones. Event `escalated`.
- **Stuck delivery** (the PR's reviewer keeps asking for changes): first the most capable tool of whoever fixes it
  corrects it; if it still insists, **the tech lead decides** (`deliveryDecision`, `deliveryArbitrationPrompt`): if
  what is pending is not essential, it is delivered and noted as an improvement; if it is, it stops with its list.
- **Stuck closing** (a closing role keeps asking for changes): same as in delivery. Past the team's rounds
  (`max_attempts_per_task`), one more with the most capable tool of whoever fixes it; if it still insists, **whoever
  built the tasks decides** (`deliveryDecision` with `where: "el cierre"`): if what is pending is not essential, closing
  goes on and it is noted in the task; if it is, it stops with its list.
- **Review threads that get closed**: when the PR's reviewer asked for changes and someone fixed them, the delivery is
  repeated with what it asked for and what the fixer answered (`state.deliveryHistory[].reply/by`,
  `deliveryThreadsBlock` in `prompts.mjs`): whoever publishes answers in each thread what was changed
  (`addPullRequestReviewThreadReply`) and whoever reviews closes the ones it checks as fixed (`resolveReviewThread`).
  What does not block goes to the board as a task with `pendiente` and `run:<id>` (without `role:`, so the engine does
  not take it in this session).
- **Handle the review of already open PRs** (`pr-review.mjs`): if the order names PRs ("Resolver los comentarios de
  revisión de los PR #2, #3 y #4", `referencedPullRequests`), when starting it reads with `gh` the last review that
  asked for changes and the unresolved threads of each one (`pullRequestReview`), saves them in
  `.opensoma/runs/<id>/revision-prs.md` (`state.prReview`, event `pr_review_loaded`) and adds them to the
  specification: complete for whoever plans (one task per point, with the thread's id) and only the path in the tasks'
  steps. On delivery those threads are answered and closed. It happened in wa-banking-channel: the PRs of H0–H3 stayed
  with "CAMBIOS REQUERIDOS" (changes required) without anyone working on them again, and those of H8/H9, fixed, with
  the threads open.
- **Conflicts in files the verification regenerates** (e.g. a generated `openapi.json`): `saveRegenerated` remembers
  them (`state.regenerated`) and `mergeBranch`/`mergeForResolution` resolve them on their own keeping the integrated
  version; the verification generates them again. Event `integration_autoresolved`.
- **Git without silly limits**: `git()` reads outputs up to 512 MB (before, a `status` with thousands of files blew up
  with `ENOBUFS`), and `ensureRunExcludes` writes in `.git/info/exclude` the build outputs and the dependency caches
  (`.m2-local`, `node_modules`, `target`…) so they never get into a session's commits.
- **Slow tools**: a step has a time cap (`limits.step_minutes`; otherwise, 30 min) and is considered hung after
  `limits.idle_minutes` (10) without any output. A tool that reaches the cap **while it was working** (not hung)
  continues **once in its same conversation**, with a whole new cap and only the request to go on where it stopped
  (it reads nothing again) **and where its time went**: what it waited on the most, taken from the step's activity
  (`timeSpent` in `prompts.mjs`: each thing lasts until the next one, repeats are added up, and only what took two
  minutes or more and at least 15 % of the step is listed), with the request not to repeat it the same way if it is
  not the task's work. The assignment of every task also says the step has a cap and that what goes around the work
  (evidence, checks) takes the short path, once; if the tool cannot resume conversations, or reaches the cap again, what follows
  applies. In both
  cases the step continues **right away** with the role's next tool, without retrying the slow one, and that tool stays
  at the end of the role's chain for the rest of the session (`state.slowTools`). Events `tool_slow` and `tool_idle`.
  `OPENSOMA_STEP_MS` and `OPENSOMA_IDLE_MS` override those caps (in milliseconds).
- **Console guard** (Windows, [`console-guard.mjs`](../../../engine/src/run/console-guard.mjs)): if a step starts
  opening console windows (more than 3 new ones), it is cut right away, those windows are closed and the step
  continues with the role's next tool (like a hung tool). The step's log and the `console_storm` event say which
  programs it was running. `OPENSOMA_GUARDIAN_CONSOLAS=0` turns it off.
- **Odd usage:** when each step ends, `consumption-alerts.mjs` checks its usage and leaves a `consumption_alert` event if
  there was a giant output or if the task or the session are already 3 times above what the team usually spends. It
  stops nothing: it warns (see [10](10-observability.md)).

## The agents' answer protocol

Each prompt ends asking for a result line. The engine takes the **last** one (`prompts.mjs → parseResult`):

| Line | It means |
|-------|-----------|
| `RESULTADO: ok` | I finished |
| `RESULTADO: <condition>` | One of the `when:` conditions of the role's outgoing paths (e.g. `changes_requested`, `aprobado`) |
| `RESULTADO: pregunta` + `PARA: <role>` | I need a definition from another role: the engine asks it and comes back with the answer |
| `RESULTADO: pregunta` + `PARA: persona` | Question to the person: that part waits (the rest continues). See `questions.mjs` |
| `RESULTADO: bloqueado` | Nobody in the team can solve it: the task stays blocked with the reason |
| `RESULTADO: nada_pendiente` | Only whoever creates the tasks: everything the order asks for is already done; the session ends without pending work |

**The project's data comes from the specification** (`projectFactsBlock` in `prompts.mjs`). Every planning step, of
whatever team, receives the same instruction: what belongs to the project (names, where each thing goes, conventions,
rules, what it connects to, the order) comes from the order, the specification and what is already in the folder; the
names and examples in rules and skills are not project data. What is missing is asked of the person there, all at
once and before the team executes, and the answer is written down in that role's delivery. It does not depend on each
pack saying so: it holds the same for a software, design or content team.

## One session at a time and chained sessions

Explanation for the person: [features/chained-sessions.md](../features/chained-sessions.md).

- **One at a time** (`activeRun`, `assertNoOtherActiveRun`): all the sessions use the same folder, each on its branch.
  `newRun`, `resume`, `approve` and `reject` stop if another session is `running` with its process alive or
  `waiting_approval`. The panel does the same check before launching the internal runner (409) and, when sending
  comments to a session with another one working, it does not resume it (`otherWorking`). It also stops (409) if
  another session was just launched and has not written its state yet (`startingRun`).
- **Chained** (`start(order, { from })`, the panel passes it in `OPENSOMA_RUN_FROM`): that session's branch is checked
  out and it starts from there (`baseBranch`). Without `from`, if the folder was left on a session's `feature/<id>`,
  that one is taken (before, it happened without saying so).
- `state.continuesFrom` = `{ id, order, team, status, branch, report }` (`report`: the earlier one's `ENTREGA.md`).
  The planning roles receive it in `runLevelPrompt` (`previousBlock`). The `run_started` event carries
  `continuesFrom`.

## Dispatcher (the person's requests)

Modules: [`src/run/dispatch.mjs`](../../../engine/src/run/dispatch.mjs) (prompt, reading and validating the route, without
effects) and [`src/run/dispatch-suggest.mjs`](../../../engine/src/run/dispatch-suggest.mjs) (suggestion before sending,
from the panel). Explanation for the person: [features/dispatcher.md](../features/dispatcher.md).

A request from the person (`requestChanges`, from Code, Reviewer or phone) does not use the team's fixed chain: it has
its **own route**, the ordered list of roles that take part.

| Label on the board | It means |
|------------------------|-----------|
| `despachar` | No route: the engine decides it before starting the task (`dispatchTask`) |
| `ruta:a>b>c` | Route decided (by the AI or chosen by the person) |
| `ruta-control` | The AI suggested the route and the person accepted it as is: it is checked at the end |

- **Who decides:** the default AI (`readPreferences`, opensoma's home) or, if there is none, the planning role's tool. It
  runs as a read-only step with a virtual "role" `despachador` (`role.virtual` → without `--agent`), with the same
  fallback between tools, budget and logging as any step.
- **What it reads:** only what the team says about itself (description, stage, permissions, flow) and the request
  (`dispatchPrompt`). Nothing specific to software: it is agnostic.
- **What it answers:** `RUTA: {"roles": [...], "motivo": "..."}` (`readDispatch`).
- **Limits** (`validateRoute`): only roles that exist, without repeating, and the first one with `access: write` (whoever
  does the work). If no usable route is left → the usual full route.
- **Route-based run** (`taskPipeline`): the route's order is followed; any role in the route can receive the task (also
  a closing one); the ones that come after the first can send the work back (`taskOutcomes` adds `changes_requested`).
  The integration and `verify:` are done the same. Closing and delivery are repeated afterwards.
- **Check** (`checkRoute`, once): with the route decided by the AI, at the end it is given what really changed
  (`routeCheckPrompt`) and it answers `RUTA: {"agregar": [...]}`; those roles are added at the end of the route.
- **Events:** `dispatch_started`, `dispatch` (`route`, `reason`, `added`). Also `task_phase` (`preparando`,
  `integrando`) so the panel shows opensoma's work without an agent.
- **Previous suggestion** (Code screen): `suggestCodeRoutes` runs `suggestRoute` per file in parallel; the log stays in
  `.opensoma/runs/<id>/despachos/<n>/`. `sendCodeComments(…, { routes })` sends the chosen route.

## Workspace ([`engine/src/run/workspace/`](../../../engine/src/run/workspace/index.mjs))

The engine does not know about git: it asks a provider for operations.

- **git**: each session on its `feature/<id>` branch (`run_branch: true`), one commit per step, parallel tasks in their
  own *worktrees* and merge at the end. What was unsaved when starting is saved on its own as the session's first
  commit (`savePending`); `assertCleanProject` is only required when going back to a session's branch (`ensureOn`:
  resume, approve, continue another one).
- **carpeta** (folder): without git. Own versions by content hash in `.opensoma/versions/` to see what changed and go
  back; the tasks go one at a time.

**Tasks that integrate a branch** (label `integrar:<branch>`, `integrateRef`): before the task's first step, opensoma
fetches the latest (`fetch`) and merges that branch into the session's (`mergeForResolution`). Without conflicts it is
committed and the task starts afterwards (its diff does not drag the whole branch); with conflicts, the role receives
them marked and opensoma closes the merge when saving (`commitAll` with the merge halfway). Event `branch_integrated`.
The release team uses it to gather the open PRs without any agent merging or committing with git.

**Pauses between delivery roles**: a `gates: - after: <delivery role>` stops the session after that role if there are
more (e.g. open the release PR → approval → merge and tag). If afterwards there is a fix, the approval is asked again.
The next role receives that the person already approved (`approvedAfter` in `publishPrompt`): without that, a release's
launcher asked again for "explicit approval" to merge.

**Integration without false blocks.** Each task done in its copy is integrated with a merge in the project's folder:
- If the merge clashes with what another task already integrated (a real conflict), it is sent back to the dev with
  the conflicts marked in its copy (`task.mergeConflict` stores which files).
- If the dev solved it by **joining both versions** (`git.mjs` → `onlyCombined`: without markers, with all the lines
  from both sides and without touching another file), the task goes straight to integration without repeating tester
  or reviewer: each side's work already went through them (event `merge_combined`). Without project verification, only
  for text files (`.md`, `.txt`…); if it did `git add` or commit, or changed something else, full route. Measured in H9:
  three parallel tasks added their section to the same README and each conflict repeated dev, tester and reviewer
  (12 % of the session's input).
- If it is stopped by **unsaved files** in the project's folder ("would be overwritten by merge", `mergeBlockers`), it
  is not the task's problem: the ones that only change line endings are restored (`restoreUnchanged`, same content)
  and the others are saved (`commitFiles`); it retries. If even so it cannot, the task is blocked with an explanation
  for the person, without sending it to the dev.
- After a successful verification the repository files it regenerated are saved (`saveRegenerated`: an
  `openapi.json`, generated code), so they do not stop the next integration.

It is chosen with `versioning: git | carpeta` (otherwise, git when there is a repository with commits).
`workspace: project | worktrees` says whether the team writes in the project's folder or in copies.

## Take control ([`src/run/handoff.mjs`](../../../engine/src/run/handoff.mjs))

A person can **take control** of a running step and give it back:

1. The panel writes `steps/NNN-<label>/control.json` `{ action: "takeover" }`.
2. `runStep` cuts the tool as soon as it knows its session id (`sessionFrom(ev)`) and writes `handoff.json` with the
   equivalent interactive command (`interactiveCommand`: same permissions and MCP).
3. opensoma opens a terminal with that command; the person works.
4. When giving it back (`action: "return"`), the engine resumes the tool's **same session** with a closing message.

Tools that support it: `HANDOFF_TOOLS` (all the current ones).

## Other functions that use the session

| Module | What for |
|--------|----------|
| `review.mjs → requestChanges` | The person asks for changes (from Review, the code editor or the phone): a new task is created for the owner role |
| `revision.mjs` | Lists the session's changed files and their diff |
| `code-review.mjs` | Comments on files from the "Código" (Code) editor → tasks for the team |
| `chat.mjs` | Chat with a role of a session's team. It does not let you write to a role that is on a step of the session (`roleBusy`: the session running and a `step_started` of its own without its `step_finished`). Before answering it checks the login **only of the tool whose turn it is** (`usableTools([tool])`), and the fallback one only if the first fails: checking every installed tool was several seconds per message From the second message on it **resumes the tool's session** (`chat.session`: which tool and its id, returned by `runStep` in `sessionId`) and sends only what is new (`followUpFor`), instead of starting it from scratch with the whole conversation; only with the ones that resume by id (`canResume` in `runners.mjs`, the same ones you can take over). If resuming fails and it is not about quota or the account, it tries once more from scratch with the whole chat. `tool-chat.mjs` (the direct chat with a tool) does the same. |
| `verify.mjs` | Runs `verify:` (e.g. `mvn -q test`) on the integrated project |
| `stopRun`, `deleteRun` | Stop (kills the process tree) and delete a session (optionally its branch) |
| `recovery.mjs` | Why a session stopped and how to unblock it (see [14](14-failures-and-recovery.md)) |
| `project-task.mjs` | The session tied to a task of the project board (the one shared across PCs): it receives it through the environment and marks it as done when it ends |
| `memory/shared.mjs → syncMemory` | In a project shared across PCs, it brings the memory up to date before and after the session |
| `audit.mjs`, `relay.mjs`, `integrate.mjs` | Who did what, publishing a session and bringing it on another PC, joining the fronts' branches (see [18](18-multi-office-proposal.md)) |

## A session's files

```
.opensoma/runs/<id>/
  state.json          complete state (order, team, tasks, steps, cost, status)
  events.jsonl        one event per line: run_started, step_started, activity, step_finished, task_*, gate, …
  ENTREGA.md          final report (what was done, tasks, attempts, verification)
  consultas/          questions to the person and their answers
  cli.log             what the internal runner writes
  launch.json         how it was launched (to retry if it did not get to start)
  roles.json          tool or model changes made only for this session
  chats/<chat>/       chats with the roles (conversacion.json, actividad.jsonl)
  despachos/<n>/      the dispatcher's suggestions before sending a request
  revision-prs.md     what is pending from the review of the PRs the order names
  steps/NNN-<label>/
    prompt.md         what the agent received
    output.log        command + full stdout + stderr of the tool
    control.json / handoff.json   take control
```
