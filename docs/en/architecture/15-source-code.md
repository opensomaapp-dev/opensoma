# 15 · Source code structure

What is in each folder and in each file of the repository, and what it is for. It is the map to find where to touch. How
the pieces fit together is in [01](01-overview.md); each area has its document (engine 02, teams 03, adapters 04…).

> **Keep it up to date:** a new, moved or deleted file is reflected here in the same change (in both languages).

## Root

| Path | What it is |
|------|--------|
| `engine/` | The **engine** (Node ≥ 22, ESM `.mjs`, not compiled): teams, sessions, board, library, packs, architect. The panel (importing it with `@opensoma/*`) and the internal runner use it |
| `panel/` | opensoma's **interface** (Next.js 16) |
| `desktop/` | **opensoma**, the desktop app (Electron, CommonJS `.cjs`), and its installers |
| `mobile/app/` | The **phone app** (Expo / React Native) |
| `mobile/bridge/` | The **bridge** between the phone (and the account's other PCs) and opensoma (Cloudflare Worker) |
| `mobile/run-phone.ps1`, `run-local.ps1`, `stop-local.ps1`, `test-notification.mjs` | Start everything to test with a real phone or with the emulator, turn it off, and send a test notice |
| `assets/tools/`, `assets/integrations/` | Generators of the tools' and the integrations' icons (for the panel and the app) |
| `assets/brand/` | The opensoma icon (the neuron): `icon.py` makes it in Blender (`render/`), and `generate.mjs` spreads it across the desktop app, the panel and the phone, with its flat version for small sizes |
| `docs/es/`, `docs/en/` | Documentation in Spanish (reference, with Spanish names) and English (with English names; the correspondence, in `docs/equivalencias.md`) (guide, integrations, features, architecture, phone, desktop, development) |
| `package.json` | Only shortcuts to develop (`install:all`, `build:panel`, `desktop`, `test`, `lint`); each part has its dependencies in its folder |
| `AGENTS.md` / `CLAUDE.md` | Instructions for AI agents that work in this repository |

## `engine/` — the engine

The paths in this section are from `engine/`.

### `bin/opensoma.mjs` and `src/runner/` — the internal runner

It is not a tool for the person: the app and the panel launch it in a separate process for what has to continue even if
the window closes, and the AI tools use it as an MCP server.

| File | Launched by | What it does |
|---------|----------|----------|
| `bin/opensoma.mjs` | — | Serves `mcp` (the board) and `flujos-mcp` (the n8n flows) directly; the rest goes to `src/runner/` |
| `src/runner/index.mjs` | — | Dispatches: `run …`, `team propose`, `init`; anything else says the program is internal to the app |
| `src/runner/run.mjs` | The panel (`runs-fs.ts`, `chat-fs.ts`, `tool-chat-fs.ts`) | `run "<order>"` starts a session; `run approve/reject/resume <id>`; `run chat` and `run tool-chat`. Before working it checks the team (`preflight`: tools, Ollama, keys, connected integrations) and compiles it |
| `src/runner/propose.mjs` | The panel (`architect-fs.ts`) | `team propose <proposal>`: runs the team architect |
| `src/runner/init.mjs` | opensoma (`main.cjs`, `new-project.cjs`) | `init`: prepares the project (`.opensoma/library`, `project.yaml`, `AGENTS.md`, git exclusions) |

## `engine/src/run/` — the engine and what a session uses

| File | What it does |
|---------|----------|
| `engine.mjs` | **The engine**: stages (planning, tasks, closing, delivery), steps, send-backs, approvals, fallback and **rescue** between tools, verification, report |
| `runners.mjs` | **Execution adapters**: how each tool is launched (`BUILDERS`, the catalog's generic adapter), how its output is read (`parse*`, `*Activity`), session and account checks (`*Login`), the real cause of OpenCode/Kilo errors (`opencodeCause`) |
| `prompts.mjs` | Builds each step's instruction: order, specification, **specification index**, task, what is already known (`project.yaml` + memory), what the earlier roles left (`earlierBlock`), what changed in the session for the closing, changes, "Qué toca este cambio", guide to review without exploring |
| `limits.mjs` | Detects out of usage, expired session and configuration errors; stores the exhausted ones (`limits.json`, `auth.json`) |
| `accounts.mjs` | Remembers which account each tool was seen with; if it changes, deletes what was noted for the previous one |
| `usage.mjs` | Each plan's usage according to what each tool reports, and when it runs out at the current pace (`projectWindow`) |
| `consumption-alerts.mjs` | Odd usage notices when each step finishes: giant output, task or session far above the usual |
| `recovery.mjs` | Diagnosis of a halted session and how to unblock it |
| `relay.mjs` | Hand-off between PCs: publish a finished session to the remote repository (its branch and its hand-off: in `refs/opensoma/sesiones/<id>`, or in the project's opensoma repository if it is connected), list the published ones and bring one to start from it (`publishRun`, `listPublished`, `bringRun`). See [18](18-multi-office-proposal.md) |
| `../repos/sign-in.mjs` | Signing in with the browser (GitHub and GitLab, also on an own server) to access an opensoma repository: the app registration per server (`appFor`, `saveApp`, and `registerApp`, which works out by itself whether the server is GitHub or GitLab and checks the identifier), asking for the code and waiting (`startSignIn`, `waitSignIn`), renewing (`refreshAccount`) and signing out (`signOut`). `../repos/refresh-cli.mjs` is the separate process that renews a session about to expire |
| `../repos/invite.mjs` | The invitation to an opensoma repository: the code without secrets (address, name and the server's registration) one PC passes to another so nothing is entered by hand (`makeInvite`, `openInvite`) |
| `../repos/credentials.mjs` | The account (user and access token) the person enters in opensoma to sign in to an opensoma repository: stored encrypted in `~/.opensoma/repositorios-claves.json` and handed to git only through the environment, for that address (`saveAccount`, `withAccount`, `gitAuthEnv`) |
| `help.mjs` | **Help between offices**: this PC's setting (`helpConfig`, `setHelpConfig`: on, automatic or manual and its team), what the engine uses to lend tasks from an item's session (`helpDeps`: lend by pushing the branch, see what came back, take back, report it was merged), the free PC's part (`helpTick`: offer itself, pick the team with `helpTeam`, take the help; `settleHelps`: return the ones that do not move) and closing the help session (`closeHelp`: pushes its branch and reports). See [21](21-help-between-offices.md) |
| `project-task.mjs` | A session tied to a task of the project board: the task that arrives on launch (`OPENSOMA_RUN_PROJECT_TASK`, with what it has left to spend), marking it done on the shared board when it finishes (`closeProjectTask`, called by the runner) with what it spent, and telling the board when it is left waiting for quota (`projectTaskEvents`, what the runner listens to from the engine). It also uploads what sessions without an item spent (`reportLooseRuns`). Where an item's session starts from (`itemBase`: the last sprint's branch if its PR was not merged, or the main one, plus the branches its dependencies delivered) and **delivering** the item when it finishes (`deliverItem`: publishes its branch, no PR) |
| `audit.mjs` | The project **audit**: who requested, approved or changed what, from where and when, gathering people's actions in the sessions, the project board's history and the integrations (`auditLog`); and as a spreadsheet (`auditCsv`) |
| `integrate.mjs` | **Integration between offices**: joins into a new branch the branches of the finished fronts, in the program's order, in a separate working copy (the project folder is not touched). If two fronts conflict, it leaves nothing half-done and creates the conflict task for the owning PC; a front whose branch is inside another one's comes in with that other. It compares each contract between the front that delivers it and those that depend on it (`contractIssues`), and can start from a previous integration (`onto`, `integrationBases`). The result stays as a finished session |
| `../board/shared.mjs` | The project board, shared between PCs through the remote repository (`refs/opensoma/tablero`): create, take, release, move to another PC, finish. Operations are changes on the document (`OPS`): they upload right away or, offline, stay in a queue on the PC that uploads by itself on return (what no longer fits is left as a notice). Each task is a **front**: which ones it depends on, which PC it belongs to, what it delivers (its contracts) and its spending cap; `withProgram` computes what waits for what and the integration order, and `boardCosts` what was spent per front, per PC and per tool |
| `../board/shared-ref.mjs` | What the board and the shared memory have in common: a file in a custom git reference of the remote repository, fetched, changed and pushed without forcing (if another PC pushed first, the operation is applied again). `OfflineError` when the remote cannot be reached |
| `../board/ref-store.mjs` | A file in a reference of a remote repository: fetched, changed and pushed without forcing (if another PC pushed first, it is applied again). It knows nothing about projects: used by `shared-ref.mjs` and `repos/opensoma-repos.mjs` |
| `../repos/opensoma-repos.mjs`, `../repos/link.mjs` | **The PC's opensoma repositories** (where what opensoma shares goes, apart from the work): the list, the connection test (`probeRepo`), whether it is private (`visibility`, `assertPrivate`), a repository's projects and connecting a folder (`linkProject`); `link.mjs` is the `.opensoma/repositorio.json` file. See [22](22-opensoma-repositories.md) |
| `../board/sprint.mjs` | **Closing the sprint** of a multi-office project: looks at what goes in (`sprintClosePlan`), integrates the branches (`integrate.mjs`), opens **a single pull request** with the whole sprint (`openSprintPr`: pushes the branch as `sprint/<n>` and opens it with `gh`), closes on the board (`closeSharedSprint` in `shared.mjs`: what is finished stays in its sprint, with its branch and its PR, and what was not finished moves to the next one) and leaves the retro's facts in `specs/scrum/retro/sprint-<n>.md`. If the integration clashes, the sprint is not closed. Also the retro's outward side: deciding an action (accepting it notes it in the project memory) and reading, adding or discarding what the Scrum team proposes (`specs/scrum/retro.json`). See [doc 20](20-backlog-sprints-retro.md) |
| `../board/retro.mjs` | A sprint's **retro**, with no AI and no disk: the facts (`retroFacts`: times, returns, repeated steps per role and tool, quota stalls, unanswered requests, what the integration reported), one action for each number that went over the line (`retroActions`, `LIMITS`) and the Markdown the Scrum team reads (`retroMarkdown`) |
| `../board/insight.mjs` | **Project progress**, over the shared board: progress against the target date (pace and when it ends), the health of each front (what it is doing, how long it worked and how long it was paused, its rework, whether it is worth a look), the timeline, the **clashes** between fronts that touched the same things and the **efficiency** of consumption (what went into repeating, each tool in each role). No network or files: sums over the document |
| `../board/requests.mjs` | **Requests between offices**, on the asking side: `requestFromOffice` (leaves the request on the board, tied to the question holding a session), `deliverRequests` (when the other office answers, or when the front that was going to deliver it finishes: it answers that question by itself, writes it to memory and leaves the `office_request` / `office_waiting` / `office_answer` events in the session) and `watchRequests` (what the session does while it waits). The requests are stored in `board/shared.mjs` (`requests`: `ask`, `hold`, `answer`, `cancel`) |
| `../board/request-auto.mjs` | **The You that answers by itself**: a request reached this office and nobody answered it; the default AI looks at its fronts and the project files (read-only) and answers it, puts it on hold for a front or does nothing (`autoAnswerRequests`, once per request); "how is it going?" is answered with the board, with or without AI (`statusAnswer`). It is turned off per PC and per project (`setAutoAnswer`) |
| `../board/meet-answer.mjs` | **The You that answers in Meet**: this office is spoken to and nobody is there. `answerMeet` answers how the work is going from the board and the sessions (no AI) and anything else with a read-only step of the default AI, with the board, the sessions, the tasks and the project files as context; if it does not know, it says so. `canAnswerMeet` says whether there is something to answer with. See [19](19-meet-calls.md) |
| `../board/plan.mjs` | The **proposed fronts** of a director (a team of agents leaves it in `specs/programa/frentes.json`): reading it tolerantly, and adding it to the project board (all fronts in one change) or discarding it when a person decides |
| `dispatch.mjs`, `dispatch-suggest.mjs` | Dispatcher: whose turn a request from the person is |
| `questions.mjs` | An agent's questions to the person (the app or the phone answers them) |
| `handoff.mjs` | Take control of a step and give it back |
| `console-guard.mjs` | Console guard (Windows): cuts a step that opens windows |
| `verify.mjs` | Runs the team's verification (`verify:` in team.yaml) |
| `git.mjs` | The orchestrator's git: own worktrees, integrate, conflicts |
| `workspace/index.mjs`, `workspace/versions.mjs` | Where the team works: git worktree or folder with own versions |
| `board.mjs` | The board as the engine sees it |
| `observability.mjs` | AI usage of each call (tokens, cost, credits, model) and its **giant outputs** (`bigOutputs`) |
| `reads.mjs` | The agents' file reads: how much was reread (measurement of the token saving) |
| `projects-overview.mjs` | A project's summary for opensoma's and the phone's home (usage per day, sessions, the one working, what needs your attention —`attentionOf`—, finished tasks and rework to compare projects) |
| `skill-read.mjs`, `skill-usage.mjs` | Which skills each agent really opened; which skills each role has |
| `run-time.mjs` | Time a session really worked |
| `activity-filter.mjs` | Filters the internal mechanics (reading the prompt) out of the live activity |
| `pr-review.mjs` | Handle the review of the PRs the order names: reads with `gh` what is pending (review that asked for changes, unresolved threads) |
| `review.mjs`, `revision.mjs` | Reviewer: the person's comments on a delivery and what it needs to review it |
| `code-review.mjs` | Comments from the code editor (Code screen) |
| `chat.mjs`, `tool-chat.mjs`, `tool-console.mjs` | Chat with a role, direct chat with a tool, a tool's native console |
| `attachments.mjs` | The chats' attachments (screenshots, PDF, spreadsheets) |
| `doctor.mjs` | Full check (tools, sessions, accounts, connections, models) |

### `engine/src/team/` — teams

| File | What it does |
|---------|----------|
| `spec.mjs` | `team.yaml`'s format and its validation (`parseTeamYaml`, `normalizeTeam`, `toolChain`) |
| `build.mjs` | Several teams per project, compile them all (`buildTeam`), packs' context per team, install packs' teams |
| `adapters.mjs` | `team.yaml` → each tool's files (agents, skills, MCP) |
| `skill-files.mjs` | Which files in a skill's folder are text and get copied to each tool (`references/`, `assets/`, `scripts/`), and their size cap |
| `cards.mjs` | Each agent's cards for a session, for the Office (`roleCards`): its tool and the backup ones, its skills with name and description, and its integrations |
| `render.mjs` | A role's instructions, common to all the tools (protocol, skills, rules; how to spend less: map, short outputs, skills) |
| `share.mjs` | Share a team between PCs (`.soma-team.json`) |

### `engine/src/architect/` — Build with AI

| File | What it does |
|---------|----------|
| `index.mjs` | Proposals: create, run the architect, validate (one or several teams), install as a project pack (`applyProposalAsPack`: `.opensoma/packs/<name>/`, imported like any pack and with the teams tied to it) and save as pack |
| `instructions.md`, `skills/<name>/SKILL.md` | The architect's knowledge (content, not logic): its system prompt (who it is and its six-step method) and its six skills, one per step (`ARCHITECT_SKILLS` in `index.mjs`, which gives them to it like to any agent). `validateProposal` reviews what is broken and what is weak in each proposal (short instructions, empty or unused skills…) and sends it back; `designWarnings`, what is worth telling the person |
| `context.mjs` | What it knows about the project: integrations, map, specifications, packs, teams and how they verify |
| `rehearse.mjs` | Rehearsal: installs and compiles the proposal in a copy of the project before showing it |
| `export-pack.mjs` | Saves the proposal as a reusable pack (`.opensoma/packs/<name>/` + `.zip`, with its content in `.opensoma/`), with its user manual (`MANUAL.md`) |

### `engine/src/map/` and `engine/src/memory/` — token saving

| File | What it does |
|---------|----------|
| `map/index.mjs` | Project map (`.opensoma/mapa.json`): structure, symbols of 15 languages, search and uses, for the MCP tools `mapa`, `buscar`, `simbolos`, `donde_se_usa` |
| `map/impact.mjs` | "Qué toca este cambio" (What this change touches): from the diff, which definitions changed, who uses them and which tests cover them |
| `map/brain.mjs` | The brain as a graph for the Memory screen: the project's areas, links by what was read together, notes per area and an area inside |
| `map/relations.mjs` | The project's relations taken from the text (who names each definition or file): architecture between areas, a file with its impact, a definition's galaxy, search definitions |
| `memory/store.mjs` | Project memory (`.opensoma/memoria.json`): what the agents note with `recordar` |
| `memory/shared.mjs` | The **shared memory** between a project's PCs (`refs/opensoma/memoria`): merging this PC's with the others' (`syncMemory`, when a session starts and finishes). The same note is kept once; what was removed by hand is removed on all of them |

### `engine/src/board/`, `engine/src/specs/`, `engine/src/flows/`

| File | What it does |
|---------|----------|
| `board/store.mjs` | Native board: one task per file in `.opensoma/board/tasks/` |
| `board/mcp-server.mjs` | **The `opensoma` MCP server** the agents use: board, specifications, map, memory |
| `board/import-backlog.mjs` | Imports a Backlog.md board |
| `specs/store.mjs` | Native specifications in `specs/<area>/<name>.md` |
| `specs/import-openspec.mjs` | Imports specifications from OpenSpec |
| `flows/store.mjs`, `schema.mjs`, `call.mjs`, `mcp-server.mjs` | n8n flows (or any webhook) as MCP tools for the agents |

### `engine/src/tools/` and `engine/src/lib/` — catalog and utilities

| File | What it does |
|---------|----------|
| `tools/catalog.mjs` | **Catalog of AI tools** (38): name, installation, login, account, the generic adapter's flags, MCP |
| `lib/office-looks.mjs` | Each agent's **look** in the bright office (how the person dressed it), per role, in `.opensoma/oficina/aspectos.json`: `readOfficeLooks`, `writeOfficeLook`, `cleanLook` |
| `lib/secrets.mjs` | Encrypted keys in the user's folder; never in the project |
| `lib/secret-scope.mjs` | Which integration keys do not reach an agent: those of the MCP servers its role does not have (`secretsOutOfScope`), for the tools that load MCP servers per agent; and the environment without them (`withoutSecrets`) |
| `lib/connections.mjs` | **The project's connections** (`.opensoma/conexiones.yaml`): the services set up as MCP without depending on any team (Settings → Integrations, or from Build with AI when the architect asks for access to a link in the request). The architect (`projectIntegrations`) and the teams use them; without keys, only `${NAME}` |
| `lib/mcp-oauth.mjs` | OAuth login of remote MCP servers (Notion, Linear, Atlassian…) and their current access |
| `lib/mcp-tool-login.mjs`, `lib/mcp-login-hosts.mjs` | MCP servers where each tool signs in (Figma…) |
| `lib/mcp-probe.mjs` | Tests an integration's connection |
| `lib/mcp-npx.mjs` | Preinstalls the `npx` MCP servers for tools that cannot download them (Codex) |
| `lib/spawn-safe.mjs` | Launch processes without injection (Windows' `.cmd` files) |
| `lib/system-path.mjs` | Rereads the system's PATH (programs installed after opening opensoma) |
| `lib/tool-models.mjs` | Models available in each tool (asking the tool) |
| `lib/ollama.mjs` | Manage an Ollama server's models |
| `lib/library.mjs`, `lib/pack-library.mjs` | The project's library (`.opensoma/library/`) and each pack's folder |
| `lib/core-packs.mjs` | **The teams that ship with opensoma** (scrum, in `engine/pack/core/`): `ensureCorePacks` installs them and keeps them up to date in every project (when preparing it, when opening it and before each session); `coreTeamYaml` writes the team from the pack keeping each role's tool and adding the project's sources |
| `lib/pack-install.mjs` | **Install a pack** (`.zip` or `.rar`) in a project: its library, the rest, the bindings, its team if there is none, and recompile (`installPackArchive`). The panel has its own importer with the same contract |
| `lib/pack-merge.mjs`, `lib/pack-zip.mjs`, `lib/pack.mjs` | Install packs (bindings, specialty), read and build `.zip`; `pack.mjs` knows where each thing of a pack is: its content (`packContentDir`: `.opensoma/`, or `.opencode/` in the old ones), the panel's copy (`panelPacksDir`: `.opensoma/packs/`) and the move from `packs/` (`migratePanelPacks`) |
| `lib/templates.mjs` | Templates with `{{PLACEHOLDERS}}` |
| `lib/project-identity.mjs` | `project.yaml` data the packs require |
| `lib/shared-project.mjs` | A project's shared identity: the same on every PC with the same remote repository (`sharedProject`, `normalizeRemote`, without running `git`). See [18](18-multi-office-proposal.md) |
| `lib/preferences.mjs` | The person's preferences: default agent (for the architect and the chats) and the app's language |
| `lib/workflow-tools.mjs` | The project's work tools (native board and specifications) |
| `lib/resolve-target.mjs`, `lib/ui.mjs` | The internal runner's project folder (cwd), and the colors of what it writes in the logs |

## `panel/` — panel (Next.js)

| Path | What there is |
|------|---------|
| `src/app/(app)/` | Screens (each folder is its address): `home` (the project's home), `sessions` (Sessions and `sessions/[id]`, with its `revision`), `tasks` (**Progress**), `board`, `specs`, `memory`, `code`, `observability`, `office` (the **Office**), `floors` (**Pisos**, Floors: the project on every PC), `teams` (Teams; **Build team** in `teams/build`, **Build with AI** in `teams/architect`), `tools`, `phone`, `(config)` (`welcome`, `keys`, `settings`, `consoles`, `integrations`, `mobile`), `(project)` (`packs`, `templates`) |
| `src/app/api/` | API routes: `runs` (and `runs/published`), `board`, `specs` (and `specs/pick`), `memory` (and `memory/brain`), `observability` (with `pagina`), `architect` (includes `pack`), `team`, `teams`, `packs`, `tools` (and `tools/flows`, `tools/limits`, `tools/models`, `tools/oauth`), `secrets`, `questions`, `agent-chats`, `attachments`, `code` (and `code/comments`), `home`, `events`, `doctor`, `onboarding` (the PC's tools and whether the project has a team), `preferences` (the person's default agent), `project` (and `project/data`, `project/overview`), `audit`, `shared-board` (and `shared-board/integration`, `shared-board/plan`), `monaco` and `pdf-worker` (files for the code editor and the PDF viewer, served from `node_modules`: they work without internet)… The phone uses the same API (plus `/api/mobile/projects` and `/api/mobile/summary`, which opensoma answers) |
| `src/lib/fs/*-fs.ts` | Server side: reads the project and imports the engine (`@opensoma/*` → `engine/src/*`): `runs-fs`, `observability-fs`, `architect-fs`, `team-fs`, `teams-fs`, `packs-fs`, `board-fs`… (detail below) |
| `src/lib/fs/home-fs.ts`, `questions-fs.ts`, `project-data-fs.ts` | The project's Home screen; the agents' questions to the person (panel and phone); project data the packs ask for (`project.yaml`) |
| `src/lib/fs/revision-fs.ts`, `code-review-fs.ts`, `office-fs.ts`, `email-fs.ts` | The delivery's **Reviewer**: drafts sent as tasks, comments from the code editor, Word and Excel with what changed (mammoth, exceljs), `.eml` emails |
| `src/lib/fs/code-fs.ts`, `browse-fs.ts` | Code editor (read, save, search, git status; nothing leaves the project); folder browser to choose one |
| `src/lib/fs/chat-fs.ts`, `tool-chat-fs.ts`, `attachments-fs.ts` | Chat with a session's role; direct chat with a tool (the one in the Code editor); the chats' attachments (upload in parts, images shrunk for the phone) |
| `src/lib/fs/cards-fs.ts` | The cards of a session's agents (`GET /api/runs/<id>/cards`): it calls the engine's `team/cards.mjs` in a separate process and remembers it for half a minute |
| `src/lib/fs/tools-fs.ts`, `flows-fs.ts` | Integrations (MCP): catalog, login (OAuth) and test; the project's n8n flows or webhooks |
| `src/lib/editor-snapshot.ts` | `useEditorSnapshot`: what an editor shows (Integrations, Edit team) is not overwritten when its query is re-read on its own; it is rebuilt only if it changed and there are no unsaved changes |
| `src/lib/team-draft.ts` | The team editor's model: the order of the roles per stage defines the flow, `produces`/`consumes` and the `team.yaml` stages |
| `src/lib/permissions.ts`, `utils.ts` | Without users or roles (the panel is local); style utilities |
| `src/proxy.ts`, `src/lib/request-guard.ts`, `src/lib/panel-token.ts`, `src/lib/test/` | Who can call the panel's API: only its own interface (local Host, Origin equal to the panel's with its port, nothing cross-site except the OAuth login return) and, with opensoma, only whoever carries that start's credential (`panel-token.ts` reads it once and removes it from the environment). The rules live without dependencies in `request-guard.ts` so they can be tested on their own |
| `src/lib/api/` | The API client for the screens (types and calls) |
| `src/i18n/text.ts`, `src/i18n/format.ts`, `messages/texts/en/` | The screens' texts: `tr("Spanish")`, the variables and plurals format, and the English dictionary per area |
| `src/i18n/request.ts`, `src/i18n/server-locale.ts`, `messages/es.json`, `messages/en.json`, `src/i18n/test/` | Each request's language (the preference or the PC's), next-intl for the menu, titles and Settings, and the dictionary tests |
| `src/app/api/preferences/language/route.ts` | Read and save the person's language (`preferencias.json`) |
| `src/lib/engine-worker.ts` | `engineCall` / `cachedEngineCall`: slow engine functions in a separate process, so as not to freeze the panel's server (with `persist`, also saved on disk) |
| `src/lib/live/watcher.ts`, `memo.ts`, `live.tsx`, `prewarm.ts`; `src/app/api/events/route.ts`; `src/instrumentation.ts` | Live screens: the project's change watcher (topics), the memory by topic version (`porTemas`), the notices to the browser through Server-Sent Events (`VivoProvider`, `useCada`) and the prewarming when the panel starts |
| `src/lib/fs/tools-overview.ts`, `consumption.ts`, `team-build.ts` | Tools and accounts, installed ones, AI usage, reads and team build, through `engineCall` |
| `src/components/feedback/Loading.tsx` | Loading for cards and screens (spinning icon + what it does) |
| `src/components/runs/SpecFilesField.tsx` | The new order's **Archivos** (Files) specification: list of one or several files from any folder (system dialog with `api/specs/pick`, which copies to `specs/fuentes/` what is outside the project) or paths typed by hand |
| `src/app/api/specs/pick/route.ts`, `src/lib/fs/native-pick.ts`, `scripts/native-pick-cli.cjs` | System file dialog in a separate process (`archive` for packs, `document` for a specification's files: several, one per line) |
| `src/components/runs/NewRunForm.tsx` | «Nueva sesión: una orden para el equipo» (New session: an order for the team): the form (team, which session it starts from, order, specification, check and project data). Sessions and the Office (its «New session» screen) use it |
| `src/components/runs/RoleAvatar.tsx` | An agent's avatar: the same robot with a color per agent (`agentColors`: taken from the name, without repeating within the team; `globals.css`'s `--agent-1…12` tokens). The session's team (`TeamBoard`) and Build team (`TeamEditor`) use it |
| `src/components/<area>/` | Components per screen: `runs` (live session, usage, model changes), `board` (Progress), `observability` (calls, reads), `memory`, `architect`, `team`, `teams`, `packs`, `code`, `home`, `welcome`… |
| `src/components/memory/` | Memory screen (`api/memory/brain`): `BrainGraph.tsx` (neuron graph without a library: SVG, spring forces, glow by use; Brain, the area inside, Explore and Galaxy use it), `ArchitectureView.tsx` (areas as blocks on a plane, 3D or flat), `ExploreView.tsx` (tree, file with impact and its small galaxy), `GalaxyView.tsx` (a definition by layers), `usePanZoom.ts` (wheel with a cap per step, move the background and drag nodes or blocks; the SVG hooks in with a callback ref because it can appear after loading), `ZoomControls.tsx` (+, −, fit and full screen: the system's over the `data-pantalla-completa` container or, if the browser does not allow it, expanded over the window with `data-expandido`; `ALTO_GRAFICO` and `PANTALLA_COMPLETA`), `brain-shared.ts` (types and colors) |
| `src/lib/office/` | The **Office** game, without React (it is only in the panel): `engine.ts` (session events → agents; the room that grows with the team, the zones, the walls, the kitchen, the paths, what is pending), `draw.ts` (isometric view on canvas and what is at each point: the floor, the walls and what hangs on them with code; the furniture and the people with the Blender art), `sprites.ts` (what the room and the building share: loading the art, which frame of a person to use, what You is doing, this PC's You), `people.ts` (the people you dress, see below), `camera.ts` and `minimap.ts` (the camera and the minimap), `building.ts` and `building-draw.ts` (the **building**: one floor per office when the project has several; its art, `art/blender/edificio.py` → `art/building.mjs` → `art/building-atlas-clara.ts`; its canvas, `components/office/BuildingScene.tsx`; its real data, `lib/hooks/use-project-building.ts`, the same thing Floors reads), `source.ts` (reads the session: live, replay, demo), `stats.ts` (observability for the screens and the end of level), `demo.ts` (the demo's invented sessions), `art/` (the art, made in Blender with code and without opening its window: `art/blender/oficina_clara.py` the furniture, `persona.py` the people, `edificio.py` the building and `robot.py` the base parts the three of them use; `light.mjs` and `building.mjs` build the atlases `atlas-clara.ts` and `building-atlas-clara.ts`) and `test/` (`npm test` in `panel`). Detail: [16 · The Office](16-office.md) |
| `src/components/office/` | The Office's screens: `OfficePage.tsx`, `OfficeCanvas.tsx`, `Loading.tsx`, `NewSession.tsx`, `NextSteps.tsx`, `Console.tsx`, `TaskBoard.tsx`, `Terminal.tsx`, `AgentCard.tsx`, `Cards.tsx` (an agent's deck of cards and the achievements), `AgentChat.tsx`, `Verification.tsx`, `ObservabilityPanel.tsx`, `LevelComplete.tsx`, `AgentAvatar.tsx` (an agent's portrait: the person dressed as in the office; also `VosAvatar`), `BuildingScene.tsx` (the building's canvas), `OfficeMini.tsx` (a session's office on its own, for `/mini`), `OfficeFloating.tsx` (the small window when a session starts), `ViewInOffice.tsx` (the session's button), `holo.tsx` and `window.tsx`. Its route: `src/app/(app)/office/page.tsx` |
| `src/lib/floors.ts` | Read from another PC of the account (a «floor»), only `GET`, through opensoma (`window.studio.pisos`): `leerPiso`, `conProyecto`. The Office uses it |
| `src/components/floors/ProjectFloorsPage.tsx`, `src/lib/floors-project.ts`, `src/lib/fs/project-overview.ts` | The **Pisos** (Floors) screen (`/floors`): this project on every PC of the account and of the organization. `floorsOfProject` picks from each PC the project with the same shared identity and adds up; this PC's summary comes from `/api/project/overview` (in a separate process). Each floor shows whose it is, its opensoma version and its ready tools, and the buttons to **direct** a session on another PC (approve, request changes, stop, resume) |
| `src/components/floors/Costs.tsx` | In Pisos: **Project consumption** (in tokens, with dollars next to it where some tool reported them; what the fronts used, adding up all PCs: per PC with its cap, per front with its own and per tool; and efficiency: what a finished front costs, what went into repeating and each tool in each role) |
| `src/components/floors/Pulse.tsx` | In Pisos: **Project progress** (progress against the target date, which is set there; the fronts worth a look; the clashes between fronts; the health of each front and the timeline of all the PCs) |
| `src/components/floors/Closing.tsx` | In Pisos: **Project wrap-up** (while the project is under way, "Project summary so far"): on one sheet, how long it took, the time worked and paused, the sessions, the tokens and what went into repeating, adding up every PC; and by PC, by tool and by front. "Copy summary" leaves it as text. It comes from `summary` in `board/insight.mjs` |
| `src/components/floors/Help.tsx`, `src/app/api/shared-board/help/` | In Pisos: **Help between offices**: turn it on for this PC, which team helps (automatic or manual), what it is missing to help and the lent tasks. The free PC takes what it is lent by itself (`helpAlone` in `src/lib/fs/shared-board-fs.ts`). See [21](21-help-between-offices.md) |
| `src/components/floors/SettingSwitch.tsx` | The switch for a setting of this PC in Pisos, in plain sight (On/Off and what it means): the help one and the one for answering requests between offices by itself |
| `src/components/floors/Requests.tsx` | In Pisos: **Requests between offices**: ask another office for something (standalone, or for a question holding a session on this PC), answer what you are asked or put it on hold for a front, and see the state of what you asked for |
| `src/lib/office/call-art.ts` | The **video call art**: each person from the front, from the shoulders up, with a headset, in three animations (listening, talking, waving). It loads `art/atlas-llamada.ts` (built by `art/call.mjs` from what `art/blender/llamada.py` renders), dresses the sheet in the chosen colours (`callSheet`) and says which frame is due (`callFrame`). Panel only: it is not copied to the phone |
| `src/lib/meet/` | **Meet**: the call between two offices over the direct line between the PCs. `state.ts` (what happens to the call and what must be sent: pure, with `MeetWire`), `line.ts` (send and receive through `window.studio.meet`) and `use-meet.ts` (ties it to the game: the room's screen, You going to sit; the "nobody answered" timers) |
| `src/components/meet/MeetProvider.tsx` | Meet above every screen (in the app's `layout`): the **incoming call** notice (answer or hang up), the "Llamando…" (Calling) one and the chat once answered. `useMeetCall()` gives it to whoever needs it (the Office lends it the game with `bindWorld`) |
| `src/components/office/MeetChat.tsx` | The little window of a Meet call: the other office's camera, what they say (arrives right away) and the field to write or record a **voice message** (`useRecorder`: the microphone, Opus, up to 90 s, with a meter of what it picks up: a silent message is not sent; they are played with its own player, `VoiceNote`) or send a **file** with the paperclip (known documents, up to 4 MB, in pieces; the one that arrives is saved with its button, `FileNote`). The Cortar (Hang up) button ends it. Your messages go on the right in blue and the other office's on the left, with its initial and its colour; it shows whether the other office **is typing** (a bubble with lines filling up) or **recording** (a microphone with its wave). It stretches by dragging its corner (the size is remembered), it is maximized and it is minimized to a pill (`MeetPill`, which pulses and counts unseen messages); when a message arrives, the border flashes |
| `src/components/office/DemoMeetChat.tsx` | The same Meet window in the Office **demo**, with the call the demo brings: nothing leaves the PC; the other office "answers" by itself so everything shows (it starts typing and its message arrives; every so often it records and a voice message arrives with a made-up sound) |
| `src/app/api/meet/answer/route.ts` | `GET` whether this office answers alone · `POST { text, history }` the You's answer to what it is asked in a call (`board/meet-answer.mjs`, with `engineCall`). Only this PC's own screen calls it |
| `src/components/office/StartCall.tsx` | In the Office: **the small start-a-call screen**, in the office that calls. It opens with the "Videollamada" button ("Meet" in English) in the game's bar: your camera (your You) and who you call (the project's other offices, with their colour and whether they are offline); nothing is typed to call. **Llamar** (Call) creates the request for that office (the board's `ask`) and switches to "Llamando a …" (Calling), which lasts until the other office **really answers** (its `accepted` message in the request's chat; up to 45 s, `RING_OUT_MS`: otherwise "didn't answer" and the request stays open). Only once answered can you write. While calling you see it, with the other office's camera and the red button to hang up (`hangUpCall` + withdraws the request). When they answer it closes and the chat goes on (`CallChat`). In the demo the call happens in the game (`setVisit`), with the demo's offices |
| `src/components/office/IncomingCall.tsx` | In the Office: **the incoming call notice**. When another office's You writes to you (a request for this PC), it shows up above the game with their camera (their You, dressed as they dressed it there), their name, what it is about and two buttons: **Atender** (Answer; `acceptCall`: the call starts in the room and the chat opens) and **Cortar** (Hang up; `declineCall`: it hangs up, the other office gets a `busy` message in the request's chat —"I can't take it right now: try later"— and the request stays waiting). And the other way round: if the other office hangs up on a call of yours, the game ends it (`callBusy`) and says "couldn't take the call: try later". With no response in 25 s (`RING_IN_MS`) it becomes a missed call and says so. While it is on screen the game waits for the person (`askOnCalls`); on a screen without the notice (the phone) the call answers itself. Also in the demo |
| `src/components/office/CallChat.tsx` | In the Office: **the little window of the video call with another office** while a request between them is open: the request, the messages back and forth (`say` on the project board) and, if you are being asked, the answer |
| `src/components/office/OfficeAsk.tsx` | In the Office: **asking another office for something from the game** (the one being watched, or one you pick), as a conversation with what was asked and where it stands. The delivery walk in the building is in `lib/office/building.ts` (`Delivery`, `deliveryPose`) and is drawn by `building-draw.ts` |
| `src/components/floors/Organization.tsx` | In Pisos: **the organization** (creating it, adding people by email with their permission, changing it, removing them). It talks to opensoma (`window.studio.organizacion`), which asks the bridge |
| `src/components/project/OpensomaRepo.tsx`, `src/lib/fs/opensoma-repo-fs.ts`, `src/app/api/project/repo/` | Under Settings → Repository (`src/app/(app)/(config)/repository/`): which **opensoma repository** the project is connected to. It asks for nothing: it connects on its own; you can disconnect it and connect it again. Not in the phone's or another PC's list. See [22](22-opensoma-repositories.md) |
| `src/components/floors/Audit.tsx`, `src/app/api/audit/` | In Pisos: the **audit** (who did what, filtered by source and downloadable as a spreadsheet) |
| `src/lib/floor-names.ts` | How a **PC is named** on the screens: by its default team, readable ("Backend Java (DESKTOP-…)"). Pisos and the Office record each PC's team (`rememberFloorTeams`) and any text uses it (`floorLabel`, `teamTitle`). Also **each office's colour** (`rememberFloorColors`, `floorHue`, `floorColor`, `vosOf`): the suit of its You in the Office and in the building, their sign and its dot in Pisos |
| `src/lib/floor-news.ts` | Notices between PCs that something changed (the board): announcing and listening, through `window.studio.pisos` |
| `src/lib/who.ts` | Who makes a request to the panel (window or phone, account, PC), from the headers opensoma sets. It is stored with every action on a session (`notePerson` → the engine's `recordPersonAction`) |
| `src/lib/project-task-order.ts` | The order of a session launched from a project board task when the person writes nothing (the task, what it delivers, what it builds on, its contracts): used by «Nueva sesión» and by the front's folder in the Office building |
| `src/components/floors/Building.tsx`, `src/lib/floors-building.ts` | The **building** in Pisos: the project in cross-section, one floor per PC with its team's agents (working or resting; each one with its portrait, `AgentAvatar`), its session and its project task. `floors-building.ts` builds what each floor shows (no React, with its test) |
| `src/lib/craft.ts` | **Which team can do an item**, by the craft it needs: compares the words of the craft with the name, description and roles of each installed team (`teamsForCraft`, `teamForCraft`), without AI. Used by Pisos (the open item) and "Nueva sesión" (it starts with that team selected). Its test: `src/lib/test/craft.test.mjs` |
| `src/lib/skill-files.ts` | A **skill's files** besides its `SKILL.md`: which file names are valid (`skillFileProblem`) and how the skills in an imported folder are recognized (`skillsInFolder`). Used by the skill's window, **Importar skill** (Import skill) and the server |
| `src/lib/plan-repeats.ts` | Whether a **backlog proposal repeats** what the backlog already has (two PCs that planned the same request): which proposed items are already there, by title or by their leading code. Used by the proposal in `SharedBoard.tsx` to warn before adding |
| `src/lib/floors-quota.ts` | **Each office's quota** in Pisos: which PC has which tool out of quota and which ones a stopped front should be moved to (online, reporting their quota and with that tool available) |
| `src/components/floors/Sprint.tsx`, `src/components/floors/Retro.tsx`, `src/app/api/shared-board/sprint/` | In Pisos: the **Sprint N** section (the goal, what happens to each item if it is closed now, the **Cerrar el sprint** button, how the last integration went and the closed sprints) and each closed sprint's **retro** (the facts, the actions to accept or discard, and what the Scrum team proposes). Its API is not in the list of what the phone or another PC may ask for |
| `src/app/api/shared-board/integration/`, `src/app/api/shared-board/plan/` | The integration API (used by the sprint close) and the one for the backlog proposal the Scrum team leaves (or a director's fronts) |
| `messages/texts/en/sprints.json` | The English for the backlog, sprint and retro texts |
| `src/components/floors/SharedBoard.tsx`, `src/lib/fs/shared-board-fs.ts`, `src/app/api/shared-board/` | The **El trabajo del proyecto** (The project's work) section of Pisos: the board shared between PCs, with what is not uploaded yet, the notices of what did not go in, each front's cap and spending, and moving to another PC one that ran out of quota. It reads and changes through `engineCall` (it talks to the remote repository). Each task is a short card (`TaskRow`: number, title, two lines and its labels, `TaskChips`); clicking it opens the whole task in a window, with the same actions |
| `src/components/office/ViewInOffice.tsx`, `OfficeFloating.tsx` | What the rest of the panel uses from the Office: the session's button and the small window when one starts (the menu and the bar's title name it directly, like any screen) `OfficeMini.tsx` with the screen `src/app/mini/page.tsx` (`/mini?run=<id>`, outside `(app)`: without the panel's frame) is a session's office on its own with nothing to click: opensoma's home frames it in its little window. |
| `src/lib/hooks/use-office.ts`, `office-preferences.ts` | The Office for React (reads the session with `fetch`) and «Abrir sola al iniciar una sesión» (Open on its own when a session starts) |
| `src/lib/hooks/office-style.ts` | Each Office agent's look, saved in the project (`useOfficeLooks`, `/api/office/looks`) |
| `src/lib/office/people.ts`, `art/atlas-clara.ts`, `art/light.mjs`, `art/blender/persona.py`, `art/blender/oficina_clara.py` | The **Office room**: the people you dress (`Look`, `defaultLook`, `resolveLook`, `recolor`, `personSheet`, `person`) and their furniture (`lightPiece`); the atlas generated by `light.mjs` from what Blender renders with `persona.py` (the mannequin in parts, with marker colours) and `oficina_clara.py` (the desk with its monitors, the chair, the filing cabinet, the bookshelf, the plants, the kitchen, the meeting room, the vacuum and the drone) |
| `src/components/office/LookEditor.tsx` | **Vestir al equipo** (Dress the team): choose each agent's gender, clothes, hairstyle and colours, with the animated person in four poses (at its real size, without stretching the art: stretched it looked blurry; over the screen's own background). It exports its parts for an agent's window in Teams: `Preview`, `LookFields`, `LookButtons`, `randomLook` and `AgentFigure` (the full-body person on the cards) |
| `src/components/teams/AgentDialog.tsx` | In **Equipos** (Teams), the **Editar agente** (Edit agent) window: on the left its appearance in the office (from `LookEditor`) and on the right everything about the agent (`RoleFields`, the same sheet as Build team). The **Instructions** are a single field, the agent's own (no base agent: `draftFromEditor` copies its pack agent's instructions into a role that still uses one, and `fromPack` into a new one that starts from a pack agent). It saves the team (`saveTeam`) and the look (`/api/office/looks`) when you press Save; if you rename it, the look goes with it. With `NEW_AGENT` it is **Nuevo agente** (New agent): at the top the stage and which agent from the packs it starts from (`roleFromPreset`), and it joins the team when saved |
| `src/components/teams/TeamsPage.tsx`, `ManualView.tsx` (a team's user manual), `NewTeamDialog.tsx`, `TeamKnowledge.tsx`, `TeamItemDialog.tsx`, `src/lib/md-doc.ts`, `src/app/api/team/library/` | **Equipos** (Teams), everything on one screen (there is no «Proyecto» section and no pack or template screens: `/packs` and `/templates` lead to `/teams`). `TeamsPage`: **Equipos instalados** (Installed teams: each one's version —that of the pack that brought it: `version` from `listTeams` in `engine/src/team/build.mjs`, which the install records in `.opensoma-pack`—, which one is the default and **Usar por defecto**, Use as default: `teamAction("default")`), **Nuevo equipo** (New team: `NewTeamDialog`: from scratch, a copy of another —`createTeam` in `src/lib/fs/teams-fs.ts`— or with AI) and **Importar equipo** (Import team: what the file brings gets installed by itself), the default team's agents and `TeamKnowledge`: the blocks **Skills**, **Reglas** (Rules) and **Plantillas** (Templates) with who uses each thing. `TeamItemDialog`: the window of a skill, rule or template (its content and which agents use it; it saves the content with `/api/team/library` —`readLibraryItem`/`saveLibraryItem`/`deleteLibraryItem` in `team-fs.ts`, which also update the pack copy that gets exported— or `/api/templates`, and the agents' lists with `saveTeam`). `TeamIntegrations.tsx` (in the same folder): the team's **Integraciones** (Integrations) block —a card per integration in `mcp:` with its status (login from `/api/tools` or keys entered) and which agents use it; its window checks who uses it or removes it, and «Nueva integración» adds one from the catalog (`getToolsCatalog`); everything is saved with `saveTeam`, and connecting stays in Configuración → Integraciones—. `md-doc.ts`: a file's header and text, and the name something is saved under (`slug`). Internally an imported team still arrives as a pack (`src/components/packs/ImportPackDialog.tsx`, `src/lib/fs/packs-fs.ts`): the word is not shown |
| `src/app/api/office/looks/route.ts` | `GET` each role's look · `POST { role, look }` saves it (with `null`, forgets it) |
| `src/components/observability/` | Observability screen: `ObservabilityPage.tsx` (usage, charts, tables, calls, reads, giant outputs), `PerformanceSection.tsx` (**Performance**: per finished task, stage, rework, tool and role) and `trend-parts.tsx` (weekly trend and how much each number changed against the previous period) |
| `src/components/consoles/` | Consoles screen: a tool's native console, alone, as a role's agent or to sign in to an integration |
| `src/components/shortcuts/` | Keyboard shortcuts: command palette (`CommandPalette.tsx`) and shortcuts help |
| `src/components/ui/` | Base components (buttons, dialogs, tables, `pager.tsx` — shared pager and `usePaged` to page in the browser) Their Tailwind variants and animations live in `src/app/shadcn-tailwind.css`, copied from the `shadcn` package (MIT): the package is not a panel dependency (it is the program for adding components and dragged in over 200 packages with known flaws the panel does not use); to add a component, `npx shadcn add …`. |
| `AGENTS.md` | The panel's rules (read it before touching it) |

## `desktop/` — desktop (Electron)

| File | What it does |
|---------|----------|
| `main.cjs` | Main process: window, projects, starts the panel, IPC, notices, connection with the phone |
| `preload.cjs` | What the local screens can ask the app for (`window.studio`) |
| `ui/home.html`, `ui/loading.html`, `ui/studio.css`, `ui/tools/` | Home screen (and the loading one; the tools' logos): **dashboard of all the projects** (usage with how much it changed, **what needs your attention**, **plan usage** with its projection, **efficiency per project**, tools with their account, running sessions), **other floors** (the account's other PCs and their sessions) and **Vincular celular…** (Link phone…: QR without opening a project) Also **the little Office window** (`oficinaMini`): with a session working in a recent project, a frame at the bottom right with its `/mini` screen. The address comes from opensoma (`studio:oficina-mini`, only from the home and for a project in the recent list), which starts that project's panel in the background (`project-panels.cjs`, the same one the phone uses); the home asks for it again every 4 minutes so it is not shut down. It lives outside the cards, which are rebuilt every 15 s (a frame that moves reloads), and the home's content policy only allows framing `http://127.0.0.1`. |
| `ui/home/` (not in git), `../panel/src/home/`, `../panel/scripts/build-home.mjs` | The home, made with the panel's things and built as its own page. In `panel/src/home/`: `Guard.tsx` (if a screen fails while rendering, it shows what failed and a button to reload, instead of leaving the window blank), `main.tsx` (the entry), `Home.tsx` (the screen: what it loads and how often), `Header.tsx` (open, phone, repository, theme, language), `Dashboard.tsx` (filters, indicators, what needs your attention, floors, plans, tools), `Charts.tsx` and `Stats.tsx` (charts and tables), `Projects.tsx`, `Agents.tsx` (AI tools and the default one), `OfficeMini.tsx`, `PhoneDialog.tsx`, `ReposDialog.tsx`, `ui.tsx` (the small pieces, the coloured notices and the question), `data.ts` (the dashboard's maths, without React), `format.ts` (numbers and dates), `studio.ts` (the types of `window.studio`), `home.css`. `build-home.mjs` builds it into `desktop/ui/home/` (`buildHome`, `homeIsStale`) |
| `lib/server.cjs` | The panel running for a project (free port, new version without cutting) |
| `lib/links.cjs` | Which addresses the window trusts: the panel by its exact origin (`sameOrigin`), which links are opened outside (`opensOutside`: web and mail only) and its own screens (`isOwnScreen`) |
| `lib/agents.mjs`, `lib/agents.cjs` | The home's slow queries (tools, accounts, projects summary, plan usage) in another process; `cachedQuery` remembers them (also on disk) |
| `lib/mobile.cjs` | Connection with the bridge: the closed list of what the phone can ask for (`allowed()`) and the one for another PC, shorter and according to the requester's permission (`allowedRemote()`); the other PCs of the account and of the organization (`floors`, `floorRequest`); the organization; the notices that something changed (`announce`, `onNews`); and end-to-end encryption of each request (keys pinned per device, no plain text for a device that has a key, no repeated requests) |
| `lib/mobile-identity.cjs` | The PC's identity before the bridge (`movil.json`: id and encrypted secret). If the secret cannot be decrypted (Linux, another keyring), it sets the file aside and starts with a new identity instead of staying disconnected |
| `lib/live-runs.cjs` | The sessions that **keep working when opensoma closes** (`liveRuns`) and how they are stopped (`stopRuns`): the notice on quit, so the project folder does not stay in use without the person knowing |
| `lib/quota.cjs` | The tools of this PC that are **out of quota** now and until when (reads `limits.json`, the one the engine notes): it goes with the PC's state (`salud.sinCupo`) for the other PCs and the phone |
| `lib/shell-path.cjs` | macOS and Linux: adds the user's terminal PATH (nvm, `~/.local/bin`…) to opensoma's, which an app opened from the menu does not get; without it, it does not see Node or what was installed with `npm install -g` (Codex, OpenCode…) |
| `lib/e2e.cjs` | **End-to-end encryption** with the phone and the other PCs: key pair, sealing and opening, the signature with the QR code's secret and a link's safety code. Same format as `mobile/app/src/lib/e2e.ts` |
| `lib/project-panels.cjs` | Background panels so the phone sees any project |
| `lib/projects.cjs`, `lib/new-project.cjs` | Recent projects; new projects requested from the phone |
| `lib/run-watch.cjs` | Watches the sessions and decides what to notify on the desktop |
| `lib/app-identity.cjs` | How opensoma shows up in Windows notifications when opened from the code: it registers its name and icon for this account (without it the notifications said "Electron"). Installed, it is not needed: the installer leaves it |
| `lib/board-watch.cjs` | The notifications for **requests between offices** that do not go through a session: another office asks this PC for something, or a standalone request was answered (or put on hold). It receives the board `main.cjs` asks the panel for every minute (`watchBoard`) |
| `lib/terminals.cjs` | Terminals (node-pty) to take control of a step |
| `lib/dictation.cjs` | Voice dictation |
| `lib/i18n.cjs`, `ui/i18n.js`, `ui/locales/en.json` | opensoma's language outside the panel: the translator `tr("Spanish text")` (menu, notices and loading) and the English dictionary. The home uses the panel's (`panel/messages/texts/en/home.json`) |
| `scripts/stage.cjs` | Builds the panel in "standalone" mode and puts together `build/opensoma` for the installers (`npm run dist` on Windows, `npm run dist:linux` on Linux), with only the `node_modules` files the panel uses at run time; at the end it starts that panel and requests every screen. `SKILLFORGE_DIST` changes the folder it builds in (by default `panel/.next-instalador`) |
| `resources/icon.png`, `resources/icon.ico` | The app icon (Linux and Windows), generated by `assets/brand/generate.mjs` |
| `test/` | opensoma's tests (`npm test` in `desktop/`) |
| `package.json` (`build`) | The installers' configuration: Windows (`npm run dist`, NSIS) and Linux (`npm run dist:linux`, `.deb` and `.AppImage`; built on Linux) |

## `mobile/` — phone

| Path | What there is |
|------|---------|
| `app/src/app/_layout.tsx` | Root: session, notices from all the linked PCs (tapping one switches to that PC), protected navigation (not linked or adding a PC → `link`) |
| `app/src/app/(tabs)/` | Tabs (`_layout.tsx`, with the floating bar): `index` (**home with the projects dashboard**, the same as opensoma's), `new` (order, specification, team and which session it starts from), `questions`, `more` |
| `app/src/app/` | Screens (each file is its address): `sessions`, `run/[id]` (live session, approve/resume), `run/agent`, `consumption/` (the same as Observability on the PC, in four tabs) (the project's or a session's usage), `tools` (supported and installed, with logos), `architect/`, `task/[task]`, `integrations`, `link` (QR or account; also to add another PC), `floors` (**Pisos**: one floor per linked PC that has the project and the project board on the ground floor; with two or more PCs, the button that leads to Meet) |
| `app/src/app/meet/` | **Meet**: calling the You of each linked PC from the phone, over the same direct line the PCs use. `index.tsx` (at the top, **Te necesitan** (They need you): your agents' unanswered questions and what another office asked you; below, **Tus PCs** (Your PCs), with their colour and whether they are connected) and `[office].tsx` (the call: it calls on opening, and once answered you write in bubbles, with one-tap questions and the microphone to dictate; **Cortar** (Hang up) or leaving ends it) |
| `app/src/components/` | `charts.tsx` (charts without a library), `ui.tsx`, `tab-bar.tsx` (tab bar with the center new-order button), `pc-picker.tsx` (the linked PCs: the header cards, which switch PC with one tap, and the sheet to link or unlink), `consumption-sections.tsx` (the parts of Consumption: breakdown, performance, reads, giant outputs and each call with its detail; lists with a pager), `project-picker.tsx`, `role-card.tsx` (a session's agent), `question-card.tsx` (answer a question), `exchanges.tsx` (send-backs and questions between agents), `events.ts` (the session's activity in simple words), `proposal-status.ts` (the architect's states), `attachments.tsx`, `voice.tsx` (dictation), `task-detail.tsx` (a task's detail: the `task/` screen), `new-run-form.tsx` (the new order: the New tab) |
| `app/src/lib/` | `api.ts` (requests through the bridge, end-to-end encrypted if the link has keys), `e2e.ts` (the encryption: same format as `desktop/lib/e2e.cjs`, with nothing from React Native), `floors.ts` (the math of the Pisos screen: which project is the same on each PC and what each floor shows), `office-colors.ts` (each office's colour, the same as on the PCs: its dot in Pisos and its circle in Meet; it carries its own copy of `officeHues` and `hueRgb`, with the same values as `panel/src/lib/office/building.ts`; reads the linked PCs with `loadFloorSources`), `account.ts` (account: email and code), `dashboard.ts` (the home's calculations), `types.ts`, `push.ts` (notices), `notification-tap.ts` (tapping a notice; `.web.ts` without notices), `expo-go.ts` (in Expo Go there are no notices), `session.tsx` (several linked PCs and which one is watched), `link.ts` (links stored encrypted), `use-poll.ts` (refresh only with the screen in view; reads again when switching PC or project), `roles.ts` (how each role is doing in the session, like the panel's board), `attachments.ts` |
| `app/src/lib/meet.ts` | The Meet line from the phone: `sendMeet` (`POST /api/meet`), `takeMeet` (`GET /api/meet`: collects what the PC left for it), `meetApply` (pure function: what happens to the chat with what arrived), `newCallId` and `waitingForMe` (what another office asked you through the board) |
| `app/src/lib/use-floors.ts` | The project on every linked PC, ready to show (the floors and the board they share, with the requests between offices); used by Pisos and Meet |
| `app/src/constants/` | `theme.ts`, `tool-catalog.ts` and `tool-icons.ts` (generated by `mobile/app/assets/tools/generate.mjs`, from `mobile/app`: the logos and the list of tools from the engine's catalog), `integration-icons.ts` (generated by `assets/integrations/generate.mjs`) |
| `app/assets/tools/generate.mjs` | Generates the tools' logos for the app and `src/constants/tool-icons.ts` and `tool-catalog.ts` from the engine's catalog |
| `app/AGENTS.md` | The app's rules (read it before touching it) |
| `bridge/src/index.js`, `account.js` | Cloudflare Worker: connects phone and opensoma through WebSocket (with hibernation, so as not to spend the free quota); accounts with email and code; **organizations** (several accounts, each member with a permission); the notices between PCs that something changed; and passing end-to-end encrypted requests, handing out only public keys |
| `bridge/test/` | The bridge's tests with Cloudflare's simulator (`npm test` in `mobile/bridge/`) |

## `engine/pack/` — framework

`PACK.json` and `templates/` (`project.yaml.example`, `AGENTS.template.md`, `opencode.example.json`,
`agent-bindings.example.json`): what is copied to the project when preparing it (`src/runner/init.mjs`). The agents,
skills, rules and teams arrive with the training packs ([05](05-library-packs-skills.md)).

## `engine/test/` — engine tests

One file per area: `failover` (fallback and rescue), `architect` (architect, rehearsal, packs), `pack-layout` (where
each thing of a pack goes and the move from `packs/`), `mapa`, `memory` and `memory-shared` (the project's memory and
the shared one), `impact`, `reads`, `accounts`, `catalog`, `team`, `board`, `shared-board`, `board-plan`,
`board-insight`, `relay`, `integrate`, `audit`, `shared-project`, `projects-overview`, `mcp-npx`, `modules-load`
(that each engine module loads)… `npm test` in
`engine/` runs them all (and `npm test` at the root, also opensoma's and the Office's: they have to pass before
committing).

## Where to touch to…

| To… | Look at |
|-------|------|
| Add an AI tool | `engine/src/tools/catalog.mjs` (+ [04](04-tool-adapters.md) if it needs its own adapter) |
| Change what an agent receives on each step | `engine/src/run/prompts.mjs` |
| Change how the engine recovers from a failure | `engine/src/run/engine.mjs` (`step`, `rescue`) and `engine/src/run/limits.mjs` |
| A new MCP tool for the agents | `engine/src/board/mcp-server.mjs` |
| A panel screen | `panel/src/app/(app)/<route>/`, `components/<area>/`, `lib/fs/<area>-fs.ts`, `app/api/<area>/` |
| Something on opensoma's home screen | `panel/src/home/` (built into `desktop/ui/home/`; `desktop/ui/home.html` only loads it) + `engine/src/run/projects-overview.mjs` + `desktop/lib/agents.mjs` |
| An interface text or its translation | Panel: `tr("…")` and `panel/messages/texts/en/` (the menu, titles and Settings: `panel/messages/es.json` and `en.json`); opensoma's home: `tr("…")` and `panel/messages/texts/en/home.json`; opensoma's menu and notices: `tr("…")` and `desktop/ui/locales/en.json` |
| Let the phone ask for something new | `desktop/lib/mobile.cjs` (`allowed()` + its test) |
| Let another PC ask for something new | `desktop/lib/mobile.cjs` (`allowedRemote()`, with the permission it requires + its test) |
| Improve Build with AI's proposals | `engine/src/architect/instructions.md` (the method) and `engine/src/architect/skills/` (how each step is done); what opensoma sends back, in `validateProposal` in `index.mjs` |
| Something the app launches in another process (sessions, architect) | `engine/src/runner/` and who launches it in the panel (`panel/src/lib/fs/runs-fs.ts`) |
