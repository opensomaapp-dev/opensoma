# 07 · Panel (`panel/`)

El panel es toda la interfaz de opensoma: una app **Next.js 16 (App Router) + React 19 + Tailwind**, que corre en
`localhost` dentro de opensoma (no hay versión web: para programarla se puede levantar con `next dev`). No tiene usuarios ni base de datos: lee y escribe
los archivos del proyecto abierto.

> ⚠ Next 16 tiene cambios grandes respecto de versiones anteriores. Antes de tocar rutas, *proxy* o configuración,
> leé la guía que trae el paquete: `panel/node_modules/next/dist/docs/` (ver `panel/AGENTS.md`).

## Capas

```
navegador
  components/<área>/*.tsx      pantallas y piezas ("use client"), datos con @tanstack/react-query
        │ fetch
  lib/api/*.ts                 cliente: una función por endpoint (parseJson → ApiError con el mensaje del servidor)
        │ HTTP /api/...
  app/api/<recurso>/route.ts   rutas: validan (zod), llaman a lib/fs y devuelven JSON (errorResponse)
        │
  lib/fs/*-fs.ts               servidor: lee/escribe el proyecto; reutiliza el motor con  @opensoma/* → ../engine/src/*
        │
  engine/src/ (motor de opensoma)     loadTeam, collectConsumption, requestChanges, …
```

- **El panel no duplica lógica del motor.** Importa los módulos `.mjs` con el alias `@opensoma/*` (por ejemplo
  `import { collectConsumption } from "@opensoma/run/observability.mjs"`). `turbopack.root` apunta a la raíz del
  repo para que eso funcione.
- `getProjectRoot()` (`lib/fs/packs-fs.ts`) = `SKILLFORGE_PROJECT_ROOT` (lo pasa opensoma) o el directorio actual.
- [`src/proxy.ts`](../../../panel/src/proxy.ts) protege `/api/*` con las reglas de `lib/request-guard.ts`: `Host` local
  (corta el DNS rebinding), `Origin` igual al del panel **con su puerto** (otra web, u otra página servida en la misma
  PC, no puede pedirle nada), nada con `Sec-Fetch-Site` `cross-site` o `same-site` y, cuando lo levanta opensoma, la
  credencial de ese arranque en el encabezado `x-opensoma-token` (`lib/panel-token.ts`: opensoma la pasa en
  `OPENSOMA_PANEL_TOKEN`, se lee una vez y se saca del entorno para que no la hereden los agentes). La única excepción
  es la vuelta del login OAuth (`GET /api/tools/oauth/callback`), que solo necesita el `Host` local. Con `next dev`,
  sin opensoma, la credencial no se exige.

## Rutas (`src/app/`)

```
app/
  layout.tsx, page.tsx              raíz → redirige a /home
  (app)/layout.tsx                  AppShell: Sidebar + PanelUpdateNotice + proveedores
  (app)/home                        tablero de inicio (KPIs, consumo, sesiones recientes)
  (app)/sessions                    Sesiones (lista paginada de a 10)
  (app)/sessions/[id]               una sesión en vivo (RunLive); /revision: el revisor de la entrega
  (app)/teams                       equipos instalados (predeterminado, quitar, editar) y los de los packs
  (app)/teams/architect             Armar con IA (uno o varios equipos, ensayo, guardar como pack)
                                    (components/architect/ArchitectPage.tsx: la propuesta con su resumen en números,
                                    pestañas Equipo / Propuesta / Skills y reglas / Lo que pediste, y las acciones a la
                                    derecha: InstallPanel, ChangeRequest, SaveAsPack)
  (app)/teams/build                 editar un equipo (components/team/TeamEditor.tsx): las etapas a lo ancho, una debajo de
                                    la otra; en «Por cada tarea», quienes hacen y quienes revisan; los roles de una familia
                                    (redactor-1…8, blocksOf/familyOf) en un grupo que se pliega desde FOLD_FROM (4)
  (app)/tasks                       Avance: sesiones y tareas en una lista compacta, con filtros (/board redirige acá)
  (app)/specs                       especificaciones
  (app)/memory                      Memoria del proyecto: Cerebro, Arquitectura, Explorar, Galaxia y Notas (ver doc 06)
  (app)/code                        editor tipo VS Code (Monaco + terminales + chat con agente + comentarios)
  (app)/chat                        chat directo con una herramienta
  (app)/observability               consumo de IA: KPIs, gráficos, llamadas (paginadas de a 25 en el servidor) y
                                    lecturas de archivos (cuánto releen los agentes)
  (app)/office                      la Oficina: el equipo de una sesión como una oficina en pixel art (ver «La
                                    Oficina» y el doc 16)
  (app)/floors                      Pisos: este proyecto en todas las PCs de la cuenta (components/floors/: el edificio,
                                    el tablero compartido, costos, la marcha, organización, auditoría; ver doc 18)
  (app)/tools                       dirección vieja: redirige a /integrations (Configuración → Integraciones)
  (app)/phone                       dirección vieja: redirige a /mobile (Configuración → Mobile, conectar el celular)
  (app)/(config)/…                  Configuración con pestañas: settings, keys, integrations, consoles, mobile, welcome
  (app)/(project)/…                 Proyecto con pestañas: packs, templates
  mini                              la oficina de una sesión sola, sin menú ni barra (?run=<id>): la muestra el inicio
                                    de opensoma en su ventanita (va fuera de (app))
  api/…                             una carpeta por recurso (runs, team, teams, board, shared-board, audit, specs, code,
                                    observability, …)
```

Los grupos `(config)` y `(project)` no cambian la URL: comparten un `layout.tsx` con `SectionTabs`.

## Menú

[`components/layout/Sidebar.tsx`](../../../panel/src/components/layout/Sidebar.tsx): grupos **Inicio · TRABAJO**
(Sesiones, Avance, Especificaciones, Memoria, Código, Chat, Observabilidad, Oficina, Pisos) **· EQUIPOS** (Equipos,
Armar con IA, Proyecto) **· Configuración**. Cada ítem tiene su función `match(pathname)` para marcarse activo.

## La Oficina

