# 21. Help between offices

When an office (a PC with opensoma) has finished its own work and has nothing to take from the sprint, **it helps the
ones still working**. In Scrum this is called *swarming*: the sprint ends when everything ends, so a free team joins
what is still open instead of waiting for the close.

> **Status:** done in the engine and the panel (November 2026), with its tests (including an end-to-end one with two
> PCs and a real remote). **It still has to be tried with real agents on several PCs.**
>
> With a single PC it does not show up: it needs the shared backlog ([doc 18](18-multi-office-proposal.md),
> [doc 20](20-backlog-sprints-retro.md)).

## Why

The backlog item is the smallest thing shared between PCs: one PC takes it, and its session does it entirely there
(its internal tasks, its working copies, its branch). If a PC got short items, it finishes earlier; what comes next
depends on items not closed yet, so it **has nothing to take** until the sprint closes. Meanwhile the other PCs have
sessions with internal tasks waiting their turn.

The answer is to share one level lower: the busy session **lends** internal tasks to the free PC.

## How it works

```mermaid
sequenceDiagram
  participant A as Owner PC (session of item P-3)
  participant T as Shared backlog (remote)
  participant B as Free PC
  B->>T: offers itself (offer: finished its work, nothing to take)
  A->>A: there are ready tasks that do not fit now
  A->>T: pushes the item's branch and lends TASK-4 (lend → A-1)
  B->>T: takes A-1 (helpTake, with its session's id)
  B->>B: help session: starts from the item's branch, does TASK-4 with its team (and reviews it)
  B->>T: pushes its branch and reports (helpFinish, with what it spent)
  A->>T: sees it came back (every minute)
  A->>A: merges B's branch into TASK-4; its team reviews it like any task
  A->>T: marked merged (helpMerged)
```

1. **The free PC offers itself.** Each time the panel reads the backlog (`helpTick` in `run/help.mjs`), if help is on
   and the PC is free —no session working, no item taken and unfinished, and no item it can take in the sprint
   (`isIdle`)—, it shows up in the board's `helpers`. When it stops being free, it leaves.
2. **The owner session lends.** In the tasks stage (`helpRound` in `run/engine.mjs`, every `HELP_EVERY_MS`, one
   minute), if it has ready tasks it cannot start now (no room) and there are free offices, it lends as many as free
   offices without a lent task. It pushes its branch to the remote (`pushBranch`) and leaves the help on the board
   (`lend`): the task, its text, the role that does it, the team and its packs, the branch and commit it starts from.
   In the session the task stays "running" with `lent` (another PC does it) and the session goes on with the rest.
