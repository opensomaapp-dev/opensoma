# Proposal: one project, several offices

> **Status: implemented.** All eight stages (0 to 7) are done (November 2026). Each section describes what was
> built; at the end of each one is what **still has to be tried with several real PCs** and what was left out on
> purpose. The full list of what is untested is in [What is still untested](#what-is-still-untested).

> **What each thing is called today.** This document tells how it was built, in the words of that time. The
> interface now says **backlog** (the project board), **item** (a front), **sprint** (what can be done today) and
> **close the sprint** (integrate the fronts). Also, an item is no longer unlocked when the one it depends on
> finishes, but when **its sprint is closed**; and each close leaves a **retro**. All of that is in
> [20. Backlog, sprints and retro](20-backlog-sprints-retro.md). In the code the names did not change.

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

### Stage 1 · See the whole project from one place (small) — done

Read-only: no security change.

> **Done.** The panel's **Pisos** (Floors) screen (`/floors`, `panel/src/components/floors/ProjectFloorsPage.tsx`):
> this project on every PC of the account. It asks each floor for its `/api/mobile/summary` (already in the closed
> list) and `floorsOfProject` (`panel/src/lib/floors-project.ts`) takes from each one the project with the same
> identity and adds up sessions in progress, what awaits approval, tasks and 30-day consumption (total and per tool).
> This PC comes from `/api/project/overview`. A session of another PC opens in the Office; a floor with an earlier
> opensoma is flagged.
>
> **Done: the building.** At the top of Pisos the project is shown as a building (`Building.tsx`,
> `panel/src/lib/floors-building.ts`): one floor per PC, with its team's robots; the ground floor is the project
> board. This is the "map of floors": it lives in Pisos, not inside the Office game.
>
> **Done later: the game's building.** The Office, with the project on two or more PCs, starts in a building made with
> the game's art: one office per PC (two per floor), with its team inside, and the board's fronts as cubes on the
> ground-floor pavement, launched from there. (It was also on the phone's Pisos screen; later the game was removed from the app.) Detail:
> [16 · The Office](16-office.md), "The building".
>
> **Done: on the phone.** The app's **Pisos** screen (`mobile/app/src/app/floors.tsx`, with the math in
> `mobile/app/src/lib/floors.ts`): one floor for each PC linked to the phone that has the same project, with its
> session, its team and the project tasks it claimed; the ground floor is the board. It asks each PC for its
> `/api/mobile/summary` and the one being viewed for `GET /api/shared-board` (added to the closed list: view only).
> Tapping a floor switches to that PC.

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
>   on entering the floor. On the phone it is in the Pisos (Floors) screen (`mobile/app/src/app/floors.tsx`).

### Stage 3 · Shared board (large) — done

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
> - In the panel: the **El trabajo del proyecto** (The project's work) section of the Pisos screen
>   (`SharedBoard.tsx`, `/api/shared-board`), which asks again every 30 seconds.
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
> - The session **starts from the latest main branch of the repository** (`freshRemoteBase` in
>   `engine/src/run/git.mjs`: it fetches the remote and creates its branch from `origin/main`, without tracking),
>   not from the branch the folder was left on by the previous session. So it starts from what the other PCs already
>   delivered and nobody switches branches or pulls by hand. Unsaved changes travel to the new branch. It does not
>   apply when the session was told to start from another one (for example, an integration). With no remote, or if it
>   does not answer, it goes on from where the folder is and says so in the session console.
> - If the remote cannot be reached, the task stays "in progress" and the session says so: finish it by hand from
>   Pisos, or it is done on its own when the session is resumed and finishes again.
> - A session tied to a task cannot be launched from the phone (the closed list rejects it, with its test).
>
> **Done: carrying on offline.** Reading uses the last downloaded copy. A change that cannot reach the remote stays
> in a **queue** on the PC (`.opensoma/tablero/pendientes.json`) and the task shows as "not uploaded". When the
> connection is back, the queue uploads by itself, in order, before any other read or change.
> - The operations are the same when they upload right away and when they come out of the queue (`OPS` in
>   `shared.mjs`).
> - A task created offline has a provisional number; in the queue it is named by a key, and its final number is known
>   on upload (another PC may have used that number meanwhile). What was done to it afterwards follows it.
> - If meanwhile another PC did something that contradicts it (claimed that task), that change does not go in and a
>   **notice** is left (`.opensoma/tablero/avisos.json`), which the person dismisses on screen.
> - **Launching a session from a task does need a connection**: it is expensive work and, if another PC claimed it,
>   it would be done twice.
> - From the phone or another PC the board can be **viewed** (`GET /api/shared-board`); changing it cannot (closed
>   list, with its test). When the board has not changed, asking costs a single network round trip.
>
> **Done: telling others the board changed.** After a change, the PC sends `{ tipo: "novedad", tema: "tablero" }`
> through the bridge; the bridge passes it to the other PCs of the account and of the organization, and their screen
> reads again right away (`panel/src/lib/floor-news.ts`, `announce`/`onNews` in `desktop/lib/mobile.cjs`). The
> notice carries no content. Without the bridge, or with an outdated bridge, the 30-second poll still applies.
>
> **Done: shared memory** (`engine/src/memory/shared.mjs`). What one PC's team learns reaches the others through the
> same mechanism, in `refs/opensoma/memoria` (`board/shared-ref.mjs` is what both share).
> - Merging is adding: the same note said on two PCs is kept once; a note someone removed by hand is removed on all
>   of them (unless it is noted again later). Each note says which PC it came from.
> - It syncs when each session starts and finishes (`runner/run.mjs`). It waits little for the network and never
>   blocks.
> - Only in projects that already use the shared board: a single-PC project uploads nothing.
>
> **Untested in this stage:**
> - The custom git references against GitLab and Bitbucket (against **GitHub it was already tried** with a real
>   project: creating, claiming and finishing a task from a session).
> - The notice through the bridge with the bridge published (it was tried with the Cloudflare simulator).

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
> - **Spec sources do not conflict.** In `specs/fuentes/` each front notes where what it specified came from (the
>   link, the mapping), all in the same file: integrating two fronts always conflicted there. If the only conflict is in
>   that folder, both sets of notes are joined (`joinSources`: what is equal, only once) and the integration goes on;
>   the report says so. With any other conflicting file, it stops as always.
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

### Stage 6 · People, permissions and audit (large) — done

What a company asks for before buying.

> **Done: the organization** (`mobile/bridge/src/account.js`). Several people, **each with their own account**.
> - One account creates it, becomes its owner and keeps the member list, each with a **permission** and an office (a
>   text). Each member only stores which organization they belong to. An account is in a single organization.
> - Permissions, from least to most: **mirar** (view) · **lanzar** (launch: resume, stop, unblock and launch
>   sessions) · **aprobar** (approve: also approve, request changes and answer questions) · **administrar** (manage:
>   also add and remove people).
> - A member's PCs see the others' as floors and link to them as viewers. The bridge tells the PC who is asking
>   (`miembro`), not what they are allowed to do.
> - In the panel: the organization section in Pisos (`Organization.tsx`).
>
> **Done: directing another PC remotely** (`allowedRemote` in `desktop/lib/mobile.cjs`). Besides viewing, another PC
> can act on a session, with a **closed list shorter than the phone's**:
> - approve or request changes, and answer a team question: from "aprobar";
> - resume, stop, give a hint, skip a task and launch an order: from "lanzar";
> - nothing else: not changing a role's tool, publishing, chats, the architect, attachments, the project board or
>   deleting.
> - **The PC receiving the request decides**, by the member's permission (it asks the bridge and remembers it for a
>   minute). Another PC of the same account is the same person: it can do everything on that list. A member who is no
>   longer in the organization can do nothing, not even view.
> - In Pisos, each session of another PC has Approve, Request changes, Stop or Resume. If the permission is not
>   enough, the other PC says so.
> - What is done this way is recorded with the requester's account and their PC's name (`via: "pc"`).
>
> **Done: end-to-end encryption in the bridge** (`desktop/lib/e2e.cjs`, `mobile/app/src/lib/e2e.ts`).
> - Each end (the PC, each phone, each other PC) has a key pair. The bridge hands out the public ones and **passes
>   encrypted requests and responses without reading them**: it sees who talks to whom and how much it weighs, not
>   what.
> - **So the bridge cannot swap the keys**: the QR code carries the PC's public key and a secret that does not go
>   through the bridge; with it the PC verifies the phone's key. Without QR (linking through the account, or another
>   PC), the key is accepted the first time and stays **pinned**; both ends show a safety code to compare.
> - A device with a key **cannot request unencrypted** (the bridge cannot downgrade it to plain text); each request
>   carries its time and is not accepted twice; the response names the request it answers.
> - Earlier links keep working unencrypted and switch by themselves when the app is updated.
> - **What it does not encrypt**: notifications to the phone (push: a title and a short text, they go through the
>   push service) and the names of the PC and of its open project that the bridge shows in the PC list.
>
> **Done: the audit** (`engine/src/run/audit.mjs`, section in Pisos, `/api/audit`). A list of who requested,
> approved or changed what, from where and when, downloadable as a spreadsheet (CSV).
> - It gathers the actions on this PC's sessions (with account, PC and whether it came from the window, the phone or
>   another PC), the project board changes (from **all** PCs: each change is a commit with its author) and the
>   integrations.
> - Actions on another PC's sessions are on that PC: each one audits its own.
>
> **Left out on purpose:**
> - The permission is **one per person in the organization**, not a different one per project.
> - Each person's "office" is a piece of data that is shown; it does not group PCs or change permissions.
> - Permissions are not a barrier on the repository: whoever can push to the remote repository can change the board
>   with git. What they control is what one PC lets another do through the bridge.
> - A permission change takes up to a minute to apply on PCs that had already looked it up.

