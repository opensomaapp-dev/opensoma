# 21. Ayuda entre oficinas

Cuando una oficina (una PC con opensoma) terminó lo suyo y no tiene nada que tomar del sprint, **ayuda a las que
siguen trabajando**. En Scrum se llama *swarming*: el sprint termina cuando termina todo, así que un equipo libre se
suma a lo que está abierto en vez de quedarse esperando el cierre.

> **Estado:** hecho en el motor y el panel (noviembre de 2026), con sus pruebas (también una de punta a punta con dos
> PCs y un remoto de verdad). **Falta probarlo con agentes de verdad en varias PCs.**
>
> Con una sola PC no aparece: necesita el backlog compartido ([doc 18](18-propuesta-varias-oficinas.md),
> [doc 20](20-backlog-sprints-retro.md)).

## Por qué

El ítem del backlog es lo más chico que se reparte entre PCs: lo toma una, y su sesión lo hace entera ahí (sus tareas
internas, sus copias de trabajo, su rama). Si a una PC le tocaron ítems cortos, termina antes; lo que sigue depende de
ítems que todavía no se cerraron, así que **no tiene nada que tomar** hasta el cierre del sprint. Mientras tanto las
otras PCs tienen sesiones con tareas internas esperando turno.

La solución es repartir un nivel más abajo: la sesión ocupada **presta** tareas internas a la PC libre.

## Cómo funciona

```mermaid
sequenceDiagram
  participant A as PC dueña (sesión del ítem P-3)
  participant T as Backlog compartido (remoto)
  participant B as PC libre
  B->>T: se ofrece (offer: terminó lo suyo, nada para tomar)
  A->>A: hay tareas listas que no entran ahora
  A->>T: sube la rama del ítem y presta TASK-4 (lend → A-1)
  B->>T: toma A-1 (helpTake, con el id de su sesión)
  B->>B: sesión de ayuda: parte de la rama del ítem, hace TASK-4 con su equipo (y la revisa)
  B->>T: sube su rama y avisa (helpFinish, con lo que gastó)
  A->>T: ve que volvió (cada minuto)
  A->>A: junta la rama de B en TASK-4; su equipo la revisa como cualquier tarea
  A->>T: queda juntada (helpMerged)
```

1. **La PC libre se ofrece.** Cada vez que el panel lee el backlog (`helpTick` en `run/help.mjs`), si la ayuda está
   prendida y la PC está libre —sin sesión trabajando, sin ítem tomado sin terminar y sin ningún ítem que pueda tomar
   en el sprint (`isIdle`)—, figura en `helpers` del tablero. Cuando deja de estar libre, sale.
2. **La sesión dueña presta.** En la etapa de tareas (`helpRound` en `run/engine.mjs`, cada `HELP_EVERY_MS`, un
   minuto), si tiene tareas listas que no va a poder empezar ahora (no hay lugar) y hay oficinas libres, presta tantas
   como oficinas libres sin una prestada. Sube su rama al remoto (`pushBranch`) y deja en el tablero la ayuda (`lend`):
   la tarea, su texto, el rol que la hace, el equipo y sus packs, la rama y el commit de los que parte. En la sesión la
   tarea queda «en curso» con `lent` (la hace otra PC) y la sesión sigue con las demás.
3. **La PC libre la toma** sola (no hace falta que nadie mire la pantalla: opensoma le pide el backlog al panel cada
   minuto, `watchBoard` en `desktop/main.cjs`, y avisa en la PC y en el celular «Esta oficina ayuda a PC-A»,
   `desktop/lib/board-watch.cjs`) (`helpTake`, con el id de la sesión que la va a hacer) y el panel lanza la **sesión de
   ayuda** (`OPENSOMA_RUN_HELP`). Esa sesión baja el commit del remoto (`fetchCommit`), arranca su rama ahí, **no
   planifica**: crea una sola tarea con lo que le prestaron, la hace con su equipo (con su revisión, si el equipo la
   tiene) y termina sin cierre ni entrega (los hace la dueña).
