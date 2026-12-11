# 15 · Estructura del código fuente

Qué hay en cada carpeta y en cada archivo del repositorio, y para qué sirve. Es el mapa para encontrar dónde tocar.
Cómo encajan las piezas está en [01](01-vision-general.md); cada área tiene su documento (motor 02, equipos 03,
adaptadores 04…).

> **Mantenelo al día:** un archivo nuevo, movido o borrado se refleja acá en el mismo cambio (en los dos idiomas).

## Raíz

| Ruta | Qué es |
|------|--------|
| `engine/` | El **motor** (Node ≥ 22, ESM `.mjs`, sin compilar): equipos, sesiones, tablero, biblioteca, packs, arquitecto. Lo usan el panel (importándolo con `@opensoma/*`) y el ejecutor interno |
| `panel/` | La **interfaz** de opensoma (Next.js 16) |
| `desktop/` | **opensoma**, la app de escritorio (Electron, CommonJS `.cjs`), y sus instaladores |
| `mobile/app/` | La **app del celular** (Expo / React Native) |
| `mobile/bridge/` | El **puente** entre el celular (y las otras PCs de la cuenta) y opensoma (Cloudflare Worker) |
| `mobile/run-phone.ps1`, `run-local.ps1`, `stop-local.ps1`, `test-notification.mjs` | Levantar todo para probar con un celular de verdad o con el emulador, apagarlo, y mandar un aviso de prueba |
| `assets/tools/`, `assets/integrations/` | Generadores de los íconos de las herramientas y de las integraciones (para el panel y la app) |
| `assets/brand/` | El ícono de opensoma (la neurona): `icon.py` lo hace en Blender (`render/`), y `generate.mjs` lo reparte por la app de escritorio, el panel y el celular, con su versión en plano para los tamaños chicos |
| `docs/es/`, `docs/en/` | Documentación en castellano (la de referencia, con nombres en castellano) e inglés (con nombres en inglés; la correspondencia, en `docs/equivalencias.md`) (guía, integraciones, funcionalidades, arquitectura, celular, escritorio, desarrollo) |
| `package.json` | Solo atajos para desarrollar (`install:all`, `build:panel`, `desktop`, `test`, `lint`); cada parte tiene sus dependencias en su carpeta |
| `AGENTS.md` / `CLAUDE.md` | Instrucciones para agentes de IA que trabajan en este repositorio |

## `engine/` — el motor

Las rutas de esta sección son desde `engine/`.

### `bin/opensoma.mjs` y `src/runner/` — el ejecutor interno

No es una herramienta para la persona: la app y el panel lo lanzan en un proceso aparte para lo que tiene que seguir
aunque se cierre la ventana, y las herramientas de IA lo usan como servidor MCP.

| Archivo | Lo lanza | Qué hace |
|---------|----------|----------|
| `bin/opensoma.mjs` | — | Atiende `mcp` (el tablero) y `flujos-mcp` (los flujos de n8n) directo; lo demás va a `src/runner/` |
| `src/runner/index.mjs` | — | Despacha: `run …`, `team propose`, `init`; cualquier otra cosa dice que el programa es interno de la app |
| `src/runner/run.mjs` | El panel (`runs-fs.ts`, `chat-fs.ts`, `tool-chat-fs.ts`) | `run "<orden>"` arranca una sesión; `run approve/reject/resume <id>`; `run chat` y `run tool-chat`. Antes de trabajar revisa el equipo (`preflight`: herramientas, Ollama, claves, integraciones conectadas) y lo compila |
| `src/runner/propose.mjs` | El panel (`architect-fs.ts`) | `team propose <propuesta>`: corre el arquitecto de equipos |
| `src/runner/init.mjs` | opensoma (`main.cjs`, `new-project.cjs`) | `init`: prepara el proyecto (`.opensoma/library`, `project.yaml`, `AGENTS.md`, exclusiones de git) |

## `engine/src/run/` — el motor y lo que usa una sesión

