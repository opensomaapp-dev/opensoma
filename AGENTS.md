# AGENTS.md — opensoma

Instrucciones para agentes de IA (Claude Code, Codex, Cursor, Copilot, Kiro, OpenCode…) que trabajan en **este
repositorio**. La arquitectura completa está en [`docs/es/arquitectura/`](docs/es/arquitectura/README.md); qué hay en cada
archivo, en [`docs/es/arquitectura/15-codigo-fuente.md`](docs/es/arquitectura/15-codigo-fuente.md).

## Qué es

opensoma pone a trabajar un **equipo de agentes de IA** sobre un proyecto. Cada rol del equipo (tech lead, devs,
tester, revisor…) usa una herramienta de IA distinta (Claude Code, Codex, Cursor…). opensoma **no llama a modelos**:
compila el equipo al formato de cada herramienta y las orquesta.

Se usa con **dos apps**: **opensoma** (la app de escritorio, con toda la interfaz) y **la app del celular**.
No hay CLI para la persona ni versión web: el motor es una librería de la app, con un **ejecutor interno** que la app
lanza en procesos aparte.

| Carpeta | Qué es | Tecnología |
|---------|--------|------------|
| `engine/` | El **motor**: equipos, sesiones, tablero, biblioteca, arquitecto. `engine/bin/opensoma.mjs` es el ejecutor interno (sesiones, arquitecto, preparar el proyecto y los servidores MCP que usan los agentes) | Node ≥ 22, ESM `.mjs`, JSDoc, sin compilar |
| `panel/` | La **interfaz** de opensoma (opensoma la levanta en un puerto local y la muestra) | Next.js 16 App Router, React 19, Tailwind, TypeScript — **leé `panel/AGENTS.md`** |
| `desktop/` | **opensoma**, la app de escritorio, y sus instaladores (Windows y Linux) | Electron, CommonJS `.cjs` |
| `mobile/app/` | La **app del celular** | Expo / React Native — **leé `mobile/app/AGENTS.md`** |
| `mobile/bridge/` | El **puente** entre el celular (y las otras PCs de la cuenta) y opensoma | Cloudflare Worker |
| `engine/pack/` | Lo que se copia a cada proyecto al prepararlo. En `engine/pack/core/` están los equipos que trae opensoma (hoy `scrum`): se instalan y se ponen al día solos en cada proyecto | Markdown |
| `assets/` | Los generadores de íconos de herramientas e integraciones, y la marca (`assets/brand/`: el ícono de opensoma, hecho en Blender) | Node, Blender |
| `docs/` | Documentación en castellano ([`docs/es/`](docs/es/README.md), la de referencia) e inglés ([`docs/en/`](docs/en/README.md)) | Markdown |

Todos los nombres de archivos, carpetas, pantallas y rutas de la API están **en inglés**; el contenido (interfaz,
comentarios, documentación) en castellano, y la interfaz además en inglés (ver Convenciones). Excepción: la documentación en castellano (`docs/es/`) tiene sus carpetas y
archivos **en castellano** (`docs/es/guia/01-preparar-windows.md`); la de inglés (`docs/en/`), en inglés.

## Mapa rápido del código

Las rutas del motor son desde `engine/`.

