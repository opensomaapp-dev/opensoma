# 09 · Celular y puente

```
celular (Expo) ──HTTPS──▶ puente (Cloudflare Worker) ◀──WebSocket (saliente)── opensoma ──▶ panel del proyecto
                              │
                              └─ Expo Push ─▶ avisos al celular
```

La PC **no abre puertos**: opensoma se conecta hacia afuera al puente. El puente solo transporta; **qué se puede pedir
lo decide opensoma** con una lista cerrada.

## Puente (`mobile/bridge/`)

Cloudflare Worker con dos Durable Objects (`wrangler.toml`):

| Objeto | Clave | Guarda |
|--------|-------|--------|
| `PcHub` | id de la PC | hash del secreto de la PC, celulares y otras PCs vinculados (hash de su token, su clave pública, si es visor y de qué miembro), destino de push |
| `Cuenta` | hash del email | código de entrada vigente (hash, vence en 10 min), sesiones (hash), PCs de la cuenta, y la organización (miembros con su permiso y su oficina) |

Rutas principales (detalle en el encabezado de `src/index.js`):

- `GET /pc/conectar?pc=ID` (WebSocket, `Bearer <secreto de la PC>`): la PC se conecta.
- `POST /celular/vincular` con código de un solo uso (QR de opensoma) → token del celular.
- `POST /celular/pedido` `{ metodo, ruta, cuerpo }` → se pasa a la PC, que lo contesta con su panel.
- `/cuenta/*`: entrar con email + código (sin contraseñas) para ver las PCs de la cuenta y vincularse sin QR.

Solo se guardan **hashes** de secretos y tokens. Desarrollo local y despliegue: [`docs/es/celular/`](../celular/).

**La conexión de la PC va con la API de hibernación** (`state.acceptWebSocket`, `webSocketMessage`,
`webSocketClose`): entre mensajes el `PcHub` se duerme y la conexión sigue abierta. El ping de opensoma (cada 30 s) lo
contesta Cloudflare solo (`setWebSocketAutoResponse`), sin despertarlo. Con `accept()` común cada opensoma abierto
mantenía su objeto despierto todo el día y el plan gratis se quedaba sin tiempo (*Exceeded allowed duration in
Durable Objects free tier*): el puente dejaba de andar para todas las PCs hasta las 00:00 UTC. Como al despertarse no
queda nada en memoria, la conexión se pide al runtime (`getWebSockets("pc")`) y no se guarda en el objeto.

## Lado de opensoma (`desktop/lib/mobile.cjs`)

- `createMobileLink(...)` mantiene el WebSocket, reintenta, recibe pedidos y los responde con el panel del proyecto.
- `allowed(method, route, body)` = **la lista cerrada**: ver sesiones, tablero, equipo, consultas, chats y el
  arquitecto; el resumen de todos los proyectos (`GET /api/mobile/summary`, lo arma opensoma con
  `projects-overview.mjs`), el consumo (`GET /api/observability` solo con `pagina`) y las herramientas; actuar
  sobre sesiones (aprobar, pedir cambios, retomar, detener, nueva orden y destrabarla: indicación, saltear una tarea,
  otra herramienta para un rol); el chat con un agente de una sesión (el de la
  Oficina de la PC: `GET`/`POST /api/runs/<id>/chat` y `/chat/<chat>` solo con `send` o `retry`, sin borrar); y las cartas de los agentes de una sesión (`GET /api/runs/<id>/cards`: su herramienta, sus skills y sus integraciones, sin claves; solo leerlas). **No** se permite Revisor/editor, archivos,
  claves ni terminales. Adjuntos solo achicados (`?ancho=N`). También: la lista de proyectos y crear uno nuevo
  (`GET`/`POST /api/mobile/projects`, solo el nombre); ver el tablero del proyecto (`GET /api/shared-board`) y,
  de él, cambiar **solo los pedidos entre oficinas** (`POST` con `op` `ask`, `hold`, `answer`, `cancel`, `say` o `auto`: los
  frentes siguen siendo de la PC), y cambiarle la herramienta a un agente de una sesión (`action: "role"`, desde su ficha); ver las integraciones y los flujos (`GET /api/tools`, `/api/tools/flows`); subir un adjunto de un chat en
  partes (`POST /api/attachments`); eliminar una sesión (sin borrar su rama: `?rama=` se rechaza) y eliminar un chat con
  una herramienta. No se puede: buscar ni traer sesiones de otras PCs (`/api/runs/published`) ni lanzar una sesión
  atada a una tarea del proyecto (`projectTask`).