| Archivo | Qué hace |
|---------|----------|
| `engine.mjs` | **El motor**: etapas (planificación, tareas, cierre, entrega), pasos, devoluciones, aprobaciones, respaldo y **rescate** entre herramientas, verificación, reporte |
| `runners.mjs` | **Adaptadores de ejecución**: cómo se lanza cada herramienta (`BUILDERS`, adaptador genérico del catálogo), cómo se lee su salida (`parse*`, `*Activity`), chequeos de sesión y cuenta (`*Login`), causa real de los errores de OpenCode/Kilo (`opencodeCause`) |
| `prompts.mjs` | Arma la indicación de cada paso: orden, especificación, **índice de la especificación**, tarea, lo que ya se sabe (`project.yaml` + memoria), lo que dejaron los roles anteriores (`earlierBlock`), qué cambió en la sesión para el cierre, cambios, "Qué toca este cambio", guía para revisar sin explorar |
| `limits.mjs` | Detecta sin uso, sesión vencida y errores de configuración; guarda los agotados (`limits.json`, `auth.json`) |
| `accounts.mjs` | Recuerda con qué cuenta se vio cada herramienta; si cambia, borra lo anotado de la anterior |
| `usage.mjs` | Uso de cada plan según lo que informa cada herramienta, y cuándo se termina al ritmo actual (`projectWindow`) |
| `consumption-alerts.mjs` | Avisos de consumo raro al terminar cada paso: salida gigante, tarea o sesión muy por encima de lo de siempre |
| `recovery.mjs` | Diagnóstico de una sesión frenada y cómo destrabarla |
| `relay.mjs` | Relevo entre PCs: publicar una sesión terminada en el repositorio remoto (su rama y su relevo: en `refs/opensoma/sesiones/<id>`, o en el repositorio de opensoma del proyecto si está conectado), listar las publicadas y traer una para partir de ella (`publishRun`, `listPublished`, `bringRun`). Ver [18](18-propuesta-varias-oficinas.md) |
| `../repos/sign-in.mjs` | Iniciar sesión con el navegador (GitHub y GitLab, también en un servidor propio) para entrar a un repositorio de opensoma: el registro de la aplicación por servidor (`appFor`, `saveApp`, y `registerApp`, que averigua solo si el servidor es GitHub o GitLab y comprueba el identificador), pedir el código y esperar (`startSignIn`, `waitSignIn`), renovar (`refreshAccount`) y cerrar (`signOut`). `../repos/refresh-cli.mjs` es el proceso aparte que renueva una sesión por vencer |
| `../repos/invite.mjs` | La invitación a un repositorio de opensoma: el código sin claves (dirección, nombre y el registro del servidor) que una PC le pasa a otra para que no cargue nada a mano (`makeInvite`, `openInvite`) |
| `../repos/credentials.mjs` | La cuenta (usuario y clave de acceso) que la persona carga en opensoma para entrar a un repositorio de opensoma: se guarda cifrada en `~/.opensoma/repositorios-claves.json` y se le pasa a git solo por el entorno, para esa dirección (`saveAccount`, `withAccount`, `gitAuthEnv`) |
| `help.mjs` | **Ayuda entre oficinas**: la configuración de esta PC (`helpConfig`, `setHelpConfig`: prendida, automático o manual y su equipo), lo que usa el motor para prestar tareas de una sesión de un ítem (`helpDeps`: prestar subiendo la rama, ver qué volvió, recuperar, avisar que se juntó), lo de la PC libre (`helpTick`: ofrecerse, elegir el equipo con `helpTeam`, tomar la ayuda; `settleHelps`: devolver las que no avanzan) y cerrar la sesión de ayuda (`closeHelp`: sube su rama y avisa). Ver [21](21-ayuda-entre-oficinas.md) |
| `project-task.mjs` | Una sesión atada a una tarea del tablero del proyecto: la tarea que llega al lanzarla (`OPENSOMA_RUN_PROJECT_TASK`, con lo que le queda para gastar), darla por hecha en el tablero compartido cuando termina (`closeProjectTask`, lo llama el ejecutor) con lo que gastó, y avisarle al tablero cuando queda esperando cupo (`projectTaskEvents`, lo que el ejecutor escucha del motor). También sube lo que gastaron las sesiones sin ítem (`reportLooseRuns`). De dónde parte la sesión de un ítem (`itemBase`: la rama del último sprint si su PR no se mergeó, o la principal, más las ramas que entregaron sus dependencias) y **entregar** el ítem al terminar (`deliverItem`: publica su rama, sin PR) |
| `audit.mjs` | La **auditoría** del proyecto: quién pidió, aprobó o cambió qué, desde dónde y cuándo, juntando las acciones de las personas en las sesiones, la historia del tablero del proyecto y las integraciones (`auditLog`); y como planilla (`auditCsv`) |
| `integrate.mjs` | **Integración entre oficinas**: junta en una rama nueva las ramas de los frentes terminados, en el orden del programa, en una copia de trabajo aparte (la carpeta del proyecto no se toca). Si dos frentes chocan, no deja nada a medias y crea la tarea del choque para la PC dueña; un frente cuya rama está adentro de la de otro entra con ese otro. Compara cada contrato entre el frente que lo entrega y los que dependen de él (`contractIssues`), y puede partir de una integración anterior (`onto`, `integrationBases`). Lo integrado queda como una sesión terminada |
| `../board/shared.mjs` | El tablero del proyecto, compartido entre PCs por el repositorio remoto (`refs/opensoma/tablero`): crear, tomar, soltar, pasar a otra PC, terminar. Las operaciones son cambios sobre el documento (`OPS`): suben en el momento o, sin conexión, quedan en una cola de la PC que sube sola al volver (lo que ya no entra queda como aviso). Cada tarea es un **frente**: de cuáles depende, a qué PC le toca, qué entrega (sus contratos) y su tope de gasto; `withProgram` calcula qué espera a qué y el orden de integración, y `boardCosts` lo gastado por frente, por PC y por herramienta |
| `../board/shared-ref.mjs` | Lo común al tablero y a la memoria compartida: un archivo en una referencia propia de git del repositorio remoto, que se baja, se cambia y se sube sin forzar (si otra PC subió antes, la operación se vuelve a aplicar). `OfflineError` cuando no se llega al remoto |
| `../board/ref-store.mjs` | Un archivo en una referencia de un repositorio remoto: se baja, se cambia y se sube sin forzar (si otra PC subió antes, se vuelve a aplicar). No sabe de proyectos: lo usan `shared-ref.mjs` y `repos/opensoma-repos.mjs` |
| `../repos/opensoma-repos.mjs`, `../repos/link.mjs` | **Los repositorios de opensoma** de la PC (donde va lo que opensoma comparte, aparte del trabajo): la lista, la prueba de conexión (`probeRepo`), si es privado (`visibility`, `assertPrivate`), los proyectos de un repositorio y conectar una carpeta (`linkProject`); `link.mjs` es el archivo `.opensoma/repositorio.json`. Ver [22](22-repositorios-de-opensoma.md) |
| `../board/sprint.mjs` | **Cerrar el sprint** de un proyecto de varias oficinas: mira qué entra (`sprintClosePlan`), integra las ramas (`integrate.mjs`), abre **un solo pull request** con todo el sprint (`openSprintPr`: sube la rama como `sprint/<n>` y lo abre con `gh`), cierra en el tablero (`closeSharedSprint` de `shared.mjs`: lo terminado queda en su sprint, con su rama y su PR, y lo que no se terminó pasa al que sigue) y deja los hechos de la retro en `specs/scrum/retro/sprint-<n>.md`. Si la integración choca, el sprint no se cierra. También la retro para afuera: decidir una acción (aceptarla la anota en la memoria del proyecto) y leer, sumar o descartar lo que propone el equipo Scrum (`specs/scrum/retro.json`). Ver [doc 20](20-backlog-sprints-retro.md) |
| `../board/retro.mjs` | La **retro** de un sprint, sin IA ni disco: los hechos (`retroFacts`: tiempos, devoluciones, pasos repetidos por rol y herramienta, cortes por cupo, pedidos sin responder, lo que informó la integración), una acción por cada número que se pasó de la raya (`retroActions`, `LIMITS`) y el Markdown que lee el equipo Scrum (`retroMarkdown`) |
| `../board/insight.mjs` | La **marcha del proyecto**, sobre el tablero compartido: el avance contra la fecha objetivo (ritmo y cuándo termina), la salud de cada frente (en qué está, cuánto trabajó y cuánto estuvo frenado, su retrabajo, si conviene mirarlo), la línea de tiempo, los **choques** entre frentes que tocaron lo mismo y la **eficiencia** del consumo (lo que se fue en repetir, cada herramienta en cada rol). Sin red ni archivos: cuentas sobre el documento |
| `../board/requests.mjs` | Los **pedidos entre oficinas**, del lado de la que pide: `requestFromOffice` (deja el pedido en el tablero, atado a la consulta que frena a una sesión), `deliverRequests` (cuando la otra oficina responde, o cuando termina el frente que lo iba a entregar: contesta esa consulta sola, lo anota en la memoria y deja los eventos `office_request` / `office_waiting` / `office_answer` en la sesión) y `watchRequests` (lo que hace la sesión mientras espera). Los pedidos se guardan en `board/shared.mjs` (`requests`: `ask`, `hold`, `answer`, `cancel`) |
| `../board/request-auto.mjs` | **El Vos que contesta solo**: a esta oficina le llegó un pedido y nadie lo respondió; la IA por defecto mira sus frentes y los archivos del proyecto (solo lectura) y lo responde, lo deja en espera de un frente o no hace nada (`autoAnswerRequests`, una vez por pedido); «¿cómo vienen?» lo responde con el tablero, con o sin IA (`statusAnswer`). Se apaga por PC y por proyecto (`setAutoAnswer`) |
| `../board/meet-answer.mjs` | **El Vos que contesta en Meet**: le hablan a esta oficina y no hay nadie. `answerMeet` contesta cómo viene el trabajo con el tablero y las sesiones (sin IA) y lo demás con un paso de solo lectura de la IA por defecto, con el tablero, las sesiones, las tareas y los archivos del proyecto como contexto; si no lo sabe, lo dice. `canAnswerMeet` dice si hay con qué. Ver [19](19-meet-llamadas.md) |
| `../board/plan.mjs` | La **propuesta de frentes** de un director (un equipo de agentes la deja en `specs/programa/frentes.json`): leerla tolerante, y sumarla al tablero del proyecto (todos los frentes en un cambio) o descartarla cuando una persona lo decide |
| `dispatch.mjs`, `dispatch-suggest.mjs` | Despachador: a quién le toca un pedido de la persona |
| `questions.mjs` | Consultas de un agente a la persona (las responde la app o el celular) |
| `handoff.mjs` | Tomar el control de un paso y devolverlo |
| `console-guard.mjs` | Guardián de consolas (Windows): corta un paso que abre ventanas |
| `verify.mjs` | Corre la verificación del equipo (`verify:` de team.yaml) |
| `git.mjs` | Git del orquestador: worktrees propios, integrar, conflictos |
| `workspace/index.mjs`, `workspace/versions.mjs` | Dónde trabaja el equipo: worktree de git o carpeta con versiones propias |
| `board.mjs` | El tablero visto por el motor |
| `observability.mjs` | Consumo de IA de cada llamada (tokens, costo, créditos, modelo) y sus **salidas gigantes** (`bigOutputs`) |
| `reads.mjs` | Lecturas de archivos de los agentes: cuánto se releyó (medición del ahorro de tokens) |
| `projects-overview.mjs` | Resumen de un proyecto para el inicio de opensoma y del celular (consumo por día, sesiones, la que está trabajando, lo que necesita tu atención —`attentionOf`—, tareas terminadas y retrabajo para comparar proyectos) |
| `skill-read.mjs`, `skill-usage.mjs` | Qué skills abrió de verdad cada agente; qué skills tiene cada rol |
| `run-time.mjs` | Tiempo que una sesión trabajó de verdad |
| `activity-filter.mjs` | Filtra la mecánica interna (leer el prompt) de la actividad en vivo |
| `pr-review.mjs` | Atender la revisión de PRs que nombra la orden: lee con `gh` lo pendiente (revisión que pidió cambios, hilos sin resolver) |
| `review.mjs`, `revision.mjs` | Revisor: comentarios de la persona sobre una entrega y lo que necesita para revisarla |
| `code-review.mjs` | Comentarios del editor de código (pantalla Código) |
| `chat.mjs`, `tool-chat.mjs`, `tool-console.mjs` | Chat con un rol, chat directo con una herramienta, consola nativa de una herramienta |
| `attachments.mjs` | Adjuntos de los chats (capturas, PDF, planillas) |
| `doctor.mjs` | Chequeo completo (herramientas, sesiones, cuentas, conexiones, modelos) |

### `engine/src/team/` — equipos

| Archivo | Qué hace |
|---------|----------|
| `spec.mjs` | Formato de `team.yaml` y su validación (`parseTeamYaml`, `normalizeTeam`, `toolChain`) |
| `build.mjs` | Varios equipos por proyecto, compilar todos (`buildTeam`), contexto de packs por equipo, instalar equipos de packs |
| `adapters.mjs` | `team.yaml` → archivos de cada herramienta (agentes, skills, MCP) |
| `cards.mjs` | Las cartas de cada agente de una sesión para la Oficina (`roleCards`): su herramienta y las de respaldo, sus skills con nombre y descripción, y sus integraciones |
| `render.mjs` | Instrucciones de un rol, comunes a todas las herramientas (protocolo, skills, reglas; cómo gastar menos: mapa, salidas cortas, skills) |
| `share.mjs` | Compartir un equipo entre PCs (`.soma-team.json`) |

### `engine/src/architect/` — Armar con IA

