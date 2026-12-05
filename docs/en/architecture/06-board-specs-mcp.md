# 06 · Board, specifications, questions and MCP

## Board ([`src/board/store.mjs`](../../../engine/src/board/store.mjs))

One task per readable file: `.opensoma/board/tasks/TASK-N.md` (data in the YAML header; description and notes in the
body). States `todo`, `doing`, `done`; the names that are shown come from `.opensoma/board/board.yaml`.

- Several agents write at once: the numbers are reserved with a lock and each file is replaced whole.
- Body format: `## Descripción` … `## Notas` (always the last). The description can bring its own headings
  (`## Objetivo`, `## Alcance`…): it is read up to the **last** `## Notas`, never up to the first `## `.
- The engine uses it directly (`src/run/board.mjs`); the agents, through MCP.
- `import-backlog.mjs` brings a Backlog.md board (projects that came from that tool).

## Specifications ([`src/specs/store.mjs`](../../../engine/src/specs/store.mjs))

What the team has to build or solve: `specs/<area>/<name>.md` in the project (in view and versioned with the work).
opensoma handles the header (title, status, source); the pack defines the content. States `borrador` (draft; the team
writes it) and `aprobada` (approved; a person approved it). `import-openspec.mjs` imports from OpenSpec. A session
starts from a spec, a Notion link, a URL, text or one or several files (New session → Specification; the internal
runner receives it in `OPENSOMA_RUN_SPEC` or with `--spec`, which can be repeated). A specification by files stores the
paths one per line (`{ kind: "file", value }`): `specFiles` / `specInline` (`src/run/prompts.mjs`) separate them, and
the prompt asks the team to read them all before planning (the request and the material can be in different files).

## The board's MCP server (`opensoma mcp`)

[`src/board/mcp-server.mjs`](../../../engine/src/board/mcp-server.mjs) — JSON-RPC over stdio (stdout only protocol, no
banners). Tools: `task_create`, `task_list`, `task_view`, `task_edit`, `spec_list`, `spec_read`, `spec_write`, the
project map's (`mapa`, `buscar`, `simbolos`, `donde_se_usa`: map, search, symbols, where it is used) and the memory's
(`recordar`, `memoria`: remember, memory). `--root <project>` points to the main board even if the agent works in a
worktree.

## Project map ([`src/map/index.mjs`](../../../engine/src/map/index.mjs))

So the agents find their way without listing folders or opening whole files (what spends the most context and repeats
on every step: observability measures it in **Lecturas de archivos**, File reads, `src/run/reads.mjs`).

- Index in `.opensoma/mapa.json`: per file, size, lines, type (code, document, configuration) and what it defines with
  its line — functions, classes and methods (TS/JS, Vue, Svelte, Python, Java, Kotlin, Scala, C#, Go, Rust, PHP, Ruby,
  Swift, Dart, C/C++, SQL, shell scripts, Terraform), Markdown headings (without what is inside code blocks), YAML keys
  and TOML sections. One expression per line, without a parser: enough to find your way.
- Files: those of `git ls-files -co --exclude-standard` (respects `.gitignore`); without git, walking the folder. Never
  dependencies, build outputs, caches or the AI tools' configuration. git is launched directly (it is an `.exe`):
  through `cmd.exe` Windows changes its arguments.
- It is updated on each query and only rereads what changed (size and date): it sees what the team just wrote.
- The team protocol (`render.mjs`) asks all the roles to use the map before exploring and not to reread.

### What a change touches ([`src/map/impact.mjs`](../../../engine/src/map/impact.mjs))

Each step of a task that already has changes (the reviewer, the tester, the dev that comes back with requested changes)
receives **«Qué toca este cambio»** (What this change touches; `engine.mjs` → `impactOf`, `prompts.mjs` →
`taskPrompt`): with the task's diff and the map,

- which definitions changed (the one containing each changed line; in a new file, all);
- who uses them, grouped by file (`UserService.java:54,71`), **only in the same language family** (a Java name is not
  looked for in a `.ts` with the same name) and without documents;
- the related tests: the ones that changed, the ones that use what changed and the ones named like the file
  (`UserService` → `UserServiceTest`). They always go, even if the change is big.

