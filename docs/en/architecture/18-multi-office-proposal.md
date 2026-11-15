# Proposal: one project, several offices

> **Status: in progress.** Stages **0, 1, 2, 4 and 5 are done**, and **3 is halfway** (November 2026); 6 and 7 are
> not implemented. When a stage
> is implemented, its section becomes a description of what was built.

## The idea

Today opensoma coordinates a team of agents **inside one PC**. The proposal is to go one level up: a company with a
large project, spread across several offices, each with its computers and its opensoma, **all working on the same
project**.

It is the idea the product already has, repeated one floor up:

| Level | Who coordinates | What it coordinates | Status |
|---|---|---|---|
| Session | The session engine | The roles of a team of agents | Done |
| Project on one PC | The person, with chained sessions | Several teams, one after another | Done |
| **Project on several PCs** | **opensoma, between instances** | **Several offices at once** | **This proposal** |

It is what turns opensoma from one person's tool into an organization's platform.

## Starting point (what the code already does)

- **Account and bridge.** Each PC connects through an outgoing WebSocket to the bridge (a Cloudflare Worker with one
  object per PC and one per account). The account is an email with a one-time code; it keeps the list of PCs
  (`mobile/bridge/src/account.js`, `index.js`).
- **Floors.** A PC already sees the others of the account: the "Other floors" card on the home screen and the "Floor"
  selector in the Office show their open project, active sessions, finished tasks and who is working. It is
  **read-only**: the bridge and the PC reject anything that is not a read (`desktop/lib/mobile.cjs`, `allowed()`).
- **The work already travels through git.** Each session leaves its commits on a `feature/<id>` branch; the
  specifications (`specs/`) are versioned. Parallel tasks are integrated with `git merge` and an agent resolves the
  conflicts.
- **Chained sessions.** A session can start from another: it continues on its branch and receives its `ENTREGA.md`.

## What prevents it today

Everything that coordinates lives **on one PC's disk** and outside git:

| What | Where it is | Why it is not enough |
|---|---|---|
| The task board | `<project>/.opensoma/board/tasks/TASK-N.md` | Local and excluded from git. Numbering uses a disk lock: two PCs would hand out the same number |
| A session's state | `<project>/.opensoma/runs/<id>/` | Local. "Start from" another session requires its `state.json` in that same folder |
| The team's memory | `<project>/.opensoma/memoria.json` | Local: what one office learns does not reach another |
| The team and the packs | `team.yaml`, `.opensoma/` | Excluded from git on purpose (nothing of opensoma stays in the repository) |
| Which project is which | The folder path on each PC | Two PCs cannot tell they work on the same project |
| Who approved | Not recorded | `approve()` records the decision, not the person |
| People and permissions | Do not exist | There is only "the account" and the closed list of what the phone may do |
| The engine does not publish | It never runs `push` | Branches stay on the PC until a delivery role (or the person) pushes them |
| The bridge sees the content | No end-to-end encryption | Fine for looking at a summary; not for a company's board to go through it |

## Design principles

1. **Git is where the work meets.** Code, documents and specifications already travel through the project's
   repository. No other channel and no central server holding code are invented.
2. **The bridge notifies, it does not store.** It tells who is there, what they do and that "something changed". The
   truth is in the repository and on each PC.
3. **Each office stays autonomous.** If the connection drops, it keeps working on its own part and catches up when it
   returns. Nothing depends on being connected all the time.
4. **Nothing of opensoma stays in the project's branches** (rule 6 in `AGENTS.md`). Whatever opensoma needs to share
   goes in git references of its own (`refs/opensoma/…`), which do not show up as branches or clutter the history.
5. **Publishing is a person's decision.** Pushing a branch or the board to the remote is an explicit action, just like
   a `push` today.
6. **What one PC may ask of another remains a closed list**, with its test (rule 8).
7. **It stays agnostic**: each office uses whatever AI tools it has.

## What each thing is called

