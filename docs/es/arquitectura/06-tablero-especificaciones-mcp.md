# 06 · Tablero, especificaciones, consultas y MCP

## Tablero ([`src/board/store.mjs`](../../../engine/src/board/store.mjs))

Una tarea por archivo legible: `.opensoma/board/tasks/TASK-N.md` (datos en el encabezado YAML; descripción y notas
en el cuerpo). Estados `todo`, `doing`, `done`; los nombres que se muestran salen de `.opensoma/board/board.yaml`.

- Varios agentes escriben a la vez: los números se reservan con un candado y cada archivo se reemplaza entero.
- Formato del cuerpo: `## Descripción` … `## Notas` (siempre la última). La descripción puede traer sus propios títulos
  (`## Objetivo`, `## Alcance`…): se lee hasta la **última** `## Notas`, nunca hasta el primer `## `.
- El motor lo usa directo (`src/run/board.mjs`); los agentes, por MCP.
- `import-backlog.mjs` trae un tablero de Backlog.md (proyectos que venían de esa herramienta).

## Especificaciones ([`src/specs/store.mjs`](../../../engine/src/specs/store.mjs))

Lo que el equipo tiene que construir o resolver: `specs/<área>/<nombre>.md` en el proyecto (a la vista y versionado
con el trabajo). opensoma maneja el encabezado (título, estado, fuente); el contenido lo define el pack.
Estados `borrador` (lo escribe el equipo) y `aprobada` (la aprobó una persona). `import-openspec.mjs` importa de
OpenSpec. Una sesión arranca desde una spec, un link de Notion, una URL, texto o uno o varios archivos (Nueva sesión →
Especificación; el ejecutor interno lo recibe en `OPENSOMA_RUN_SPEC` o con `--spec`, que se puede repetir). Una especificación por archivos guarda
las rutas una por línea (`{ kind: "file", value }`): `specFiles` / `specInline` (`src/run/prompts.mjs`) las separan, y
el prompt le pide al equipo leerlas todas antes de planificar (el pedido y el material pueden estar en archivos distintos).

## Servidor MCP del tablero (`opensoma mcp`)

[`src/board/mcp-server.mjs`](../../../engine/src/board/mcp-server.mjs) — JSON-RPC por stdio (stdout solo protocolo, nada de
banners). Herramientas: `task_create`, `task_list`, `task_view`, `task_edit`, `spec_list`, `spec_read`,
`spec_write`, las del mapa del proyecto (`mapa`, `buscar`, `simbolos`, `donde_se_usa`) y las de la memoria
(`recordar`, `memoria`). `--root <proyecto>` apunta
al tablero principal aunque el agente trabaje en un worktree.

## Mapa del proyecto ([`src/map/index.mjs`](../../../engine/src/map/index.mjs))

Para que los agentes se ubiquen sin listar carpetas ni abrir archivos enteros (lo que más contexto gasta y se repite
en cada paso: la observabilidad lo mide en **Lecturas de archivos**, `src/run/reads.mjs`).

- Índice en `.opensoma/mapa.json`: por archivo, tamaño, líneas, tipo (código, documento, configuración) y lo que
  define con su línea — funciones, clases y métodos (TS/JS, Vue, Svelte, Python, Java, Kotlin, Scala, C#, Go, Rust,
  PHP, Ruby, Swift, Dart, C/C++, SQL, scripts de shell, Terraform), títulos de Markdown (sin lo que está dentro de
  bloques de código), claves de YAML y secciones de TOML. Una expresión por línea, sin parser: alcanza para ubicarse.
- Archivos: los de `git ls-files -co --exclude-standard` (respeta `.gitignore`); sin git, recorriendo la carpeta.
  Nunca dependencias, compilados, cachés ni la configuración de las herramientas de IA. git se lanza directo (es un
  `.exe`): por `cmd.exe` Windows le cambia los argumentos.
- Se actualiza en cada consulta y solo relee lo que cambió (tamaño y fecha): ve lo que acaba de escribir el equipo.
- El protocolo de equipo (`render.mjs`) les pide a todos los roles usar el mapa antes de explorar y no releer.

### Qué toca un cambio ([`src/map/impact.mjs`](../../../engine/src/map/impact.mjs))

