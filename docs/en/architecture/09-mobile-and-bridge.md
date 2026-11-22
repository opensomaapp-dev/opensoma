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
  new order and unblock it: hint, skip a task, another tool for a role); the chat with a session's agent (the PC Office's:
  `GET`/`POST /api/runs/<id>/chat` and `/chat/<chat>` only with `send` or `retry`, without deleting); and the cards of a session's agents (`GET /api/runs/<id>/cards`: their tool, skills and integrations, without keys; read only). The
  Reviewer/editor, files, keys and terminals are **not** allowed. Attachments only shrunk (`?ancho=N`). Also: the list
  of projects and creating a new one (`GET`/`POST /api/mobile/projects`, only the name); seeing the project's board
  (`GET /api/shared-board`) and, on it, changing **only the requests between offices** (`POST` with `op` `ask`, `hold`,
  `answer`, `cancel`, `say` or `auto`: the fronts still belong to the PC), and changing the tool of an agent in a session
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
  the same on the PCs and on the phone (`lib/office-colors.ts` in the app; see [16 · The Office](16-office.md)). On the phone that colour is each
  office's dot in Pisos and its circle in Meet; the game is not in the app (`GET /api/office/looks` is still on the
  closed list, but the app no longer asks for it).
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
src/app/meet/          Meet: index (what they need from you and your PCs) and [office] (the call with one
                       PC's You): see below
src/lib/meet.ts        the Meet line from the phone: sending, collecting and what happens to the chat
src/components/task-detail.tsx  a task's detail (task/ uses it)
src/components/charts.tsx  charts made with Views (no SVG library)
src/lib/api.ts         requests to the bridge (always /celular/pedido with the panel's route)
src/lib/dashboard.ts   the home's calculations (per tool, per project, per day)
src/lib/session.tsx    links with several PCs (which one is watched, add, switch, unlink one), the project chosen
                       per PC; link.ts stores them encrypted; push.ts notices; use-poll.ts refresh (reads again when
                       switching PC or project)
src/components/pc-picker.tsx  the linked PCs: the cards in the header of Inicio and Sesiones (PcSwitcher: all in
                       view, one tap switches) and the sheet (status, switch, unlink, link another)
src/lib/use-floors.ts  the project on every PC, ready to show (used by Pisos and Meet)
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

**Meet (calling your PCs from the phone):** from the phone you call the **Vos** (You) of each linked PC: to ask how
the work is going and to answer what it needs when you are not in front of it. It is entered from **Inicio** (Home; the
**Meet** card), from **Más** (More) and from **Pisos** (Floors; «Meet: hablar con las oficinas», Meet: talk to the
offices). There are two screens:

- `src/app/meet/index.tsx`: at the top, **Te necesitan** (They need you): your agents' questions still unanswered,
  which lead to the Consultas (Questions) tab, and what another office asked you through the board, which leads to
  Pisos; below, **Tus PCs** (Your PCs), each with its colour and whether it is connected. Tapping one calls it.
- `src/app/meet/[office].tsx`: the call. On opening it calls that PC («Llamando…», Calling…); once answered you write
  in chat bubbles, with one-tap questions («¿Cómo vienen?», How is it going?; «¿En qué está cada tarea?», Where is each
  task?; «¿Hay algo frenado?», Is anything stuck?) and the microphone to **dictate**. **Cortar** (Hang up), or leaving
  the screen, ends the call; if nobody answered or it ended, **Llamar de nuevo** (Call again).

The phone uses **the same direct line as the PCs** (below, and in full in [19 · Meet](19-meet-calls.md)): it sends with
`POST /api/meet` and, since it has no open connection the PC could write to, it **comes to collect** what the PC left
for it with `GET /api/meet`, every 1.5 s while the call is open. `src/lib/meet.ts` holds `sendMeet`, `takeMeet` and
`meetApply` (a pure function: what happens to the chat with what arrived). Since the caller is the person, who is not
in front of the PC, **that office's You picks up right away** and answers with what the office knows (the board, its
sessions, its tasks and the project files); if that office has answering alone turned off, it rings on the PC like any
call. The chat is not stored: it lasts as long as the call.

Today the phone writes and dictates; it does not record or play voice messages (if one arrives, it says it can be
played on the PC). `src/lib/use-floors.ts` still gives the project on every PC (Pisos and Meet use it).

**The game is not on the phone:** the Office and the building were removed from the app (with its copy of the panel's
game); the game is only in the panel, that is, on the PC ([16 · The Office](16-office.md)).

**Build the APK (EAS):** EAS uploads the repo from the git root and only reads the root's `.easignore`: that file lets
only `mobile/app` through (without `node_modules`, `.expo`, `android`, `ios`) and includes `google-services.json` (~1 MB
instead of ~400). To see what it uploads without spending a build: `npx eas-cli build:inspect -p android -e preview
--stage archive --output <folder>`.

Guides: [`docs/en/mobile/local-development.md`](../mobile/local-development.md),
[`docs/en/mobile/opensoma-bridge.md`](../mobile/opensoma-bridge.md),
[`docs/en/mobile/notifications.md`](../mobile/notifications.md),
[`docs/en/guide/08-mobile-bridge.md`](../guide/08-mobile-bridge.md), [`docs/en/guide/09-mobile-app.md`](../guide/09-mobile-app.md).

## Meet: the direct line between two PCs

> All of Meet, with drawings, messages, timings and the You that answers alone: [19 · Meet: calls between
> offices](19-meet-calls.md). This is the summary.

A video call between two offices (calling, answering, text and voice messages, hanging up) **does not go through the
repository**: it travels over the live connection each PC already has with the bridge (a WebSocket), as one more
request from another PC, end-to-end encrypted. It arrives right away.

- **What is sent** (`MeetWire`, in `panel/src/lib/meet/state.ts`): `ring` calls you · `accept` answered · `busy` cannot
  take it · `end` hung up · `say` a message · `voice` a voice message (Opus in base64, up to ~90 s) · `auto` their You
  answered by itself · `file` one piece of a file (documents, up to 4 MB, only between PCs) · `typing`, `recording`,
  `idle` notices that they type, record or stopped. Always with the call it belongs to (`llamada`).
- **Closed list** (`meetProblem` in `desktop/lib/mobile.cjs`): `POST /api/meet` is in `allowedRemote()` (the "mirar"
  permission is enough) and only lets through those types, a short text or a small audio of a known format, the project
  and the look of the caller's You. Nothing else (no paths, files or HTML). Both the sender and the receiver check it.
  The **phone** uses the same line with its PC: `POST /api/meet` and `GET /api/meet` are in `allowed()`; with the
  `GET` it collects what the PC left for it (`meetOutbox`, `meetToPhone`), because the PC cannot write to it. Another
  PC cannot ask for that `GET`.
- **Where it arrives**: the receiving PC does **not** pass it to the panel or touch the project; it hands it to the
  screen (`onMeet` → `studio:meet` → `window.studio.meet.alRecibir`). If it does not have the project open, it answers
  503 and the caller sees it could not get through.
- **Who is who**: the bridge states the **name** of the sending PC (not the message); with that name the receiving PC
  knows which one to answer (its list of floors).
- **In the panel**: `lib/meet/line.ts` (send and receive), `lib/meet/state.ts` (what happens to the call, pure and with
  its tests), `lib/meet/use-meet.ts` (ties it to the game) and `components/meet/MeetProvider.tsx`, which sits above
  every screen: the call rings wherever you are in the app.

Live audio and video (talking on camera) needs WebRTC, which would use this same line for the two PCs to agree. Today
the call is text and voice messages.