Es parte del panel: el juego en `src/lib/office/` (sin React, se copia al celular), sus pantallas en
`src/components/office/` y sus hooks en `src/lib/hooks/` (`use-office.ts`, `office-preferences.ts`). Qué hay en
cada archivo y cómo se integra: [16 · La Oficina](16-oficina.md). Acá, cómo funciona por dentro.

**Oficina**: el equipo de una sesión
dibujado como una oficina futurista con robots, en vista isométrica. Tiene su propio motor de juego (`engine.ts`, sin
React), que convierte los eventos de `events.jsonl` en robots: `step_started` → trabaja en su puesto (`desk.ts`: sin escritorio ni asiento, porque el robot trae su teclado; un
la consola en el piso (un riel en arco con el proyector, la pieza `puesto` de Blender), el aro del emisor y tres paneles holográficos en arco que envuelven al robot: dos animados según lo que hace: IDE, consola, documentación o resultados de
pruebas, elegidos por su última actividad; sin divisiones entre los puestos: la sala queda abierta), `handoff` → lleva el cubo de datos por los pasillos hasta el puesto del otro, `person_question` → levanta
la mano, `gate` → espera en la puerta de la persona (y la persona aparece al lado), `tool_limit` / `tool_failed` →
cambio de turno, `waiting_limit` → se queda sin batería, `handoff`, `question` y `answer` → además, lo pendiente: `world.links` con `addLink` y `resolveLinks`, dibujado por `drawLinks` (hilo en arco e ícono sobre el robot) y `drawRipples` (la onda del puesto que recibe; sus pantallas parpadean en `desk.ts`), ver [`office/FLOWS.md`](oficina/FLUJOS.md) F9; `verify_*` → el rack (`drawRack`: dos gabinetes dibujados con código, uno por baldosa de ancho del mueble, con leds que siguen `world.rack.state`) y el dron, y la pantalla de pruebas
cuenta las que pasaron y fallaron, `consumption_alert` → la pantalla de consumo se pone en rojo, `run_status: done` →
festejan frente al pizarrón. Sin trabajo un rato, cada robot va a cargarse a su base. Lee los eventos de forma
defensiva (un evento nuevo o incompleto se ignora) y **solo lee** (`GET /api/runs`, `GET /api/runs/<id>?since=N`,
`GET /api/observability`), salvo el **chat con un agente** (`AgentChat.tsx`, se abre desde la ficha): usa la misma
API que el chat de la pantalla de la sesión (`/api/runs/<id>/chat`) y sus adjuntos (`components/chat/attachments.tsx`),
así que la conversación queda en la sesión. Puede haber un chat por agente: la página guarda la lista; el desplegado va
al costado y los demás son pastillas abajo, todos en el mismo contenedor (minimizar no los reinicia) y todos siguen
leyendo, también con la ventana en segundo plano: si llega una respuesta del agente con el chat minimizado, la pastilla
avisa hasta que lo abrís.

**Los flujos de la sesión** (diseño en [`office/FLOWS.md`](oficina/FLUJOS.md), construidos por partes). Cada animación sale
de un evento real. El ciclo de una tarea (parte 1): con `task` → `running` el robot va al pizarrón y la tarjeta queda en
su columna anterior (`world.held`) hasta que la toca (paso `card` de su plan); `holder` (en `TaskInfo`) dice quién tiene
el cubo, y cuando arranca otro rol en la misma tarea (`step_started`) el que lo tenía se lo lleva (el motor no manda un
evento propio para ese pase). `handoff` es siempre una devolución: cubo naranja (`carryKind: "back"`), `returns` +1, el
cartel «Vuelta N» (`world.deskNote`) y, si quien devuelve no es un rol (la verificación, la integración), el dron lo trae
desde el rack (`world.drone`); antes eso creaba un robot «verificación». `task` → `done` lo lleva el último al pizarrón
(verde); `blocked`, la tarjeta en rojo y el motivo; terminada con motivo = salteada. Las copias en paralelo (`rol·2`)
aparecen con destello (`spawn`) y se desvanecen al terminar (`fade` → `away`, sin borrar su puesto: se reusan). Ninguna
animación le corta otra a un robot (`canWalk`): si no puede caminar, se muestra sin caminar. Aplicado de una (`instant`),
nada camina. Pruebas: `test/flows.test.mjs`.

