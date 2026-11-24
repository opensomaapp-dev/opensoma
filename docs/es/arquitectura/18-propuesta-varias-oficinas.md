# Propuesta: un proyecto, varias oficinas

> **Estado: implementada.** Las ocho etapas (0 a 7) están hechas (noviembre de 2026). Cada sección describe lo que
> se hizo; al final de cada una figura lo que **falta probar con varias PCs de verdad** y lo que quedó afuera a
> propósito. La lista completa de lo que no está probado está en [Lo que falta probar](#lo-que-falta-probar).

> **Cómo se llama hoy cada cosa.** Este documento cuenta cómo se construyó, con las palabras de entonces. En la
> interfaz ahora se dice **backlog** (el tablero del proyecto), **ítem** (un frente), **sprint** (lo que hoy se puede
> hacer) y **cerrar el sprint** (integrar los frentes). Además, un ítem ya no se destraba cuando termina aquel del
> que depende, sino cuando se **cierra su sprint**; y cada cierre deja una **retro**. Todo eso está en
> [20. Backlog, sprints y retro](20-backlog-sprints-retro.md). En el código los nombres no cambiaron.

## La idea

Hoy opensoma coordina un equipo de agentes **dentro de una PC**. La propuesta es subir un nivel: una empresa con un
proyecto grande, repartido en varias oficinas, cada una con sus computadoras y su opensoma, **todas trabajando sobre
el mismo proyecto**.

Es la misma idea que ya tiene el producto, repetida un piso más arriba:

| Nivel | Quién coordina | Qué coordina | Estado |
|---|---|---|---|
| Sesión | El motor de sesiones | Los roles de un equipo de agentes | Hecho |
| Proyecto en una PC | La persona, con sesiones en cadena | Varios equipos, uno después de otro | Hecho |
| **Proyecto en varias PCs** | **opensoma, entre instancias** | **Varias oficinas a la vez** | **Esta propuesta** |

Es lo que convierte a opensoma de la herramienta de una persona en la plataforma de una organización.

## De dónde se parte (lo que el código ya hace)

- **Cuenta y puente.** Cada PC se conecta por un WebSocket saliente al puente (un Worker de Cloudflare con un objeto
  por PC y uno por cuenta). La cuenta es un correo con un código de un solo uso; guarda la lista de PCs
  (`mobile/bridge/src/account.js`, `index.js`).
- **Pisos.** Una PC ya ve a las otras de la cuenta: la tarjeta «Otros pisos» del inicio y el selector «Piso» de la
  Oficina muestran su proyecto abierto, sus sesiones activas, las tareas hechas y quién trabaja. Antes de esta
  propuesta era **solo lectura**: el puente y la PC rechazaban todo lo que no fuera leer (`desktop/lib/mobile.cjs`,
  `allowed()`). La etapa 6 lo amplió con una lista cerrada propia (`allowedRemote`).
- **El trabajo ya viaja por git.** Cada sesión deja sus commits en una rama `feature/<id>`; las especificaciones
  (`specs/`) están versionadas. Las tareas paralelas se integran con `git merge` y un agente resuelve los conflictos.
- **Sesiones en cadena.** Una sesión puede partir de otra: sigue en su rama y recibe su `ENTREGA.md`.

## Lo que hoy lo impide

Todo lo que coordina vive **en el disco de una PC** y fuera de git:

| Qué | Dónde está | Por qué no alcanza |
|---|---|---|
| El tablero de tareas | `<proyecto>/.opensoma/board/tasks/TASK-N.md` | Local y excluido de git. La numeración usa un candado del disco: dos PCs darían el mismo número |
| El estado de una sesión | `<proyecto>/.opensoma/runs/<id>/` | Local. «Partir de» otra sesión exige su `state.json` en esa misma carpeta |
| La memoria del equipo | `<proyecto>/.opensoma/memoria.json` | Local: lo que aprende una oficina no le llega a otra |
| El equipo y los packs | `team.yaml`, `.opensoma/` | Excluidos de git a propósito (en el repositorio no queda nada de opensoma) |
| Qué proyecto es cuál | La ruta de la carpeta en cada PC | Dos PCs no tienen forma de saber que trabajan sobre el mismo proyecto |
| Quién aprobó | No se registra | `approve()` anota la decisión, no la persona |
| Personas y permisos | No existen | Solo hay «la cuenta» y la lista cerrada de lo que puede el celular |
| El motor no publica | No hace `push` | Las ramas quedan en la PC hasta que un rol de entrega (o la persona) las sube |
| El puente ve el contenido | Sin cifrado de punta a punta | Aceptable para mirar un resumen; no para que por ahí pase el tablero de una empresa |

## Principios del diseño

1. **Git es el punto de encuentro del trabajo.** El código, los documentos y las especificaciones ya viajan por el
   repositorio del proyecto. No se inventa otro canal ni un servidor central que guarde código.
2. **El puente avisa, no guarda.** Sirve para saber quién está, qué hace y que «algo cambió». La verdad está en el
   repositorio y en cada PC.
3. **Cada oficina sigue siendo autónoma.** Si se corta la conexión, sigue trabajando en lo suyo y se pone al día al
   volver. Nada depende de estar conectado todo el tiempo.
4. **En las ramas del proyecto no queda nada de opensoma** (regla 6 de `AGENTS.md`). Lo que opensoma necesite
   compartir va en referencias propias de git (`refs/opensoma/…`), que no aparecen como ramas ni ensucian la historia.
5. **Publicar lo decide una persona.** Subir una rama o el tablero al repositorio remoto es una acción explícita, igual
   que hoy un `push`.
6. **Lo que una PC puede pedirle a otra sigue siendo una lista cerrada**, con su prueba (regla 8).
7. **Sigue siendo agnóstico**: cada oficina usa las herramientas de IA que tenga.

## Cómo se llama cada cosa

Hoy un **piso** es una PC. Se propone sumar dos niveles, con la misma metáfora de la Oficina:

- **Organización**: la empresa. Agrupa cuentas de personas.
- **Oficina** (o sede): un grupo de pisos que trabaja junto.
- **Piso**: una PC con su opensoma (lo que hay hoy).
- **Frente**: una parte del proyecto grande asignada a una oficina.

## Etapas

Cada etapa sirve sola y deja a la siguiente más cerca. El tamaño es relativo (chica: días; mediana: una o dos
semanas; grande: varias semanas).

### Etapa 0 · Cimientos (chica) — hecha

Lo que necesitan todas las demás.

> **Hecho.**
> - **Identidad del proyecto**: `sharedProject(root)` en `engine/src/lib/shared-project.mjs` devuelve `{ id, repo }` a partir
>   del remoto `origin` (o el primero por nombre), normalizado (`normalizeRemote`: sin protocolo, **sin credenciales**, sin
>   `.git`, en minúsculas). Lee el archivo de configuración de git sin correr `git` (lo llama el servidor del panel).
>   Lo informan el resumen de cada proyecto (`projectOverview().shared`, que es lo que las otras PCs leen por el puente)
>   y `/api/project` del panel.
> - **Quién**: `recordPersonAction(projectRoot, id, action, by, detail)` del motor deja un evento `person_action` en la
>   sesión. El panel lo anota al recibir el pedido (`notePerson` en `runs-fs.ts`), con el autor que arma `lib/who.ts`
>   desde encabezados que pone opensoma (`x-opensoma-cuenta`, `x-opensoma-piso`, `X-Opensoma-Celular`,
>   `x-opensoma-celular-nombre`): la ventana en `desktop/main.cjs` (`personHeaders`) y lo del celular en
>   `desktop/lib/mobile.cjs`. Se registra lanzar, aprobar, pedir cambios, retomar, detener, indicar, saltear, cambiar
>   la herramienta de un rol, pedir correcciones, responder una consulta y tomar o devolver un paso. La actividad de
>   la sesión lo muestra en el panel y en el celular.
> - **Pendiente**: quién eliminó una sesión (se borra con su registro) y el nombre del piso que mira como visor.

- **Identidad del proyecto.** Un identificador que sea el mismo en todas las PCs. Se deriva de la dirección del
  repositorio remoto (normalizada); si no hay remoto, el proyecto no se puede compartir y la app lo dice.
- **Registrar quién.** Cada aprobación, rechazo, orden o indicación guarda quién la hizo (la cuenta) y desde dónde
  (panel, celular, qué piso). Hoy solo las consultas guardan «celular» o «panel».
- **Pruebas** de las dos cosas.

*Listo cuando:* dos PCs con el mismo repositorio clonado muestran el mismo identificador de proyecto, y el historial de
una sesión dice quién aprobó cada paso.

### Etapa 1 · Ver todo el proyecto desde un lugar (chica) — hecha

Solo lectura: no cambia nada de seguridad.

> **Hecho.** La pantalla **Pisos** del panel (`/floors`, `panel/src/components/floors/ProjectFloorsPage.tsx`): este
> proyecto en todas las PCs de la cuenta. Pide a cada piso su `/api/mobile/summary` (ya estaba en la lista cerrada) y
> `floorsOfProject` (`panel/src/lib/floors-project.ts`) toma de cada uno el proyecto con la misma identidad y suma
> sesiones en curso, lo que espera aprobación, tareas y consumo de 30 días (total y por herramienta). Esta PC sale de
> `/api/project/overview`. Una sesión de otra PC se abre en la Oficina; un piso con un opensoma anterior se avisa.
>
> **Hecho: el edificio.** Arriba de Pisos el proyecto se ve como un edificio (`Building.tsx`,
> `panel/src/lib/floors-building.ts`): un piso por PC, con los robots de su equipo; la planta baja es el tablero del
> proyecto. Es el «mapa de pisos»: vive en Pisos, no adentro del juego de la Oficina.
>
> **Hecho después: el edificio del juego.** La Oficina, con el proyecto en dos o más PCs, arranca en un edificio hecho
> con el arte del juego: una oficina por PC (dos por piso), con su equipo adentro, y los frentes del tablero como
> cubos en la vereda de la planta baja, que se lanzan desde ahí. (Estuvo también en la pantalla Pisos del celular; después el juego se sacó de la app.)
> Detalle: [16 · La Oficina](16-oficina.md), «El edificio».
>
> **Hecho: en el celular.** La pantalla **Pisos** de la app (`mobile/app/src/app/floors.tsx`, con la cuenta en
> `mobile/app/src/lib/floors.ts`): un piso por cada PC que el celular tiene vinculada y que tiene el mismo proyecto,
> con su sesión, su equipo y las tareas del proyecto que tomó; la planta baja es el tablero. Le pide a cada PC su
> `/api/mobile/summary` y a la que está mirando, `GET /api/shared-board` (que se sumó a la lista cerrada: solo ver).
> Tocar un piso pasa a esa PC.

- Una pantalla **«El proyecto en todas las oficinas»**: para un mismo proyecto, las sesiones de cada piso (activas y
  recientes), qué equipo trabaja, las tareas, lo que espera aprobación y el consumo por piso y por herramienta.
- Usa lo que ya existe (el visor de pisos y `/api/mobile/summary`), agrupado por el identificador de la etapa 0.
- En la Oficina: un mapa con los pisos que trabajan en ese proyecto.
- En el celular, lo mismo.

*Listo cuando:* desde una PC o el celular se ve, sin abrir cada piso, quién hace qué en el proyecto y cuánto gastó.

### Etapa 2 · Relevo entre oficinas (mediana) — hecha

Que una sesión en una PC pueda **partir de** una que terminó en otra.

> **Hecho** (`engine/src/run/relay.mjs`):
> - `publishRun`: sube la rama `feature/<id>` y, en `refs/opensoma/sesiones/<id>`, un commit suelto con `relevo.json`
>   (orden, equipo, rama, commit final, tareas, quién y cuándo la publicó, la foto del equipo) y `ENTREGA.md`. No toca
>   la carpeta ni ninguna rama. Solo sesiones **terminadas**, con **rama propia** (nunca `main`) y hechas en esa PC.
> - `listPublished`: consulta el remoto y lista las publicadas, diciendo cuáles ya están en esta PC.
> - `bringRun`: baja la rama (solo la adelanta: si esta PC tiene cambios propios en esa rama, no la pisa) y deja la
>   sesión como **traída**: un `state.json` mínimo, terminado y marcado `imported`, con su informe. Con eso, «partir
>   de» funciona con el camino de siempre: **el motor no cambió** (en vez de dejar de exigir el `state.json` local,
>   se lo trae).
> - Lo que viene del remoto se valida (`cleanRelay`): lo escribió otra PC. Un relevo que apunta a una rama que no es
>   de sesión no se trae.
> - En el panel: **Publicar para otras PCs** en una sesión terminada, y **Sesiones de otras PCs** en «Nueva sesión».
>   Corren en un proceso aparte (`engineCall`). Publicar y traer quedan registrados con quién lo hizo.
> - **No se puede desde el celular ni desde otra PC**: la lista cerrada lo rechaza (y tiene su prueba).
>
> **Pendiente**: probar las referencias propias contra GitHub, GitLab y Bitbucket (las pruebas usan un remoto en una
> carpeta); despublicar una sesión; publicar sesiones sin terminar.

- **Publicar una sesión**: una acción de la persona que sube la rama `feature/<id>` al remoto y, en una referencia
  propia (`refs/opensoma/sesiones/<id>`), lo mínimo para retomarla: `ENTREGA.md`, el resumen, el equipo que la hizo y
  el commit final. Nada de eso aparece en las ramas.
- **Traer una sesión**: en otra PC, «Nueva sesión → partir de…» lista también las sesiones publicadas del proyecto. Al
  elegir una, opensoma trae la rama y la referencia, y arranca desde ahí.
- El motor deja de exigir el `state.json` local para «partir de»: le alcanza con el relevo.

*Listo cuando:* la oficina A termina el backend, lo publica, y la oficina B lanza su sesión de QA partiendo de esa,
sin copiar carpetas a mano.

> **Hecho (de la etapa 1): el edificio.** Arriba de la pantalla Pisos, el proyecto se ve como un **edificio en corte**:
> un piso por PC que lo tiene (esta PC es la planta 1) y, abajo, la planta baja con el tablero del proyecto.
> - En cada piso están los robots de su equipo, los mismos de la Oficina: los que trabajan flotan frente a su pantalla
>   con la tarea que hacen; los demás descansan. Sin sesión en curso, descansa el equipo de la última.
> - Un piso que espera a una persona late en ámbar; uno sin conexión queda apagado. Al costado, la sesión, su avance y
>   la tarea del proyecto que el piso tiene tomada.
> - Tocando un piso se abre su sesión (la de esta PC) o su Oficina (la de otra PC, por el puente).
> - Qué muestra cada piso lo arma `panel/src/lib/floors-building.ts` (con su prueba); el dibujo es
>   `panel/src/components/floors/Building.tsx`. Para eso el resumen de cada proyecto (`projectOverview`) ahora manda,
>   por sesión en curso, el equipo (`roles`) y su tarea del proyecto (`projectTask`). Una PC con un opensoma anterior
>   no los manda: se ven solo los robots que están trabajando.
> - Lo de las otras PCs llega resumido cada 20 segundos: el detalle fino (cada paso de cada agente) está al entrar al
>   piso. En el celular está en la pantalla Pisos (`mobile/app/src/app/floors.tsx`).

### Etapa 3 · Tablero compartido (grande) — hecha

El corazón de la propuesta.

> **Hecho: el tablero del proyecto** (`engine/src/board/shared.mjs`), aparte del tablero de cada sesión, que sigue
> local.
> - Vive en `refs/opensoma/tablero` del repositorio remoto: un commit por cambio, con un solo archivo
>   (`tablero.json`). No es una rama.
> - **Sin servidor que arbitre, y sin mezclar versiones.** Cada cambio baja lo último, aplica la operación y sube sin
>   forzar. Si otra PC subió en el medio, git rechaza la subida y la operación **se vuelve a aplicar** sobre lo nuevo
>   (hasta 6 veces). Dos PCs que toman la misma tarea a la vez: la segunda, al reintentar, la encuentra tomada. Por eso
>   alcanza con un archivo y no hace falta un archivo por tarea ni un prefijo por piso: la numeración (`P-1`, `P-2`…)
>   tampoco choca.
> - Operaciones: crear, editar, **tomar** (queda a nombre de la PC, la cuenta y, si hay, la sesión), soltar (la que
>   la tiene; otra solo a la fuerza), terminar con una nota, reabrir y quitar.
> - En el panel: la sección **El trabajo del proyecto** de la pantalla Pisos (`SharedBoard.tsx`, `/api/shared-board`),
>   que vuelve a preguntar cada 30 segundos (si el tablero no cambió, es un solo viaje a la red: no baja nada).
> - Desde el celular u otra PC se puede **ver** (`GET /api/shared-board`); cambiarlo, no (lista cerrada, con su prueba).
>
> **Hecho: seguir sin conexión.** Leer usa la última copia que se bajó. Un cambio que no llega al remoto queda en una
> **cola** de la PC (`.opensoma/tablero/pendientes.json`) y la tarea se ve «sin subir». Al volver la conexión, la
> cola sube sola, en orden, antes de cualquier otra lectura o cambio.
> - Las operaciones son las mismas cuando suben en el momento y cuando salen de la cola (`OPS` en `shared.mjs`).
> - Una tarea creada sin conexión tiene un número provisorio; en la cola se la nombra por una clave, y su número
>   definitivo se sabe al subir (otra PC pudo usar ese número mientras tanto). Lo que se le hizo después la sigue.
> - Si mientras tanto otra PC hizo algo que lo contradice (tomó esa tarea), ese cambio no entra y queda un **aviso**
>   (`.opensoma/tablero/avisos.json`) que la persona descarta en la pantalla.
> - **Lanzar una sesión desde una tarea sí pide conexión**: es trabajo caro y, si otra PC la tomó, se haría dos veces.
>
> **Hecho: avisar que el tablero cambió.** Después de un cambio, la PC manda por el puente `{ tipo: "novedad", tema:
> "tablero" }`; el puente se lo pasa a las otras PCs de la cuenta y de la organización, y su pantalla vuelve a leer
> en el momento (`panel/src/lib/floor-news.ts`, `announce`/`onNews` en `desktop/lib/mobile.cjs`). El aviso no lleva
> contenido. Sin puente, o con el puente sin actualizar, sigue valiendo la consulta de cada 30 segundos.
>
> **Hecho: la memoria compartida** (`engine/src/memory/shared.mjs`). Lo que aprende el equipo de una PC le llega a
> las otras por el mismo mecanismo, en `refs/opensoma/memoria` (`board/shared-ref.mjs` es lo común a los dos).
> - Juntar es sumar: la misma nota dicha en dos PCs queda una vez; una nota que alguien sacó a mano se saca en todas
>   (salvo que la anoten de nuevo después). Cada nota dice de qué PC salió.
> - Se pone al día al arrancar y al terminar cada sesión (`runner/run.mjs`). Espera poco a la red y nunca frena.
> - Solo en proyectos que ya usan el tablero compartido: un proyecto de una sola PC no sube nada.
>
> **Hecho: una sesión atada a una tarea del proyecto** (`engine/src/run/project-task.mjs`).
> - En el tablero, **Lanzar sesión** lleva a Sesiones con la tarea elegida (`/sessions?tarea=P-3`). Sin escribir nada,
>   la orden es la tarea (título y detalle).
> - Al lanzar, el panel **primero toma la tarea** para esta PC, con el id de la sesión, y recién después arranca. Si
>   otra PC la tomó antes, la sesión no arranca. Si la sesión no llega a arrancar, la tarea se suelta.
> - La sesión guarda la tarea en su estado (`projectTask`; llega al ejecutor por `OPENSOMA_RUN_PROJECT_TASK`). Cuando
>   termina con todas sus tareas hechas, el ejecutor la **da por terminada** en el tablero, con una nota (la sesión y
>   su rama), y deja el evento `project_task` en la sesión. Lo hace el ejecutor y no el motor porque el tablero
>   compartido usa el relevo, y el relevo usa el motor.
> - La sesión **arranca de lo último de la rama principal del repositorio** (`freshRemoteBase` en
>   `engine/src/run/git.mjs`: trae el remoto y crea su rama desde `origin/main`, sin seguimiento), y no de la rama
>   donde quedó parada la carpeta por la sesión anterior. Así parte de lo que ya entregaron las otras PCs y nadie
>   cambia de rama ni trae nada a mano. Lo que había sin guardar viaja a la rama nueva. No vale si se eligió partir
>   de otra sesión (por ejemplo, de una integración). Si no hay remoto o no responde, sigue desde donde está la
>   carpeta y lo dice en la consola de la sesión.
> - Si no se llega al remoto, la tarea queda «en curso» y la sesión lo dice: se termina a mano desde Pisos, o sola
>   cuando la sesión se retome y vuelva a terminar.
> - Desde el celular no se puede lanzar una sesión atada a una tarea (la lista cerrada lo rechaza, con su prueba).
>
> **Sin probar de esta etapa:**
> - Las referencias propias de git contra GitLab y Bitbucket (contra **GitHub ya se probó** con un proyecto real:
>   crear, tomar y terminar una tarea desde una sesión).
> - El aviso por el puente con el puente publicado (se probó con el simulador de Cloudflare).

- **Dónde vive.** En el repositorio, en una referencia propia (`refs/opensoma/tablero`). Como cada tarea ya es un
  archivo, dos oficinas que tocan tareas distintas se juntan sin conflicto.
- **Numeración sin choques.** Cada piso numera con su prefijo (`TASK-A-12`), así dos PCs no dan el mismo número sin
  hablarse.
- **Tomar una tarea.** Un piso la marca como suya y sube el cambio. Si otro la tomó antes, git rechaza la subida: el
  piso se entera, trae el tablero y elige otra. No hace falta un servidor que arbitre.
- **Avisos.** Al subir un cambio, el piso avisa por el puente «el tablero cambió» y los demás lo traen. El puente no
  ve el contenido.
- **Dos tableros.** El del **proyecto** (compartido: los frentes y sus tareas grandes) y el de la **sesión** (local,
  como hoy: las tareas chicas de cada equipo). La sesión reporta su avance al del proyecto.
- **Memoria compartida**, con el mismo mecanismo: lo que aprende una oficina le sirve a las demás.

*Listo cuando:* dos oficinas ven el mismo tablero del proyecto, ninguna toma la tarea de la otra, y con la conexión
cortada cada una sigue y se pone al día al volver.

### Etapa 4 · Reparto del trabajo: frentes y director (grande) — hecha

> **Hecho: los frentes, en el tablero del proyecto.** No hay una lista aparte: cada tarea del tablero compartido **es**
> un frente (`engine/src/board/shared.mjs`).
> - Cada tarea puede decir **de cuáles depende** (`dependsOn`), **a qué PC le toca** (`assignedTo`) y **qué entrega**
>   (`deliverables`). Las dependencias tienen que existir y no pueden cerrar un círculo.
> - **No se toma** una tarea mientras alguna de sus dependencias no esté terminada, ni desde una PC que no es la
>   asignada. Lo decide el motor al subir el cambio, así vale para todas las PCs.
> - **El programa** se calcula al leer el tablero (`withProgram`): para cada tarea, a cuáles espera, a cuáles bloquea
>   y su lugar en el **orden de integración** (primero lo que no depende de nada). Es la base de la etapa 5.
> - En el panel (sección El trabajo del proyecto): al crear o editar una tarea se eligen sus dependencias, la PC y lo
>   que entrega; cada tarea muestra «Espera a P-1», «Le toca a PC-X» y «Bloquea a P-3»; las columnas van en el orden
>   del programa.
> - Una sesión lanzada desde un frente recibe en su orden lo que tiene que entregar y lo que dejaron los frentes de
>   los que depende (su entrega, su sesión y su rama).
>
> **Hecho: el director** (`engine/src/board/plan.mjs`).
> - El director es un **equipo de agentes** como cualquier otro: una sesión que deja en el proyecto
>   `specs/programa/frentes.json` (los frentes, de cuáles depende cada uno y qué entrega) y `specs/programa/programa.md`
>   (lo mismo, para leer). El pack **programa** trae ese equipo (un director y un revisor); también lo puede escribir
>   una persona.
> - **No entra solo al tablero.** En Pisos aparece «El equipo propone N frentes», con la lista y sus dependencias; una
>   persona aprieta **Sumar al tablero** o **Descartar**. Al sumar, todos los frentes entran en **un solo cambio** del
>   tablero compartido (`createSharedTasks`): o entran todos o ninguno.
> - El archivo lo escribe un agente: se lee tolerante (nombres en castellano o en inglés) y lo que no cierra (claves
>   repetidas, una dependencia que no existe, un círculo, JSON roto) se muestra como problema y no deja sumar.
> - opensoma no toca el archivo del proyecto. Qué propuestas ya se sumaron o descartaron se recuerda por su contenido
>   en `.opensoma/programa/vistas.json`; si el director la cambia, es una propuesta nueva.
> - Desde el celular u otra PC no se puede ver ni sumar (lista cerrada, con su prueba).
>
> **Hecho: los contratos, enlazados.** Los archivos del proyecto que un frente nombra en «qué entrega»
> (`specs/turnos/api.md`) son sus **contratos** (`contractFiles`). El programa calcula para cada frente los que
> entrega (`contracts`) y los que tiene que respetar, que son los de los frentes de los que depende (`expects`). El
> tablero los muestra («Tiene que respetar: …») y la orden de una sesión lanzada desde el frente los nombra: cuáles
> tiene que dejar escritos y cuáles no puede cambiar.
>
> **Sin probar de esta etapa:**
> - Una sesión real con el pack programa (el formato y la instalación del pack están probados; la calidad de lo que
>   propone un modelo, no).

- **Frente**: una parte del proyecto con su alcance, sus entregables, de qué otros frentes depende y los **contratos**
  con ellos (las especificaciones, que ya están en git).
- **Director**: quien parte el proyecto en frentes y los asigna. Puede ser una persona o un equipo de agentes (un
  pack «programa», en la línea del pack de revisión que ya existe), siempre con aprobación de una persona.
- Cada oficina ve sus frentes y lanza sesiones para ellos con el equipo que quiera.
- Una pantalla del **programa**: frentes, estado, dependencias y qué bloquea a quién.

*Listo cuando:* un pedido grande se parte en frentes, cada oficina recibe los suyos y se ve qué frente espera a cuál.

### Etapa 5 · Integración entre oficinas (mediana) — hecha

> **Hecho** (`engine/src/run/integrate.mjs`, sección **Integración** de la pantalla Pisos).
> - **Qué se junta:** los frentes terminados del tablero que se hicieron con una sesión, es decir la rama de esa sesión
>   (`feature/<sesión>`). Si la sesión es de esta PC se usa la rama local; si es de otra, la que esa PC publicó. La
>   pantalla dice de cada frente de dónde sale su rama, o qué falta (no terminó, se terminó sin sesión, esa PC no la
>   publicó).
> - **En qué orden:** el del programa (`withProgram`), que sale de las dependencias.
> - **Dónde:** en una copia de trabajo aparte (un *worktree* temporal) sobre una rama nueva `feature/<id>`, desde la
>   rama principal del remoto. La carpeta del proyecto no se toca: se puede integrar con una sesión trabajando.
> - **Si dos frentes chocan**, no se resuelve ahí: la integración se frena, no queda ninguna rama a medias, y el
>   choque vuelve al tablero como una tarea asignada a la PC que hizo ese frente, con los archivos en conflicto.
> - **Las fuentes de las especificaciones no chocan.** En `specs/fuentes/` cada frente anota de dónde salió lo que
>   especificó (el link, el mapeo), todos en el mismo archivo: integrar dos frentes chocaba siempre ahí. Si lo único
>   que choca está en esa carpeta, se juntan las anotaciones de los dos (`joinSources`: lo que es igual, una sola vez)
>   y la integración sigue; el informe lo dice. Con cualquier otro archivo en choque, se frena como siempre.
> - **Contratos:** los archivos que cada frente nombró en «qué entrega» tienen que estar en lo integrado; los que
>   falten se informan (no frenan).
> - **Lo integrado queda como una sesión terminada** (sin pasos: la armó opensoma), con su informe: se ve en
>   Sesiones, otra sesión puede partir de ella y se puede publicar para las otras PCs. La **verificación de todo
>   junto** se hace así: una sesión de un equipo de pruebas o de entrega que parte de la integración. No se corre el
>   comando de pruebas en la copia temporal porque no tiene las dependencias instaladas y daría fallas falsas.
> - No publica ni abre un pull request: eso lo decide una persona. Desde el celular u otra PC no se puede (lista
>   cerrada, con su prueba).
>
> - **Contratos, por su contenido** (`contractIssues`): para cada contrato se compara el archivo en la rama del frente
>   que lo entrega con el de cada frente que depende de él. Se informa si está vacío, si el que lo usa trabajó sin
>   tenerlo, si lo cambió, o si tuvo una versión que no es la final. No frena: queda en el informe y en la pantalla.
> - **El choque ya resuelto no vuelve.** Si la rama de un frente está adentro de la de otro que también se integra (el
>   que resolvió el choque partió de él y trajo lo demás), no se junta aparte: entra con ese otro.
> - **Partir de una integración anterior** (`onto`): en vez de la rama principal, la integración puede partir de una
>   integración terminada de esta PC o de una sesión que siguió a partir de ella (la que verificó todo junto y arregló
>   algo). Así no se pierde lo que se arregló al verificar.

- Un **orden de integración** entre frentes, que sale de sus dependencias.
- Una sesión de **integración** (el pack de release es el punto de partida) que junta las ramas publicadas, verifica
  todo junto y deja lista la entrega.
- Los conflictos entre oficinas vuelven al frente dueño como una tarea, no los resuelve cualquiera.
- Verificación de **contratos**: que lo que una oficina produce coincide con lo que la otra espera, antes de integrar.

*Listo cuando:* tres frentes hechos en tres oficinas se integran en una sola rama verificada sin que nadie junte código
a mano.

### Etapa 6 · Personas, permisos y auditoría (grande) — hecha

Lo que pide una empresa antes de comprar.

> **Hecho: la organización** (`mobile/bridge/src/account.js`). Varias personas, **cada una con su cuenta**.
> - La crea una cuenta, que queda como dueña y guarda la lista de miembros, cada uno con su **permiso** y su oficina
>   (un texto). Cada miembro guarda solo a qué organización pertenece. Una cuenta está en una sola organización.
> - Los permisos, de menos a más: **mirar** · **lanzar** (retomar, detener, destrabar y lanzar sesiones) · **aprobar**
>   (además aprobar, pedir cambios y responder consultas) · **administrar** (además sumar y quitar gente).
> - Las PCs de un miembro ven las de los otros como pisos y se vinculan con ellas como visor. El puente le dice a la
>   PC quién pide (`miembro`), no qué se le permite.
> - En el panel: la sección de la organización en Pisos (`Organization.tsx`).
>
> **Hecho: dirigir otra PC a distancia** (`allowedRemote` en `desktop/lib/mobile.cjs`). Otra PC, además de mirar,
> puede actuar sobre una sesión, con una **lista cerrada más corta que la del celular**:
> - aprobar o pedir cambios, y responder una consulta del equipo: desde «aprobar»;
> - retomar, detener, dar una indicación, saltear una tarea y lanzar una orden: desde «lanzar»;
> - nada más: ni cambiar la herramienta de un rol, ni publicar, ni chats, arquitecto, adjuntos, el tablero del
>   proyecto o borrar.
> - **Lo decide la PC que recibe el pedido**, según el permiso del miembro (lo consulta al puente y lo recuerda un
>   minuto). Otra PC de la misma cuenta es la misma persona: puede todo lo de esa lista. Un miembro que ya no está en
>   la organización no puede nada, ni mirar.
> - En Pisos, cada sesión de otra PC tiene Aprobar, Pedir cambios, Detener o Retomar. Si el permiso no alcanza, la
>   otra PC lo dice.
> - Lo que se hace así queda registrado con la cuenta de quien lo pidió y el nombre de su PC (`via: "pc"`).
>
> **Hecho: cifrado de punta a punta en el puente** (`desktop/lib/e2e.cjs`, `mobile/app/src/lib/e2e.ts`).
> - Cada punta (la PC, cada celular, cada otra PC) tiene un par de claves. El puente reparte las públicas y **pasa
>   los pedidos y las respuestas cifrados sin leerlos**: ve quién le habla a quién y cuánto pesa, no qué.
> - **Que el puente no pueda cambiar las claves**: el código QR lleva la clave pública de la PC y un secreto que no
>   pasa por el puente; con él la PC comprueba la clave del celular. Sin QR (vínculo por la cuenta, u otra PC), la
>   clave se acepta la primera vez y queda **fija**; las dos puntas muestran un código de seguridad para comparar.
> - Un dispositivo con clave **no puede pedir sin cifrar** (el puente no lo puede bajar a texto plano); cada pedido
>   lleva su hora y no se acepta dos veces; la respuesta nombra el pedido que contesta.
> - Los vínculos de antes siguen andando sin cifrar y se pasan solos cuando la app se actualiza.
> - **Lo que no cifra**: los avisos al celular (push: un título y un texto corto, pasan por el servicio de avisos) y
>   los nombres de la PC y del proyecto abierto que el puente muestra en la lista de PCs.
>
> **Hecho: la auditoría** (`engine/src/run/audit.mjs`, sección en Pisos, `/api/audit`). Un listado de quién pidió,
> aprobó o cambió qué, desde dónde y cuándo, que se baja como planilla (CSV).
> - Junta las acciones sobre las sesiones de esta PC (con cuenta, PC y si vino de la ventana, del celular o de otra
>   PC), los cambios del tablero del proyecto (de **todas** las PCs: cada cambio es un commit con su autor) y las
>   integraciones.
> - Las acciones sobre sesiones de otra PC están en esa PC: cada una audita lo suyo.
>
> **Lo que quedó afuera, a propósito:**
> - El permiso es **uno por persona en la organización**, no uno distinto por proyecto.
> - La «oficina» de cada persona es un dato que se muestra; no agrupa PCs ni cambia permisos.
> - Los permisos no son una barrera sobre el repositorio: quien puede subir al repositorio remoto puede cambiar el
>   tablero con git. Lo que controlan es lo que una PC le deja hacer a otra por el puente.
> - Un cambio de permiso tarda hasta un minuto en valer en las PCs que ya lo habían consultado.

- **Organización** con varias cuentas, y pertenencia de cada persona a una oficina.
- **Permisos por persona**: mirar, lanzar, aprobar, administrar; por proyecto y por oficina.
- **Dirigir otra oficina a distancia** (antes otra PC solo miraba): ampliar la lista cerrada, operación por operación,
  con su prueba y según el permiso de quien pide.
- **Cifrado de punta a punta en el puente**: requisito previo para que por ahí pase algo más que un resumen o una orden.
- **Auditoría**: quién pidió, aprobó o cambió qué, en qué oficina, exportable.

*Listo cuando:* una persona con permiso aprueba desde su oficina un paso de otra, queda registrado, y alguien sin
permiso no puede.

### Etapa 7 · Costos y operación (mediana) — hecha

> **Hecho: lo que gasta cada frente** (`board/shared.mjs`, `run/project-task.mjs`).
> - Una sesión lanzada desde un frente le informa al tablero lo que gastó (al terminar, al detenerse y cuando queda
>   esperando cupo), por sesión, con su PC y cuánto puso cada herramienta. Informar dos veces no suma doble.
> - **Las sesiones que no salieron de un ítem** (la planificación que arma el backlog, una suelta) también son
>   consumo del proyecto: al terminar cualquier sesión, el ejecutor sube lo que gastaron las de esta PC que todavía
>   no informaron (`reportLooseRuns` en `run/project-task.mjs`, con la operación `spend` del tablero; lo informado
>   se anota en `.opensoma/tablero/gastos-informados.json`), y el panel lo revisa cada tanto al leer el tablero (así
>   entran también las que terminaron antes de esto). Van en `loose` del tablero, por sesión; pasadas las 200, las más
>   viejas se juntan por PC y por herramienta para que el total no baje. Suman a su PC (el nombre de la máquina; la
>   cuenta llega en `OPENSOMA_RUN_BY`), a su herramienta y al total, y en Pisos van en una fila «Sin ítem». Solo en
>   un proyecto que ya usa el tablero compartido: con una sola PC no se crea nada en el remoto.
> - `boardCosts` lo suma por frente, por PC y por herramienta. Como sale del tablero, se ve aunque las otras PCs
>   estén apagadas. En Pisos: la sección **Consumo del proyecto** (`Costs.tsx`).
> - **Se mide en tokens**, que es lo que informa casi toda herramienta (`tokensOfLog` en `run/observability.mjs`
>   los lee de la salida de cada paso; la sesión los suma en `state.tokens`). El costo en dólares lo informan pocas
>   (Claude Code): solo, dejaba en cero a un frente hecho entero con las demás. Los dólares se muestran al lado,
>   chicos, donde alguna los informó. Kiro no informa tokens: la pantalla lo dice («no informa tokens») y su
>   trabajo no entra en la cuenta.
>
> **Hecho: topes de consumo.** Cada frente puede tener un tope (al crearlo o editarlo) y cada PC el suyo en el
> proyecto (en Costos). Con el tope alcanzado no se lanza otra sesión para ese frente, o desde esa PC; y la sesión
> que está corriendo recibe lo que le queda y **se frena antes del paso siguiente** (`state.projectTask.budgetTokens`).
> - Los topes se escriben **en millones de tokens** (`budgetTokens` en el frente y en la PC): así frenan a
>   cualquier herramienta que informe tokens, no solo a la que informa dólares. Un tope en dólares puesto con una
>   versión anterior (`budgetUsd`) sigue valiendo.
> - El equipo sigue sin tope en dólares propio (con planes pagos por mes ese «costo» es un equivalente): el único
>   que frena es este, que una persona puso a propósito sobre un frente o una PC.
>
> **Hecho: sin cupo.** Cuando una sesión queda esperando que se renueve el cupo de sus herramientas, su frente lo
> dice en el tablero («dev sin cupo hasta las 18:00») y aparece **Pasar a otra PC**: se suelta y queda asignado a la
> que se elija. La sesión no se muda sola: en la otra PC se lanza una nueva, que puede partir de esta si se publica.
>
> **Hecho: el estado de cada piso.** Cada PC informa su versión de opensoma (con su resumen, `salud`) y sus
> herramientas listas (`/api/onboarding`). Pisos lo muestra en cada piso y avisa si una PC tiene otra versión.
>
> **Hecho: el cupo de cada oficina.** Con su estado, cada PC informa qué herramientas tiene **sin cupo** ahora y
> hasta cuándo (`salud.sinCupo`, de `desktop/lib/quota.cjs`, que lee lo que el motor anota en `limits.json`). Lo
> reciben las otras PCs y el celular con el resumen que ya pedían: no hay un pedido nuevo en las listas cerradas.
> Pisos lo muestra en cada piso; cuando un frente se frena sin cupo, dice qué oficinas tienen cupo de esa
> herramienta ahora (`whoCanTake` en `panel/src/lib/floors-quota.ts`: en línea, que informan su cupo y sin esa
> herramienta agotada), y al elegir a quién pasárselo marca las que tampoco tienen. A diferencia del tablero, esto
> se sabe solo de las PCs **prendidas**: una apagada no puede tomar el frente igual.
>
> **Hecho: la marcha del proyecto** (`board/insight.mjs`; en Pisos, `Pulse.tsx`). Responde, sin entrar oficina por
> oficina, si el proyecto **llega** y **dónde está trabado**. Todo sale del tablero, así que se ve desde cualquier
> PC y desde el celular aunque las otras estén apagadas.
> - **El registro** (`log` en el tablero): cada operación deja un evento (quién creó, tomó, soltó, pasó, terminó o
>   reabrió qué; cuándo se frenó sin cupo o quedó esperando a una persona, y cuándo siguió). Guarda los últimos 200:
>   viaja entero en cada cambio. Es la **línea de tiempo**; lo anterior al registro se deduce de las fechas de cada
>   frente. Un cambio hecho sin conexión lleva la hora en que se hizo, no la hora en que subió.
> - **Los tiempos de cada frente** (`times`): cuánto trabajó, cuánto estuvo sin cupo y cuánto esperando a una
>   persona, cuántas veces se frenó y cuántas se reabrió. La sesión suma además sus **vueltas** (`loops`: las veces
>   que el revisor o los tests le devolvieron una tarea a quien la hizo). Es la **salud del frente**.
> - **Esperando a una persona** (`waiting`): la sesión de un frente avisa cuando queda esperando una aprobación o una
>   consulta, y cuando sigue (`projectTaskEvents`). Desde otra PC se ve que ese frente no avanza porque alguien
>   tiene que contestar, y hace cuánto.
> - **Para mirar**: un frente pide atención si lleva 30 minutos sin cupo o esperando a una persona, si llegó a su
>   tope, si lleva más de un día en curso o si está listo hace dos días y nadie lo tomó (`ATTENTION_MS`).
> - **El avance contra la fecha**: los frentes que se terminaron por día en los últimos 7 (o desde que arrancó, si
>   el proyecto es más nuevo) y, a ese ritmo, cuándo termina el último. La **fecha objetivo** (`deadline`) se pone
>   en Pisos y la ven todas las PCs. Si en esos días no se terminó ninguno no hay ritmo: no se inventa una fecha.
> - **Choques entre frentes** (`clashes`): cada sesión informa con su consumo **qué tocó** (`work`, de `workOf` en
>   `run/project-task.mjs`): los archivos que cambió su rama desde donde arrancó y, con el mapa de impacto
>   (`map/impact.mjs`), los archivos que usan lo que cambió. El tablero cruza los frentes de a pares: los que
>   cambiaron el mismo archivo, y los que cambiaron un archivo que usa algo que cambió el otro. Se ve **antes** de
>   integrar. Cuando una integración junta frentes sin chocar los marca (`markIntegrated`) y dejan de avisarse
>   entre ellos. Se guardan hasta 150 archivos por frente; la sesión lo informa cuando termina, se detiene o queda
>   esperando (no en cada paso: cada informe es un viaje al remoto).
> - **Eficiencia del consumo** (`efficiency`; en Pisos, dentro de **Consumo del proyecto**): los tokens promedio
>   de un frente terminado, cuánto se fue en **repetir** (`redoTokens`: los pasos en que un rol volvió sobre una
>   tarea que ya había trabajado, porque la devolvió el revisor, fallaron los tests o falló la herramienta) y, por
>   rol, cuánto usa cada herramienta por paso y qué parte de sus pasos fue repetir (`effortOf`).
> - **Pedidos entre oficinas** (`requests` en el tablero; `board/requests.mjs`; en Pisos, `Requests.tsx`): una oficina
>   necesita algo que hace otra (un dato, un archivo, una decisión: es **agnóstico**, un texto y, si corresponde, los
>   archivos del proyecto donde está). El pedido queda en el tablero (`ask`), a la vista de todas las PCs, y puede
>   ir atado a la **consulta que frena a una sesión**. La otra oficina lo **responde** (`answer`) o dice que
>   **todavía no está** y qué frente lo va a entregar (`hold`): queda en espera, y cuando ese frente termina **se
>   responde solo** con lo que entregó, su nota y la rama donde está. Del lado que pide, `deliverRequests` contesta
>   la consulta (la sesión sigue sola), lo anota en la **memoria** del proyecto y deja los eventos en la sesión; la
>   **nota en la tarea** la deja el motor al recibir la respuesta, como con cualquier respuesta de la persona. Todo
>   va al registro del tablero (`requested`, `request_waiting`, `request_answered`, `request_cancelled`). No usa el
>   puente: cada PC lee y escribe el tablero por el repositorio.
>   - **El Vos que contesta solo** (`board/request-auto.mjs`): cuando a una oficina le llega un pedido y nadie lo
>     respondió, la IA por defecto de esa PC mira los frentes de su oficina y los archivos del proyecto, en un paso de
>     **solo lectura**, y decide: lo tiene (lo responde, con los archivos que existan), lo va a entregar un frente sin
>     terminar (lo deja en espera) o no sabe (queda para la persona). Si pregunta **cómo viene esa oficina** (el avance,
>     si llega con la fecha), la IA lo contesta con el tablero (los frentes de la oficina y la marcha del proyecto); y
>     si no hay IA, falla o no sabe, igual se responde con esos números (`statusAnswer`, en castellano o en inglés según
>     el pedido): otra oficina no queda esperando algo que el tablero ya dice. Una sola vez por pedido; se apaga por PC y por
>     proyecto (`setAutoAnswer`, el interruptor de la sección). La respuesta queda marcada como automática.
>   - **Desde el juego** (`OfficeAsk.tsx`): el botón «Pedidos entre oficinas» de la Oficina, o «Pedirle algo a esta
>     oficina» cuando se entró a mirar la de otra PC, abre la charla con esa oficina y el pedido nuevo.
>   - **En el edificio** no se muestra a nadie cruzando de una oficina a otra. Se mostraba (la persona de la oficina que respondió iba hasta la otra y volvía) y se sacó: cada PC arrancaba esa caminata cuando **se enteraba** de la respuesta —al traer el tablero del repositorio, cada una a su tiempo— y la corría con su propio reloj, así que en una PC se la veía antes, después o directamente no se la veía; mostraba algo que no estaba pasando igual en la otra oficina. Lo que pasó con el pedido se ve donde es cierto para todos: en la videollamada, en la lista de pedidos y en el Diario.
>   - **Desde el celular, sin volver a la PC**: en Pisos (`office-requests.tsx`) se ven los pedidos y se pide, se
>     responde, se deja en espera, se retira y se prende o apaga «contesta sola»; y en la **consulta del agente**
>     (`question-card.tsx`) hay un botón «Pedírselo a otra oficina» que arma el pedido atado a esa consulta. Es lo
>     único del tablero que el celular puede cambiar (`REQUEST_OPS` en la lista cerrada `allowed()`, con su prueba).
>     Después se sumó **Meet** (`mobile/app/src/app/meet/`): una conversación con el Vos de cada oficina, armada con
>     estos mismos pedidos.
>   - **Los avisos, aunque nadie mire la pantalla** (`desktop/lib/board-watch.cjs`, `watchBoard` en `main.cjs`):
>     cada minuto opensoma le pide el tablero al panel del proyecto abierto. Con eso el panel entrega las respuestas
>     que llegaron y contesta solo lo que puede, y lo nuevo se avisa en la PC y en el celular: otra oficina le pide
>     algo a esta, o respondieron (o dejaron en espera) un pedido suelto. Los pedidos atados a una sesión avisan por
>     ella (`office_waiting` y `office_answer` en `run-watch.cjs`).
> - **Cierre del proyecto** (`summary`, de `summaryOf`; en Pisos, `Closing.tsx`): en una hoja, cuánto duró (de
>   cuando se tomó el primer frente a cuando terminó el último, o hasta ahora), el tiempo trabajado (la suma de lo
>   que cada frente estuvo tomado) y frenado, cuántas sesiones corrieron, los tokens y lo que se fue en repetir; y
>   lo mismo por PC y por frente. Las sesiones y los tokens van a la PC que corrió cada sesión; el tiempo de un
>   frente, a la PC que lo tiene o lo terminó (si pasó por dos, entero a la última). Cuenta solo las sesiones
>   lanzadas desde un frente, que son las que informan al tablero. En el celular va en una frase, en Pisos.

- Consumo por proyecto, por oficina, por frente y por herramienta, sumando todos los pisos.
- Topes de gasto por frente y por oficina.
- Si una oficina se queda sin cupo en una herramienta, proponer pasar el frente a otra con capacidad.
- Estado de salud de cada piso (versión de opensoma, herramientas con sesión, conexión).

## Lo que falta probar

Todo lo anterior tiene pruebas automáticas (con git de verdad entre dos carpetas, y con el puente en el simulador de
Cloudflare). Lo que **no** se pudo probar sin el equipo real:

- Tres PCs y un celular de verdad sobre el mismo proyecto, con el puente publicado.
- El cifrado en un celular real (en las pruebas, el módulo del celular corre en node contra el de la PC).
- La pantalla Pisos del celular en un teléfono.
- Una organización con dos cuentas reales.
- Una sesión real del director (pack programa) y una integración contra GitHub.
- GitLab y Bitbucket.

**Para que ande hace falta**: la misma versión de opensoma en todas las PCs, **publicar el puente** (las
organizaciones, las novedades y el cifrado están en él) y **armar de nuevo la app del celular** (el cifrado suma un
módulo nativo, y está la pantalla nueva).

## Orden y dependencias

```
0 Cimientos ─┬─▶ 1 Ver todo
             ├─▶ 2 Relevo ──▶ 3 Tablero compartido ──▶ 4 Frentes y director ──▶ 5 Integración
             └─▶ 6 Personas y permisos (en paralelo desde la 3) ──▶ 7 Costos y operación
```

- Las etapas **0, 1 y 2** son chicas o medianas y ya muestran «varias oficinas» de forma creíble.
- La **3** es la apuesta: de ahí en adelante opensoma es otro producto.
- La **6** se puede adelantar si aparece un cliente empresa que la pida.

## Riesgos

- **Es un sistema distribuido.** Sincronización, cortes de red y dos personas decidiendo lo mismo a la vez. Por eso el
  diseño se apoya en git (que ya resuelve eso) y no en un servidor propio.
- **Construir de más antes de tener usuarios.** Cada etapa tiene que usarse antes de empezar la siguiente.
- **Depende de que el proyecto tenga un repositorio remoto** al que todas las oficinas lleguen. Sin eso no hay punto de
  encuentro.
- **Seguridad.** Antes el daño posible desde otra PC era cero porque solo leía. Ahora otra PC puede actuar sobre una
  sesión: es una lista cerrada corta, con permiso, prueba y registro, y todo lo que pasa por el puente va cifrado.
  Cada operación que se sume agranda la superficie.
- **Referencias propias de git.** Algunos servidores o políticas de empresa podrían restringirlas. Hay que probarlo en
  GitHub, GitLab y Bitbucket antes de comprometerse; la alternativa es una rama dedicada, que rompe la regla de no
  dejar nada de opensoma a la vista.
- **Trabajo que no es código.** Los proyectos de documentos o planillas que hoy corren con `versioning: carpeta` no
  tienen git: para compartirlos habría que pedirles un repositorio.

## Lo que no se hace

- Un servidor central que guarde el código o el tablero de los clientes.
- Carpetas compartidas o sincronizadas (OneDrive, Dropbox) como punto de encuentro: la guía ya advierte contra eso.
- Edición en tiempo real del mismo archivo desde dos oficinas.
- Que opensoma publique o integre sin que una persona lo decida.

## Preguntas abiertas

1. ~~¿Una organización es **una cuenta** compartida o **varias cuentas** de personas?~~ Varias cuentas, una por
   persona (etapa 6).
2. ¿Las oficinas trabajan siempre sobre **el mismo repositorio**, o un proyecto grande son varios repositorios?
3. ~~¿El director es una persona con una pantalla, un equipo de agentes, o las dos cosas?~~ Las dos: un equipo
   propone y una persona aprueba (etapa 4).
4. ¿Hace falta soportar proyectos **sin git** entre oficinas, o se exige repositorio?
5. ¿Dónde corre el puente de una empresa: el de opensoma o uno propio de cada cliente?
6. ¿Cómo se cobra: por piso, por oficina, por persona?

## Para arrancar

Cuando se decida empezar: etapa 0 y etapa 1 juntas (son chicas y no tocan seguridad), con respuesta a las preguntas 1
y 2. Antes de la etapa 3, una prueba corta de las referencias propias de git en los tres servidores más usados.