| Para… | Mirá |
|-------|------|
| Formato de `team.yaml` y validación | `engine/src/team/spec.mjs` |
| Varios equipos, compilar, `.gitignore` | `engine/src/team/build.mjs` |
| Generar agentes/skills/MCP por herramienta | `engine/src/team/adapters.mjs` (+ `render.mjs`) |
| Qué herramientas soporta (nombre, instalación, flags del adaptador genérico) | `engine/src/tools/catalog.mjs` |
| Lanzar y leer cada herramienta | `engine/src/run/runners.mjs` (`EXECUTABLES`, `BUILDERS`, `parse*`, `*Activity`) |
| El motor de sesiones (pasos, tareas, revisiones, respaldo) | `engine/src/run/engine.mjs` (+ `prompts.mjs`, `workspace/`, `limits.mjs`) |
| El ejecutor interno (lo que la app lanza en otro proceso) | `engine/bin/opensoma.mjs` → `engine/src/runner/` (`run.mjs`, `propose.mjs`, `init.mjs`) |
| Sesión frenada: por qué y cómo destrabarla (indicación, saltear, otra herramienta) | `engine/src/run/recovery.mjs`, [doc 14](docs/es/arquitectura/14-fallas-y-recuperacion.md) |
| A quién le toca un pedido de la persona (ruta por tarea) | `engine/src/run/dispatch.mjs`, `engine/src/run/dispatch-suggest.mjs` |
| Consultas de los agentes a la persona | `engine/src/run/questions.mjs` |
| Tablero y su MCP | `engine/src/board/` |
| Ahorro de tokens: mapa, impacto de un cambio, memoria, índice de la especificación | `engine/src/map/`, `engine/src/memory/`, `engine/src/run/prompts.mjs` |
| Rescate y respaldo entre herramientas; cuentas que cambian | `engine/src/run/engine.mjs` (`step`, `rescue`), `engine/src/run/limits.mjs`, `engine/src/run/accounts.mjs` |
| Packs: instalar uno, su biblioteca | `engine/src/lib/pack-install.mjs`, `engine/src/lib/pack-library.mjs` |
| Armar con IA (el arquitecto: su prompt de sistema y sus seis skills, el contexto del proyecto, lo que opensoma le devuelve, el ensayo, guardar como pack) | `engine/src/architect/` (`instructions.md`, `skills/`, `index.mjs`) |
| Consumo de IA y lecturas de archivos | `engine/src/run/observability.mjs`, `engine/src/run/reads.mjs` |
| Inicio de opensoma y del celular (todos los proyectos) | `engine/src/run/projects-overview.mjs`; el inicio de opensoma está hecho con lo del panel, como página propia: `panel/src/home/` (lo arma `panel/scripts/build-home.mjs` en `desktop/ui/home/`, que git ignora; `desktop/ui/home.html` solo lo carga) |
| Secretos / OAuth / ejecución segura | `engine/src/lib/secrets.mjs`, `engine/src/lib/mcp-oauth.mjs`, `engine/src/lib/spawn-safe.mjs` |
| Idiomas de la app (castellano e inglés) | Panel: `panel/src/i18n/`, `panel/messages/`; opensoma por fuera del panel: `desktop/lib/i18n.cjs`, `desktop/ui/i18n.js`, `desktop/ui/locales/en.json` |
| La **Oficina** (el equipo como juego) | El juego en `panel/src/lib/office/` (sin React; está solo en el panel, no en el celular), sus pantallas en `panel/src/components/office/`, [doc 16](docs/es/arquitectura/16-oficina.md) |
| Pantallas | `panel/src/components/<área>/`, rutas en `panel/src/app/(app)/`, APIs en `panel/src/app/api/` |
| **Equipos** (los equipos instalados y cuál es el por defecto, crear o importar uno, sus agentes y lo que saben: skills, reglas, plantillas e integraciones, con qué agentes usan cada cosa) | `panel/src/components/teams/` (`TeamsPage.tsx`, `AgentDialog.tsx`, `NewTeamDialog.tsx`, `TeamKnowledge.tsx`, `TeamItemDialog.tsx`, `TeamIntegrations.tsx`), `panel/src/lib/team-draft.ts`, `panel/src/lib/fs/team-fs.ts` y `teams-fs.ts`, `/api/team`, `/api/team/library`, `/api/teams`; el orden del trabajo y los límites, en `panel/src/components/team/TeamEditor.tsx` (**Editar equipo**) |
| Servidor del panel (lee el proyecto) | `panel/src/lib/fs/*-fs.ts` (importa el motor con `@opensoma/*` → `engine/src/*`) |
| opensoma: proceso principal / IPC | `desktop/main.cjs`, `desktop/preload.cjs`, `desktop/lib/` |
| El celular y el puente | `mobile/app/src/`, `desktop/lib/mobile.cjs` (listas cerradas `allowed()` y `allowedRemote()`), `mobile/bridge/src/`; el cifrado de punta a punta en `desktop/lib/e2e.cjs` y `mobile/app/src/lib/e2e.ts` (el mismo formato) |
| Un proyecto en varias PCs (qué proyecto es el mismo, quién hizo qué, la pantalla Pisos, publicar una sesión y traerla en otra PC, el tablero compartido) | `engine/src/lib/shared-project.mjs`, `recordPersonAction` en `engine/src/run/engine.mjs`, `engine/src/run/relay.mjs`, `engine/src/board/shared.mjs` (el tablero del proyecto, con sus frentes), `engine/src/board/plan.mjs` (la propuesta de frentes de un director), `engine/src/run/project-task.mjs` (una sesión atada a una de sus tareas), `engine/src/run/integrate.mjs` (juntar las ramas de los frentes), `panel/src/lib/who.ts`, `panel/src/components/floors/` (con el edificio: `Building.tsx` y `panel/src/lib/floors-building.ts`), [doc 18](docs/es/arquitectura/18-propuesta-varias-oficinas.md) |
| Lo demás de varias PCs: seguir sin conexión, memoria compartida, costos y topes, la marcha del proyecto, el cupo de cada oficina, organización y permisos, auditoría | `engine/src/board/shared-ref.mjs` (lo común a lo que se comparte por el repositorio) y la cola de `board/shared.mjs`, `engine/src/memory/shared.mjs`, `boardCosts` y `remainingBudget` en `board/shared.mjs`, `engine/src/board/insight.mjs` (el avance contra la fecha, la salud de cada frente y la línea de tiempo), `desktop/lib/quota.cjs` y `panel/src/lib/floors-quota.ts` (qué PC tiene qué herramienta sin cupo), `allowedRemote()` en `desktop/lib/mobile.cjs` y `mobile/bridge/src/account.js` (la organización), `engine/src/run/audit.mjs`; sus pantallas en `panel/src/components/floors/` (`Costs.tsx`, `Pulse.tsx`, `Organization.tsx`, `Audit.tsx`) y `mobile/app/src/app/floors.tsx` |
| **Repositorios de opensoma** (lo que opensoma comparte —backlog, sprints, decisiones, memoria— en un repositorio de git propio y **privado**, aparte del trabajo; se conecta en el inicio, se prueba antes de usarlo y **cada proyecto lo usa solo**, sin configurar nada: `autoLink`; sin ninguno conectado, el proyecto comparte por su remoto de trabajo. En Configuración → Repositorio del proyecto se ve a cuál fue y se puede desconectar; la pantalla no pide nada) | `engine/src/repos/opensoma-repos.mjs`, `link.mjs`, `credentials.mjs` (la cuenta para entrar, cifrada y pasada a git solo por el entorno) y `sign-in.mjs` (iniciar sesión con el navegador en GitHub o GitLab, con `panel/src/home/SignIn.tsx`; y `invite.mjs`, la invitación sin claves para las demás PCs), `engine/src/board/ref-store.mjs` y `shared-ref.mjs` (a qué repositorio va lo de cada proyecto), `panel/src/home/ReposDialog.tsx` + `studio:repositorios` en `desktop/main.cjs`, `panel/src/components/project/OpensomaRepo.tsx` y `/api/project/repo` (que no está en la lista del celular ni de otra PC); [doc 22](docs/es/arquitectura/22-repositorios-de-opensoma.md) y el plan en `planificacion/` |
| **Backlog, sprints y retro** (para la persona el tablero del proyecto es el *backlog*, cada tarea un *ítem*, y los *sprints* salen de las dependencias; lo que depende de un ítem se destraba cuando ese ítem se entrega, cada ítem entrega su rama sin PR, y cerrar el sprint integra lo entregado, abre **un solo PR** y deja la retro) | `currentSprint`, `withProgram`, `closeSprint` y las operaciones de la retro en `engine/src/board/shared.mjs`; `engine/src/board/sprint.mjs` (cerrar: integra, abre el PR del sprint, cierra y deja los hechos; las propuestas del equipo Scrum), `itemBase` y `deliverItem` en `engine/src/run/project-task.mjs` (de dónde parte un ítem y entregarlo), `engine/src/board/retro.mjs` (los hechos y las acciones, sin IA), `engine/src/board/plan.mjs` (la propuesta del backlog, `specs/scrum/backlog.json`); en el panel `panel/src/components/floors/Sprint.tsx`, `Retro.tsx` y `/api/shared-board/sprint` (que no está en la lista del celular ni de otra PC); el equipo `scrum`, que viene con opensoma: `engine/pack/core/scrum/` (agentes, skills y reglas) y `engine/src/lib/core-packs.mjs` (lo instala y lo mantiene al día en cada proyecto; el equipo se escribe siempre desde el pack y de cada PC se conserva solo la herramienta de cada rol); [doc 20](docs/es/arquitectura/20-backlog-sprints-retro.md) |
| **Ayuda entre oficinas** (*swarming*: la PC que terminó lo suyo y no tiene qué tomar del sprint ayuda a las que siguen; la sesión de un ítem le presta tareas internas sin empezar, la PC libre las hace con su equipo —automático o manual— y la dueña las junta y las revisa) | `engine/src/run/help.mjs` (configuración, préstamo, tomar, cerrar), `helpRound` y `newRun` con `help` en `engine/src/run/engine.mjs`, `helps`/`helpers` y sus operaciones en `engine/src/board/shared.mjs`; en el panel `panel/src/components/floors/Help.tsx`, `/api/shared-board/help` (no está en la lista del celular ni de otra PC) y `helpAlone` en `panel/src/lib/fs/shared-board-fs.ts`; [doc 21](docs/es/arquitectura/21-ayuda-entre-oficinas.md) |
| Pedidos entre oficinas (una oficina le pide a otra lo que necesita; si todavía no está, espera al frente que lo entrega y llega solo; el Vos que contesta solo; la videollamada entre las dos oficinas) | `engine/src/board/shared.mjs` (`requests`: `ask`, `hold`, `answer`, `cancel`), `engine/src/board/requests.mjs` (la entrega a la sesión que esperaba), `engine/src/board/request-auto.mjs`, `panel/src/components/floors/Requests.tsx`, `panel/src/components/office/OfficeAsk.tsx`, la videollamada en la sala de reuniones (`setVisit` en `panel/src/lib/office/engine.ts`, `drawCallScreen` en `draw.ts`) **Meet** (la llamada entre personas: va por la línea directa entre las PCs, no por el tablero: `panel/src/lib/meet/`, `panel/src/components/meet/MeetProvider.tsx`, `panel/src/components/office/MeetChat.tsx` con los mensajes de voz, `meetProblem` + `/api/meet` en `desktop/lib/mobile.cjs`, y el Vos que contesta solo en una llamada: `engine/src/board/meet-answer.mjs` y `panel/src/app/api/meet/answer/`; todo en [doc 19](docs/es/arquitectura/19-meet-llamadas.md)), con el botón «Videollamada» y su pantallita de inicio `panel/src/components/office/StartCall.tsx`, el aviso de llamada entrante `IncomingCall.tsx` (atender o cortar) y su ventanita de chat `panel/src/components/office/CallChat.tsx` (la llamada atendida dura hasta que alguien corta) (los mensajes son `say` en `board/shared.mjs`), `mobile/app/src/components/office-requests.tsx`, `mobile/app/src/app/meet/` (Meet desde el celular: llamar al Vos de cada PC por la misma línea directa, con `mobile/app/src/lib/meet.ts` y el buzón `meetToPhone` de `desktop/lib/mobile.cjs`), `REQUEST_OPS` en `desktop/lib/mobile.cjs` |