Cada paso de una tarea que ya tiene cambios (el revisor, el tester, el dev que vuelve con cambios pedidos) recibe
**«Qué toca este cambio»** (`engine.mjs` → `impactOf`, `prompts.mjs` → `taskPrompt`): con el diff de la tarea y el mapa,

- qué definiciones cambiaron (la que contiene cada línea cambiada; en un archivo nuevo, todas);
- quién las usa, agrupado por archivo (`UserService.java:54,71`), **solo en la misma familia de lenguajes** (un nombre
  de Java no se busca en un `.ts` que se llama igual) y sin documentos;
- las pruebas relacionadas: las que cambiaron, las que usan lo cambiado y las que se llaman como el archivo
  (`UserService` → `UserServiceTest`). Van siempre, aunque el cambio sea grande.

Hasta ~4.000 caracteres al calcularlo y 2.500 en la indicación (va en cada vuelta del agente); si no se puede
calcular, el paso sigue sin el bloque. En un cambio real de Meridian (17 archivos del auth-service) tarda ~0,4 s.
Quien recibe cambios ajenos (revisor, tester) recibe además **«Cómo trabajar sin gastar de más»**: empezar por los
cambios y el impacto, abrir archivos por rango de líneas y usar `buscar`/`simbolos`/`donde_se_usa`/`mapa` sin listarlas.

**La fuente se lee una vez** (`prompts.mjs` → `specBlock(spec, role, run)` + `specsWrittenInRun`): si la sesión
viene de Notion o de una URL y ya hay archivos en `specs/<área>/` (no en `specs/fuentes/`, donde van las fuentes
crudas) escritos desde que arrancó (`run.createdAt`), el bloque de la especificación nombra esos archivos y pide volver a la fuente solo por un dato
que falte: a la página puntual que lo tiene (la de la fuente, o una que `specs/` enlaza, como la ficha de un ítem del
backlog, sin pedir permiso), nunca al árbol entero de subpáginas. Antes cada rol recibía "leela completa (incluidas las subpáginas)": en H5 de
wa-banking-channel el tech lead y las consultas de los devs la volvían a bajar entera.

**Índice de la especificación** (`prompts.mjs` → `specIndexBlock`): si la tarea nombra archivos `specs/…/*.md`, la
indicación trae sus títulos con el rango de líneas (y los de la `spec.md` de esa área), para leer solo la sección que
toca. Va en los pasos de tarea y en los de cierre con tarea. En wa-banking-channel, `spec.md` se releía entera 21 veces
por sesión; el índice de sus dos archivos (32 KB) pesa ~1,7 KB.

Con solo el índice, los agentes seguían abriendo el archivo entero (16 de 95 lecturas fueron por rango). Por eso, si la
tarea **nombra una sección** (por su título, sin "Requisito:", o como "sección <palabra>"), esa sección va **entera** en
la indicación ("Lo que nombra tu tarea", hasta 3 secciones, 2.500 caracteres cada una y 6.000 en total; si se corta,
dice en qué líneas sigue). No cuentan las rutas de los archivos
(`specs/usuarios/…` no nombra la sección "Usuarios"), los títulos de nivel 1 (son el documento entero) ni los de menos
de 6 letras.

## Lo que cada agente sabe sobre gastar menos (`src/team/render.mjs`)

En el protocolo de todos los agentes, sin importar el área:

- Ubicarse con el mapa antes de abrir archivos y leer solo las líneas que hacen falta.
- **No volcar salidas largas**: cualquier comando o herramienta que devuelva mucho texto (compilaciones, pruebas, logs,
  exportaciones, documentos convertidos, búsquedas amplias) va a un archivo o filtrado, y se mira el resumen y los
  errores. Lo mide la tarjeta Salidas gigantes de Observabilidad ([10](10-observabilidad.md)).