| Archivo | Qué hace |
|---------|----------|
| `index.mjs` | Propuestas: crear, correr el arquitecto, validar (uno o varios equipos), instalar como pack del proyecto (`applyProposalAsPack`: `.opensoma/packs/<nombre>/`, importado como cualquier pack y con los equipos atados a él) y guardar como pack |
| `instructions.md`, `skills/<nombre>/SKILL.md` | El conocimiento del arquitecto (contenido, no lógica): su prompt de sistema (quién es y su método en seis pasos) y sus seis skills, una por paso (`ARCHITECT_SKILLS` en `index.mjs`, que se las da como a cualquier agente). `validateProposal` revisa lo roto y lo flojo de cada propuesta (instrucciones cortas, skills vacías o sin usar…) y se lo devuelve; `designWarnings`, lo que conviene avisarle a la persona |
| `context.mjs` | Lo que sabe del proyecto: integraciones, mapa, especificaciones, packs, equipos y cómo verifican |
| `rehearse.mjs` | Ensayo: instala y compila la propuesta en una copia del proyecto antes de mostrarla |
| `export-pack.mjs` | Guarda la propuesta como pack reutilizable (`.opensoma/packs/<nombre>/` + `.zip`, con su contenido en `.opensoma/`), con su manual de uso (`MANUAL.md`) |

### `engine/src/map/` y `engine/src/memory/` — ahorro de tokens

| Archivo | Qué hace |
|---------|----------|
| `map/index.mjs` | Mapa del proyecto (`.opensoma/mapa.json`): estructura, símbolos de 15 lenguajes, búsqueda y usos, para las herramientas MCP `mapa`, `buscar`, `simbolos`, `donde_se_usa` |
| `map/impact.mjs` | "Qué toca este cambio": a partir del diff, qué definiciones cambiaron, quién las usa y qué pruebas las cubren |
| `map/brain.mjs` | El cerebro como grafo para la pantalla Memoria: áreas del proyecto, uniones por lo que se leyó junto, notas por área y un área por dentro |
| `map/relations.mjs` | Relaciones del proyecto sacadas del texto (quién nombra cada definición o archivo): arquitectura entre áreas, un archivo con su impacto, la galaxia de una definición, buscar definiciones |
| `memory/store.mjs` | Memoria del proyecto (`.opensoma/memoria.json`): lo que los agentes anotan con `recordar` |
| `memory/shared.mjs` | La **memoria compartida** entre las PCs de un proyecto (`refs/opensoma/memoria`): juntar la de esta PC con la de las otras (`syncMemory`, al arrancar y al terminar una sesión). La misma nota queda una vez; lo que se sacó a mano se saca en todas |

### `engine/src/board/`, `engine/src/specs/`, `engine/src/flows/`

| Archivo | Qué hace |
|---------|----------|
| `board/store.mjs` | Tablero nativo: una tarea por archivo en `.opensoma/board/tasks/` |
| `board/mcp-server.mjs` | **Servidor MCP `opensoma`** que usan los agentes: tablero, especificaciones, mapa, memoria |
| `board/import-backlog.mjs` | Importa un tablero de Backlog.md |
| `specs/store.mjs` | Especificaciones nativas en `specs/<área>/<nombre>.md` |
| `specs/import-openspec.mjs` | Importa especificaciones de OpenSpec |
| `flows/store.mjs`, `schema.mjs`, `call.mjs`, `mcp-server.mjs` | Flujos de n8n (o cualquier webhook) como herramientas MCP para los agentes |

### `engine/src/tools/` y `engine/src/lib/` — catálogo y utilidades

| Archivo | Qué hace |
|---------|----------|
| `tools/catalog.mjs` | **Catálogo de herramientas de IA** (38): nombre, instalación, login, cuenta, flags del adaptador genérico, MCP |
| `lib/office-looks.mjs` | El **aspecto de cada agente** en la oficina clara (cómo lo vistió la persona), por rol, en `.opensoma/oficina/aspectos.json`: `readOfficeLooks`, `writeOfficeLook`, `cleanLook` |
| `lib/secrets.mjs` | Claves cifradas en la carpeta del usuario; nunca en el proyecto |
| `lib/secret-scope.mjs` | Qué claves de integraciones no le llegan a un agente: las de los servidores MCP que su rol no tiene (`secretsOutOfScope`), en las herramientas que cargan los MCP por agente; y el entorno sin ellas (`withoutSecrets`) |
| `lib/mcp-oauth.mjs` | Login OAuth de servidores MCP remotos (Notion, Linear, Atlassian…) y su acceso vigente |
| `lib/connections.mjs` | **Las conexiones del proyecto** (`.opensoma/conexiones.yaml`): los servicios configurados como MCP sin depender de ningún equipo (Configuración → Integraciones, o desde Armar con IA cuando el arquitecto pide acceso a un link del pedido). Las usan el arquitecto (`projectIntegrations`) y los equipos; sin claves, solo `${NOMBRE}` |
| `lib/mcp-tool-login.mjs`, `lib/mcp-login-hosts.mjs` | Servidores MCP donde inicia sesión cada herramienta (Figma…) |
| `lib/mcp-probe.mjs` | Prueba la conexión de una integración |
| `lib/mcp-npx.mjs` | Preinstala los MCP de `npx` para herramientas que no pueden bajarlos (Codex) |
| `lib/spawn-safe.mjs` | Lanzar procesos sin inyección (los `.cmd` de Windows) |
| `lib/system-path.mjs` | Relee el PATH del sistema (programas instalados después de abrir opensoma) |
| `lib/tool-models.mjs` | Modelos disponibles en cada herramienta (preguntándole a la herramienta) |
| `lib/ollama.mjs` | Administrar modelos de un servidor de Ollama |
| `lib/library.mjs`, `lib/pack-library.mjs` | Biblioteca del proyecto (`.opensoma/library/`) y la carpeta de cada pack |
| `lib/core-packs.mjs` | **Los equipos que trae opensoma** (scrum, en `engine/pack/core/`): `ensureCorePacks` los instala y los pone al día en cada proyecto (al prepararlo, al abrirlo y antes de cada sesión); `coreTeamYaml` escribe el equipo desde el pack conservando la herramienta de cada rol y sumando las fuentes del proyecto |
| `lib/pack-install.mjs` | **Instalar un pack** (`.zip` o `.rar`) en un proyecto: su biblioteca, el resto, los bindings, su equipo si no hay uno, y recompilar (`installPackArchive`). El panel tiene su propio importador con el mismo contrato |
| `lib/pack-merge.mjs`, `lib/pack-zip.mjs`, `lib/pack.mjs` | Instalar packs (bindings, especialidad), leer y armar `.zip`; `pack.mjs` sabe dónde está cada cosa de un pack: su contenido (`packContentDir`: `.opensoma/`, o `.opencode/` en los de antes), la copia del panel (`panelPacksDir`: `.opensoma/packs/`) y la mudanza de `packs/` (`migratePanelPacks`) |
| `lib/templates.mjs` | Plantillas con `{{PLACEHOLDERS}}` |
| `lib/project-identity.mjs` | Datos de `project.yaml` que exigen los packs |
| `lib/shared-project.mjs` | La identidad compartida de un proyecto: igual en todas las PCs con el mismo repositorio remoto (`sharedProject`, `normalizeRemote`, sin correr `git`). Ver [18](18-propuesta-varias-oficinas.md) |
| `lib/preferences.mjs` | Preferencias de la persona: agente por defecto (para el arquitecto y los chats) e idioma de la app |
| `lib/workflow-tools.mjs` | Herramientas de trabajo del proyecto (tablero y especificaciones nativos) |
| `lib/resolve-target.mjs`, `lib/ui.mjs` | Carpeta del proyecto (cwd) del ejecutor interno, y los colores de lo que escribe en los registros |

## `panel/` — panel (Next.js)