**Agregar una herramienta de IA nueva** es una entrada en el catálogo `engine/src/tools/catalog.mjs` (la corre el
adaptador genérico como experimental). Pasarla a adaptador propio toca muchos lugares: seguí el checklist de
[`docs/es/arquitectura/04-adaptadores-de-herramientas.md`](docs/es/arquitectura/04-adaptadores-de-herramientas.md).
Si la herramienta encierra al agente en un sandbox (como Codex), leé ahí el punto 6: los roles de entrega
(publicar, abrir el PR) necesitan git y red completos, y la prueba tiene que hacerse fuera de la carpeta temporal.

## Comandos (desarrollo)

Desde la raíz del repositorio. Cómo armar todo de cero: [compilar y levantar](docs/es/desarrollo/compilar-y-levantar.md).

```bash
npm run install:all                  # las dependencias de cada parte (engine, panel, desktop, mobile)
npm run desktop                      # abre opensoma desde el código
npm test                             # pruebas del motor, de opensoma y del panel: Oficina, idiomas y pisos (tienen que pasar todas)
cd engine && node --test test/<archivo>.test.mjs   # una prueba del motor
cd panel && npm run lint             # lint del panel
cd panel && npx tsc --noEmit         # tipos del panel (ignorá errores que vengan de .next*/)
cd mobile/bridge && npm test         # el puente (levanta el simulador de Cloudflare)
```