Up to ~4,000 characters when computing it and 2,500 in the instruction (it goes on every turn of the agent); if it
cannot be computed, the step continues without the block. In a real Meridian change (17 files of the auth-service) it
takes ~0.4 s. Whoever receives someone else's changes (reviewer, tester) also receives **«Cómo trabajar sin gastar de
más»** (How to work without overspending): start with the changes and the impact, open files by line range and use
`buscar`/`simbolos`/`donde_se_usa`/`mapa` without listing them.

**The source is read once** (`prompts.mjs` → `specBlock(spec, role, run)` + `specsWrittenInRun`): if the session comes
from Notion or a URL and there are already files in `specs/<area>/` (not in `specs/fuentes/`, where the raw sources
go) written since it started (`run.createdAt`), the specification block names those files and asks to go back to the source only for a missing
piece of data: to the specific page that has it (the source's, or one that `specs/` links, like an item's card in the
backlog, without asking for permission), never to the whole tree of subpages. Before, each role received "read it whole (including the subpages)": in H5 of
wa-banking-channel the tech lead and the devs' questions downloaded it whole again.

**Specification index** (`prompts.mjs` → `specIndexBlock`): if the task names `specs/…/*.md` files, the instruction
brings their headings with the line range (and those of that area's `spec.md`), to read only the section it needs. It
goes in the task steps and in the closing steps with a task. In wa-banking-channel, `spec.md` was reread whole 21 times
per session; the index of its two files (32 KB) weighs ~1.7 KB.

With only the index, the agents kept opening the whole file (16 of 95 reads were by range). That is why, if the task
**names a section** (by its heading, without "Requisito:", or as "sección <word>"), that section goes **whole** in the
instruction ("Lo que nombra tu tarea", What your task names; up to 3 sections, 2,500 characters each and 6,000 in
total; if it is cut, it says on which lines it continues). The files' paths
do not count (`specs/usuarios/…` does not name the "Usuarios" section), nor level-1 headings (they are the whole
document) nor those of fewer than 6 letters.

## What each agent knows about spending less (`src/team/render.mjs`)

In all the agents' protocol, whatever the area:

- Find your way with the map before opening files and read only the lines needed.
- **Do not dump long outputs**: any command or tool that returns a lot of text (builds, tests, logs, exports, converted
  documents, broad searches) goes to a file or filtered, and the summary and the errors are looked at. Observability's
  Giant outputs card measures it ([10](10-observability.md)).
- **Skills are always opened, all of them and whole, at the start of every step.** Each role's instructions list
  them under "Tus skills: abrilas todas, enteras, antes de empezar (siempre)" (Your skills: open them all, whole,
  before starting, always), with the first one marked as **the main one** (its way of working: in what order, with
  which templates and what is delivered), and every step repeats it at the very top ("Antes de empezar: tus skills",
  `skillsFirstBlock` in `run/prompts.mjs`). Each skill's checklist stays in view ("Lo que tiene que quedar
  cumplido"), but as a final review, **not as a replacement**. The opposite was tried to save tokens —leaving only the
  checklist and opening the skill "if needed"— and agents stopped opening them: a documenter delivered a README and
  nothing else of what its skill asked for, and code came out without the style skill's formatting. Savings come from
  memory and the map, not from skipping skills. (The tool that preloads them —Claude Code— already has them whole in
  its context; in the light mode of local models they go as a short list.)
- **Topic skills.** A skill that only serves one kind of work says so in its header
  (`metadata: only-when: la tarea es de…`; `skillOnlyWhen` in `team/render.mjs`). Those do not go in every step: they
  are listed apart ("Skills de un tema: abrilas cuando tu trabajo sea de ese tema"), each with when it applies, and
  there they are as mandatory as the rest. It is for a role that does several kinds of component, which would
  otherwise open the skills of all of them in every step. A role's first skill (the main one) is never a topic skill.
- **At closing, each role accounts for what it delivers** (`deliverablesBlock` in `run/prompts.mjs`): its delivery is
  everything its main skill asks for; the list of files the session changed is where to start, not the limit of what
  it must produce; and before the result line it writes a `## Entregables` (Deliverables) section with each checklist
  item and, next to it, the file that fulfils it, `no aplica` with the reason, or `pendiente` with what is missing.
  That way what was not done is in view instead of being covered by an `ok`.

## Project memory ([`src/memory/store.mjs`](../../../engine/src/memory/store.mjs))

What the agents learn that is useful to the rest or to another session (how it builds, an environment trap, a
decision): it is noted with `recordar` (type `dato`, `decision`, `trampa` or `comando`: fact, decision, trap or
command) and queried with `memoria`.

- `.opensoma/memoria.json`, the 200 most recent. The same thing said again is not duplicated (it adds to `veces`,
  times). One-sentence notes (up to 500 characters): what is long goes in a project file. It is written and renamed
  (several agents at once).
- **Across several PCs** ([`src/memory/shared.mjs`](../../../engine/src/memory/shared.mjs)): the memory is joined with that
  of the project's other PCs in `refs/opensoma/memoria` (`syncMemory`, `mergeMemory`). What is removed by hand from the
  panel is noted in `forgotten` of `memoria.json` (`forget`, the last 300) so it does not come back from another PC; if
  someone notes it again, it comes back. Detail in [18](18-multi-office-proposal.md).
- **What was already returned to you in other tasks of this session** (`returnedBeforeBlock` in `prompts.mjs`): a
  task step receives the last six change requests made **to that role** in the other tasks of the session (from each
  task's `reviews`), with the request to check its work against that list before delivering. From each return goes
  what was asked (up to 900 characters), without the opening narration or the "what is fine" parts or the
  suggestions. In Aurora (26 tasks, 46 returns) 11 of the code reviewer's 13 were for the same thing (hand-written
  values instead of the design tokens): the dev fixed it in one task and repeated it in the next.
- **What is already known about the project** (`knownBlock` in `prompts.mjs`): the planning, task and closing steps
  receive `project.yaml` (if it is not huge) and the **chosen** memory (`pickMemory` in `memory/store.mjs`, up to
  ~6,000 characters), so they do not go out looking for them. In Meridian, `project.yaml` had been read 187 times in
  16 sessions. Memory is not "the latest": **decisions** go first (all that fit in two thirds of the limit), then the
  notes about the same thing as the task (they share names with its text: a component, a folder, a class) and then
  the most recent. With only the latest, in a project with 53 notes the day's 12 arrived and **none** of the 8
  architecture decisions: an agent without the decisions takes them again on its own, differently. The block says
  decisions are to be respected (if the task needs to change one, it is reported, not changed) and, if notes were
  left out, how many and that they can be searched with the `memoria` tool.
- Panel → **Memoria** (`/memory`, `api/memory`): see, search and delete old or wrong notes.
- Panel → **Memoria → Cerebro** (Memory → Brain; `api/memory/brain`, [`src/map/brain.mjs`](../../../engine/src/map/brain.mjs)):
  the map and the memory as a graph. `brainGraph` groups the map's files into **areas** (`areasOf`: the two-level
  subfolder if it has 8 files or more, otherwise the first-level one, or the root), links them by **what the same step
  read together** (from `readsOfRuns`, without the agents' instructions or steps that read more than 40 files) and hangs
  on them the notes that name them (the path, or the folder's name if it has 6 letters or more; always on the most
  specific area). `brainArea` opens an area: its files (up to 90, the most read and the ones that define the most), what
  each one defines with its line, which are read together and its notes. It works the same for code, documents or
  configuration: it does not depend on the language. It runs with `cachedEngineCall` (separate process, a minute of
  cache) because it builds the map and reads all the sessions; in wa-banking-channel (1,262 files, 19 sessions) it takes
  ~0.5 s.
- Panel → **Memoria → Arquitectura, Explorar y Galaxia** (Architecture, Explore and Galaxy;
  [`src/map/relations.mjs`](../../../engine/src/map/relations.mjs)): the project's relations, taken from the text so they work
  in any language and also in documents. `relationsOf` reads each file of the map once and notes where each definition
  (function, class, table…) and each file by its name (a document that links to another, a script that runs another)
  is named. So as not to join everything with everything:
  - document headings and configuration keys do not join, nor names that are not distinctive (they have to be
    camelCase, with an underscore or a class of 6 letters or more: «status» or «repository» appear in any file; in
    wa-banking-channel a controller was «used» by 329 files);
  - a name defined in more than 6 files does not join, and if it is in several the one in the same area wins (two
    services with their `Settings` and their `config.py`: without this a change «reached» 1,042 of 1,262 files).
  With that: `architecture` (how many files of an area name something from another), `fileView` (content, what it
  defines, whom it uses, who uses it and impact: direct, reached up to 3 hops and how many are tests), `galaxy` (a
  definition with who uses it and what it uses, 1 to 3 layers, up to 160 nodes; a class covers its methods, and if the
  mention falls in a method with a common name it is attributed to the nearest joining definition), `findSymbols`,
  `popularSymbols` and `mapFiles`. All through `api/memory/brain` (`?vista=`, `?archivo=`, `?galaxia=`,
  `?simbolos=`), in a separate process and with a minute of cache: wa-banking-channel's index is built in ~1.7 s. It is
  a guide, not a compiler's analysis: the screen says so.

`boardServer(root)` ([`src/run/board.mjs`](../../../engine/src/run/board.mjs)) builds the command: `process.execPath` +
`engine/bin/opensoma.mjs mcp --root …`; inside opensoma it adds `ELECTRON_RUN_AS_NODE=1` so Electron's executable runs as
Node and does not open another window. **All the steps** receive this server.

## Questions between roles and to the person

- `RESULTADO: pregunta` + `PARA: <role>` → the engine runs a short step of the asked role with the question and returns
  the answer to the one who asked (`askable` limits whom one can ask).
- `PARA: persona` → [`src/run/questions.mjs`](../../../engine/src/run/questions.mjs): `consultas/<id>.json` in the session;
  the answer goes in `<id>.respuesta.json` (whoever asks and whoever answers never write the same file). That part of the
  session waits; the rest of the team continues. It is answered from the app or the phone. `limits.ask_person: false` =
  the team decides on its own.

## External MCP servers (`mcp:` in team.yaml)

- **Local (stdio)**: `command`, `args`, `env`. **Remote (http)**: `url`, `headers`.
- Secrets go as `${VARIABLE}`; the value is stored encrypted and injected into the process's environment (see
  [11](11-security-and-secrets.md)).