4. **Al terminar** (`closeHelp`, en el ejecutor) sube su rama y avisa (`helpFinish`): terminada con la rama, o que no
   pudo (y la hace la dueña). Lo que gastó suma **al ítem**, con su PC: el consumo del ítem es todo lo que costó.
5. **La dueña la junta.** Cuando ve que volvió, la tarea pasa a ser una tarea que integra esa rama
   (`task.integrate`): se junta en su copia y el dueño de la tarea la revisa con el aviso «esta tarea la hizo PC-B»
   (completa lo que falte); después sigue el recorrido de siempre (tester, revisor). Al terminar queda `merged`.

### Qué se presta (y qué no)

Solo tareas **comunes**, **sin empezar** y **listas** (`lendable`):

- No las que integran una rama, los pedidos de la persona con su ruta, las correcciones de una revisión que empiezan
  en un rol del medio, ni las que ya tuvieron intentos.
- **No las que otras tareas esperan**: prestarlas demoraría todo lo que viene atrás. Se prestan las «hojas».
- **Nunca la revisión ni el cierre del ítem**: eso queda en la PC dueña, que junta y revisa todo lo que vuelve.
- Una que volvió sin hacerse (o que se recuperó) no se vuelve a prestar (`noLend`).

No se puede saber qué archivos va a tocar una tarea antes de hacerla: si lo que vuelve choca con lo de la dueña, se
resuelve como cualquier conflicto al integrar (la tarea le llega a su rol con los conflictos marcados).

### Nunca se espera a nadie sin necesidad

- Si la sesión dueña se queda **sin otra cosa que hacer** y lo prestado **nadie lo tomó**, lo recupera (`helpCancel`)
  y lo hace ella.
- Si lo prestado **ya lo tomó** otra PC, espera (revisando cada minuto) mientras sigue con lo demás. Si la detienen,
  deja de esperar; al retomarla, lo prestado sigue prestado.
- **Mientras la sesión de ayuda trabaja, avisa que sigue** cada 5 minutos (`helpHeartbeat` en el motor →
  `helpAlive`, que anota `helper.seen`). Mientras espera una respuesta de la persona no avisa: en esa PC puede no haber
  nadie. Si la PC que ayuda pasa **20 minutos sin dar señales** (`HELP_STALE_MS`: se cerró opensoma, se cortó la
  conexión, su sesión espera a alguien que no está) y la dueña se queda sin otra cosa que hacer, **la dueña la
  recupera** (`helpCancel` con `stale`) y la hace ella. Si la PC que ayudaba vuelve, ya no la puede entregar, y al leer
  el backlog detiene su sesión de ayuda (`stopRecovered`). En **Pisos → Ayuda entre oficinas** una así se ve «sin
  señales».
- Si la sesión de ayuda **no arranca** (no baja la rama, el equipo no sirve), el ejecutor le devuelve la tarea a la
  dueña enseguida. Si se cortó sin avisar (se cerró opensoma), la PC que ayuda lo revisa al leer el backlog
  (`settleHelps`): terminada, la entrega; si falló o nunca arrancó (5 minutos sin estado), la devuelve. Una sesión de
  ayuda detenida o esperando a la persona sigue siendo de esa PC: se puede retomar.

## Con qué equipo ayuda: automático o manual

Lo elige la persona en **Pisos → Ayuda entre oficinas** (`helpConfig` / `setHelpConfig`, en
`.opensoma/tablero/ayuda.json`, por PC y por proyecto):

| Modo | Qué hace |
|------|----------|
| **Automático** (de entrada) | Usa un equipo instalado que tenga el rol que hace falta (primero el del mismo nombre que el de la dueña). Si no hay, instala el de la dueña desde su pack, si ese pack está en este proyecto (`installPackTeam`). |
| **Manual** | Usa el equipo que eligió la persona, con las herramientas que le haya puesto (en Equipos). Si el rol de la tarea no está en ese equipo, la hace su rol principal de tareas. |

