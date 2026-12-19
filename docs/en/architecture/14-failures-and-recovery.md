# 14 · A session's failures and how they are recovered

A session **is never lost**: each step is saved (git or the folder's versions), the state lives in
`.opensoma/runs/<id>/state.json` and it can always be resumed from the last finished step. This document lists
everything that can stop a session, what opensoma does on its own and what the person can do to unblock it.

Everything is **agnostic**: it talks about roles, tasks, verification and delivery. It applies the same to a software
team, a law firm, a marketing agency or any other area.

## What opensoma does on its own (without stopping the session)

| Situation | What it does | Where |
|-----------|----------|-------|
| The tool ran out of plan | Passes the same step to the role's next tool; if they are all exhausted, waits for it to renew | `engine.mjs` → `tool_limit`, `waiting_limit` |
| The provider's momentary limit (a 429, a free model "rate-limited upstream") | Does not wait: that tool (with that model) is out of use for a couple of minutes and the step continues **right away** on the role's next tool or, if none is left, on a rescue one. Only if there is no other does it wait those minutes and retry with the same one | `limits.mjs` → `detectUsageLimit`, `engine.mjs` → `tool_limit` |
| The tool's session expired or never started (e.g. Qwen without `/auth`: "No auth type is selected") | Does not use it again in this session and continues with the fallback, without retrying; the notice says how to sign in (`LOGIN_HINT`, which takes the catalog's `login` for the experimental ones). Only what the tool says about **its own** session counts: another service's credentials error (a push GitHub rejects, `gh` without a session, an MCP, a package registry) does not mark it as expired (`OTHER_SERVICE`). The mark (`~/.opensoma/auth.json`, what Inicio shows as "sin sesión") is cleared when a step of that tool ends well, when its account changes, or when the tool saved credentials after the failure (`signedInSince` in `doctor.mjs`: the person signed in again) | `limits.mjs` → `detectAuthFailure`, `tool_no_session` |
| Hung (without activity), too slow or opening console windows | Cuts it and continues with the fallback; in the role's next steps it goes last | `tool_idle`, `tool_slow`, `console_storm` |
| An error that is not fixed by retrying (model without tools, nonexistent model, permission rejected) | Continues with the fallback without repeating the same error. OpenCode and Kilo hide it in an `"Unexpected server error … ref"`: they run with `--print-logs` and the cause is read from that line (e.g. a free model OpenRouter withdrew) | `limits.mjs` → `detectConfigFailure`, `runners.mjs` → `opencodeCause`, `tool_failed` |
| The tool's failure without a known cause (it crashed, internal error) | Retries once with the same one; if it repeats, continues with the fallback | `engine.mjs` → `tool_failed` |
| The role runs out of tools that work (all failed, without a session, hung or without usage) | **Rescue:** adds the tools that have been working well in this session, with the model they worked with (the most recent first); if none has worked yet, the installed ones in fallback order. Only if none is left does the step fail | `engine.mjs` → `rescue`, `tool_rescue` |
| A local model that does not finish its part | Escalates to the fallback tool | `local_escalated` |
| A reviewer and whoever did the work do not agree | Escalates to a more capable role or arbitrates | `strongerRole`, `deliveryDecision` |
| Whoever builds the tasks says «nothing pending», but the "done" work was written by this same session (e.g. the architect wrote the docker-compose) | It is asked once to create the tasks to test and deliver it: otherwise, the session ended without testing, reviewing or opening the PR | `engine.mjs` (`nothingMadeHere`), `workspace` → `changedSince` |
| Codex finishes "well" but saying its sandbox did not let it use Docker (e.g. "permission denied to the dockerDesktopLinuxEngine pipe") | That role continues without a sandbox (`state.hostAccess`) and the step is repeated once: otherwise, QA skipped everything and the report tested nothing | `engine.mjs` → `DOCKER_SANDBOX_TEXT` |
| Codex reports itself **blocked** because its sandbox did not let it do something (e.g. Maven could not save a new dependency in the person's download folder: "falló al descargar Maven", `AccessDeniedException` in `.m2`) | If the role writes, the step is repeated **without a sandbox** with the same tool (`state.hostAccess`); if it is still blocked, it moves to another tool of the role that does not confine the agent. Before, the task was left blocked with nothing wrong in the work. On Linux and macOS, Codex can also write from the start to the known download folders (`buildCaches` → `--add-dir`); not on Windows, because its sandbox hangs preparing large folders | `engine.mjs` → `SANDBOX_BLOCK_TEXT`, `runners.mjs` → `codexSandboxArgs` |
| A tool **delivered its final answer and the program does not exit** | The step counts: after the tool's final event it is no longer considered hung or out of time; opensoma waits 30 s for it to exit by itself and, if it does not, closes it. It happened in Aurora: Cursor built the backlog in 4 minutes with "RESULTADO: ok", the program stayed open, opensoma waited 30 minutes, called it hung and threw the work away | `FINAL_EVENT` and `exec` in `runners.mjs` |
| A tool **reaches the step time cap while it was working** (not hung) | **It continues itself, once, in its same conversation**, with a whole new cap: it only gets "go on where you stopped" (what it wrote is in the folder). Only if it reaches the cap again, or cannot resume conversations, does the step go to another tool. It happened in Aurora: the architect (Claude Code) was a minute and a half away from finishing six documents; the step went to Codex, which read everything again. Also the unconfigured cap went from 15 to 30 minutes for planning. **And it is told where its time went**, measured on the step's activity, so it does not repeat it if that was not the work: in Aurora the designer reached the cap twice because it built a program to take 21 screenshots and ran it whole four times (more than half of each step was waiting for that); the design tool answered in seconds | `continued` in `step` (`engine.mjs`), `STEP_MINUTES`, `timeCapNudge` and `timeSpent` (`prompts.mjs`) |
| An agent **delivers with "ok" while saying its work was left incomplete** | It does not go to the reviewer: **the same tool goes on, in its same conversation**, up to twice, asked to finish everything in that step. What that tool cannot do from that PC (e.g. open a browser) it reports as "blocked", and another tool continues. It happened in Aurora (TASK-26): the dev (Codex) advanced for two minutes, said "the work was left incomplete" and delivered; the tester returned it for the same thing, four rounds, until it reached the person as a disagreement | `declaresIncomplete` and `unfinished` in `step` (`engine.mjs`) |
| A tool ends with **blocked** with nothing stopping it (it left the work half done: "reading the other cards is pending") | **It is first asked to go on itself**, once, with what it said and a reminder of what a real block is. If the tool can resume its conversation, it goes on there, with everything it already read (if it cannot, it is asked the same from scratch). Only if it reports blocked again does another tool try. It happened in Aurora: Codex read 4 cards out of 30 and stopped after a minute; the step went to Cursor, which started from scratch | `nudged` / `nudge` / `nudgeSession` in `step` (`engine.mjs`) |
| A tool reports itself **blocked** (for whatever reason) | **A "blocked" is not accepted from a single tool**: another tool of the role tries the step (or one that has been working in the session, `rescue`), and the `tool_failed` notice says "se dio por bloqueado; lo intenta otra herramienta". If that one is blocked too, then the task is left blocked: it is something the person has to solve (e.g. Docker turned off). It costs one more step when the block is real | `engine.mjs` → `blockedOn` |
| Conflicts when integrating files that regenerate on their own | Resolves them | `git.mjs` → `resolveRegenerable` |
| A task asks to integrate a branch (`integrar:<branch>`) and it clashes | The role receives the conflicts marked; opensoma closes the merge when saving | `engine.mjs` → `integrateRef`, `branch_integrated` |
| An integration conflict the dev solved by joining both versions | The task is integrated without repeating tester or reviewer | `git.mjs` → `onlyCombined`, `merge_combined` |
| An agent asks something to another role or to the person | Takes the question and comes back with the answer | `RESULTADO: pregunta` |
| Whoever builds the tasks checks and there is nothing to do | It finishes well (`nada_pendiente`); with the specification in Notion, only if it read it | `RESULT_NOTHING` |

## What belongs to the team, the team solves

Before something reaches the person, the team tries to solve it alone. There are two mechanisms (`engine.mjs`):

- **Waiting for another task** (`RESULTADO: espera` + `ESPERA: TASK-…`). A task cannot wait for one that waits for it, directly or through others (`waitTargets`): it is told in the same step that its own goes first and it goes on, without pausing. Also, in the list of the other tasks each assignment marks which ones **come after this one** (`otherTasksBlock`): what belongs to them is not part of this task, and whoever tests or reviews does not return it because something one of those does is not working yet. And each task assignment says the task defines what to do and the agent's instructions how it is delivered (tool, format, evidence): a task that names less does not exempt it, and the reviewer checks against both. The planner is asked that each task can be finished and checked on its own (no criteria that depend on a later task) and to give each agent the work its description says, with the task of whoever defines or designs before that of whoever builds. Each task step sees «Las otras tareas de
  esta sesión» (the other tasks of this session), with their status. If what it is missing is being done by another
  one that has not finished, the agent leaves done what it can and waits for it: the task is paused (`pauseTask`,
  event `task_waiting`), resumed when that one ends with its work already merged in the folder (`resumeAfterWait`,
  event `task_resumed`), and **the same role** continues from where it was. If the awaited one had already finished,
  what was integrated is merged right away and the step goes on. Real case: in wa-banking-channel, the observability
  dev (TASK-4) needed the retries and DLQ that TASK-3 was doing at the same time, and asked the person whether they
  could "integrate the approved implementation".
- **Whoever coordinates decides** (`teamTriage`, `triagePrompt`). When an agent blocks, or asked 4 questions and does
  not move on, whoever coordinates the team (the one that builds the tasks, or the last planning role) looks at it
  first, read-only. It picks one of three (`DECISION: …`): **seguir** (go on: a technical decision, data that is in
  the project, doing what can be done and leaving the rest noted: the agent goes on with that guidance), **esperar**
  (wait) for another task, or **persona** (person), only if nobody on the team can do it (installing a program or
  service, a permission, signing in, a key, a business fact); in that case the question to the person carries what it
  said, already clear. Up to 3 times per agent and task (`MAX_TRIAGES`); with no coordinator, if the blocked one is
  the coordinator, or if its tool did not work, it goes to the person as before.

## What the agents cannot solve, the person solves

**A session does not stop over something the person can solve.** The agents sort things out among themselves
(questions, returns, another tool of the role, rescue); what none of them can do —install a program, give a folder
permissions, sign in to a tool, a piece of data that is nowhere, a decision— **is asked of the person**, and the session
**waits for the answer** (`personUnblocks` in `engine.mjs`). The question arrives like any other: in the panel (the
session → Consultas), in the Office and on the phone. While it waits, the other tasks go on. When the person answers
("I installed it", "use template 3", "leave it like that"), the step is done again with the answer as guidance.

| Before, the session stopped | Now |
|-----------------------------|-----|
| A role answers `RESULTADO: bloqueado` (after another tool of the role also tried) | Whoever coordinates decides first; if it is the person's, they are asked what is needed, with what the agent and the coordinator said |
| No tool of the role could do the step (no session, no quota, not installed) | The person is told what happened; when they answer, all tools are tried again (`state.noSession` is cleared) |
| A role asked others 4 questions and still cannot move on | Whoever coordinates decides first; if it is the person's, they answer the last one (or decide how to go on) and the role can ask again |
| The role asked could not answer (its tool did not work) | The person answers instead |
| In a task, the reviewer returns the work 3 times and there is no agreement | The tech lead decides (once) and there is a round with that decision; if it goes on, the person decides (once) and there is another round with theirs; if the reviewer returns again, the task goes on with what is pending written down. The person is never asked the same thing twice |
| In planning, a reviewer returns the work 3 times and something is still missing | Whoever did it gets one last round and planning goes on with what is pending written down; if the reviewer cannot write, the person decides and the decision rules in the next round |
| In a task, reviewer and author do not agree and there is no tech lead (or it already decided once) | The person decides |
| Whoever builds the tasks creates none | It is asked again with guidance; if it still does not, the person says what to do |
| It says "nothing pending" without reading the spec in Notion, twice | The person checks the Notion integration or pastes what it says |

The only things that still stop a session: the **spending cap** (the person set it on purpose), the person
**stopping it** (also while being asked: the session stops waiting and stays stopped) and a **team built to run with
nobody** (`limits.ask_person: false`), where everything in the table stops like before, with the diagnosis below.

## When the session stops: diagnosis and actions

`src/run/recovery.mjs` → `diagnoseRun(projectRoot, id)` says **what happened, where** (planning role, tasks, closing or
delivery) and **which actions** unblock it. The app shows it (the session → «Cómo seguir», How to continue), the phone
and the session's log (`cli.log`).

| `kind` | What happened | Actions |
|--------|----------|----------|
| `bloqueado` (blocked) | A role answered that it cannot continue: almost always a piece of data, an access or a decision is missing | Hint to the role and resume · another tool |
| `tareas` (tasks) | Tasks were left unfinished: it does not move to closing or delivery with work halfway | Hint to a task (or to all) · **skip** the one no longer needed · another tool · resume |
| `plan` | Whoever builds the tasks did not create any | Run again from that role with a hint · another tool |
| `nada_pendiente` (nothing pending) | It said everything was done: **it is not a failure**, the session finished well (the panel shows it in green with what it checked) | Optional, in case something was missing after all: run again from that role with a hint · another tool |
| `herramienta` (tool) | The step failed and the fallback was not enough | Another tool or model for the role · resume |
| `sesion` / `instalar` (session / install) | None of the role's tools has a session or is installed | Sign in · another tool · resume |
| `integracion` (integration) | An integration (Notion, Penpot…) does not answer: expired key or access | Reconnect · resume |
| `presupuesto` (budget) | The session's step cap (`limits.max_steps`) or its usage cap in tokens (`limits.max_tokens`) was reached; the team no longer has a dollar cap | Raise the cap (team editor → Limits) · resume |
| (no `kind` of its own) | A session launched from a front of the project's board reached the usage cap of the front or of its PC (tokens, or dollars in the older ones): it stops before the next step and the reason says so | Raise the cap on the project's board (Pisos, Floors) and resume, or consider it finished |
| `detenida` (stopped) | The person stopped it (or it was left ready to run again from a role) | Resume · hint · another tool |
| `interno` (internal) | opensoma failed, not an agent | Resume |

**Dependencies that cannot be met.** A task waits only for the tasks **this stage is going to run** (`syncTasks` in
`run/engine.mjs`). Whoever builds the board sometimes makes a task depend on one that will never finish here: the task
of a closing role (DevOps, the documenter), one without a role, one from another session or a number that does not
exist. For the board that task stays "not ready" forever, and the session stopped with "depends on a task that did
not finish", without saying which one and with no way out: resuming came back to the same place. Those dependencies
are not waited for (the `task_deps_ignored` event records which). And if two tasks wait for each other, with nothing
running or blocked that could release them, the one with the lowest number is released (`releaseDeadlock`). When a
task does stay waiting for another one that got blocked, the reason says which ("espera a TASK-3, que no terminó").
| `cortada` (cut) | The process was cut (opensoma was closed, the PC was turned off) | Resume |

### The actions

- **Resume** (`engine.resume`): continues from where it was left. The blocked tasks are retried with new attempts and
  whoever works on them receives the reason they got stuck.
- **Hint** (`recovery.addGuidance`): a text from the person that reaches the role that stopped on its next step (or
  whoever works on the indicated task; without a task, all the ones left unfinished). It goes as a send-back from
  `persona (al retomar)` (person, on resuming), the same as a reviewer's.
- **Another tool for the role** (`engine.setRunRoleOverride`): tool and model only for this session, in
  `.opensoma/runs/<id>/roles.json` (`team.yaml` is not touched). Also with the session running, for any role that is
  not working: its next step already goes with the new one (the engine takes it on each step and the panel compiles its
  agent at that moment). It goes in its own file because the orchestrator rewrites `state.json` all the time.
- **Stopping does not fail because of a half-written state**: the orchestrator saves `state.json` to a separate file
  and renames it (`save` in `engine.mjs`), so cutting it at that instant leaves the previous state whole. Whoever reads
  it right while it is being written waits a moment and reads again (`loadRun`), and `stopRun`, if the last save was
  cut, uses what it read before cutting. Before, it showed «Unexpected end of JSON input» and the session could not be
  stopped.
- **A session with a damaged state** (a `state.json` that was already cut before): it cannot be resumed, but it does
  not block the project. `listRuns` skips it (other sessions can be listed and started), and the panel says so in the
  session and in the list instead of «starting» forever (`stateDamaged` in `runs-fs.ts`), with the button to delete
  it; its branch stays. If it was the session of a backlog item, **the new session of that item continues its
  work** (`damagedRunOf` in `engine.mjs`, from `newRun`): it starts from the damaged one's branch, merges the branches
  of the tasks that were in progress (one that conflicts stays in its branch) and the planner receives which tasks it
  had and how they were going, so it plans only what is missing.
- **Run again from a planning role** (`engine.prepareRerunFrom`): moves the session back to that role (without its
  earlier send-backs or approvals) and it is resumed.
- **Skip a task** (`recovery.skipTask`): counts as finished (`skipped: true`) so the session can continue to closing
  and delivery. It is noted in the task, on the board and in the report («salteada», skipped).

## Rules for whoever touches the engine

- **Before asking the person, let the team decide.** Every new path to `personUnblocks` for something an agent cannot
  solve goes through `teamTriage` first; what another task does is waited for (`pauseTask`), not asked.
- **Ask before stopping.** If what blocks the session can be solved by the person, it goes through `personUnblocks`
  (asks and waits), not `stop`. `stop` is for the spending cap, the person stopping it and teams with
  `ask_person: false`.
- **Never** leave a session in a state it cannot get out of: every `stop(state, "failed" | "blocked", …)` has to fall
  into some `diagnoseRun` `kind` with at least one action. If you add a new reason, add it there and to
  `test/recovery.test.mjs`.
- The reason (`state.reason`) is for the person: say what happened and what to do, without jargon from a single area.
- What an agent is told when resuming goes through `feedback` (the role's or the task's), never rewriting its prompt.