3. **The free PC takes it** by itself (nobody needs to be looking at the screen: opensoma asks the panel for the
   backlog every minute, `watchBoard` in `desktop/main.cjs`, and notifies on the PC and the phone "This office is
   helping PC-A", `desktop/lib/board-watch.cjs`) (`helpTake`, with the id of the session that will do it) and the panel launches the
   **help session** (`OPENSOMA_RUN_HELP`). That session fetches the commit from the remote (`fetchCommit`), starts its
   branch there, **does not plan**: it creates a single task with what it was lent, does it with its team (with its
   review, if the team has one) and ends without close or delivery (the owner does those).
4. **When it ends** (`closeHelp`, in the runner) it pushes its branch and reports (`helpFinish`): done with the branch,
   or that it could not (and the owner does it). What it spent adds **to the item**, with its PC: the item's
   consumption is everything it cost.
5. **The owner merges it.** When it sees it came back, the task becomes a task that integrates that branch
   (`task.integrate`): it is merged into its copy and the task's owner reviews it with the notice "this task was done by
   PC-B" (it completes whatever is missing); then the usual route follows (tester, reviewer). At the end it is `merged`.

### What is lent (and what is not)

Only **plain**, **unstarted** and **ready** tasks (`lendable`):

- Not the ones that integrate a branch, the person's requests with their route, the corrections of a review that start
  at a middle role, nor the ones that already had attempts.
- **Not the ones other tasks wait for**: lending them would delay everything behind them. "Leaves" are lent.
- **Never the item's review or close**: those stay on the owner PC, which merges and reviews everything that comes back.
- One that came back undone (or was taken back) is not lent again (`noLend`).

You cannot know which files a task will touch before doing it: if what comes back clashes with the owner's work, it is
solved like any merge conflict (the task reaches its role with the conflicts marked).

### Nobody waits without need

- If the owner session runs **out of other things to do** and what it lent **nobody took**, it takes it back
  (`helpCancel`) and does it itself.
- If what it lent **was already taken** by another PC, it waits (checking every minute) while it goes on with the rest.
  If it is stopped, it stops waiting; when resumed, what was lent stays lent.
- **While the help session works, it reports that it is still going** every 5 minutes (`helpHeartbeat` in the engine →
  `helpAlive`, which records `helper.seen`). While it waits for an answer from the person it does not report: there
  may be nobody at that PC. If the helping PC goes **20 minutes without a sign of life** (`HELP_STALE_MS`: opensoma was
  closed, the connection dropped, its session waits for someone who is not there) and the owner runs out of other
  things to do, **the owner takes it back** (`helpCancel` with `stale`) and does it itself. If the helping PC comes
  back, it can no longer deliver it, and when it reads the backlog it stops its help session (`stopRecovered`). In
  **Pisos → Ayuda entre oficinas** such a task shows as «sin señales» (no sign of life).
- If the help session **does not start** (it cannot fetch the branch, the team does not fit), the runner returns the
  task to the owner right away. If it was cut off without reporting (opensoma was closed), the helping PC checks it when
  it reads the backlog (`settleHelps`): done, it delivers it; failed or never started (5 minutes without state), it
  returns it. A help session that is stopped or waiting for the person still belongs to that PC: it can be resumed.

## Which team helps: automatic or manual

The person picks it in **Pisos → Ayuda entre oficinas** (Help between offices) (`helpConfig` / `setHelpConfig`, in
`.opensoma/tablero/ayuda.json`, per PC and per project):

| Mode | What it does |
|------|--------------|
| **Automatic** (default) | It uses an installed team that has the role needed (first the one with the same name as the owner's). If there is none, it installs the owner's team from its pack, if that pack is in this project (`installPackTeam`). |
| **Manual** | It uses the team the person picked, with the tools they gave it (in Teams). If the task's role is not in that team, its main task role does it. |

If it cannot help with what it has (automatic with no team with that role nor its pack; manual with no team picked),
**the person is told what to do** in Pisos (`helpNeeds`): install the pack, or switch to manual and pick a team.

## The permission

Help is **off by default**. Turning it on ("Esta PC ayuda y presta tareas", This PC helps and lends tasks) is the
permission for that PC to push the help branches to the remote (the item's when lending, its own when finishing): they
are session branches (`feature/<id>`), never the main one. A PC with help off neither lends nor takes; what it already
lent it still merges.

The setting is changed only from that PC's screen: `/api/shared-board/help` is not in the phone's closed list nor in
another PC's (`desktop/lib/mobile.cjs`, with its test).

## The board

In the shared backlog (`board/shared.mjs`):

| Field | What it is |
|-------|------------|
| `helps` | The helps: `A-<n>`, the item and the task, its text, the role, the team and its packs, the branch and commit it starts from, the owner PC (with its session), the helping one (with its own), the status and what it delivered (branch, commit, note) |
| `helpSeq` | The numbering (it does not repeat even when old ones go; 300 are kept, settled ones go first) |
| `helpers` | The PCs offering themselves: `{ PC: { idle, team, at } }` |

Statuses: `open` (lent) → `doing` (another PC took it) → `done` (finished) → `merged` (the owner merged it); `failed`
(could not: the owner does it); `cancelled` (the owner took it back before anyone took it).

Operations: `offer`, `lend`, `helpTake`, `helpFinish`, `helpMerged`, `helpCancel` (and their functions `offerHelp`,
`lendTask`, `takeHelp`, `finishHelp`, `mergedHelp`, `cancelHelp`). Each checks who can: only the owner lends, takes
back and merges; only a PC that is not the owner takes; only the one that took finishes. The timeline gets
`help_lent`, `help_taken`, `help_done` and `help_failed` (Pisos → the project's progress).

## In the session

The events `help_lent`, `help_taken`, `help_back` and `help_returned` show in the owner session's activity. The help
session says in its order whom it helps ("Ayuda a PC-A: TASK-4 de P-3 — …") and carries `help` in its state.

## Code

| Part | File |
|------|------|
| The board: helps and free offices | `engine/src/board/shared.mjs` |
| The owner session: lend, wait, merge, take back | `engine/src/run/engine.mjs` (`helpRound`, `lendable`, `helpPending`) |
| The help session: start from the branch, a single task, no close | `engine/src/run/engine.mjs` (`newRun` with `help`, `cleanHelp`) |
| What talks to the board and the remote; the setting; picking the team; closing the help | `engine/src/run/help.mjs` |
| The runner: wires everything and reports at the end | `engine/src/runner/run.mjs` |
| Fetching a commit from the remote | `engine/src/run/git.mjs` (`fetchCommit`), `engine/src/run/workspace/index.mjs` |
| The free PC takes by itself and launches the session | `panel/src/lib/fs/shared-board-fs.ts` (`helpAlone`), `panel/src/lib/fs/runs-fs.ts` (`OPENSOMA_RUN_HELP`) |
| The setting | `panel/src/app/api/shared-board/help/route.ts` |
| The screen | `panel/src/components/floors/Help.tsx` (in Pisos), the events in `RunLive.tsx` and `Pulse.tsx` |
| Tests | `engine/test/help.test.mjs`, `engine/test/help-shared.test.mjs` (two PCs and a remote), `desktop/test/mobile.test.cjs` |
