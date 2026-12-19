# 13 · Development, testing and conventions

## Run each part

Step by step from scratch: [build and run](../development/build-and-run.md).

| What | Command (from the root) |
|-----|-------------------------|
| Everything's dependencies | `npm run install:all` |
| Build the panel (with opensoma closed) | `npm run build:panel` |
| opensoma from the code | `npm run desktop` |
| All the tests (engine, opensoma and Office) | `npm test` |
| Engine tests | `cd engine && npm test` |
| One engine test | `cd engine && node --test test/observability.test.mjs` |
| The internal runner, by hand (to debug) | `cd <copy of a project> && node <repo>/engine/bin/opensoma.mjs run "<order>"` (it is what the panel launches) |
| Panel in development (only to program it) | `cd panel && SKILLFORGE_PROJECT_ROOT=<copy of a project> npx next dev` (opensoma's things —terminals, phone, floors— do not appear) |
| Panel lint | `cd panel && npm run lint` |
| Panel types | `cd panel && npx tsc --noEmit` |
| opensoma tests | `cd desktop && npm test` |
| Panel tests (the Office, the dictionaries and the standalone rules in `src/lib/test/`: who can call the API, Floors) | `cd panel && npm test` |
| Windows installer | `cd desktop && npm run dist` (it builds the panel itself, in `panel/.next-instalador`: it works with opensoma open; see [`docs/en/desktop/windows-installer.md`](../desktop/windows-installer.md)) |
| Linux installer (`.deb` and `.AppImage`) | On Linux: `cd desktop && npm run dist:linux` (see [`docs/en/desktop/linux-installer.md`](../desktop/linux-installer.md)) |
| Phone | see [`docs/en/mobile/local-development.md`](../mobile/local-development.md) |
| The app's types and lint | `cd mobile/app && npx tsc --noEmit && npx expo lint` |
| Bridge tests | `cd mobile/bridge && npm test` (Cloudflare's simulator) |
| Publish the bridge | `cd mobile/bridge && npm run deploy` (it is opensoma's Cloudflare account: confirm it first) |

## ⚠ Build the panel without breaking opensoma

opensoma, opened from this repository, uses `panel/.next` **while it is open**. Building there breaks it.

```bash
cd panel
SKILLFORGE_DIST=.next-prueba npx next build            # builds in another folder
SKILLFORGE_DIST=.next-prueba SKILLFORGE_SIN_TIPOS=1 npx next build   # if old types from .next-nuevo fail
cmd /c "rd /s /q .next-prueba"                         # when done (on Windows; rm -rf empties packages: see below)
```

- To check types use `npx tsc --noEmit` and discard the errors that come from `.next*/` (they are from old builds).
- Never delete or replace `.next`, `.next-nuevo` or `.next-viejo-*`: they belong to opensoma.
- To delete `.next-prueba` **on Windows** use `cmd /c "rd /s /q .next-prueba"` and not `rm -rf`: the build has links to
  packages in `node_modules` (sharp, mammoth, exceljs…) and `rm -rf` follows them and empties them. If it happened,
  `npm install` in `panel/` (and in `engine/`) fixes it.
- If you started a test server with `.claude/launch.json`, delete it when done.

## Test without touching real projects

- The tests use temporary folders (`mkdtempSync(join(tmpdir(), "osm-…"))`) and delete them in `finally`.
- `OPENSOMA_HOME` (and `NODE_TEST_CONTEXT` inside `node --test`) avoid touching the real `~/.opensoma`.
- To test against a real project: **copy it** to a temporary folder and work on the copy.
- `createEngine(root, { runStep })`: replace `runStep` with a fake one to test whole flows without tools (see
  `engine/test/run-engine.test.mjs`, `run-team-flow.test.mjs`).
- The tools' real outputs (without secrets) in `engine/test/fixtures/` or inline in the test.

## Code conventions

- **Language:** the **names** of files, folders, screens and API routes, in **English**; the interface, the messages,
  the comments and the documentation in simple **rioplatense Spanish** ("tenés", "elegí"; "sesión" for the person,
  *run/corrida* in the code), and the documentation also translated to English in `docs/en/`. Functions and variables
  in English except the ones already in Spanish. The data that already exists in the projects (folders inside
  `.opensoma/`, integration ids, the generated files' mark) is not renamed.
- **Interface texts, in two languages:** they are written in Spanish (the reference) and translated to English in
  the same change. In the panel, `tr("text")` and its line in `messages/texts/en/` (see [07](07-panel.md)); in opensoma's home (which is made with the panel's things), the same, in `messages/texts/en/home.json`; in opensoma's menu and notices, `tr("text")` and its line in `desktop/ui/locales/en.json` (see
  [08](08-desktop-app.md)). The tests warn if one is missing. The language the agents work in is separate.
- **Engine:** Node ≥ 22, ESM `.mjs`, not compiled and without TypeScript; types with JSDoc (`@typedef`, `@param`). It is
  a library of the app: what the person does has no commands (the internal runner is only for the app). Few
  dependencies (`yaml`, `jszip`, `node-unrar-js`).
- **opensoma:** CommonJS `.cjs` (Electron). The engine's code is imported with dynamic `import()`.
- **Panel:** strict TypeScript; components in `components/<area>/`, server in `lib/fs/`, client in `lib/api/`.
- **Comments:** they explain the *why* (a decision, a tool's trap, a Windows case), not the what. Keep the density of the
  file you are touching.
- **Errors for the person:** clear and actionable messages, which say where it is solved in the app ("Conectala en
  Configuración → Integraciones", Connect it in Settings → Integrations); never "run `opensoma …`". Other tools'
  commands, yes (`kiro-cli login`). The stack only with `OPENSOMA_DEBUG=1`.
- **Cross-platform:** everything that depends on the system (dictation, opening folders, secrets, processes) has to
  work —or warn— on Windows, macOS and Linux.
- **Processes:** `windowsHide: true` always; `spawn-safe` for `.cmd`; `ELECTRON_RUN_AS_NODE=1` if the executable can be
  Electron; nothing slow in opensoma's main process.
- **Files shared between processes:** write the whole file at once; whoever asks and whoever answers write different
  files (questions, control/handoff).

## Editing files with backslashes

Regular expressions and Windows paths (`\\`, `\d`) break easily with bash heredocs. For mechanical changes with those
characters use a Python script (exact replacement with `assert s.count(a) == 1`) or the editing tool, and in tests
`String.raw`.

## Commits

- Messages in Spanish, with a conventional prefix: `feat(area): …`, `fix: …`, `docs: …`.
- Before committing: `npm test` from the root (engine, opensoma and Office), and the panel's lint and types if it was
  touched.
- No push or publishing without the repo's owner deciding it.

## Documentation

| Folder | For whom |
|---------|-----------|
| `docs/en/guide/` | Whoever installs and uses opensoma (step by step) |
| `docs/en/integrations/` | Connect external tools (MCP) |
| `docs/en/development/`, `docs/en/mobile/`, `docs/en/desktop/` | Build and run everything from the code, phone app development and the installers |
| `docs/en/features/` | Explanation of specific functions (e.g. Build with AI) |
| `docs/en/architecture/` | Whoever touches the code (this) |
| `AGENTS.md` (root) | AI agents that work in this repository |

The documentation is in two languages: `docs/es/` (Spanish, the reference, with Spanish folder and file names) and
`docs/en/` (English, with English names). Which file matches which is in
[`docs/equivalencias.md`](../../equivalencias.md): a new document is added there. When changing something in the architecture (a new tool, a new data file, a process rule), update the matching
document **in both languages** and `AGENTS.md` if a rule changes.
