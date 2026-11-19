# 16 · La Oficina

La Oficina es parte de opensoma: el equipo de una sesión dibujado como una oficina futurista con robots, en pixel art
isométrico. Cada rol está en su puesto, se pasan el cubo de la tarea, levantan la mano cuando tienen una consulta para
la persona y esperan en la puerta cuando piden aprobación. También se ven el cambio de turno cuando una herramienta se
queda sin cupo, el rack y el dron de la verificación, las pantallas de consumo, avance y calidad, el pizarrón con una
tarjeta por tarea, las bases de carga y el festejo al terminar. La sala crece con el equipo y, con un equipo grande, se
arma por zonas con una cámara que sigue la acción. La disposición se decide **al arrancar la sesión**, con el equipo, y no cambia después (`OfficeWorld.layout`): si en el medio aparecen copias en paralelo, la sala sigue igual —mismas columnas, mismo ancho, pizarrón y puerta en su lugar— y el puesto nuevo va en el lugar que sigue (antes, al pasar de 12 puestos, la oficina entera se rearmaba por zonas delante de quien la miraba).

Cómo la ve la persona: [guía · Pantallas](../guia/12-pantallas.md#la-oficina) y, en el celular,
[guía · La app](../guia/09-celular-app.md). Cómo se ve cada cosa que pasa en una sesión:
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
- **En el celular**: el mismo juego (ver abajo), con sus ventanas propias.
- **Otras PCs (los pisos)**: con opensoma y la cuenta de opensoma iniciada, el selector **Piso** mira la oficina de
  otra PC de la cuenta. `useOffice(source, piso)` lee la sesión con `leerPiso` (`src/lib/floors.ts`, que pide por
  `window.studio.pisos`), y la lista de sesiones, el consumo y los proyectos de esa PC también. En otro piso no hay
  nada que cambie algo (`localRun` es `null`: sin «Cómo seguir», consola, chat, nueva sesión ni «Ir a la sesión»).
  La pantalla acepta `?piso=<pc>&proyecto=<id>&run=<id>` (la usa **Otros pisos** del inicio de opensoma).

## Dónde está cada cosa

**El juego** — [`panel/src/lib/office/`](../../../panel/src/lib/office). Sin React ni nada del panel
(ni `@/…`): se copia tal cual al celular.

| Archivo | Qué hace |
|---------|----------|
| `engine.ts` | El motor del juego: arma la oficina (`createWorld`) y la sala según el equipo (`layoutRoom`: puestos, zonas, bases de carga, lo que va en cada pared), aplica eventos (`applyEvent`), anima (`tick`), caminos por los pasillos (`route`), los tableros de cada zona (`zoneBoards`, `zoneTasks`) y las consultas y devoluciones pendientes (`pendingLinks`) También tiene **el idioma del juego**: lo que el juego dice con sus propias palabras (los globos de los robots, el diario, el pizarrón, las pantallas de la pared, los avisos de la cámara) se escribe en castellano marcado con «L» (``L`Me pongo con ${task}` ``; `tl(texto)` para un texto fijo que llega en una variable) y, con la app en inglés (`setGameLang`, que llama `use-office.ts` con el idioma del panel), sale traducido con el diccionario `EN` (la clave es la plantilla con «{}» en cada valor). Va dentro de `engine.ts` porque el motor no importa nada. La prueba `test/lang.test.mjs` avisa si un texto marcado no tiene inglés y corre una sesión entera en inglés. Lo que es **de la sesión** (el pedido, los títulos de las tareas, lo que escriben los agentes, los nombres de los roles) no se traduce: va como se escribió; por eso la demo, que es una sesión inventada en castellano, muestra su contenido en castellano. Los textos ya guardados en el mundo no cambian al cambiar de idioma. |
| `draw.ts` | Dibuja la oficina en un `<canvas>` (cámara que encaja la sala, paredes inclinadas, de atrás hacia adelante) y dice qué hay en un punto (`hitOffice`); usa el arte propio para cada pieza que exista y formas para lo que falte. Con código: las zonas, el rack, los tableros de la pared, los hilos de lo pendiente |
| `desk.ts` | El puesto de cada agente: la consola en el piso (un riel en arco con el proyector, la pieza `puesto` de Blender), el aro del emisor y tres paneles holográficos en arco que envuelven al robot: dos animados según lo que hace (IDE, consola, documentación, pruebas) El tercer panel (angosto: desde la cámara se ve casi de canto) son los signos vitales del agente (`vitals`). El arco es `ARC` (el mismo que `ARCO` de `muebles.py`, que arma el riel: si cambia uno, cambia el otro) y la pieza se ubica desde el emisor con `CONSOLE_AT`; cada panel se dibuja parado sobre su tramo con la proyección de su dirección sobre el piso. Cada puesto es **del oficio de su rol** (`stationOf`: planifica, prueba, revisa, entrega o hace la obra; sale de las etapas del equipo —quién planifica y quién publica— y, si no alcanza, del nombre del rol en castellano o inglés; un rol que no se reconoce es de obra, porque el equipo no tiene por qué ser de software): mientras espera, sus dos paneles muestran lo suyo, con la cabecera del color del oficio (`idle`: un tablerito, la lista de pruebas, un diff con su lupa, el paquete). Trabajando mandan `screensOf`. Con una **consulta o una devolución pendiente** entre dos agentes, el panel del medio de cada uno pasa a ser una **videollamada** con el otro (`videoCall`: su robot de frente y entero, recortado de su hoja con `FACE`, en una pantalla más grande que un panel común —`CALL`—, centrada sobre el tramo del medio y por delante de los otros paneles; marco cian si es una consulta, naranja si es una devolución, verde un momento al resolverse; la lucecita de «en vivo» y las barras de la voz, que se mueven en el panel de quien escucha). Qué llamada tiene cada puesto lo decide `deskCall` de `draw.ts` con `pendingLinks`: solo entre agentes del equipo (lo que viene de la verificación, de opensoma o de la persona no es una llamada). |
| `sprites.ts` | Carga el atlas del arte, encaja cada pieza por lo dibujado, elige el cuadro de cada robot según lo que hace y lo recolorea cuando hay más roles que modelos |
| `camera.ts` | La cámara de los equipos grandes: si la sala no entra legible, se acerca a un zoom fijo y se mueve (arrastrar, rueda, flechas), sigue la acción o al robot tocado (`stepCam`, `interest`); el dibujo, los toques y las terminales la usan con `viewFor` (de `draw.ts`) |
| `minimap.ts` | El minimapa de los equipos grandes: la sala en chiquito, un punto por robot y el recuadro de lo que se ve |
| `source.ts` | Lee la sesión (en vivo, repetir o demo) y le pasa los eventos al motor. Si la sesión todavía no escribió su estado (recién lanzada), espera y vuelve a leer (`waiting`) |
| `stats.ts` | La observabilidad de la sesión (de `/api/observability`, solo lectura) resumida para las pantallas y el fin de nivel (`levelResult`); en la demo, números inventados |
| `demo.ts` | La demo: una sesión inventada para mostrar opensoma sin un proyecto (`demoRun`, 7 agentes) y otra con un equipo grande (`demoBigRun`, unos 50: la cámara y el minimapa). También la usan las pruebas |
| `art/raw/` | Lo que genera Qwen, tal cual |
| `art/clean.mjs` | Lo limpia (quita el magenta, borra la marca de agua de Qwen de cada cuadro de las hojas, achica, deja píxeles duros; las filas de Vos se igualan por el tamaño de su cabeza —`medirCabeza`, del pelo al mentón— y el sillón con Vos sentado se arma a esa misma escala, así Vos no cambia de tamaño al caminar, festejar o sentarse; las filas en que Qwen lo dibujó con el cuerpo más largo —caminando— se llevan a las proporciones de la fila quieta con `proporcionar`: la cabeza queda igual y el cuerpo se achica hacia el cuello. Los **robots** se igualan y se apoyan por su **núcleo** —`nucleo`: el círculo más grande que entra en el dibujo sin nada gordo encima, que es la cabeza de frente o de espaldas—: todas sus animaciones quedan con la cabeza del mismo tamaño y en el mismo punto de la celda (64 × 64), aunque tengan estela, chispas o los brazos arriba; por superficie, volando se achicaban, y centrando la caja del dibujo saltaban de lado. `nucleosDe` lo mide en dos pasadas por fila, para que un cuadro mal medido no quede corrido) y arma `art/atlas.ts`: `node src/lib/office/art/clean.mjs` desde `panel/`. Después, `node scripts/copy-office.mjs` desde `mobile/app/` lo pasa al celular |
| `art/blender/robot.py` | Los **robots del equipo, hechos en Blender** con código (sin abrir su ventana): un mismo esqueleto (cabeza con visor, torso, dos brazos articulados que terminan en tenazas —la pose dice adónde va cada tenaza y el codo se acomoda solo, `Brazo`—, propulsor; al trabajar, un solo teclado de luz ancho delante: como en el juego trabaja de espaldas, esa animación lo gira de tres cuartos para que su cuerpo no lo tape) y las 9 animaciones, y cada robot con su forma, colores y accesorios en `DISENOS`. Como la cámara no se mueve, los 36 cuadros de cada robot salen del mismo tamaño y en el mismo lugar, y de espaldas es el mismo modelo girado. Escribe `art/blender/raw/robot-N-fila-M.png` y un `robot-N.json` (ya alineado, cuánto mide una unidad, dónde está el piso); el limpiador pone esa carpeta **por encima** de `art/raw/` (el arte de Qwen sigue ahí: `ARTE_ENCIMA=no` arma el atlas sin Blender). Uso: `blender --background --python src/lib/office/art/blender/robot.py` desde `panel/` (`-- --robots 3,7 --filas 1,3` para algunos) |
| `art/blender/vos.py` | **«Vos», hecho en Blender** con las piezas, la luz y la cámara de `robot.py`: un muñeco de cabeza grande con brazos y piernas articulados (hombro y codo, cadera y rodilla), la tablet y la taza; cada una de sus 16 animaciones es una lista de 4 poses (`filas()`); las tres últimas son llevando un cubo en la mano libre (de frente, de espaldas y parado). Los cubos no van en el arte: los dibuja el juego, de su color, en la mano de quien los lleva (`HOLD` en `draw.ts`; el punto lo informa Blender al sacar esas filas, y en los robots es entre las dos tenazas de su fila 5). Escribe `art/blender/raw/vos-fila-N.png` y `vos.json`. Con ese Vos, sentado se dibuja con su fila 10 sobre el sillón (el limpiador no arma las piezas `sofa-vos-N` de Qwen). Uso: `blender --background --python src/lib/office/art/blender/vos.py` desde `panel/` |
| `art/blender/muebles.py` | Más piezas hechas en Blender, con lo de `robot.py`: el **sillón** (`sofa.png`), la **ventana** con la ciudad de noche (el juego dibuja encima, en el vidrio, el cielo de la hora: `drawSky`) (`ventana.png`, de frente: el juego la inclina sobre la pared) y el **robot de limpieza** (`limpieza-fila-1` a `-4`: barriendo de frente y de espaldas, dormido y contento; `limpieza.json`; y su base, `limpieza-dock.png`), la **base de carga** de los agentes (`carga.png`) y la **planta** en su cúpula de vidrio (`planta.png`: la cúpula tiene las caras dadas vuelta, así se ve su pared de atrás como fondo y la planta delante). Uso: `blender --background --python src/lib/office/art/blender/muebles.py` desde `panel/` (`-- --solo sofa,ventana,limpieza,carga,planta,dron`); también el **dron** (`dron.png`) y el **ascensor** (`ascensor.png`: solo la estructura; el vidrio y las luces los pone el juego) También la **mesa holográfica** (`mesa-holo.png`: la mesa con su emisor; lo que flota encima lo dibuja el juego) y lo de las paredes, de frente como la ventana (`de_frente`): la **pared** (`pared.png`, una textura que llena el cuadro y se repite cada dos baldosas, con los bordes iguales), el **pizarrón** (`tablero.png`, con las divisiones al 28, 50 y 72 % que espera `drawBoard`), la **pantalla** (`pantalla.png`) y la **puerta** (`puerta.png`, con las dos hojas justo donde dice `DOOR_LEAVES` de `draw.ts`, que las corre para abrirla). Con esto todo el arte de la Oficina sale de Blender; el piso, los puestos y los racks los dibuja el juego con código. **Ojo al probar el panel con `next dev` en otra carpeta** (`SKILLFORGE_DIST`): esa carpeta guarda accesos directos a `node_modules`; se borra con `cmd /c rd /s /q`, no con `rm -rf`, que vacía los paquetes a los que apuntan. Y la **consola de cada puesto** (`puesto.png`: el riel en arco con sus postes y el proyector; el origen del modelo, el emisor, cae en el centro del cuadro, y por ahí la ubica `desk.ts`). |
| `art/atlas.ts` | Generado: una sola imagen con todas las piezas y dónde está cada una (`null` si todavía no hay arte) |
| `test/` | Las pruebas: motor, flujos («llega este evento → los robots hacen esto»), cámara, lectura de la sesión, observabilidad, puestos, colores, logros, el edificio, el idioma del juego y limpieza del arte (`ts-ext.mjs` les resuelve los imports sin extensión) |

**Las pantallas** — [`panel/src/components/office/`](../../../panel/src/components/office).

| Archivo | Qué hace |
|---------|----------|
| `OfficePage.tsx` | La pantalla **Oficina**: el juego a pantalla completa con una barra arriba (sesión; en vivo, repetir o demo); lo que tocás, la sesión y el diario se abren en ventanas encima |
| `OfficeCanvas.tsx` | El lienzo animado |
| `Loading.tsx` | La pantalla de carga, como la de un juego; si la sesión recién se lanzó, dice que está arrancando |
| `NewSession.tsx` | La pantalla de «Nueva sesión» (sola si el proyecto no tiene sesiones; si no, con ＋ Nueva sesión): el formulario de Sesiones (`NewRunForm`), con el equipo descansando atrás |
| `NextSteps.tsx` | La barra y la ventana de «Cómo seguir» y el informe final: los mismos componentes de la pantalla de la sesión |
| `Console.tsx` | La consola holográfica: la actividad en vivo, las consultas entre agentes y las devoluciones (`ActivityFeed`, `ExchangesList`); se minimiza a una pastilla |
| `TaskBoard.tsx` | El pizarrón de tareas como holograma (o el de una zona); al tocar una tarea, el mismo detalle que en la sesión (`TaskDetailView`) |
| `Terminal.tsx` | La terminal holográfica de un robot: lo que hace en vivo; lo sigue mientras camina. Hasta tres abiertas |
| `AgentCard.tsx` | La ficha holográfica de un agente, con el botón Chat |
| `Cards.tsx` | El mazo de un agente dentro de su ficha (`Mazo`): cartas de clase (su rol), arma (herramienta y modelo), respaldo, poderes (skills) y objetos (integraciones); se dan vuelta al tocarlas y van con paginador. Los datos, de `/api/runs/<id>/cards`; en la sesión de otra PC solo se ve el arma, y en la demo los mazos son inventados (`demoCards`). También las cartas de **logro** con su rareza (`achievements` de `stats.ts`): primeras en el mazo y reveladas de a una en el fin de nivel (`Logros`) |
| `AgentChat.tsx` | El chat con un agente (el mismo de la sesión), con adjuntos; uno por agente, minimizables. Es parte del juego: mientras responde muestra lo que va haciendo su herramienta y cuánto lleva (la actividad del chat posterior a tu mensaje, prolija con `tidyActivity`) y su robot lo dice en la escena (`chatDoing`); al terminar, el robot dice cómo empieza la respuesta (`setChatting(…, answer)`, `chatExcerpt`) y, con el chat minimizado, la respuesta aparece en un globo sobre el robot (`GloboRespuesta`, lo sigue con `actorScreen`) con «Ver completo»; arriba de donde escribís hay **pedidos rápidos** (`RAPIDOS`) que se mandan de un toque. En el celular (`mobile/app/src/office/chat.tsx`): la actividad en vivo y los pedidos rápidos |
| `Verification.tsx` | La ventana del rack: la verificación que corre, cuántas pasaron y fallaron, y el historial |
| `ObservabilityPanel.tsx` | El detalle de las pantallas de la pared: consumo, tareas y calidad |
| `LevelComplete.tsx` | La pantalla de fin de nivel: aparece sola cuando la sesión que mirás termina bien; después, con «Resultado» |
| `RobotAvatar.tsx` | El robot de un rol como imagen chica, para las tarjetas y el detalle de las tareas |
| `OfficeFloating.tsx` | La ventanita que aparece sola cuando una sesión está trabajando |
| `ViewInOffice.tsx` | El botón «Ver en la Oficina» de la pantalla de una sesión |
| `OfficeMini.tsx` | La oficina de una sesión sola y sin nada para tocar (pantalla `/mini?run=<id>`): la enmarca el inicio de opensoma en su ventanita |
| `BuildingScene.tsx` | El lienzo del edificio (varias oficinas): ver «El edificio» |
| `holo.tsx` | El estilo de holograma (marco, brillo, barrido) que comparten las ventanas |
| `window.tsx` | Mover y agrandar las ventanas; se recuerda por ventana en `localStorage` |

**Los hooks** — en [`panel/src/lib/hooks/`](../../../panel/src/lib/hooks): `use-office.ts` (`source.ts` para
React, leyendo con `fetch`) y `office-preferences.ts` («Abrir sola al iniciar una sesión», de este navegador).

## El celular

La app (`mobile/app/`) tiene la misma Oficina. `engine.ts`, `draw.ts`, `camera.ts`, `minimap.ts`, `sprites.ts`,
`desk.ts`, `stats.ts`, `demo.ts`, `source.ts` y `art/atlas.ts`, y lo del edificio (`building.ts`, `building-draw.ts`
y `art/building-atlas-clara.ts`), se copian a `mobile/app/src/office/game/` con `node scripts/copy-office.mjs` (desde
`mobile/app/`): después de cambiarlos o de regenerar el arte, hay que volver a copiarlos. Por eso `lib/office/` no
puede importar nada del panel. Las ventanas del celular son propias (`mobile/app/src/office/`), adaptadas de las del
panel. Más en [09 · Celular y puente](09-celular-y-puente.md).

## El edificio (varias oficinas)

Cuando un proyecto se trabaja en varias oficinas (una por PC), el juego las muestra como un **edificio en corte, con
dos oficinas por piso**: un ala a cada lado, y el hall con los ascensores en el medio (así es ancho y aprovecha la
pantalla, en vez de una torre). En cada ala se ve **su oficina de verdad** (la misma sala de la pantalla Oficina, viva, con sus
puestos, su pizarrón y su equipo trabajando, a la mitad de tamaño), y por el frente suben y bajan tres ascensores con
la persona de cada oficina, con su cartel. **Cada oficina tiene su color**: el Vos de cada una lleva el traje de ese
color y su cartel dice su equipo por defecto («Backend Java»; sin equipo, el nombre de su PC), en el edificio (cuando
camina, viaja en el ascensor o cruza a entregar un pedido) y **dentro de su sala**, donde además lleva un aro de ese
color a los pies; así se sabe de quién es cada Vos, que si no son todos iguales. El color sale del nombre de la PC
(`officeHues` en `building.ts`), por eso es el mismo en todas las PCs y en el celular sin ponerse de acuerdo; solo se
pinta el azul del traje (`dyeSuit` en `sprites.ts`: la piel, el pelo y la tablet quedan igual). Con una sola oficina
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

**La planta baja es la recepción del proyecto.** En la vereda están los **frentes del tablero del proyecto**, un cubo
por cada uno: encendido el que se puede empezar, apagado el que espera a otro, ámbar el que tiene una oficina y verde
el terminado. Van en la **playa de los frentes**: una tarima en la vereda con un lugar marcado para cada cubo (27; el arte dice dónde, `medidas.frentes`, y `frontSpot` los pone ahí), con las plantas en sus puntas, lejos de los cubos. Si hay más frentes que lugares, **se apilan** (hasta tres por lugar: 81; `frontSlot`), y los primeros de la lista —los que se pueden empezar— quedan siempre arriba, a la vista y a mano; debajo van los que siguen (en curso, esperando, terminados). Todos se pueden tocar (`frontAt` responde por el que queda delante, en el orden en que se dibujan: `frontOrder`); recién pasados los 81 aparece el «+N». El que se puede empezar proyecta un haz hacia arriba, el que está en curso hace latir su lugar y el terminado lleva un tilde. Tocando uno se abre su ficha, una ventana holográfica como las demás de la Oficina (`HoloDialog`) (cómo está, a quién espera, a quién le toca, qué entrega) con **Lanzar
sesión** y, si hay más de un equipo, con cuál.

**Lanzar desde un cubo se ve.** La sesión se lanza en el momento (el mismo pedido que hace «Nueva sesión» desde una
tarea del proyecto, con la orden que arma `lib/project-task-order.ts`) y, mientras arranca, la persona de esta PC hace
el **mandado** (`Errand` en `building.ts`): si estaba arriba baja por el ascensor, sale a la vereda, se para delante
del cubo, lo levanta, vuelve a la cabina con el cubo en alto, sube a su piso y entra a su ala. Cuando llegó **y** la
sesión ya tiene su id, la Oficina entra sola a la oficina de esta PC con esa sesión en vivo. Si el lanzamiento falla
(otra PC tomó el frente antes, no hay conexión), el mandado se cancela (`cancelErrand`), el cubo queda en su lugar y
arriba se dice por qué. Es la única vez que alguien se ve en la planta baja: el resto del tiempo entra y sale por
adentro. **Con más detalle…** abre «Nueva sesión» (`/sessions?tarea=<id>`) para precisar la orden antes de lanzar.

**La terraza tiene vida** (`roofLife` en `building-draw.ts`, dibujado encima del arte, que es una foto quieta): los
ventiladores de los equipos de aire giran, los equipos de comunicaciones cobran vida (están en la foto de Blender —una torre reticulada con paneles y enlaces, el pedestal del radar, un radomo, un plato satelital y dos mástiles— y sus medidas vienen en `medidas.terraza`; `roofGear` les dibuja encima lo que se mueve: la antena del radar girando con su haz y, flotando arriba, su **pantalla holográfica**, que marca a cada dron donde está de verdad cuando el barrido le pasa por encima; las ondas que salen de la punta de la torre y las luces de su plataforma; el radomo que late; la señal que sube del plato; y las balizas) y unos drones (un cuadricóptero hecho en Blender, la pieza `dron` del arte; el juego le pone las hélices girando, la luz de la panza y la baliza, cada uno de su color, con lo que dice `medidas.dron`) van y vienen entre los dos
helipuertos. Las posiciones son las de `art/blender/edificio.py`. Cuando uno de los de la terraza se apoya en su helipuerto, **carga la batería** (`charge`): el aro se enciende y proyecta un tubo de luz, unos aros de energía suben y se cierran sobre él, y arriba una batería de su color se va llenando hasta que le toca salir de nuevo. Otros tres drones son los **vigilantes**, que recorren el edificio entero por fuera (`patrolDrones`) haciendo la ronda por paradas: avanzan un tramo, se quedan quietos frente al edificio y lo barren con su reflector (un haz de su color hasta la cara que tienen enfrente, con una mira que late), y siguen: dos le dan vueltas en espiral, de la vereda hasta pasar la terraza y de vuelta, cada uno para su lado, y otro revisa el frente yendo y viniendo a lo ancho. Nunca pisan la planta del edificio, así que alcanza con mirar de qué lado están para saber si quedan tapados (`droneHidden`): los que pasan por detrás se dibujan antes que el edificio y los demás, al final.

La **demo** sigue estando (Oficina → Demo → **Varias oficinas**): nueve oficinas inventadas, para mostrarlo sin otras
PCs.

**En el celular** está el mismo edificio, en la pantalla **Pisos** (`mobile/app/src/office/building.tsx`, un
componente DOM como la escena de la Oficina, con la lógica, el dibujo y el arte copiados del panel). Aparece arriba
cuando el proyecto está en dos o más de las PCs vinculadas: cada PC es una oficina con su equipo, con su nombre
escrito sobre el ala (`labels`: ahí no hay puntero para pasar por encima), y en la vereda están los frentes. Tocando
una oficina se pasa a esa PC (la que ya se mira abre su Oficina) y tocando un frente se ve qué es; un dedo arrastra y
dos pellizcan para acercar. Desde el celular los frentes se miran: se toman y se lanzan desde la PC.

Falta: que los viajes del ascensor signifiquen algo (una sesión que arranca, un frente que termina) y reemplazar el
edificio plano de la pantalla Pisos del panel (`components/floors/Building.tsx`).

| Qué | Dónde |
|-----|-------|
| El modelo, en Blender: la planta baja con su entrada, un piso vacío que se apila (dos alas, cada una de la medida de una sala de la Oficina, y el hall), la terraza, la cabina y el dron de la terraza | `lib/office/art/blender/edificio.py` → `art/blender/raw/edificio-*.png` y `edificio.json` |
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

**Un edificio inteligente, en un parque.** Ya no tiene nada robótico: se sacaron los drones (los de la terraza y los
vigilantes), la torre de comunicaciones, el radar con su pantalla, el radomo, el plato y las balizas, con todo lo que
los animaba. La **terraza** (`terraza_verde` en `edificio.py`) es la de un edificio moderno: en un ala, un jardín
(césped, canteros con árboles, un deck de madera con bancos y una sombrilla); en la otra, paneles solares; sobre el
hall, dos lucernarios; y al fondo, los equipos de aire. Alrededor va su **manzana** (`drawLandscape` en
`building-draw.ts`, dibujada con código antes que el edificio), chica a propósito: el asfalto, la vereda de esquinas
redondeadas con su cordón, las sendas peatonales, unos canteros de césped con árboles en las esquinas, una isla verde
con pinos del otro lado de la calle y un auto que pasa cada tanto. Lo que sigue describe cosas de la terraza de antes
(drones, radar) que ya no están.

**El edificio es de día**, como la oficina: el modelo se armó primero de noche y sus colores se pasan a los de día en
un solo lugar (`CLAROS` en `edificio.py`: blanco, vidrio celeste, sin contornos, la luz pareja de `oficina_clara.py`).
Es **hondo** (cada sala trae su cocina adelante: `SALA` mide 25,5 baldosas de fondo) y **alto** (si no, la losa de
arriba solo dejaría ver la cocina). `building.mjs` arma `art/building-atlas-clara.ts`. El dibujo (`building-draw.ts`)
pone el piso del hall con las baldosas claras, un vidrio que vela (en vez de oscurecer) la oficina de otra PC, los
carteles blancos, y a quien viaja en el ascensor o cruza a entregar algo como **una persona de saco** del color de su
oficina (`vosLook`), igual que en su sala: camina mirando hacia donde va (las filas de la hoja de las personas, no las
de la hoja de Vos de antes). La pantalla le enciende la cocina a cada sala (`setKitchen`) y pone el cielo de fondo.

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

## La oficina clara (personas que se visten)

La Oficina es una oficina **de día**, con escritorios, monitores, sillas y **personas** que se visten. Antes había
además una escena futurista con robots, que se elegía arriba en la pantalla: se sacó (el selector, el edificio de
noche y los retratos de robots). El motor no cambió por eso: quién camina a dónde, los puestos, el pizarrón, los
cubos, las consultas. En `draw.ts` todavía queda dibujo de aquella escena —lo que se ve un instante mientras carga el
arte, y el pizarrón y las pantallas de la pared, que siguen con su arte de antes—: se va sacando a medida que cada
cosa pasa al arte de día. En el código, lo de día se sigue llamando «clara» (`clara`, `LIGHT`, `atlas-clara.ts`).

- **Cómo se elige**: `loadLightArt()` (`sprites.ts`) devuelve el arte de siempre más `clara` (`LightArt`, de
  `people.ts`). `drawOffice` anota ese arte en `LIGHT` y cada parte que cambia lo mira: el piso y las paredes
  (claros, dibujados con código), los marcos de lo que cuelga de las paredes (pantallas, ventana, puerta), el puesto
  (`drawLightDesk`: el escritorio, lo que muestran sus tres monitores según qué hace el agente, y la silla, que va
  después de quien está sentado; cuando el agente habla con otro por una consulta o una devolución, el monitor del
  medio —el de la cámara— muestra la **videollamada**, `drawMeet`: el otro en grande, uno mismo en un recuadro, los
  botones, el borde del color de lo que es y las barritas de la voz de quien habla), los muebles (archivero, sillón, mesa de reuniones, planta, cafetera), los agentes y
  Vos. Lo demás es lo de siempre. Los bordes van suavizados (la de siempre es de píxeles duros).
- **Las personas** (`people.ts`): cada agente es un maniquí con un **aspecto** (`Look`): género (dos siluetas), ropa
  de arriba (remera, camisa, saco, buzo), de abajo (pantalón, short, pollera), peinado (siete, o sin pelo) y los
  colores de la piel, el pelo, la ropa y el calzado. El arte trae una hoja por cada cuerpo vestido y otra por cada
  peinado, con las mismas 9 animaciones que los robots (`frameOf` no cambia), pintadas con **colores marcadores**
  (uno por zona). `personSheet` arma la hoja de cada aspecto —el cuerpo, con el pelo encima— y `recolor` cambia cada
  marcador por el color elegido conservando la sombra y el brillo. Así no hay que dibujar cada combinación de colores:
  24 cuerpos y 7 peinados alcanzan para cualquier color.
- **El aspecto por defecto** sale del nombre del rol y de su lugar en el equipo (`defaultLook`): siempre el mismo, y
  dos vecinos no quedan iguales. **Vestir al equipo** (`LookEditor.tsx`) lo cambia: se guarda por rol en el proyecto
  (`.opensoma/oficina/aspectos.json`, `engine/src/lib/office-looks.mjs`, `/api/office/looks`), así vale para todas
  las sesiones y lo ven la PC y el celular (que solo lo lee). En la demo, lo elegido queda para esa vista.
- **El arte** se hace en Blender, sin contorno oscuro y con sombras suaves: `art/blender/persona.py` (el maniquí;
  saca el cuerpo vestido y, aparte, cada peinado ya recortado por lo que lo tapa) y `art/blender/oficina_clara.py`
  (los muebles, a una unidad por baldosa, con el punto del piso por el que se ubican y las esquinas de las pantallas
  de los monitores). `art/light.mjs` arma con eso `art/atlas-clara.ts`, que va aparte del atlas de siempre: solo se
  baja si alguien abre la oficina clara.
- **La cocina**: en la oficina clara nadie se carga; el equipo descansa en una **cocina** que se suma adelante de la
  sala (`setKitchen` en `engine.ts`, que la pantalla enciende con el estilo claro: el piso crece `KITCHEN_DEPTH`
  baldosas; en la de siempre siguen las bases de carga). `layoutKitchen` arma sus muebles y sus **lugares**: contra la
  pared izquierda la heladera, la mesada (cafetera, pileta, microondas, alacenas), el dispenser y dos máquinas
  expendedoras (de gaseosas y de snacks: quien compra elige de espaldas, la boca se enciende, cae la lata o el paquete
  y se da vuelta tomando o comiendo); después, a lo ancho y
  repitiéndose mientras entre, un desayunador con banquetas, mesas con sillas, un sillón con su mesita y un lugar para
  charlar parados. Quien queda sin trabajo elige un lugar libre (`chargerOf` devuelve el suyo) y cada 14 a 30 segundos
  cambia a otro (`kitchenTick`; con la sesión detenida se quedan donde están). El dibujo pone lo que se hace en cada
  lugar (`kitchenFrame`, con las filas 10 a 14 de las personas): usa la cafetera, la heladera, el microondas o el
  dispenser de espaldas y después se da vuelta tomando o comiendo; se sienta de frente con su taza; charla. Mientras
  alguien los usa, la heladera se abre, la cafetera larga vapor y el microondas se enciende; y dos que quedan al lado
  (`mate`) hablan de a uno, con su globito. Hay además un **rincón de juegos**: la tele con la consola y, enfrente,
  un sillón que se ve de atrás; los dos que se sientan ahí juegan (de espaldas, con el mando) y mientras haya alguien la
  tele muestra un juego de plataformas propio, dibujado con código (`drawTvGame`); sin nadie, queda apagada. El desayunador se dibuja por tramos, para que quien se sienta detrás o pasa
  por delante quede bien.
- **Las ventanas del juego** (la ficha de un agente, el pizarrón, el diario, la observabilidad, el chat, los pedidos,
  el fin de nivel, la consola de cada agente) son **paneles claros**, del mismo día que la escena (`HoloFrame` y
  `HoloDialog`, en `holo.tsx`): vidrio blanco esmerilado, letras oscuras, el azul de la oficina como acento, una
  franja de color arriba y una sombra suave. (Pasaron por un vidrio negro con cian, uno lila translúcido y uno azul
  de medianoche: sobre la oficina de día, lo oscuro desentonaba y lo translúcido lavaba los textos.) Los colores salen
  de variables (`--holo-line`, `--holo-text`…); lo de adentro usa los colores **claros** del panel aunque el panel
  esté en modo oscuro (la clase `oficina-dia`, que en `globals.css` lleva los mismos colores que `:root`). Las
  **cartas del mazo** también son claras: blancas, con el color de su tipo en la franja de arriba, en un velo que
  baja desde ahí y en su borde, y las letras de ese color oscurecido (`--tinta` en `Cards.tsx`). La consola de un
  agente es el mismo vidrio, más transparente. En el celular, lo mismo (`HOLO` en `mobile/app/src/office/holo.tsx`).
- **El archivador** (contra la pared izquierda, al lado de la biblioteca; `cabinetOf` en `engine.ts`): un archivador
  de oficina de dos columnas de cajones, hecho en Blender cerrado y con un cajón abierto (`archivador` y
  `archivador-abierto` en `oficina_clara.py`). Es de donde salen y adonde vuelven las carpetas: quien **toma una
  tarea** pasa primero por él, abre un cajón (el paso `file`, que dura `FILE_MS`; `world.cabinet` dice quién lo usa y
  hasta cuándo), saca la carpeta, va al pizarrón a tocar su tarjeta y vuelve a su puesto; quien **termina una tarea**
  lleva la carpeta verde al pizarrón y después la guarda en el archivador. También **Vos deja ahí las carpetas de la orden** al empezar la
  sesión (antes iban sobre una mesa: ya no se usa la mesa para esto), y sobre él quedan el cartel de la orden y el
  informe final, que se abre tocándolo. Por eso para el juego el archivador es el mueble `mesa` (el nombre de cuando
  todo eso se dejaba en una mesa): lo que busca «la mesa» lo encuentra a él; la mesa larga de la sala de reuniones es
  `mesa-sala`. Mientras el cajón está abierto, quien lo usa se ve de espaldas estirando las manos (fila 14).
- **Carpetas en vez de cubos.** Lo que se lleva de un lado a otro (una tarea, una devolución, la orden, tu respuesta,
  el paquete de la entrega) es una **carpeta** del color de lo que es, con su pestaña, una hoja que asoma y su etiqueta
  (`drawCube` y `heldCube` en `draw.ts`, que conservan el nombre de cuando eran cubos de luz; en el motor siguen siendo
  `carrying` y `CARRY_COLOR`). Las carpetas de la orden se guardan en el archivador; el **mapa del código** (el
  holograma de cubos que flotaba arriba) ya no se dibuja en la oficina: está en la ventana «La sesión», como una lista
  de los archivos que toca el equipo, con los choques (dos agentes cambiando el mismo archivo) primero y en rojo
  (`CodeFiles` en `OfficePage.tsx`, con `codeMap` del motor). En el edificio, quien baja a buscar un frente o
  cruza a entregar algo también lleva una carpeta (`carriedCube`), y los **frentes de la vereda** son carpetas paradas,
  del color de cómo están (`drawFronts`). Donde
  este documento o la guía dicen «cubo» por algo que alguien lleva, hoy es una carpeta.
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
  - **La visita de otra oficina** (`setVisit`, que no es un evento de la sesión: la pone la pantalla, como
    `setChatting`): mientras haya un pedido de otra oficina para esta sin responder (`project.board.requests`), su Vos
    —de saco del color de su oficina, con su nombre— entra por tu puerta y se sienta; Vos arma la reunión con los
    agentes que tienen que ver: quien lidera el equipo y los roles que el pedido nombra en su texto (o los que se le
    pasen en `roles`). Al entrar saluda y, ya sentada, **charlan**: un globo por vez (`tickVisit`: la visita dice lo que vino a pedir, Vos
    contesta —`boss.say`—, opina quien fue del equipo, y así). Al responderlo,
    Vos va hasta su asiento y le da la respuesta en la mano (`visitOut`): la visita agradece y se va por la puerta con
    ella, y cada uno vuelve a lo suyo. La demo trae una visita (los eventos `office_visit` y `office_visit_done`, que
    el juego entiende para la demo y las repeticiones).
  El dibujo (`draw.ts`): la alfombra en el piso, la mesa por tramos (los del fondo quedan detrás y los de adelante,
  delante), una silla por asiento (`silla-sala-*`; la de adelante, de espaldas, va después de quien se sienta), los
  sentados de frente con su taza (fila 12) o de espaldas (fila 2), Vos hablando (fila 13) y la visita (`drawVisit`).
  Las piezas salen de `oficina_clara.py` (`mesa_sala`, `silla_sala`, `pizarra_sala`).
- **Ya no hay rincón de estar en la sala**: el sillón, la máquina de café y la mesa redonda se sacaron. El **rato
  libre de Vos es en la cocina**, como el del equipo (`bossLounge`, `pickLounge` en `engine.ts`): entra, se hace un
  café y después pasa a otro lugar cualquiera (un sillón o una mesa, la consola, la heladera, las máquinas), con las
  mismas animaciones que los agentes (`kitchenFrame`). Quien va por un café mientras espera, también va a la cafetera
  de la cocina (`coffeeOf`). Las carpetas de la orden y el informe quedan en el **archivador** (ver más abajo). Los puestos arrancan en la cuarta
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
- **El rack de la verificación** sigue siendo un rack, con sus leds y su barra de estado (`drawRack`), ahora en
  gabinetes blancos con la puerta de vidrio oscuro. La **biblioteca** queda de adorno: un mueble bajo contra la pared
  izquierda, debajo de las pantallas.
- **La aspiradora y el dron** también tienen su versión clara (`aspiradora`, `aspiradora-2`, `-dormida`, `-feliz`,
  `dock-limpieza` y `dron` en `oficina_clara.py`): una aspiradora robot oscura con su aro azul y su pantallita con ojos
  (sus cepillos giran mientras anda o barre, duerme en su base con sus «z» y se pone contenta al terminar), y un dron de
  cuatro hélices azul. Hacen lo mismo que en la oficina de siempre; cambia el dibujo (`drawCleaner`, `drawDock`,
  `drawDrone`).
- **La cámara**: la oficina clara se puede acercar, alejar y mover siempre, no solo con un equipo grande (`cam.free`
  en `camera.ts`, que la pantalla enciende con el estilo claro). Arranca mostrando la sala entera, con la cocina hasta
  la punta de adelante, y queda donde la lleva quien mira; tiene el mismo minimapa y los mismos botones.
- **En el edificio** cada ala se dibuja con el estilo elegido (sin la cocina: ahí cada uno descansa en su lugar); **Vos** es una persona más, de saco (del color de su
  oficina si el proyecto tiene varias).

## El arte

Es propio de opensoma (generado con Qwen siguiendo [los pedidos de arte](oficina/PEDIDOS-DE-ARTE.md): estilo, medidas y el texto para pedir cada pieza, los robots y Vos); no usa kits comprados ni arte de otros juegos.
Lo que cambia con la sesión (tarjetas, gráficos, luces, el rack, los tableros de las zonas) se dibuja con código
encima. Si falta una pieza, `draw.ts` la dibuja con formas, así que con `atlas.ts` en `null` la Oficina igual se ve
completa.

## Pruebas

```bash
cd panel && npm test
```

Corre `src/lib/office/test/*.test.mjs`, y también las de `src/i18n/test/` y `src/lib/test/`, con Node 22.6 o más nuevo
(carga el `.ts` sin compilar).