| Ruta | Qué hay |
|------|---------|
| `src/app/(app)/` | Pantallas (cada carpeta es su dirección): `home` (inicio del proyecto), `sessions` (Sesiones y `sessions/[id]`, con su `revision`), `tasks` (**Avance**), `board`, `specs`, `memory`, `code`, `observability`, `office` (la **Oficina**), `floors` (**Pisos**: el proyecto en todas las PCs), `teams` (Equipos; **Armar equipo** en `teams/build`, **Armar con IA** en `teams/architect`), `tools`, `phone`, `(config)` (`welcome`, `keys`, `settings`, `consoles`, `integrations`, `mobile`), `(project)` (`packs`, `templates`) |
| `src/app/api/` | Rutas de la API: `runs` (y `runs/published`), `board`, `specs` (y `specs/pick`), `memory` (y `memory/brain`), `observability` (con `pagina`), `architect` (incluye `pack`), `team`, `teams`, `packs`, `tools` (y `tools/flows`, `tools/limits`, `tools/models`, `tools/oauth`), `secrets`, `questions`, `agent-chats`, `attachments`, `code` (y `code/comments`), `home`, `events`, `doctor`, `onboarding` (herramientas de la PC y si el proyecto tiene equipo), `preferences` (agente por defecto de la persona), `project` (y `project/data`, `project/overview`), `audit`, `shared-board` (y `shared-board/integration`, `shared-board/plan`), `monaco` y `pdf-worker` (archivos del editor de código y del visor de PDF, servidos desde `node_modules`: andan sin internet)… El celular usa la misma API (más `/api/mobile/projects` y `/api/mobile/summary`, que contesta opensoma) |
| `src/lib/fs/*-fs.ts` | Lado servidor: lee el proyecto e importa el motor (`@opensoma/*` → `engine/src/*`): `runs-fs`, `observability-fs`, `architect-fs`, `team-fs`, `teams-fs`, `packs-fs`, `board-fs`… (detalle abajo) |
| `src/lib/fs/home-fs.ts`, `questions-fs.ts`, `project-data-fs.ts` | Pantalla Inicio del proyecto; consultas de los agentes a la persona (panel y celular); datos del proyecto que piden los packs (`project.yaml`) |
| `src/lib/fs/revision-fs.ts`, `code-review-fs.ts`, `office-fs.ts`, `email-fs.ts` | **Revisor** de la entrega: borradores que se mandan como tareas, comentarios del editor de código, Word y Excel con lo que cambió (mammoth, exceljs), mails `.eml` |
| `src/lib/fs/code-fs.ts`, `browse-fs.ts` | Editor de código (leer, guardar, buscar, estado de git; nada sale del proyecto); explorador de carpetas para elegir una |
| `src/lib/fs/chat-fs.ts`, `tool-chat-fs.ts`, `attachments-fs.ts` | Chat con un rol de la sesión; chat directo con una herramienta (el del editor de Código); adjuntos de los chats (subir en partes, imágenes achicadas para el celular) |
| `src/lib/fs/cards-fs.ts` | Las cartas de los agentes de una sesión (`GET /api/runs/<id>/cards`): llama a `team/cards.mjs` del motor en un proceso aparte y lo recuerda medio minuto |
| `src/lib/fs/tools-fs.ts`, `flows-fs.ts` | Integraciones (MCP): catálogo, login (OAuth) y prueba; flujos de n8n o webhooks del proyecto |
| `src/lib/editor-snapshot.ts` | `useEditorSnapshot`: lo que muestra un editor (Integraciones, Editar equipo) no se pisa cuando su consulta se relee sola; se vuelve a armar solo si cambió y no hay cambios sin guardar |
| `src/lib/team-draft.ts` | Modelo del editor de equipo: el orden de los roles por etapa define el flujo, `produces`/`consumes` y las etapas del `team.yaml` |
| `src/lib/permissions.ts`, `utils.ts` | Sin usuarios ni roles (el panel es local); utilidades de estilos |
| `src/proxy.ts`, `src/lib/request-guard.ts`, `src/lib/panel-token.ts`, `src/lib/test/` | Quién puede llamar a la API del panel: solo su propia interfaz (Host local, Origin igual al del panel con su puerto, nada entre sitios salvo la vuelta del login OAuth) y, con opensoma, solo quien traiga la credencial de ese arranque (`panel-token.ts` la lee una vez y la saca del entorno). Las reglas van sin dependencias en `request-guard.ts` para probarlas sueltas |
| `src/lib/api/` | Cliente de la API para las pantallas (tipos y llamadas) |
| `src/i18n/text.ts`, `src/i18n/format.ts`, `messages/texts/en/` | Los textos de las pantallas: `tr("castellano")`, el formato de variables y plurales, y el diccionario inglés por área |
| `src/i18n/request.ts`, `src/i18n/server-locale.ts`, `messages/es.json`, `messages/en.json`, `src/i18n/test/` | El idioma de cada pedido (la preferencia o el de la PC), next-intl para el menú, los títulos y Configuración, y las pruebas de los diccionarios |
| `src/app/api/preferences/language/route.ts` | Leer y guardar el idioma de la persona (`preferencias.json`) |
| `src/lib/engine-worker.ts` | `engineCall` / `cachedEngineCall`: funciones lentas del motor en un proceso aparte, para no congelar el servidor del panel (con `persist`, también guardado en disco) |
| `src/lib/live/watcher.ts`, `memo.ts`, `live.tsx`, `prewarm.ts`; `src/app/api/events/route.ts`; `src/instrumentation.ts` | Pantallas en vivo: el vigía de cambios del proyecto (temas), la memoria por versión de temas (`porTemas`), los avisos al navegador por Server-Sent Events (`VivoProvider`, `useCada`) y el precalentado al arrancar el panel |
| `src/lib/fs/tools-overview.ts`, `consumption.ts`, `team-build.ts` | Herramientas y cuentas, instaladas, consumo de IA, lecturas y armado del equipo, por `engineCall` |
| `src/components/feedback/Loading.tsx` | Cargando de tarjetas y pantallas (ícono girando + qué hace) |
| `src/components/runs/SpecFilesField.tsx` | Especificación **Archivos** de la nueva orden: lista de uno o varios archivos de cualquier carpeta (diálogo del sistema con `api/specs/pick`, que copia a `specs/fuentes/` lo que esté fuera del proyecto) o rutas escritas a mano |
| `src/app/api/specs/pick/route.ts`, `src/lib/fs/native-pick.ts`, `scripts/native-pick-cli.cjs` | Diálogo de archivos del sistema en un proceso aparte (`archive` para packs, `document` para los archivos de una especificación: varios, uno por línea) |
| `src/components/runs/NewRunForm.tsx` | «Nueva sesión: una orden para el equipo»: el formulario (equipo, de qué sesión parte, orden, especificación, chequeo y datos del proyecto). Lo usan Sesiones y la Oficina (su pantalla de «Nueva sesión») |
| `src/components/runs/RoleAvatar.tsx` | Avatar de un agente: el mismo robot con un color por agente (`agentColors`: sacado del nombre, sin repetir dentro del equipo; tokens `--agent-1…12` de `globals.css`). Lo usan el equipo de la sesión (`TeamBoard`) y Armar equipo (`TeamEditor`) |
| `src/components/<área>/` | Componentes por pantalla: `runs` (sesión en vivo, consumo, cambios de modelo), `board` (Avance), `observability` (llamadas, lecturas), `memory`, `architect`, `team`, `teams`, `packs`, `code`, `home`, `welcome`… |
| `src/components/memory/` | Pantalla Memoria (`api/memory/brain`): `BrainGraph.tsx` (grafo de neuronas sin librería: SVG, fuerzas con resortes, brillo por uso; lo usan Cerebro, el área por dentro, Explorar y Galaxia), `ArchitectureView.tsx` (áreas como bloques sobre un plano, 3D o plano), `ExploreView.tsx` (árbol, archivo con impacto y su galaxia chica), `GalaxyView.tsx` (una definición por capas), `usePanZoom.ts` (rueda con tope por paso, mover el fondo y arrastrar nodos o bloques; el SVG se engancha con un ref de callback porque puede aparecer después de cargar), `ZoomControls.tsx` (+, −, encuadrar y pantalla completa: la del sistema sobre el contenedor `data-pantalla-completa` o, si el navegador no la deja, expandido sobre la ventana con `data-expandido`; `ALTO_GRAFICO` y `PANTALLA_COMPLETA`), `brain-shared.ts` (tipos y colores) |
| `src/lib/office/` | El juego de la **Oficina**, sin React (está solo en el panel): `engine.ts` (eventos de la sesión → agentes; la sala que crece con el equipo, las zonas, las paredes, la cocina, los caminos, lo pendiente), `draw.ts` (vista isométrica en canvas y qué hay en cada punto: el piso, las paredes y lo que cuelga de ellas con código; los muebles y las personas con el arte de Blender), `sprites.ts` (lo que comparten la sala y el edificio: cargar el arte, qué cuadro de una persona va, qué hace Vos, el Vos de esta PC), `people.ts` (las personas que se visten, ver abajo), `camera.ts` y `minimap.ts` (la cámara y el minimapa), `building.ts` y `building-draw.ts` (el **edificio**: un piso por oficina cuando el proyecto tiene varias; su arte, `art/blender/edificio.py` → `art/building.mjs` → `art/building-atlas-clara.ts`; su lienzo, `components/office/BuildingScene.tsx`; sus datos de verdad, `lib/hooks/use-project-building.ts`, lo mismo que lee Pisos), `source.ts` (lee la sesión: en vivo, repetir, demo), `stats.ts` (la observabilidad para las pantallas y el fin de nivel), `demo.ts` (las sesiones inventadas de la demo), `art/` (el arte, hecho en Blender con código y sin abrir su ventana: `art/blender/oficina_clara.py` los muebles, `persona.py` las personas, `edificio.py` el edificio y `robot.py` las piezas base que usan los tres; `light.mjs` y `building.mjs` arman los atlas `atlas-clara.ts` y `building-atlas-clara.ts`) y `test/` (`npm test` en `panel`). Detalle: [16 · La Oficina](16-oficina.md) |
| `src/components/office/` | Las pantallas de la Oficina: `OfficePage.tsx`, `OfficeCanvas.tsx`, `Loading.tsx`, `NewSession.tsx`, `NextSteps.tsx`, `Console.tsx`, `TaskBoard.tsx`, `Terminal.tsx`, `AgentCard.tsx`, `Cards.tsx` (el mazo de cartas de un agente y los logros), `AgentChat.tsx`, `Verification.tsx`, `ObservabilityPanel.tsx`, `LevelComplete.tsx`, `AgentAvatar.tsx` (el retrato de un agente: la persona vestida como en la oficina; también `VosAvatar`), `BuildingScene.tsx` (el lienzo del edificio), `OfficeMini.tsx` (la oficina de una sesión sola, para `/mini`), `OfficeFloating.tsx` (la ventanita al iniciar una sesión), `ViewInOffice.tsx` (el botón de la sesión), `holo.tsx` y `window.tsx`. Su ruta: `src/app/(app)/office/page.tsx` |
| `src/lib/floors.ts` | Leer de otra PC de la cuenta (un «piso»), solo `GET`, por opensoma (`window.studio.pisos`): `leerPiso`, `conProyecto`. Lo usa la Oficina |
| `src/components/floors/ProjectFloorsPage.tsx`, `src/lib/floors-project.ts`, `src/lib/fs/project-overview.ts` | La pantalla **Pisos** (`/floors`): este proyecto en todas las PCs de la cuenta y de la organización. `floorsOfProject` elige de cada PC el proyecto con la misma identidad compartida y suma; el resumen de esta PC sale de `/api/project/overview` (en un proceso aparte). Cada piso muestra de quién es, su versión de opensoma y sus herramientas listas, y los botones para **dirigir** una sesión de otra PC (aprobar, pedir cambios, detener, retomar) |
| `src/components/floors/Costs.tsx` | En Pisos: **Consumo del proyecto** (en tokens, con los dólares al lado donde alguna herramienta los informó; lo que usaron los frentes, sumando todas las PCs: por PC con su tope, por frente con el suyo y por herramienta; y la eficiencia: lo que cuesta un frente terminado, lo que se fue en repetir y cada herramienta en cada rol) |
| `src/components/floors/Pulse.tsx` | En Pisos: **Marcha del proyecto** (el avance contra la fecha objetivo, que se pone ahí; los frentes para mirar; los choques entre frentes; la salud de cada frente y la línea de tiempo de todas las PCs) |
| `src/components/floors/Closing.tsx` | En Pisos: **Cierre del proyecto** (con el proyecto a medias, «Resumen del proyecto hasta ahora»): en una hoja, cuánto duró, el tiempo trabajado y frenado, las sesiones, los tokens y lo que se fue en repetir, sumando todas las PCs; y por PC, por herramienta y por frente. «Copiar resumen» lo deja como texto. Sale de `summary` de `board/insight.mjs` |
| `src/components/floors/Help.tsx`, `src/app/api/shared-board/help/` | En Pisos: **Ayuda entre oficinas**: prenderla en esta PC, con qué equipo ayuda (automático o manual), lo que le falta para ayudar y las tareas prestadas. La PC libre toma sola lo que le prestan (`helpAlone` en `src/lib/fs/shared-board-fs.ts`). Ver [21](21-ayuda-entre-oficinas.md) |
| `src/components/floors/SettingSwitch.tsx` | El interruptor de un ajuste de esta PC en Pisos, a la vista (Prendida/Apagada y qué significa): el de la ayuda y el de contestar solo los pedidos entre oficinas |
| `src/components/floors/Requests.tsx` | En Pisos: **Pedidos entre oficinas**: pedirle algo a otra oficina (suelto, o para una consulta que frena a una sesión de esta PC), responder lo que te piden o dejarlo en espera de un frente, y ver en qué está lo que pediste |
| `src/lib/office/call-art.ts` | El **arte de la videollamada**: cada persona de frente, de los hombros para arriba, con auriculares, en sus tres animaciones (escucha, habla, saluda). Carga `art/atlas-llamada.ts` (lo arma `art/call.mjs` con lo que saca `art/blender/llamada.py`), viste la hoja con los colores elegidos (`callSheet`) y dice qué cuadro toca (`callFrame`). Solo en el panel: no se copia al celular |
| `src/lib/meet/` | **Meet**: la llamada entre dos oficinas por la línea directa entre las PCs. `state.ts` (qué pasa con la llamada y qué hay que mandar: puro, con `MeetWire`), `line.ts` (mandar y recibir por `window.studio.meet`) y `use-meet.ts` (lo une con el juego: la pantalla de la sala, Vos que va a sentarse; los tiempos de «nadie atendió») |
| `src/components/meet/MeetProvider.tsx` | Meet arriba de todas las pantallas (en el `layout` de la app): el aviso de **llamada entrante** (atender o cortar), el de «Llamando…» y la charla una vez atendida. `useMeetCall()` lo da a quien lo necesite (la Oficina le presta el juego con `bindWorld`) |
| `src/components/office/MeetChat.tsx` | La ventanita de una llamada de Meet: la cámara de la otra oficina, lo que se dicen (llega en el momento) y el campo para escribir o grabar un **mensaje de voz** (`useRecorder`: el micrófono, Opus, hasta 90 s, con un medidor de lo que capta: un mensaje mudo no se manda; se escuchan con un reproductor propio, `VoiceNote`) o mandar un **archivo** con el clip (documentos conocidos, hasta 4 MB, en pedazos; el que llega se guarda con su botón, `FileNote`). El botón Cortar la termina. Los mensajes tuyos van a la derecha en azul y los de la otra oficina a la izquierda, con su inicial y su color; muestra si la otra oficina **está escribiendo** (un globo con renglones que se llenan) o **grabando** (un micrófono con su onda). Se estira arrastrando su esquina (el tamaño queda recordado), se maximiza y se minimiza a una pastilla (`MeetPill`, que late y cuenta los mensajes sin ver); al llegar un mensaje, el borde hace un destello |
| `src/components/office/DemoMeetChat.tsx` | La misma ventanita de Meet en la **demo** de la Oficina, con la llamada que trae la demo: nada sale de la PC; la otra oficina «contesta» sola para que se vea todo (se pone a escribir y llega su mensaje; cada tanto graba y llega un mensaje de voz con un sonido inventado) |
| `src/app/api/meet/answer/route.ts` | `GET` si esta oficina contesta sola · `POST { text, history }` la respuesta del Vos a lo que le preguntan en una llamada (`board/meet-answer.mjs`, con `engineCall`). Lo pide solo la pantalla de esta PC |
| `src/components/office/StartCall.tsx` | En la Oficina: **la pantallita de inicio de una videollamada**, en la oficina que llama. Se abre con el botón «Videollamada» (en inglés, «Meet») de la barra del juego: tu cámara (tu Vos) y a quién llamás (las otras oficinas del proyecto, con su color y si están sin conexión); no se escribe nada para llamar. **Llamar** crea el pedido para esa oficina (`ask` del tablero) y pasa a «Llamando a …», que dura hasta que la otra oficina **atiende de verdad** (su mensaje `accepted` en la charla del pedido; hasta 45 s, `RING_OUT_MS`: si no, «no atendió» y el pedido sigue abierto). Recién atendida se puede escribir. Mientras llama se ve, con la cámara de la otra oficina y el botón rojo para cortar (`hangUpCall` + retira el pedido). Cuando atienden se cierra y sigue la charla (`CallChat`). En la demo la llamada pasa en el juego (`setVisit`), con las oficinas de la demo |
| `src/components/office/IncomingCall.tsx` | En la Oficina: **el aviso de llamada entrante**. Cuando el Vos de otra oficina te escribe (un pedido para esta PC), aparece arriba del juego con su cámara (su Vos, vestido como lo vistieron allá), su nombre, de qué se trata y dos botones: **Atender** (`acceptCall`: empieza la llamada en la sala y se abre la charla) y **Cortar** (`declineCall`: se corta, a la otra oficina le llega en la charla del pedido un mensaje `busy` —«ahora no puedo atender: intentá más tarde»— y el pedido queda esperando). Y al revés: si la otra oficina corta una llamada tuya, el juego la corta (`callBusy`) y avisa «no pudo atender: intentá más tarde». Sin respuesta en 25 s (`RING_IN_MS`) queda como perdida y avisa. Mientras está en pantalla el juego espera a la persona (`askOnCalls`); en una pantalla sin el aviso (el celular) la llamada se atiende sola. También en la demo |
| `src/components/office/CallChat.tsx` | En la Oficina: **la ventanita de la videollamada con otra oficina** mientras un pedido entre ellas está abierto: el pedido, los mensajes de ida y vuelta (`say` del tablero del proyecto) y, si te lo piden a vos, la respuesta |
| `src/components/office/OfficeAsk.tsx` | En la Oficina: **pedirle algo a otra oficina desde el juego** (a la que se está mirando, o a la que se elija), como una charla con lo que se pidieron y en qué quedó. El recorrido de la entrega en el edificio está en `lib/office/building.ts` (`Delivery`, `deliveryPose`) y lo dibuja `building-draw.ts` |
| `src/components/floors/Organization.tsx` | En Pisos: **la organización** (crearla, sumar personas por su email con su permiso, cambiarlo, quitarlas). Habla con opensoma (`window.studio.organizacion`), que le pregunta al puente |
| `src/components/project/OpensomaRepo.tsx`, `src/lib/fs/opensoma-repo-fs.ts`, `src/app/api/project/repo/` | En Configuración: a qué **repositorio de opensoma** está conectado el proyecto (elegirlo, como proyecto nuevo o como uno que ya anotó otra PC, y desconectarlo). No está en la lista del celular ni de otra PC. Ver [22](22-repositorios-de-opensoma.md) |
| `src/components/floors/Audit.tsx`, `src/app/api/audit/` | En Pisos: la **auditoría** (quién hizo qué, con filtro por origen y descarga como planilla) |
| `src/lib/floor-names.ts` | Cómo se **nombra una PC** en las pantallas: por su equipo por defecto, para leer («Backend Java (DESKTOP-…)»). Pisos y la Oficina anotan el equipo de cada PC (`rememberFloorTeams`) y cualquier texto lo usa (`floorLabel`, `teamTitle`). También **el color de cada oficina** (`rememberFloorColors`, `floorHue`, `floorColor`, `vosOf`): el traje de su Vos en la Oficina y en el edificio, su cartel y su punto en Pisos |
| `src/lib/floor-news.ts` | Los avisos entre PCs de que algo cambió (el tablero): avisar y escuchar, por `window.studio.pisos` |
| `src/lib/who.ts` | Quién hace un pedido al panel (ventana o celular, cuenta, PC), desde los encabezados que pone opensoma. Se guarda con cada acción sobre una sesión (`notePerson` → `recordPersonAction` del motor) |
| `src/lib/project-task-order.ts` | La orden de una sesión lanzada desde una tarea del tablero del proyecto cuando la persona no escribe nada (la tarea, qué entrega, en qué se apoya, sus contratos): la usan «Nueva sesión» y la carpeta del frente en el edificio de la Oficina |
| `src/components/floors/Building.tsx`, `src/lib/floors-building.ts` | El **edificio** de Pisos: el proyecto en corte, un piso por PC con los agentes de su equipo (los que trabajan, los que descansan; cada uno con su retrato, `AgentAvatar`), su sesión y su tarea del proyecto. `floors-building.ts` arma qué muestra cada piso (sin React, con su prueba) |
| `src/lib/craft.ts` | **Qué equipo puede hacer un ítem**, según el oficio que pide: compara las palabras del oficio con el nombre, la descripción y los roles de cada equipo instalado (`teamsForCraft`, `teamForCraft`), sin IA. Lo usan Pisos (el ítem abierto) y «Nueva sesión» (arranca con ese equipo elegido). Su prueba: `src/lib/test/craft.test.mjs` |
| `src/components/floors/RepoHint.tsx` | El aviso de arriba del backlog cuando la PC tiene un repositorio de opensoma conectado y el proyecto **todavía comparte por el repositorio del código**, con el botón que lo pasa |
| `src/lib/plan-repeats.ts` | Si una **propuesta para el backlog repite** lo que el backlog ya tiene (dos PCs que planificaron el mismo pedido): qué ítems propuestos ya están, por título o por el código con el que empiezan. Lo usa la propuesta de `SharedBoard.tsx` para avisar antes de sumar |
| `src/lib/floors-quota.ts` | El **cupo de cada oficina** en Pisos: qué PC tiene qué herramienta sin cupo y a cuáles conviene pasarles un frente frenado (en línea, que informan su cupo y con esa herramienta disponible) |
| `src/components/floors/Sprint.tsx`, `src/components/floors/Retro.tsx`, `src/app/api/shared-board/sprint/` | En Pisos: la sección **Sprint N** (el objetivo, qué pasa con cada ítem si se cierra ahora, el botón **Cerrar el sprint**, cómo salió la última integración y los sprints cerrados) y la **retro** de cada sprint cerrado (los hechos, las acciones para aceptar o descartar, y lo que propone el equipo Scrum). Su API no está en la lista de lo que puede pedir el celular ni otra PC |
| `src/app/api/shared-board/integration/`, `src/app/api/shared-board/plan/` | La API de la integración (la usa el cierre de sprint) y la de la propuesta del backlog que deja el equipo Scrum (o la de frentes de un director) |
| `messages/texts/en/sprints.json` | El inglés de los textos del backlog, los sprints y la retro |
| `src/components/floors/SharedBoard.tsx`, `src/lib/fs/shared-board-fs.ts`, `src/app/api/shared-board/` | La sección **El trabajo del proyecto** de Pisos: el tablero compartido entre PCs, con lo que quedó sin subir, los avisos de lo que no entró, el tope y el gasto de cada frente y pasar a otra PC uno que se quedó sin cupo. Lee y cambia por `engineCall` (habla con el repositorio remoto). Cada tarea es una tarjeta corta (`TaskRow`: número, título, dos renglones y sus etiquetas, `TaskChips`); al tocarla se abre entera en una ventana, con las mismas acciones |
| `src/components/office/ViewInOffice.tsx`, `OfficeFloating.tsx` | Lo que el resto del panel usa de la Oficina: el botón de la sesión y la ventanita al iniciar una (el menú y el título de la barra la nombran directo, como a cualquier pantalla) `OfficeMini.tsx` con la pantalla `src/app/mini/page.tsx` (`/mini?run=<id>`, fuera de `(app)`: sin el marco del panel) es la oficina de una sesión sola y sin nada para tocar: la enmarca el inicio de opensoma en su ventanita. |
| `src/lib/hooks/use-office.ts`, `office-preferences.ts` | La Oficina para React (lee la sesión con `fetch`) y «Abrir sola al iniciar una sesión» |
| `src/lib/hooks/office-style.ts` | El aspecto de cada agente de la Oficina, guardado en el proyecto (`useOfficeLooks`, `/api/office/looks`) |
| `src/lib/office/people.ts`, `art/atlas-clara.ts`, `art/light.mjs`, `art/blender/persona.py`, `art/blender/oficina_clara.py` | La **sala de la Oficina**: las personas que se visten (`Look`, `defaultLook`, `resolveLook`, `recolor`, `personSheet`, `person`) y sus muebles (`lightPiece`); el atlas generado por `light.mjs` con lo que sacan de Blender `persona.py` (el maniquí por piezas, con colores marcadores) y `oficina_clara.py` (el escritorio con sus monitores, la silla, el archivador, la biblioteca, las plantas, la cocina, la sala de reuniones, la aspiradora y el dron) |
| `src/components/office/LookEditor.tsx` | **Vestir al equipo**: elegir género, ropa, peinado y colores de cada agente, con la persona animada en cuatro poses (a su tamaño real, sin estirar el arte: estirado se veía borroso; sobre el fondo de la pantalla). Exporta sus partes para la ventana de un agente en Equipos: `Preview`, `LookFields`, `LookButtons`, `randomLook` y `AgentFigure` (la persona de cuerpo entero de las tarjetas) |
| `src/components/teams/AgentDialog.tsx` | En **Equipos**, la ventana **Editar agente**: a la izquierda su apariencia en la oficina (lo de `LookEditor`) y a la derecha todo lo del agente (`RoleFields`, la misma ficha de Armar equipo). Las **Instrucciones** son un solo campo, del agente (sin agente base: `draftFromEditor` le copia las de su agente del pack a un rol que todavía lo usa, y `fromPack` a uno nuevo que parte de un agente del pack). Guarda el equipo (`saveTeam`) y el aspecto (`/api/office/looks`) al tocar Guardar; si le cambiás el nombre, el aspecto va con él. Con `NEW_AGENT` es **Nuevo agente**: arriba la etapa y de qué agente de los packs parte (`roleFromPreset`), y se suma al equipo al guardar |
| `src/components/teams/TeamsPage.tsx`, `ManualView.tsx` (el manual de uso de un equipo), `NewTeamDialog.tsx`, `TeamKnowledge.tsx`, `TeamItemDialog.tsx`, `src/lib/md-doc.ts`, `src/app/api/team/library/` | **Equipos**, todo en una pantalla (no hay sección «Proyecto» ni pantallas de packs o plantillas: `/packs` y `/templates` llevan a `/teams`). `TeamsPage`: **Equipos instalados** (cuál es el por defecto y **Usar por defecto**: `teamAction("default")`), **Nuevo equipo** (`NewTeamDialog`: de cero, copia de otro —`createTeam` en `src/lib/fs/teams-fs.ts`— o con IA) e **Importar equipo** (lo que trae el archivo se instala solo), los agentes del equipo por defecto y `TeamKnowledge`: los bloques **Skills**, **Reglas** y **Plantillas** con quién usa cada cosa. `TeamItemDialog`: la ventana de una skill, regla o plantilla (su contenido y qué agentes la usan; guarda el contenido con `/api/team/library` —`readLibraryItem`/`saveLibraryItem`/`deleteLibraryItem` de `team-fs.ts`, que también actualizan la copia del pack que se exporta— o `/api/templates`, y las listas de los agentes con `saveTeam`). `TeamIntegrations.tsx` (en la misma carpeta): el bloque **Integraciones** del equipo —una tarjeta por integración de `mcp:` con su estado (login de `/api/tools` o claves cargadas) y qué agentes la usan; su ventana marca quién la usa o la saca, y «Nueva integración» la suma desde el catálogo (`getToolsCatalog`); todo se guarda con `saveTeam`, y conectar sigue en Configuración → Integraciones—. `md-doc.ts`: el encabezado y el texto de un archivo, y el nombre con el que se guarda algo (`slug`). Por dentro un equipo importado sigue llegando como pack (`src/components/packs/ImportPackDialog.tsx`, `src/lib/fs/packs-fs.ts`): la palabra no se muestra |
| `src/app/api/office/looks/route.ts` | `GET` el aspecto de cada rol · `POST { role, look }` lo guarda (con `null`, lo olvida) |
| `src/components/observability/` | Pantalla Observabilidad: `ObservabilityPage.tsx` (consumo, gráficos, tablas, llamadas, lecturas, salidas gigantes), `PerformanceSection.tsx` (**Rendimiento**: por tarea terminada, etapa, retrabajo, herramienta y rol) y `trend-parts.tsx` (tendencia por semana y cuánto cambió cada número frente al período anterior) |
| `src/components/consoles/` | Pantalla Consolas: la consola nativa de una herramienta, sola, como el agente de un rol o para entrar a una integración |
| `src/components/shortcuts/` | Atajos de teclado: paleta de comandos (`CommandPalette.tsx`) y ayuda de atajos |
| `src/components/ui/` | Componentes base (botones, diálogos, tablas, `pager.tsx` — paginador compartido y `usePaged` para paginar en el navegador) Sus variantes y animaciones de Tailwind están en `src/app/shadcn-tailwind.css`, copiado del paquete `shadcn` (MIT): el paquete no es una dependencia del panel (es el programa para sumar componentes y arrastraba más de 200 paquetes con fallas conocidas que el panel no usa); para sumar un componente, `npx shadcn add …`. |
| `AGENTS.md` | Reglas del panel (leelo antes de tocarlo) |