- **Las skills se abren siempre, todas y enteras, al empezar cada paso.** Las instrucciones de cada rol las listan en
  «Tus skills: abrilas todas, enteras, antes de empezar (siempre)», con la primera marcada como **la principal** (su
  forma de trabajo: en qué orden se hace, con qué plantillas y qué se entrega), y cada paso lo repite arriba de todo
  («Antes de empezar: tus skills», `skillsFirstBlock` en `run/prompts.mjs`). El checklist de cada skill sigue a la
  vista («Lo que tiene que quedar cumplido»), pero como repaso final, **no como reemplazo**. Se probó lo contrario
  para ahorrar —dejar solo el checklist y abrir la skill «si hace falta»— y los agentes dejaron de abrirlas: un
  documentador entregó un README y nada más de lo que pedía su skill, y el código salía sin el formato de la skill de
  estilo. Lo que se ahorra, se ahorra con la memoria y el mapa, no salteando las skills. (La herramienta que las
  precarga —Claude Code— ya las tiene enteras en su contexto; en el modo liviano de los modelos locales van como una
  lista corta.)
- **Skills de un tema.** Una skill que solo sirve para una clase de trabajo lo dice en su encabezado
  (`metadata: only-when: la tarea es de…`; `skillOnlyWhen` en `team/render.mjs`). Esas no van en cada paso: se listan
  aparte («Skills de un tema: abrilas cuando tu trabajo sea de ese tema»), con cuándo aplica cada una, y ahí son tan
  obligatorias como las demás. Sirve para un rol que hace varias clases de componente, que si no abriría en cada paso
  las skills de todas. La primera skill de un rol (la principal) nunca es de un tema.
- **En el cierre, cada rol rinde cuentas de lo que entrega** (`deliverablesBlock` en `run/prompts.mjs`): su entrega es
  todo lo que pide su skill principal; la lista de archivos que cambió la sesión es por dónde empezar, no el límite de
  lo que tiene que producir; y antes de la línea de resultado pone una sección `## Entregables` con cada ítem del
  checklist y, al lado, el archivo que lo cumple, `no aplica` con el motivo, o `pendiente` con qué falta. Así lo que
  no se hizo queda a la vista en vez de taparse con un `ok`.

## Memoria del proyecto ([`src/memory/store.mjs`](../../../engine/src/memory/store.mjs))

Lo que los agentes aprenden y le sirve al resto o a otra sesión (cómo se compila, una trampa del entorno, una
decisión): se anota con `recordar` (tipo `dato`, `decision`, `trampa` o `comando`) y se consulta con `memoria`.

- `.opensoma/memoria.json`, las 200 más recientes. Lo mismo dicho otra vez no se duplica (suma `veces`). Notas de una
  oración (hasta 500 caracteres): lo extenso va en un archivo del proyecto. Se escribe y renombra (varios agentes a la vez).
- **Entre varias PCs** ([`src/memory/shared.mjs`](../../../engine/src/memory/shared.mjs)): la memoria se junta con la de las
  otras PCs del proyecto en `refs/opensoma/memoria` (`syncMemory`, `mergeMemory`). Lo que se saca a mano desde el panel
  queda anotado en `forgotten` de `memoria.json` (`forget`, las últimas 300) para que no vuelva desde otra PC; si
  alguien lo anota de nuevo, vuelve. Detalle en [18](18-propuesta-varias-oficinas.md).
- **Lo que ya te devolvieron en otras tareas de esta sesión** (`returnedBeforeBlock` en `prompts.mjs`): el paso de
  una tarea recibe los últimos seis pedidos de cambios que **a ese rol** le hicieron en las otras tareas de la sesión
  (sale de `reviews` de cada tarea), con el pedido de repasar su trabajo contra esa lista antes de entregar. De cada
  devolución va lo pedido (hasta 900 caracteres), sin el relato del principio ni las partes de «lo que está bien» o
  las sugerencias. En Aurora (26 tareas, 46 devoluciones) 11 de las 13 del revisor de código fueron por lo mismo
  (valores a mano en vez de los tokens del diseño): el dev lo corregía en una tarea y lo repetía en la siguiente.