- `auth: oauth` → the person connects from opensoma → Integrations (`src/lib/mcp-oauth.mjs`); the token stays in
  `.opensoma/oauth` and is passed as `Authorization: Bearer ${OPENSOMA_OAUTH_<NAME>}` (`withOAuthHeader`).
- `auth: tool` → the service does not accept opensoma's login (Figma only registers clients on its list and answers
  403): **each tool signs in on its own** with `<tool> mcp login <name>` (Claude Code, Cursor, Codex), in a console that
  Integrations → Connect opens (`loginConsoleCommand` in `src/run/tool-console.mjs`, which uses `loginCommand` and
  `prepareLogin` from `src/lib/mcp-tool-login.mjs`; `loginStatus` says whether the tool already signed in). The steps
  only receive the
  address; each tool stores the access. The known services (`mcp-login-hosts.mjs`) go this way even if the team.yaml
  says `oauth`. Traps: Claude Code requires a real terminal for the login and only knows configured servers (it is added
  in local scope with the same address the steps use); Cursor stores the access per folder and per server name, so
  those servers do not go in the step's plugin but in the project's `.cursor/mcp.json`.
- Key inside the address (e.g. Penpot: `?userToken=${PENPOT_MCP_KEY}`): Claude Code and Copilot fill it in as is,
  Cursor as `${env:VAR}` and OpenCode as `{env:VAR}` (the adapters convert it). Codex does not fill in variables in the
  address (and in Kiro it is not tested): `compileTeam` warns and Codex's step does not receive that server
  (`URL_SECRET_UNSUPPORTED`).