Partes 2 a 5 (todo [`office/FLOWS.md`](oficina/FLUJOS.md)): **Vos** es un personaje (`world.boss`) con su propio plan (`bossDo`: entra, hace sus
pasos —`anim` con una fila de su hoja, `pick`/`drop`, `table`, `sayTo`, `aside`— y se va con `hide`); la mesa es
solo de Vos: los robots trabajan en su puesto (también los que planifican; una pregunta entre roles es ir al puesto del
otro y volver) y `actor.meeting` solo los lleva al rack, que `homePoint` toma como su lugar;
quiénes planifican, cierran y entregan vienen de `OfficeRunInput.stages` (del `teamSnapshot`); las tarjetas nuevas
aparecen solas con un brillo (`postCard`); la plaquita de la herramienta aparece solo durante un efecto de
`actor.toolFx`; el dron puede viajar sin cubo (escanear), dar la vuelta grande
(`world.lap`) o traer cosas desde la ventana (`flyTo`); la entrega vuela con `world.flight`; el informe queda en
`world.table.report`. Pruebas: `test/flows2.test.mjs`. **En vivo**, `source.ts` aplica el estado de la sesión
después de los eventos del mismo lote (un item `sync` al final de la cola). Si la primera lectura no trae estado (la sesión recién lanzada todavía no escribió `state.json`, o se leyó justo mientras se escribía), espera y vuelve a leer avisando `waiting` (la pantalla de carga, `Loading.tsx`, dice «Arrancando la sesión»); solo si la sesión no pudo arrancar (`startFailed`) muestra el error. El pizarrón lleva las tareas del equipo (`state.tasks`) y las del cierre (`state.closeTaskInfo`), como el tablero de Sesiones. Al salir de la pantalla, `source.ts` guarda el mundo de esa sesión (en memoria y en `localStorage`, `opensoma.oficina.<id>`, cada 3 s y al salir; vence a las 6 h) con el último evento animado; al volver lo retoma y lee solo lo nuevo (si la orden leída no coincide, se arma de cero). Con la sesión detenida o frenada, los robots sin trabajo no se van a sus bases, y el paso que estaba en curso se da por cortado (`cutSteps`: opensoma no escribe su `step_finished` y lo rehace al retomar, a veces con el mismo número y otro rol), así su robot no queda trabajando para siempre. Al abrir en vivo, la historia se aplica de una salvo lo del último minuto (`RECENT_MS`), que se anima: con la sesión recién lanzada se ve a Vos entrar con la orden. La consola (`Console.tsx`) usa `ActivityFeed` (exportado de `RunLive.tsx`, con `bare`) y `ExchangesList` (de `ExchangesDialog.tsx`), y lee con `useRunStream`, como la sesión. La pantalla (`OficinaPage`) decide qué
mostrar al entrar (FA): la sesión trabajando, la última si quedó frenada o esperándote, o `NuevaSesion` (el formulario
`components/runs/NewRunForm.tsx`, el mismo de Sesiones, con el equipo descansando atrás); `NextSteps.tsx` es la barra
y la ventana de FR, con los mismos componentes de la sesión (`GatePanel`, `ResumeButton` y `StopButton`,
exportados de `RunLive.tsx`; `PersonQuestions` y `RecoveryPanel`, de sus archivos en `components/runs/`; cuando una acción sale bien, `onActed` cierra la ventana y la
página pone `Cargando` en su versión `glass`, sobre el juego borroso, hasta que `world.version` sube con el evento de lo
que elegiste o cambia lo que la sesión espera, o a los 15 s; en el celular, igual, con la escena borrosa por `blur`), y `Informe` muestra el `ENTREGA.md` (`DeliveryReport`). La
pantalla de la sesión tiene «Ver en la Oficina» (`VerEnLaOficina`, en `components/office/ViewInOffice.tsx`). Mientras le escribís y el agente responde, la pantalla avisa al motor (`setChatting`): el
robot va a su puesto y trabaja; al terminar el chat, si fue el chat el que lo puso a trabajar, vuelve a quedar libre
(un paso de la sesión que llegue mientras tanto lo toma ese mismo robot, sin crear otro). Las ventanas holográficas (`holo.tsx`) son de vidrio negro con brillo cian. La ficha muestra la
herramienta y el modelo de cada agente: lo que dice el evento o, si no, lo último que informó su herramienta
(`agents` de `stats.ts`, de las llamadas de la observabilidad).

