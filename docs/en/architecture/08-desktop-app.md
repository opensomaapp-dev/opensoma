# 08 · opensoma (desktop app, `desktop/`)

Electron (CommonJS `.cjs`). opensoma is the person's entry door: it chooses or creates a project, starts the panel for that
project and adds what a browser cannot do (real terminals, dictation, system notices, connection with the phone).

## Files

| File | What it does |
|---------|----------|
| `main.cjs` | Main process: window, menu, open project, IPC (`ipcMain.handle("studio:…")`), session notices, new panel version |
| `preload.cjs` | Exposes `window.studio` to the panel and to the home screen (only specific functions through `ipcRenderer.invoke`) |
| `ui/home.html`, `ui/loading.html`, `ui/studio.css` | Home screen (dashboard of all the projects with filters by period, project and tool —remembered in `localStorage`—: indicators, a card per tool that when touched shows its detail of tokens and credits, usage per day stacked by project or tool, split per tool and per project, statistics —performance per tool, token composition, sessions by status, calls and errors per day, activity map—, a card per project with its running session —its tasks' progress and who works now, refreshed every 15 s while it works—; **Otros pisos** (Other floors): the opensoma account's other PCs and their working sessions, through `studio.pisos` (with none linked, the card is still shown and says how to link them) —touching one opens the Office of a project on this PC with `?piso=…&proyecto=…&run=…`—; agents and the default one with its model) and loading screen. The charts are hand-built SVG (the screen does not load libraries). The **Vincular celular…** (Link phone…) button shows the QR code without opening a project: the home can ask for `studio:movil-estado` and `studio:movil-qr` (`fromHome` in `main.cjs` checks the request comes from `ui/home.html`; the rest of Mobile is still only the panel's) and opensoma draws the QR with the panel's `qrcode` library, which travels in the installer |
| `ui/home.html` → `ui/home/` (built from `panel/src/home/`) | **How the home is made**: with the same things as the panel (React, TypeScript, Tailwind, its `ui/` components and its colours), but as **its own page**: Next does not serve it, Electron opens it as a file. `panel/scripts/build-home.mjs` builds it with esbuild and Tailwind into `desktop/ui/home/home.js` and `home.css` (a folder git ignores), and `ui/home.html` only sets the language and the theme and loads it. It is built on its own: `npm run desktop` (`prestart`, only if something in `panel/src/home/` or in what it uses changed) and `npm run dist` / `dist:linux` (always, before `stage.cjs`); by hand, `npm run home` in `desktop/`. Its texts use the panel's `tr()` and their English is in `panel/messages/texts/en/home.json`. What belongs to the app it asks through `window.studio` (the types, in `panel/src/home/studio.ts`) |
| `lib/server.cjs` | Starts the panel on a free `127.0.0.1` port and builds new versions |
| `lib/project-panels.cjs` | Up to 2 live panels (one per project), turns off the one left unused for 10 min |
| `lib/projects.cjs`, `lib/new-project.cjs` | Recent ones (`studio.json` in the app's data folder) and new project |
| `lib/terminals.cjs` | Terminals with `node-pty`: take control of a step, a tool's or a role's console, the editor's shell |
| `lib/run-watch.cjs` | Watches the sessions' `events.jsonl` and generates notices (an agent's question, pending approval, session finished, failed, blocked or stopped, tool without a session or hung, very high usage, tools out of usage, and a step with no news for 10 min) |
| `lib/mobile.cjs` | Connection with the bridge: the phone's closed list (`allowed()`) and another PC's, shorter and depending on the permission (`allowedRemote()`); the other PCs (`floors`, `floorRequest`), the organization, the notices that something changed and the end-to-end encryption of each request (see [09](09-mobile-and-bridge.md)) |
| `lib/mobile-identity.cjs` | The PC's identity before the bridge (`movil.json`); if the secret cannot be decrypted, it starts with a new one (see [09](09-mobile-and-bridge.md)) |
| `lib/e2e.cjs` | End-to-end encryption with the phone and the other PCs (key pair, seal and open, the QR signature, the safety code) |
| `lib/quota.cjs` | This PC's tools that are out of quota now (reads `limits.json`), for the status the other PCs and the phone see |
| `lib/links.cjs` | Which addresses the window trusts: the panel by its exact origin (`sameOrigin`), what opens outside (`opensOutside`) and opensoma's own screens (`isOwnScreen`). See [11](11-security-and-secrets.md) |
| `lib/agents.cjs` + `lib/agents.mjs` | Status of the tools, their models and the summary of the recent projects (`proyectos` → `src/run/projects-overview.mjs`: 30-day usage, sessions and tasks) **in a child process** (it does not block the window) |
| `lib/dictation.cjs` | System voice dictation: Windows (Win+H), macOS (`startDictation:`), Linux → message |
| `lib/i18n.cjs`, `ui/i18n.js`, `ui/locales/en.json` | opensoma's language outside the panel (menu, notices, loading): see «Language» below |
| `scripts/stage.cjs` | Builds the panel in Next's "standalone" mode (`OPENSOMA_STANDALONE=1`, in `panel/.next-instalador`) and prepares `build/opensoma` for the installers: `engine/` and `panel/` with its `server.js` and **only the `node_modules` files it uses at run time** (about 6 thousand files instead of 51 thousand: what made installing slow on Windows). It adds what Next cannot see (`EXTRA`: the QR, the file dialog; native addons with their whole package, for their `.dll` files) and at the end **starts that panel and requests every screen**. Run by `npm run dist` (Windows) and `npm run dist:linux` (Linux: `.deb` and `.AppImage`, recompiling `node-pty` for Electron) |

## Slow queries on the home screen

`lib/agents.cjs` → `cachedQuery(key, query, { maxAgeMs })`: what is slow in `agents.mjs` (each tool's status, ~20 s) is
remembered in memory and on disk (`~/.opensoma/cache/studio/`) and returned instantly; after `maxAgeMs` it is renewed in
the background for next time. `studio:agentes-estado` uses it (5 min) and adds the preferences read at the moment (the
person chooses the default tool). `forgetQuery` forgets it.
Logging in or switching account in a tool happens outside opensoma and gives no notice: that is why the home screen,
after painting what was remembered, asks for a new check with `{ fresh: true }` (it waits for the query and uses neither
the stored result nor the account the engine remembers for slow tools), and repeats it each time the window gets the
focus back (no more often than every 20 s) and with the **Actualizar** (Refresh) button.

## How the panel runs

- It is launched with **the same Electron executable as Node** (`ELECTRON_RUN_AS_NODE=1`): the person does not need
  Node installed.
- `next start` if there is a built version (fast); otherwise, `next dev` while it is built in the background.
- Variables it receives: `SKILLFORGE_PROJECT_ROOT` (the project), `OPENSOMA_STUDIO=1`, `OPENSOMA_LOCALE` (the PC's
  language, for «El de la PC») and `OPENSOMA_PANEL_TOKEN` (the API credential of that start: see
  [11](11-security-and-secrets.md)). The port goes as an argument (`-p <port> -H 127.0.0.1`).
- `startRoute(panelRoot)`: opens at `/home`; if the built panel is older than that screen, it opens at `/sessions`.

## The PATH on macOS and Linux

An app opened from the desktop menu does not get the terminal's PATH: what the profile adds only in interactive
terminals (nvm and, with it, Node and everything installed with `npm install -g`: Codex, OpenCode, Kilo Code…) is
missing, and those tools showed as "not installed". On startup, `lib/shell-path.cjs` asks the user's terminal for its
PATH (`$SHELL -ilc`, without blocking the window) and adds the missing folders, plus the known ones in case the
terminal does not answer (`~/.local/bin`, the newest nvm version, npm, pnpm, volta, bun). The panel, the sessions and
the tool queries inherit it; the `OPENSOMA_SHELL_PATH` mark tells them it is already done. The engine does the same on
its own if it runs without opensoma (`refreshPathFromSystem` in `engine/src/lib/system-path.mjs`).

## New panel version (without cutting the work)

Only when running **from source**. The installed app ships the panel already built and without its code (`src`):
`isPanelStale` answers no and `updatePanelInBackground` does nothing. (Before, the installed app thought it was out of
date, because the installer build leaves `public` and the engine with a newer date than `.next`, and tried to rebuild:
on Linux, with the app folder read-only, that made no project open.)

When opensoma is updated (`isPanelStale`: the code is newer than `.next/BUILD_ID`):

1. `buildPanel` builds in **`.next-nuevo`** without touching the `.next` in use (with `SKILLFORGE_DIST=.next-nuevo` and
   `SKILLFORGE_SIN_TIPOS=1`); it takes the build cache along by renaming the folder. When it finishes it leaves `LISTO`
   (ready).
2. `main.cjs` notifies the panel (`studio:panel-nuevo`) → notice "Hay una versión nueva del panel · Usar ahora" (There
   is a new panel version · Use now; `PanelUpdateNotice.tsx`). There is no blocking dialog.
3. "Usar ahora" (or the menu **Ver → Usar la versión nueva del panel**, View → Use the new panel version, or opening
   opensoma again) → `useNewBuild`: turns off the panels, renames `.next` → `.next-viejo-<date>` and `.next-nuevo` →
   `.next` (instant), and starts them again. The old one is deleted in the background.
4. **Deleting a build** (a half-done `.next-nuevo`, a `.next-viejo-*`) always goes through `removeBuild` in
   `server.cjs`: Next leaves in `<build>/node_modules/` a link (on Windows, a junction) for each package it does not
   bundle (sharp, mammoth, exceljs, node-unrar-js, shiki), and inside Electron a recursive `fs.rm` **follows** those
   junctions and empties the real packages: the panel loses them and the next build fails ("Can't resolve 'sharp'").
   `removeBuild` removes those links first, one by one, and only then deletes the rest.

> That is why you must **never** build over `panel/.next` while opensoma is open (see
> [13](13-development-testing-conventions.md)).

## The `window.studio` bridge (preload)

| Function | What for |
|---------|----------|
| `terminal.*` | Open/write/resize/close terminals (take control, consoles, the editor's shell) |
| `movil.*` | Phone status and linking, account, projects folder |
| `pisos.{lista, pedir, operar, avisar, alCambiar}` | The other PCs of the account and of the organization: the list (`studio:pisos`), reading something from one (`studio:piso-pedido`, `GET`; the panel and the home), asking it to do something on one of its sessions (`studio:piso-operar`, panel only: what `allowedRemote` lists, depending on the permission of whoever asks), telling them something changed (`studio:piso-avisar`) and finding out when another one tells (`studio:piso-novedad`). See [09](09-mobile-and-bridge.md) |
| `organizacion.{ver, cambiar}` | The account's organization: see it, create it, and add, change or remove members (`studio:organizacion`, `studio:organizacion-cambiar`; panel only) |
| `recent()`, `pick(title)`, `info(dir)`, `init(dir)`, `forget(dir)`, `version()` | Home screen: recent ones, choose a folder, a folder's status, prepare it, remove it from the recent ones and the app's version |
| `herramientas()` | The engine's whole tool catalog, with its logo (`studio:herramientas`) |
| `oficinaMini(dir, runId)` | Home only: the address of the `/mini` screen of a session working in a recent project (`studio:oficina-mini`); opensoma starts that project's panel in the background |
| `dictado()` | System voice dictation |
| `agentesEstado()`, `modelos(tool)`, `agenteDefecto(tool, model)` | Home screen: tools and default agent (`~/.opensoma/preferencias.json`) |
| `proyectosResumen()`, `planes()` | Home screen: each project's summary (`projects-overview.mjs`, with what needs your attention and the efficiency) and plan usage with its projection (`usage.mjs`); both in the separate process (`lib/agents.mjs`) |
| `open(dir, route?)` | Opens a project; `route` (only panel routes, `safeRoute`) goes straight to a screen, e.g. `/sessions/<session>` from «Lo que necesita tu atención» (What needs your attention) |
| `panelNuevo.{hay, usar, onListo}` | New panel version |
| `i18n`, `idioma(v)`, `idiomaCambiado()` | The language (and the chosen one: `preference`) and its dictionary for opensoma's own screens (the preload asks for them on load, synchronously: `studio:i18n`); choose it from the home (`studio:idioma`, home only: saved with `lib/i18n.cjs` → `setLanguage`, the menu is rebuilt and what is on screen reloads; **Ver → Idioma** (View → Language) in the menu does the same); tell opensoma the panel changed it (`studio:idioma-cambiado`: the menu is rebuilt) |

Add a function: `ipcMain.handle("studio:<name>", …)` in `main.cjs` → expose it in `preload.cjs` → type it in
`panel/src/lib/studio.ts` → use it in the panel with `window.studio?.…` (the panel has to work without opensoma).

## Language

opensoma uses the same language as the panel (Configuración → Apariencia → Idioma, Settings → Appearance → Language, in
`~/.opensoma/preferencias.json`; with «El de la PC» (The PC's), `app.getLocale()`). Outside the panel there is no
next-intl: **the Spanish text is the key**.

- `ui/i18n.js` is the translator; it serves the main process (`require`) and the screens (`<script src>`):
  `tr("Abrir carpeta…")`, with variables `tr("{n} en esta PC", { n })` and ICU plurals
  (`{n, plural, one {# proyecto} other {# proyectos}}`). `translateDom` translates a screen's fixed HTML (the texts and
  `title`, `aria-label`, `alt`, `placeholder`, `data-periodo`).
- `ui/locales/en.json`: Spanish → English. Whatever is missing shows in Spanish.
- The **home** is separate: it is made with the panel's things, so it uses its `tr()` (`panel/src/i18n/text.ts`) and
  its English is in `panel/messages/texts/en/home.json`. `ui/home.html` sets the language in the page's `lang` before
  loading it.
- `lib/i18n.cjs` reads the preference (again on `studio:idioma-cambiado`) and gives `tr()` to the menu and to the
  notices of `run-watch.cjs` (the phone's come from there too: they go in the PC's language).
- The screens get the language and the dictionary from the preload (`window.studio.i18n`) and are drawn already
  translated; numbers and dates use `Intl` in that language.
- `test/i18n.test.cjs` collects every `tr("…")` and the screens' fixed HTML and checks that `en.json` has exactly
  those, with the same variables. That is why `tr()` always takes a fixed text, never a variable.
- Still in Spanish: what comes ready-made from the engine (the texts of «Lo que necesita tu atención», the notes and
  instructions of the tool catalog) and the processes' errors. That is another stage.

## Process rules (Windows)

- Every `spawn` of something that shows no window goes with `windowsHide: true`.
- What opensoma launches with the Electron executable as Node carries `ELECTRON_RUN_AS_NODE=1` (otherwise, it opens
  another instance of the app). The same for the board's MCP server and `ollamaStatus`.
- Nothing heavy in the main process: slow queries (detect tools, list models) go to a child process (`agents.cjs`),
  otherwise the window freezes.
- The panel launches the sessions with the *launcher → sitter* scheme: see
  [11](11-security-and-secrets.md#processes-on-windows).

## On quit: the sessions that keep working

A session runs in a separate process and **keeps going even if opensoma is closed** (including one waiting for an
answer from the person, which never ends by itself). That process works inside the project folder, and on Windows a
folder in use cannot be deleted or moved: it happened in Aurora, where the folder stayed locked until opensoma was
uninstalled (the uninstaller closes those processes).

So on quit (`before-quit` in `main.cjs`), `lib/live-runs.cjs` looks at the sessions of the recent projects that are
running with their process alive (`liveRuns`) and, if there are any, asks once: **Dejarlas trabajando** (leave them
working), **Detenerlas y salir** (stop them and quit; `stopRuns` closes the whole tree of each one; they stay cut and
can be resumed) or **Cancelar**. With no live sessions it asks nothing.

## Tests

`cd desktop && npm test` (`desktop/test/*.test.cjs`: panel-build, project-panels, run-watch, mobile, mobile-floors, mobile-identity, e2e, links, quota,
shell-path, terminals, agents, dictation, new-project, studio, i18n).

The app's data (Electron's `userData` folder): `studio.json` (recent ones, the folder for new projects from the phone
and whether the welcome was already shown), `movil.json` (the custom bridge, the PC's identity, the account's session,
the encryption key pair, each device's pinned key and the viewer tokens for other PCs; what is secret, encrypted by the
system), `logs/panel.log`. If the data folder from when the app was called «opensoma Studio» exists and the new one has
no data, it is moved on its own at startup.
