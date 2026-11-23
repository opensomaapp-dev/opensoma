# 20. Backlog, sprints y retro

Cómo se ordena el trabajo de un proyecto que se hace entre **varias oficinas** (varias PCs con opensoma): un
**backlog** que ven todas, **sprints** que salen solos de las dependencias, un **cierre de sprint** que junta lo hecho
y destraba lo que sigue, y una **retro** automática después de cada cierre.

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

Ahora las palabras son las de Scrum y el orden es el de la vida real: **se termina, se cierra el sprint (ahí se
junta), se mira qué salió mal, y recién entonces arranca lo que sigue.**

## Las palabras, y cómo se llaman en el código

| La persona ve | Qué es | En el código |
|---------------|--------|--------------|
| **Backlog** del proyecto | Todo lo que hay que hacer, a la vista de todas las oficinas | El tablero compartido: `board/shared.mjs`, `refs/opensoma/tablero` |
| **Ítem** | Una parte que una oficina hace de punta a punta | Una tarea del tablero (`P-1`); en comentarios viejos, «frente» |
| **Sprint** | Lo que hoy se puede hacer | `sprint` en cada tarea, calculado por `withProgram` |
| **Cerrar el sprint** | Juntar lo terminado y destrabar lo que sigue | `closeSprint` en `board/sprint.mjs` (integra con `run/integrate.mjs`) |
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
  S1 -. "cerrar el sprint:<br/>juntar, destrabar, retro" .-> S2
  S2 -. "cerrar el sprint" .-> S3
