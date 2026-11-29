# 11. Ejemplo completo: el proyecto Meridian, de punta a punta

Receta para crear **Meridian** (registro, login y un dashboard de mercados, en web y mobile) con opensoma, de cero,
en otra PC. Es la secuencia que se usó en `C:\Workspaces\meridian`: qué equipo instalar en cada paso, con qué
especificación de Notion, qué diseño de Penpot y qué orden darle.

- **Requisitos de producto (Notion):**
  https://app.notion.com/p/Meridian-Requisitos-de-producto-Login-Dashboard-mercados-3ab75bb08ca781e7b24ae01f9cffc0e7
- **Hitos (la base con el orden de trabajo):** https://app.notion.com/p/34b79e35664c465d8f0a15d956c4b57a
- **Diseño (Penpot):**
  https://design.penpot.app/#/workspace?team-id=65d5ee1e-9774-8045-8008-d0b3ae2e77c4&file-id=4b7520f4-628e-8193-8008-d4235058adcf&page-id=4b7520f4-628e-8193-8008-d4235058add0

> Las páginas de Notion y el archivo de Penpot son de la cuenta de quien armó Meridian. En otra PC, entrá con esa
> misma cuenta (o compartí las páginas y el archivo con la tuya). Si el diseño se hace en un archivo de Penpot nuevo,
> reemplazá el enlace de Penpot en todas las órdenes de abajo por el del archivo nuevo.

---

## Antes de empezar (una sola vez)

### Programas

| Qué | Para qué | Dónde está explicado |
|-----|----------|----------------------|
| Node, Git, Java y Maven | El backend es Java (Spring) y la web y la app, Node | [1. Preparar Windows](01-preparar-windows.md) |
| opensoma | El programa | [2. Instalar opensoma](02-instalar-opensoma.md) |
| Claude Code, Codex y Cursor, con la sesión iniciada | Los agentes de los equipos (Kiro y Copilot, opcionales) | [3. Instalar los agentes](03-agentes.md) |
| **Docker Desktop**, abierto | Los dos últimos pasos (levantar todo y probarlo) | https://www.docker.com/products/docker-desktop |

### Los packs

Copiá los `.zip` de `opensoma-packs` a la otra PC (son los que traen los equipos):

| Pack | Equipos que trae |
|------|------------------|
| `ux-v2.zip` | `ux-diseno` |
| `java-v8.4.zip` | `backend-java` (y variantes `-kiro`, `-local`) |
| `front-v2.zip` | `front-web` y `front-mobile` |
| `plataforma-v1.1.zip` | `implementacion-docker` |
| `qa-v1.zip` | `qa-integral` |

### El proyecto

1. Creá la carpeta (por ejemplo `C:\Workspaces\meridian`) y adentro `git init` con un primer commit (un `README.md`
   alcanza). opensoma trabaja cada sesión en su propia rama.
2. En opensoma: **Abrir carpeta…** → la carpeta. Si pregunta, dejá que la prepare.
3. **Packs → Importar** cada uno de los cinco `.zip`.
4. **Datos del proyecto** (en Sesiones): completá lo que piden los packs (nombre del producto, carpetas…).
5. **Integraciones:**
   - **Notion → Conectar** (se abre Notion para autorizar). La usan el analista, el tech-lead, los arquitectos y QA.
   - **Penpot → la clave MCP** (Penpot → tu perfil → Integraciones → MCP). Queda cifrada; nunca va en un archivo.
     La usan el equipo de UX y los de front.

### En cada sesión con diseño (UX, web y mobile)

Abrí el archivo de Penpot en el navegador y conectá su MCP (**Archivo → MCP Server → Conectar**). Dejá esa pestaña
abierta mientras trabaja el equipo: si el plugin se suspende, los agentes no ven el diseño.

---

## La secuencia

Cada paso es una **sesión nueva** (Sesiones → Nueva sesión). En **Parte de** elegí siempre la sesión del paso
anterior: así cada equipo arranca con lo que ya hicieron los demás.