Si no puede ayudar con lo que tiene (automático sin un equipo con ese rol ni su pack; manual sin equipo elegido), **se
le dice a la persona qué hacer** en Pisos (`helpNeeds`): instalar el pack, o pasar a manual y elegir un equipo.

## El permiso

La ayuda está **apagada de entrada**. Prenderla («Esta PC ayuda y presta tareas») es el permiso para que esa PC suba al
remoto las ramas de la ayuda (la del ítem al prestar, la suya al terminar): son ramas de sesión (`feature/<id>`),
nunca la principal. Una PC con la ayuda apagada no presta ni toma; lo que ya había prestado lo sigue juntando.

La configuración se cambia solo desde la pantalla de esa PC: `/api/shared-board/help` no está en la lista cerrada del
celular ni en la de otra PC (`desktop/lib/mobile.cjs`, con su prueba).

## El tablero

En el backlog compartido (`board/shared.mjs`):

| Campo | Qué es |
|-------|--------|
| `helps` | Las ayudas: `A-<n>`, el ítem y la tarea, su texto, el rol, el equipo y sus packs, la rama y el commit de los que parte, la PC dueña (con su sesión), la que ayuda (con la suya), el estado y lo que entregó (rama, commit, nota) |
| `helpSeq` | La numeración (no se repite aunque se vayan las viejas; se guardan 300, primero se van las resueltas) |
| `helpers` | Las PCs que se ofrecen: `{ PC: { idle, team, at } }` |

Estados: `open` (prestada) → `doing` (la tomó otra PC) → `done` (la terminó) → `merged` (la dueña la juntó);
`failed` (no pudo: la hace la dueña); `cancelled` (la dueña la recuperó antes de que la tomaran).

Operaciones: `offer`, `lend`, `helpTake`, `helpFinish`, `helpMerged`, `helpCancel` (y sus funciones `offerHelp`,
`lendTask`, `takeHelp`, `finishHelp`, `mergedHelp`, `cancelHelp`). Cada una controla quién puede: solo la dueña
presta, recupera y junta; solo una PC que no es la dueña toma; solo la que tomó termina. En la línea de tiempo quedan
`help_lent`, `help_taken`, `help_done` y `help_failed` (Pisos → La marcha del proyecto).

## En la sesión

Los eventos `help_lent`, `help_taken`, `help_back` y `help_returned` se ven en la actividad de la sesión dueña. La
sesión de ayuda dice en su orden a quién ayuda («Ayuda a PC-A: TASK-4 de P-3 — …») y en su estado lleva `help`.

## Código

| Parte | Archivo |
|-------|---------|
| El tablero: las ayudas y las oficinas libres | `engine/src/board/shared.mjs` |
| La sesión dueña: prestar, esperar, juntar, recuperar | `engine/src/run/engine.mjs` (`helpRound`, `lendable`, `helpPending`) |
| La sesión de ayuda: partir de la rama, una sola tarea, sin cierre | `engine/src/run/engine.mjs` (`newRun` con `help`, `cleanHelp`) |
| Lo que habla con el tablero y el remoto; la configuración; elegir el equipo; cerrar la ayuda | `engine/src/run/help.mjs` |
| El ejecutor: conecta todo y avisa al terminar | `engine/src/runner/run.mjs` |
| Bajar un commit del remoto | `engine/src/run/git.mjs` (`fetchCommit`), `engine/src/run/workspace/index.mjs` |
| La PC libre toma sola y lanza la sesión | `panel/src/lib/fs/shared-board-fs.ts` (`helpAlone`), `panel/src/lib/fs/runs-fs.ts` (`OPENSOMA_RUN_HELP`) |
| La configuración | `panel/src/app/api/shared-board/help/route.ts` |
| La pantalla | `panel/src/components/floors/Help.tsx` (en Pisos), los eventos en `RunLive.tsx` y `Pulse.tsx` |
| Pruebas | `engine/test/help.test.mjs`, `engine/test/help-shared.test.mjs` (dos PCs y un remoto), `desktop/test/mobile.test.cjs` |