```

Las flechas llenas son dependencias; las punteadas, los cierres. P-1 y P-2 no esperan a nada: las toma cualquier
oficina hoy, en paralelo. P-3 no se puede tomar hasta que P-1 esté terminado **y** se cierre el sprint 1.

- **Sprint en curso** (`current`): el que sigue al último cerrado. Empieza en 1.
- **Un ítem es del sprint en curso** si no espera a ningún ítem sin cerrar. Cualquier oficina lo puede tomar.
- **Un ítem es de un sprint futuro** si espera a otro: uno más por cada cierre que le falta, en cadena
  (`sprint = current + ola`, donde la ola es la cadena más larga de dependencias sin cerrar).
- **Un ítem cerrado** guarda el número del sprint en que cerró.

Lo calcula `withProgram(tasks, current)` al leer el tablero, sin guardar nada: si cambian las dependencias, cambian
los sprints. Cada tarea sale con:

| Campo | Qué dice |
|-------|----------|
| `sprint` | En cuál cerró o en cuál le toca |
| `closed` | Ya entró en un cierre |
| `waitingFor` | De las que depende, las que **no terminaron** |
| `waitingClose` | De las que depende, las que terminaron pero **falta cerrar su sprint** |

### La regla que cambió: terminado no alcanza

Un ítem no se toma (`claim`) hasta que aquellos de los que depende estén **terminados y cerrados**:

- si alguno no terminó: «P-3 espera a P-2: tiene que terminar antes» (como antes);
- si terminaron pero no se cerró el sprint: «P-3 es del sprint que sigue: P-2 ya terminó, falta cerrar el sprint».

La sesión que **ya tenía tomado** un ítem lo puede volver a tomar (retomarse) sin esa segunda espera: no se frena
trabajo en curso.

### Objetivos

Cada sprint puede tener un **objetivo**: una frase que dice qué queda hecho al cerrarlo. Lo propone el Product Owner
con el backlog y lo puede cambiar cualquier persona desde Pisos (`setSprintGoal`). Se guardan por número de sprint
(`goals`), y al cerrar queda copiado en el sprint cerrado.

## Cerrar el sprint

Lo decide una persona, desde **Pisos → Sprint N → Cerrar el sprint**. `closeSprint` (`board/sprint.mjs`) hace, en
orden:

1. **Mira qué entra** (`sprintClosePlan`): los ítems terminados que todavía no están cerrados.
   - con su rama en esta PC o publicada: entran;
   - terminados **sin sesión** (a mano): entran, sin rama;
   - de otra PC que **no publicó** su sesión: quedan afuera, para el próximo cierre.
2. **Integra** las ramas (`run/integrate.mjs`, sin cambios): en una copia aparte, en el orden de las dependencias.
   **Si dos ítems chocan, el sprint no se cierra**: no queda ninguna rama a medias, y el choque vuelve al backlog
   como un ítem para la PC dueña. Se resuelve y se cierra de nuevo.
3. **Cierra en el tablero** (`closeSharedSprint`), en un solo cambio:
   - los ítems que entraron quedan con `sprint = n`;
   - lo que era de este sprint y no se terminó pasa al que sigue (`carried`);
   - lo que solo esperaba a esos ítems se destraba (`opened`);
   - se arma la **retro** con lo que hay en el tablero y lo que informó la integración;
   - queda el evento `sprint_closed` en la línea de tiempo.
4. **Deja los hechos** en `specs/scrum/retro/sprint-<n>.md`, por si se le pide la retro al equipo Scrum.

Como todo cambio del tablero, si otra PC subió algo en el medio se vuelve a aplicar sobre lo nuevo; y solo se cierra
con conexión (hay que juntar ramas).

Cerrar el sprint **no publica nada ni toca la carpeta del proyecto**: lo integrado queda como una sesión terminada,
igual que antes.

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
2. Una sesión con el equipo **scrum** (del pack `scrum`) y el pedido «Retro del sprint N» lo lee y deja sus
   propuestas en `specs/scrum/retro.json`.
3. En Pisos aparece «El equipo Scrum propone N cambios» (`readRetroProposal`): **Sumar a la retro** o **Descartar**.
   Sumadas, son acciones como las otras (`source: "equipo"`), para aceptar o descartar una por una.

El archivo lo escribe un agente: se lee tolerante, lo que no cierra se informa como problema, y una propuesta ya
sumada o descartada no se vuelve a ofrecer (se recuerda por su contenido, igual que la del backlog).

## La propuesta del backlog

El equipo **scrum** (del pack `scrum`) deja el backlog en `specs/scrum/backlog.json`:

```json
{
  "resumen": "El alta de clientes, en tres sprints",
  "sprints": [{ "numero": 1, "objetivo": "Saber qué pide un alta" }, { "numero": 2, "objetivo": "El alta se puede cargar" }],
  "items": [
    { "clave": "relevar", "titulo": "El proceso de alta está relevado", "detalle": "…", "entrega": "… en specs/altas/proceso.md", "depende_de": [] },
    { "clave": "formulario", "titulo": "El alta se puede cargar", "detalle": "…", "entrega": "…", "depende_de": ["relevar"] }
  ]
}
```

`readPlan` (`board/plan.mjs`) lo lee igual que leía la propuesta de frentes, y además:

- calcula en qué sprint cae cada ítem (`sprint`: 1, 2, 3…), para mostrar la propuesta agrupada;
- trae los objetivos (`goals`), que entran al tablero con los ítems (`createSharedTasks`);
- sigue leyendo `specs/programa/frentes.json` (el del pack `programa`); si están los dos, gana el backlog.

Una persona lo mira en Pisos y aprieta **Sumar al backlog** o **Descartar**, como antes.

## El pack `scrum`

Es el pack que va **siempre** en un proyecto de varias oficinas. No trae datos de ningún proyecto ni integraciones:
sirve para cualquier área. Reemplaza al pack `programa`.

Trae **un solo equipo**, `scrum`, con tres roles que trabajan en cadena (**product-owner** → **analista** →
**scrum-master**, que devuelve al Product Owner si algo no cierra). Hace dos cosas, según el pedido:

| Pedido | Product Owner | Analista | Scrum Master | Qué deja |
|--------|---------------|----------|--------------|----------|
| Armar el backlog | Entiende el proyecto y arma el backlog | Deja cada ítem listo para empezar | Revisa que se pueda hacer | `specs/scrum/backlog.json` y `backlog.md` |
| «Retro del sprint N» | Qué le costó al objetivo; qué cambia en el backlog | La causa en los ítems y los acuerdos | Lo de la forma de trabajar; cierra la propuesta | `specs/scrum/retro.json` |

Quién decide qué, para que no se pisen: el Product Owner decide **qué** se hace y en qué orden; el analista, que se
**entienda**; el Scrum Master, que se **pueda hacer**; la persona aprueba y asigna las oficinas; y **cómo** se hace
es del equipo de cada oficina, con el pack de su oficio.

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
  puede tomar y dice a qué espera («Espera a P-4», o «Espera el cierre del sprint»). La propuesta del equipo se ve
  agrupada por sprint, con sus objetivos.
- **Pisos → Sprint N** (`Sprint.tsx`): el objetivo (se edita ahí), qué pasa con cada ítem si se cierra ahora, el
  botón **Cerrar el sprint**, cómo salió la última integración, y los **sprints cerrados** con su retro
  (`Retro.tsx`).
- **Marcha del proyecto**: un ítem que espera el cierre figura como trabado, con «Espera el cierre del sprint».
- **Lanzar una sesión** desde un ítem de un sprint futuro avisa por qué no se puede.
- **El celular** muestra el sprint en curso, su objetivo y cuánto hay terminado para cerrar. No cierra sprints.

## Lo que falta probar

- Cerrar un sprint con **dos o más PCs de verdad**, cada una con su sesión publicada.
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