Today a **floor** is a PC. The proposal adds two levels, keeping the Office metaphor:

- **Organization**: the company. It groups people's accounts.
- **Office** (or site): a group of floors that works together.
- **Floor**: a PC with its opensoma (what exists today).
- **Front**: a part of the large project assigned to an office.

## Stages

Each stage is useful on its own and brings the next one closer. Sizes are relative (small: days; medium: one or two
weeks; large: several weeks).

### Stage 0 · Foundations (small) — done

What every other stage needs.

> **Done.**
> - **Project identity**: `sharedProject(root)` in `engine/src/lib/shared-project.mjs` returns `{ id, repo }` from the
>   `origin` remote (or the first by name), normalized (`normalizeRemote`: no protocol, **no credentials**, no `.git`,
>   lowercase). It reads git's configuration file without running `git` (the panel's server calls it). It is reported
>   by each project's summary (`projectOverview().shared`, which is what the other PCs read through the bridge) and by
>   the panel's `/api/project`.
> - **Who**: the engine's `recordPersonAction(projectRoot, id, action, by, detail)` leaves a `person_action` event in
>   the session. The panel records it on receiving the request (`notePerson` in `runs-fs.ts`), with the author that
>   `lib/who.ts` builds from headers set by opensoma (`x-opensoma-cuenta`, `x-opensoma-piso`, `X-Opensoma-Celular`,
>   `x-opensoma-celular-nombre`): the window in `desktop/main.cjs` (`personHeaders`) and the phone's requests in
>   `desktop/lib/mobile.cjs`. Recorded: launch, approve, request changes, resume, stop, instruct, skip, change a
>   role's tool, request fixes, answer a question and take over or hand back a step. The session's activity shows it
>   in the panel and on the phone.
> - **Pending**: who deleted a session (it is removed with its record) and the name of the floor watching as a viewer.

- **Project identity.** An identifier that is the same on every PC. It is derived from the remote repository's address
  (normalized); with no remote, the project cannot be shared and the app says so.
- **Record who.** Every approval, rejection, order or instruction stores who did it (the account) and from where
  (panel, phone, which floor). Today only questions store "phone" or "panel".
- **Tests** for both.

*Done when:* two PCs with the same repository cloned show the same project identifier, and a session's history says who
approved each step.

### Stage 1 · See the whole project from one place (small) — done in the panel

Read-only: no security change.

> **Done.** The panel's **Pisos** (Floors) screen (`/floors`, `panel/src/components/floors/ProjectFloorsPage.tsx`):
> this project on every PC of the account. It asks each floor for its `/api/mobile/summary` (already in the closed
> list) and `floorsOfProject` (`panel/src/lib/floors-project.ts`) takes from each one the project with the same
> identity and adds up sessions in progress, what awaits approval, tasks and 30-day consumption (total and per tool).
> This PC comes from `/api/project/overview`. A session of another PC opens in the Office; a floor with an earlier
> opensoma is flagged.
>
> **Pending in this stage**: the same view on the phone and the map of floors inside the Office.

- A screen **"The project across all offices"**: for one project, each floor's sessions (active and recent), which team
  is working, the tasks, what awaits approval and the consumption per floor and per tool.
- It uses what exists (the floor viewer and `/api/mobile/summary`), grouped by the identifier from stage 0.
- In the Office: a map with the floors working on that project.
- On the phone, the same.

*Done when:* from a PC or the phone you can see, without opening each floor, who does what on the project and how much
it spent.

### Stage 2 · Hand-off between offices (medium) — done

Let a session on one PC **start from** one that finished on another.

