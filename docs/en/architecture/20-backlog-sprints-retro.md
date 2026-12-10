# 20. Backlog, sprints and retro

How the work of a project done across **several offices** (several PCs with opensoma) is organized: a **backlog**
they all see, **sprints** that come out of the dependencies by themselves, items that **deliver their branch** (without
a pull request of their own), a **sprint close** that joins what was delivered and opens **a single pull request**,
and an automatic **retro** after each close.

![One project on several PCs: backlog, sprints and retro](diagrams/several-pcs.png)

*(Editable: [`diagrams/several-pcs.drawio`](diagrams/several-pcs.drawio), opens with draw.io.)*

> **Status:** done in the engine, the panel and the phone (November 2026), with tests. **It still has to be tried
> with several real PCs** (see [What is left to try](#what-is-left-to-try)).
>
> **With a single PC none of this shows up**: the backlog, the sprints and the retro live in the shared board, which
> needs a remote repository (see [doc 18](18-multi-office-proposal.md)).

## Why

The shared board already split the work into "fronts" that were "integrated". It worked, but the words were nobody's:
anyone who has worked in a team knows **backlog**, **sprint**, **close** and **retro**. And there was a gap: an item
that depended on another could be taken as soon as that other one *finished*, before joining what was done. The next
office started on top of loose branches.

Now the words are Scrum's. At first the order was "you finish, you close the sprint, and only then does the next
thing start", but with chained dependencies that meant **one sprint per item**: the sprint had to be closed every time
something finished to unlock the next one. And each item opened its own pull request against `main`: the person
merged them one by one and the second clashed with the first (it happened in wa-banking-channel, with PR #3).

Since 11/28/2026 the order is:

1. **Each office delivers its item**: when it finishes, opensoma publishes its branch. It does not open a pull request.
2. **What depended on that item is unlocked right away**, in the same sprint: its session starts from the last
   sprint plus the branches of the items it depends on.
3. **The person closes the sprint whenever they want**, from any PC: everything delivered is joined and **a single
   pull request** with the whole sprint is opened. They merge it whenever they want.

## The words, and what they are called in the code

The interface is written in Spanish first; the Spanish word is shown in brackets where it helps.

| The person sees | What it is | In the code |
|-----------------|------------|-------------|
| The project **backlog** | Everything there is to do, visible to every office | The shared board: `board/shared.mjs`, `refs/opensoma/tablero` |
| **Item** (ítem) | A part one office does end to end | A board task (`P-1`); in older comments, "frente" (front) |
| **Sprint** | What can be done today | `sprint` on each task, computed by `withProgram` |
| **Deliver** an item (Entregar) | Publish its branch when it finishes (no PR) | `deliverItem` in `run/project-task.mjs` |
| **Close the sprint** (Cerrar el sprint) | Join what was delivered and open a single PR | `closeSprint` and `openSprintPr` in `board/sprint.mjs` (integrates with `run/integrate.mjs`) |
| **Retro** | The sprint's facts and what to change | `board/retro.mjs`; stored in the closed sprint |
| **Agreement** (acuerdo) between items | The file one item leaves for another | The "contracts": `contractFiles` |

In the code the names did not change (`fronts`, `integrate`, `withProgram`): renaming them touched data that already
exists in people's projects. What changed is what the person reads.

## Sprints come out of the dependencies

Nobody builds a sprint by hand. Each item says **which ones it depends on**, and everything follows from that:

```mermaid
flowchart LR
  subgraph S1["Sprint 1 — current"]
    P1["P-1 Map the process"]
    P2["P-2 List the rules"]
  end
  subgraph S2["Sprint 2"]
    P3["P-3 Build the form"]
    P4["P-4 Write the notices"]
  end
  subgraph S3["Sprint 3"]
    P5["P-5 Train the help desk"]
  end
  P1 --> P3
  P2 --> P4
  P3 --> P5
  S1 -. "close the sprint:<br/>join, one PR, retro" .-> S2
  S2 -. "close the sprint" .-> S3
```

Solid arrows are dependencies; dotted ones, the closes. P-1 and P-2 wait for nothing: any office can take them today,
in parallel. P-3 can be taken **as soon as P-1 is delivered**: it moves to the current sprint without waiting for the
close. The drawing shows the backlog before anything is delivered.

- **Current sprint** (`current`): the one after the last closed one. It starts at 1.
- **An item belongs to the current sprint** if it waits for no **unfinished** item. Any office can take it.
- **An item belongs to a future sprint** if it waits for another that has not finished: one more for each, in a chain
  (`sprint = current + wave`, where the wave is the longest chain of unfinished dependencies).
- **A closed item** keeps the number of the sprint it was closed in.

`withProgram(tasks, current)` computes it when the board is read, without storing anything: if the dependencies
change, the sprints change. Each task comes out with:

| Field | What it says |
|-------|--------------|
| `sprint` | Which one it closed in, or which one it belongs to |
| `closed` | It already went into a close |
| `waitingFor` | Of those it depends on, the ones that **have not finished** |
| `waitingClose` | Of those it depends on, the ones that finished and **whose sprint is not closed yet**: it does not block, the session starts from their branches |

### Finished is enough

An item is taken (`claim`) when those it depends on are **finished**: "P-3 espera a P-2: tiene que terminar antes"
otherwise. The sprint does not have to be closed (it used to, and that meant one sprint per item).

### Where an item's session starts from

`itemBase` (`run/project-task.mjs`) computes it before launching it, in the runner, against the remote:

1. **The base**: if the last closed sprint has its branch (`sprint/<n>`) and its PR **has not been merged yet** (the
   branch is not inside `main`), it starts from there, which already has everything closed. If it was merged, or
   there is none, it starts from `main`.
2. **The branches of its dependencies** that finished and are not in that base (this PC's own, or the one the other
   PC published when delivering): the engine joins them at start (`newRun` with `base`).
3. If one **clashes** with the base, nothing stops: a dev task with `integrar:<branch>` is created (opensoma does the
   merge and the dev gets the conflicts marked), and the order tells whoever plans that what uses it goes after.
4. If a dependency finished on another PC and **its branch is not on the remote**, it does not start: "deliver it
   from that PC".

That answers which branch the next sprint takes: **`main` if the person already merged the previous sprint's PR;
otherwise, that sprint's branch.** Nobody has to bring anything by hand.

### Delivering an item

When an item's session finishes, the runner publishes its branch and its relay (`deliverItem` → `publishRun`). The
team's roles that open a pull request **do not run** in an item's session (`itemDelivery` in `engine.mjs`: they are
left as "does not apply: delivered with the sprint"). If it could not be published (no network), the session shows
**Entregar P-N** (Deliver).

### Goals

Each sprint can have a **goal**: one sentence saying what is done when it closes. The Product Owner proposes it with
the backlog and anyone can change it from Pisos (`setSprintGoal`). They are stored by sprint number (`goals`), and on
close the goal is copied into the closed sprint.

## Closing the sprint

A person decides it, from **Pisos → Sprint N → Cerrar el sprint**. `closeSprint` (`board/sprint.mjs`) does, in order:

1. **Looks at what goes in** (`sprintClosePlan`): the finished items that are not closed yet.
   - with their branch on this PC or delivered: they go in;
   - finished **without a session** (by hand): they go in, without a branch;
   - from another PC that **did not deliver** its item: they are left out, for the next close.
2. **Integrates** the branches (`run/integrate.mjs`, unchanged): in a separate copy, in dependency order. **If two
   items clash, the sprint is not closed**: no half-done branch is left, and the clash goes back to the backlog as an
   item for the owning PC. It is resolved and the sprint is closed again.
3. **Opens the sprint's pull request** (`openSprintPr`): pushes the integrated branch as `sprint/<n>` (forced: if an
   earlier close of the same sprint clashed, it is redone) and opens **a single PR** against the main branch with
   `gh`, with the items and the integration report. The integration joins everything finished from `main`, so if the
   previous sprint's PR was not merged, this one includes it: merging the last one is enough. Without `gh` (or without
   a session), the branch is still pushed and the screen says to open it from GitHub. If the branch could not be
   pushed, the sprint is not closed.
4. **Closes on the board** (`closeSharedSprint`), in a single change:
   - the items that went in get `sprint = n`, and the sprint keeps its branch and its PR (`branch`, `pr`);
   - what belonged to this sprint and was not finished moves to the next one (`carried`);
   - `opened` is almost always empty: what depended on an item was already unlocked when that item finished;
   - the **retro** is built from what is on the board and what the integration reported;
   - the `sprint_closed` event is left in the timeline.
5. **Leaves the facts** in `specs/scrum/retro/sprint-<n>.md`, in case the Scrum team is asked for the retro.

Like every board change, if another PC pushed something in between it is applied again on top of the new state; and
it only closes with a connection (branches have to be joined).

Closing the sprint **does not touch the project folder**: what was integrated is left as a finished session, as
before, and its branch is pushed as `sprint/<n>` with its pull request. It merges nothing: the person decides that on
GitHub.

### Who can close

Only a person, on the PC. The `/api/shared-board/sprint` route is **not** in the list of what the phone
(`allowed()`) or another PC (`allowedRemote()`) may ask for, and a test guards that.

## The retro

It comes out **by itself** on close, without AI and without asking the other PCs anything. It has two parts.

### The facts

`retroFacts` only looks at what the sessions already left on the board:

| Fact | Where it comes from |
|------|---------------------|
| Time worked, out of quota and waiting for a person, per item | each task's `times` |
| Returns (rounds asked by the reviewer or the tests) and reopenings | each session's `loops`, `times.reopened` |
| Repeated steps per role and tool | each session's `roles` (`effortOf`) |
| Which tool ran out of quota, and how many times | `times.stallTools` (new: noted when it stalls) |
| Tokens used, and how many went into repeating | `spent` |
| Requests between offices made in the sprint, and those still unanswered | `requests` |
| Clash, agreements missing or changed, unpublished sessions | what `integrate` returned |
| What was not finished | `carried` |

### The actions

`retroActions` produces **one action for each number that went over the line** (`LIMITS`). If nothing did, there are
no actions.

| Action (`kind`) | When | What it proposes |
|-----------------|------|------------------|
| `tool_rework` | A role with a tool repeated 40% or more of its steps (with 3 or more) | Another tool for that role, or a skill |
| `tool_quota` | A tool ran out of quota | A fallback, or spreading those roles |
| `item_rework` | An item came back 3 times or more, or was reopened | Split similar ones; acceptance criteria |
| `waiting_person` | An item waited 1 h or more for a person | Answer sooner, or give that data with the item |
| `over_budget` | An item reached its cap | Review the cap or the size |
| `carried` | Items were left unfinished | The sprint was too big |
| `requests_slow` | Requests with 4 h or more without an answer | Answer them before going on |
| `conflict` | The integration clashed | A missing dependency |
| `contract_missing` / `contract_changed` | An agreement was missing or changed | Settle it before the items that use it |
| `unpublished` | A finished session not published | Publish on finishing |

Each action carries its `kind` and its `params` (the screen builds the text in the person's language) and a `text` in
Spanish (what is saved in memory and what the Scrum team reads).

### Deciding

**Nothing is applied by itself.** In Pisos, each closed sprint shows its retro and each action has **Aceptar**
(Accept) and **Descartar** (Discard) (`decideRetro`). Accepting an action:

- marks it as accepted on the board (every office sees it, with who accepted it);
- notes it as a **decision in the project memory** (`memory/store.mjs`), which is shared between the PCs
  (`memory/shared.mjs`): the agents of every office get it in their next sessions.

Actually changing a role's tool, adding a skill or splitting an item is done by the person, on the screen it belongs
to.

### The Scrum team's proposals

The numbers say what happened; sometimes someone has to say **why**. For that:

1. In the closed sprint, **Dejarle los hechos al equipo** (Hand the facts to the team) writes
   `specs/scrum/retro/sprint-<n>.md` (`writeRetroBrief`; on close it is already written by itself).
2. A session with the **scrum** team (it ships with opensoma) and the request "Retro del sprint N" reads it and
   leaves its proposals in `specs/scrum/retro.json`.
3. Pisos shows "El equipo Scrum propone N cambios" (`readRetroProposal`): **Sumar a la retro** (Add to the retro) or
   **Descartar**. Once added, they are actions like the others (`source: "equipo"`), to accept or discard one by one.

An agent writes the file: it is read tolerantly, what does not add up is reported as a problem, and a proposal already
added or discarded is not offered again (it is remembered by its content, like the backlog one).

## The backlog proposal

The **scrum** team (it ships with opensoma) leaves the backlog in `specs/scrum/backlog.json`:

```json
{
  "resumen": "El alta de clientes, en tres sprints",
  "sprints": [{ "numero": 1, "objetivo": "Saber qué pide un alta" }, { "numero": 2, "objetivo": "El alta se puede cargar" }],
  "items": [
    { "clave": "relevar", "titulo": "El proceso de alta está relevado", "detalle": "…", "entrega": "… en specs/altas/proceso.md", "oficio": "relevamiento de procesos", "depende_de": [] },
    { "clave": "formulario", "titulo": "El alta se puede cargar", "detalle": "…", "entrega": "…", "oficio": "formularios", "depende_de": ["relevar"] }
  ]
}
```

`readPlan` (`board/plan.mjs`) reads it the same way it read the proposal of fronts, and also:

- computes which sprint each item falls in (`sprint`: 1, 2, 3…), to show the proposal grouped;
- brings the goals (`goals`), which enter the board with the items (`createSharedTasks`);
- keeps reading `specs/programa/frentes.json` (the `programa` pack's); if both are there, the backlog wins.

A person looks at it in Pisos and presses **Sumar al backlog** (Add to the backlog) or **Descartar**, as before.

**A proposal that repeats the backlog.** Adding does not compare: `createMany` appends whatever it gets. If two PCs
plan the same request, each leaves its own proposal, and adding both leaves the backlog with everything twice (it
happened in the first multi-PC test: 17 stories, 34 items). So the screen warns before adding when the backlog already
has unfinished items and marks the proposed ones that seem repeated (`planRepeats` in `panel/src/lib/plan-repeats.ts`:
the same title, or the same leading code, as in "H0.1 — …"). It decides nothing: it offers **Descartar** first and
keeps **Sumar igual** (Add anyway). Finished items do not count.

### Each item's craft: which team does it

The Scrum team decides **what** gets done, but it does not know which teams each PC has. So that the person knows
which team to run each item with, every item says which **craft** it needs (`"oficio": "interfaz web"`): the kind of
work, in one to three words, **without naming a team**, only one per item and written the same way in every item
that needs it (rule `scrum-core.md`, scrum team v1.7).

- **The engine** reads it (`craft` in `readPlan`), stores it on the board item (`craft` in `board/shared.mjs`: every
  PC sees it, and it is changed with the pencil) and, if a freshly written backlog lacks it in some item, returns it
  to whoever wrote it (`backlogProblems`), as with a missing delivery. An old backlog, without crafts, can still be
  added: the craft helps to choose, it does not stop anything.
- **Pisos** shows "Oficio: …" on each item and, when it is opened, **which team can do it**: the ones installed on
  this PC that match and the other PCs whose default team is of that craft.
- **Sesiones**, when launching from the item, starts with that team already selected (it can be changed).

The matching is done by `panel/src/lib/craft.ts`, without AI: it compares the words of the craft with the team's
name, its description and its roles (`about` in `listTeams`), ignoring accents and plurals, with a few common
equivalences between Spanish and English ("pruebas" / "testing", "interfaz" / "frontend"). If nothing matches it
**suggests nothing** and says so: the person chooses. The scrum team never counts (it orders the work, it does not
do it).

## The `scrum` team ships with opensoma

![The scrum team builds the backlog](diagrams/scrum-team.png)

*(Editable: [`diagrams/scrum-team.drawio`](diagrams/scrum-team.drawio), opens with draw.io.)*

The Scrum team is **part of opensoma**: its pack lives in the repository (`engine/pack/core/scrum/`) and is in every
project without anyone importing it. It brings no project data and assumes no trade: it works for any area.

**How it arrives and how it is kept** (`engine/src/lib/core-packs.mjs` → `ensureCorePacks`). It is called when the
project is prepared (`init`), when it is opened (opensoma launches `core` in another process) and before each
session; if there is nothing to change, it writes nothing (it compares a fingerprint of the pack's content with
`.opensoma/core.json`).

- The **pack** is copied to the project's library like any other (`installPackDir`).
- The **team** is written from the pack whenever something changed (`coreTeamYaml`): instructions, flow, stages and
  permissions are always opensoma's. From the file that was there it keeps what belongs to each PC: each role's
  tool, model and fallback, whether it is enabled, its integrations and the limits the pack does not define (the
  cost cap). The pack's limits win: 30 steps and **45 minutes per step** (`step_minutes: 45`; with the 15 a planning step had then, the
  Product Owner was cut off while reading a large source). A scrum team saved wrongly (it happened in Aurora: saving
  it from the app lost its way back) fixes itself.
- The **project's sources** (the remote connections under Settings → Integrations: Notion, Jira, Drive…) are given
  to the three roles, so they can read where the work comes from without anyone ticking them.
- If the project has no team, it becomes the default one. With only it, **Sessions** still offers to build the team
  that does the work, and the first team of your own that is added (imported, built by hand or with AI) becomes
  the default (`installTeam`, `installPackTeamIfMissing`); scrum stays installed as one more. If it is deleted, it
  comes back.
- **It is not imported**: a team file with the same name as one of opensoma's (an old `scrum`) is skipped with a
  notice (`corePackNames` in `engine/src/lib/pack.mjs`, `installPackDir`); otherwise an old copy would overwrite
  opensoma's.

**The roles.** Three, in a chain: **product-owner** → **analista** → **scrum-master**. It does two things, depending
on the request:

| Request | Product Owner | Analyst | Scrum Master | What it leaves |
|---------|---------------|---------|--------------|----------------|
| Build the backlog (whatever the order says: "implement", "build"…) | Reads the whole source, understands the project and builds the backlog with its dependencies | Leaves each item ready to start | Checks it can be done | `specs/scrum/backlog.json` and `backlog.md` |
| "Retro del sprint N" | What it cost the goal; what changes in the backlog | The cause in the items and the agreements | The way of working; closes the proposal | `specs/scrum/retro.json` |

Who decides what, so they do not step on each other: the Product Owner decides **what** is done, in which order and
what depends on what; the analyst, that it is **understood**; the Scrum Master, that it **can be done**; the person
approves and assigns the offices; and **how** it is done belongs to each office's team.

**With any tool** (v1.5). What keeps the team from depending on which tool each role uses:

- **whoever did something is the one who fixes it**: what does not add up is handed back, and whoever receives it
  applies it (and looks for the same problem in the other items) **without asking** whoever handed it back;
- **the source is requested a few parts at a time**, and what arrives cut off is requested again in smaller groups:
  with "everything is read once", Codex asked for the 29 cards together, got them cut off and declared itself blocked;
- **a detail does not stop it**: a missing fact or two that contradict each other are settled with the most
  reasonable choice and stay as an assumption in view of whoever approves; it asks only if without it the items
  cannot be known.

**It sorts itself out.** What does not add up is handed back to whoever owns it, never with a question and never to
the person:

- the flow has three ways back (`analista -> product-owner`, `scrum-master -> product-owner` and
  `scrum-master -> analista`, all `when: changes_requested`); whoever returns picks with a `PARA: <role>` line
  (`planReturnTargets` in `engine/src/run/engine.mjs`);
- even if a `team.yaml` does not have those paths written, a planning role can hand the work back to those who
  planned before it (`implicitPlanBack`);
- opensoma checks `backlog.json` as soon as it is written (`backlogProblems` in `engine/src/board/plan.mjs`): invalid
  JSON, repeated keys, a dependency that does not exist or goes in a circle, an item with no delivery or a sprint
  with no goal go back to whoever wrote it (up to twice) before moving on;
- if a role returned the work to another three times and something is still missing, whoever did it gets **one last
  round** to fix it; then planning goes on with what is pending written down. The person is not asked, and the
  reviewer does not fix someone else's work.

Its skills: `scrum-fuente` (read the whole source once, with every page it links), `scrum-vision`, `scrum-backlog`,
`scrum-dependencias` (what each item uses and who leaves it; agreements, sprints and criteria that can be checked
with what the item has), `scrum-refinamiento`, `scrum-revision` and `scrum-retro`. Its rules: `scrum-core.md`,
`scrum-trabajo.md` (how the team sorts itself out) and `scrum-retro.md`.

## A board from before

- **What was already finished counts as closed** (it stays in "sprint 0"): otherwise, updating opensoma would stop
  everything that depended on it. It shows because the old board does not bring the `sprints` list.
- **The project's PCs have to run the same version.** An earlier opensoma, when writing the board, does not know
  about sprints and loses them; the new PC reads it again as a board from before (everything finished, closed).
  Nothing breaks, but the sprint history and its retros are lost.
- The `programa` pack's proposal of fronts is still read.

## Where each thing lives

| What | Where |
|------|-------|
| The closed sprints (with their retro) and the goals | On the shared board (`sprints`, `goals`), in the remote repository |
| Which sprint each item closed in | `sprint` on the task |
| The backlog proposal | `specs/scrum/backlog.json` (the project's) |
| Each retro's facts, to read | `specs/scrum/retro/sprint-<n>.md` (the project's) |
| The team's proposals for the retro | `specs/scrum/retro.json` (the project's) |
| Which proposals were already added or discarded | `.opensoma/programa/vistas.json` (this PC's) |
| The accepted actions | The project memory (shared) |

Limits: 100 closed sprints (the newest) and 40 actions per retro, because the board travels whole in each change.

## On the screens

- **Pisos → El backlog del proyecto** (`SharedBoard.tsx`): each item with its sprint; items of future sprints cannot
  be taken and say what they wait for ("Espera a P-4"). What depends on a delivered item says "Parte de lo que entregó
  P-4" (starts from what P-4 delivered). The team's proposal is shown grouped by sprint, with its goals.
- **Pisos → Sprint N** (`Sprint.tsx`): the goal (edited right there), what happens to each item if it is closed now,
  the **Cerrar el sprint** button (it reports the PR it opened), how the last integration went, and the **closed
  sprints** with their retro and the link to their PR (`Retro.tsx`).
- **An item's session** has **Entregar P-N** (Deliver) if it could not deliver by itself (`PublishButton` in
  `RunLive.tsx`).
- **Project pulse**: an item shows as stuck only if it waits for one that has not finished.
- **Launching a session** from an item of a future sprint says why it cannot be done.
- **The phone** shows the current sprint, its goal and how much is finished and ready to close. It does not close
  sprints.

## What is left to try

- Closing a sprint with **two or more real PCs**, each with its item delivered, and the PR opened with `gh`.
- An item that starts from the branch of another delivered on another PC, and one whose dependency clashes with the
  sprint.
- Two PCs closing the sprint **at once** (one has to find there is nothing left to close).
- A real clash when integrating, resolving it and closing again.
- A session of the `scrum` team to build the backlog and another for a retro, with real tools, end to end.
- A project under way (with a board from before) moving to this version.

## What was left out on purpose

- **Time-based sprints** (two weeks). With agents, what orders the work is not the calendar but what can be done.
- **Applying** the retro's actions by itself. A person always decides.
- **The retro in single-PC projects.** The data is there; today it lives on the shared board.
- **Renaming the code** (`fronts`, `integrate`): it changes nothing for the person and touches data that already
  exists.
