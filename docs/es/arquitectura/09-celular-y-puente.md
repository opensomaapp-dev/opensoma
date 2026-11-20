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
  Oficina: `GET`/`POST /api/runs/<id>/chat` y `/chat/<chat>` solo con `send` o `retry`, sin borrar); y las cartas de los agentes de una sesión (`GET /api/runs/<id>/cards`: su herramienta, sus skills y sus integraciones, sin claves; solo leerlas). **No** se permite Revisor/editor, archivos,
  claves ni terminales. Adjuntos solo achicados (`?ancho=N`). También: la lista de proyectos y crear uno nuevo
  (`GET`/`POST /api/mobile/projects`, solo el nombre); ver el tablero del proyecto (`GET /api/shared-board`) y,
  de él, cambiar **solo los pedidos entre oficinas** (`POST` con `op` `ask`, `hold`, `answer`, `cancel` o `auto`: los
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
  [16 · La Oficina](16-oficina.md)). En el celular la Oficina es la misma que en la PC (de día, con personas): cómo está vestido cada agente se **lee** de la PC
  (`GET /api/office/looks`, en la lista cerrada; vestirlos, solo en la PC).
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
src/app/office.tsx     la Oficina (el equipo como personas en una oficina), apaisada y a pantalla completa: ver abajo
src/app/building.tsx   el edificio del proyecto (una oficina por PC), también apaisado y a pantalla completa
src/lib/use-building.ts  el proyecto en todas las PCs, listo para mostrar (lo usan Pisos y el edificio)
src/office/           su escena (componente DOM), ventanas, chat y game/ (copiado del panel)
src/components/task-detail.tsx  el detalle de una tarea (lo usan task/ y el pizarrón de la Oficina)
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

**La Oficina en el celular:** el mismo juego del panel (`panel/src/lib/office/`, ver [16 · La Oficina](16-oficina.md)). El motor, el dibujo, el
arte y la lectura de la sesión (`source.ts`) se **copian** a `src/office/game/` con `scripts/copy-office.mjs`
(correrlo cuando cambie la Oficina del panel o su arte): la app se arma sola, sin importar de otra carpeta. La escena
(`src/office/scene.tsx`) es un **componente DOM de Expo** (`'use dom'`): corre en su propio WebView y dibuja con el
mismo Canvas 2D, así se ve igual que en la PC; en la web de Expo se muestra en la página. No tiene red propia: la
pantalla le pasa `read` (lee la sesión por el puente, cada 4 s en vivo), el consumo (`/api/observability`, primera
página) y con quién chateás; la escena le devuelve, siempre en JSON, una foto del mundo para las ventanas
(`OfficeSnap`, en `src/office/types.ts`, a lo sumo dos veces por segundo), lo que se tocó y el retrato de cada agente
y de Vos como PNG (`avatarsOf`: la persona, vestida como en esa oficina). Con un equipo grande usa la misma cámara del panel
(`game/camera.ts`, con el umbral `LEGIBLE_MOVIL`: el tamaño con el que se ve un equipo de 12 en el teléfono
apaisado): un dedo arrastra (`panBy`), dos pellizcan (`zoomAt` alrededor del punto medio), y el minimapa, «Seguir la
acción» y los avisos al borde son HTML dentro del componente DOM, ubicados con `pad` (lo que tapan la barra y los
bordes del teléfono). «Ver en la oficina» de la ficha manda `locate` y la escena llama a `focusOn`. La foto (`OfficeSnap.zones`) lleva las
tareas de cada zona (`zoneTasks`): tocar el tablero de una zona (en la pared) da `{ kind: 'board', zone }` y el pizarrón se abre con solo esas. Las ventanas (pizarrón, ficha del agente,
observabilidad, puerta, rack, la sesión y el diario) y el chat son nativas, con el estilo de
`src/office/holo.tsx` (paneles claros, con los colores del juego, no los de `theme.ts`). La pantalla va apaisada (`orientation:
'landscape'` en su `Stack.Screen`; el resto de la app queda vertical con `orientation: 'portrait'`, y `app.json` deja
las dos) y los `Modal` de encima declaran `supportedOrientations` (si no, iOS gira la pantalla al abrirlos). El chat es
el de la sesión (`/api/runs/<id>/chat`): opensoma lo deja leer, empezar, mandar y reintentar, nada más. Al entrar se
pone en el estado de la sesión, como la del panel; sin ninguna en marcha muestra «Nueva sesión» (el formulario de la
pestaña Nueva, `components/new-run-form.tsx`) y, frenada o esperándote, la barra y la ventana de **Cómo seguir**
(`src/office/next-steps.tsx`: aprobar o pedir cambios, consultas con `QuestionCard`, retomar, detener y el
diagnóstico de `?view=recovery` con indicación, saltear y otra herramienta: opensoma permite `guide`, `skip` y `role`
desde el celular). La consola (`src/office/console.tsx`) lee los eventos de la sesión de a poco (`?since=N`, cada 4 s) y los muestra con `describe`, como la pantalla de la sesión, más las consultas entre agentes y las devoluciones.
Tocar un agente abre su **terminal** (`src/office/terminal.tsx`): un panel de vidrio al costado, del lado contrario al
agente (la escena manda con lo tocado dónde fue, `onHit(hit, x)`), con las últimas líneas de `Actor.term` que viajan en
la foto (`actors[].term`, hasta 40); desde ella se abre la ficha. En la PC pueden ser tres y siguen al agente; en el
celular, una y fija (la foto llega dos veces por segundo, no alcanza para seguirlo). Cuando la sesión termina bien, la
foto trae `level` (`levelResult`, calculado en la escena) y aparece la **pantalla de fin de nivel**
(`src/office/level-complete.tsx`) si la viste terminar; después, con «Resultado». Lo que se dibuja en la escena (luces de
ambiente, panel de consumo, tubos de luz, la aspiradora, el ascensor, la cocina, la sala de reuniones) llega solo con
`game/`, con el arte de la sala (`game/people.ts`, `game/art/atlas-clara.ts`).