## Reglas que no se rompen

1. **Nunca compiles el panel sobre `panel/.next`** si opensoma está abierto desde este repositorio: lo está usando.
   Compilá en otra carpeta y borrala: `SKILLFORGE_DIST=.next-prueba npx next build` (sumá `SKILLFORGE_SIN_TIPOS=1` si
   fallan tipos viejos de `.next-nuevo`), después borrá `panel/.next-prueba` (en Windows con `cmd /c "rd /s /q .next-prueba"`, no con `rm -rf`: el armado tiene accesos directos a paquetes de `node_modules` y `rm -rf` los vacía). No toques `.next`, `.next-nuevo` ni
   `.next-viejo-*`.
2. **Secretos**: nunca en archivos del proyecto, `.env`, git, la línea de comandos, logs ni el chat. Se cargan desde la
   app (Configuración → Claves) y se guardan cifrados (`engine/src/lib/secrets.mjs`). En la config generada va solo la
   referencia `${VARIABLE}`. No pidas a la persona que pegue claves.
3. **Procesos**: siempre `spawn(exe, [args])` con `windowsHide: true`; los `.cmd` por `spawn-safe.mjs`; nunca un comando
   armado concatenando texto. Si el ejecutable puede ser Electron, `ELECTRON_RUN_AS_NODE=1`. Nada lento en el proceso
   principal de opensoma (usá un proceso hijo). Tampoco en el servidor del panel: una función del motor que corre programas
   (spawnSync), espera o lee muchos archivos va con `engineCall` / `cachedEngineCall`
   (`panel/src/lib/engine-worker.ts`, con `persist` si tarda mucho) o, si sale de archivos del proyecto, con
   `porTemas` (`panel/src/lib/live/`); si no, congela todas las pantallas mientras tanto. Y las pantallas no
   preguntan a cada rato: `refetchInterval: cada(ms)` y su `queryKey` en el tema que corresponde
   (`panel/src/lib/live/live.tsx`): se actualizan cuando algo cambia. Los pasos de los agentes los vigila el guardián de
   consolas (`engine/src/run/console-guard.mjs`): no lo saltees.
