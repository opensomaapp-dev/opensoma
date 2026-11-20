# opensoma on the phone: bridge, accounts and app

Reference document of everything needed to use opensoma from the phone:

- what each piece is and how the architecture is put together;
- what was configured in **Cloudflare** (dash.cloudflare.com) and in **Resend** (resend.com), and why;
- all the commands;
- how the code is organized and what each file does;
- how to test it, operate it and solve problems.

> Push notices (Expo + Firebase, building the APK and testing): **`docs/en/mobile/notifications.md`**.
>
> For end users there are shorter step-by-step guides: `guide/08-mobile-bridge.md` (own bridge) and
> `guide/09-mobile-app.md` (emulator, Expo Go and APK).

---

## Index

1. [What it is and what it is for](#1-what-it-is-and-what-it-is-for)
2. [The architecture](#2-the-architecture)
3. [How each flow works](#3-how-each-flow-works)
4. [Security](#4-security)
5. [Cloudflare: concepts and what was done](#5-cloudflare-concepts-and-what-was-done)
6. [Resend: concepts and what was done](#6-resend-concepts-and-what-was-done)
7. [All the commands](#7-all-the-commands)
8. [Bridge routes (API)](#8-bridge-routes-api)
9. [Messages between opensoma and the bridge (WebSocket)](#9-messages-between-opensoma-and-the-bridge-websocket)
10. [File structure](#10-file-structure)
11. [Where each configuration lives](#11-where-each-configuration-lives)
12. [Test everything on the PC (without Cloudflare or emails)](#12-test-everything-on-the-pc-without-cloudflare-or-emails)
13. [Operation: see logs, update, roll back](#13-operation-see-logs-update-roll-back)
14. [Common problems](#14-common-problems)
15. [Pending](#15-pending)

---

## 1. What it is and what it is for

With the **opensoma app** on the phone (Android now, iOS later) the person can:

- watch their team's runs live: status, tasks, activity and the delivery report;
- **approve** or **ask for changes** when the team waits for their approval;
- **answer the questions** the agents ask them (`PARA: persona`);
- give the team a **new order**;
- **build the team with AI**: see proposals, ask for changes, install them;
- receive **push notices** when something needs their attention or a run finishes.

What is **not** on the phone: the Reviewer (the IDE-like file editor), the terminals, the keys and opening things on
the PC. That stays only in opensoma.

The problem to solve: the team works on the person's **PC**, inside opensoma, and the PC is usually behind a
router, without a public address. The phone cannot reach it directly. The solution is a **bridge** on the internet that
both connect to.

---

## 2. The architecture

```
┌──────────────────────┐        HTTPS         ┌───────────────────────────────────────┐   WebSocket (outgoing)  ┌──────────────────────┐
│  Phone app           │ ───────────────────▶ │  Bridge (Cloudflare Worker)            │ ◀────────────────────── │  opensoma     │
│  (Expo / React       │   requests, login    │                                       │   the PC connects       │  (Electron, on the PC)│
│   Native)            │                      │  ┌─────────────┐   ┌───────────────┐  │   outward               │                      │
│                      │ ◀─ push notices ──┐  │  │ Account (DO)│──▶│  PcHub (DO)   │  │                         │  ┌────────────────┐  │
└──────────────────────┘                   │  │  │ one per     │   │  one per PC   │  │                         │  │ Connector      │  │
                                           │  │  │ email       │   │               │  │                         │  │ (mobile.cjs)   │  │
                                           │  │  └─────────────┘   └───────────────┘  │                         │  └───────┬────────┘  │
                                           │  └──────────┬────────────────┬───────────┘                         │          │ local HTTP │
                                           │             │ email          │ push                                │  ┌───────▼────────┐  │
                                           │             ▼                ▼                                     │  │ Panel (Next)   │  │
                                           │      ┌────────────┐   ┌──────────────┐                             │  │ /api/...       │  │
                                           └──────│ Expo Push  │◀──│  (notices)   │                             │  └───────┬────────┘  │
                                                  │ (+ FCM)    │   └──────────────┘                             │          │           │
                                                  └────────────┘   ┌──────────────┐                             │  ┌───────▼────────┐  │
                                                                   │   Resend     │ ◀── 6-digit code             │  │ Engine         │  │
                                                                   │  (emails)    │                             │  │ runs           │  │
                                                                   └──────────────┘                             │  └────────────────┘  │
                                                                                                                └──────────────────────┘
```

### The pieces

| Piece | What it is | Where it runs | Code |
|---|---|---|---|
| **Phone app** | Android app made with Expo (React Native). Screens: home with the projects dashboard, sessions, questions, new order, chat, architect, account and several PCs | On the phone | `mobile/app/` |
| **Bridge** | A Cloudflare *Worker*: a small program that runs on Cloudflare's servers, always available on the internet | Cloudflare, in the product's account | `mobile/bridge/` |
| **PcHub** | One *Durable Object* per PC: it keeps that PC's data (linked phones, which account it belongs to) and keeps the connection with opensoma open | Inside the bridge | `mobile/bridge/src/index.js` |
| **Account** | One *Durable Object* per email: the current sign-in code, the sessions and the account's PCs | Inside the bridge | `mobile/bridge/src/account.js` |
| **opensoma's connector** | The part of opensoma that connects to the bridge, answers the phone's requests (with a closed list of what is allowed) and sends the notices | On the PC, inside opensoma | `desktop/lib/mobile.cjs` |
| **Panel** | opensoma's interface (Next.js). It has the **Mobile** screen and the `/api/...` routes the phone uses | On the PC | `panel/` |
| **Engine** | The one that does the runs. The **questions to the person** live here | On the PC | `engine/src/run/` |
| **Resend** | Service that sends the emails with the sign-in code | Internet (resend.com) | Called from `account.js` |
| **Expo Push** | Expo's service that delivers the notifications to the phone. On Android it uses Google's FCM underneath | Internet (exp.host) | Called from `index.js` |

### Why like this

- **The PC opens no ports.** opensoma connects *outward* to the bridge, like a browser opening a page. There is no need
  to touch the router or the firewall.
- **The bridge does not keep the work.** It does not store files, runs or conversations: it only passes requests and
  notices. It stores the minimum to authenticate (section 4).
- **opensoma decides what can be done from the phone.** The bridge carries but does not decide. Even if someone had a
  token, they could only do what opensoma's closed list allows.
- **Durable Objects:** each PC and each account have their own "object" with their own memory and small database. It
  is what allows keeping a connection with a PC open and having all of that PC's requests go through the same place.

---

## 3. How each flow works

### 3.1 opensoma connects to the bridge

1. The first time, opensoma creates a **PC id** (24 characters) and a **secret** (64 characters). It stores them in
   `movil.json`, in opensoma's data folder. The secret is encrypted with the system (DPAPI on Windows).
2. opensoma opens a WebSocket to `wss://<bridge>/pc/conectar?pc=<id>` with `Authorization: Bearer <secret>`.
3. That id's PcHub compares the secret's hash with the one it has stored. The first time it registers it.
4. opensoma sends `hola` (hello: the PC's name and open project). The bridge answers `bienvenida` (welcome) with the
   linked phones and the account, if it has one.
5. Every 30 seconds opensoma sends `ping`. If the connection drops, it retries more and more spaced out (2, 4, 8… up to
   60 seconds).

### 3.2 Sign in with the account in opensoma (email and code)

1. opensoma → **Mobile** → type your email → **Enviarme el código** (Send me the code).
2. opensoma calls `POST /cuenta/codigo { email }`. That email's **Account** object:
   - creates a 6-digit code and stores only its hash, which expires in 10 minutes;
   - sends it by email with **Resend**;
   - allows up to 5 sends per hour.
3. You type the code → **Entrar** (Sign in). opensoma calls
   `POST /cuenta/entrar { email, codigo, tipo: "pc", pc: <id>, secreto: <secret> }`.
4. The Account checks the code (5 attempts and single use). Then it asks the **PcHub** to check the PC's secret
   (`/interno/reclamar`). Only if it matches does the PC join the account.
5. The Account returns a **session** (`<account id>.<token>`). opensoma stores it encrypted.

### 3.3 Sign in with the account on the phone and choose the PC

1. In the app: **Entrá con tu email** (Sign in with your email) → same email → code.
2. The app calls `POST /cuenta/entrar { tipo: "celular" }` and receives its own session and the list of **the account's
   PCs**, with their status: connected or not, and which project it has open.
3. You tap a PC. The app calls `POST /cuenta/vincular { pc }`. The Account checks the PC is its own and asks the PcHub
   to create a new phone (`/interno/celular`).
4. The PcHub creates a **phone token** (it stores only the hash), tells opensoma (`vinculado`, linked) and returns it.
5. From there the app uses that token for all the requests to that PC. The account session only works to "switch PC".

### 3.4 Link with the QR code (the main way, without an account)

1. opensoma → **Mobile** (inside a project) or **Vincular celular…** (Link phone…, on Home, without opening a project):
   the QR appears big as soon as opensoma is connected to the bridge. In Mobile it renews on its own when it expires or
   after linking a phone; on Home, with **Generar otro código** (Generate another code). On Home opensoma draws the QR
   (`studio:movil-qr`), because that screen does not load libraries.
   A phone can link **several PCs**: each one gives it its own token (in the app, **PCs → Vincular otra PC**, Link
   another PC).
2. opensoma asks the bridge for a code (`pedir-codigo` over the WebSocket): 8 characters, 10 minutes, single use, 5
   attempts.
3. The QR contains
   `{"v":1,"u":"<bridge>","p":"<PC id>","c":"<code>","k":"<the PC's public key>","s":"<single-use secret>"}`.
   `k` and `s` go only if the PC has keys (3.7 quinquies). Today the QR in **Mobile** carries them; the one on the
   home screen does not yet, so a phone linked from there ends up with the key **pinned**, not **verified**.
4. The app scans it, or you paste the text, and calls `POST /celular/vincular?pc=<id> { codigo }`. It receives its
   token the same as in 3.3.

It is useful for an **own bridge** without emails configured, or if you do not want to use an account.

### 3.5 A request from the phone (for example, see the runs)

```
App ──POST /celular/pedido?pc=ID {metodo:"GET", ruta:"/api/runs"}──▶ Bridge (PcHub)
                                                                      │ checks the phone's token
                                                                      │ sends "pedido" over the WebSocket
opensoma (connector) ◀──────────────────────────────────────────────────┘
   │ is it in the closed list?  no → answers 403 "No permitido desde el celular"
   │ yes → fetch http://127.0.0.1:<panel port>/api/runs  (with the X-Opensoma-Celular mark)
   │ sends "respuesta" with the status and the body
Bridge ──▶ App  (the same answer the panel would give)
```

- If opensoma is not connected, the bridge answers **503** "La PC no está conectada" (The PC is not connected).
- If opensoma does not answer in 25 seconds, it answers **504**.
- The app asks for the data every few seconds, and **only** while the screen is in view and the app in the foreground.

### 3.5 bis See any project (not only the one open in opensoma)

In the app, tapping the project's name (at the top in Home) chooses which project to watch among **opensoma's recent
ones**. Choosing another **does not change** what is open on the PC:

1. The app asks for the list with `GET /api/mobile/projects`. opensoma itself answers it, without going through the
   panel: `{ id, nombre, ruta, abierto, equipo }` (id, name, path, open, team). The `id` is a short hash of the path.
2. From there, each request of the app carries `?proyecto=<id>` (for example `/api/runs?proyecto=3f2a…`).
3. opensoma's connector takes out that parameter and chooses the panel:
   - if it is the project open in the window, it uses that panel;
   - if not, it starts that project's panel **in the background** (`desktop/lib/project-panels.cjs`), without showing
     it. It turns it off on its own after 10 minutes without requests. There are two at a time at most: if a third is
     asked for, the one used longest ago is turned off.
4. The closed list applies the same to all the projects.

Without a project chosen in the app, the one open in opensoma is watched. If opensoma has none open (it is on its home
screen), it answers with the **last one opened** (the first of the recent ones) instead of giving an error: that way the
phone keeps seeing sessions, questions and tools.

The first time a project opens in the background it takes a few seconds (it starts its panel).

**New project from the phone.** In the same selector, **Nuevo proyecto** (New project): the phone sends **only the
name** (`POST /api/mobile/projects { nombre }`, opensoma answers it). opensoma:

1. validates the name: without ` / : * ? " < > |`, without `..`, without Windows reserved names, from 2 to 60
   characters;
2. creates the folder **inside the projects folder** chosen in opensoma → Mobile → *Proyectos nuevos desde el celular*
   (New projects from the phone). By default it is the last open project's folder (for example `C:\Workspaces`), or
   `Documents\opensoma`;
3. prepares it (the internal runner's `init`) and adds it to the recent ones;
4. the app switches to that project and opens **Armar el equipo con IA** (Build the team with AI).

From the phone you cannot choose a path or create anything outside that folder (`desktop/lib/new-project.cjs`).

### 3.5 ter AI usage and tools

- **Inicio** (Home tab, `(tabs)/index.tsx`): the same dashboard as opensoma's home screen, with the data from
  `GET /api/mobile/summary` and the same calculations (`src/lib/dashboard.ts`): what needs your attention, filters by
  period, project and tool, indicators, a card per tool (tapping it shows its detail), usage per day, split per tool
  and per project, statistics (performance, token composition, sessions by status, calls and errors, activity map),
  the projects (with their running session: task progress and who works now; while one is working, the dashboard
  refreshes every 15 s) and the PC's agents. Tapping a project opens **Sesiones** (`sessions.tsx`, what used to be the
  home: the project with its selector and its sessions).
- **Consumo de IA** (AI usage; App → Más → *Consumo de IA*, screen `consumption/index.tsx`): at the top, a card per
  project with its tokens, sessions and tasks over 30 days (`GET /api/mobile/summary`, opensoma answers it); tapping one
  switches to that project. Below, the project's usage (`GET /api/observability?pagina=1&desde=…`): period, a card per
  tool (tapping it shows its detail of tokens by type and credits), tokens per day, performance per tool, per role and
  per session. Tapping a session, or *Consumo de IA de esta sesión* (This session's AI usage) on its screen, opens the
  same usage for that session (`&sesiones=<id>`).
- **Herramientas de IA** (AI tools; App → Más → *Herramientas de IA*, screen `tools.tsx`): the ones installed on the PC
  with their session, the account and the plan usage (`/api/onboarding`, `/api/tools/limits`), and all the ones
  opensoma supports with the command to install them or sign in (that is done on the PC). On entering and on pull to
  refresh it asks for `/api/onboarding?revisar=fondo`: the PC answers what it remembers and checks its tools in the
  background (it takes ~30 s, more than the bridge waits), and the app reads again after 30 and 60 seconds. That way a
  new account shows up without reopening anything.
- The logos are the same as opensoma's, in PNG: `node assets/tools/generate.mjs` (from `mobile/app`) regenerates them
  with the catalog's list (`src/constants/tool-icons.ts` and `tool-catalog.ts`). Run it when you add a tool to the
  catalog or a logo to `desktop/ui/tools`.

### 3.6 Push notices

1. opensoma watches the runs of **all the recent projects**, not only the open one (`desktop/lib/run-watch.cjs`). If the
   notice is from a project that is not open, the title starts with its name. It notifies about:
   - a pending approval;
   - an agent's question;
   - the end of a run;
   - a tool without a session or hung;
   - the team waiting for the tools' usage to renew;
   - very high consumption of a task or of the session;
   - a role with no news for several minutes (it may be stuck).
2. It shows the notice on the desktop and also sends it to the bridge (`aviso`).
3. The PcHub sends it to **Expo Push** for each linked phone that has a notice token.
4. Expo delivers it to the phone (on Android, through FCM). Tapping the notice switches to that project and opens that
   run in the app.

In **Expo Go** there are no push notices on Android. The installed app (APK) is needed, with the FCM credentials
loaded in Expo (section 15).

### 3.7 Questions to the person

1. An agent needs a decision nobody in the team can make. It ends its step with `PARA: persona` and
   `RESULTADO: pregunta`.
2. The engine stores the question in `.opensoma/runs/<run>/consultas/<id>.json` and notifies (`person_question`). **Only
   that part of the run waits**: the rest of the team continues.
3. The person answers from the app or the phone (`POST /api/questions`). The answer is stored in another file
   (`<id>.respuesta.json`), so two processes never write the same file.
4. The engine reads it (it checks every 2 seconds) and the agent continues with the answer.
5. If the run is cut while it waits, when it resumes it does not ask again: the same question is used.
6. It can be turned off per team with `limits.ask_person: false` in `team.yaml`.

### 3.7 bis Another PC of the account watches this one's sessions (the «floors»)

To see another PC's sessions from opensoma (the Office's **Piso** (Floor) selector and **Otros pisos** (Other floors) on
Home):

1. Both PCs signed in with the same email (3.2).
2. opensoma asks for the account's PCs (`GET /cuenta/pcs` with its session) and takes out its own.
3. The first time it watches one, it links as a **viewer**: `POST /cuenta/vincular { pc }` with **the PC's** session.
   The Account checks that both are its own and that it is not the same PC, and asks the PcHub for a token marked
   `visor` (viewer; without push notices). opensoma stores it encrypted in `movil.json` (`visores`).
4. Each request goes through `POST /celular/pedido?pc=ID` with that token, like the phone. If the token no longer works
   (the other PC unlinked it), it links again once.
5. **What another PC can ask for is decided by the answering PC.** Viewing is the same as the phone can do. It can
   also **direct** a session, with a shorter closed list (`allowedRemote` in `desktop/lib/mobile.cjs`): approve,
   request changes and answer a question; resume, stop, give a hint, skip a task and launch an order. Nothing else.
   The `pedido` arrives with `visor: true`, the name of the requesting PC (`visorNombre`) and, if it belongs to
   another person of the organization, their email (`miembro`).
6. The requesting opensoma cuts off beforehand what is not on that list. The bridge lets anything other than `GET`
   through only for viewers linked with this version (`opera`); earlier ones still get 403 «Desde otra PC solo se
   puede mirar» (from another PC you can only watch).

On the watched PC's Mobile screen, the viewer appears in the list as **otra PC · de tu cuenta** (another PC · of your
account; or whose it is) and can be unlinked. When signing out of the account, opensoma forgets its viewer tokens.

### 3.7 ter The organization: several people, each with their own account

1. One person creates the organization (`POST /cuenta/organizacion { nombre }`). Their Account object becomes the
   owner and keeps the member list: `{ email, permiso, oficina }`. They get the `administrar` permission.
2. They add another person by email (`POST /cuenta/organizacion/miembro { email, permiso, oficina? }`). The owner
   Account tells that person's Account which organization it belongs to (`orgDe`). An account is in a single
   organization.
3. Permissions, from least to most: `mirar` (view), `lanzar` (launch), `aprobar` (approve), `administrar` (manage).
   Only someone who manages adds, changes or removes people; anyone can leave
   (`POST /cuenta/organizacion/quitar { email }`). If the account that created it leaves, the organization is
   dissolved.
4. `GET /cuenta/pcs` returns, besides one's own PCs, those of the other members (`deLaOrganizacion`, each with
   `de: email`). A PC links to another member's PC the same way as to its own, as a viewer; the token is marked with
   the requester's email.
5. **The bridge says who is asking; the PC applies the permission.** The PC receiving a request with `miembro` looks
   up the organization (`GET /cuenta/organizacion`, remembered for a minute) and checks that email's permission. If
   it is no longer listed, it can do nothing, not even view. Another PC of the same account carries no `miembro`: it
   is the same person.

### 3.7 quater Telling others something changed

When a PC changes the project board, it sends `{ tipo: "novedad", tema: "tablero" }` over its connection. The PcHub
passes it to the Account, and the Account to the other PCs of the account and, once, to those of the organization's
other members. Each one receives `{ tipo: "novedad", tema, proyecto }` and its screen reads the board from the
repository again. The notice **carries no content**. A PC without an account has nobody to tell. There is a cap of 30
per minute per PC.

### 3.7 quinquies End-to-end encryption

What the phone (or another PC) asks a PC, and what it answers, is encrypted between the two ends. The bridge carries
it without reading it.

1. **Keys.** Each end has a key pair (X25519). The PC sends its public key in `hola`; the phone, when linking
   (`clave`). The bridge stores and hands out only the **public** ones: it returns `clavePc` to the phone, and the PC
   gets the phone's in `vinculado` and `celulares`. The private one never leaves each device (on the PC, encrypted in
   `movil.json`; on the phone, in encrypted storage, with the link).
2. **An encrypted request** goes as `POST /celular/pedido { cifrado: { n, c } }` (`nacl.box`: X25519 +
   XSalsa20-Poly1305, in base64). The bridge passes it as is in the `pedido` and returns the encrypted `respuesta`
   as is. Inside the request go `{ t, metodo, ruta, cuerpo }`; inside the response, `{ status, cuerpo, re }`.
3. **So the bridge cannot swap the keys.** The QR code carries the PC's public key (`k`) and a one-time secret that
   does not go through the bridge (`s`). The phone uses the key from the QR and "signs" its own with that secret
   (`firma`); the PC verifies it and the link becomes **verified**. Without QR (through the account, or between
   PCs), the key is accepted the first time and stays **pinned** on the PC (`confianza` in `movil.json`); both ends
   show a six-digit **safety code**, derived from both keys, to compare.
4. **What the PC does not accept:** an unencrypted request from a device that has a key (426: the bridge cannot
   downgrade it to plain text); one whose time is more than five minutes off, or repeated (`t` and the one-time
   number `n`); one that does not open with that device's pinned key; and any from a device whose key changed. The
   response names the request it answers (`re`): it cannot be swapped with another's.
5. **Earlier links.** They keep working unencrypted. When the app is updated, it creates its keys, stores them and
   uploads the public one (`POST /celular/clave`); from then on it is encrypted. A key already set is not changed:
   the device has to be linked again.
6. **What stays unencrypted:** push notifications (the title and a short text, they go through Expo's push service)
   and the names of the PC and of its open project that the bridge shows in the PC list.

The code is in `desktop/lib/e2e.cjs` and `mobile/app/src/lib/e2e.ts` (same format; a test crosses them).

### 3.8 Unlink and sign out

| Action | Where | What happens |
|---|---|---|
| Unlink a phone | opensoma → Mobile → Desvincular (Unlink) | The PcHub deletes that token: the phone can no longer ask for anything |
| Unlink a PC | App → Más → Desvincular (the one being watched) or **PCs → ✕** | The phone asks that PC's bridge to delete its token (`/celular/desvincular`). The other PCs stay linked |
| Switch PC | App → Inicio (the PC's card) or Más → Cambiar de PC (Switch PC) | It switches to watching another of the linked PCs. It deletes nothing: all keep sending notices |
| Link another PC | App → **PCs → Vincular otra PC** | QR or account, like the first time. It is added to the list |
| Sign out of the account | App → **Elegí tu PC** (Choose your PC) → **Salir** (Sign out) | The account session is deleted on the phone |
| Sign out | opensoma → Mobile | The PC leaves the account: the account's phones no longer see it in the list |

---

## 4. Security

### What the bridge stores (never passwords)

| Where | What it stores |
|---|---|
| **Account** (one per email) | The email; the **hash** of the current code with its expiry and attempts; the dates of the last sends (for the per-hour limit); the **hash** of each session's token; the list of the account's PCs |
| **PcHub** (one per PC) | The **hash** of the PC's secret; which account it belongs to; the PC's name and open project; the linked phones (name, **hash** of their token, Expo notice token); the current QR code |

Tokens and secrets travel only over HTTPS and the bridge stores only their hash (SHA-256). If someone read the bridge's
database, they could not use them.

### Limits against abuse

- **Code by email:** 6 digits, expires in 10 minutes, 5 attempts, single use, at most 5 sends per hour per email.
- **QR code:** 8 characters without letters that get confused, expires in 10 minutes, 5 attempts, single use.
- **The comparisons** of codes and tokens are constant-time, so as not to give hints.
- **A PC only joins an account if it proves its secret.** Knowing a PC's id is not enough.
- **The `/interno/...` routes** are only used between the bridge's objects. From outside they answer 404.

### opensoma's closed list (the only thing that can be asked from the phone)

It is in `desktop/lib/mobile.cjs` → `allowed()`.

| Method | Route | What for |
|---|---|---|
| GET | `/api/runs`, `/api/runs/<id>` | See runs |
| GET | `/api/team`, `/api/onboarding`, `/api/tools/limits`, `/api/board`, `/api/project` | Team, status, tools, board |
| GET | `/api/teams` | Installed teams, to choose which one to work with in a new order (installing or removing teams, only from the PC) |
| GET | `/api/shared-board` | The project's board and its costs (view only) |
| GET | `/api/tools`, `/api/tools/flows` | Each agent's integrations and whether they are connected (without keys) |
| GET | `/api/attachments/<id>?ancho=N` | A chat attachment, shrunk (without `ancho` it is not allowed) |
| GET | `/api/runs/<id>/chat`, `/api/runs/<id>/chat/<chat>`, `/api/runs/<id>/cards` | Chat with an agent of the session (Office) and the agents' cards |
| GET | `/api/architect`, `/api/architect/<id>` | The architect's proposals |
| GET | `/api/questions` | Pending questions |
| GET | `/api/agent-chats`, `/api/agent-chats/<id>` | Chats with the PC's tools |
| GET | `/api/mobile/projects` | opensoma's recent projects and the projects folder (opensoma answers it) |
| GET | `/api/mobile/summary` | AI usage (30 days, per day and tool), sessions and tasks of all the recent projects: the same summary as opensoma's home dashboard (opensoma answers it, with `engine/src/run/projects-overview.mjs`) |
| GET | `/api/observability?pagina=N` | AI usage of the project or of a session (`&sesiones=<id>`), with date filters. Only with `pagina`: the list of calls comes 25 at a time (without it they would all come and not fit in a bridge message) |
| POST | `/api/runs` | New order, with `team`, `from` (session it starts from) and `spec`. A file specification can only be from **inside the project** (relative paths, without `..`): that way nobody with the linked phone reads other files on the PC |
| POST | `/api/runs/<id>` with `action`: `approve`, `reject`, `resume`, `stop`, `guide`, `skip`, `role` | Approve, ask for changes, resume, stop, give a hint, skip a task, change a role's tool for that session |
| POST | `/api/runs/<id>/chat`, `/api/runs/<id>/chat/<chat>` with `action`: `send`, `retry` | Start the chat with an agent of the session, write to it or retry |
| POST | `/api/attachments` | Upload a chat attachment, in parts |
| POST | `/api/architect` | New proposal |
| POST | `/api/architect/<id>` with `action`: `changes`, `retry`, `install` | Ask for changes, retry, install |
| POST | `/api/questions` | Answer a question |
| POST | `/api/mobile/projects` | New project: only the name (opensoma answers it) |
| POST | `/api/agent-chats`, `/api/agent-chats/<id>` | Start a chat with a tool and write to it |
| DELETE | `/api/runs/<id>` | Delete a session (never with `?rama=`: the git branch is only deleted from the PC) |
| DELETE | `/api/agent-chats/<id>` | Delete a chat with a tool |

Any of these routes can carry `?proyecto=<id>` for another recent project (section 3.5 bis).

`/api/runs/published` (the handoff between PCs) and an order with `projectTask` (a project task) cannot be requested
from the phone.

Any other method or route answers **403**. For example: the Reviewer, the files, the terminals, the keys, opening folders or
taking control of a step.

### CORS

The bridge accepts requests from any origin (`Access-Control-Allow-Origin: *`) because the app also runs in a browser
(web version, for tests). There are no cookies: everything goes with tokens. A foreign page cannot do anything without
a token.

### Privacy

The requests from the phone and from the other PCs are **end-to-end encrypted** (3.7 quinquies): the bridge cannot
read what is asked or what is answered. What it does see: which device talks to which PC, when and how much it
weighs; the names of the PC and of its open project; who is in each organization and with which permission; and the
push notifications (a title and a short text). It does not store the requests. A phone with an earlier version of the
app still asks unencrypted: there the bridge sees them in memory when passing them, until it is updated. It is good
to say so in the privacy policy. For whoever does not want to go through opensoma's bridge there is the **own
bridge** (`guide/08-mobile-bridge.md`).

---

## 5. Cloudflare: concepts and what was done

### Concepts

| Concept | What it is |
|---|---|
| **Cloudflare account** | Where everything lives. One was created in the product's name: `opensoma.app@gmail.com` |
| **Workers** | Small programs Cloudflare runs on its servers around the world. They answer HTTP and WebSocket requests. There is no server to maintain |
| **`workers.dev` subdomain** | Free address Cloudflare gives each account. The product's is **`opensoma-app.workers.dev`**. Each Worker stays at `<worker-name>.opensoma-app.workers.dev` |
| **The `opensoma-puente` Worker** | The bridge. Its name comes from `name` in `wrangler.toml`. Address: **`https://opensoma-puente.opensoma-app.workers.dev`** |
| **Durable Objects** | Objects with their own memory and a small SQLite database, each with an id. All the requests with the same id go to the same object. Two classes are used: `PcHub` (id = the PC's id) and `Cuenta` (Account; id = hash of the email) |
| **Bindings** | How the Worker's code accesses other things. `env.PC` and `env.CUENTA` are the Durable Objects; `env.EMAIL_DESDE` is a variable |
| **Migrations** | They tell Cloudflare there is a new Durable Object class. `v1` created `PcHub` and `v2` created `Cuenta`. They are applied on their own when publishing |
| **Variables (`vars`)** | Configuration values that are not secrets. They are in `wrangler.toml`. Example: `EMAIL_DESDE` |
| **Secrets** | Values that cannot be seen either in the code or in the dashboard. They are loaded with `wrangler secret put`. Example: `RESEND_API_KEY` |
| **Wrangler** | Cloudflare's command-line tool to test and publish Workers. It is installed inside `mobile/bridge` |
| **Free plan** | About 100,000 requests per day, Durable Objects with SQLite included, no card. If it goes over the limit, the bridge stops answering until the next day, at no charge |
| **Paid plan** | USD 5 per month, with much more usage. You switch without changing anything in the bridge |

### What was done, step by step

1. **The account was created** at `dash.cloudflare.com/sign-up` with `opensoma.app@gmail.com` and the email was
   confirmed.
2. **No domain was added.** "Add a domain" is to buy or bring a domain; it is not needed to start.
3. **The subdomain was chosen** in **Compute → Workers & Pages**. In the right panel (*Account details → Subdomain*)
   it was set to `opensoma-app.workers.dev`.
4. **Wrangler was authorized** from the PC with `npx wrangler login`: the browser opened, the product's account signed
   in and **Allow** was clicked. "Authorization granted to Wrangler" appeared.
5. **The bridge was published** with `npm run deploy`. Wrangler uploaded the code, created the two Durable Objects
   (through the migrations) and showed the address `https://opensoma-puente.opensoma-app.workers.dev`.
6. **It was checked** by opening `/salud`: it answers `{"ok":true,"servicio":"opensoma-puente"}`.
7. **Pending:** load the Resend key with `npx wrangler secret put RESEND_API_KEY` (section 6).

### Where to look in Cloudflare's dashboard

| What you want to see | Where |
|---|---|
| The bridge and its versions | **Compute → Workers & Pages → opensoma-puente** |
| The day's usage (requests) | Workers & Pages, right panel **Usage** |
| Variables and secrets | opensoma-puente → **Settings → Variables and Secrets** (secrets are seen only by name) |
| Live logs | opensoma-puente → **Logs** / **Observability**, or from the terminal with `npx wrangler tail` |
| Durable Objects | **Compute → Durable Objects** (`PcHub` and `Cuenta`) |

---

## 6. Resend: concepts and what was done

### Concepts

| Concept | What it is |
|---|---|
| **Resend** | Service to send emails from programs. The bridge uses it to send the 6-digit code |
| **API Key** | The key with which the bridge asks Resend to send an email. It is a secret: it is loaded only in Cloudflare |
| **"Sending access" permission** | The key can only send emails, not manage the account. It is the minimum permission needed |
| **`onboarding@resend.dev` sender** | The test sender Resend provides. With it **you can only send to the Resend account's email** |
| **Verified domain** | With an own verified domain you can send to anyone and with an own sender, for example `hola@opensoma.app`. It is verified by adding some DNS records (SPF and DKIM) Resend indicates |
| **Free plan** | About 3,000 emails per month and 100 per day. Each login is one email |

### What has to be done

1. **Create the account** at `resend.com/signup` with `opensoma.app@gmail.com` and confirm the email.
2. **Create the API Key:** in the dashboard, **API Keys → Create API Key**:
   - name: `opensoma-puente`;
   - permission: **Sending access**;
   - domain: *All domains*.

   Copy the key: it is shown **only once**.
3. **Load it in Cloudflare**, without pasting it in files or in the chat:
   ```powershell
   cd D:\Workspaces\opensoma\mobile\bridge
   npx wrangler secret put RESEND_API_KEY
   ```
   Paste it when the terminal asks for it and press Enter. Wrangler stores it encrypted in the Worker and updates it
   on its own.
4. **Test:** opensoma → Mobile → type `opensoma.app@gmail.com` → Enviarme el código → "Tu código de opensoma: 123456"
   (Your opensoma code) has to arrive. Check spam the first time.

### When there is a domain (so it reaches the clients)

1. Buy the domain, for example `opensoma.app` (about USD 10 per year). It can be bought on Cloudflare (**Domains**).
2. In Resend: **Domains → Add domain** → add the DNS records it indicates. If the domain is on Cloudflare, they are
   added in **DNS → Records**. Wait until it says **Verified**.
3. Change the sender in `mobile/bridge/wrangler.toml`:
   ```toml
   [vars]
   EMAIL_DESDE = "opensoma <hola@opensoma.app>"
   ```
4. Publish again with `npm run deploy`.

---

## 7. All the commands

They all run in **PowerShell**. The Wrangler ones, inside `D:\Workspaces\opensoma\mobile\bridge`.

### Bridge (Cloudflare)

| Command | What it does |
|---|---|
| `npm install` | Installs Wrangler and what the bridge needs (once, or after updating) |
| `npx wrangler login` | Authorizes Wrangler to use your Cloudflare account (opens the browser) |
| `npx wrangler whoami` | Shows which account you are connected with |
| `npx wrangler logout` | Closes Wrangler's session on this PC |
| `npm run deploy` | Publishes the bridge (`wrangler deploy`). The address does not change |
| `npx wrangler secret put RESEND_API_KEY` | Loads or changes the Resend key (it asks for it in the terminal) |
| `npx wrangler secret list` | Lists the loaded secrets (only the names) |
| `npx wrangler secret delete RESEND_API_KEY` | Deletes a secret |
| `npx wrangler tail` | Shows live the published bridge's requests and errors (Ctrl+C to exit) |
| `npx wrangler deployments list` | Lists the published versions |
| `npx wrangler rollback` | Goes back to the previous version if a publication went wrong |
| `npx wrangler delete` | Deletes the bridge from Cloudflare (careful: the accounts and links are lost) |
| `npm run dev` | Runs the bridge on the PC (`http://127.0.0.1:8787`), for tests |
| `npx wrangler dev --port 8787 --var MODO_PRUEBA:1` | The same, but without sending emails: the code comes back in the answer |
| `npm test` | The bridge's tests: it runs a local bridge and tests linking, requests, notices and accounts |

### opensoma

In `D:\Workspaces\opensoma\desktop`:

| Command | What it does |
|---|---|
| `npm start` | Opens opensoma from the repo |
| `npm test` | opensoma's tests (includes the connector with a local bridge) |
| `$env:OPENSOMA_PUENTE="http://127.0.0.1:8787"; npm start` | Opens opensoma using another bridge (for example, the local one) |

### Panel

At `D:\Workspaces\opensoma` (the root):

| Command | What it does |
|---|---|
| `npm run build:panel` | Builds the panel, with opensoma closed. Afterwards opensoma builds the new versions on its own ([Build and run](../development/build-and-run.md), section 3.2) |

### Phone app

In `D:\Workspaces\opensoma\mobile\app`:

| Command | What it does |
|---|---|
| `npm install` | Installs the app's dependencies |
| `npx expo start` | Starts the app to test. In the terminal: `a` opens the Android emulator, `w` the web version, `r` reloads. The QR works for Expo Go |
| `npx expo start --tunnel` | The same, but through an internet tunnel (phone on another network) |
| `$env:EXPO_PUBLIC_PUENTE="http://127.0.0.1:8787"; npx expo start --clear` | The app using another bridge (for example, the local one) |
| `npx tsc --noEmit` | Checks the types |
| `npx expo lint` | Checks the code |
| `npm run icons` | Regenerates the icons from the brand |
| `npx eas-cli@latest login` | Signs in to your Expo account (to build the APK) |
| `npx eas-cli@latest init` | Creates the project in Expo and writes its id in `app.json` (the notices use it) |
| `npx eas-cli@latest build --profile preview --platform android` | Builds the APK on Expo's servers and gives the link to download it |
| `npx eas-cli@latest credentials` | Loads the FCM credentials for the push notices |

### Android emulator

| Command | What it does |
|---|---|
| `emulator -list-avds` | Lists the virtual phones (for example `Medium_Phone_API_37.0`) |
| `emulator -avd Medium_Phone_API_37.0` | Turns on that virtual phone |
| `adb devices` | Lists the connected or emulated phones |
| `adb reverse tcp:8787 tcp:8787` | Makes the emulator's `127.0.0.1:8787` be the PC's (to test with the local bridge) |

---

## 8. Bridge routes (API)

Base address: `https://opensoma-puente.opensoma-app.workers.dev`

### General

| Route | Who | What it does |
|---|---|---|
| `GET /salud` | Anyone | `{ ok: true, servicio: "opensoma-puente" }` |

### PC (opensoma)

| Route | Authentication | What it does |
|---|---|---|
| `GET /pc/conectar?pc=ID` (WebSocket) | `Bearer <the PC's secret>` | opensoma's permanent connection. The first time it registers the secret |

### Phone

| Route | Authentication | Body | Answer |
|---|---|---|---|
| `POST /celular/vincular?pc=ID` | — (QR code) | `{ codigo, nombre, push?, clave?, firma? }` | `{ token, celular, pc, proyecto, clavePc }` |
| `GET /celular/estado?pc=ID` | `Bearer <phone token>` | — | `{ enLinea, pc, proyecto, celular, clavePc? }` |
| `POST /celular/pedido?pc=ID` | `Bearer <phone token>` | `{ metodo, ruta, cuerpo? }` | The answer from opensoma's panel |
| `POST /celular/push?pc=ID` | `Bearer <phone token>` | `{ push }` | `{ ok }`: where to send the notices |
| `POST /celular/desvincular?pc=ID` | `Bearer <phone token>` | — | `{ ok }`: deletes its token |
| `POST /celular/clave?pc=ID` | `Bearer <phone token>` | `{ clave }` | `{ ok, clavePc }`: an earlier link uploads its public key. Once set it is not changed (409) |

### Accounts

| Route | Authentication | Body | Answer |
|---|---|---|---|
| `POST /cuenta/codigo` | — | `{ email }` | `{ ok, vence }` and sends the email |
| `POST /cuenta/entrar` | — | `{ email, codigo, tipo: "pc" \| "celular", nombre, pc?, secreto? }` | `{ sesion, email, pcs? }` |
| `GET /cuenta/pcs` | `Bearer <session>` | — | `{ email, pcs: [{ id, nombre, proyecto, enLinea, desde }], deLaOrganizacion: [{ …, de }] }`. The second ones are the PCs of the organization's other members |
| `POST /cuenta/vincular` | `Bearer <the phone's or another PC's session>` | `{ pc, push?, clave? }` | `{ token, celular, pc, proyecto, clavePc }`. With a PC's session, the token is a **viewer** one (no notices; what it can do is decided by the answering PC) and it also works for the PC of another member of the organization; a PC does not link to itself (400) |
| `POST /cuenta/salir` | `Bearer <session>` | — | `{ ok }`. If it is a PC, it leaves the account |
| `GET /cuenta/organizacion` | `Bearer <session>` | — | `{ organizacion: { nombre, admin, miembros: [{ email, permiso, oficina }], yo: { email, permiso } } \| null }` |
| `POST /cuenta/organizacion` | `Bearer <session>` | `{ nombre }` | Creates it: this account becomes the owner, with `administrar` |
| `POST /cuenta/organizacion/miembro` | `Bearer <session>` | `{ email, permiso, oficina? }` | Adds or changes a member (needs `administrar`). `permiso`: `mirar`, `lanzar`, `aprobar` or `administrar` |
| `POST /cuenta/organizacion/quitar` | `Bearer <session>` | `{ email }` | Removes them (needs `administrar`, or being oneself). If it is the account that created it, it dissolves it |

### Internal (only between objects; from outside they answer 404)

In the PcHub: `/interno/info`, `/interno/reclamar`, `/interno/soltar`, `/interno/celular`, `/interno/avisar`. In the
Account: `/interno/org`, `/interno/pcs`, `/interno/org-unir`, `/interno/org-dejar`, `/interno/org-miembro`,
`/interno/org-quitar`, `/interno/vincular-miembro`, `/interno/novedad`. The Account and the PcHub use them to talk to
each other.

### Common errors

| Code | Meaning |
|---|---|
| 400 | A piece of data is missing or invalid |
| 401 | Wrong or expired token, session, secret or code |
| 403 | Not allowed (by opensoma's closed list, or a PC that is not from your account) |
| 404 | Unknown route, or that project is no longer among the recent ones |
| 409 | Already done or it conflicts: key already set, repeated request, account already in an organization |
| 410 | The code expired: you have to ask for another one |
| 426 | That link is encrypted: update the app or link again |
| 429 | Too many attempts or sends |
| 502 | The email could not be sent (for example, `RESEND_API_KEY` is missing) |
| 503 | The PC is not connected (opensoma closed) |
| 504 | The PC did not answer in time |

---

## 9. Messages between opensoma and the bridge (WebSocket)

They are all JSON with a `tipo` (type) field.

| From → to | `tipo` | Content | What for |
|---|---|---|---|
| opensoma → bridge | `hola` | `nombre`, `proyecto`, `clave?` (its public key) | Introduce itself and report the open project |
| Bridge → opensoma | `bienvenida` | `celulares`, `cuenta` | Status when connecting |
| opensoma → bridge | `pedir-codigo` | — | New QR code |
| Bridge → opensoma | `codigo` | `codigo`, `vence` | The code for the QR |
| Bridge → opensoma | `vinculado` | `celular` | A phone was linked |
| Bridge → opensoma | `celulares` | `celulares` (each with `visor: true` if it is another PC, `miembro` if it belongs to another person of the organization, and its `clave` and `firma` if it has them) | The list changed (someone unlinked, or uploaded their key) |
| Bridge → opensoma | `cuenta` | `email` (or `null`) | The PC joined an account or left it |
| Bridge → opensoma | `pedido` | `id`, `celular`, and `metodo`, `ruta`, `cuerpo` **or** `cifrado: { n, c }`; `visor?`, `visorNombre?`, `miembro?` | A request from the phone or from another PC. Encrypted, the bridge does not know what is asked |
| opensoma → bridge | `respuesta` | `id`, and `status`, `cuerpo` **or** `cifrado: { n, c }` | The answer to that request (encrypted, the real status goes inside) |
| opensoma → bridge | `novedad` | `tema`, `proyecto?` | Tell the other PCs something changed (the board). No content |
| Bridge → opensoma | `novedad` | `tema`, `proyecto` | Another PC of the account or of the organization changed something: read it again |
| opensoma → bridge | `aviso` | `titulo` (starts with the PC's name), `texto`, `datos` (`corrida`, `tipo`, `consulta`, `proyecto`, `proyectoNombre`, `pc`, `pcNombre`) | Notification for the phones. With `pc`, the app switches to that PC when it is tapped (a phone can have several) |
| opensoma → bridge | `desvincular` | `celular` | Unlink a phone from opensoma |
| opensoma → bridge | `ping` / Bridge → opensoma `pong` | — | Keep the connection alive |

---

## 10. File structure

```
opensoma/
├── mobile/
│   ├── bridge/                         ← the bridge (Cloudflare Worker)
│   │   ├── wrangler.toml               the Worker's configuration: name, Durable Objects, migrations, variables
│   │   ├── package.json                scripts: dev, deploy, test (Wrangler as a dependency)
│   │   ├── src/
│   │   │   ├── index.js                the Worker's entry (routing) + PcHub: connection with opensoma, phones,
│   │   │   │                           requests, notices, QR code, internal routes for the accounts
│   │   │   └── account.js              Account: code by email (Resend), sessions, the account's PCs;
│   │   │                               also the common helpers (json, hash, tokens, safe comparison)
│   │   └── test/bridge.test.mjs        tests with a local bridge (wrangler dev) and a fake Expo Push
│   │
│   └── app/                            ← the phone app (Expo, SDK 57)
│       ├── app.json                    name, icon, permissions (camera, notices), Android package and
│       │                               extra.puente (the default bridge)
│       ├── eas.json                    profiles to build the APK (preview) and the store version
│       ├── README.md                   how to test and install it
│       ├── scripts/                    copy-office.mjs (copies the Office); the icons are written by assets/brand/generate.mjs
│       └── src/
│           ├── app/                    screens (each file is an Expo Router route)
│           │   ├── _layout.tsx         root: session, notices from all the PCs (tapping one switches to that PC),
│           │   │                       protected navigation (not linked or adding a PC → link)
│           │   ├── link.tsx            QR code or account (email → code → choose PC); also adding another PC
│           │   ├── (tabs)/_layout.tsx  tabs: Home, Chat, New (center button), Questions (with a count), More
│           │   ├── (tabs)/index.tsx    dashboard of all the projects (like opensoma's home) and the PC
│           │   ├── (tabs)/new.tsx      new order: specification, team and which session it starts from
│           │   ├── (tabs)/chat.tsx     chat with a tool or a role
│           │   ├── (tabs)/questions.tsx pending questions from all the sessions
│           │   ├── (tabs)/more.tsx     team, tools, notices, switch PC or link another, unlink
│           │   ├── sessions.tsx        a project's sessions
│           │   ├── run/[id].tsx        a live session: approve, questions, tasks, activity, report
│           │   ├── run/agent.tsx       what one of the session's agents did
│           │   ├── office.tsx          the Office (the same game as opensoma's, in src/office/)
│           │   ├── floors.tsx          the floors: the other PCs of the account and of the organization
│           │   ├── consumption/index.tsx   AI usage of the project or of a session
│           │   ├── tools.tsx, integrations.tsx, task/[task].tsx, chat/
│           │   ├── architect/index.tsx proposals and new proposal
│           │   └── architect/[id].tsx  a proposal: team, ask for changes, install
│           ├── components/
│           │   ├── ui.tsx              visual components (cards, buttons, fields, states)
│           │   ├── tab-bar.tsx         floating tab bar
│           │   ├── pc-picker.tsx       the linked PCs: switch, unlink one, link another
│           │   ├── project-picker.tsx  which project of the PC to watch (or create one)
│           │   ├── charts.tsx          charts for the home and the usage (no library)
│           │   ├── role-card.tsx, exchanges.tsx  the session's agents; send-backs and questions between them
│           │   ├── question-card.tsx   card to answer a question
│           │   ├── new-run-form.tsx, task-detail.tsx  new order form; a task's detail
│           │   ├── events.ts           a session's activity in simple words
│           │   ├── attachments.tsx, voice.tsx    attachments and dictation for the chats
│           │   └── proposal-status.ts  states of an architect proposal
│           ├── office/                 the Office: the game copied from the panel (game/) and its windows
│           ├── constants/              theme.ts (colors), tool-catalog.ts, tool-icons.ts, integration-icons.ts
│           └── lib/
│               ├── account.ts          account: ask for a code, sign in, list PCs, link, sign out
│               ├── link.ts             links with several PCs (stored encrypted) and linking by QR
│               ├── api.ts              requests to the panel through the bridge
│               ├── e2e.ts              end-to-end encryption (same format as desktop/lib/e2e.cjs)
│               ├── attachments.ts, floors.ts  chat attachments; the floors (other PCs)
│               ├── session.tsx         the linked PCs, which one is watched and the project chosen in each
│               ├── push.ts             register the push notices and send the token to each PC's bridge
│               ├── expo-go.ts          detects Expo Go (notifications are not loaded there)
│               ├── notification-tap.ts tapping a notice switches to its PC and opens the session (.web.ts: no notices)
│               ├── use-poll.ts         ask for data every N seconds only with the screen in view
│               ├── dashboard.ts, roles.ts  the home's calculations; how each role is doing in the session
│               └── types.ts            types of what the panel answers
│
├── desktop/                            ← opensoma (Electron)
│   ├── package.json                    opensomaPuente: opensoma's default bridge
│   ├── main.cjs                        phone configuration (id, secret and session encrypted in
│   │                                   movil.json), connection to the bridge, messages with the Mobile screen
│   ├── preload.cjs                     what the panel can ask opensoma for (window.studio.movil)
│   ├── ui/home.html                    opensoma's home: «Vincular celular…» (QR without opening a project)
│   ├── lib/mobile.cjs                  the connector: WebSocket to the bridge, closed list, requests to the panel,
│   │                                   notices, QR code, signing in and out of the account
│   ├── lib/mobile-identity.cjs         the PC's identity for the bridge (movil.json); if it cannot be read, it
│   │                                   starts with a new one
│   ├── lib/e2e.cjs                     end-to-end encryption (same format as mobile/app/src/lib/e2e.ts)
│   ├── lib/project-panels.cjs          the background panels of the other projects
│   ├── lib/new-project.cjs             new project from the phone (only the name)
│   ├── lib/run-watch.cjs               what to notify about the runs (approvals, questions, end…)
│   └── test/                           mobile.test.cjs (the connector with a local bridge), e2e.test.cjs,
│                                       mobile-floors.test.cjs, mobile-identity.test.cjs
│
├── panel/src/                          ← the panel (Next.js)
│   ├── app/(app)/phone/page.tsx        the Mobile screen
│   ├── components/mobile/MobilePage.tsx account, linked phones, QR and own bridge
│   ├── lib/studio.ts                   types of window.studio.movil
│   ├── app/api/questions/route.ts      GET/POST of the questions to the person (the phone uses it)
│   ├── lib/fs/questions-fs.ts          read and answer questions
│   └── components/runs/PersonQuestions.tsx question card on the run's screen
│
├── engine/src/run/questions.mjs        ← engine: questions to the person (store, wait, answer)
│
└── docs/en/                            (and the Spanish original in docs/es/)
    ├── mobile/opensoma-bridge.md       this document
    └── guide/
        ├── 08-mobile-bridge.md         guide: publish your own bridge
        └── 09-mobile-app.md            guide: emulator, Expo Go and APK
```

---

## 11. Where each configuration lives

| Value | Where | Notes |
|---|---|---|
| opensoma's bridge address (the desktop app) | `desktop/package.json` → `opensomaPuente` | Today `https://opensoma-puente.opensoma-app.workers.dev`. It can be overridden with the `OPENSOMA_PUENTE` environment variable |
| opensoma's bridge address (app) | `mobile/app/app.json` → `expo.extra.puente` | It can be overridden with `EXPO_PUBLIC_PUENTE` when running `expo start` |
| A client's own bridge | opensoma → Mobile → Otras formas → Usar mi propio puente (Other ways → Use my own bridge) | It is stored in `movil.json`. Empty = opensoma's bridge |
| PC id, secret and account session | `%APPDATA%\opensoma\movil.json` | The secret and the session, encrypted with DPAPI (Windows) |
| The phone's link and account | The phone's secure storage (SecureStore) | In the web version, in the browser (only for tests) |
| Emails' sender | `mobile/bridge/wrangler.toml` → `[vars] EMAIL_DESDE` | Change it when there is a verified domain |
| Resend key | Worker secret: `npx wrangler secret put RESEND_API_KEY` | Never in files or in git |
| Test mode (no emails) | `--var MODO_PRUEBA:1` when running the local bridge | **Never** in the published bridge |
| Notices service | `EXPO_PUSH_URL` (optional) | By default `https://exp.host/--/api/v2/push/send`. The tests replace it with a fake one |
| Questions to the person per team | `team.yaml` → `limits.ask_person` | `true` by default |

---

## 12. Test everything on the PC (without Cloudflare or emails)

> Complete, detailed guide, with requirements, checks, problems and the script that starts everything:
> **`docs/en/mobile/local-development.md`** (with the emulator) and **`docs/en/mobile/development-with-phone.md`**
> (with your phone over Wi-Fi). Here is the summary.

It is useful to develop without touching the published bridge or sending emails. Open four terminals.

1. **Local bridge in test mode:**
   ```powershell
   cd D:\Workspaces\opensoma\mobile\bridge
   npx wrangler dev --port 8787 --var MODO_PRUEBA:1
   ```
   In test mode no emails are sent: the code appears in this terminal
   (`[modo prueba] código para tu@email.com: 123456`) and also comes back in the answer of `POST /cuenta/codigo`.

2. **opensoma using that bridge:**
   ```powershell
   cd D:\Workspaces\opensoma\desktop
   $env:OPENSOMA_PUENTE="http://127.0.0.1:8787"; npm start
   ```

3. **The app using that bridge** (web version with `w`, or the emulator with `a`):
   ```powershell
   cd D:\Workspaces\opensoma\mobile\app
   $env:EXPO_PUBLIC_PUENTE="http://127.0.0.1:8787"; npx expo start --clear
   ```
   With the emulator, also: `adb reverse tcp:8787 tcp:8787`.

4. **See the code** (in test mode no email arrives): ask for it by hand and use the one it returns.
   ```powershell
   Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8787/cuenta/codigo -ContentType "application/json" -Body '{"email":"prueba@opensoma.test"}'
   ```
   Asking for a new code replaces the previous one, and the limit is 5 per hour per email.

**Automatic tests:** `npm test` in `mobile/bridge` and in `desktop`. Each one starts its own local bridge on another
port and turns it off at the end.

---

## 13. Operation: see logs, update, roll back

- **See what happens live:** `npx wrangler tail` in `mobile/bridge`. It shows each request and any error.
- **Publish a new version:** `npm run deploy`. The address does not change. The accounts, PCs and linked phones are kept
  (they live in the Durable Objects).
- **Roll back:** `npx wrangler deployments list` to see the versions and `npx wrangler rollback` to go back to the
  previous one.
- **Change the Resend key:** create a new one in Resend, `npx wrangler secret put RESEND_API_KEY` and delete the old
  one in Resend.
- **Free plan usage:** Cloudflare dashboard → Workers & Pages → **Usage** (the day's requests against 100,000), and in
  Resend → **Emails**.
- **Changes in the Durable Object classes:** if a class is ever renamed or added, a new migration has to be added in
  `wrangler.toml` (`v3`…). Never edit or delete the existing ones.

---

## 14. Common problems

| Problem | Likely cause and solution |
|---|---|
| opensoma → Mobile says **"Esta versión de opensoma no tiene el puente de opensoma configurado"** (This version of opensoma does not have opensoma's bridge configured) | `opensomaPuente` empty in `desktop/package.json`. Fill it in or use your own bridge |
| **"No se pudo mandar el email"** (The email could not be sent) or "falta RESEND_API_KEY" | The key was not loaded: `npx wrangler secret put RESEND_API_KEY` |
| The email **does not arrive** | Check spam. Without a verified domain, Resend only sends to the Resend account's email. In Resend → **Emails** you see whether it went out and why it failed |
| **"Pediste muchos códigos"** (You asked for too many codes) | Limit of 5 sends per hour per email: wait |
| **"El código venció"** (The code expired) or **"Demasiados intentos"** (Too many attempts) | Ask for a new one |
| **opensoma says "Sin conexión · Se cortó la conexión con el puente"** (No connection · the connection with the bridge was cut) and the phone does not load (in the bridge's log: *Exceeded allowed duration in Durable Objects free tier*; from outside, `error code: 1101`) | The bridge ran out of the daily time of Cloudflare's free plan. It happened with old versions of the bridge, which kept each opensoma's connection awake all day. Publish the new bridge (`npm run deploy` in `mobile/bridge`). The quota comes back at 00:00 UTC (21:00 in Argentina); before that, only with the paid Workers plan |
| **"Secreto de la PC inválido"** (Invalid PC secret) | That PC was already registered with another secret (for example, `movil.json` was copied from another PC). Delete `movil.json` in opensoma's data folder: another id is created. If `movil.json` cannot be decrypted (another installation, another keyring on Linux), opensoma saves it by itself as `movil.viejo-<date>.json` and starts with a new identity: you have to link again |
| The app says **"La PC no está conectada"** (The PC is not connected) | opensoma closed, the PC suspended or without internet. Open opensoma: it reconnects on its own |
| The app shows **no PC** after signing in | opensoma did not sign in with the same email, or it signed out. opensoma → Mobile → sign in → in the app tap **Actualizar** (Refresh) |
| In the app, **"Tu sesión venció"** (Your session expired) | The session was closed (or the account was deleted in the bridge): sign in again with the email |
| **Expo Go** shows an `expo-notifications` error | Old version of the app. Current versions do not load the notifications in Expo Go |
| **Push notices** do not arrive | In Expo Go there are none on Android. The APK (`eas build`) with the FCM credentials is needed. In the app: **Más → Activar los avisos** says what is missing |
| `npm run deploy` asks for **login** | `npx wrangler login`. Check the account with `npx wrangler whoami` |
| `npm run deploy` talks about **Durable Objects** or a plan | Update Wrangler (`npm install`). Durable Objects with SQLite are in the free plan |
| The bridge's tests fail oddly | There may be an old test bridge on. In PowerShell: `Get-Process workerd \| Stop-Process` and repeat |

---

## 15. Pending

| Pending | What for | Who |
|---|---|---|
| **Load the Resend key** | So the codes arrive by email | You (`wrangler secret put`) |
| **Own domain** (e.g. `opensoma.app`) | So the code reaches all the clients and a nice address for the bridge | You (purchase), then we configure it |
| **Expo account + APK** | Install the app without Expo Go | You (account), `eas build` |
| **FCM credentials (Firebase)** | Push notices on Android | You (Firebase project), loaded in Expo |
| **Notices instead of polling** | The bridge tells the phone when something changes, instead of the app asking every few seconds: about 10 times fewer requests | Development |
| **iOS** | The iPhone app | When there is a Mac |