- La orden nueva lleva lo mismo que en el panel: equipo (`GET /api/teams` para elegirlo; instalar o quitar equipos
  solo desde la PC), sesión de la que parte y especificación. `specFromPhone` deja archivos **solo del proyecto**
  (rutas relativas, sin `..`, ni `C:\`, `\\servidor`, `/` o `~`): desde la PC se eligen de cualquier carpeta, desde el
  celular no.
- La actividad de una sesión en la app (`mobile/app/src/components/events.ts`) traduce los mismos eventos que
  `RunLive.tsx` del panel, en corto. Si el motor suma un evento que la persona tiene que ver (otra herramienta,
  una entrega, una integración), sumalo en los dos.
- El catálogo de herramientas de la app (`src/constants/tool-catalog.ts`, con su estado probada o experimental) se
  genera desde `engine/src/tools/catalog.mjs`: después de cambiar el catálogo, `node assets/tools/generate.mjs` desde
  `mobile/app`.
- **Una PC se reconoce por su equipo, no por su nombre de red.** El nombre de una PC (`DESKTOP-…`) no dice qué
  hace; su equipo por defecto, sí («backend»). Llega por dos caminos: el saludo de la PC al puente lleva `equipo`
  (el equipo por defecto del proyecto abierto; `getTeam` en `mobile.cjs`, que `main.cjs` vuelve a leer cada minuto y
  avisa si cambió), y el puente lo devuelve con cada PC de la cuenta; y el resumen de cada proyecto
  (`projects-overview.mjs`) trae `defaultTeam`, con lo que Pisos lo muestra por proyecto. El celular pone «Equipo
  backend» adelante y el nombre de la PC más chico (Pisos, la lista de PCs, el selector de PC y los encabezados de
  Inicio y Sesiones: `pcLabel` en `lib/api.ts`), y Pisos de la PC hace lo mismo en cada piso. Los **avisos** empiezan
  con el equipo («backend · DESKTOP-… · Aprobación pendiente») y lo llevan en `datos.equipo`. Y cuando una PC le pide
  algo a otra, manda su equipo **dentro del pedido cifrado** (solo se acepta un nombre de equipo válido, y solo se
  muestra): queda anotado como «desde otra PC (DESKTOP-… · equipo backend)» en la actividad y la auditoría. Un opensoma
  o un puente anterior no lo mandan: se ve solo el nombre. El nombre del equipo se muestra **para leer**
  (`backend-java` → «Backend Java»: `teamTitle`, igual en el panel, el celular y opensoma). **En la PC** pasa lo mismo
  en todo Pisos y en la Oficina (`panel/src/lib/floor-names.ts`): el tablero del proyecto, los pedidos entre oficinas,
  los costos, la marcha, el cierre, la auditoría, las otras PCs de la cuenta y el selector de piso dicen «Backend Java
  (DESKTOP-…)»; para una PC que no tiene este proyecto vale el equipo de su proyecto abierto (lo dice el puente). Y cada oficina
  del proyecto tiene **su color** (el traje y el cartel de su Vos en el juego, y un punto en Pisos): sale del nombre
  de la PC, así es el mismo en las PCs y en el celular (`lib/office-colors.ts` en la app; ver
  [16 · La Oficina](16-oficina.md)). En el celular ese color es el punto de
  cada oficina en Pisos y su círculo en Meet; el juego no está en la app (`GET /api/office/looks` sigue en la lista
  cerrada, pero la app ya no lo pide).
- Sin un proyecto abierto en opensoma, los pedidos van al más reciente (`listProjects()[0]`); sin ninguno, el error
  dice "abrí uno en tu PC".
- **La identidad de la PC** (`lib/mobile-identity.cjs`): su id y su secreto, en `movil.json`, con el secreto cifrado
  por el sistema (`safeStorage`). En Linux ese cifrado depende del llavero de la sesión: un `movil.json` guardado con
  otro llavero (otra instalación, otra sesión de escritorio) no se puede descifrar. Antes ese error dejaba a opensoma
  sin conectarse y la pantalla en «Esperando la conexión con el puente…» para siempre. Ahora el archivo se guarda
  aparte (`movil.viejo-<fecha>.json`) y la PC arranca con una identidad nueva: hay que entrar de nuevo a la cuenta y
  vincular el celular, pero conecta. Y si la configuración no se puede leer por otro motivo, `connect()` lo muestra
  como error en la pantalla.
- **Otras PCs (los «pisos»):** `floors(sesion)` lista las otras PCs de la cuenta y las de los otros miembros de la
  organización, y `floorRequest(...)` lee algo de una o le pide que haga algo sobre una de sus sesiones. La primera
  vez esta PC se vincula como **visor** (`/cuenta/vincular` con la sesión de la PC) y guarda el token (y la clave
  pública de la otra PC) cifrado en `movil.json` (`visores`, por `main.cjs`); si el token deja de servir, se vincula de
  nuevo. Qué puede otra PC lo dice `allowedRemote(method, route, body, permiso)`, una lista más corta que la del
  celular: leer lo mismo que el celular; aprobar, pedir cambios y responder consultas con el permiso «aprobar»;
  retomar, detener, dar una indicación, saltear una tarea y lanzar una orden con «lanzar». Nada de chats, arquitecto,
  adjuntos, borrar ni cambiar la herramienta de un rol. Lo decide la PC que recibe el pedido: otra PC de la misma
  cuenta puede todo lo de esa lista; un miembro de la organización, lo de su permiso (se le pregunta al puente y se
  recuerda un minuto); quien ya no es miembro, nada. El puente solo frena a los visores viejos (sin `opera`) que
  quieran algo más que leer. Lo usan la Oficina (selector **Piso**, `panel/src/lib/floors.ts`), la pantalla **Pisos** y
  el inicio de opensoma (**Otros pisos**). Detalle: [puente, 3.7 bis](../celular/puente-opensoma.md).
- **Cifrado de punta a punta** (`lib/e2e.cjs`; en la app, `src/lib/e2e.ts`): la PC y cada celular u otra PC tienen su
  par de claves; el puente reparte solo las públicas y pasa `{ cifrado: { n, c } }` sin leerlo. La clave de cada
  dispositivo queda fija la primera vez (`trust`, en `movil.json`); con el QR se comprueba con un secreto que no pasa
  por el puente, y sin QR las dos puntas muestran un código de seguridad. Un dispositivo con clave no puede pedir sin
  cifrar; cada pedido lleva su hora (±5 min) y no se atiende dos veces. Los vínculos de antes siguen sin cifrar hasta
  que la app se actualiza. Los avisos (push) no van cifrados.
- **Organización**: `organization()` y `organizationChange()` hablan con `/cuenta/organizacion`,
  `/cuenta/organizacion/miembro` y `/cuenta/organizacion/quitar`. El puente dice quién pide (`miembro`); qué se le deja
  lo decide la PC.
- **Novedades**: `announce(tema)` manda `{ tipo: "novedad", tema, proyecto }` y el puente se lo pasa a las otras PCs
  de la cuenta y de la organización, que reciben `onNews` (→ `studio:piso-novedad`). No lleva contenido.
- **Estado de la PC**: `GET /api/mobile/summary` devuelve también `salud` (versión de opensoma, sistema y `sinCupo`,
  de `lib/quota.cjs`).
- Al agregar una función al celular, sumá su ruta a `allowed`; si la puede pedir otra PC, a `allowedRemote` con el
  permiso que pide. En los dos casos, con su prueba en `desktop/test/mobile.test.cjs`.
- `run-watch.cjs` genera los avisos que salen como push.

## App (`mobile/app/`)

Expo Router + React Native (ver `mobile/app/AGENTS.md`).

```
src/app/(tabs)/        pestañas: index (inicio: tablero de todos los proyectos, como el de opensoma, con las sesiones
                       en curso), new (orden nueva), questions (consultas), chat, more (más)
src/app/sessions.tsx   lista de sesiones del proyecto
src/app/run/           detalle de una sesión, preguntas, aprobar / pedir cambios / retomar (los botones se ocultan
                       hasta que la sesión cambia de estado, con un tope de 90 s)
src/app/consumption/   consumo de IA del proyecto o de una sesión (parámetros sesion y titulo): lo mismo que
                       Observabilidad en la PC, en cuatro pestañas (sus partes: components/consumption-sections.tsx)
src/app/tools.tsx      herramientas soportadas e instaladas, con logos
src/app/task/, chat/, architect/, link.tsx, integrations.tsx
src/app/meet/          Meet: index (lo que te necesitan y tus PCs) y [office] (la llamada con el Vos de
                       una PC): ver abajo
src/lib/meet.ts        la línea de Meet desde el celular: mandar, pasar a buscar y qué pasa con la charla
src/lib/use-floors.ts  el proyecto en todas las PCs, listo para mostrar (lo usan Pisos y Meet)
src/components/task-detail.tsx  el detalle de una tarea (lo usa task/)
src/components/charts.tsx  gráficos hechos con Views (sin librería de SVG)
src/lib/api.ts         pedidos al puente (siempre /celular/pedido con la ruta del panel)
src/lib/dashboard.ts   cuentas del inicio (por herramienta, por proyecto, por día)
src/lib/session.tsx    vínculos con varias PCs (cuál se mira, sumar, cambiar, desvincular una), proyecto elegido
                       por PC; link.ts los guarda cifrados; push.ts avisos; use-poll.ts refresco (vuelve a leer al
                       cambiar de PC o de proyecto)
src/components/pc-picker.tsx  las PCs vinculadas: las fichas del encabezado de Inicio y Sesiones (PcSwitcher: todas
                       a la vista, se cambia con un toque) y la hoja (estado, cambiar, desvincular, vincular otra)
src/constants/         tool-icons.ts y tool-catalog.ts (generados por assets/tools/generate.mjs), theme.ts,
                       integration-icons.ts
```

**Varias PCs:** el celular guarda una lista de vínculos (`opensoma.vinculos` en SecureStore: `{ items, activa }`;
la versión vieja `opensoma.vinculo`, de uno solo, se pasa sola la primera vez) y el proyecto elegido en cada PC
(`opensoma.proyectos`). Cada vínculo es un celular distinto para el PcHub de esa PC, con su token: al abrir la app se
registra el token de avisos en todas. opensoma manda en cada aviso `datos.pc` (su id) y `pcNombre`, y el título
empieza con el nombre de la PC: al tocarlo, la app pasa a esa PC (`switchPc`) antes de abrir la corrida. Vincular de
nuevo una PC que ya estaba reemplaza su token y borra el viejo en el puente. Desvincular borra solo esa PC.

**Meet (llamar a tus PCs desde el celular):** desde el celular se llama al **Vos** de cada PC vinculada: para
preguntarle cómo viene el trabajo y para contestarle lo que necesite cuando no estás frente a ella. Se entra desde
**Inicio** (la tarjeta **Meet**), desde **Más** y desde **Pisos** («Meet: hablar con las oficinas»). Son dos pantallas:

- `src/app/meet/index.tsx`: arriba, **Te necesitan** (las consultas de tus agentes que siguen sin responder, que llevan
  a la pestaña Consultas, y lo que otra oficina te pidió por el tablero, que lleva a Pisos); abajo, **Tus PCs**, cada
  una con su color y si está conectada. Tocar una la llama.
- `src/app/meet/[office].tsx`: la llamada. Al abrirse llama a esa PC («Llamando…»); cuando atienden se escribe en
  globos de chat, con preguntas de un toque («¿Cómo vienen?», «¿En qué está cada tarea?», «¿Hay algo frenado?») y el
  micrófono para **dictar**. **Cortar** (o salir de la pantalla) termina la llamada; si no atendieron o se cortó,
  **Llamar de nuevo**.

El celular usa **la misma línea directa que las PCs** (abajo, y entera en [19 · Meet](19-meet-llamadas.md)): manda con
`POST /api/meet` y, como no tiene una conexión abierta por la que la PC le pueda escribir, **pasa a buscar** lo que la
PC le dejó dicho con `GET /api/meet`, cada 1,5 s mientras la llamada está abierta. `src/lib/meet.ts` tiene `sendMeet`,
`takeMeet` y `meetApply` (función pura: qué pasa con la charla con lo que llegó). Como quien llama es la persona, que
no está frente a la PC, **atiende el Vos de esa oficina en el momento** y contesta con lo que la oficina sabe (el
tablero, sus sesiones, sus tareas y los archivos del proyecto); si esa oficina tiene apagado el contestar sola, suena
en la PC como cualquier llamada. La charla no se guarda: dura lo que dura la llamada.

Hoy el celular escribe y dicta; no graba ni reproduce mensajes de voz (si le llega uno, avisa que se escucha en la PC).
`src/lib/use-floors.ts` sigue dando el proyecto en todas las PCs (lo usan Pisos y Meet).

**El juego no está en el celular:** la Oficina y el edificio se sacaron de la app (con su copia del juego del panel);
el juego está solo en el panel, o sea en la PC ([16 · La Oficina](16-oficina.md)).

**Armar el APK (EAS):** EAS sube el repo desde la raíz de git y solo lee el `.easignore` de la raíz: ese archivo
deja pasar solo `mobile/app` (sin `node_modules`, `.expo`, `android`, `ios`) e incluye `google-services.json` (~1 MB
en vez de ~400). Para ver qué sube sin gastar un build: `npx eas-cli build:inspect -p android -e preview --stage
archive --output <carpeta>`.

Guías: [`docs/es/celular/desarrollo-local.md`](../celular/desarrollo-local.md),
[`docs/es/celular/puente-opensoma.md`](../celular/puente-opensoma.md),
[`docs/es/celular/notificaciones.md`](../celular/notificaciones.md),
[`docs/es/guia/08-celular-puente.md`](../guia/08-celular-puente.md), [`docs/es/guia/09-celular-app.md`](../guia/09-celular-app.md).

## Meet: la línea directa entre dos PCs

> Todo Meet, con dibujos, mensajes, tiempos y el Vos que contesta solo: [19 · Meet: las llamadas entre
> oficinas](19-meet-llamadas.md). Acá va el resumen.

Una videollamada entre dos oficinas (llamar, atender, mensajes de texto y de voz, cortar) **no pasa por el
repositorio**: viaja por la conexión en vivo que cada PC ya tiene con el puente (un WebSocket), como un pedido más de
otra PC, cifrado de punta a punta. Llega en el momento.

- **Qué se manda** (`MeetWire`, en `panel/src/lib/meet/state.ts`): `ring` te llama · `accept` atendió · `busy` no puede
  atender · `end` cortó · `say` un mensaje · `voice` un mensaje de voz (Opus en base64, hasta ~90 s) · `auto` su Vos
  contestó solo · `file` un pedazo de un archivo (documentos, hasta 4 MB, solo entre PCs) · `typing`, `recording`,
  `idle` avisos de que escribe, graba o dejó. Siempre con la llamada a la que pertenece (`llamada`).
- **Lista cerrada** (`meetProblem` en `desktop/lib/mobile.cjs`): `POST /api/meet` está en `allowedRemote()` (alcanza con
  el permiso de mirar) y solo deja pasar esos tipos, un texto corto o un audio chico de formato conocido, el proyecto y
  el aspecto del Vos de quien llama. Nada más (ni rutas, ni archivos, ni HTML). Lo revisa quien manda y quien recibe.
  El **celular** usa la misma línea con su PC: `POST /api/meet` y `GET /api/meet` están en `allowed()`; con el `GET`
  pasa a buscar lo que la PC le dejó dicho (`meetOutbox`, `meetToPhone`), porque la PC no le puede escribir. Otra PC
  no puede pedir ese `GET`.
- **A dónde llega**: la PC que recibe **no** se lo pasa al panel ni toca el proyecto; se lo entrega a la pantalla
  (`onMeet` → `studio:meet` → `window.studio.meet.alRecibir`). Si no tiene el proyecto abierto, contesta 503 y quien
  llama ve que no se pudo.
- **Quién es quién**: el puente dice el **nombre** de la PC que manda (no el mensaje); con ese nombre la PC que recibe
  sabe a cuál contestarle (su lista de pisos).
- **En el panel**: `lib/meet/line.ts` (mandar y recibir), `lib/meet/state.ts` (qué pasa con la llamada, puro y con sus
  pruebas), `lib/meet/use-meet.ts` (lo une con el juego) y `components/meet/MeetProvider.tsx`, que va arriba de todas
  las pantallas: la llamada suena estés donde estés en la app.

Para audio y video en vivo (hablar con cámara) hace falta WebRTC, que usaría esta misma línea para ponerse de acuerdo
entre las dos PCs. Hoy la llamada es texto y mensajes de voz.