**La sala crece con el equipo.** El piso es una grilla de baldosas (`layoutRoom(n)`): un puesto de 2 × 2 por robot en
filas con pasillos, una base de carga para cada uno adelante (sin zonas, en una sola fila: la sala se ensancha para que
entren todas, porque en una segunda fila los robots de adelante tapan a los de atrás; si con zonas un pasillo necesita
más de una fila, van en tresbolillo), el pizarrón y la puerta en la pared derecha, la ventana y
los **tubos de luz** del techo (`byTube` en `engine.ts` decide si un pase o una consulta va por el tubo: siempre si quien la manda no puede caminar y, si no, alternado con caminar según `world.tubeTurn`; `sendTube` suma la cápsula a `world.tubes`, el `tick` avisa al llegar y la saca después de `TUBE_FADE_MS`; `drawTubes` dibuja el tubo solo mientras viaja), el **robot de limpieza** (`cardSettled` llama a `litter` cuando una
tarjeta llega a «Hechas»: deja papelitos en `world.scraps` delante del puesto; `tickCleaner` lo saca de su base,
`dockOf`, lo lleva al papelito más cercano, barre de a uno y cada uno pasa a `world.sparks`, una chispa (sale de la aspiradora después de `SUCK_MS`: mientras tanto el fragmento va en espiral hacia ella, `drawSucked`, por encima de todo para que no lo tape; los papelitos se dibujan como fragmentos de datos con `drawShard` y caen girando desde `Scrap.born`, que no se pone al armar lo que ya pasó) que `drawSparks`
hace volar hasta la columna «Hechas»; después festeja y vuelve; `settle` deja el piso limpio. Su hoja `limpieza` es más
chica que la de un robot: trae su `celda` en el atlas, que `robot()` de `sprites.ts` respeta), el **ascensor** (antes teletransportador; al lado de los racks. El arte `ascensor` va detrás del robot, `drawPortal`, y el vidrio, los anillos, el haz y la tapa por delante, `drawLiftFront`; `liftRise` dice cuánto subió quien viaja y `LIFT` guarda las medidas del modelo. `portalOf`: las copias en paralelo llegan ahí con `arriveByPortal`, salvo al armar lo que ya pasó; un cambio a una herramienta de respaldo hace `beamSwap`: ir, el paso `beam` que lo desvanece y lo vuelve a mostrar en `BEAM_MS`, y volver; `drawPortal` y `drawPortalBeam`) y la **máquina de café** (`coffeeOf`; `coffeeBreak` en el `tick` manda por café al que espera sin cupo o con una consulta para vos más de `COFFEE_AFTER_MS`, como mucho una vez por minuto y solo con la sesión andando; vuelve con `Actor.cup`; `drawCoffee`, `drawCup`. Los campos nuevos del robot son opcionales, como los del mundo), el **mapa del código** sobre la mesa (`codeMap` en `engine.ts`: los archivos que nombran las acciones de las herramientas, `fileOfActivity`, con quién y cuándo los tocó; junta la ruta completa y la relativa del mismo archivo y marca conflicto si dos robots lo cambian con menos de 90 s entre uno y otro; `drawCodeMap` lo dibuja como un holograma que proyecta la mesa: una ciudad chiquita con un edificio por archivo y un barrio por carpeta; `tableStack` dice cuánto mide de alto, para la hoja del informe, los carteles y el toque), el **propulsor** de cada robot (`drawThruster` en `draw.ts`: sombra, un halo del color del rol sumado al piso con `lighter` que late según el estado y la altura a la que flota, un anillo con tres arcos que giran, la estela de por dónde venía —guardada en un `WeakMap` del dibujo, no en el mundo— y cuatro marcas doradas en la baldosa del elegido), los **logros** (`achievements` en `stats.ts`: las cartas que gana cada rol, con su rareza —`Rarity`— y el número que las explica; salen de las tareas, del consumo y de `world.deeds`, donde `applyEvent` va contando por rol las devoluciones que hizo, las consultas que respondió o hizo, los cambios a una herramienta de respaldo, las entregas y las cartas que usó, también al armar lo que ya pasó. La función solo da ids: los nombres y los textos los pone `Cards.tsx` en el idioma elegido. En la demo, `demoCards` de `demo.ts` inventa los mazos y `cardAct` hace que cada paso use una carta), la **carta usada** (`cardOfActivity` en `engine.ts` reconoce en la actividad de un agente una skill —abre su `SKILL.md` o la pide con «Skill x»— o una integración —`mcp__servidor__acción`, o `servidor.acción` / `servidor_acción` si el rol la tiene—; queda en `Actor.cardFx` durante `CARD_FX_MS` y `drawCardFx` la dibuja al costado de la cabeza, con su nombre en `drawLabels`. `setCards` le pasa al mundo el mazo de cada rol, que la página lee de `/api/runs/<id>/cards`; sin él vale solo lo que se nombra sin dudas. El tablero de opensoma no cuenta), el **cielo de la ventana** (`drawSky` en `draw.ts`, sobre el vidrio del arte —`GLASS`—: franjas de color según la hora de la PC, `hourNow`, o `world.hour` en las pruebas; estrellas, sol, luna, nubes y la ciudad `buildCity`, con ventanitas que se prenden al anochecer), las **luces de las bases de carga** (`drawChargerFx`: libre, un anillo que se abre; ocupada, un arco del color del robot que se llena y destella; es un adorno, el motor no lleva una carga de verdad), tres pantallas de observabilidad (consumo, tareas, calidad) en la izquierda (la de consumo, `drawPowerPanel`, es un tablero de nave: barras por herramienta que suben de a poco y la reserva de cada una, vacía mientras `world.limits` la tenga sin cupo, de `tool_limit`/`waiting_limit` hasta que vuelve a trabajar en un paso): dibujan lo que lee la página cada 15 s
de `GET /api/observability?sesiones=<id>` (lo mismo que la pantalla Observabilidad, solo lectura), resumido por
`stats.ts` (en la demo, números inventados a partir de la oficina); al tocarlas se abre
`ObservabilityPanel.tsx`, holográfico, con gráficos y tablas por agente, herramienta y tarea. Los robots caminan por los pasillos con un
camino de pocas vueltas que esquiva puestos y muebles (`route`). `draw.ts` proyecta todo en isométrico, ordena de
atrás hacia adelante, inclina lo de las paredes y encuadra la cámara para que lo que hay en la sala (paredes, puestos, bases y
muebles) llene el lienzo a todo el ancho, aunque la punta de adelante del piso quede afuera; también
tiñe la escena con la **luz de ambiente** del estado de la sesión (`ambientOf` en `engine.ts` elige el color, de lo más urgente a lo menos; `drawAmbient` lo dibuja desde los bordes y el techo con un fundido entre colores), sabe qué hay en cada punto de la pantalla (`hitOffice`) y dónde está la cabeza de cada robot (`actorScreen`). Cuando la sesión que se está mirando pasa a `done`, `OficinaPage` abre la **pantalla de fin de nivel** (`LevelComplete.tsx`; una que ya estaba terminada al abrirla no, pero queda el botón «Resultado»), con lo que calcula `levelResult` (`stats.ts`, sin React) de la oficina y su observabilidad. Tocar un
robot abre su **terminal holográfica** (`Terminal.tsx`): HTML encima del lienzo que sigue al robot en cada cuadro
(mueve su posición con `requestAnimationFrame`, sin volver a dibujar React), con un haz de luz desde su cabeza (un cono SVG con degradé que se abre hasta el borde de la terminal, con paquetes de datos que viajan por dentro, movidos en el mismo cuadro); muestra
las líneas que guarda el motor en `Actor.term` (acciones, lo que escribe, inicio y fin de cada paso; las últimas
`TERM_MAX`, también las de antes de abrir la Oficina). Se pueden tener hasta tres abiertas. Tocar el rack abre la
**verificación** (`Verification.tsx`, en un `HoloDialog`): sale de `world.verifs`, que el motor arma con `verify_started`
(tarea, comando, quién la llevó, hora) y completa con `verify` (pasó o no, `durationMs` y el final de `output`); se
recuerdan las últimas `VERIFS_MAX` con hasta `VERIF_OUTPUT_MAX` caracteres de salida, porque el mundo se guarda en el
navegador. Tu puerta (sin nada que aprobar) también abre un `HoloDialog`. **Varias oficinas:** con el proyecto en dos o más PCs, la Oficina arranca en **el edificio**
(`BuildingScene.tsx`, `lib/office/building.ts`, `lib/hooks/use-project-building.ts`): una oficina por PC y los frentes
del tablero en la planta baja, para lanzarlos desde ahí ([16 · La Oficina](16-oficina.md), «El edificio»).
**Equipos grandes** ([`office/BIG-MAP.md`](oficina/MAPA-GRANDE.md), paso 1): si la sala
entera no entra en la pantalla con el zoom legible (`LEGIBLE`, píxeles de pantalla por píxel de arte), el lienzo de la
pantalla Oficina crea una cámara (`camera.ts`) y la anota en el mundo (`attachCam`, un `WeakMap`: no se guarda ni la ve
el motor). `viewFor` de `draw.ts` la usa en el dibujo, en `hitOffice` y en `actorScreen` (las terminales); sin cámara
(equipo chico, la ventanita, el celular) es `viewOf`, que encaja la sala entera. En cada cuadro, `stepCam` decide si
manda y viaja suave hacia lo que mira: «seguir la acción» (`interest`: tu aprobación, una consulta, algo trabado, Vos,
un pase o el rack, quien acaba de hablar; se queda `DWELL_MS` salvo que aparezca algo más importante), el robot tocado
o nada si la moviste a mano (arrastrar, flechas; la rueda acerca o aleja con topes). Con cámara, los puestos y robots
fuera de cuadro no se dibujan (`visibleRect`). Ojo con `shadowBlur`: es caro para la placa de video y se aplica a cada
primitiva dibujada mientras está puesto; las pantallas de los puestos (`desk.ts`) lo usan solo en el fondo, y con
la cámara encendida (equipo grande) no lo usan (con 50 agentes, ponerlo en cada rayita bajaba el dibujo a 7 cuadros por
segundo, y aun solo en el fondo, con 24 puestos trabajando, a 20). El minimapa (`minimap.ts`) se dibuja en el mismo cuadro. Desde `ZONED_FROM` puestos, `layoutRoom` arma la
sala **por zonas** (paso 2): la zona de cada puesto sale de `zoneKeyOf` (las etapas del equipo, `world.stages`:
planificación; cierre y entrega; y los que trabajan, agrupados por rol sin el número del final), de atrás hacia
adelante, cada una un rectángulo con sus puestos y un pasillo detrás con las bases de carga de los suyos
(`room.chargers` va por puesto, no por robot). Las zonas chicas comparten franja (`packZones`, con `ZONE_GAP` columnas libres entre ellas y `BAND_GAP` baldosas de
piso libre entre una franja y la siguiente, para que no quede amontonada) y el ancho se elige para
que la sala quede lo más cuadrada posible (una tira larga obliga a recorrerla de punta a punta). `room.zones` guarda cada zona (con `yc`, donde empieza su pasillo); `drawZones` dibuja su piso con código (tinte y
cuadrícula de su color con lucecitas en los cruces; el pasillo, más oscuro, con su borde), y el
tablero de cada zona va colgado en la **pared izquierda**, a la altura de su zona (`WallItem` de tipo `zoneboard`, con
`zone` y el número de zona en `index`; `layoutRoom` los ubica uno detrás del otro sin pisarse y `drawZoneWall` los
dibuja con código, con el marco del color de la zona). Al principio era un tótem parado o flotando en la punta del
pasillo, pero en la vista isométrica tapaba los puestos de atrás; en la pared, que queda al fondo, no tapa nada. Por
zonas, las tres pantallas de observabilidad pasan a la pared derecha, entre el rack y el pizarrón (la sala tiene al
menos 28 de ancho), y en los tramos libres de esa pared `layoutRoom` pone el **avance por zona** (`progress`, en el tramo más largo: `drawProgressWall`, una barra por zona con lo hecho, lo que está en curso y lo trabado) y el **cartel de noticias** (`ticker`, en el otro tramo si alcanza o más alto sobre el avance: `drawTickerWall`, lo último de `world.feed` corriendo); los dos tienen alto fijo (`fixed` en `WALL_ART`) y abren el pizarrón. La punta del pasillo sigue libre (`zone.sign`: `basesPerRow` deja ese último lugar sin base) y ahí
termina la senda. El tablero de la zona (`zoneBoards` en el motor, solo para mostrar: la zona del robot que la está trabajando la cuenta en curso; si nadie,
la de su responsable si está trabada, o la del cubo, o la de su rol, en su columna; las zonas que ya hicieron su parte,
como hecha, salvo las que vienen después si la tarea volvió atrás; `zoneTasks` da la lista de cada zona, y tocar su tablero
(`hitOffice`: `{ kind: "board", zone }`) abre `TableroTareas` con solo esas tareas, con el estado real de cada una como el
pizarrón completo) y el pizarrón de la pared (`drawBoard`) queda como resumen con
los totales; con un equipo chico (sin zonas) no cambia nada. El marco del tablero late y titila en rojo si hay una trabada; no
lleva cartel con el nombre (sin `shadowBlur`). El minimapa pinta las
zonas. Un pase a otra zona, o a más de 10 baldosas, va siempre por el tubo (`byTube`). **Avisos al borde** (paso 3):
`edgeAlerts` da, para quien espera tu aprobación, te consulta o se trabó y quedó fuera de cuadro, el punto del borde
en la dirección de su robot; el lienzo los muestra como botones (la lista con React, la posición en cada cuadro con
refs) y tocarlos llama a `focusOn`, que pone la cámara a seguir a ese robot. `focusOn` también lo usan los atajos
«Ver en la oficina» de la ficha y los robots de una tarea en el pizarrón (`locate` en `OficinaPage`, que además abre
su terminal). Para verlo sin un
proyecto: Demo → **Equipo grande** (`demoBigRun` de `demo.ts`, la fuente `demo` con `big`): unos 50 agentes generados con
código, donde cada tarea es una cadena dev → tester → revisor y quien prueba o revisa no se pisa (sin copias en paralelo). Las ventanas de la escena
(la consola, el chat, las terminales y las holográficas de `HoloDialog`) se **mueven y se agrandan** con `window.tsx`:
se arrastran desde la franja de arriba (fuera de botones y campos, `onGrip`), se agrandan desde la esquina de abajo a la
derecha (`Esquina`) y vuelven a lo de siempre con doble clic arriba. Lo elegido se guarda por ventana en `localStorage`
(`opensoma.oficina.ventana.<id>`) y se aplica con `clamp`/`min` en CSS, así entra aunque la pantalla se achique. La
terminal se mueve en cada cuadro: movida (o agrandada) deja de seguir al robot y queda ahí (el haz lo sigue apuntando);
su tamaño se recuerda para todas, el lugar no. Las tarjetas del pizarrón se deslizan a su columna nueva
cuando cambia una tarea; al tocarlo se abre `TaskBoard.tsx`, un holograma (el estilo es `holo.tsx`, el mismo de la ficha de cada
agente, `AgentCard.tsx`, que se abre desde la terminal de un robot; siempre oscuro: lleva la clase `dark`) con las
tareas por columna (con desplazamiento) y, al tocar una, el mismo detalle de la pantalla de la sesión dentro del
holograma, con «Volver al pizarrón» (`TaskDetailView` de `components/runs/TaskDetailDialog.tsx`, que solo lee; el
diálogo de la sesión usa esa misma vista). Cada tarea muestra los robots de quienes trabajaron en ella
(`taskInfo.workers`, en orden de llegada) con `RobotAvatar.tsx`, que dibuja el mismo modelo y color que en la oficina
(`robotOf` de `draw.ts`). En «Lo que hizo el equipo» del detalle, cada paso lleva el robot de su agente (o los
dos, en devoluciones y consultas): `TaskDetailView` acepta `renderAgent(rol)` y la Oficina le pasa `RobotAvatar`; la
pantalla de la sesión no lo pasa y se ve como siempre (el panel no depende del módulo). En la
demo no hay una sesión que leer: el detalle sale de lo que guarda el motor de cada tarea (`taskInfo`: título,
responsable, verificación e historial). El piso va con código (vidrio oscuro con una cuadrícula de neón fina), no con el arte de
baldosas: la textura pixelada se veía cargada y apagaba lo de encima.