- `src/lib/mcp-probe.mjs` tests that a server answers (the panel's "Probar" (Test) button).
- Each role receives **only** the servers of its `mcp:`; each adapter writes them in its tool's format. How each one
  receives the access and the verification with real Notion in the six:
  [04 · Adapters](04-tool-adapters.md#how-each-roles-permissions-are-respected).
- Known traps (already solved): Cursor merges remote servers by address and preferred one from its own plugin for the
  same service without access (`distinctFromCursorPlugins`); Claude Code in read-only needs `mcp__<name>` in
  `--allowedTools` (`claudeReadOnlyTools`).
- Guides per integration (Notion, GitHub, Jira, Sentry, Google…) in [`docs/en/integrations/`](../integrations/README.md).

## n8n flows (`opensoma flujos-mcp`)

[`src/flows/`](../../../engine/src/flows): each flow configured in Integrations → n8n (`.opensoma/flujos.json`) is
exposed as an MCP action. In team.yaml: `mcp: { n8n: { command: opensoma, args: [flujos-mcp] } }` (Integrations → n8n
adds it; `command: opensoma` is replaced by the real executable and the project's folder, `expandOpensomaServer` in
`src/run/board.mjs`). See [`docs/en/integrations/n8n.md`](../integrations/n8n.md).