- **Organization** with several accounts, and each person belonging to an office.
- **Permissions per person**: view, launch, approve, administer; per project and per office.
- **Directing another office remotely** (before, another PC could only look): extend the closed list, operation by
  operation, with its test and according to the requester's permission.
- **End-to-end encryption in the bridge**: a prerequisite before anything more than a summary or an order goes
  through it.
- **Audit**: who requested, approved or changed what, in which office, exportable.

*Done when:* a person with permission approves from their office a step of another one, it is recorded, and someone
without permission cannot.

### Stage 7 · Costs and operation (medium) — done

> **Done: what each front spends** (`board/shared.mjs`, `run/project-task.mjs`).
> - A session launched from a front reports to the board what it spent (when it finishes, when it stops and when it
>   is left waiting for quota), per session, with its PC and how much each tool put in. Reporting twice does not add
>   twice.
> - **Sessions that did not come from an item** (the planning that builds the backlog, a standalone one) are also
>   project consumption: when any session ends, the runner uploads what this PC's sessions spent that has not been
>   reported yet (`reportLooseRuns` in `run/project-task.mjs`, with the board's `spend` operation; what was reported
>   is noted in `.opensoma/tablero/gastos-informados.json`), and the panel checks it now and then when reading the
>   board (so the ones that ended before this also come in). They go in the board's `loose`, per session; past 200,
>   the oldest are merged per PC and per tool so the total does not drop. They add to their PC (the machine name; the
>   account arrives in `OPENSOMA_RUN_BY`), to their tool and to the total, and in Pisos they go in a "No item" row.
>   Only in a project that already uses the shared board: with a single PC nothing is created on the remote.
> - `boardCosts` adds it up per front, per PC and per tool. Since it comes from the board, it shows even if the other
>   PCs are off. In Pisos: the **Consumo del proyecto** (Project consumption) section (`Costs.tsx`).
> - **It is measured in tokens**, which is what almost every tool reports (`tokensOfLog` in `run/observability.mjs`
>   reads them from each step's output; the session adds them up in `state.tokens`). Few report the cost in dollars
>   (Claude Code): on its own it left at zero a front done entirely with the others. Dollars are shown next to it,
>   small, where some tool reported them. Kiro does not report tokens: the screen says so and its work is not in
>   the count.
>
> **Done: consumption caps.** Each front can have a cap (when creating or editing it) and each PC its own in the
> project (in Costs). With the cap reached no other session is launched for that front, or from that PC; and the
> running session gets what is left and **stops before the next step** (`state.projectTask.budgetTokens`).
> - Caps are written **in millions of tokens** (`budgetTokens` on the front and on the PC): that way they stop any
>   tool that reports tokens, not only the one that reports dollars. A dollar cap set with an earlier version
>   (`budgetUsd`) still holds.
> - The team still has no dollar cap of its own (with monthly paid plans that "cost" is an equivalent): the only one
>   that stops a session is this one, set on purpose by a person on a front or a PC.
>
> **Done: out of quota.** When a session is left waiting for its tools' quota to renew, its front says so on the
> board ("dev out of quota until 18:00") and **Move to another PC** appears: it is released and assigned to the one
> chosen. The session does not move by itself: on the other PC a new one is launched, which can start from this one
> if it is published.
>
> **Done: the state of each floor.** Each PC reports its opensoma version (with its summary, `salud`) and its ready
> tools (`/api/onboarding`). Pisos shows it on each floor and warns if a PC has a different version.
>
> **Done: each office's quota.** With its state, each PC reports which tools it has **out of quota** now and until
> when (`salud.sinCupo`, from `desktop/lib/quota.cjs`, which reads what the engine notes in `limits.json`). The
> other PCs and the phone get it with the summary they already asked for: there is no new request in the closed
> lists. Pisos shows it on each floor; when a front stops out of quota, it says which offices have quota for that
> tool now (`whoCanTake` in `panel/src/lib/floors-quota.ts`: online, reporting their quota and without that tool
> exhausted), and when choosing whom to move it to it marks the ones that have none either. Unlike the board, this
> is known only for PCs that are **on**: one that is off cannot take the front anyway.
>
> **Done: project progress** (`board/insight.mjs`; in Pisos, `Pulse.tsx`). It answers, without going office by
> office, whether the project **will make it** and **where it is stuck**. Everything comes from the board, so it
> shows from any PC and from the phone even if the others are off.
> - **The log** (`log` in the board): each operation leaves an event (who created, took, released, moved, finished
>   or reopened what; when it stopped out of quota or was left waiting for a person, and when it went on). It keeps
>   the last 200: it travels whole in every change. It is the **timeline**; what predates the log is inferred from
>   each front's dates. A change made offline carries the time it was made, not the time it was uploaded.
> - **Each front's times** (`times`): how long it worked, how long it was out of quota and how long waiting for a
>   person, how many times it stopped and how many it was reopened. The session also adds its **rounds** (`loops`:
>   the times the reviewer or the tests sent a task back to whoever did it). It is the **health of the front**.
> - **Waiting for a person** (`waiting`): a front's session says when it is left waiting for an approval or a
>   question, and when it goes on (`projectTaskEvents`). From another PC you see that the front is not moving
>   because someone has to answer, and for how long.
> - **Worth a look**: a front asks for attention if it has been 30 minutes out of quota or waiting for a person, if
>   it reached its cap, if it has been in progress for more than a day or if it has been ready for two days and
>   nobody took it (`ATTENTION_MS`).
> - **Progress against the date**: the fronts finished per day over the last 7 (or since it started, if the project
>   is newer) and, at that pace, when the last one finishes. The **target date** (`deadline`) is set in Pisos and
>   every PC sees it. If none was finished in those days there is no pace: no date is made up.
> - **Clashes between fronts** (`clashes`): each session reports, along with its consumption, **what it touched**
>   (`work`, from `workOf` in `run/project-task.mjs`): the files its branch changed since it started and, with the
>   impact map (`map/impact.mjs`), the files that use what it changed. The board crosses the fronts in pairs: those
>   that changed the same file, and those that changed a file that uses something the other changed. It shows
>   **before** integrating. When an integration merges fronts without clashing it marks them (`markIntegrated`)
>   and they stop being flagged against each other. Up to 150 files are kept per front; the session reports it
>   when it finishes, stops or is left waiting (not on every step: each report is a trip to the remote).
> - **Consumption efficiency** (`efficiency`; in Pisos, inside **Consumo del proyecto**): the average tokens of a
>   finished front, how much went into **repeating** (`redoTokens`: the steps where a role went back to a task it
>   had already worked on, because the reviewer sent it back, the tests failed or the tool failed) and, per role,
>   how much each tool uses per step and what share of its steps was repeating (`effortOf`).
> - **Requests between offices** (`requests` on the board; `board/requests.mjs`; in Pisos, `Requests.tsx`): one
>   office needs something another one does (a fact, a file, a decision: it is **agnostic**, a text and, when it
>   applies, the project files where it is). The request stays on the board (`ask`), visible to every PC, and can be
>   tied to the **question holding a session**. The other office **answers** it (`answer`) or says it is **not
>   ready yet** and which front will deliver it (`hold`): it waits, and when that front finishes it is **answered by
>   itself** with what it delivered, its note and the branch where it is. On the asking side, `deliverRequests`
>   answers the question (the session carries on by itself), writes it to the project **memory** and leaves the
>   events in the session; the **note on the task** is left by the engine when it receives the answer, as with any
>   answer from the person. Everything goes to the board log (`requested`, `request_waiting`, `request_answered`,
>   `request_cancelled`). It does not use the bridge: each PC reads and writes the board through the repository.
>   - **The You that answers by itself** (`board/request-auto.mjs`): when a request reaches an office and nobody
>     answered it, that PC's default AI looks at its office's fronts and the project files, in a **read-only** step,
>     and decides: it has it (it answers, with the files that exist), an unfinished front will deliver it (it puts it
>     on hold) or it does not know (left for the person). If it asks **how that office is doing** (progress, whether
>     it makes the date), the AI answers it with the board (the office's fronts and the project's pace); and if there
>     is no AI, it fails or does not know, it is answered anyway with those numbers (`statusAnswer`, in Spanish or
>     English depending on the request): another office is not left waiting for something the board already says. Once per request; it is turned off per PC and per project
>     (`setAutoAnswer`, the switch in the section). The answer is marked as automatic.
>   - **From the game** (`OfficeAsk.tsx`): the "Pedidos entre oficinas" button in the Office, or "Pedirle algo a
>     esta oficina" when you entered another PC's office, opens the conversation with that office and the new request.
>   - **In the building** nobody is shown crossing from one office to another. It used to be shown (the person of the office that answered went to the other one and came back) and was removed: each PC started that walk when it **found out** about the answer —on fetching the board from the repository, each at its own time— and ran it on its own clock, so on one PC it was seen earlier, later or not at all; it showed something that was not happening the same way in the other office. What happened with the request is seen where it is true for everyone: in the video call, in the requests list and in the Diary.
>   - **From the phone, without going back to the PC**: in Pisos (`office-requests.tsx`) you see the requests and
>     ask, answer, put on hold, withdraw and turn "answers by itself" on or off; and on the **agent's question**
>     (`question-card.tsx`) there is a "Pedírselo a otra oficina" button that creates the request tied to that
>     question. It is the only thing on the board the phone can change (`REQUEST_OPS` in the `allowed()` closed
>     list, with its test). Later **Meet** was added (`mobile/app/src/app/meet/`): a
>     conversation with each office's You, built from these same requests.
>   - **Notifications, even when nobody is watching the screen** (`desktop/lib/board-watch.cjs`, `watchBoard` in
>     `main.cjs`): every minute opensoma asks the open project's panel for the board. With that the panel delivers
>     the answers that arrived and answers by itself what it can, and what is new is notified on the PC and on the
>     phone: another office asks this one for something, or a standalone request was answered (or put on hold).
>     Requests tied to a session notify through it (`office_waiting` and `office_answer` in `run-watch.cjs`).
> - **Project wrap-up** (`summary`, from `summaryOf`; in Pisos, `Closing.tsx`): on one sheet, how long it took (from
>   when the first front was taken to when the last one finished, or until now), the time worked (the sum of what
>   each front was taken) and paused, how many sessions ran, the tokens and what went into repeating; and the same
>   by PC and by front. Sessions and tokens go to the PC that ran each session; a front's time, to the PC that holds
>   it or finished it (if it went through two, all of it to the last one). It only counts the sessions launched from
>   a front, which are the ones that report to the board. On the phone it is one sentence, in Pisos.

- Consumption per project, per office, per front and per tool, adding up every floor.
- Spending caps per front and per office.
- If an office runs out of quota on a tool, suggest moving the front to another with capacity.
- Health of each floor (opensoma version, tools with a session, connection).

## What is still untested

Everything above has automated tests (with real git between two folders, and with the bridge in the Cloudflare
simulator). What could **not** be tried without the real equipment:

- Three real PCs and a phone on the same project, with the bridge published.
- The encryption on a real phone (in the tests, the phone's module runs in node against the PC's).
- The phone's Pisos screen on a handset.
- An organization with two real accounts.
- A real director session (programa pack) and an integration against GitHub.
- GitLab and Bitbucket.

**For it to work you need**: the same opensoma version on every PC, **publishing the bridge** (organizations, notices
and encryption are in it) and **building the phone app again** (the encryption adds a native module, and there is the
new screen).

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
- **Security.** Before, the possible damage from another PC was zero because it only read. Now another PC can act on
  a session: it is a short closed list, with permission, test and record, and everything going through the bridge is
  encrypted. Every operation added enlarges the surface.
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

1. ~~Is an organization **one shared account** or **several accounts** of people?~~ Several accounts, one per person
   (stage 6).
2. Do the offices always work on **the same repository**, or is a large project several repositories?
3. ~~Is the director a person with a screen, a team of agents, or both?~~ Both: a team proposes and a person
   approves (stage 4).
4. Do projects **without git** need to be supported between offices, or is a repository required?
5. Where does a company's bridge run: opensoma's or one of the customer's own?
6. How is it charged: per floor, per office, per person?

## To start

When it is decided to begin: stage 0 and stage 1 together (they are small and do not touch security), with answers to
questions 1 and 2. Before stage 3, a short test of git references of its own on the three most used servers.