| Pieza | Dónde se engancha |
|-------|-------------------|
| Pantalla `/office` (el juego a pantalla completa: en vivo, repetir una sesión con su ritmo comprimido, o una demo con un equipo inventado; el detalle y el diario en ventanas emergentes) | `src/app/(app)/office/page.tsx` |
| Ítem del menú | `/office` en `Sidebar.tsx` |
| Título de la barra y ventanita que aparece sola cuando una sesión trabaja (lee la lista cada 15 s solo si está prendida) | `TITLES` y `<OficinaFlotante />` (`components/office/OfficeFloating.tsx`) en `AppShell.tsx` |

**El arte** es propio de opensoma: una oficina futurista isométrica con robots, generada con Qwen según [los pedidos de arte](oficina/PEDIDOS-DE-ARTE.md). Lo que
devuelve Qwen va a `art/raw/`; `art/clean.mjs` (con `sharp`) le quita el fondo magenta, lo achica a la medida
del juego (una baldosa del piso mide 32 × 16) guardada al doble de resolución (`ESCALA = 2`, que el atlas le
pasa al juego: así en pantalla queda casi 1 a 1 y no se ve tan pixelado), deja los bordes duros y arma una sola imagen con todo en
`art/atlas.ts` (un `data:` PNG con el lugar de cada pieza). Un robot que solo tiene su imagen base
(`robot-N-base.png`, todavía sin animaciones) entra quieto y el juego lo hace flotar. Como Qwen hace cada fila de
animación con otro zoom y con cosas alrededor (fuego, brazos, teclado), cada fila se escala para que el robot ocupe lo
mismo que en su imagen base (por la cantidad de píxeles opacos), en celdas de 48 × 56 para que entren las poses anchas;
y cada cuadro se limpia por separado (Qwen a veces los separa con una línea fina que encierra el fondo). El
color del fondo es el más repetido en todo el borde de la imagen, no el de las esquinas: una estela o unas chispas
pueden caer justo en una esquina. Cada rol toma
un modelo en orden; con más roles que modelos, `sprites.ts` los repite con **otro color**: gira el tono de lo que tiene
color (`shiftHue`, lo blanco, gris y negro queda igual) y guarda la hoja recoloreada para no rehacerla en cada cuadro.
Un modelo nuevo (`robot-7-base.png`…) entra solo, sin tocar código. Vos (la persona) también tiene hoja animada:
`vos-fila-1..9.png` arman `vos-hoja` (con `vos.png` como tamaño de referencia; `vos.png` sigue siendo la pieza quieta
de los avatares), que `loadArt` no cuenta como modelo de robot; `bossRow` elige la fila (escribiendo si chateás,
pensando si hay consultas, quieto si falta tu aprobación) y, sin la hoja, se dibuja la pieza quieta. `sprites.ts` la carga en su propio pedazo de código (no
pesa en el resto del panel), busca lo dibujado de cada pieza (para que baldosas y paredes se toquen sin huecos y lo de
encima caiga justo en el pizarrón y las pantallas) y elige el cuadro de cada robot: 9 animaciones de 4 cuadros (flotando, trabajando,
yendo hacia adelante o atrás, con el cubo, levantando la mano, festejando, sin batería y cargándose, error); si
falta una, usa la más parecida. `draw.ts` usa cada pieza que exista y dibuja con formas la que falte, así que
con `atlas.ts` en `null` la Oficina igual se ve completa. Lo que cambia con la sesión (tarjetas del tablero, gráficos,
código del monitor, luces) siempre va con código encima.

