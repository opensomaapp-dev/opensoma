# 09 · Phone and bridge

```
phone (Expo) ──HTTPS──▶ bridge (Cloudflare Worker) ◀──WebSocket (outgoing)── opensoma ──▶ the project's panel
                              │
                              └─ Expo Push ─▶ notices to the phone
```

The PC **opens no ports**: opensoma connects outward to the bridge. The bridge only carries; **what can be asked for is
decided by opensoma** with a closed list.

## Bridge (`mobile/bridge/`)

Cloudflare Worker with two Durable Objects (`wrangler.toml`):

| Object | Key | Stores |
|--------|-------|--------|
| `PcHub` | the PC's id | hash of the PC's secret, linked phones and other PCs (hash of their token, their public key, whether it is a viewer and which member's), push destination |
| `Cuenta` (Account) | hash of the email | current sign-in code (hash, expires in 10 min), sessions (hash), the account's PCs, and the organization (members with their permission and their office) |

Main routes (detail in the header of `src/index.js`):

- `GET /pc/conectar?pc=ID` (WebSocket, `Bearer <the PC's secret>`): the PC connects.
- `POST /celular/vincular` with a single-use code (opensoma's QR) → the phone's token.
- `POST /celular/pedido` `{ metodo, ruta, cuerpo }` → passed to the PC, which answers it with its panel.
- `/cuenta/*`: sign in with email + code (without passwords) to see the account's PCs and link without a QR.

Only **hashes** of secrets and tokens are stored. Local development and deployment: [`docs/en/mobile/`](../mobile/).

**The PC's connection goes with the hibernation API** (`state.acceptWebSocket`, `webSocketMessage`, `webSocketClose`):
between messages the `PcHub` sleeps and the connection stays open. opensoma's ping (every 30 s) is answered by Cloudflare
on its own (`setWebSocketAutoResponse`), without waking it up. With a plain `accept()` each open opensoma kept its object
awake all day and the free plan ran out of time (*Exceeded allowed duration in Durable Objects free tier*): the bridge
stopped working for all the PCs until 00:00 UTC. Since nothing stays in memory when it wakes up, the connection is
asked from the runtime (`getWebSockets("pc")`) and not stored in the object.

## opensoma's side (`desktop/lib/mobile.cjs`)

- `createMobileLink(...)` keeps the WebSocket, retries, receives requests and answers them with the project's panel.
- `allowed(method, route, body)` = **the closed list**: see sessions, board, team, questions, chats and the architect;
  the summary of all the projects (`GET /api/mobile/summary`, opensoma builds it with `projects-overview.mjs`), the usage
  (`GET /api/observability` only with `pagina`) and the tools; act on sessions (approve, ask for changes, resume, stop,
  new order and unblock it: hint, skip a task, another tool for a role); the chat with a session's agent (the Office's:
  `GET`/`POST /api/runs/<id>/chat` and `/chat/<chat>` only with `send` or `retry`, without deleting); and the cards of a session's agents (`GET /api/runs/<id>/cards`: their tool, skills and integrations, without keys; read only). The
  Reviewer/editor, files, keys and terminals are **not** allowed. Attachments only shrunk (`?ancho=N`). Also: the list
  of projects and creating a new one (`GET`/`POST /api/mobile/projects`, only the name); seeing the project's board
  (`GET /api/shared-board`) and, on it, changing **only the requests between offices** (`POST` with `op` `ask`, `hold`,
  `answer`, `cancel` or `auto`: the fronts still belong to the PC), and changing the tool of an agent in a session
  (`action: "role"`, from its card); seeing the integrations and the flows (`GET /api/tools`,
  `/api/tools/flows`); uploading a chat attachment in parts (`POST /api/attachments`); deleting a session (without
  deleting its branch: `?rama=` is rejected) and deleting a chat with a tool. Not possible: looking for or bringing
  sessions from other PCs (`/api/runs/published`) or launching a session tied to a project task (`projectTask`).
- The new order carries the same as in the panel: team (`GET /api/teams` to choose it; installing or removing teams
  only from the PC), the session it starts from and the specification. `specFromPhone` leaves files **only from the
  project** (relative paths, without `..`, or `C:\`, `\\server`, `/` or `~`): from the PC they are chosen from any
  folder, from the phone not.
- A session's activity in the app (`mobile/app/src/components/events.ts`) translates the same events as the panel's
  `RunLive.tsx`, briefly. If the engine adds an event the person has to see (another tool, a delivery, an
  integration), add it in both.
- The app's tool catalog (`src/constants/tool-catalog.ts`, with its tested or experimental status) is generated from
  `engine/src/tools/catalog.mjs`: after changing the catalog, `node assets/tools/generate.mjs` from `mobile/app`.
- **A PC is recognised by its team, not by its network name.** A PC's name (`DESKTOP-…`) does not say what it does;
  its default team does ("backend"). It arrives two ways: the PC's hello to the bridge carries `equipo` (the default
  team of the open project; `getTeam` in `mobile.cjs`, which `main.cjs` reads again every minute and reports if it
  changed), and the bridge returns it with each PC of the account; and each project's summary
  (`projects-overview.mjs`) brings `defaultTeam`, so Pisos shows it per project. The phone puts "Equipo backend" first
  and the PC's name smaller (Pisos, the list of PCs, the PC picker and the headers of Inicio and Sesiones: `pcLabel` in
  `lib/api.ts`), and the PC's Pisos does the same on each floor. **Notifications** start with the team ("backend ·
  DESKTOP-… · Aprobación pendiente") and carry it in `datos.equipo`. And when one PC asks another for something, it
  sends its team **inside the encrypted request** (only a valid team name is accepted, and it is only displayed): it is
  recorded as "desde otra PC (DESKTOP-… · equipo backend)" in the activity and the audit. An earlier opensoma or bridge
  does not send it: only the name shows. The team's name is shown **readable** (`backend-java` → "Backend Java":
  `teamTitle`, the same in the panel, the phone and opensoma). **On the PC** the same happens across Pisos and the
  Office (`panel/src/lib/floor-names.ts`): the project board, the requests between offices, costs, progress, closing,
  audit, the account's other PCs and the floor picker say "Backend Java (DESKTOP-…)"; for a PC that does not have this
  project, the team of its open project is used (the bridge reports it). And each office of the project has **its
  colour** (the suit and the sign of its You in the game, and a dot in Pisos): it comes from the PC's name, so it is
  the same on the PCs and on the phone (`lib/office-colors.ts` in the app; see [16 · The Office](16-office.md)). On the phone the Office is the same as on the PC (daytime, with people): how each agent is dressed
  is **read** from the PC (`GET /api/office/looks`, on the closed list; dressing them, only on the PC).
- Without a project open in opensoma, the requests go to the most recent one (`listProjects()[0]`); without any, the
  error says "abrí uno en tu PC" (open one on your PC).
- **The PC's identity** (`lib/mobile-identity.cjs`): its id and its secret, in `movil.json`, with the secret
  encrypted by the system (`safeStorage`). On Linux that encryption depends on the session's keyring: a `movil.json`
  saved with another keyring (another install, another desktop session) cannot be decrypted. Before, that error left
  opensoma without connecting and the screen on "Esperando la conexión con el puente…" (Waiting for the connection
  with the bridge…) forever. Now the file is set aside (`movil.viejo-<date>.json`) and the PC starts with a new
  identity: you have to sign in to the account and link the phone again, but it connects. And if the configuration
  cannot be read for another reason, `connect()` shows it as an error on the screen.
- **Other PCs (the «floors»):** `floors(session)` lists the account's other PCs and those of the organization's other
  members, and `floorRequest(...)` reads something from one or asks it to do something on one of its sessions. The
  first time this PC links as a **viewer** (`/cuenta/vincular` with the PC's session) and stores the token (and the
  other PC's public key) encrypted in `movil.json` (`visores`, through `main.cjs`); if the token stops working, it
  links again. What another PC can do is stated by `allowedRemote(method, route, body, permiso)`, a shorter list than
  the phone's: read the same as the phone; approve, ask for changes and answer questions with the «aprobar» (approve)
  permission; resume, stop, give a hint, skip a task and launch an order with «lanzar» (launch). No chats, architect,
  attachments, deleting or changing a role's tool. The PC that receives the request decides: another PC of the same
  account can do everything on that list; a member of the organization, what their permission allows (the bridge is
  asked and it is remembered for a minute); whoever is no longer a member, nothing. The bridge only stops old viewers
  (without `opera`) that want more than reading. The Office (the **Piso** (Floor) selector,
  `panel/src/lib/floors.ts`), the **Pisos** (Floors) screen and opensoma's home (**Otros pisos**, Other floors) use
  it. Detail: [bridge, 3.7 bis](../mobile/opensoma-bridge.md).
- **End-to-end encryption** (`lib/e2e.cjs`; in the app, `src/lib/e2e.ts`): the PC and each phone or other PC have
  their key pair; the bridge hands out only the public ones and passes `{ cifrado: { n, c } }` without reading it.
  Each device's key is pinned the first time (`trust`, in `movil.json`); with the QR it is checked with a secret that
  does not go through the bridge, and without a QR both ends show a safety code. A device with a key cannot ask
  unencrypted; each request carries its time (±5 min) and is not served twice. Older links stay unencrypted until the
  app is updated. The notices (push) are not encrypted.
- **Organization**: `organization()` and `organizationChange()` talk to `/cuenta/organizacion`,
  `/cuenta/organizacion/miembro` and `/cuenta/organizacion/quitar`. The bridge says who asks (`miembro`); what they
  are allowed is decided by the PC.
- **News**: `announce(tema)` sends `{ tipo: "novedad", tema, proyecto }` and the bridge passes it to the other PCs of
  the account and of the organization, which receive `onNews` (→ `studio:piso-novedad`). It carries no content.
- **The PC's status**: `GET /api/mobile/summary` also returns `salud` (opensoma's version, system and `sinCupo`, from
  `lib/quota.cjs`).
- When adding a function to the phone, add its route to `allowed`; if another PC can ask for it, to `allowedRemote`
  with the permission it requires. In both cases, with its test in `desktop/test/mobile.test.cjs`.
- `run-watch.cjs` generates the notices that go out as push.

## App (`mobile/app/`)

Expo Router + React Native (see `mobile/app/AGENTS.md`).

```
src/app/(tabs)/        tabs: index (home: dashboard of all the projects, like opensoma's, with the running
                       sessions), new (new order), questions, chat, more
src/app/sessions.tsx   the project's list of sessions
src/app/run/           a session's detail, questions, approve / ask for changes / resume (the buttons hide
                       until the session changes state, with a 90 s cap)
src/app/consumption/   AI usage of the project or of a session (sesion and titulo parameters): the same as
                       Observability on the PC, in four tabs (its parts: components/consumption-sections.tsx)
src/app/tools.tsx      supported and installed tools, with logos
src/app/task/, chat/, architect/, link.tsx, integrations.tsx
src/app/office.tsx     the Office (the team as people in an office), landscape and full screen: see below
src/office/            its scene (DOM component), windows, chat and game/ (copied from the panel)
src/components/task-detail.tsx  a task's detail (task/ and the Office's whiteboard use it)
src/components/charts.tsx  charts made with Views (no SVG library)
src/lib/api.ts         requests to the bridge (always /celular/pedido with the panel's route)
src/lib/dashboard.ts   the home's calculations (per tool, per project, per day)
src/lib/session.tsx    links with several PCs (which one is watched, add, switch, unlink one), the project chosen
                       per PC; link.ts stores them encrypted; push.ts notices; use-poll.ts refresh (reads again when
                       switching PC or project)
src/components/pc-picker.tsx  the linked PCs: the cards in the header of Inicio and Sesiones (PcSwitcher: all in
                       view, one tap switches) and the sheet (status, switch, unlink, link another)
src/app/building.tsx   the project's building (one office per PC), landscape and full screen
src/lib/use-building.ts  the project on every PC, ready to show (used by Pisos and the building)
src/constants/         tool-icons.ts and tool-catalog.ts (generated by assets/tools/generate.mjs), theme.ts,
                       integration-icons.ts
```

**Several PCs:** the phone keeps a list of links (`opensoma.vinculos` in SecureStore: `{ items, activa }`; the old
`opensoma.vinculo` version, with only one, is converted on its own the first time) and the project chosen on each PC
(`opensoma.proyectos`). Each link is a different phone for that PC's PcHub, with its token: when the app opens, the
notice token is registered on all of them. opensoma sends in each notice `datos.pc` (its id) and `pcNombre`, and the
title starts with the PC's name: when tapping it, the app switches to that PC (`switchPc`) before opening the run.
Linking a PC that was already there again replaces its token and deletes the old one in the bridge. Unlinking deletes
only that PC.

**The Office on the phone:** the same game as the panel's (`panel/src/lib/office/`, see [16 · The Office](16-office.md)).
The engine, the drawing, the art and the session reading (`source.ts`) are **copied** to `src/office/game/` with
`scripts/copy-office.mjs` (run it when the panel's Office or its art changes): the app builds on its own, without
importing from another folder. The scene (`src/office/scene.tsx`) is an **Expo DOM component** (`'use dom'`): it runs in
its own WebView and draws with the same Canvas 2D, so it looks the same as on the PC; on Expo's web it is shown in the
page. It has no network of its own: the screen passes it `read` (reads the session through the bridge, every 4 s live),
the usage (`/api/observability`, first page) and whom you are chatting with; the scene returns to it, always in JSON, a
snapshot of the world for the windows (`OfficeSnap`, in `src/office/types.ts`, at most twice per second), what was
touched and each agent's and You's portrait as a PNG (`avatarsOf`: the person, dressed as in that office). With a large team
it uses the same camera as the panel (`game/camera.ts`, with the `LEGIBLE_MOVIL` threshold: the size with which a team
of 12 is seen on the phone in landscape): one finger drags (`panBy`), two pinch (`zoomAt` around the midpoint), and the
minimap, «Seguir la acción» (Follow the action) and the edge notices are HTML inside the DOM component, placed with
`pad` (what the bar and the phone's edges cover). The card's «Ver en la oficina» (See in the office) sends `locate` and
the scene calls `focusOn`. The snapshot (`OfficeSnap.zones`) carries each zone's tasks (`zoneTasks`): touching a zone's
board (on the wall) gives `{ kind: 'board', zone }` and the whiteboard opens with only those. The windows (whiteboard,
agent card, observability, door, rack, the session and the diary) and the chat are native, with the style
of `src/office/holo.tsx` (light panels, with the game's colors, not `theme.ts`'s). The screen goes in landscape (`orientation:
'landscape'` in its `Stack.Screen`; the rest of the app stays portrait with `orientation: 'portrait'`, and `app.json`
allows both) and the `Modal`s on top declare `supportedOrientations` (otherwise, iOS rotates the screen when opening
them). The chat is the session's (`/api/runs/<id>/chat`): opensoma lets it read, start, send and retry, nothing more. On
entering it puts itself in the session's state, like the panel's; with none running it shows «Nueva sesión» (New
session; the New tab's form, `components/new-run-form.tsx`) and, halted or waiting for you, the **Cómo seguir** (How to
continue) bar and window (`src/office/next-steps.tsx`: approve or ask for changes, questions with `QuestionCard`,
resume, stop and the `?view=recovery` diagnosis with hint, skip and another tool: opensoma allows `guide`, `skip` and
`role` from the phone). The console (`src/office/console.tsx`) reads the session's events gradually (`?since=N`, every
4 s) and shows them with `describe`, like the session's screen, plus the questions between agents and the send-backs.
Touching an agent opens its **terminal** (`src/office/terminal.tsx`): a glass panel on the side, opposite the agent (the
scene sends with what was touched where it was, `onHit(hit, x)`), with the last lines of `Actor.term` that travel in the
snapshot (`actors[].term`, up to 40); from it the card opens. On the PC there can be three and they follow the agent; on
the phone, one and fixed (the snapshot arrives twice per second, not enough to follow it). When the session finishes
well, the snapshot brings `level` (`levelResult`, computed in the scene) and the **end-of-level screen**
(`src/office/level-complete.tsx`) appears if you watched it finish; afterwards, with «Resultado» (Result). What is drawn
in the scene (ambient lights, usage panel, light tubes, the vacuum, the elevator, the kitchen, the meeting room) arrives
on its own with `game/`, with the room's art (`game/people.ts`, `game/art/atlas-clara.ts`).

**The project's building on the phone** (`src/app/building.tsx`, full screen and with the phone sideways; it is
entered from **Inicio** and from **Pisos**, with "Entrar al edificio"): with the project on two or more of the linked
PCs, it is the game's building (`src/office/building.tsx`, another DOM component). Tapping an office enters that
office (if it belongs to another PC, it first switches to it). It used to sit in a box inside Pisos: it was small and,
inside a scrolling screen, dragging it moved the screen and not the building. While its viewer loads you see the
game's loading screen (`onReady`), not a blank box. Its logic, its
drawing and its art are also copied from the panel (`building.ts`, `building-draw.ts`, `art/building-atlas-clara.ts`). The
offices and the fronts are built on the native side (`src/lib/use-building.ts`, the same Pisos uses) from each PC's
summary, through the bridge, and the project board, and cross as JSON; what was tapped comes back. It asks the PC for nothing new: no
routes had to be added to the closed list. Detail: [16 · The Office](16-office.md), "The building".

**What the phone's Office has just like the panel's** (besides the game, which is the same code): each agent's **deck
of cards** on its card and the **achievements** at the end (`src/office/cards.tsx`; it asks for the cards every 15 s
from `GET /api/runs/<id>/cards` and the achievements come from the world snapshot, `OfficeSnap.achievements`), and the
**chat as part of the game** (`src/office/chat.tsx`): while the agent answers you see what it is doing and for how long
(the activity after your message, with `tidyActivity`), there are **quick requests** above the text box, and the screen
hands the scene (`chatSay`) what it is doing and what it answered, so its agent says it (`chatDoing`, `setChatting(…,
answer)`). With the chat minimized, the answer shows up in a bubble **over its pill** with «Ver completo» (in the panel
the bubble goes over the agent: on the phone the scene is a separate component and the pill is native). The
workstations (the desk with its monitors, the video call between agents) and all the art come with the copied game.

**Build the APK (EAS):** EAS uploads the repo from the git root and only reads the root's `.easignore`: that file lets
only `mobile/app` through (without `node_modules`, `.expo`, `android`, `ios`) and includes `google-services.json` (~1 MB
instead of ~400). To see what it uploads without spending a build: `npx eas-cli build:inspect -p android -e preview
--stage archive --output <folder>`.

Guides: [`docs/en/mobile/local-development.md`](../mobile/local-development.md),
[`docs/en/mobile/opensoma-bridge.md`](../mobile/opensoma-bridge.md),
[`docs/en/mobile/notifications.md`](../mobile/notifications.md),
[`docs/en/guide/08-mobile-bridge.md`](../guide/08-mobile-bridge.md), [`docs/en/guide/09-mobile-app.md`](../guide/09-mobile-app.md).