## `desktop/` — escritorio (Electron)

| Archivo | Qué hace |
|---------|----------|
| `main.cjs` | Proceso principal: ventana, proyectos, levanta el panel, IPC, avisos, conexión con el celular |
| `preload.cjs` | Lo que las pantallas locales pueden pedirle a la app (`window.studio`) |
| `ui/home.html`, `ui/loading.html`, `ui/studio.css`, `ui/tools/` | Pantalla de inicio (y la de carga; los logos de las herramientas): **tablero de todos los proyectos** (consumo con cuánto cambió, **lo que necesita tu atención**, **uso de los planes** con su proyección, **eficiencia por proyecto**, herramientas con su cuenta, sesiones en curso) **otros pisos** (las otras PCs de la cuenta y sus sesiones) y **Vincular celular…** (QR sin abrir un proyecto) También **la ventanita de la Oficina** (`oficinaMini`): con una sesión trabajando en un proyecto reciente, un marco abajo a la derecha con su pantalla `/mini`. La dirección la da opensoma (`studio:oficina-mini`, solo desde el inicio y para un proyecto de la lista de recientes), que levanta el panel de ese proyecto en segundo plano (`project-panels.cjs`, el mismo del celular); el inicio se lo vuelve a pedir cada 4 minutos para que no lo apague. Va fuera de las tarjetas, que se rearman cada 15 s (un marco que se mueve se recarga), y la política de contenido del inicio solo deja enmarcar `http://127.0.0.1`. |
| `ui/home/` (no está en git), `../panel/src/home/`, `../panel/scripts/build-home.mjs` | El inicio, hecho con lo del panel y armado como página propia. En `panel/src/home/`: `Guard.tsx` (si una pantalla falla al dibujarse, muestra qué falló y un botón para volver a cargar, en vez de dejar la ventana en blanco), `main.tsx` (la entrada), `Home.tsx` (la pantalla: qué carga y cada cuánto), `Header.tsx` (abrir, celular, repositorio, tema, idioma), `Dashboard.tsx` (filtros, indicadores, lo que necesita tu atención, pisos, planes, herramientas), `Charts.tsx` y `Stats.tsx` (gráficos y tablas), `Projects.tsx`, `Agents.tsx` (herramientas de IA y la de por defecto), `OfficeMini.tsx`, `PhoneDialog.tsx`, `ReposDialog.tsx`, `ui.tsx` (las piezas chicas, los avisos de color y la pregunta), `data.ts` (las cuentas del tablero, sin React), `format.ts` (números y fechas), `studio.ts` (los tipos de `window.studio`), `home.css`. `build-home.mjs` lo arma en `desktop/ui/home/` (`buildHome`, `homeIsStale`) |
| `lib/server.cjs` | El panel corriendo para un proyecto (puerto libre, versión nueva sin cortar) |
| `lib/links.cjs` | Qué direcciones son de confianza para la ventana: el panel por su origen exacto (`sameOrigin`), qué enlaces se abren afuera (`opensOutside`: solo web y correo) y las pantallas propias (`isOwnScreen`) |
| `lib/agents.mjs`, `lib/agents.cjs` | Consultas lentas del inicio (herramientas, cuentas, resumen de proyectos, uso de los planes) en otro proceso; `cachedQuery` las recuerda (también en disco) |
| `lib/mobile.cjs` | Conexión con el puente: la lista cerrada de lo que puede pedir el celular (`allowed()`) y la de otra PC, más corta y según el permiso de quien pide (`allowedRemote()`); las otras PCs de la cuenta y de la organización (`floors`, `floorRequest`); la organización; los avisos de que algo cambió (`announce`, `onNews`); y el cifrado de punta a punta de cada pedido (claves fijas por dispositivo, sin texto plano para quien tiene clave, sin pedidos repetidos) |
| `lib/mobile-identity.cjs` | La identidad de la PC ante el puente (`movil.json`: id y secreto cifrado). Si el secreto no se puede descifrar (Linux, otro llavero), guarda el archivo aparte y arranca con una identidad nueva en vez de quedar sin conectar |
| `lib/live-runs.cjs` | Las sesiones que **siguen trabajando al cerrar opensoma** (`liveRuns`) y cómo se detienen (`stopRuns`): el aviso al salir, para que la carpeta del proyecto no quede en uso sin que la persona lo sepa |
| `lib/quota.cjs` | Las herramientas de esta PC que están **sin cupo** ahora y hasta cuándo (lee `limits.json`, el que anota el motor): va con el estado de la PC (`salud.sinCupo`) para las otras PCs y el celular |
| `lib/shell-path.cjs` | macOS y Linux: suma al PATH de opensoma el de la terminal del usuario (nvm, `~/.local/bin`…), que una app abierta desde el menú no trae; sin eso no ve Node ni lo instalado con `npm install -g` (Codex, OpenCode…) |
| `lib/e2e.cjs` | El **cifrado de punta a punta** con el celular y las otras PCs: par de claves, cifrar y abrir, la firma con el secreto del código QR y el código de seguridad de un vínculo. El mismo formato que `mobile/app/src/lib/e2e.ts` |
| `lib/project-panels.cjs` | Paneles en segundo plano para que el celular vea cualquier proyecto |
| `lib/projects.cjs`, `lib/new-project.cjs` | Proyectos recientes; proyectos nuevos pedidos desde el celular |
| `lib/run-watch.cjs` | Vigila las sesiones y decide qué avisar en el escritorio |
| `lib/app-identity.cjs` | Cómo se presenta opensoma en los avisos de Windows cuando se abre desde el código: anota su nombre y su ícono para esta cuenta (sin eso los avisos decían «Electron»). Instalada no hace falta: lo deja el instalador |
| `lib/board-watch.cjs` | Los avisos de los **pedidos entre oficinas** que no van por una sesión: otra oficina le pide algo a esta PC, o respondieron (o dejaron en espera) un pedido suelto. Recibe el tablero que `main.cjs` le pide al panel cada minuto (`watchBoard`) |
| `lib/terminals.cjs` | Terminales (node-pty) para tomar el control de un paso |
| `lib/dictation.cjs` | Dictado por voz |
| `lib/i18n.cjs`, `ui/i18n.js`, `ui/locales/en.json` | El idioma de opensoma por fuera del panel: el traductor `tr("texto en castellano")` (menú, avisos y cargando) y el diccionario inglés. El inicio usa el del panel (`panel/messages/texts/en/home.json`) |
| `scripts/stage.cjs` | Compila el panel en modo «standalone» y arma `build/opensoma` para los instaladores (`npm run dist` en Windows, `npm run dist:linux` en Linux), con solo los archivos de `node_modules` que el panel usa al correr; al final arranca ese panel y le pide cada pantalla. `SKILLFORGE_DIST` cambia la carpeta donde compila (por defecto `panel/.next-instalador`) |
| `resources/icon.png`, `resources/icon.ico` | El ícono de la app (Linux y Windows), generados por `assets/brand/generate.mjs` |
| `test/` | Pruebas de opensoma (`npm test` en `desktop/`) |
| `package.json` (`build`) | La configuración de los instaladores: Windows (`npm run dist`, NSIS) y Linux (`npm run dist:linux`, `.deb` y `.AppImage`; se arma en Linux) |