El juego tiene sus pruebas en `src/lib/office/test/` (`npm test` en `panel`, Node 22.6 o más nuevo: carga el
`.ts` sin compilar).

## Piezas compartidas que conviene reusar

| Pieza | Para qué |
|-------|----------|
| `components/ui/pager.tsx` | Paginador (página, total, tamaño, "cargando"). Dos formas: en el servidor con `?pagina=N` y `placeholderData` para no parpadear (las llamadas de Observabilidad), o en el navegador con `usePaged(lista, tamaño, seguir?)` para listas que ya llegaron enteras: vuelve a la página 1 solo si cambia la cantidad (no al refrescar los números) y `seguir` lleva a la página de una fila elegida con el teclado. Sesiones corta su lista de a 10 en el navegador con el mismo `Pager`. Lo usan las tablas de Observabilidad (por sesión, equipo, rol, modelo, lecturas, salidas gigantes), `DataTable` (Packs: de a 20) y los diálogos de consumo y de cambios de herramienta de una sesión. **Toda tabla o lista que pueda crecer lleva paginador**, nunca un corte fijo con `slice(0, N)` |
| `components/runs/RunLive.tsx` | Actividad en vivo de una sesión: cada evento del motor tiene su `case` (`tool_failed`, `tool_rescue`, `tool_limit`…). Un evento nuevo del motor se suma a `types/run.ts` y acá |
| `components/runs/ModelSwitchesDialog.tsx` | Cambios de herramienta o modelo de una sesión, con su motivo |
| `components/runs/SpecFilesField.tsx` | Especificación **Archivos** de la nueva orden: uno o varios archivos (el pedido y el material), guardados uno por línea en `spec.value`. **Elegir archivos…** llama a `POST /api/specs/pick`, que abre el diálogo de archivos del sistema (`native-pick-cli.cjs document`, proceso aparte con `@bindrs/rfd`, selección múltiple; solo desde localhost, porque el diálogo se abre en la PC del panel). Lo que esté fuera del proyecto se copia a `specs/fuentes/` (si ya hay otro distinto con ese nombre, le suma `-2`, `-3`…): el equipo lee cada archivo por su ruta dentro del proyecto. `startRun` (`runs-fs.ts`) valida que existan todos |
| `components/runs/RoleAvatar.tsx` | Avatar de un agente: siempre el mismo robot (no se deduce el oficio del nombre: los equipos son de cualquier área). `agentColor(id)` da el color preferido por hash del nombre; `agentColors(ids)` reparte los de un equipo sin repetir (si el preferido está tomado, el siguiente libre, en orden alfabético). Las clases de color están escritas fijas porque Tailwind solo genera las que ve |
| `components/observability/` | `ReadsCard` (lecturas y relecturas), `BigOutputsCard` (salidas gigantes), gráficos y tablas de consumo |