| Paso | Hito | Equipo | Especificación (Notion) | ¿Penpot? |
|------|------|--------|-------------------------|----------|
| 1 | H1 — UX | `ux-diseno` | [H1](https://app.notion.com/p/H1-UX-Meridian-Register-Login-Dashboard-mercados-3ab75bb08ca781719e02e27161a87aaf) | Sí (lo crea) |
| 2 | H2.1 — Persistencia MongoDB | `backend-java` | [H2.1](https://app.notion.com/p/H2-1-Persistencia-MongoDB-Auth-3ac75bb08ca7819bbb50ec4b5a5a8840) | No |
| 3 | H2.2 — Registro seguro + hashing | `backend-java` | [H2.2](https://app.notion.com/p/H2-2-Registro-seguro-hashing-3ac75bb08ca781c3bd97d9b6197ae54c) | No |
| 4 | H2.3 — Tests Auth con MongoDB | `backend-java` | [H2.3](https://app.notion.com/p/H2-3-Tests-Auth-con-MongoDB-3ac75bb08ca7819ea1bfe51ac5132d15) | No |
| 5 | H2.4 — MongoDB en entorno local | `backend-java` | [H2.4](https://app.notion.com/p/H2-4-MongoDB-en-entorno-local-3ac75bb08ca781a68ee5d18db3da7d71) | No |
| 6 | H2 — Backend Auth API | `backend-java` | [H2](https://app.notion.com/p/H2-Backend-Auth-API-3ab75bb08ca781a1bdfbca062c033586) | No |
| 7 | H8 — Catálogo APIs públicas | `backend-java` | [H8](https://app.notion.com/p/H8-Cat-logo-APIs-p-blicas-Dashboard-Meridian-3ac75bb08ca781f5b410e46a6ec7143d) | No |
| 8 | H3 — Backend Dashboard API | `backend-java` | [H3](https://app.notion.com/p/H3-Backend-Dashboard-API-Mercados-Meridian-3ab75bb08ca7810faa9ddb10777255f7) | No |
| 9 | H4 — Web Register + Login | `front-web` | [H4](https://app.notion.com/p/H4-Web-Register-Login-React-Next-3ab75bb08ca781c8b25ddd7b0ceb3126) | Sí |
| 10 | H5 — Web Dashboard | `front-web` | [H5](https://app.notion.com/p/H5-Web-Dashboard-Meridian-mercados-3ab75bb08ca781148449fd30e77a9c55) | Sí |
| 11 | H6 — Mobile Register + Login | `front-mobile` | [H6](https://app.notion.com/p/H6-Mobile-Register-Login-3ab75bb08ca7816cabcae5f0cea3aba2) | Sí |
| 12 | H7 — Mobile Dashboard | `front-mobile` | [H7](https://app.notion.com/p/H7-Mobile-Dashboard-Meridian-mercados-3ab75bb08ca7814582cefc4041639c41) | Sí |
| 13 | Entrega — levantar todo con Docker | `implementacion-docker` | [Entrega punta a punta](https://app.notion.com/p/Entrega-punta-a-punta-Meridian-3ab75bb08ca78173bc14ca5d6639187a) | No |
| 14 | Entrega — pruebas de punta a punta | `qa-integral` | [Entrega punta a punta](https://app.notion.com/p/Entrega-punta-a-punta-Meridian-3ab75bb08ca78173bc14ca5d6639187a) | No |

**Instalar cada equipo:** la primera vez que lo necesitás, **Equipos → Importar equipo** (queda instalado solo; si
ya lo habías importado y figura en **Equipos para sumar**, tocá **Sumar**). Al lanzar la sesión, elegilo en **Equipo**.

> **Ojo con los nombres parecidos.** H2 y H2.2, o H3 y H8, son páginas distintas. Al pegar la especificación,
> opensoma muestra el nombre de la página y avisa si esa página ya la trabajó otra sesión: si ya está hecha, el
> equipo va a responder «no había nada pendiente».

---

## Paso 1 — UX (H1) · equipo `ux-diseno`

- **Instalar:** `ux-diseno`.
- **Parte de:** nada (es la primera).
- **Especificación:** https://app.notion.com/p/H1-UX-Meridian-Register-Login-Dashboard-mercados-3ab75bb08ca781719e02e27161a87aaf
- **Penpot:** abierto y con el MCP conectado.
- **Orden:**

```
Realizar el diseño en la siguiente plataforma: https://design.penpot.app/#/workspace?team-id=65d5ee1e-9774-8045-8008-d0b3ae2e77c4&file-id=4b7520f4-628e-8193-8008-d4235058adcf&page-id=4b7520f4-628e-8193-8008-d4235058add0
```

**Resultado:** el Design System Meridian y las pantallas de registro, login y dashboard en Penpot, y el handoff para
los equipos de front.

---

## Pasos 2 a 8 — Backend · equipo `backend-java`

- **Instalar** (antes del paso 2): `backend-java`.
- **Herramientas:** el **tech-lead** arma las tareas y es el rol más exigente: dale **Claude Code, Codex o Cursor**,
  no un modelo gratis (con uno gratis respondió «nada pendiente» sin leer la especificación). Si Kiro está sin
  cuota del mes, cambiá el analista a Claude Code. Se cambia en el editor de equipos o, solo para esa sesión, con
  **Cambiar** en el tablero de la sesión.
- **Aprobación:** el equipo se frena después del analista para que revises lo que dejó.

Para los pasos 2 a 7 alcanza con la especificación: la **orden puede quedar vacía** (opensoma usa «Implementar todo
lo que pide la especificación.»).

| Paso | Parte de | Especificación | Orden |
|------|----------|----------------|-------|
| 2 · H2.1 | Paso 1 (UX) | https://app.notion.com/p/H2-1-Persistencia-MongoDB-Auth-3ac75bb08ca7819bbb50ec4b5a5a8840 | (vacía) |
| 3 · H2.2 | Paso 2 | https://app.notion.com/p/H2-2-Registro-seguro-hashing-3ac75bb08ca781c3bd97d9b6197ae54c | (vacía) |
| 4 · H2.3 | Paso 3 | https://app.notion.com/p/H2-3-Tests-Auth-con-MongoDB-3ac75bb08ca7819ea1bfe51ac5132d15 | (vacía) |
| 5 · H2.4 | Paso 4 | https://app.notion.com/p/H2-4-MongoDB-en-entorno-local-3ac75bb08ca781a68ee5d18db3da7d71 | (vacía) |
| 6 · H2 | Paso 5 | https://app.notion.com/p/H2-Backend-Auth-API-3ab75bb08ca781a1bdfbca062c033586 | (vacía) |
| 7 · H8 | Paso 6 | https://app.notion.com/p/H8-Cat-logo-APIs-p-blicas-Dashboard-Meridian-3ac75bb08ca781f5b410e46a6ec7143d | (vacía) |
| 8 · H3 | Paso 7 | https://app.notion.com/p/H3-Backend-Dashboard-API-Mercados-Meridian-3ab75bb08ca7810faa9ddb10777255f7 | ver abajo |

Orden del **paso 8 (H3)**:

```
Implementar todo lo que pide la especificación. Además, sacar services/dashboard-service/.m2-local del repositorio.
```

**Resultado:** `services/auth-service` (registro, login, `/me` y logout con JWT, sobre MongoDB) y
`services/dashboard-service` (`/api/v1/dashboard/summary`, `/charts` y `/news`, protegidos con JWT, con caché, modo
demo y los adaptadores de DolarApi, CoinGecko, Finnhub y NewsAPI). Cada sesión abre su pull request.

---

## Pasos 9 y 10 — Web · equipo `front-web`

- **Instalar** (antes del paso 9): `front-web`.
- **Penpot:** abierto y con el MCP conectado.
- El equipo `front-web` no tiene un rol que abra el pull request: el trabajo queda en la rama de la sesión.

### Paso 9 — H4 Web Register + Login

- **Parte de:** Paso 8 (H3).
- **Especificación:** https://app.notion.com/p/H4-Web-Register-Login-React-Next-3ab75bb08ca781c8b25ddd7b0ceb3126
- **Orden:**

```
Implementar todo lo que pide la especificación (H4: registro y login web en apps/web).
El diseño está en Penpot y es la fuente para la UI: https://design.penpot.app/#/workspace?team-id=65d5ee1e-9774-8045-8008-d0b3ae2e77c4&file-id=4b7520f4-628e-8193-8008-d4235058adcf&page-id=4b7520f4-628e-8193-8008-d4235058add0
Usá las pantallas de Register y Login de ese archivo, con sus estados de carga y error.
La API de Auth está en services/auth-service: POST /api/v1/auth/register, POST /api/v1/auth/login, GET /api/v1/auth/me y POST /api/v1/auth/logout.
```

### Paso 10 — H5 Web Dashboard

- **Parte de:** Paso 9 (H4).
- **Especificación:** https://app.notion.com/p/H5-Web-Dashboard-Meridian-mercados-3ab75bb08ca781148449fd30e77a9c55
- **Orden:**

```
Implementar todo lo que pide la especificación (H5: dashboard de mercados web en apps/web).
El diseño está en Penpot y es la fuente para la UI: https://design.penpot.app/#/workspace?team-id=65d5ee1e-9774-8045-8008-d0b3ae2e77c4&file-id=4b7520f4-628e-8193-8008-d4235058adcf&page-id=4b7520f4-628e-8193-8008-d4235058add0
Usá la pantalla del Dashboard de ese archivo, con sus estados de carga, error parcial y vacío.
La API del dashboard está en services/dashboard-service: GET /api/v1/dashboard/summary, /charts y /news, con el JWT del login.
```

**Resultado:** `apps/web` (Next.js) con registro, login, sesión y el dashboard de mercados.

---

## Pasos 11 y 12 — Mobile · equipo `front-mobile`

- **Instalar** (antes del paso 11): `front-mobile`.
- **Penpot:** abierto y con el MCP conectado.

### Paso 11 — H6 Mobile Register + Login

- **Parte de:** Paso 10 (H5).
- **Especificación:** https://app.notion.com/p/H6-Mobile-Register-Login-3ab75bb08ca7816cabcae5f0cea3aba2
- **Orden:**

```
Implementar todo lo que pide la especificación (H6: registro y login mobile en apps/mobile con Expo).
El diseño está en Penpot y es la fuente para la UI: https://design.penpot.app/#/workspace?team-id=65d5ee1e-9774-8045-8008-d0b3ae2e77c4&file-id=4b7520f4-628e-8193-8008-d4235058adcf&page-id=4b7520f4-628e-8193-8008-d4235058add0
Usá las pantallas mobile de Register y Login, con sus estados de carga y error.
La API de Auth está en services/auth-service: POST /api/v1/auth/register, POST /api/v1/auth/login, GET /api/v1/auth/me y POST /api/v1/auth/logout.
```

### Paso 12 — H7 Mobile Dashboard

- **Parte de:** Paso 11 (H6).
- **Especificación:** https://app.notion.com/p/H7-Mobile-Dashboard-Meridian-mercados-3ab75bb08ca7814582cefc4041639c41
- **Orden:**

```
Implementar todo lo que pide la especificación (H7 — Mobile Dashboard Meridian (mercados)).
El diseño está en Penpot y es la fuente para la UI: https://design.penpot.app/#/workspace?team-id=65d5ee1e-9774-8045-8008-d0b3ae2e77c4&file-id=4b7520f4-628e-8193-8008-d4235058adcf&page-id=4b7520f4-628e-8193-8008-d4235058add0
Usá la pantalla mobile del Dashboard, con sus estados de carga, error parcial y vacío.
La API del dashboard está en services/dashboard-service: GET /api/v1/dashboard/summary, /charts y /news, con el JWT del login.
```

**Resultado:** `apps/mobile` (Expo) con registro, login, sesión segura y el dashboard.

---

## Paso 13 — Levantar todo con Docker · equipo `implementacion-docker`

- **Instalar:** `implementacion-docker` (pack `plataforma-v1.1`: el arquitecto lee la especificación con Notion).
- **Docker Desktop abierto** toda la sesión. Si tenés algo usando los puertos de los servicios (8080, 8081, 27017,
  3000…), cerralo antes.
- **Parte de:** Paso 12 (H7).
- **Especificación:** https://app.notion.com/p/Entrega-punta-a-punta-Meridian-3ab75bb08ca78173bc14ca5d6639187a
- **Herramientas:** vienen con Claude Code en los roles que corren `docker`. Si preferís Codex (para no gastar el
  plan de Claude), opensoma lo corre sin sandbox porque el equipo usa Docker.
- **Orden:**

```
Levantar todo Meridian en local con Docker Compose para demostrar el flujo completo: MongoDB, services/auth-service, services/dashboard-service y apps/web.
La app mobile (apps/mobile, Expo) no va en un contenedor: dejá documentado cómo apuntarla al backend levantado.
Por defecto el dashboard en modo demo (DASHBOARD_USE_MOCK=true), así anda sin claves; FINNHUB_API_KEY y NEWS_API_KEY como variables opcionales en un .env.example, nunca con valores reales.
```

**Resultado:** el `docker compose` del proyecto, con datos de prueba y chequeos, y el paso a paso en
`docs/despliegue.md`. Al terminar, el stack queda levantado.

---

## Paso 14 — Pruebas de punta a punta · equipo `qa-integral`

- **Instalar:** `qa-integral`.
- **Antes:** el stack levantado (`docker compose up -d` en la carpeta del proyecto) y Docker Desktop abierto.
- **Parte de:** Paso 13.
- **Especificación:** https://app.notion.com/p/Entrega-punta-a-punta-Meridian-3ab75bb08ca78173bc14ca5d6639187a
- **Orden:**

```
Probar de punta a punta el flujo de Meridian con el stack levantado (docs/despliegue.md): registro → sesión → dashboard, login → dashboard, logout → login, en la web; y los criterios de aceptación de la Entrega punta a punta.
```

**Resultado:** `qa/reporte.md` con el veredicto y los defectos por equipo. QA no arregla: cada defecto va después
al equipo que corresponde, en una sesión corta con una orden concreta, por ejemplo:

```
Corregir los defectos de backend de qa/reporte.md.
```

---

## Si algo se traba

- **La sesión se frena:** en la sesión aparece **Cómo seguir** con lo que pasó y botones para destrabarla (darle una
  indicación al rol, saltear una tarea, usar otra herramienta, volver a correr desde un rol). Lo hecho no se pierde.
  Detalle en [la arquitectura de fallas y recuperación](../arquitectura/14-fallas-y-recuperacion.md).
- **«No había nada pendiente»:** casi siempre es que la especificación ya la hizo una sesión anterior (revisá que sea
  la página que querés). Si sí faltaba algo, usá «Decirle qué falta y volver a correr».
- **«No llegó a arrancar»:** una integración sin acceso (por ejemplo Notion vencido). Reconectala en Integraciones y
  tocá **Reintentar**.
- **Una herramienta sin cuota** (por ejemplo Kiro con el cupo mensual agotado): el paso sigue solo en su respaldo.
  Para no depender de eso, cambiale la herramienta al rol.
- Más casos en [Problemas frecuentes](07-problemas.md).