4. **Probá sin tocar proyectos reales**: carpetas temporales o una copia; `OPENSOMA_HOME` para no tocar `~/.opensoma`.
   Borrá lo temporal al terminar.
5. **No cambies la configuración del sistema** ni de seguridad, y no corras modelos locales (Ollama) sin que te lo pidan.
6. **git**: no hagas push, no publiques ni hagas acciones destructivas (reset, borrar ramas) sin que la persona lo decida.
   En los repositorios de los proyectos **no queda nada de opensoma**: exclusiones en `.git/info/exclude` (no en el
   `.gitignore`), commits con la identidad de la persona y mensajes `<rol>: …`, ramas `feature/<id>`.
7. **El panel corre dentro de opensoma**: lo que es de la app (`window.studio`: terminales, el celular, los pisos, el
   dictado) va con `?.`, así una pantalla no se rompe si se abre con `next dev` para desarrollar.
8. **El celular y otra PC solo pueden lo de su lista cerrada**, en `desktop/lib/mobile.cjs`: `allowed()` para el
   celular y `allowedRemote()` para otra PC (de la cuenta o de la organización), que es más corta y pide un permiso
   para cada cosa (mirar, lanzar, aprobar, administrar). Lo decide la PC que recibe el pedido, no el puente. Si sumás
   algo, sumá su prueba. Lo que pasa por el puente va cifrado de punta a punta (`desktop/lib/e2e.cjs`): un
   dispositivo con clave no puede pedir sin cifrar; no lo aflojes.