## Nada lento en el servidor del panel

El servidor de Next atiende todo en un solo hilo. Una función del motor que corre programas con `spawnSync`, espera
(el candado del armado) o recorre cientos de archivos lo congela entero: ninguna pantalla carga y ningún botón responde
hasta que termina. Medido en esta PC: ver las herramientas y sus cuentas (`toolsOverview`) tardaba 11–19 s, buscar las
instaladas (`detectTools`) 1 s y armar el equipo puede esperar hasta un minuto a otra sesión.

- `lib/engine-worker.ts` → `engineCall(módulo, función, args)`: corre una función del motor (`engine/src/…`, argumentos y
  resultado en JSON) en un proceso de Node aparte (`ELECTRON_RUN_AS_NODE`), con tiempo máximo.
  `cachedEngineCall(clave, ms, llamada)`: devuelve lo recordado al instante y lo renueva por detrás pasado ese tiempo;
  dos pedidos a la vez comparten la llamada. `forgetEngineCache(prefijo)` lo olvida.
  Con `{ persist: true }` además se guarda en disco (`~/.opensoma/cache/panel/`): al reiniciar el panel, la primera
  pantalla muestra lo último al instante y lo renueva por detrás. `onFresh` avisa cuando llega un valor nuevo.
- Lo que ya va así: herramientas y cuentas (`lib/fs/tools-overview.ts`, 10 min y en disco; Bienvenida pide
  `?revisar=1`), las instaladas (5 min y en disco), el doctor y todo armado del equipo (`lib/fs/team-build.ts`:
  guardar el equipo, plantillas, importar, equipos de packs, cambiar una herramienta con la sesión andando; al
  instalar un pack, sin esperar). El consumo de IA y las lecturas (`lib/fs/consumption.ts`) e Inicio van por temas
  (abajo).
- En la pantalla, cada tarjeta pide sus datos por su cuenta (React Query) y muestra `<Loading>`
  (`components/feedback/Loading.tsx`, ícono girando + qué hace) mientras tanto; el resto se puede usar.

## Pantallas en vivo: caché por eventos (`lib/live/`)

Antes cada pantalla preguntaba todo cada pocos segundos (Inicio cada 5 s, ~1–2 s de trabajo cada vez) y lo lento se
recordaba solo en memoria (revisar las herramientas tardaba hasta 51 s cada vez que se reiniciaba el panel). Ahora:

1. **Vigía** (`lib/live/watcher.ts`): un `fs.watch` por carpeta (recursivo en `.opensoma`, la raíz del proyecto,
   `specs/`, `.git` y `~/.opensoma`) traduce cada archivo que cambia a un **tema** (`sesiones`, `consumo`, `tablero`,
   `equipo`, `chats`, `integraciones`, `planes`, `herramientas`, `git`, `specs`, `memoria`) y le sube la versión (los
   avisos de un tema se juntan 200 ms). Sin `recursive` (Linux con Node 18), mira cada 3 s la fecha de los archivos.
   Vigila siempre la ruta larga (`realpathSync.native`): en Windows, vigilar una carpeta por su nombre corto
   (`PC-LAP~1`) hace que libuv corte el proceso entero.
2. **Memoria por versión** (`lib/live/memo.ts` → `porTemas(clave, raíz, temas, calcular, { maxAgeMs })`): recuerda un
   cálculo con la versión de los temas que lee; mientras no cambien, lo devuelve al instante. `maxAgeMs` es el tope
   para lo que cambia sin dejar rastro (una sesión cuyo proceso se cortó, el día). Lo usan Inicio (`home-fs.ts`, y
   aparte el nombre y la rama de git), el consumo y las lecturas.
3. **Avisos al navegador** (`app/api/events/route.ts`, Server-Sent Events): `{ tema, v }` por cada cambio; al
   conectarse manda las versiones (`hola`). `lib/live/live.tsx` → `VivoProvider` (en `components/providers.tsx`)
   abre una sola conexión y, por cada tema, invalida sus consultas de React Query (tabla `CONSULTAS`), a lo sumo cada
   1,5 s y siempre una vez al final de la ráfaga. Al reconectarse pide lo que cambió mientras tanto.
4. **Preguntar es el respaldo**: `useCada()` → `refetchInterval: cada(5000)`: sin la conexión de avisos, el intervalo
   de siempre; con ella, 6 veces más espaciado (mínimo 1 minuto).
5. **Precalentado** (`src/instrumentation.ts` → `lib/live/prewarm.ts`): al arrancar el servidor, por detrás,
   arranca el vigía y calcula las herramientas, las instaladas y el consumo.

Revisar las herramientas **no** se renueva por cambios de archivos (escribe `cuentas.json`: se dispararía sola); se
renueva por tiempo o con «Volver a revisar», y al terminar avisa el tema `herramientas`. La pantalla de la sesión
(`useRunStream`) y la Oficina leen como antes. Al sumar una pantalla: si su dato sale de archivos del proyecto,
agregá su `queryKey` al tema en `CONSULTAS` y usá `cada(ms)`; si es lento, `porTemas` o `cachedEngineCall` con
`persist`.

## Estilo visual

- Tokens de Tailwind definidos en `app/globals.css`: `bg-panel`, `bg-surface`, `bg-surface-sunk`, `bg-popover`,
  `text-ink`, `text-ink-faint`, `bg-accent`… En modo oscuro los paneles y popups son negros
  (`--popover: var(--panel)`). **Usá los tokens, nunca colores sueltos.**
- Componentes base en `components/ui/` (Base UI + estilo propio): `button`, `dialog`, `select`, `popover`,
  `tabs`, `sonner` (avisos)…
