# 11. Full example: the Meridian project, end to end

A recipe to build **Meridian** (sign-up, login and a markets dashboard, on web and mobile) with opensoma, from scratch,
on another PC. It is the sequence that was used in `C:\Workspaces\meridian`: which team to install in each step, with
which Notion specification, which Penpot design and which order to give it.

- **Product requirements (Notion):**
  https://app.notion.com/p/Meridian-Requisitos-de-producto-Login-Dashboard-mercados-3ab75bb08ca781e7b24ae01f9cffc0e7
- **Milestones (the database with the work order):** https://app.notion.com/p/34b79e35664c465d8f0a15d956c4b57a
- **Design (Penpot):**
  https://design.penpot.app/#/workspace?team-id=65d5ee1e-9774-8045-8008-d0b3ae2e77c4&file-id=4b7520f4-628e-8193-8008-d4235058adcf&page-id=4b7520f4-628e-8193-8008-d4235058add0

> The Notion pages and the Penpot file belong to the account of whoever built Meridian. On another PC, sign in with
> that same account (or share the pages and the file with yours). If the design is made in a new Penpot file, replace
> the Penpot link in all the orders below with the new file's.

> The specifications and the orders below are in Spanish: they are used exactly as they were given. An order can be
> written in any language.

---

## Before starting (only once)

### Programs

| What | For what | Where it is explained |
|-----|----------|----------------------|
| Node, Git, Java and Maven | The backend is Java (Spring) and the web and the app, Node | [1. Prepare Windows](01-prepare-windows.md) |
| opensoma | The program | [2. Install opensoma](02-install-opensoma.md) |
| Claude Code, Codex and Cursor, signed in | The teams' agents (Kiro and Copilot, optional) | [3. Install the agents](03-agents.md) |
| **Docker Desktop**, open | The last two steps (start everything and test it) | https://www.docker.com/products/docker-desktop |

### The packs

Copy the `.zip` files from `opensoma-packs` to the other PC (they are the ones that bring the teams):

| Pack | Teams it brings |
|------|------------------|
| `ux-v2.zip` | `ux-diseno` |
| `java-v8.4.zip` | `backend-java` (and variants `-kiro`, `-local`) |
| `front-v2.zip` | `front-web` and `front-mobile` |
| `plataforma-v1.1.zip` | `implementacion-docker` |
| `qa-v1.zip` | `qa-integral` |

### The project

1. Create the folder (for example `C:\Workspaces\meridian`) and inside it `git init` with a first commit (a
   `README.md` is enough). opensoma works each session on its own branch.
2. In opensoma: **Abrir carpeta…** (Open folder) → the folder. If it asks, let it prepare it.
3. **Packs → Importar** (Import) each of the five `.zip` files.
4. **Datos del proyecto** (Project data, in Sessions): fill in what the packs ask for (product name, folders…).
5. **Integrations:**
   - **Notion → Conectar** (Connect; Notion opens to authorize). The analyst, the tech lead, the architects and QA use
     it.
   - **Penpot → the MCP key** (Penpot → your profile → Integrations → MCP). It is stored encrypted; it never goes in a
     file. The UX team and the front ones use it.

### In each session with design (UX, web and mobile)

Open the Penpot file in the browser and connect its MCP (**File → MCP Server → Connect**). Leave that tab open while
the team works: if the plugin suspends, the agents do not see the design.

---

## The sequence

Each step is a **new session** (**Sesiones → Nueva sesión**). In **Parte de** (Starts from) always choose the previous
step's session: that way each team starts with what the others already did.