- **Lo que ya se sabe del proyecto** (`knownBlock` en `prompts.mjs`): los pasos de planificación, de tarea y de cierre
  reciben `project.yaml` (si no es enorme) y la memoria **elegida** (`pickMemory` en `memory/store.mjs`, hasta ~6.000
  caracteres), para no salir a buscarlos. En Meridian, `project.yaml` se había leído 187 veces en 16 sesiones.
  La memoria no es «lo último»: van primero las **decisiones** (todas las que entren en dos tercios del tope), después
  las notas que hablan de lo mismo que la tarea (comparten nombres con su texto: un componente, una carpeta, una clase)
  y después lo más reciente. Con solo lo último, en un proyecto con 53 notas llegaban las 12 del día y **ninguna** de
  las 8 decisiones de arquitectura: un agente sin las decisiones las vuelve a tomar por su cuenta, distinto. El bloque
  dice que las decisiones se respetan (si la tarea necesita cambiar una, se avisa, no se cambia) y, si quedaron notas
  afuera, cuántas y que se buscan con la herramienta `memoria`.
- Panel → **Memoria** (`/memory`, `api/memory`): ver, buscar y borrar notas viejas o equivocadas.
- Panel → **Memoria → Cerebro** (`api/memory/brain`, [`src/map/brain.mjs`](../../../engine/src/map/brain.mjs)): el mapa y la
  memoria como grafo. `brainGraph` agrupa los archivos del mapa en **áreas** (`areasOf`: la subcarpeta de dos niveles si
  tiene 8 archivos o más, si no la de primer nivel, o la raíz), las une por **lo que un mismo paso leyó junto** (de
  `readsOfRuns`, sin las instrucciones de los agentes ni pasos que leyeron más de 40 archivos) y les cuelga las notas que
  las nombran (la ruta, o el nombre de la carpeta si tiene 6 letras o más; siempre en el área más específica).
  `brainArea` abre un área: sus archivos (hasta 90, los más leídos y los que más definen), lo que define cada uno con su
  línea, cuáles se leen juntos y sus notas. Sirve igual para código, documentos o configuración: no depende del
  lenguaje. Corre con `cachedEngineCall` (proceso aparte, un minuto de caché) porque arma el mapa y lee todas las
  sesiones; en wa-banking-channel (1.262 archivos, 19 sesiones) tarda ~0,5 s.
- Panel → **Memoria → Arquitectura, Explorar y Galaxia** ([`src/map/relations.mjs`](../../../engine/src/map/relations.mjs)):
  las relaciones del proyecto, sacadas del texto para que sirvan en cualquier lenguaje y también en documentos.
  `relationsOf` lee cada archivo del mapa una vez y anota dónde se nombra cada definición (función, clase, tabla…) y
  cada archivo por su nombre (un documento que enlaza a otro, un script que corre otro). Para no unir todo con todo:
  - no unen los títulos de documentos ni las claves de configuración, ni los nombres que no son distintivos (tienen
    que ser camelCase, con guión bajo o una clase de 6 letras o más: «status» o «repository» aparecen en cualquier
    archivo; en wa-banking-channel un controlador «lo usaban» 329 archivos);
  - un nombre definido en más de 6 archivos no une, y si está en varios gana el de la misma área (dos servicios con su
    `Settings` y su `config.py`: sin esto un cambio «llegaba» a 1.042 de 1.262 archivos).
  Con eso: `architecture` (cuántos archivos de un área nombran algo de otra), `fileView` (contenido, lo que define,
  a quién usa, quién lo usa e impacto: directos, alcanzados hasta 3 saltos y cuántos son pruebas), `galaxy` (una
  definición con quién la usa y qué usa, 1 a 3 capas, hasta 160 nodos; una clase abarca sus métodos, y si la mención
  cae en un método con nombre común se atribuye a la definición que une más cercana), `findSymbols`, `popularSymbols`
  y `mapFiles`. Todo por `api/memory/brain` (`?vista=`, `?archivo=`, `?galaxia=`, `?simbolos=`), en proceso aparte y
  con un minuto de caché: el índice de wa-banking-channel se arma en ~1,7 s. Es una guía, no un análisis del
  compilador: la pantalla lo dice.

`boardServer(root)` ([`src/run/board.mjs`](../../../engine/src/run/board.mjs)) arma el comando: `process.execPath` +
`engine/bin/opensoma.mjs mcp --root …`; dentro de opensoma agrega `ELECTRON_RUN_AS_NODE=1` para que el ejecutable de Electron
corra como Node y no abra otra ventana. **Todos los pasos** reciben este servidor.

## Consultas entre roles y a la persona

- `RESULTADO: pregunta` + `PARA: <rol>` → el motor corre un paso corto del rol consultado con la pregunta y le
  devuelve la respuesta al que preguntó (`askable` limita a quién se puede preguntar).
