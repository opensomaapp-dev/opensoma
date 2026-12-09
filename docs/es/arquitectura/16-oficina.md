# 16 · La Oficina

La Oficina es parte de opensoma: el equipo de una sesión dibujado como una oficina de día, en vista isométrica, donde
cada agente es una persona. Cada rol está en su escritorio, se pasan la carpeta de la tarea, levantan la mano cuando
tienen una consulta para la persona y, cuando piden aprobación, esperan sentados en la sala de reuniones con lo hecho
(con Vos junto a la pantalla; `openGate` les da un asiento con `room`, y si no queda lugar esperan en la puerta). También se ven el cambio de
herramienta (el agente se va en el ascensor y vuelve), el rack de la verificación, las pantallas de consumo,
avance y calidad, el pizarrón con una tarjeta por tarea, la cocina donde descansa el equipo y el festejo al terminar. La sala crece con el equipo y, con un equipo grande, se
arma por zonas con una cámara que sigue la acción. La disposición se decide **al arrancar la sesión**, con el equipo, y no cambia después (`OfficeWorld.layout`): si en el medio aparecen copias en paralelo, la sala sigue igual —mismas columnas, mismo ancho, pizarrón y puerta en su lugar— y el puesto nuevo va en el lugar que sigue (antes, al pasar de 12 puestos, la oficina entera se rearmaba por zonas delante de quien la miraba).