9. **Nada de comandos para la persona**: lo que la persona hace, lo hace en la app. El ejecutor interno
   (`engine/bin/opensoma.mjs`) es solo para la app; los mensajes no le dicen a nadie que corra un comando de opensoma.

## Convenciones

- **Nombres en inglés** (archivos, carpetas, pantallas, rutas de la API); **contenido en castellano rioplatense y
  simple** (interfaz, mensajes, comentarios y docs: "elegí", "tenés"). En la interfaz se dice "sesión"; en el código
  *run* / corrida. Los datos que ya existen en los proyectos de la gente (nombres de carpetas dentro de `.opensoma/`,
  ids de integraciones como `notion-integracion`, la marca de los archivos generados) no se renombran.
- **Varias oficinas, con las palabras de Scrum.** En la interfaz y en la documentación de usuario se dice **backlog**
  (el tablero del proyecto), **ítem** (cada tarea de ese tablero), **sprint**, **cerrar el sprint** y **retro**;
  nunca «frente» ni «integrar los frentes». En el código siguen `fronts`, `integrate` y `withProgram` (y «frente» en
  comentarios viejos): no se renombran. Con una sola PC nada de esto aparece.
- **Un equipo es una sola cosa: sus agentes y lo que saben.** En la interfaz y en la documentación de usuario no se
  dice «pack» ni hay pantallas de packs o de plantillas: todo está en **Equipos** (los equipos instalados y cuál es el
  por defecto; sus agentes; sus skills, reglas, plantillas e integraciones, cada cosa con qué agentes la usan). Se
  importa y se exporta un **equipo**. En el código siguen los packs (`packs-fs.ts`, `pack-*.mjs`, `.opensoma/packs/`):
  es el formato del archivo, no se renombra. Cada agente tiene **sus propias instrucciones** y su lista de skills,
  reglas y plantillas: en la pantalla no hay «agente base», herencias ni a quién puede preguntarle (le pregunta a
  cualquiera del equipo y elige él). El motor sigue entendiendo `base:`, `inherit` y `consult:` de los archivos de antes.
- **La interfaz, en castellano (la referencia) y en inglés.** Cada texto nuevo va en los dos en el mismo cambio: en
  el panel, `tr("texto en castellano")` de `panel/src/i18n/text.ts` y su línea en `panel/messages/texts/en/` (nunca en
  clases, comparaciones, comandos ni encabezados); en el inicio de opensoma (`panel/src/home/`), igual que en el panel, con su línea en
  `panel/messages/texts/en/home.json`; en opensoma por fuera del panel (menú, avisos, cargando),
  `tr("texto en castellano")` (siempre un texto fijo) y su línea en `desktop/ui/locales/en.json`; y en el
  juego de la Oficina (`panel/src/lib/office/`, que no usa `tr`: es código sin React, con sus propios textos), el texto marcado
  con «L» (``L`Me pongo con ${task}` ``) y su línea en `EN` de `engine.ts`. Las pruebas avisan si falta uno. Números y fechas con `Intl` en el idioma elegido. El idioma de los agentes es aparte.