| Step | Milestone | Team | Specification (Notion) | Penpot? |
|------|------|--------|-------------------------|----------|
| 1 | H1 — UX | `ux-diseno` | [H1](https://app.notion.com/p/H1-UX-Meridian-Register-Login-Dashboard-mercados-3ab75bb08ca781719e02e27161a87aaf) | Yes (it creates it) |
| 2 | H2.1 — MongoDB persistence | `backend-java` | [H2.1](https://app.notion.com/p/H2-1-Persistencia-MongoDB-Auth-3ac75bb08ca7819bbb50ec4b5a5a8840) | No |
| 3 | H2.2 — Secure sign-up + hashing | `backend-java` | [H2.2](https://app.notion.com/p/H2-2-Registro-seguro-hashing-3ac75bb08ca781c3bd97d9b6197ae54c) | No |
| 4 | H2.3 — Auth tests with MongoDB | `backend-java` | [H2.3](https://app.notion.com/p/H2-3-Tests-Auth-con-MongoDB-3ac75bb08ca7819ea1bfe51ac5132d15) | No |
| 5 | H2.4 — MongoDB in a local environment | `backend-java` | [H2.4](https://app.notion.com/p/H2-4-MongoDB-en-entorno-local-3ac75bb08ca781a68ee5d18db3da7d71) | No |
| 6 | H2 — Backend Auth API | `backend-java` | [H2](https://app.notion.com/p/H2-Backend-Auth-API-3ab75bb08ca781a1bdfbca062c033586) | No |
| 7 | H8 — Public APIs catalog | `backend-java` | [H8](https://app.notion.com/p/H8-Cat-logo-APIs-p-blicas-Dashboard-Meridian-3ac75bb08ca781f5b410e46a6ec7143d) | No |
| 8 | H3 — Backend Dashboard API | `backend-java` | [H3](https://app.notion.com/p/H3-Backend-Dashboard-API-Mercados-Meridian-3ab75bb08ca7810faa9ddb10777255f7) | No |
| 9 | H4 — Web Register + Login | `front-web` | [H4](https://app.notion.com/p/H4-Web-Register-Login-React-Next-3ab75bb08ca781c8b25ddd7b0ceb3126) | Yes |
| 10 | H5 — Web Dashboard | `front-web` | [H5](https://app.notion.com/p/H5-Web-Dashboard-Meridian-mercados-3ab75bb08ca781148449fd30e77a9c55) | Yes |
| 11 | H6 — Mobile Register + Login | `front-mobile` | [H6](https://app.notion.com/p/H6-Mobile-Register-Login-3ab75bb08ca7816cabcae5f0cea3aba2) | Yes |
| 12 | H7 — Mobile Dashboard | `front-mobile` | [H7](https://app.notion.com/p/H7-Mobile-Dashboard-Meridian-mercados-3ab75bb08ca7814582cefc4041639c41) | Yes |
| 13 | Delivery — start everything with Docker | `implementacion-docker` | [End-to-end delivery](https://app.notion.com/p/Entrega-punta-a-punta-Meridian-3ab75bb08ca78173bc14ca5d6639187a) | No |
| 14 | Delivery — end-to-end tests | `qa-integral` | [End-to-end delivery](https://app.notion.com/p/Entrega-punta-a-punta-Meridian-3ab75bb08ca78173bc14ca5d6639187a) | No |

**Install each team:** the first time you need it, **Equipos → Importar equipo** (it gets installed by itself; if you
had already imported it and it shows in **Equipos para sumar**, click **Sumar**). When you launch the session, choose
it in **Equipo** (Team).

> **Watch out for similar names.** H2 and H2.2, or H3 and H8, are different pages. When you paste the specification,
> opensoma shows the page's name and warns you if another session already worked on that page: if it is already done,
> the team will answer "there was nothing pending".

---

## Step 1 — UX (H1) · team `ux-diseno`

- **Install:** `ux-diseno`.
- **Starts from:** nothing (it is the first one).
- **Specification:** https://app.notion.com/p/H1-UX-Meridian-Register-Login-Dashboard-mercados-3ab75bb08ca781719e02e27161a87aaf
- **Penpot:** open and with the MCP connected.
- **Order:**

```
Realizar el diseño en la siguiente plataforma: https://design.penpot.app/#/workspace?team-id=65d5ee1e-9774-8045-8008-d0b3ae2e77c4&file-id=4b7520f4-628e-8193-8008-d4235058adcf&page-id=4b7520f4-628e-8193-8008-d4235058add0
```

(Make the design on this platform.)

**Result:** the Meridian Design System and the sign-up, login and dashboard screens in Penpot, and the handoff for the
front teams.

---

## Steps 2 to 8 — Backend · team `backend-java`

- **Install** (before step 2): `backend-java`.
- **Tools:** the **tech lead** builds the tasks and is the most demanding role: give it **Claude Code, Codex or
  Cursor**, not a free model (with a free one it answered "nothing pending" without reading the specification). If Kiro
  is out of its monthly quota, switch the analyst to Claude Code. It is changed in the team editor or, only for that
  session, with **Cambiar** (Change) on the session's board.
- **Approval:** the team stops after the analyst so you review what it left.

For steps 2 to 7 the specification is enough: the **order can be left empty** (opensoma uses "Implementar todo lo que
pide la especificación.", implement everything the specification asks for).

| Step | Starts from | Specification | Order |
|------|----------|----------------|-------|
| 2 · H2.1 | Step 1 (UX) | https://app.notion.com/p/H2-1-Persistencia-MongoDB-Auth-3ac75bb08ca7819bbb50ec4b5a5a8840 | (empty) |
| 3 · H2.2 | Step 2 | https://app.notion.com/p/H2-2-Registro-seguro-hashing-3ac75bb08ca781c3bd97d9b6197ae54c | (empty) |
| 4 · H2.3 | Step 3 | https://app.notion.com/p/H2-3-Tests-Auth-con-MongoDB-3ac75bb08ca7819ea1bfe51ac5132d15 | (empty) |
| 5 · H2.4 | Step 4 | https://app.notion.com/p/H2-4-MongoDB-en-entorno-local-3ac75bb08ca781a68ee5d18db3da7d71 | (empty) |
| 6 · H2 | Step 5 | https://app.notion.com/p/H2-Backend-Auth-API-3ab75bb08ca781a1bdfbca062c033586 | (empty) |
| 7 · H8 | Step 6 | https://app.notion.com/p/H8-Cat-logo-APIs-p-blicas-Dashboard-Meridian-3ac75bb08ca781f5b410e46a6ec7143d | (empty) |
| 8 · H3 | Step 7 | https://app.notion.com/p/H3-Backend-Dashboard-API-Mercados-Meridian-3ab75bb08ca7810faa9ddb10777255f7 | see below |

Order for **step 8 (H3)**:

```
Implementar todo lo que pide la especificación. Además, sacar services/dashboard-service/.m2-local del repositorio.
```

(Implement everything the specification asks for. Also, remove services/dashboard-service/.m2-local from the
repository.)

**Result:** `services/auth-service` (sign-up, login, `/me` and logout with JWT, on MongoDB) and
`services/dashboard-service` (`/api/v1/dashboard/summary`, `/charts` and `/news`, protected with JWT, with cache, demo
mode and the DolarApi, CoinGecko, Finnhub and NewsAPI adapters). Each session opens its pull request.

---

## Steps 9 and 10 — Web · team `front-web`

- **Install** (before step 9): `front-web`.
- **Penpot:** open and with the MCP connected.
- The `front-web` team has no role that opens the pull request: the work stays on the session's branch.

### Step 9 — H4 Web Register + Login

- **Starts from:** Step 8 (H3).
- **Specification:** https://app.notion.com/p/H4-Web-Register-Login-React-Next-3ab75bb08ca781c8b25ddd7b0ceb3126
- **Order:**

```
Implementar todo lo que pide la especificación (H4: registro y login web en apps/web).
El diseño está en Penpot y es la fuente para la UI: https://design.penpot.app/#/workspace?team-id=65d5ee1e-9774-8045-8008-d0b3ae2e77c4&file-id=4b7520f4-628e-8193-8008-d4235058adcf&page-id=4b7520f4-628e-8193-8008-d4235058add0
Usá las pantallas de Register y Login de ese archivo, con sus estados de carga y error.
La API de Auth está en services/auth-service: POST /api/v1/auth/register, POST /api/v1/auth/login, GET /api/v1/auth/me y POST /api/v1/auth/logout.
```

(Implement the web sign-up and login in apps/web; the design in Penpot is the source for the UI, with its loading and
error states; the Auth API is in services/auth-service.)

### Step 10 — H5 Web Dashboard

- **Starts from:** Step 9 (H4).
- **Specification:** https://app.notion.com/p/H5-Web-Dashboard-Meridian-mercados-3ab75bb08ca781148449fd30e77a9c55
- **Order:**

```
Implementar todo lo que pide la especificación (H5: dashboard de mercados web en apps/web).
El diseño está en Penpot y es la fuente para la UI: https://design.penpot.app/#/workspace?team-id=65d5ee1e-9774-8045-8008-d0b3ae2e77c4&file-id=4b7520f4-628e-8193-8008-d4235058adcf&page-id=4b7520f4-628e-8193-8008-d4235058add0
Usá la pantalla del Dashboard de ese archivo, con sus estados de carga, error parcial y vacío.
La API del dashboard está en services/dashboard-service: GET /api/v1/dashboard/summary, /charts y /news, con el JWT del login.
```

(Implement the web markets dashboard in apps/web, from the Penpot Dashboard screen with its loading, partial error and
empty states; the dashboard API uses the login's JWT.)

**Result:** `apps/web` (Next.js) with sign-up, login, session and the markets dashboard.

---

## Steps 11 and 12 — Mobile · team `front-mobile`

- **Install** (before step 11): `front-mobile`.
- **Penpot:** open and with the MCP connected.

### Step 11 — H6 Mobile Register + Login

- **Starts from:** Step 10 (H5).
- **Specification:** https://app.notion.com/p/H6-Mobile-Register-Login-3ab75bb08ca7816cabcae5f0cea3aba2
- **Order:**

```
Implementar todo lo que pide la especificación (H6: registro y login mobile en apps/mobile con Expo).
El diseño está en Penpot y es la fuente para la UI: https://design.penpot.app/#/workspace?team-id=65d5ee1e-9774-8045-8008-d0b3ae2e77c4&file-id=4b7520f4-628e-8193-8008-d4235058adcf&page-id=4b7520f4-628e-8193-8008-d4235058add0
Usá las pantallas mobile de Register y Login, con sus estados de carga y error.
La API de Auth está en services/auth-service: POST /api/v1/auth/register, POST /api/v1/auth/login, GET /api/v1/auth/me y POST /api/v1/auth/logout.
```

### Step 12 — H7 Mobile Dashboard

- **Starts from:** Step 11 (H6).
- **Specification:** https://app.notion.com/p/H7-Mobile-Dashboard-Meridian-mercados-3ab75bb08ca7814582cefc4041639c41
- **Order:**

```
Implementar todo lo que pide la especificación (H7 — Mobile Dashboard Meridian (mercados)).
El diseño está en Penpot y es la fuente para la UI: https://design.penpot.app/#/workspace?team-id=65d5ee1e-9774-8045-8008-d0b3ae2e77c4&file-id=4b7520f4-628e-8193-8008-d4235058adcf&page-id=4b7520f4-628e-8193-8008-d4235058add0
Usá la pantalla mobile del Dashboard, con sus estados de carga, error parcial y vacío.
La API del dashboard está en services/dashboard-service: GET /api/v1/dashboard/summary, /charts y /news, con el JWT del login.
```

**Result:** `apps/mobile` (Expo) with sign-up, login, secure session and the dashboard.

---

## Step 13 — Start everything with Docker · team `implementacion-docker`

- **Install:** `implementacion-docker` (pack `plataforma-v1.1`: the architect reads the specification with Notion).
- **Docker Desktop open** for the whole session. If something is using the services' ports (8080, 8081, 27017,
  3000…), close it first.
- **Starts from:** Step 12 (H7).
- **Specification:** https://app.notion.com/p/Entrega-punta-a-punta-Meridian-3ab75bb08ca78173bc14ca5d6639187a
- **Tools:** they come with Claude Code in the roles that run `docker`. If you prefer Codex (so you do not spend the
  Claude plan), opensoma runs it without the sandbox because the team uses Docker.
- **Order:**

```
Levantar todo Meridian en local con Docker Compose para demostrar el flujo completo: MongoDB, services/auth-service, services/dashboard-service y apps/web.
La app mobile (apps/mobile, Expo) no va en un contenedor: dejá documentado cómo apuntarla al backend levantado.
Por defecto el dashboard en modo demo (DASHBOARD_USE_MOCK=true), así anda sin claves; FINNHUB_API_KEY y NEWS_API_KEY como variables opcionales en un .env.example, nunca con valores reales.
```

(Start all of Meridian locally with Docker Compose; the mobile app does not go in a container; the dashboard in demo
mode by default, with optional keys only in a `.env.example`, never with real values.)

**Result:** the project's `docker compose`, with test data and health checks, and the step by step in
`docs/despliegue.md`. When it finishes, the stack is left running.

---

## Step 14 — End-to-end tests · team `qa-integral`

- **Install:** `qa-integral`.
- **Before:** the stack running (`docker compose up -d` in the project folder) and Docker Desktop open.
- **Starts from:** Step 13.
- **Specification:** https://app.notion.com/p/Entrega-punta-a-punta-Meridian-3ab75bb08ca78173bc14ca5d6639187a
- **Order:**

```
Probar de punta a punta el flujo de Meridian con el stack levantado (docs/despliegue.md): registro → sesión → dashboard, login → dashboard, logout → login, en la web; y los criterios de aceptación de la Entrega punta a punta.
```

(Test Meridian's flow end to end with the stack running: sign-up → session → dashboard, login → dashboard, logout →
login, on the web; and the acceptance criteria of the end-to-end delivery.)

**Result:** `qa/reporte.md` with the verdict and the defects per team. QA does not fix: each defect then goes to the
right team, in a short session with a concrete order, for example:

```
Corregir los defectos de backend de qa/reporte.md.
```

(Fix the backend defects in qa/reporte.md.)

---

## If something gets stuck

- **The session stops:** **Cómo seguir** (How to continue) appears in the session with what happened and buttons to
  unblock it (give the role a hint, skip a task, use another tool, run again from a role). What was done is not lost.
  Details in [the failures and recovery architecture](../architecture/14-failures-and-recovery.md).
- **"There was nothing pending":** it is almost always that an earlier session already did the specification (check it
  is the page you want). If something was really missing, use **Decirle qué falta y volver a correr** (Tell it what is
  missing and run again).
- **"It did not start":** an integration without access (for example Notion expired). Reconnect it in Integrations and
  click **Reintentar** (Retry).
- **A tool without quota** (for example Kiro with its monthly quota used up): the step continues on its fallback on its
  own. To not depend on that, change the role's tool.
- More cases in [Troubleshooting](07-troubleshooting.md).