Cómo la ve la persona: [guía · Pantallas](../guia/12-pantallas.md#la-oficina). Cómo se ve cada cosa que pasa en una sesión:
[`oficina/FLUJOS.md`](oficina/FLUJOS.md). El diseño para equipos grandes (zonas, cámara, minimapa):
[`oficina/MAPA-GRANDE.md`](oficina/MAPA-GRANDE.md).

## Cómo se integra

- **Lee lo mismo que la pantalla de la sesión**: `GET /api/runs`, `GET /api/runs/<id>?since=N` y
  `GET /api/observability`. Lo que cambia algo usa **los mismos componentes y la misma API que Sesiones**: arrancar una
  sesión (`NewRunForm`), «Cómo seguir» (aprobar, responder, retomar, detener, destrabar: `GatePanel`,
  `PersonQuestions`, `RecoveryPanel`…) y el **chat con un agente** (`/api/runs/<id>/chat`). No tiene acciones propias.
- **El juego no importa el motor de opensoma** (`engine/src/`): tiene su propio motor (`lib/office/engine.ts`), que lee los
  eventos de `events.jsonl` de forma defensiva (un evento desconocido o incompleto se ignora). Así un cambio en el
  motor de sesiones no rompe la Oficina, y la Oficina nunca cambia una sesión.
- **En el panel**: la pantalla es `src/app/(app)/office/page.tsx`; el menú (`Sidebar.tsx`), el título de la barra
  (`AppShell.tsx`), la ventanita que aparece sola al iniciar una sesión (`OficinaFlotante`, en `AppShell.tsx`) y el
  botón «Ver en la Oficina» de la pantalla de una sesión (`VerEnLaOficina`, en `RunLive.tsx`) la usan como a cualquier
  otra pantalla.
- **En el celular** no está: el juego es solo de la PC. Desde el celular se habla con cada oficina por **Meet** (ver
  abajo).
- **Otras PCs (los pisos)**: con opensoma y la cuenta de opensoma iniciada, el selector **Piso** mira la oficina de
  otra PC de la cuenta. `useOffice(source, piso)` lee la sesión con `leerPiso` (`src/lib/floors.ts`, que pide por
  `window.studio.pisos`), y la lista de sesiones, el consumo y los proyectos de esa PC también. En otro piso no hay
  nada que cambie algo (`localRun` es `null`: sin «Cómo seguir», consola, chat, nueva sesión ni «Ir a la sesión»).
  La pantalla acepta `?piso=<pc>&proyecto=<id>&run=<id>` (la usa **Otros pisos** del inicio de opensoma).

## Dónde está cada cosa

**El juego** — [`panel/src/lib/office/`](../../../panel/src/lib/office). Sin React ni nada del panel
(ni `@/…`).

| Archivo | Qué hace |
|---------|----------|
| `engine.ts` | El motor del juego: arma la oficina (`createWorld`) y la sala según el equipo (`layoutRoom`: puestos, zonas, lo que va en cada pared; `layoutKitchen`: la cocina), aplica eventos (`applyEvent`), anima (`tick`), caminos por los pasillos (`route`), los tableros de cada zona (`zoneBoards`, `zoneTasks`) y las consultas y devoluciones pendientes (`pendingLinks`). También tiene **el idioma del juego**: lo que el juego dice con sus propias palabras (los globos de los agentes, el diario, el pizarrón, las pantallas de la pared, los avisos de la cámara) se escribe en castellano marcado con «L» (``L`Me pongo con ${task}` ``; `tl(texto)` para un texto fijo que llega en una variable) y, con la app en inglés (`setGameLang`, que llama `use-office.ts` con el idioma del panel), sale traducido con el diccionario `EN` (la clave es la plantilla con «{}» en cada valor). Va dentro de `engine.ts` porque el motor no importa nada. La prueba `test/lang.test.mjs` avisa si un texto marcado no tiene inglés y corre una sesión entera en inglés. Lo que es **de la sesión** (el pedido, los títulos de las tareas, lo que escriben los agentes, los nombres de los roles) no se traduce: va como se escribió; por eso la demo, que es una sesión inventada en castellano, muestra su contenido en castellano. Los textos ya guardados en el mundo no cambian al cambiar de idioma. |
| `draw.ts` | Dibuja la oficina en un `<canvas>` (cámara que encaja la sala, paredes inclinadas, de atrás hacia adelante) y dice qué hay en un punto (`hitOffice`). Con código: el piso, las paredes y lo que cuelga de ellas (el pizarrón, las pantallas, la ventana con el cielo de la hora, la puerta, el ascensor), las zonas, el rack, las carpetas, los hilos de lo pendiente y lo que muestran los monitores. Los muebles y las personas salen del arte hecho en Blender (`people.ts`, `art/atlas-clara.ts`). Mientras el arte carga (o si no se pudo cargar) se ve la sala vacía: el piso y las paredes, sin muebles ni personas. El puesto de cada agente es un escritorio con tres monitores y su silla (`drawLightDesk`); con una **consulta o una devolución pendiente** entre dos agentes del equipo, el monitor del medio de cada uno muestra la **videollamada** con el otro (`drawMeet`). Con quién es la llamada lo dice `deskCall`, con `pendingLinks`: solo entre agentes del equipo (lo que viene de la verificación, de opensoma o de la persona no es una llamada) |
| `sprites.ts` | Lo que comparten la sala y el edificio: `Art` (el arte de `people.ts`), `loadLightArt()` (lo carga una sola vez), `frameOf` (qué cuadro de la hoja de una persona va según lo que hace), `bossRow` (qué hace Vos) y `setMyVos` / `myVos` (el Vos de esta PC) |
| `people.ts` | Las personas que se visten y el arte de la sala: el aspecto de cada una (`Look`, `defaultLook`, `resolveLook`), cómo se arma su hoja (`personSheet`, `recolor`) y cómo se dibujan una persona y un mueble (`person`, `lightPiece`). Ver «La sala» |
| `camera.ts` | La cámara: se acerca, se aleja y se mueve (arrastrar, rueda, flechas), sigue la acción o al agente tocado (`stepCam`, `interest`); el dibujo, los toques y las terminales la usan con `viewFor` (de `draw.ts`). El modo de seguir a un agente se llama `"robot"` (el nombre de cuando los agentes eran robots) |
| `minimap.ts` | El minimapa: la sala en chiquito, un punto por agente y el recuadro de lo que se ve |
| `source.ts` | Lee la sesión (en vivo, repetir o demo) y le pasa los eventos al motor. Si la sesión todavía no escribió su estado (recién lanzada), espera y vuelve a leer (`waiting`). **En vivo va al día**: la PC lee cada 2 s; los eventos se animan de a uno, pero si se juntan la cola se apura (`liveDelay`) y, pasados 12 en espera, los más viejos se aplican sin animar; al abrir una sesión que ya venía corriendo solo se anima lo de los últimos 8 s (la recién lanzada, desde el principio: se ve a Vos entrar con la orden). Así la oficina de otra PC, o la misma en el celular, muestra lo de ahora y no lo de hace unos segundos |
| `stats.ts` | La observabilidad de la sesión (de `/api/observability`, solo lectura) resumida para las pantallas y el fin de nivel (`levelResult`); en la demo, números inventados |
| `demo.ts` | La demo: una sesión inventada para mostrar opensoma sin un proyecto (`demoRun`, 7 agentes) y otra con un equipo grande (`demoBigRun`, unos 50: la cámara y el minimapa). También la usan las pruebas |
| `art/blender/oficina_clara.py` | Los **muebles**, hechos en Blender con código (sin abrir su ventana): el escritorio con sus tres monitores, la silla, el archivador, la planta, la biblioteca, lo de la cocina, la sala de reuniones, la aspiradora y su base, y el dron. Escribe `art/blender/raw-clara/` (`<mueble>.png` y `clara.json`). Uso: `blender --background --python src/lib/office/art/blender/oficina_clara.py` desde `panel/` (`-- --solo escritorio,silla` para algunos) |
| `art/blender/persona.py` | Las **personas**: el maniquí que se viste, una tira por cuerpo vestido y otra por peinado, con colores marcadores. Escribe `art/blender/raw-personas/` (no va en git: se regenera). Uso: `blender --background --python src/lib/office/art/blender/persona.py` desde `panel/` |
| `art/blender/robot.py` | Las **piezas base** que importan `oficina_clara.py`, `persona.py` y `edificio.py`: la escena (la cámara del juego y la luz), los materiales y las formas (`caja`, `esfera`, `cono`, `vacio`, `texto`). Se llama así porque ahí se armaban los robots de la primera Oficina; ya no arma ninguno |
| `art/light.mjs` | Arma `art/atlas-clara.ts` con lo que dejan `oficina_clara.py` y `persona.py`: `node src/lib/office/art/light.mjs` desde `panel/` |
| `art/atlas-clara.ts` | Generado: los muebles (recortados, con el punto del piso por el que se ubican y, del escritorio, las esquinas de las pantallas de sus monitores) y una hoja por cada cuerpo vestido y por cada peinado |
| `test/` | Las pruebas: motor, flujos («llega este evento → los agentes hacen esto»), cocina, personas, cámara, lectura de la sesión, observabilidad, qué hace Vos (`sprites.test.mjs`), colores de las oficinas, logros, el edificio y el idioma del juego (`ts-ext.mjs` les resuelve los imports sin extensión) |

**Las pantallas** — [`panel/src/components/office/`](../../../panel/src/components/office).

| Archivo | Qué hace |
|---------|----------|
| `OfficePage.tsx` | La pantalla **Oficina**: el juego a pantalla completa con una barra arriba (sesión; en vivo, repetir o demo); lo que tocás, la sesión y el diario se abren en ventanas encima |
| `OfficeCanvas.tsx` | El lienzo animado |
| `Loading.tsx` | La pantalla de carga, como la de un juego y de día como la escena: el equipo (las mismas personas) sobre un piso claro, una barra que avanza y mensajes de oficina («Haciendo el café…»); si la sesión recién se lanzó, dice que está arrancando. |
| `NewSession.tsx` | La pantalla de «Nueva sesión» (sola si el proyecto no tiene sesiones; si no, con ＋ Nueva sesión): el formulario de Sesiones (`NewRunForm`), con el equipo descansando atrás |
| `NextSteps.tsx` | La barra y la ventana de «Cómo seguir» y el informe final: los mismos componentes de la pantalla de la sesión |
| `Console.tsx` | La consola de la Oficina: la actividad en vivo, las consultas entre agentes y las devoluciones (`ActivityFeed`, `ExchangesList`); se minimiza a una pastilla |
| `TaskBoard.tsx` | El pizarrón de tareas en una ventana (o el de una zona); al tocar una tarea, el mismo detalle que en la sesión (`TaskDetailView`) |
| `Terminal.tsx` | La terminal de un agente: lo que hace en vivo; lo sigue mientras camina. Hasta tres abiertas |
| `AgentCard.tsx` | La ficha de un agente, con el botón Chat |
| `Cards.tsx` | El mazo de un agente dentro de su ficha (`Mazo`): cartas de clase (su rol), arma (herramienta y modelo), respaldo, poderes (skills) y objetos (integraciones); se dan vuelta al tocarlas y van con paginador. Los datos, de `/api/runs/<id>/cards`; en la sesión de otra PC solo se ve el arma, y en la demo los mazos son inventados (`demoCards`). También las cartas de **logro** con su rareza (`achievements` de `stats.ts`): primeras en el mazo y reveladas de a una en el fin de nivel (`Logros`) |
| `AgentChat.tsx` | El chat con un agente (el mismo de la sesión), con adjuntos; uno por agente, minimizables. Es parte del juego: mientras responde muestra lo que va haciendo su herramienta y cuánto lleva (la actividad del chat posterior a tu mensaje, prolija con `tidyActivity`) y el agente lo dice en la escena (`chatDoing`); al terminar, el agente dice cómo empieza la respuesta (`setChatting(…, answer)`, `chatExcerpt`) y, con el chat minimizado, la respuesta aparece en un globo sobre el agente (`GloboRespuesta`, lo sigue con `actorScreen`) con «Ver completo»; arriba de donde escribís hay **pedidos rápidos** (`RAPIDOS`) que se mandan de un toque. |
| `Verification.tsx` | La ventana del rack: la verificación que corre, cuántas pasaron y fallaron, y el historial |
| `ObservabilityPanel.tsx` | El detalle de las pantallas de la pared: consumo, tareas y calidad |
| `LevelComplete.tsx` | La pantalla de fin de nivel: aparece sola cuando la sesión que mirás termina bien; después, con «Resultado» |
| `AgentAvatar.tsx` | El retrato de un rol: la misma persona, vestida como en la oficina, como imagen chica para las tarjetas y el detalle de las tareas (`AgentAvatar`; mientras carga, un círculo con el color del rol). En el mismo archivo, `VosAvatar` |
| `OfficeFloating.tsx` | La ventanita que aparece sola cuando una sesión está trabajando |
| `ViewInOffice.tsx` | El botón «Ver en la Oficina» de la pantalla de una sesión |
| `OfficeMini.tsx` | La oficina de una sesión sola y sin nada para tocar (pantalla `/mini?run=<id>`): la enmarca el inicio de opensoma en su ventanita |
| `BuildingScene.tsx` | El lienzo del edificio (varias oficinas): ver «El edificio» |
| `holo.tsx` | El estilo que comparten las ventanas (`HoloFrame`, `HoloDialog`): paneles claros, ver «La sala» |
| `window.tsx` | Mover y agrandar las ventanas; se recuerda por ventana en `localStorage` |

**Los hooks** — en [`panel/src/lib/hooks/`](../../../panel/src/lib/hooks): `use-office.ts` (`source.ts` para
React, leyendo con `fetch`) y `office-preferences.ts` («Abrir sola al iniciar una sesión», de este navegador).

## El celular

La app (`mobile/app/`) **no tiene el juego**: la Oficina y el edificio se sacaron del celular y están solo en el
panel, o sea en la PC (ya no se copia nada a la app). Desde el celular se habla con el Vos de cada oficina por
**Meet** (preguntarle cómo viene, responder lo que necesite), que se arma con los mismos pedidos entre oficinas del
tablero del proyecto. Más en [09 · Celular y puente](09-celular-y-puente.md).

## El edificio (varias oficinas)

Cuando un proyecto se trabaja en varias oficinas (una por PC), el juego las muestra como un **edificio en corte, con
dos oficinas por piso**: un ala a cada lado, y el hall con los ascensores en el medio (así es ancho y aprovecha la
pantalla, en vez de una torre). En cada ala se ve **su oficina de verdad** (la misma sala de la pantalla Oficina, viva, con sus
puestos, su pizarrón y su equipo trabajando, a la mitad de tamaño), y por el frente suben y bajan tres ascensores con
la persona de cada oficina, con su cartel. **Cada oficina tiene su color**: el Vos de cada una lleva el saco de ese
color y su cartel dice su equipo por defecto («Backend Java»; sin equipo, el nombre de su PC), en el edificio (cuando
camina o viaja en el ascensor) y **dentro de su sala**, donde además lleva un aro de ese
color a los pies; así se sabe de quién es cada Vos, que si no son todos iguales. El color sale del nombre de la PC
(`officeHues` en `building.ts`), por eso es el mismo en todas las PCs y en el celular sin ponerse de acuerdo; solo
cambia el color de la prenda de arriba (`vosLook` en `draw.ts`: lo demás queda como lo vistió la persona). Con una sola oficina
no hay nada que distinguir y Vos queda como siempre. Un piso que espera a una persona late en ámbar; uno sin conexión queda a
oscuras. Del ascensor, cada persona cruza el hall hasta su ala; en la planta
baja entra y sale por dentro del edificio, sin pisar la vereda. Al pasar por una oficina aparece su cartel (de quién es,
cuántos trabajan, si te espera) y tocándola se entra; con el teclado, cada oficina es un botón. Ocupa toda la
pantalla; la rueda acerca y aleja, arrastrando se mueve, y con doble clic vuelve a verse entero.

**Cuándo aparece.** Si el proyecto está en dos o más PCs, la Oficina arranca en el edificio, con **las oficinas de
verdad**: un ala por PC (esta primero, siempre en el mismo lugar; las demás por nombre), con su equipo (los que
trabajan, sentados en su puesto; el resto, repartido por la sala), si te espera, y a oscuras si no está conectada.
Tocando la de esta PC se entra a la Oficina de siempre; la de otra se mira por el puente, en su sesión en curso. El
botón **Edificio** vuelve. Con un enlace a una sesión (o a otra PC) se va derecho a esa oficina. Con una sola PC no
cambia nada. Lo de las otras PCs llega resumido y cada tanto: por eso ahí nadie camina.

**La planta baja es la recepción del proyecto.** En la vereda están los **frentes del tablero del proyecto**, una
**tótem de señalización** por cada uno (`drawFronts`; como los del lobby de un edificio moderno): un pie blanco y fino
con una pantalla del color de cómo está y una tira de luz arriba. Encendida (y latiendo) la del que se puede empezar,
apagada la del que espera a otro, ámbar con una barra de avance que se mueve la del que tiene una oficina, y verde con
un tilde la del terminado. Van en la **playa de los frentes**: una tarima en la vereda con un lugar marcado para cada carpeta (27; el arte dice dónde, `medidas.frentes`, y `frontSpot` las pone ahí), con las plantas en sus puntas, lejos de las carpetas. Si hay más frentes que lugares, **se apilan** (hasta tres por lugar: 81; `frontSlot`), y los primeros de la lista —los que se pueden empezar— quedan siempre arriba, a la vista y a mano; debajo van los que siguen (en curso, esperando, terminados). Todos se pueden tocar (`frontAt` responde por el que queda delante, en el orden en que se dibujan: `frontOrder`); recién pasados los 81 aparece el «+N». El que se puede empezar proyecta un haz hacia arriba, el que está en curso hace latir su lugar y el terminado lleva un tilde. Tocando uno se abre su ficha, una ventana como las demás de la Oficina (`HoloDialog`) (cómo está, a quién espera, a quién le toca, qué entrega) con **Lanzar
sesión** y, si hay más de un equipo, con cuál.

**Lanzar desde un frente se ve.** La sesión se lanza en el momento (el mismo pedido que hace «Nueva sesión» desde una
tarea del proyecto, con la orden que arma `lib/project-task-order.ts`) y, mientras arranca, la persona de esta PC hace
el **mandado** (`Errand` en `building.ts`): si estaba arriba baja por el ascensor, sale a la vereda, se para delante
del tótem, se lleva su tableta, vuelve a la cabina con la tableta en la mano (`carriedTablet`), sube a su piso y entra a su
ala. Cuando llegó **y** la sesión ya tiene su id, la Oficina entra sola a la oficina de esta PC con esa sesión en vivo.
Si el lanzamiento falla (otra PC tomó el frente antes, no hay conexión), el mandado se cancela (`cancelErrand`), la
carpeta queda en su lugar y arriba se dice por qué. Es la única vez que alguien se ve en la planta baja: el resto del
tiempo entra y sale por adentro. **Con más detalle…** abre «Nueva sesión» (`/sessions?tarea=<id>`) para precisar la
orden antes de lanzar.

**Un edificio moderno, en su manzana.** La **terraza** (`terraza_verde` en `edificio.py`) es una terraza verde: en un
ala, un jardín (césped, canteros con árboles, un deck de madera con bancos y una sombrilla); en la otra, paneles
solares; sobre el hall, dos lucernarios; y al fondo, los equipos de aire. Es parte de la foto de Blender (la pieza
`techo`): el juego no le dibuja nada encima. Alrededor va su **manzana** (`drawLandscape` en `building-draw.ts`,
dibujada con código antes que el edificio), chica a propósito: el asfalto, la vereda de esquinas redondeadas con su
cordón, las sendas peatonales, unos canteros de césped con árboles en las esquinas, una isla verde con pinos del otro
lado de la calle y un auto que pasa cada tanto.

La **demo** sigue estando (Oficina → Demo → **Varias oficinas**): nueve oficinas inventadas, para mostrarlo sin otras
PCs.

**En el celular** no está el edificio: la pantalla **Pisos** muestra un piso por PC y el tablero del proyecto, y con
dos o más PCs lleva a **Meet**, para hablar con cada oficina. Desde el celular los frentes se miran: se toman y se
lanzan desde la PC.

Falta: que los viajes del ascensor signifiquen algo (una sesión que arranca, un frente que termina) y reemplazar el
edificio plano de la pantalla Pisos del panel (`components/floors/Building.tsx`).

| Qué | Dónde |
|-----|-------|
| El modelo, en Blender: la planta baja con su entrada, un piso vacío que se apila (dos alas, cada una de la medida de una sala de la Oficina, y el hall), la terraza verde y la cabina del ascensor. El atlas trae cuatro piezas: `base`, `piso`, `techo` y `cabina` | `lib/office/art/blender/edificio.py` → `art/blender/raw/edificio-*.png` y `edificio.json` |
| Las piezas a la medida del juego, en una imagen aparte del atlas de la Oficina (solo la baja quien ve un edificio) | `lib/office/art/building.mjs` → `art/building-atlas-clara.ts` |
| Dónde va cada cosa (`slotOf`: el piso y el ala de cada oficina), qué oficina se tocó (`officeAt`) y la vida del edificio (ascensores y personas). Sin React | `lib/office/building.ts` |
| El dibujo: apila las piezas, pega en cada piso su oficina (`renderRoom` la dibuja con `drawOffice` en un lienzo aparte), el vidrio y los ascensores | `lib/office/building-draw.ts` |
| El lienzo, el cartel de la oficina o del frente por el que se pasa, y el zoom | `components/office/BuildingScene.tsx` |
| Este proyecto en todas las PCs (qué oficinas lo tienen, qué hace cada una, el tablero): lo mismo que lee Pisos | `lib/hooks/use-project-building.ts` |

Las piezas se renderizan todas con la misma cámara, y Blender deja anotado dónde cae el origen del modelo y cuánto
mide una unidad hacia cada lado (`ejes`): el juego ubica todo con `project`, sin repetir la cuenta de la cámara. Las
medidas del modelo (alto de un piso, la sala que entra en él, dónde están los ascensores) viajan en el mismo archivo:
si se cambian en `edificio.py`, el juego las toma solo.

**La sala entra justa porque es la misma vista.** La Oficina y el edificio usan la misma perspectiva (2 a 1): la X
del juego es la X del modelo y su Y va al revés, así que una baldosa del juego cae exacto en su lugar del piso
(`roomPlace`; lo comprueba una prueba). `drawOffice` tiene para esto el modo `bare`: dibuja solo la sala, sin lo que
tiñe el lienzo entero (la luz de ambiente, el velo de pausa, el encendido). Los pisos son altos a propósito: la losa
de arriba tapa lo que queda detrás, y con menos altura no se vería la sala. Para rehacer el arte, desde `panel/`:

```bash
blender --background --python src/lib/office/art/blender/edificio.py
```

```bash
node src/lib/office/art/building.mjs
```

**El edificio es de día**, como la oficina: el modelo se armó primero de noche y sus colores se pasan a los de día en
un solo lugar (`CLAROS` en `edificio.py`: blanco, vidrio celeste, sin contornos, la luz pareja de `oficina_clara.py`).
Es **hondo** (cada sala trae su cocina adelante: `SALA` mide 27,5 baldosas de fondo) y **alto** (si no, la losa de
arriba solo dejaría ver la cocina). `building.mjs` arma `art/building-atlas-clara.ts`. El dibujo (`building-draw.ts`)
pone el piso del hall con las baldosas claras, un vidrio que vela (en vez de oscurecer) la oficina de otra PC, los
carteles blancos, y a quien viaja en el ascensor como **una persona de saco** del color de su
oficina (`vosLook`), igual que en su sala: camina mirando hacia donde va (las filas de la hoja de las personas). La
pantalla le enciende la cocina a cada sala (`setKitchen`) y pone el cielo de fondo.

**Liviano a propósito.** Dibujar y hacer avanzar varias oficinas enteras en cada cuadro era muy lento. En el edificio
los agentes quedan quietos, repartidos al azar por su sala (`scatterTeam`, con un azar que se puede repetir), y cada
sala se redibuja de a una y pocas veces por segundo: alcanza para que se muevan las pantallas de los puestos y los
cuadros de la pared. En cada cuadro solo se anima lo liviano: los ascensores con sus personas. **La oficina de esta PC
va con la luz prendida** (`mine`: un tono cálido y su marco dorado con resplandor) y las demás, en penumbra (un velo azulado); al pasar por una se aclara. En la demo, dónde cae cada oficina
cambia cada vez.

Cada cabina tiene su **puerta** (`door`): dos hojas que se corren, como la puerta de la Oficina, en la cara que da al
edificio (se ve a través del vidrio, con la luz del piso detrás). Se abre al parar en un piso y la cabina no arranca
hasta que terminó de cerrarse.

Una cabina llamada espera a quien la llamó (`calledBy`): si no, con dos personas en el mismo ascensor una se la
llevaba a la otra antes de que subiera.

## La sala (personas que se visten)

La Oficina es una oficina **de día**, con escritorios, monitores, sillas y **personas** que se visten. Es la única
escena: el estilo futurista con robots de las primeras versiones se sacó entero, con su arte. En el código, lo de día
se sigue llamando «clara» (`clara`, `LIGHT`, `atlas-clara.ts`), y quedaron a propósito tres nombres de antes: el
mueble `mesa` del motor es el **archivador** (y `world.table`, lo que hay en él), el modo `"robot"` de la cámara es
«seguir a un agente» y `art/blender/robot.py` son las piezas base del arte.

- **Cómo se dibuja**: `loadLightArt()` (`sprites.ts`) carga el arte (`LightArt`, de `people.ts`). `drawOffice` lo
  anota en `LIGHT` y con él dibuja el piso y las paredes (claros, con código), lo que cuelga de las paredes (el
  pizarrón, las pantallas, la ventana, la puerta: también con código), el puesto (`drawLightDesk`: el escritorio, lo
  que muestran sus tres monitores según qué hace el agente —escribiendo, frenado o en reposo— y la silla, que va
  después de quien está sentado; cuando el agente habla con otro por una consulta o una devolución, el monitor del
  medio —el de la cámara— muestra la **videollamada**, `drawMeet`: el otro en grande, uno mismo en un recuadro, los
  botones, el borde del color de lo que es y las barritas de la voz de quien habla), los muebles (archivador,
  biblioteca, plantas, la cocina, la sala de reuniones), los agentes y Vos. Mientras el arte carga, o si no se pudo
  cargar, se ve la sala vacía: el piso y las paredes, sin muebles ni personas.
- **Las personas** (`people.ts`): cada agente es un maniquí con un **aspecto** (`Look`): género (dos siluetas), ropa
  de arriba (remera, camisa, saco, buzo), de abajo (pantalón, short, pollera), peinado (siete, o sin pelo) y los
  colores de la piel, el pelo, la ropa y el calzado. El arte trae una hoja por cada cuerpo vestido y otra por cada
  peinado, con las mismas animaciones (las 9 que elige `frameOf` y las de la cocina, la sala de reuniones y el
  archivador, que elige `draw.ts`), pintadas con **colores marcadores**
  (uno por zona). `personSheet` arma la hoja de cada aspecto —el cuerpo, con el pelo encima— y `recolor` cambia cada
  marcador por el color elegido conservando la sombra y el brillo. Así no hay que dibujar cada combinación de colores:
  24 cuerpos y 5 peinados (corto, rapado, largo, colita y melena) alcanzan para cualquier color.
- **El aspecto por defecto** sale del nombre del rol y de su lugar en el equipo (`defaultLook`): siempre el mismo, y
  dos vecinos no quedan iguales. **Vestir al equipo** (`LookEditor.tsx`) lo cambia: se guarda por rol en el proyecto
  (`.opensoma/oficina/aspectos.json`, `engine/src/lib/office-looks.mjs`, `/api/office/looks`), así vale para todas
  las sesiones. En la demo, lo elegido queda para esa vista.
- **El arte** se hace en Blender, sin contorno oscuro y con sombras suaves: `art/blender/persona.py` (el maniquí;
  saca el cuerpo vestido y, aparte, cada peinado ya recortado por lo que lo tapa) y `art/blender/oficina_clara.py`
  (los muebles, a una unidad por baldosa, con el punto del piso por el que se ubican y las esquinas de las pantallas
  de los monitores). `art/light.mjs` arma con eso `art/atlas-clara.ts`, que se carga en su propio pedazo de código:
  el panel no lo baja si nadie abre la Oficina. Las personas son hojas aparte y se cargan solo las que hacen falta.
- **La cocina**: el equipo descansa en una **cocina** que se suma adelante de la sala (`setKitchen` en `engine.ts`,
  que la pantalla y el edificio encienden siempre: el piso crece `KITCHEN_DEPTH` baldosas; sin cocina, cada uno
  descansaría en su lugar, `chargers`, marcado con una alfombrita). `layoutKitchen` arma sus muebles y sus **lugares**: contra la
  pared izquierda la heladera, la mesada (cafetera, pileta, microondas, alacenas), el dispenser y dos máquinas
  expendedoras (de gaseosas y de snacks: quien compra elige de espaldas, la boca se enciende, cae la lata o el paquete
  y se da vuelta tomando o comiendo); después, a lo ancho y
  repitiéndose mientras entre, un desayunador con banquetas, mesas con sillas, un sillón con su mesita y un lugar para
  charlar parados. Quien queda sin trabajo elige un lugar libre (`chargerOf` devuelve el suyo) y cada 14 a 30 segundos
  cambia a otro (`kitchenTick`; con la sesión detenida se quedan donde están). El dibujo pone lo que se hace en cada
  lugar (`kitchenFrame`, con las filas 10 a 14 y 17 a 20 de las personas): usa la cafetera, la heladera, el microondas o el
  dispenser de espaldas y después se da vuelta tomando o comiendo; se sienta de frente con su taza; charla. Mientras
  alguien los usa, la heladera se abre, la cafetera larga vapor y el microondas se enciende; y dos que quedan al lado
  (`mate`) hablan de a uno, con su globito. Hay además un **rincón de juegos**: la tele con la consola y, enfrente,
  un sillón que se ve de atrás; los dos que se sientan ahí juegan (de espaldas, con el mando) y mientras haya alguien la
  tele muestra un juego de plataformas propio, dibujado con código (`drawTvGame`); sin nadie, queda apagada. El desayunador se dibuja por tramos, para que quien se sienta detrás o pasa
  por delante quede bien.
  En la esquina de adelante a la derecha (la que quedaba libre) está el **rincón de lectura**: dos bibliotecas altas
  de cubos (carpetas, libros y plantitas) en L —una al fondo, de frente (`biblioteca-frente`, que se dibuja por tramos
  como el desayunador), y otra a la izquierda, mirando a la derecha—, abiertas hacia la cámara para que nada tape a
  quien lee; en el medio, una alfombra con dos sillones en ángulo que miran hacia una mesita (uno de frente, desde el
  fondo, y otro de costado, `sillon-lectura-lado`, desde la izquierda) y la lámpara de pie en la esquina entre los dos,
  fuera de la alfombra. Quien va a una biblioteca saca un libro de espaldas (`BOOK_PICK_MS`; a la del costado mirando a
  la izquierda, a la del fondo mirando atrás), lo lleva con las dos manos (`a.book`: la fila 5 con el libro,
  `heldBook`) a un sillón libre y lo lee (fila 17: lo sostiene abierto y da vuelta las hojas); mientras lo tiene, a
  **esa** biblioteca le falta el libro (`shelf` en el lugar, `a.bookFrom` en quien lo lleva; las piezas
  `…-sin-libro`). A los sillones de lectura se llega solo desde una biblioteca (`freeKitchenSpot` los saltea), Vos no
  los usa (`pickLounge`) y quien tiene que volver a trabajar deja el libro (y el sillón). Para que el rincón se vea en
  uso, si nadie está leyendo ni yendo a buscar un libro y queda un sillón libre, quien llega a la cocina (después de
  los dos que juegan) o cambia de lugar va a una biblioteca (`libraryFor`); quien termina de leer le deja el turno a
  otro. Con la sesión parada nadie cambia de lugar, salvo quien ya sacó el libro, que se lo lleva al sillón.
  **El celular**: quien está solo —parado en un lugar de charla sin compañero, o sentado sin nadie al lado— agarra el
  celular de a ratos (`PHONE_MS`, empezando distinto cada uno): parado habla (fila 18) o escribe (19), sentado escribe
  (20); el resto del tiempo, su taza. Son animaciones solo para el rato libre: quien trabaja no las usa.
- **Las ventanas del juego** (la ficha de un agente, el pizarrón, el diario, la observabilidad, el chat, los pedidos,
  el fin de nivel, la consola de cada agente) son **paneles claros**, del mismo día que la escena (`HoloFrame` y
  `HoloDialog`, en `holo.tsx`): vidrio blanco esmerilado, letras oscuras, el azul de la oficina como acento, una
  franja de color arriba y una sombra suave. (Pasaron por un vidrio negro con cian, uno lila translúcido y uno azul
  de medianoche: sobre la oficina de día, lo oscuro desentonaba y lo translúcido lavaba los textos.) Los colores salen
  de variables (`--holo-line`, `--holo-text`…); lo de adentro usa los colores **claros** del panel aunque el panel
  esté en modo oscuro (la clase `oficina-dia`, que en `globals.css` lleva los mismos colores que `:root`). Las
  **cartas del mazo** también son claras: blancas, con el color de su tipo en la franja de arriba, en un velo que
  baja desde ahí y en su borde, y las letras de ese color oscurecido (`--tinta` en `Cards.tsx`). La consola de un
  agente es el mismo vidrio, más transparente.
- **El archivador** (contra la pared izquierda, al lado de la biblioteca; `cabinetOf` en `engine.ts`): un archivador
  de oficina de dos columnas de cajones, hecho en Blender cerrado y con un cajón abierto (`archivador` y
  `archivador-abierto` en `oficina_clara.py`). Es de donde salen y adonde vuelven las tablets: quien **toma una
  tarea** pasa primero por él, abre un cajón (el paso `file`, que dura `FILE_MS`; `world.cabinet` dice quién lo usa y
  hasta cuándo), saca la tablet, va al pizarrón a tocar su tarjeta y vuelve a su puesto; quien **termina una tarea**
  lleva la tablet verde al pizarrón y después la guarda en el archivador. También **Vos deja ahí las tablets de la orden** al empezar la
  sesión, y sobre él quedan el cartel de la orden y, flotando, el informe final, que se abre tocándolo (`drawTable`). Por eso para el juego el archivador es el mueble `mesa` (el nombre de cuando
  todo eso se dejaba en una mesa): lo que busca «la mesa» lo encuentra a él; la mesa larga de la sala de reuniones es
  `mesa-sala`. Mientras el cajón está abierto, quien lo usa se ve de espaldas estirando las manos (fila 14).
- **Las tablets.** Lo que se lleva de un lado a otro (una tarea, una devolución, la orden, tu respuesta, el paquete
  de la entrega) es una **tablet** fina, con la pantalla encendida del color de lo que es y unos renglones; el paquete de la entrega es un maletín (antes eran carpetas de cartón, casi del tamaño del torso de quien las llevaba)
  (`drawFolder` y `heldFolder` en `draw.ts`; en el motor es `carrying`, con su color en `CARRY_COLOR`). Las tablets de
  la orden se guardan en el archivador. El **mapa del código** no se dibuja en la sala: está en la ventana «La
  sesión», como una lista de los archivos que toca el equipo, con los choques (dos agentes cambiando el mismo archivo)
  primero y en rojo (`CodeFiles` en `OfficePage.tsx`, con `codeMap` del motor). En el edificio, quien baja a buscar un
  frente lleva una tableta en la mano, con la pantalla encendida (`carriedTablet`; antes era una carpeta ámbar flotando sobre la cabeza, que parecía un cartel pegado), y los **frentes de la vereda** son
  tótems con su pantalla del color de cómo están (`drawFronts`; antes eran carpetas paradas, que no encajaban con
  el edificio). Donde un documento viejo dice «cubo» por algo que alguien
  lleva, hoy es una tablet.
- **El pizarrón y las pantallas, de día.** El pizarrón, las tres pantallas y los carteles de la pared (el tablero de
  cada zona, el avance, las noticias) están dibujados para un vidrio oscuro. En la oficina van claros —un pizarrón
  blanco y pantallas de fondo claro— sin redibujarlos con otra paleta: cada uno se dibuja en un lienzo aparte y se pega
  **invertido y con los tonos girados** (`dayLayer` en `draw.ts`: `invert` + `hue-rotate`), así lo oscuro pasa a claro
  y cada color conserva su tono. Si el navegador no sabe filtrar un lienzo (`canDay`), quedan oscuros como antes.
- **Vos también se viste.** Su aspecto se guarda con los de los roles, con la clave `VOS_KEY` (`.vos`), y lo arma
  `vosLook`: el de siempre (de saco) más lo que eligió la persona; con el proyecto en varias oficinas, la prenda de
  arriba lleva el color de la suya. En «Vestir al equipo» va primero en la lista. En el **edificio**, la sala de esta
  PC muestra a su equipo vestido como lo dejó la persona (`renderRoom` recibe `looks` para la oficina `mine`); las de
  otras PCs van con el aspecto que les toca, porque el suyo no se conoce desde acá.
- **El entrepiso.** La sala de reuniones está en un **entrepiso**: una losa elevada `MEZZ_H` píxeles al fondo a la
  derecha, sobre columnas, con baranda de vidrio, a la que se sube por una **escalera** de frente; debajo queda un
  rincón de archivo con plantas (de adorno: ahí no se camina). Cómo está hecho:
  - **La altura** la da `elevationAt(world, x, y)` (`engine.ts`): 0 en la planta, `MEZZ_H` sobre la losa y lo que
    corresponda en cada escalón. El dibujo la usa dentro de `iso()`: como todo se ubica por su baldosa (una persona,
    una silla, un globo, un toque), **sube solo** al subir al entrepiso; `isoG` es lo mismo, siempre en la planta.
  - **Los caminos** no cambian de algoritmo: los bordes de la losa y de la escalera son cajas que no se cruzan
    (`mezzanineEdges`, muebles `borde`), así que a la losa solo se llega por la escalera.
  - **El orden del dibujo**: lo que está sobre la losa o la escalera se dibuja después de todo lo de la planta (`UP`
    en `drawOffice`): primero la losa con la escalera y la baranda del fondo (`drawMezzDeck`), después la alfombra, los
    muebles y la gente de arriba, y al final la baranda de adelante (`drawMezzFront`). La sombra en el piso
    (`drawMezzShadow`) y lo de abajo (`mezzUnder`: columnas, estantes, plantas) van con la planta.
  - Mide más que una persona de alto, así quien pasa por delante no queda tapado por la losa.
- **La sala de reuniones** va a la derecha de los puestos (`meetingRoomOf` en `engine.ts`: su alfombra, la mesa larga,
  seis sillas, la pantalla de la presentación y dónde se para Vos; la franja mide `MEETING_STRIP` baldosas, por eso la
  sala del equipo de siete mide 24 de ancho, y el edificio mide lo mismo). Ahí se resuelve lo que necesita a la
  persona:
  - **Una consulta de un agente** (`person_question`): en vez de dejarla en tu puerta y volver a su puesto, va a
    sentarse a la sala (`sitInMeeting`: `a.room` es su asiento, y es su lugar hasta que se resuelve, pase lo que pase con su trabajo) y Vos entra y se para junto a la pantalla
    (`bossHome` devuelve ese lugar mientras `meetingOn`). Con tu respuesta (`person_answer`), Vos va junto a la pantalla, lo conversan un
    momento, se la da y recién ahí el agente se levanta (`release` → `leaveMeeting`): aunque respondas enseguida, la
    reunión se ve entera. Si no hay lugar o no puede caminar, todo sigue como antes.
  - **La videollamada con otra oficina** (`setVisit`, que no es un evento de la sesión: la pone la pantalla, como
    `setChatting`). Nadie cruza de oficina: cada una se queda en la suya y lo hablan por la **pantalla de la sala de
    reuniones**, como una reunión con cámara de los dos lados. Pasa mientras un pedido entre oficinas está abierto
    (`project.board.requests`): el que otra oficina le hizo a esta (`dir: "in"`) o el que esta le hizo a otra y espera
    (`dir: "out"`; uno por vez, y el que te piden va primero). Suena unos segundos («{oficina} llama» / «Llamando a…»),
    y al atender la pantalla muestra al Vos de la otra oficina como por su cámara (`drawCallScreen`: de la cintura para
    arriba, vestido como lo vistió la persona de esa oficina —el pedido lleva su ropa, `look`—, con el saco del color de
    su oficina, su nombre abajo, «EN VIVO» y tu cámara chiquita en una esquina). Acá, Vos **se sienta a la mesa con
    su notebook** en la silla de adelante más cercana a la pantalla (`callSeat`, que queda para él durante la llamada),
    de frente a la mesa mirando su notebook y tecleando, con la pantalla de la llamada al costado (`drawCallLaptop`), y se sientan los que tienen que ver: quien lidera y los roles que el pedido nombra (o, en la que hacés vos, el rol que
    preguntó). Lo de la otra oficina sale en un globo sobre la pantalla (`visit.say`); lo tuyo, en el de Vos. Los
    **mensajes de verdad** van en la ventanita de la llamada (`CallChat.tsx`: arriba la cámara de la otra oficina,
    `CallVideo`: las dos cámaras en vivo con `CamFeed`. La persona se ve **de frente, de los hombros para arriba, con
    auriculares y micrófono**: es un arte propio de la llamada (`lib/office/call-art.ts`), hecho en Blender con el
    mismo maniquí que se viste (`art/blender/llamada.py` → `art/call.mjs` → `art/atlas-llamada.ts`: una hoja por cada
    silueta y prenda de arriba y una por peinado, con los colores marcadores, y tres animaciones —`escucha`, `habla`,
    `saluda`—). El muñequito de la oficina no sirve acá: está de costado y mide 60 píxeles. Saluda con la mano al
    conectarse, abre la boca y mueve las manos cuando habla, y cuando escucha respira, sonríe, parpadea y asiente
    (`callFrame`); el borde se pone verde cuando habla; abajo la charla), con un solo botón: si se lo piden a la persona, lo
    que manda es la respuesta (`answer`); si lo pidió ella, un mensaje (`say` del tablero); cada mensaje nuevo también se ve en su globo (`last`).
    Respondido, se dicen la respuesta, se despiden y se corta (`endCall`). Si nadie responde en un rato
    (`VISIT_WAIT_MS`, 2 min) la llamada **se corta sola**: el pedido sigue esperando su respuesta, la charla sigue en la
    ventanita y no se vuelve a llamar por ese pedido (`visitsGone`). Antes la visita entraba caminando por tu puerta y
    se sentaba a la mesa: se podía quedar charlando para siempre. La demo trae una llamada (los eventos `office_visit` y
    `office_visit_done`, que el juego entiende para la demo y las repeticiones).
  El dibujo (`draw.ts`): la alfombra en el piso, la mesa por tramos (los del fondo quedan detrás y los de adelante,
  delante), una silla por asiento (`silla-sala-*`; la de adelante, de espaldas, va después de quien se sienta), los
  sentados de frente con su taza (fila 12) o de espaldas (fila 2), Vos hablando (fila 13) y la llamada en la pantalla
  (`drawCallScreen`, sobre la hoja de `pizarra_sala`). Las piezas salen de `oficina_clara.py` (`mesa_sala`,
  `silla_sala`, `pizarra_sala`).
- **En la sala no hay rincón de estar**: el **rato libre de Vos es en la cocina**, como el del equipo (`bossLounge`, `pickLounge` en `engine.ts`): entra, se hace un
  café y después pasa a otro lugar cualquiera (un sillón o una mesa, la consola, la heladera, las máquinas), con las
  mismas animaciones que los agentes (`kitchenFrame`). Quien va por un café mientras espera que se renueve su cupo, también va a la cafetera
  de la cocina (`coffeeOf`); quien te hizo una consulta no: se queda en la sala de reuniones hasta que le respondés. Las tablets de la orden y el informe quedan en el **archivador** (ver arriba). Los puestos arrancan en la cuarta
  baldosa (`X0`); la sala del equipo de siete mide 24 de ancho.
- **Tu puerta** (por donde entra Vos) es una puerta de oficina moderna, dibujada con código en `drawWallItem`: de
  vidrio, corrediza, con marco fino de aluminio oscuro, un paño fijo al lado, la barra para abrirla y un lector de
  tarjetas en la pared (verde con la puerta abierta, ámbar latiendo si alguien espera tu aprobación). Va a la medida
  de una persona (no ocupa todo el alto de la pared ni todo su tramo); al abrirse, la hoja se corre detrás del paño
  fijo y se ve el pasillo.
- **El ascensor** es una puerta de ascensor en la pared del fondo, dibujada con código (para poder mover sus hojas):
  `drawLiftCabin` (la cabina, que va detrás de quien viaja, y la luz que tira sobre el piso) y `drawLiftDoor` (las dos
  hojas de acero, el marco, el indicador y la botonera, que van por delante solo cuando hay alguien adentro). El viaje
  de quien cambia de herramienta sale entero del tiempo (`a.beam`, que dura `BEAM_MS`; `liftTrip(k)` dice, para cada
  momento, cuánto está abierta la puerta, cuánto entró, si no se lo ve y hacia dónde va el ascensor): se abre, entra
  caminando de espaldas, se cierra, la flecha del indicador baja y después sube, se abre, sale caminando de frente y
  se cierra. Con una copia en paralelo que llega o se va, la puerta queda abierta mientras aparece o se desvanece.
- **El rack de la verificación** es un rack dibujado con código, con sus leds y su barra de estado (`drawRack`), en
  gabinetes blancos con la puerta de vidrio oscuro. Quien verifica o integra se para delante, de espaldas y con los
  pies quietos, y **toca los equipos** (aprieta algo arriba, revisa a media altura, se inclina a mirar uno de abajo): es
  la fila 16 de `persona.py`, que `drawAgentBody` usa mientras `isAtRack`; ahí no lleva nada en las manos (antes
  «caminaba» en el lugar sosteniendo la tablet). La **biblioteca** queda de adorno: un mueble bajo contra la pared
  izquierda, debajo de las pantallas.
- **Sin aspiradora, sin dron y sin papelitos.** Había una aspiradora robot que barría los papelitos que quedaban en
  el piso al cerrarse una tarea, y un dron que daba vueltas por arriba, se quedaba sobre el rack en la verificación y
  llevaba las devoluciones del rack a los puestos. Se sacaron: eran demasiadas cosas moviéndose, y alcanza con que el
  agente mueva su tarjeta en el pizarrón. Lo que traía el dron le llega directo al puesto, con su globito (`droneTo`,
  `flyTo`). Las piezas siguen en el arte (`aspiradora*`, `dock-limpieza`, `dron` en `oficina_clara.py`) pero no se
  dibujan; el motor todavía lleva el estado de la aspiradora (`cleaner`, `scraps`), que queda quieto.
- **La cámara**: la oficina se puede acercar, alejar y mover siempre, no solo con un equipo grande (`cam.free` en
  `camera.ts`, que la pantalla enciende siempre). Arranca mostrando la sala entera, con la cocina hasta la punta de
  adelante, y queda donde la lleva quien mira; tiene el mismo minimapa y los mismos botones.
- **En el edificio** cada ala es la misma sala, con su cocina; **Vos** es una persona más, de saco (del color de su
  oficina si el proyecto tiene varias).

## El arte

Es propio de opensoma: los muebles y las personas se hacen en Blender con código (`art/blender/oficina_clara.py`,
`persona.py` y, para el edificio, `edificio.py`, todos sobre las piezas base de `robot.py`) y se arman para el juego con
`art/light.mjs` y `art/building.mjs`; no usa kits comprados ni arte de otros juegos. Lo que cambia con la sesión
(tarjetas, gráficos, lo que muestran los monitores, luces, el rack, los tableros de las zonas, las tablets) se dibuja
con código encima. Si el arte no carga, la Oficina muestra la sala vacía (el piso y las paredes). Los
[pedidos de arte](oficina/PEDIDOS-DE-ARTE.md) quedan como historia: son los de los robots de la primera Oficina.

## Pruebas

```bash
cd panel && npm test
```

Corre `src/lib/office/test/*.test.mjs`, y también las de `src/i18n/test/` y `src/lib/test/`, con Node 22.6 o más nuevo
(carga el `.ts` sin compilar).

**Las consultas que esperan respuesta salen del servidor, no de los eventos.** La barra «Un agente tiene una consulta para vos» y la mano levantada de cada agente se corrigen con `pendingQuestions`, que `readRun` calcula de las consultas guardadas y `syncRun` aplica después de animar los eventos. Una consulta contestada con la sesión detenida no deja su evento de respuesta hasta que el agente la usa: antes la barra quedaba prendida con la consulta ya contestada, y «Cómo seguir» abría vacía. Con la sesión trabajando y sin nada pendiente, esa ventana lo dice.