- **El equipo scrum es parte de opensoma y no puede fallar por el proyecto.** Es agnóstico (ningún rubro, ningún dato de un proyecto) y se arregla solo: lo que no cierra se le devuelve a quien le toca (`changes_requested` + `PARA: <rol>`), nunca con una consulta ni pidiéndole a la persona que edite un archivo. Un cambio en sus agentes, skills o reglas se hace en `engine/pack/core/scrum/` (subiendo `version` en su `PACK.json`), con su prueba en `engine/test/core-packs.test.mjs` o `plan-return.test.mjs`.
- **opensoma es agnóstico**: sirve para cualquier área de trabajo, en una PC o en varias. Un pack enseña un oficio y
  **no trae datos de ningún proyecto** (nombres, carpetas, paquetes, el orden de un plan): eso sale de la
  especificación de cada sesión, y lo que falte se pregunta antes de ejecutar (`projectFactsBlock` en
  `engine/src/run/prompts.mjs`). La persona no escribe JSON ni YAML: todo se configura desde las pantallas.
- **Los agentes son autónomos, y lo que no pueden resolver lo resuelve la persona.** Se arreglan entre ellos
  (consultas, devoluciones, otra herramienta); lo que ninguno puede hacer (instalar algo, un permiso, iniciar sesión, un
  dato, una decisión) **se le pregunta a la persona y la sesión espera** (`personUnblocks` en
  `engine/src/run/engine.mjs`). Nunca frenes una sesión por algo que la persona puede resolver: ver
  [doc 14](docs/es/arquitectura/14-fallas-y-recuperacion.md).
- **Lo que un agente le pasa a otro va entero** (un pedido de cambios, una respuesta, lo que dejó el rol anterior): con `said` de `engine/src/run/prompts.mjs`, nunca con `slice(0, N)` ni «las últimas líneas». Y su prueba usa un texto largo, como los de los agentes de verdad (`realReturn` en `engine/test/run-reviews.test.mjs`), no una frase.
- Comentarios que explican el **porqué** (trampas de una herramienta, casos de Windows), con la densidad del archivo.
- **Tablas y listas que pueden crecer, con paginador** (`Pager` y `usePaged` de `panel/src/components/ui/pager.tsx`), no
  cortadas con `slice(0, N)`: así ninguna pantalla se hace gigante y no queda nada sin mostrar.
- Colores del panel solo con los tokens de Tailwind (`bg-panel`, `bg-popover`, `text-ink`…); paneles y popups negros
  en modo oscuro.
- Multiplataforma: lo que dependa del sistema tiene que andar (o avisar) en Windows, macOS y Linux.
- Para ediciones con barras invertidas (regex, rutas de Windows) usá la herramienta de edición o un script de Python con
  reemplazo exacto; los heredocs de bash las rompen.
- Commits en castellano: `feat(área): …`, `fix: …`, `docs: …`.
- **Documentá cada cambio en tres niveles**, en el mismo trabajo: la arquitectura del área (`docs/es/arquitectura/`),
  la guía de usuario si la persona ve algo nuevo (`docs/es/guia/` o `docs/es/funcionalidades/`), y el mapa del código
  (`docs/es/arquitectura/15-codigo-fuente.md`) si sumás, movés o borrás un archivo. Si cambia una regla, este archivo.
  La documentación va **en los dos idiomas**: `docs/es/` (castellano, la de referencia, con nombres en castellano) y
  `docs/en/` (inglés, con nombres en inglés); qué archivo corresponde a cuál está en
  [`docs/equivalencias.md`](docs/equivalencias.md). Un cambio en un documento se hace en los dos, y un documento nuevo
  se suma a esa tabla.

## Protocolo de los agentes de los equipos (no confundir)

Los agentes que **opensoma genera para los proyectos** responden con `RESULTADO: ok | bloqueado | pregunta | <condición>`
y `PARA: <rol> | persona` (ver `engine/src/run/prompts.mjs`). Eso es para los equipos que orquesta opensoma, no para vos.