> **Done** (`engine/src/run/relay.mjs`):
> - `publishRun`: pushes the `feature/<id>` branch and, in `refs/opensoma/sesiones/<id>`, a loose commit with
>   `relevo.json` (order, team, branch, final commit, tasks, who published it and when, the team snapshot) and
>   `ENTREGA.md`. It touches neither the folder nor any branch. Only **finished** sessions, with **their own branch**
>   (never `main`) and done on that PC.
> - `listPublished`: queries the remote and lists the published ones, saying which are already on this PC.
> - `bringRun`: fetches the branch (it only fast-forwards it: if this PC has changes of its own on that branch, it does
>   not overwrite them) and leaves the session as **brought**: a minimal `state.json`, finished and marked `imported`,
>   with its report. With that, "start from" works through the usual path: **the engine did not change** (instead of
>   no longer requiring the local `state.json`, it is brought).
> - What comes from the remote is validated (`cleanRelay`): another PC wrote it. A hand-off pointing to a branch that
>   is not a session branch is not brought.
> - In the panel: **Publicar para otras PCs** (Publish for other PCs) on a finished session, and **Sesiones de otras
>   PCs** (Sessions from other PCs) in "New session". They run in a separate process (`engineCall`). Publishing and
>   bringing are recorded with who did it.
> - **Not possible from the phone or from another PC**: the closed list rejects it (and has its test).
>
> **Pending**: try the custom references against GitHub, GitLab and Bitbucket (the tests use a remote in a folder);
> unpublishing a session; publishing unfinished sessions.

- **Publish a session**: an action by the person that pushes the `feature/<id>` branch to the remote and, in a
  reference of its own (`refs/opensoma/sesiones/<id>`), the minimum needed to resume it: `ENTREGA.md`, the summary, the
  team that did it and the final commit. None of that appears in the branches.
- **Bring a session**: on another PC, "New session → start from…" also lists the project's published sessions. On
  choosing one, opensoma fetches the branch and the reference, and starts from there.
- The engine no longer requires the local `state.json` to "start from": the hand-off is enough.

*Done when:* office A finishes the backend, publishes it, and office B launches its QA session starting from it, without
copying folders by hand.

> **Done (from stage 1): the building.** At the top of the Pisos screen, the project is shown as a **building in
> cross-section**: one floor per PC that has it (this PC is floor 1) and, below, the ground floor with the project board.
> - Each floor has the robots of its team, the same as in the Office: the ones working float in front of their screen
>   with the task they are doing; the rest are resting. With no session in progress, the team of the last one rests.
> - A floor waiting for a person pulses in amber; an offline one stays dark. On the side, the session, its progress
>   and the project task the floor has taken.
> - Clicking a floor opens its session (this PC's) or its Office (another PC's, through the bridge).
> - What each floor shows is built by `panel/src/lib/floors-building.ts` (with its test); the drawing is
>   `panel/src/components/floors/Building.tsx`. For that, each project's summary (`projectOverview`) now sends, per
>   session in progress, the team (`roles`) and its project task (`projectTask`). A PC with an earlier opensoma does
>   not send them: only the robots that are working are shown.
> - What comes from other PCs arrives summarized every 20 seconds: the fine detail (each step of each agent) is seen
>   on entering the floor. It is not on the phone yet.

### Stage 3 · Shared board (large) — first part done

The heart of the proposal.