**El edificio del proyecto en el celular** (`src/app/building.tsx`, a pantalla completa y con el celular de costado;
se entra desde **Inicio** y desde **Pisos**, con «Entrar al edificio»): con el proyecto en dos o más de las PCs
vinculadas, es el edificio del juego (`src/office/building.tsx`, otro componente DOM). Tocar una oficina entra a esa
oficina (si es de otra PC, primero pasa a mirarla). Antes iba en un recuadro dentro de Pisos: quedaba chico y, adentro
de una pantalla que se desplaza, arrastrarlo movía la pantalla y no el edificio. Mientras su visor carga se ve la
pantalla de carga del juego (`onReady`), no un recuadro en blanco. Su lógica,
su dibujo y su arte también se copian del panel (`building.ts`, `building-draw.ts`, `art/building-atlas-clara.ts`). Las
oficinas y los frentes se arman del lado nativo (`src/lib/use-building.ts`, lo mismo que usa Pisos) con el resumen de
cada PC, por el puente, y el tablero del proyecto, y cruzan en JSON; de vuelta llega lo que se tocó. No pide nada nuevo a la PC: no hubo que
sumar rutas a la lista cerrada. Detalle: [16 · La Oficina](16-oficina.md), «El edificio».

**Lo que la Oficina del celular tiene igual que la del panel** (además del juego, que es el mismo código): el **mazo de
cartas** de cada agente en su ficha y los **logros** al terminar (`src/office/cards.tsx`; las cartas las pide cada 15 s a
`GET /api/runs/<id>/cards` y los logros salen de la foto del mundo, `OfficeSnap.achievements`), y el **chat como parte
del juego** (`src/office/chat.tsx`): mientras el agente responde se ve lo que va haciendo y cuánto lleva (la actividad
posterior a tu mensaje, con `tidyActivity`), hay **pedidos rápidos** arriba de donde escribís, y la pantalla le pasa a la
escena (`chatSay`) lo que va haciendo y lo que respondió, para que su agente lo diga (`chatDoing`, `setChatting(…,
answer)`). Con el chat minimizado, la respuesta aparece en un globo **sobre su pastilla** con «Ver completo» (en el
panel el globo va sobre el agente: en el celular la escena es un componente aparte y la pastilla es nativa). Los puestos
(el escritorio con sus monitores, la videollamada entre agentes) y todo el arte vienen con el juego copiado.

**Armar el APK (EAS):** EAS sube el repo desde la raíz de git y solo lee el `.easignore` de la raíz: ese archivo
deja pasar solo `mobile/app` (sin `node_modules`, `.expo`, `android`, `ios`) e incluye `google-services.json` (~1 MB
en vez de ~400). Para ver qué sube sin gastar un build: `npx eas-cli build:inspect -p android -e preview --stage
archive --output <carpeta>`.

Guías: [`docs/es/celular/desarrollo-local.md`](../celular/desarrollo-local.md),
[`docs/es/celular/puente-opensoma.md`](../celular/puente-opensoma.md),
[`docs/es/celular/notificaciones.md`](../celular/notificaciones.md),
[`docs/es/guia/08-celular-puente.md`](../guia/08-celular-puente.md), [`docs/es/guia/09-celular-app.md`](../guia/09-celular-app.md).