## `mobile/` — celular

| Ruta | Qué hay |
|------|---------|
| `app/src/app/_layout.tsx` | Raíz: sesión, avisos de todas las PCs vinculadas (tocar uno pasa a esa PC), navegación protegida (sin vincular o sumando una PC → `link`) |
| `app/src/app/(tabs)/` | Pestañas (`_layout.tsx`, con la barra flotante): `index` (**inicio con el tablero de proyectos**, igual al de opensoma), `new` (orden, especificación, equipo y de qué sesión parte), `questions`, `more` |
| `app/src/app/` | Pantallas (cada archivo es su dirección): `sessions`, `run/[id]` (sesión en vivo, aprobar/retomar), `run/agent`, `consumption/` (consumo del proyecto o de una sesión: lo mismo que Observabilidad en la PC, en cuatro pestañas), `tools` (soportadas e instaladas, con logos), `architect/`, `task/[task]`, `integrations`, `link` (QR o cuenta; también para sumar otra PC), `floors` (**Pisos**: un piso por PC vinculada que tiene el proyecto y el tablero del proyecto en la planta baja; con dos o más PCs, el botón que lleva a Meet) |
| `app/src/app/meet/` | **Meet**: llamar desde el celular al Vos de cada PC vinculada, por la misma línea directa que usan las PCs. `index.tsx` (arriba, **Te necesitan**: las consultas de tus agentes sin responder y lo que otra oficina te pidió; abajo, **Tus PCs**, con su color y si están conectadas) y `[office].tsx` (la llamada: llama al abrirse, y una vez atendida se escribe en globos, con preguntas de un toque y el micrófono para dictar; **Cortar** o salir la termina) |
| `app/src/components/` | `charts.tsx` (gráficos sin librería), `ui.tsx`, `tab-bar.tsx` (barra de pestañas con el botón central de nueva orden), `pc-picker.tsx` (las PCs vinculadas: las fichas del encabezado, que cambian de PC con un toque, y la hoja para vincular o desvincular), `consumption-sections.tsx` (las partes de Consumo: desglose, rendimiento, lecturas, salidas gigantes y cada llamada con su detalle; listas con paginador), `project-picker.tsx`, `role-card.tsx` (agente de la sesión), `question-card.tsx` (responder una consulta), `exchanges.tsx` (devoluciones y preguntas entre agentes), `events.ts` (la actividad de la sesión en palabras simples), `proposal-status.ts` (estados del arquitecto), `attachments.tsx`, `voice.tsx` (dictado), `task-detail.tsx` (detalle de una tarea: la pantalla `task/`), `new-run-form.tsx` (la orden nueva: la pestaña Nueva) |
| `app/src/lib/` | `api.ts` (pedidos por el puente, cifrados de punta a punta si el vínculo tiene claves), `e2e.ts` (el cifrado: el mismo formato que `desktop/lib/e2e.cjs`, sin nada de React Native), `account.ts` (cuenta: email y código), `dashboard.ts` (cuentas del inicio), `floors.ts` (la cuenta de la pantalla Pisos: qué proyecto es el mismo en cada PC y qué muestra cada piso), `office-colors.ts` (el color de cada oficina, el mismo que en las PCs: su punto en Pisos y su círculo en Meet; lleva su copia de `officeHues` y `hueRgb`, con los mismos valores que `panel/src/lib/office/building.ts`; lee las PCs vinculadas con `loadFloorSources`), `types.ts`, `push.ts` (avisos), `notification-tap.ts` (tocar un aviso; `.web.ts` sin avisos), `expo-go.ts` (en Expo Go no hay avisos), `session.tsx` (varias PCs vinculadas y cuál se mira; les pone claves a los vínculos de antes), `link.ts` (vínculos guardados cifrados, con sus claves), `use-poll.ts` (refresco solo con la pantalla a la vista; vuelve a leer al cambiar de PC o proyecto), `roles.ts` (cómo le va a cada rol en la sesión, como el tablero del panel), `attachments.ts` |
| `app/src/lib/meet.ts` | La línea de Meet desde el celular: `sendMeet` (`POST /api/meet`), `takeMeet` (`GET /api/meet`: pasa a buscar lo que la PC le dejó dicho), `meetApply` (función pura: qué pasa con la charla con lo que llegó), `newCallId` y `waitingForMe` (lo que otra oficina te pidió por el tablero) |
| `app/src/lib/use-floors.ts` | El proyecto en todas las PCs vinculadas, listo para mostrar (los pisos y el tablero que comparten, con los pedidos entre oficinas); lo usan Pisos y Meet |
| `app/src/constants/` | `theme.ts`, `tool-catalog.ts` y `tool-icons.ts` (generados por `mobile/app/assets/tools/generate.mjs`, desde `mobile/app`: los logos y la lista de herramientas del catálogo del motor), `integration-icons.ts` (generado por `assets/integrations/generate.mjs`) |
| `app/assets/tools/generate.mjs` | Genera los logos de las herramientas para la app y `src/constants/tool-icons.ts` y `tool-catalog.ts` a partir del catálogo del motor |
| `app/AGENTS.md` | Reglas de la app (leelo antes de tocarla) |
| `bridge/src/index.js`, `account.js` | Worker de Cloudflare: conecta celular y opensoma por WebSocket (con hibernación, para no gastar el cupo gratis); cuentas con email y código; **organizaciones** (varias cuentas, cada miembro con su permiso); los avisos entre PCs de que algo cambió; y el paso de pedidos cifrados de punta a punta, repartiendo solo las claves públicas |
| `bridge/test/` | Pruebas del puente con el simulador de Cloudflare (`npm test` en `mobile/bridge/`) |