- `PARA: persona` → [`src/run/questions.mjs`](../../../engine/src/run/questions.mjs): `consultas/<id>.json` en la sesión;
  la respuesta va en `<id>.respuesta.json` (quien pregunta y quien responde nunca escriben el mismo archivo).
  Esa parte de la sesión espera; el resto del equipo sigue. Se responde desde la app o el celular.
  `limits.ask_person: false` = el equipo decide solo.

## Servidores MCP externos (`mcp:` en team.yaml)

- **Local (stdio)**: `command`, `args`, `env`. **Remoto (http)**: `url`, `headers`.
- Los secretos van como `${VARIABLE}`; el valor está guardado cifrado y se inyecta en el entorno del proceso
  (ver [11](11-seguridad-y-secretos.md)).
- `auth: oauth` → la persona conecta desde opensoma → Integraciones (`src/lib/mcp-oauth.mjs`); el token queda en
  `.opensoma/oauth` y se pasa como `Authorization: Bearer ${OPENSOMA_OAUTH_<NOMBRE>}` (`withOAuthHeader`).
- `auth: tool` → el servicio no acepta el login de opensoma (Figma solo registra clientes de su lista y responde 403):
  **cada herramienta inicia sesión por su cuenta** con `<herramienta> mcp login <nombre>` (Claude Code, Cursor, Codex),
  en una consola que abre Integraciones → Conectar (`loginConsoleCommand` en `src/run/tool-console.mjs`, que usa
  `loginCommand` y `prepareLogin` de `src/lib/mcp-tool-login.mjs`; `loginStatus` dice si la herramienta ya inició
  sesión). Los pasos
  solo reciben la dirección; el acceso lo guarda cada herramienta. Los servicios conocidos (`mcp-login-hosts.mjs`) van
  así aunque el team.yaml diga `oauth`. Trampas: Claude Code exige una terminal de verdad para el login y solo conoce
  servidores configurados (se agrega en ámbito local con la misma dirección que usan los pasos); Cursor guarda el
  acceso por carpeta y por nombre del servidor, así que esos servidores no van en el plugin del paso sino en el
  `.cursor/mcp.json` del proyecto.
- Clave dentro de la dirección (ej. Penpot: `?userToken=${PENPOT_MCP_KEY}`): Claude Code y Copilot la completan tal
  cual, Cursor como `${env:VAR}` y OpenCode como `{env:VAR}` (los adaptadores la convierten). Codex no completa
  variables en la dirección (y en Kiro no está probado): `compileTeam` avisa y el paso de Codex no recibe ese servidor
  (`URL_SECRET_UNSUPPORTED`).
- `src/lib/mcp-probe.mjs` prueba que un servidor responda (botón "Probar" del panel).
- Cada rol recibe **solo** los servidores de su `mcp:`; cada adaptador los escribe en el formato de su herramienta.
  Cómo recibe el acceso cada una y la verificación con Notion real en las seis:
  [04 · Adaptadores](04-adaptadores-de-herramientas.md#cómo-se-respetan-los-permisos-de-cada-rol).
- Trampas conocidas (ya resueltas): Cursor junta los servidores remotos por dirección y prefería el de un plugin propio
  del mismo servicio sin acceso (`distinctFromCursorPlugins`); Claude Code en solo lectura necesita `mcp__<nombre>` en
  `--allowedTools` (`claudeReadOnlyTools`).
- Guías por integración (Notion, GitHub, Jira, Sentry, Google…) en [`docs/es/integraciones/`](../integraciones/README.md).

## Flujos de n8n (`opensoma flujos-mcp`)

[`src/flows/`](../../../engine/src/flows): cada flujo configurado en Integraciones → n8n (`.opensoma/flujos.json`) se
expone como una acción MCP. En team.yaml: `mcp: { n8n: { command: opensoma, args: [flujos-mcp] } }` (lo agrega
Integraciones → n8n; `command: opensoma` se reemplaza por el ejecutable real y la carpeta del proyecto,
`expandOpensomaServer` en `src/run/board.mjs`). Ver [`docs/es/integraciones/n8n.md`](../integraciones/n8n.md).