> **Done: the project board** (`engine/src/board/shared.mjs`), separate from each session's board, which stays local.
> - It lives in `refs/opensoma/tablero` of the remote repository: one commit per change, with a single file
>   (`tablero.json`). It is not a branch.
> - **No arbitrating server, and no merging of versions.** Each change fetches the latest, applies the operation and
>   pushes without forcing. If another PC pushed in between, git rejects the push and the operation **is applied again**
>   on the new state (up to 6 times). Two PCs taking the same task at once: the second, on retrying, finds it taken.
>   That is why one file is enough and neither a file per task nor a prefix per floor is needed: numbering (`P-1`,
>   `P-2`…) does not clash either.
> - Operations: create, edit, **take** (it stays under the PC, the account and, if any, the session), release (the
>   one that has it; another only by force), finish with a note, reopen and remove.
> - Reading works offline, with the last fetched copy; changing something needs to reach the remote.
> - In the panel: the **El trabajo del proyecto** (The project's work) section of the Pisos screen
>   (`SharedBoard.tsx`, `/api/shared-board`), which asks again every 30 seconds.
> - Not possible from the phone or another PC (the closed list rejects it by default, with its test).
>
> **Done: a session tied to a project task** (`engine/src/run/project-task.mjs`).
> - On the board, **Lanzar sesión** (Launch session) goes to Sesiones with the task chosen (`/sessions?tarea=P-3`).
>   With nothing typed, the order is the task (title and details).
> - On launch, the panel **first takes the task** for this PC, with the session id, and only then starts. If another
>   PC took it first, the session does not start. If the session fails to start, the task is released.
> - The session keeps the task in its state (`projectTask`; it reaches the runner through
>   `OPENSOMA_RUN_PROJECT_TASK`). When it finishes with all its tasks done, the runner **marks it finished** on the
>   board, with a note (the session and its branch), and leaves the `project_task` event in the session. The runner
>   does it, not the engine, because the shared board uses the relay, and the relay uses the engine.
> - If the remote cannot be reached, the task stays "in progress" and the session says so: finish it by hand from
>   Pisos, or it is done on its own when the session is resumed and finishes again.
> - A session tied to a task cannot be launched from the phone (the closed list rejects it, with its test).
>
> **Pending in this stage:**
> - Notify through the bridge that the board changed (today each PC asks every 30 seconds). It requires changing and
>   publishing the bridge.
> - Keep changes made offline to push them on return.
> - Shared memory.
> - Try the custom references against GitLab and Bitbucket (against **GitHub it was already tried** with a real
>   project: creating, taking and finishing a task from a session).

- **Where it lives.** In the repository, in a reference of its own (`refs/opensoma/tablero`). Since each task is already
  a file, two offices touching different tasks merge without conflict.
- **Numbering without clashes.** Each floor numbers with its prefix (`TASK-A-12`), so two PCs never hand out the same
  number without talking to each other.
- **Taking a task.** A floor marks it as its own and pushes the change. If another took it first, git rejects the push:
  the floor finds out, fetches the board and picks another. No arbitrating server is needed.
- **Notifications.** After pushing a change, the floor tells the bridge "the board changed" and the others fetch it.
  The bridge does not see the content.
- **Two boards.** The **project** one (shared: the fronts and their large tasks) and the **session** one (local, as
  today: each team's small tasks). The session reports its progress to the project one.
- **Shared memory**, with the same mechanism: what one office learns helps the others.

*Done when:* two offices see the same project board, neither takes the other's task, and with the connection down each
keeps going and catches up when it returns.

### Stage 4 · Splitting the work: fronts and director (large) — done

> **Done: fronts, on the project board.** There is no separate list: each task of the shared board **is** a front
> (`engine/src/board/shared.mjs`).
> - Each task can say **which ones it depends on** (`dependsOn`), **which PC it belongs to** (`assignedTo`) and **what
>   it delivers** (`deliverables`). Dependencies must exist and cannot form a cycle.
> - A task **cannot be taken** while any of its dependencies is not finished, nor from a PC that is not the assigned
>   one. The engine decides when pushing the change, so it holds for every PC.
> - **The program** is computed when reading the board (`withProgram`): for each task, which ones it waits for, which
>   ones it blocks and its place in the **integration order** (first what depends on nothing). It is the basis of
>   stage 5.
> - In the panel (El trabajo del proyecto section): when creating or editing a task you choose its dependencies, the
>   PC and what it delivers; each task shows "Espera a P-1", "Le toca a PC-X" and "Bloquea a P-3"; columns follow the
>   program order.
> - A session launched from a front gets in its order what it must deliver and what the fronts it depends on left
>   (their deliverable, session and branch).
>
> **Done: the director** (`engine/src/board/plan.mjs`).
> - The director is a **team of agents** like any other: a session that leaves in the project
>   `specs/programa/frentes.json` (the fronts, which ones each depends on and what it delivers) and
>   `specs/programa/programa.md` (the same, to read). The **programa** pack brings that team (a director and a
>   reviewer); a person can write it too.
> - **It does not enter the board on its own.** Pisos shows "El equipo propone N frentes" (The team proposes N
>   fronts), with the list and its dependencies; a person presses **Sumar al tablero** (Add to the board) or
>   **Descartar** (Discard). On adding, all fronts enter in **a single change** of the shared board
>   (`createSharedTasks`): all or none.
> - An agent writes the file: it is read tolerantly (Spanish or English names) and what does not add up (repeated
>   keys, a missing dependency, a cycle, broken JSON) is shown as a problem and blocks adding.
> - opensoma does not touch the project's file. Which proposals were already added or discarded is remembered by
>   their content in `.opensoma/programa/vistas.json`; if the director changes it, it is a new proposal.
> - It cannot be seen or added from the phone or another PC (closed list, with its test).
>
> **Done: contracts, linked.** The project files a front names in "what it delivers" (`specs/turnos/api.md`) are its
> **contracts** (`contractFiles`). The program computes for each front the ones it delivers (`contracts`) and the ones
> it must honor, which are those of the fronts it depends on (`expects`). The board shows them ("Must honor: …") and
> the order of a session launched from the front names them: which ones it must leave written and which ones it
> cannot change.
>
> **Untested in this stage:**
> - A real session with the programa pack (the format and the pack installation are tested; the quality of what a
>   model proposes is not).

- **Front**: a part of the project with its scope, its deliverables, which other fronts it depends on and the
  **contracts** with them (the specifications, already in git).
- **Director**: whoever splits the project into fronts and assigns them. It can be a person or a team of agents (a
  "program" pack, in line with the existing review pack), always with a person's approval.
- Each office sees its fronts and launches sessions for them with whatever team it wants.
- A **program** screen: fronts, status, dependencies and what blocks what.

*Done when:* a large request is split into fronts, each office receives its own and you can see which front waits for
which.

### Stage 5 · Integration between offices (medium) — done

> **Done** (`engine/src/run/integrate.mjs`, **Integración** section of the Pisos screen).
> - **What is joined:** the finished fronts of the board that were done with a session, that is, that session's branch
>   (`feature/<session>`). If the session belongs to this PC the local branch is used; if it is another's, the one
>   that PC published. The screen says for each front where its branch comes from, or what is missing (not finished,
>   finished without a session, that PC did not publish it).
> - **In which order:** the program's (`withProgram`), which comes from the dependencies.
> - **Where:** in a separate working copy (a temporary *worktree*) on a new branch `feature/<id>`, from the remote's
>   main branch. The project folder is not touched: you can integrate with a session working.
> - **If two fronts conflict**, it is not resolved there: the integration stops, no half-done branch is left, and the
>   conflict goes back to the board as a task assigned to the PC that did that front, with the conflicting files.
> - **Contracts:** the files each front named in "what it delivers" must be in the integrated result; the missing
>   ones are reported (they do not stop it).
> - **The integrated result stays as a finished session** (no steps: opensoma built it), with its report: it shows in
>   Sesiones, another session can start from it and it can be published for the other PCs. **Verifying everything
>   together** is done this way: a session of a testing or delivery team that starts from the integration. The test
>   command is not run in the temporary copy because it has no dependencies installed and would give false failures.
> - It does not publish or open a pull request: a person decides that. Not possible from the phone or another PC
>   (closed list, with its test).
>
> - **Contracts, by their content** (`contractIssues`): for each contract, the file in the branch of the front that
>   delivers it is compared with the one in each front that depends on it. It reports whether it is empty, whether the
>   front using it worked without it, changed it, or had a version that is not the final one. It does not stop
>   anything: it goes into the report and the screen.
> - **A resolved conflict does not come back.** If a front's branch is inside the branch of another front that is also
>   being integrated (the one that resolved the conflict started from it and brought in the rest), it is not merged
>   separately: it comes in with that other one.
> - **Starting from a previous integration** (`onto`): instead of the main branch, the integration can start from a
>   finished integration of this PC or from a session that continued from it (the one that verified everything
>   together and fixed something). That way what was fixed while verifying is not lost.

- An **integration order** between fronts, derived from their dependencies.
- An **integration** session (the release pack is the starting point) that joins the published branches, verifies
  everything together and leaves the delivery ready.
- Conflicts between offices go back to the owning front as a task; not just anyone resolves them.
- **Contract** verification: that what one office produces matches what the other expects, before integrating.

*Done when:* three fronts built in three offices are integrated into one verified branch without anyone joining code by
hand.

### Stage 6 · People, permissions and audit (large)

What a company asks for before buying.

- **Organization** with several accounts, and each person belonging to an office.
- **Permissions per person**: view, launch, approve, administer; per project and per office.
- **Directing another office remotely** (today another PC can only look): extend the closed list, operation by
  operation, with its test and according to the requester's permission.
- **End-to-end encryption in the bridge** (already listed as pending): a prerequisite before anything more than a
  summary or an order goes through it.
- **Audit**: who requested, approved or changed what, in which office, exportable.

*Done when:* a person with permission approves from their office a step of another one, it is recorded, and someone
without permission cannot.

### Stage 7 · Costs and operation (medium)

- Consumption per project, per office, per front and per tool, adding up every floor.
- Spending caps per front and per office.
- If an office runs out of quota on a tool, suggest moving the front to another with capacity.
- Health of each floor (opensoma version, tools with a session, connection).

## Order and dependencies

```
0 Foundations ─┬─▶ 1 See everything
               ├─▶ 2 Hand-off ──▶ 3 Shared board ──▶ 4 Fronts and director ──▶ 5 Integration
               └─▶ 6 People and permissions (in parallel from 3) ──▶ 7 Costs and operation
```

- Stages **0, 1 and 2** are small or medium and already show "several offices" credibly.
- Stage **3** is the bet: from there on opensoma is a different product.
- Stage **6** can be brought forward if a company customer asks for it.

## Risks

- **It is a distributed system.** Synchronization, network cuts and two people deciding the same thing at once. That is
  why the design leans on git (which already solves that) and not on a server of its own.
- **Building too much before having users.** Each stage has to be used before the next one starts.
- **It depends on the project having a remote repository** every office can reach. Without it there is no meeting point.
- **Security.** Today the possible damage from another PC is zero because it only reads. Every write operation that is
  opened enlarges the surface: it comes with permission, test and record.
- **Git references of its own.** Some servers or company policies might restrict them. It has to be tried on GitHub,
  GitLab and Bitbucket before committing; the alternative is a dedicated branch, which breaks the rule of leaving
  nothing of opensoma in sight.
- **Work that is not code.** Document or spreadsheet projects that run today with `versioning: carpeta` have no git: to
  share them they would need a repository.

## What is not done

- A central server that stores customers' code or board.
- Shared or synced folders (OneDrive, Dropbox) as the meeting point: the guide already warns against it.
- Real-time editing of the same file from two offices.
- opensoma publishing or integrating without a person deciding it.

## Open questions

1. Is an organization **one shared account** or **several accounts** of people? (Defines stage 6 and affects stage 0.)
2. Do the offices always work on **the same repository**, or is a large project several repositories?
3. Is the director a person with a screen, a team of agents, or both?
4. Do projects **without git** need to be supported between offices, or is a repository required?
5. Where does a company's bridge run: opensoma's or one of the customer's own?
6. How is it charged: per floor, per office, per person?

## To start

When it is decided to begin: stage 0 and stage 1 together (they are small and do not touch security), with answers to
questions 1 and 2. Before stage 3, a short test of git references of its own on the three most used servers.