## `engine/pack/` — framework

`PACK.json` y `templates/` (`project.yaml.example`, `AGENTS.template.md`, `opencode.example.json`,
`agent-bindings.example.json`): lo que se copia al proyecto al prepararlo (`src/runner/init.mjs`). Los agentes, skills, reglas y equipos
llegan con los packs de entrenamiento ([05](05-biblioteca-packs-skills.md)).

## `engine/test/` — pruebas del motor

Un archivo por área: `failover` (respaldo y rescate), `architect` (arquitecto, ensayo, packs), `pack-layout` (dónde va
cada cosa de un pack y la mudanza de `packs/`), `mapa`, `memory` y `memory-shared` (memoria del proyecto y
compartida), `impact`, `reads`, `accounts`, `catalog`, `team`, `board`, `shared-board`, `board-plan`, `board-insight`,
`relay`, `integrate`, `audit`, `shared-project`, `projects-overview`, `mcp-npx`, `modules-load` (que cargue cada
módulo del motor)… `npm test` en `engine/` las
corre todas (y `npm test` en la raíz, también las de opensoma y la Oficina: tienen que pasar antes de commitear).

## Dónde tocar para…

| Para… | Mirá |
|-------|------|
| Sumar una herramienta de IA | `engine/src/tools/catalog.mjs` (+ [04](04-adaptadores-de-herramientas.md) si necesita adaptador propio) |
| Cambiar qué recibe un agente en cada paso | `engine/src/run/prompts.mjs` |
| Cambiar cómo se recupera el motor de una falla | `engine/src/run/engine.mjs` (`step`, `rescue`) y `engine/src/run/limits.mjs` |
| Una herramienta MCP nueva para los agentes | `engine/src/board/mcp-server.mjs` |
| Una pantalla del panel | `panel/src/app/(app)/<ruta>/`, `components/<área>/`, `lib/fs/<área>-fs.ts`, `app/api/<área>/` |
| Algo de la pantalla de inicio de opensoma | `panel/src/home/` (se arma en `desktop/ui/home/`; `desktop/ui/home.html` solo la carga) + `engine/src/run/projects-overview.mjs` + `desktop/lib/agents.mjs` |
| Un texto de la interfaz o su traducción | Panel: `tr("…")` y `panel/messages/texts/en/` (el menú, los títulos y Configuración: `panel/messages/es.json` y `en.json`); el inicio de opensoma: `tr("…")` y `panel/messages/texts/en/home.json`; el menú y los avisos de opensoma: `tr("…")` y `desktop/ui/locales/en.json` |
| Que el celular pueda pedir algo nuevo | `desktop/lib/mobile.cjs` (`allowed()` + su prueba) |
| Que otra PC pueda pedir algo nuevo | `desktop/lib/mobile.cjs` (`allowedRemote()`, con el permiso que pide + su prueba) |
| Mejorar las propuestas de Armar con IA | `engine/src/architect/instructions.md` (el método) y `engine/src/architect/skills/` (cómo se hace cada paso); lo que opensoma le devuelve, en `validateProposal` de `index.mjs` |
| Algo que la app lanza en otro proceso (sesiones, arquitecto) | `engine/src/runner/` y quién lo lanza en el panel (`panel/src/lib/fs/runs-fs.ts`) |
