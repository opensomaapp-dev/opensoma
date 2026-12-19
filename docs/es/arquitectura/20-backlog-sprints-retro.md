# 20. Backlog, sprints y retro

Cómo se ordena el trabajo de un proyecto que se hace entre **varias oficinas** (varias PCs con opensoma): un
**backlog** que ven todas, **sprints** que salen solos de las dependencias, ítems que **entregan su rama** (sin
pull request propio), un **cierre de sprint** que junta lo entregado y abre **un solo pull request**, y una **retro**
automática después de cada cierre.

![Un proyecto en varias PCs: backlog, sprints y retro](diagramas/varias-pcs.png)

*(Editable: [`diagramas/varias-pcs.drawio`](diagramas/varias-pcs.drawio), se abre con draw.io.)*

> **Estado:** hecho en el motor, el panel y el celular (noviembre de 2026), con sus pruebas. **Falta probarlo con
> varias PCs de verdad** (ver [Lo que falta probar](#lo-que-falta-probar)).
>
> **Con una sola PC nada de esto aparece**: el backlog, los sprints y la retro viven en el tablero compartido, que
> necesita un repositorio remoto (ver [doc 18](18-propuesta-varias-oficinas.md)).

## Por qué

El tablero compartido ya repartía el trabajo en «frentes» que se «integraban». Funcionaba, pero las palabras no eran
las de nadie: quien viene de trabajar en equipo conoce **backlog**, **sprint**, **cierre** y **retro**. Y había un
hueco: un ítem que dependía de otro se podía tomar apenas ese otro *terminaba*, antes de juntar lo hecho. La oficina
siguiente arrancaba sobre ramas sueltas.

Ahora las palabras son las de Scrum. Primero el orden fue «se termina, se cierra el sprint, y recién ahí arranca lo
que sigue», pero con dependencias en cadena eso daba **un sprint por ítem**: había que cerrar el sprint cada vez que
se terminaba algo para destrabar lo siguiente. Y cada ítem abría su propio pull request contra `main`: la persona los
mergeaba de a uno y el segundo chocaba con el primero (pasó en wa-banking-channel, con el PR #3).

Desde el 28/11/2026 el orden es:

1. **Cada oficina entrega su ítem**: al terminar, opensoma publica su rama. No abre un pull request.
2. **Lo que dependía de ese ítem se destraba enseguida**, en el mismo sprint: su sesión parte de lo del último sprint
   más las ramas de los ítems de los que depende.
3. **La persona cierra el sprint cuando quiere**, desde cualquier PC: se junta todo lo entregado y se abre **un solo
   pull request** con todo el sprint. Lo mergea cuando quiere.

## Las palabras, y cómo se llaman en el código

| La persona ve | Qué es | En el código |
|---------------|--------|--------------|
| **Backlog** del proyecto | Todo lo que hay que hacer, a la vista de todas las oficinas | El tablero compartido: `board/shared.mjs`, `refs/opensoma/tablero` |
| **Ítem** | Una parte que una oficina hace de punta a punta | Una tarea del tablero (`P-1`); en comentarios viejos, «frente» |
| **Sprint** | Lo que hoy se puede hacer | `sprint` en cada tarea, calculado por `withProgram` |
| **Entregar** un ítem | Publicar su rama al terminar (sin PR) | `deliverItem` en `run/project-task.mjs` |
| **Cerrar el sprint** | Juntar lo entregado y abrir un solo PR | `closeSprint` y `openSprintPr` en `board/sprint.mjs` (integra con `run/integrate.mjs`) |
| **Retro** | Los hechos del sprint y qué cambiar | `board/retro.mjs`; se guarda en el sprint cerrado |
| **Acuerdo** entre ítems | El archivo que un ítem le deja a otro | Los «contratos»: `contractFiles` |

En el código los nombres no cambiaron (`fronts`, `integrate`, `withProgram`): renombrarlos tocaba datos que ya
existen en los proyectos de la gente. Lo que cambió es lo que la persona lee.

## Los sprints salen de las dependencias

Nadie arma un sprint a mano. Cada ítem dice **de cuáles depende**, y de ahí sale todo:

```mermaid
flowchart LR
  subgraph S1["Sprint 1 — en curso"]
    P1["P-1 Relevar el proceso"]
    P2["P-2 Listar las normas"]
  end
  subgraph S2["Sprint 2"]
    P3["P-3 Armar el formulario"]
    P4["P-4 Redactar los avisos"]
  end
  subgraph S3["Sprint 3"]
    P5["P-5 Capacitar a la mesa de ayuda"]
  end
  P1 --> P3
  P2 --> P4
  P3 --> P5
  S1 -. "cerrar el sprint:<br/>juntar, un PR, retro" .-> S2
  S2 -. "cerrar el sprint" .-> S3
```

Las flechas llenas son dependencias; las punteadas, los cierres. P-1 y P-2 no esperan a nada: las toma cualquier
oficina hoy, en paralelo. P-3 se puede tomar **apenas P-1 se entrega**: pasa al sprint en curso sin esperar al
cierre. El dibujo muestra cómo se ve el backlog antes de que se entregue nada.

- **Sprint en curso** (`current`): el que sigue al último cerrado. Empieza en 1.
- **Un ítem es del sprint en curso** si no espera a ningún ítem **sin terminar**. Cualquier oficina lo puede tomar.
- **Un ítem es de un sprint futuro** si espera a otro que no terminó: uno más por cada uno, en cadena
  (`sprint = current + ola`, donde la ola es la cadena más larga de dependencias sin terminar).
- **Un ítem cerrado** guarda el número del sprint en que cerró.

Lo calcula `withProgram(tasks, current)` al leer el tablero, sin guardar nada: si cambian las dependencias, cambian
los sprints. Cada tarea sale con:

| Campo | Qué dice |
|-------|----------|
| `sprint` | En cuál cerró o en cuál le toca |
| `closed` | Ya entró en un cierre |
| `waitingFor` | De las que depende, las que **no terminaron** |
| `waitingClose` | De las que depende, las que terminaron y **todavía no se cerró su sprint**: no frena, la sesión parte de sus ramas |

### Terminado alcanza

Un ítem se toma (`claim`) cuando aquellos de los que depende están **terminados**: «P-3 espera a P-2: tiene que
terminar antes» si no. No hace falta cerrar el sprint (antes sí, y eso daba un sprint por ítem).

### De dónde parte la sesión de un ítem

`itemBase` (`run/project-task.mjs`) lo calcula antes de lanzarla, en el ejecutor, contra el remoto:

1. **La base**: si el último sprint cerrado tiene su rama (`sprint/<n>`) y su PR **todavía no se mergeó** (la rama no
   está adentro de `main`), parte de ahí, que ya trae todo lo cerrado. Si ya se mergeó, o no hay, parte de `main`.
2. **Las ramas de sus dependencias** que se terminaron y no están en esa base (la de esta PC, o la que publicó la
   otra al entregar): el motor las junta al arrancar (`newRun` con `base`).
3. Si alguna **choca** con la base, no se frena: se crea una tarea del dev con `integrar:<rama>` (el merge lo hace
   opensoma y al dev le quedan los conflictos marcados), y la orden le avisa a quien planifica que lo que use eso
   va después.
4. Si una dependencia se terminó en otra PC y **su rama no está en el remoto**, no arranca: «entregalo desde esa PC».

Así se responde la pregunta de qué rama toma el sprint que sigue: **`main` si la persona ya mergeó el PR del sprint
anterior; si no, la rama de ese sprint.** Nadie tiene que traer nada a mano.

### Entregar un ítem

Al terminar la sesión de un ítem, el ejecutor publica su rama y su relevo (`deliverItem` → `publishRun`). Los roles
del equipo que abren un pull request **no corren** en la sesión de un ítem (`itemDelivery` en `engine.mjs`: quedan
como «no aplica: se entrega con el sprint»). Si no se pudo publicar (sin red), la sesión muestra **Entregar P-N**.

### Objetivos

Cada sprint puede tener un **objetivo**: una frase que dice qué queda hecho al cerrarlo. Lo propone el Product Owner
con el backlog y lo puede cambiar cualquier persona desde Pisos (`setSprintGoal`). Se guardan por número de sprint
(`goals`), y al cerrar queda copiado en el sprint cerrado.

## Cerrar el sprint

Lo decide una persona, desde **Pisos → Sprint N → Cerrar el sprint**. `closeSprint` (`board/sprint.mjs`) hace, en
orden:

1. **Mira qué entra** (`sprintClosePlan`): los ítems terminados que todavía no están cerrados.
   - con su rama en esta PC o entregada: entran;
   - terminados **sin sesión** (a mano): entran, sin rama;
   - de otra PC que **no entregó** su ítem: quedan afuera, para el próximo cierre.
2. **Integra** las ramas (`run/integrate.mjs`, sin cambios): en una copia aparte, en el orden de las dependencias.
   **Si dos ítems chocan, el sprint no se cierra**: no queda ninguna rama a medias, y el choque vuelve al backlog
   como un ítem para la PC dueña. Se resuelve y se cierra de nuevo.
3. **Abre el pull request del sprint** (`openSprintPr`): sube la rama integrada como `sprint/<n>` (forzado: si un
   cierre anterior del mismo sprint chocó, se rehace) y abre **un solo PR** contra la rama principal con `gh`, con
   los ítems y el informe de la integración. La integración junta todo lo terminado desde `main`, así que si el PR
   del sprint anterior no se mergeó, este lo incluye: alcanza con mergear el último. Sin `gh` (o sin sesión), la
   rama igual queda subida y la pantalla avisa que se abra desde GitHub. Si no se pudo subir la rama, el sprint no
   se cierra.
4. **Cierra en el tablero** (`closeSharedSprint`), en un solo cambio:
   - los ítems que entraron quedan con `sprint = n`, y el sprint guarda su rama y su PR (`branch`, `pr`);
   - lo que era de este sprint y no se terminó pasa al que sigue (`carried`);
   - `opened` queda vacío casi siempre: lo que dependía de un ítem ya se destrabó cuando ese ítem se terminó;
   - se arma la **retro** con lo que hay en el tablero y lo que informó la integración;
   - queda el evento `sprint_closed` en la línea de tiempo.
5. **Deja los hechos** en `specs/scrum/retro/sprint-<n>.md`, por si se le pide la retro al equipo Scrum.

Como todo cambio del tablero, si otra PC subió algo en el medio se vuelve a aplicar sobre lo nuevo; y solo se cierra
con conexión (hay que juntar ramas).

Cerrar el sprint **no toca la carpeta del proyecto**: lo integrado queda como una sesión terminada, igual que
antes, y su rama sube como `sprint/<n>` con su pull request. No mergea nada: eso lo decide la persona en GitHub.

### Quién puede cerrar

Solo una persona, en la PC. La ruta `/api/shared-board/sprint` **no está** en la lista de lo que puede pedir el
celular (`allowed()`) ni otra PC (`allowedRemote()`), y hay una prueba que lo cuida.

## La retro

Sale **sola** al cerrar, sin IA y sin preguntarle nada a las otras PCs. Tiene dos partes.

### Los hechos

`retroFacts` mira solo lo que las sesiones ya fueron dejando en el tablero:

| Hecho | De dónde sale |
|-------|---------------|
| Tiempo trabajado, sin cupo y esperando a una persona, por ítem | `times` de cada tarea |
| Devoluciones (vueltas del revisor o de las pruebas) y reaperturas | `loops` de cada sesión, `times.reopened` |
| Pasos repetidos por rol y herramienta | `roles` de cada sesión (`effortOf`) |
| Qué herramienta se quedó sin cupo, y cuántas veces | `times.stallTools` (nuevo: se anota al frenarse) |
| Tokens usados, y cuántos se fueron en repetir | `spent` |
| Pedidos entre oficinas hechos en el sprint, y los que siguen sin responder | `requests` |
| Choque, acuerdos que faltan o cambiaron, sesiones sin publicar | lo que devolvió `integrate` |
| Lo que no se terminó | `carried` |

### Las acciones

`retroActions` saca **una acción por cada número que se pasó de la raya** (`LIMITS`). Si nada se pasó, no hay
acciones.

| Acción (`kind`) | Cuándo | Qué propone |
|-----------------|--------|-------------|
| `tool_rework` | Un rol con una herramienta repitió el 40 % o más de sus pasos (con 3 o más) | Otra herramienta para ese rol, o una skill |
| `tool_quota` | Una herramienta se quedó sin cupo | Un respaldo, o repartir esos roles |
| `item_rework` | Un ítem volvió 3 veces o más, o se reabrió | Partir los parecidos; criterios de aceptación |
| `waiting_person` | Un ítem esperó 1 h o más a una persona | Contestar antes, o dar esos datos con el ítem |
| `over_budget` | Un ítem llegó a su tope | Revisar el tope o el tamaño |
| `carried` | Quedaron ítems sin terminar | El sprint era grande |
| `requests_slow` | Pedidos con 4 h o más sin respuesta | Contestarlos antes de seguir |
| `conflict` | La integración chocó | Una dependencia que faltaba |
| `contract_missing` / `contract_changed` | Un acuerdo faltó o cambió | Cerrarlo antes de los ítems que lo usan |
| `unpublished` | Una sesión terminada sin publicar | Publicar al terminar |

Cada acción lleva su `kind` y sus `params` (la pantalla arma el texto en el idioma de la persona) y un `text` en
castellano (lo que se guarda en la memoria y lo que lee el equipo Scrum).

### Decidir

**Nada se aplica solo.** En Pisos, cada sprint cerrado muestra su retro y cada acción tiene **Aceptar** y
**Descartar** (`decideRetro`). Aceptar una acción:

- la marca como aceptada en el tablero (lo ven todas las oficinas, con quién la aceptó);
- la anota como una **decisión en la memoria del proyecto** (`memory/store.mjs`), que se comparte entre las PCs
  (`memory/shared.mjs`): los agentes de todas las oficinas la reciben en sus próximas sesiones.

Cambiar de verdad la herramienta de un rol, sumar una skill o partir un ítem lo hace la persona, en la pantalla que
corresponde.

### Las propuestas del equipo Scrum

Los números dicen qué pasó; a veces hace falta alguien que diga **por qué**. Para eso:

1. En el sprint cerrado, **Dejarle los hechos al equipo** escribe `specs/scrum/retro/sprint-<n>.md`
   (`writeRetroBrief`; al cerrar ya se escribe solo).
2. Una sesión con el equipo **scrum** (viene con opensoma) y el pedido «Retro del sprint N» lo lee y deja sus
   propuestas en `specs/scrum/retro.json`.
3. En Pisos aparece «El equipo Scrum propone N cambios» (`readRetroProposal`): **Sumar a la retro** o **Descartar**.
   Sumadas, son acciones como las otras (`source: "equipo"`), para aceptar o descartar una por una.

El archivo lo escribe un agente: se lee tolerante, lo que no cierra se informa como problema, y una propuesta ya
sumada o descartada no se vuelve a ofrecer (se recuerda por su contenido, igual que la del backlog).

## La propuesta del backlog

El equipo **scrum** (viene con opensoma) deja el backlog en `specs/scrum/backlog.json`:

```json
{
  "resumen": "El alta de clientes, en tres sprints",
  "sprints": [{ "numero": 1, "objetivo": "Saber qué pide un alta" }, { "numero": 2, "objetivo": "El alta se puede cargar" }],
  "items": [
    { "clave": "relevar", "titulo": "El proceso de alta está relevado", "detalle": "…", "entrega": "… en specs/altas/proceso.md", "oficio": "relevamiento de procesos", "depende_de": [] },
    { "clave": "formulario", "titulo": "El alta se puede cargar", "detalle": "…", "entrega": "…", "oficio": "formularios", "depende_de": ["relevar"] }
  ]
}
```

`readPlan` (`board/plan.mjs`) lo lee igual que leía la propuesta de frentes, y además:

- calcula en qué sprint cae cada ítem (`sprint`: 1, 2, 3…), para mostrar la propuesta agrupada;
- trae los objetivos (`goals`), que entran al tablero con los ítems (`createSharedTasks`);
- sigue leyendo `specs/programa/frentes.json` (el del pack `programa`); si están los dos, gana el backlog.

Una persona lo mira en Pisos y aprieta **Sumar al backlog** o **Descartar**, como antes.

**Una propuesta que repite el backlog.** Sumar no compara: `createMany` agrega lo que le llega. Si dos PCs planifican
el mismo pedido, cada una deja su propuesta, y al sumar las dos el backlog queda con todo dos veces (pasó en la
primera prueba con varias PCs: 17 historias, 34 ítems). Por eso la pantalla avisa antes de sumar cuando el backlog ya
tiene ítems sin terminar y marca los propuestos que parecen repetidos (`planRepeats` en `panel/src/lib/plan-repeats.ts`:
el mismo título, o el mismo código al principio, como «H0.1 — …»). No decide nada: ofrece primero **Descartar** y deja
**Sumar igual**. Lo terminado no cuenta.

### El oficio de cada ítem: qué equipo lo hace

El equipo Scrum decide **qué** se hace, pero no sabe qué equipos tiene cada PC. Para que la persona sepa con qué
equipo correr cada ítem, cada ítem dice qué **oficio** pide (`"oficio": "interfaz web"`): el tipo de trabajo, en una
a tres palabras, **sin nombrar un equipo**, uno solo por ítem y escrito igual en todos los que lo piden (regla
`scrum-core.md`, equipo scrum v1.7).

- **El motor** lo lee (`craft` en `readPlan`), lo guarda en el ítem del tablero (`craft` en `board/shared.mjs`: lo
  ven todas las PCs, y se cambia con el lápiz) y, si a un backlog recién escrito le falta en algún ítem, se lo
  devuelve a quien lo escribió (`backlogProblems`), como con una entrega que falta. Un backlog viejo, sin oficios, se
  suma igual: el oficio ayuda a elegir, no frena.
- **Pisos** muestra «Oficio: …» en cada ítem y, al abrirlo, **qué equipo lo puede hacer**: los instalados en esta PC
  que coinciden y las otras PCs cuyo equipo por defecto es de ese oficio.
- **Sesiones**, al lanzar desde el ítem, arranca con ese equipo ya elegido (se puede cambiar).

La coincidencia la hace `panel/src/lib/craft.ts`, sin IA: compara las palabras del oficio con el nombre del equipo,
su descripción y sus roles (`about` en `listTeams`), sin acentos ni plurales, con unas pocas equivalencias de uso
común entre castellano e inglés («pruebas» / «testing», «interfaz» / «frontend»). Si nada coincide **no sugiere
nada** y lo dice: elige la persona. El equipo scrum nunca cuenta (ordena el trabajo, no lo hace).

## El equipo `scrum` viene con opensoma

![El equipo scrum arma el backlog](diagramas/equipo-scrum.png)

*(Editable: [`diagramas/equipo-scrum.drawio`](diagramas/equipo-scrum.drawio), se abre con draw.io.)*

El equipo Scrum es **parte de opensoma**: su pack vive en el repositorio (`engine/pack/core/scrum/`) y está en cada
proyecto sin que nadie lo importe. No trae datos de ningún proyecto ni supone un rubro: sirve para cualquier área.

**Cómo llega y cómo se mantiene** (`engine/src/lib/core-packs.mjs` → `ensureCorePacks`). Se llama al preparar el
proyecto (`init`), al abrirlo (opensoma lanza `core` en otro proceso) y antes de cada sesión; si no hay nada que
cambiar, no escribe nada (compara una huella del contenido del pack con `.opensoma/core.json`).

- El **pack** se copia a la biblioteca del proyecto como cualquier otro (`installPackDir`).
- El **equipo** se escribe desde el pack cada vez que algo cambió (`coreTeamYaml`): instrucciones, recorrido, etapas
  y permisos son siempre los de opensoma. Del archivo que había se conserva lo que es de cada PC: la herramienta, el
  modelo y el respaldo de cada rol, si está activo, sus integraciones y los límites que el pack no define (el tope
  de costo). Los límites del pack ganan: 30 pasos y **45 minutos por paso** (`step_minutes: 45`; con los 15 que
  tenía entonces un paso de planificación, el Product Owner se cortaba leyendo una fuente grande). Un equipo scrum guardado mal (pasó en Aurora: al
  guardarlo desde la app perdió su camino de vuelta) se arregla solo.
- Las **fuentes del proyecto** (las conexiones remotas de Configuración → Integraciones: Notion, Jira, Drive…) se
  les dan a los tres roles, para que puedan leer de dónde sale el trabajo sin que nadie los tilde.
- Si el proyecto no tiene equipo, queda como el por defecto. Con solo él, **Sesiones** sigue ofreciendo armar el
  equipo que hace el trabajo, y el primer equipo propio que se suma (importado, armado a mano o con IA) pasa a
  ser el por defecto (`installTeam`, `installPackTeamIfMissing`); scrum sigue instalado como uno más. Si se lo
  borra, vuelve.
- **No se importa**: un archivo de equipo que se llama igual que uno de opensoma (un `scrum` viejo) se saltea con un
  aviso (`corePackNames` en `engine/src/lib/pack.mjs`, `installPackDir`); si no, una copia vieja pisaría la de
  opensoma.

**Los roles.** Tres, en cadena: **product-owner** → **analista** → **scrum-master**. Hace dos cosas, según el pedido:

| Pedido | Product Owner | Analista | Scrum Master | Qué deja |
|--------|---------------|----------|--------------|----------|
| Armar el backlog (diga lo que diga la orden: «implementar», «construir»…) | Lee la fuente completa, entiende el proyecto y arma el backlog con sus dependencias | Deja cada ítem listo para empezar | Revisa que se pueda hacer | `specs/scrum/backlog.json` y `backlog.md` |
| «Retro del sprint N» | Qué le costó al objetivo; qué cambia en el backlog | La causa en los ítems y los acuerdos | Lo de la forma de trabajar; cierra la propuesta | `specs/scrum/retro.json` |

Quién decide qué, para que no se pisen: el Product Owner decide **qué** se hace, en qué orden y qué depende de qué;
el analista, que se **entienda**; el Scrum Master, que se **pueda hacer**; la persona aprueba y asigna las oficinas;
y **cómo** se hace es del equipo de cada oficina.

**Con cualquier herramienta** (v1.5). Lo que hace que el equipo no dependa de cuál use cada rol:

- **quien hizo algo es quien lo corrige**: lo que no cierra se le devuelve, y quien lo recibe lo aplica (y busca el
  mismo problema en los demás ítems) **sin consultar** a quien se lo devolvió;
- **la fuente se pide de a pocas partes**, y lo que llega cortado se vuelve a pedir de a menos: con «cada cosa se lee
  una vez», Codex pedía las 29 fichas juntas, le llegaban cortadas y se daba por bloqueado;
- **un detalle no frena**: un dato que falta o dos que se contradicen se resuelven con lo más razonable y quedan
  como supuesto a la vista de quien aprueba; se pregunta solo si sin eso no se sabe qué ítems hay.

**Se arregla solo.** Lo que no cierra se le devuelve a quien le toca, nunca con una consulta ni a la persona:

- el recorrido tiene tres caminos de vuelta (`analista -> product-owner`, `scrum-master -> product-owner` y
  `scrum-master -> analista`, todos `when: changes_requested`); quien devuelve elige con una línea `PARA: <rol>`
  (`planReturnTargets` en `engine/src/run/engine.mjs`);
- aunque un `team.yaml` no tenga esos caminos escritos, un rol de planificación puede devolverle el trabajo a los que
  planificaron antes (`implicitPlanBack`);
- opensoma comprueba el `backlog.json` apenas se escribe (`backlogProblems` en `engine/src/board/plan.mjs`): JSON
  inválido, claves repetidas, una dependencia que no existe o en círculo, un ítem sin entrega o un sprint sin
  objetivo vuelven a quien lo escribió (hasta dos veces) antes de seguir;
- si un rol le devolvió el trabajo a otro tres veces y todavía falta algo, quien lo hizo tiene **una última vuelta**
  para corregirlo; después la planificación sigue con lo pendiente anotado. No se le pregunta a la persona, y el
  que revisa no arregla el trabajo de otro.

Sus skills: `scrum-fuente` (leer la fuente completa y una vez, con cada página que enlaza), `scrum-vision`,
`scrum-backlog`, `scrum-dependencias` (qué usa cada ítem y quién lo deja; acuerdos, sprints y criterios que se
comprueban con lo que el ítem tiene), `scrum-refinamiento`, `scrum-revision` y `scrum-retro`. Sus reglas:
`scrum-core.md`, `scrum-trabajo.md` (cómo se arregla el equipo) y `scrum-retro.md`.

## Un tablero de antes

- **Lo que ya estaba terminado cuenta como cerrado** (queda en el «sprint 0»): si no, al actualizar opensoma se
  frenaría todo lo que dependía de eso. Se nota porque el tablero viejo no trae la lista `sprints`.
- **Las PCs del proyecto tienen que tener la misma versión.** Un opensoma anterior, al escribir el tablero, no
  conoce los sprints y los pierde; la PC nueva lo vuelve a leer como un tablero de antes (todo lo terminado,
  cerrado). No se rompe nada, pero se pierde la historia de sprints y sus retros.
- La propuesta de frentes del pack `programa` se sigue leyendo.

## Dónde queda cada cosa

| Qué | Dónde |
|-----|-------|
| Los sprints cerrados (con su retro) y los objetivos | En el tablero compartido (`sprints`, `goals`), en el repositorio remoto |
| En qué sprint cerró cada ítem | `sprint` en la tarea |
| La propuesta del backlog | `specs/scrum/backlog.json` (del proyecto) |
| Los hechos de cada retro, para leer | `specs/scrum/retro/sprint-<n>.md` (del proyecto) |
| Las propuestas del equipo para la retro | `specs/scrum/retro.json` (del proyecto) |
| Qué propuestas ya se sumaron o descartaron | `.opensoma/programa/vistas.json` (de esta PC) |
| Las acciones aceptadas | La memoria del proyecto (compartida) |

Topes: 100 sprints cerrados (los más nuevos) y 40 acciones por retro, porque el tablero viaja entero en cada cambio.

## En las pantallas

- **Pisos → El backlog del proyecto** (`SharedBoard.tsx`): cada ítem con su sprint; lo de sprints futuros no se
  puede tomar y dice a qué espera («Espera a P-4»). Lo que depende de un ítem entregado dice «Parte de lo que entregó
  P-4». La propuesta del equipo se ve agrupada por sprint, con sus objetivos.
- **Pisos → Sprint N** (`Sprint.tsx`): el objetivo (se edita ahí), qué pasa con cada ítem si se cierra ahora, el
  botón **Cerrar el sprint** (avisa el PR que abrió), cómo salió la última integración, y los **sprints cerrados**
  con su retro y el link a su PR (`Retro.tsx`).
- **La sesión de un ítem** tiene **Entregar P-N** si no se pudo entregar sola (`PublishButton` en `RunLive.tsx`).
- **Marcha del proyecto**: un ítem figura como trabado solo si espera a uno que no terminó.
- **Lanzar una sesión** desde un ítem de un sprint futuro avisa por qué no se puede.
- **El celular** muestra el sprint en curso, su objetivo y cuánto hay terminado para cerrar. No cierra sprints.

## Lo que falta probar

- Cerrar un sprint con **dos o más PCs de verdad**, cada una con su ítem entregado, y que el PR se abra con `gh`.
- Un ítem que parte de la rama de otro entregado en otra PC, y uno cuya dependencia choca con lo del sprint.
- Dos PCs que cierran el sprint **a la vez** (una tiene que encontrar que ya no hay nada para cerrar).
- Un choque real al integrar, resolverlo y volver a cerrar.
- Una sesión del equipo `scrum` para armar el backlog y otra para una retro, con herramientas de verdad, de punta a
  punta.
- Un proyecto en curso (con tablero de antes) al pasar a esta versión.

## Lo que quedó afuera a propósito

- **Sprints por tiempo** (dos semanas). Con agentes, lo que ordena no es el calendario sino qué se puede hacer.
- **Aplicar solo** las acciones de la retro. Siempre decide una persona.
- **La retro en proyectos de una sola PC.** Los datos están; hoy vive en el tablero compartido.
- **Renombrar el código** (`fronts`, `integrate`): no cambia nada para la persona y toca datos que ya existen.