- Íconos: `lucide-react`; herramientas con `ToolIcon` (`public/tools/`); roles con `RoleAvatar`.
- Colores de agentes: `--agent-1…12` y `--agent-N-tint` (claro y oscuro) → `text-agent-N`, `bg-agent-N-tint`. Son la
  única paleta de categorías del panel: usala para cualquier cosa que distinga roles.
- Gráficos: Recharts (observabilidad).

## Idiomas (`src/i18n/`, `messages/`)

El panel está en castellano (la referencia) y en inglés, con **next-intl** sin rutas por idioma (la dirección no
cambia). `src/i18n/request.ts` decide el idioma de cada pedido: el que la persona eligió en **Configuración →
Apariencia → Idioma** (`~/.opensoma/preferencias.json`, `idioma`: `es`, `en` o `sistema`; lo leen y guardan
`readLanguage` / `setLanguage` de `engine/src/lib/preferences.mjs`, por `api/preferences/language`) o, con «sistema»,
el de la PC (`serverLocale()`: el que opensoma pasa en `OPENSOMA_LOCALE` o, sin opensoma, el del proceso). El layout
raíz pone `<html lang>` y el `NextIntlClientProvider`.

- **Casi todos los textos**: `tr("Texto en castellano")` de `src/i18n/text.ts`. El castellano es la clave; el inglés
  sale de `messages/texts/en/*.json` (castellano → inglés, un archivo por área, importados en `index.ts`) y lo que
  falta se ve en castellano. Variables con llaves (`tr("{n} tareas", { n })`) y plurales ICU
  (`{n, plural, one {# sesión} other {# sesiones}}`). Es una función común, no un hook: sirve en componentes,
  ayudantes, constantes y el servidor (mensajes de error de la API). `tx("…")` marca un texto que se traduce donde
  se muestra (`tr(variable)`). Fechas y números: `intlLocale()` y `dateLocale()` (date-fns) del mismo archivo.
- **El menú, los títulos de la barra y Configuración** usan next-intl con claves: `messages/es.json` y
  `messages/en.json` (`Sidebar`, `Titles`, `Settings`), con `useTranslations("Pantalla")` → `t("clave")`.
- `tr()` nunca va en lo que no es texto para la persona: clases, comparaciones (`=== "done"`), encabezados HTTP,
  comandos, nombres de archivos, claves de `localStorage`, ni el contenido que se escribe en los archivos de los packs.
- Las pruebas (`npm test`): `src/i18n/test/texts.test.mjs` junta todos los `tr("…")` / `tx("…")` y revisa que estén
  en el diccionario, con las mismas variables, sin textos de más ni contradicciones; `messages.test.mjs`, lo mismo
  para las claves de next-intl.
- **El idioma en cada lado**: en el navegador, el `lang` del `<html>` (lo pone el servidor antes de cualquier
  script, así también las constantes de los módulos salen bien); en el servidor, `globalThis` (Next carga el módulo
  varias veces por separado), fijado por `instrumentation.ts` al arrancar y por el layout en cada pedido, con
  `serverLocale()` (`src/i18n/server-locale.ts`: la preferencia o, con «sistema», el idioma de la PC, que opensoma pasa
  en `OPENSOMA_LOCALE`). El layout es `force-dynamic`: si no, Next armaría las páginas al compilar, con el idioma de
  ese momento.
- Al cambiar el idioma, Configuración lo guarda y le avisa a opensoma (`window.studio?.idiomaCambiado?.()`), que rearma
  su menú y **vuelve a levantar el panel**: lo que el servidor armó al cargar cada módulo queda en el idioma nuevo.
  Sin opensoma (`next dev`), la página se recarga.
- **El juego de la Oficina** (`lib/office/`) no puede usar `tr` porque se copia al celular: sus textos van marcados con
  «L» (``L`Me pongo con ${task}` ``; `tl(texto)` para uno que llega en una variable) y su inglés está en `EN` de
  `engine.ts`; `test/lang.test.mjs` revisa que no falte ninguno.
- Todavía en castellano: los textos que arma el motor (lo que necesita tu atención, notas del catálogo de
  herramientas, mensajes de las sesiones).

## Integración con opensoma

`lib/studio.ts` tipa `window.studio` (lo expone `desktop/preload.cjs`): terminales, celular, los pisos y la
organización (las otras PCs), dictado, versión nueva del panel y el aviso de cambio de idioma. El panel **siempre** tiene que funcionar sin opensoma (en el navegador, `window.studio` no existe): todo
uso va con `?.` y una alternativa.

## Agregar una pantalla (receta)

1. **Motor** (si hace falta lógica nueva): función en `engine/src/…/*.mjs` + prueba en `engine/test/`.
2. **Servidor**: `panel/src/lib/fs/<cosa>-fs.ts` que la use con `@opensoma/...` y `getProjectRoot()`.
3. **Ruta**: `src/app/api/<cosa>/route.ts` con `export const dynamic = "force-dynamic"`, validación zod y
   `errorResponse(err)` en el `catch`.
4. **Cliente**: `src/lib/api/<cosa>.ts` con `parseJson`.
5. **Pantalla**: `src/components/<área>/<Cosa>Page.tsx` (`"use client"`, `useQuery`) y
   `src/app/(app)/<ruta>/page.tsx` que solo la renderiza.
6. **Menú**: ítem en `Sidebar.tsx` con su `match`.
7. Probar con una compilación aparte (ver [13](13-desarrollo-pruebas-y-convenciones.md)), nunca sobre `.next`.

## Variables de compilación

| Variable | Efecto |
|----------|--------|
| `SKILLFORGE_DIST` | Compila en otra carpeta (`distDir`). Para pruebas: `.next-prueba` |
| `OPENSOMA_STANDALONE` | Con `1`, `next build` deja en `<distDir>/standalone` el panel con solo los archivos de `node_modules` que usa al correr y un `server.js`. Lo prende `desktop/scripts/stage.cjs` al armar los instaladores |
| `SKILLFORGE_SIN_TIPOS=1` | Compila sin revisar tipos (lo usa opensoma al actualizar; tarda la mitad) |
| `SKILLFORGE_PROJECT_ROOT` | Proyecto que muestra el panel |
| `SKILLFORGE_PACKS_ROOT` | Dónde están los packs portables (por defecto `<proyecto>/.opensoma/packs`) |
