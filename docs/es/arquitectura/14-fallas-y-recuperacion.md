# 14 · Fallas de una sesión y cómo se recuperan

Una sesión **nunca se pierde**: cada paso se guarda (git o versiones de la carpeta), el estado vive en
`.opensoma/runs/<id>/state.json` y siempre se puede retomar desde el último paso terminado. Este documento lista
todo lo que puede frenar una sesión, qué hace opensoma solo y qué puede hacer la persona para destrabarla.

Todo es **agnóstico**: habla de roles, tareas, verificación y entrega. Vale igual para un equipo de software, un
estudio jurídico, una agencia de marketing o cualquier otra área.

## Qué hace opensoma solo (sin frenar la sesión)

| Situación | Qué hace | Dónde |
|-----------|----------|-------|
| La herramienta se quedó sin plan | Pasa el mismo paso a la siguiente herramienta del rol; si todas están agotadas, espera a que se renueve | `engine.mjs` → `tool_limit`, `waiting_limit` |
| Límite momentáneo del proveedor (un 429, «rate-limited upstream» de un modelo gratis) | No espera: esa herramienta (con ese modelo) queda sin uso un par de minutos y el paso sigue **enseguida** en la siguiente del rol o, si no quedan, en una de rescate. Solo si no hay ninguna otra espera esos minutos y reintenta con la misma | `limits.mjs` → `detectUsageLimit`, `engine.mjs` → `tool_limit` |
| Sesión de la herramienta vencida o nunca iniciada (ej. Qwen sin `/auth`: "No auth type is selected") | No la usa más en esta sesión y sigue con el respaldo, sin reintentar; el aviso dice cómo iniciar sesión (`LOGIN_HINT`, que toma el `login` del catálogo para las experimentales). Solo cuenta lo que la herramienta dice de **su** sesión: el error de credenciales de otro servicio (un push que GitHub rechaza, `gh` sin sesión, un MCP, un registro de paquetes) no la marca como vencida (`OTHER_SERVICE`). La marca (`~/.opensoma/auth.json`, lo que Inicio muestra como «sin sesión») se borra cuando un paso de esa herramienta termina bien, cuando cambia de cuenta o cuando la herramienta guardó credenciales después de la falla (`signedInSince` en `doctor.mjs`: la persona volvió a iniciar sesión) | `limits.mjs` → `detectAuthFailure`, `tool_no_session` |
| Colgada (sin actividad), demasiado lenta o abriendo ventanas de consola | La corta y sigue con el respaldo; en los próximos pasos del rol va al final | `tool_idle`, `tool_slow`, `console_storm` |
| Error que no se arregla reintentando (modelo sin herramientas, modelo inexistente, permiso rechazado) | Sigue con el respaldo sin repetir el mismo error. OpenCode y Kilo lo esconden en un `"Unexpected server error … ref"`: corren con `--print-logs` y la causa se lee de esa línea (ej. un modelo gratis que OpenRouter retiró) | `limits.mjs` → `detectConfigFailure`, `runners.mjs` → `opencodeCause`, `tool_failed` |
| Falla de la herramienta sin causa conocida (se cayó, error interno) | Reintenta una vez con la misma; si se repite, sigue con el respaldo | `engine.mjs` → `tool_failed` |
| El rol se queda sin herramientas que anden (todas fallaron, sin sesión, colgadas o sin uso) | **Rescate:** suma las herramientas que vienen andando bien en esta sesión, con el modelo con el que anduvieron (las más recientes primero); si ninguna anduvo todavía, las instaladas en el orden de respaldo. Recién si no queda ninguna, el paso falla | `engine.mjs` → `rescue`, `tool_rescue` |
| Modelo local que no termina su parte | Escala a la herramienta de respaldo | `local_escalated` |
| Un revisor y quien hizo el trabajo no se ponen de acuerdo | Escala a un rol más capaz o arbitra | `strongerRole`, `deliveryDecision` |
| Quien arma las tareas dice «nada pendiente», pero lo "hecho" lo escribió esta misma sesión (ej. el arquitecto escribió el docker-compose) | Se le pide una vez que cree las tareas para probarlo y entregarlo: si no, la sesión terminaba sin probar, revisar ni abrir el PR | `engine.mjs` (`nothingMadeHere`), `workspace` → `changedSince` |
| Codex termina "bien" pero contando que su sandbox no le dejó usar Docker (ej. "permiso denegado al pipe dockerDesktopLinuxEngine") | Ese rol sigue sin sandbox (`state.hostAccess`) y el paso se repite una vez: si no, QA salteaba todo y el informe no probaba nada | `engine.mjs` → `DOCKER_SANDBOX_TEXT` |
| Codex se da por **bloqueado** porque su sandbox no le dejó hacer algo (ej. Maven no pudo guardar una dependencia nueva en la carpeta de descargas de la persona: «falló al descargar Maven», `AccessDeniedException` en `.m2`) | Si el rol escribe, el paso se repite **sin sandbox** con la misma herramienta (`state.hostAccess`); si sigue igual, pasa a otra herramienta del rol que no encierre al agente. Antes la tarea quedaba trabada sin que el trabajo tuviera nada malo. En Linux y macOS, además, Codex puede escribir de entrada en las carpetas de descargas conocidas (`buildCaches` → `--add-dir`); en Windows no, porque su sandbox se cuelga preparando carpetas grandes | `engine.mjs` → `SANDBOX_BLOCK_TEXT`, `runners.mjs` → `codexSandboxArgs` |
| Una herramienta **entregó su respuesta final y el programa no se cierra** | El paso vale: después del evento final de la herramienta ya no cuenta como colgada ni fuera de tiempo; se espera 30 s a que se cierre sola y, si no, se la cierra. Pasó en Aurora: Cursor armó el backlog en 4 minutos con «RESULTADO: ok», el programa quedó abierto, opensoma esperó 30 minutos, lo dio por colgado y tiró el trabajo | `FINAL_EVENT` y `exec` en `runners.mjs` |
| Una herramienta **llega al tope de tiempo del paso mientras trabajaba** (no colgada) | **Sigue ella, una vez, en su misma conversación**, con otro tope entero: le llega solo «seguí donde quedaste» (lo que escribió está en la carpeta). Recién si vuelve a llegar al tope, o si no retoma conversaciones, el paso pasa a otra. Pasó en Aurora: al arquitecto (Claude Code) le faltaba un minuto y medio para terminar seis documentos; el paso pasó a Codex, que volvió a leer todo. Además el tope sin configurar pasó de 15 a 30 minutos para planificar. **Y se le dice en qué se le fue el tiempo**, medido en la actividad del paso, para que no lo repita si no era el trabajo: en Aurora el diseñador llegó dos veces al tope porque armó un programa para sacar 21 capturas y lo corrió entero cuatro veces (más de la mitad de cada paso fue esperar eso); la herramienta de diseño respondía en segundos | `continued` en `step` (`engine.mjs`), `STEP_MINUTES`, `timeCapNudge` y `timeSpent` (`prompts.mjs`) |
| Un agente **entrega con «ok» diciendo que su trabajo quedó incompleto** | No pasa a quien revisa: **sigue la misma herramienta, en su misma conversación**, hasta dos veces, con el pedido de terminar todo en ese paso. Lo que esa herramienta no puede hacer desde esa PC (ej. abrir un navegador) lo dice con «bloqueado», y sigue otra. Pasó en Aurora (TASK-26): el dev (Codex) avanzaba dos minutos, decía «el trabajo quedó incompleto» y entregaba; el tester lo devolvía por lo mismo, cuatro vueltas, hasta que le llegó a la persona como un desacuerdo | `declaresIncomplete` y `unfinished` en `step` (`engine.mjs`) |
| Una herramienta corta con **bloqueado** sin que nada la frene (dejó el trabajo a medias: «la lectura de las demás fichas quedó pendiente») | **Primero se le pide a ella misma que siga**, una vez, con lo que dijo y recordándole qué es un bloqueo de verdad. Si la herramienta puede retomar su conversación, sigue ahí, con todo lo que ya leyó (si no puede, se le pide lo mismo de cero). Recién si vuelve a darse por bloqueada lo intenta otra. Pasó en Aurora: Codex leyó 4 fichas de 30 y cortó al minuto; el paso pasó a Cursor, que empezó de cero | `nudged` / `nudge` / `nudgeSession` en `step` (`engine.mjs`) |
| Una herramienta se da por **bloqueada** (por lo que sea) | **Un «bloqueado» no se acepta de una sola herramienta**: el paso lo intenta otra del rol (o una que venga andando en la sesión, `rescue`), y queda el aviso `tool_failed` «se dio por bloqueado; lo intenta otra herramienta». Si esa también se bloquea, ahí sí la tarea queda trabada: es algo que tiene que resolver la persona (ej. Docker apagado). Cuesta un paso más cuando el bloqueo es de verdad | `engine.mjs` → `blockedOn` |
| Conflictos al integrar archivos que se regeneran solos | Los resuelve | `git.mjs` → `resolveRegenerable` |
| Una tarea pide integrar una rama (`integrar:<rama>`) y choca | El rol recibe los conflictos marcados; opensoma cierra el merge al guardar | `engine.mjs` → `integrateRef`, `branch_integrated` |
| Conflicto al integrar que el dev resolvió juntando las dos versiones | La tarea se integra sin repetir tester ni revisor | `git.mjs` → `onlyCombined`, `merge_combined` |
| Un agente pregunta algo a otro rol o a la persona | Lleva la pregunta y vuelve con la respuesta | `RESULTADO: pregunta` |
| Quien arma las tareas revisa y no hay nada que hacer | Termina bien (`nada_pendiente`); con la especificación en Notion, solo si la leyó | `RESULT_NOTHING` |

## Lo del equipo lo resuelve el equipo

Antes de que algo le llegue a la persona, el equipo lo intenta resolver solo. Hay dos mecanismos (`engine.mjs`):

- **Esperar a otra tarea** (`RESULTADO: espera` + `ESPERA: TASK-…`). No se puede esperar a una tarea que espera a esta, directo o a través de otras (`waitTargets`): se le contesta en el mismo paso que la suya va primero y sigue, sin pausarse. Además, en la lista de «Las otras tareas» cada encargo marca cuáles **van después de esta** (`otherTasksBlock`): lo que les toca no es de esta tarea, y quien prueba o revisa no la devuelve porque todavía no ande algo que hace una de esas. Y el encargo de cada tarea dice que la tarea define qué hacer y las instrucciones del agente cómo se entrega (herramienta, formato, evidencia): una tarea que nombra menos no lo exime, y quien revisa mira contra las dos cosas. A quien planifica se le pide que cada tarea se termine y se compruebe sola (sin criterios que dependan de una tarea posterior) y que le dé a cada agente el trabajo que dice su descripción, con la tarea del que define o diseña antes que la del que construye. Cada paso de una tarea ve «Las otras tareas de
  esta sesión», con su estado. Si lo que le falta lo está haciendo otra que no terminó, el agente deja hecho lo que
  puede y la espera: la tarea se pausa (`pauseTask`, evento `task_waiting`), se retoma cuando esa termina con su
  trabajo ya junto en la carpeta (`resumeAfterWait`, evento `task_resumed`) y sigue **el mismo rol** desde donde
  estaba. Si la que esperaba ya había terminado, se junta lo integrado en el momento y el paso sigue. Caso real: en
  wa-banking-channel, el dev de la observabilidad (TASK-4) necesitaba los reintentos y la DLQ que hacía TASK-3 al
  mismo tiempo, y le preguntaba a la persona si podía «integrar la implementación aprobada».
- **Decide quien coordina** (`teamTriage`, `triagePrompt`). Cuando un agente se bloquea, o hizo 4 consultas y no
  avanza, primero lo ve quien coordina el equipo (el que arma las tareas, o el último de planificación), en solo
  lectura. Decide una de tres (`DECISION: …`): **seguir** (una decisión técnica, un dato que está en el proyecto, hacer
  lo que se puede y dejar lo demás anotado: el agente sigue con esa indicación), **esperar** a otra tarea, o
  **persona**, solo si nadie del equipo lo puede hacer (instalar un programa o servicio, un permiso, iniciar sesión,
  una clave, un dato del negocio); en ese caso la consulta a la persona lleva lo que dijo, ya claro. Hasta 3 veces por
  agente y tarea (`MAX_TRIAGES`); sin coordinador, si el trabado es él, o si su herramienta no anduvo, va a la persona
  como antes.

## Lo que los agentes no pueden resolver, lo resuelve la persona

**Una sesión no se frena por algo que la persona puede resolver.** Los agentes se arreglan entre ellos (consultas,
devoluciones, otra herramienta del rol, rescate); lo que ninguno puede hacer —instalar un programa, darle permisos a
una carpeta, iniciar sesión en una herramienta, un dato que no está en ningún lado, una decisión— **se le pregunta a
la persona** y la sesión **espera su respuesta** (`personUnblocks` en `engine.mjs`). La pregunta llega como cualquier
consulta: al panel (la sesión → Consultas), a la Oficina y al celular. Mientras espera, las otras tareas siguen.
Cuando la persona responde («ya lo instalé», «usá la plantilla 3», «dejalo así»), el paso se vuelve a hacer con su
respuesta como indicación.

| Antes se frenaba la sesión | Ahora |
|----------------------------|-------|
| Un rol responde `RESULTADO: bloqueado` (después de que otra herramienta del rol también lo intentara) | Primero decide quien coordina; si es de la persona, se le pregunta qué hace falta, con lo que dijo el agente y el coordinador |
| Ninguna herramienta del rol pudo hacer el paso (sin sesión, sin cupo, no instalada) | Se le dice a la persona qué pasó; al responder se vuelven a probar todas (`state.noSession` se borra) |
| Un rol hizo 4 consultas a otros y todavía no avanza | Primero decide quien coordina; si es de la persona, contesta la última (o decide cómo sigue) y el rol puede volver a consultar |
| El rol consultado no pudo contestar (su herramienta no anduvo) | Contesta la persona en su lugar |
| En una tarea, el que revisa devuelve el trabajo 3 veces y no hay acuerdo | Decide el líder técnico (una vez) y hay una vuelta con su decisión; si sigue, decide la persona (una vez) y hay otra con la suya; si el que revisa vuelve a devolver, la tarea sigue con lo pendiente anotado. A la persona no se le pregunta dos veces lo mismo |
| En la planificación, un revisor devuelve el trabajo 3 veces y todavía falta algo | Quien lo hizo tiene una última vuelta y la planificación sigue con lo pendiente anotado; si quien revisa no puede escribir, decide la persona y su decisión manda en la vuelta que sigue |
| En una tarea, revisor y autor no se ponen de acuerdo y no hay líder técnico (o ya decidió una vez) | Decide la persona |
| Quien arma las tareas no crea ninguna | Se le pide de nuevo con la indicación; si tampoco, la persona dice qué hay que hacer |
| Dice «nada pendiente» sin leer la especificación en Notion, dos veces | La persona revisa la integración de Notion o pega lo que dice |

Lo único que sigue frenando una sesión: el **tope de gasto** (lo puso la persona a propósito), que la persona la
**detenga** (también mientras le preguntan: la sesión deja de esperar y queda detenida) y un **equipo armado para
correr sin nadie** (`limits.ask_person: false`), donde todo lo de la tabla vuelve a frenar como antes, con el
diagnóstico de abajo.

## Cuando la sesión se frena: diagnóstico y acciones

`src/run/recovery.mjs` → `diagnoseRun(projectRoot, id)` dice **qué pasó, dónde** (rol de planificación, tareas,
cierre o entrega) y **qué acciones** la destraban. Lo muestran la app (la sesión → «Cómo seguir»), el celular y el registro de la sesión (`cli.log`).

| `kind` | Qué pasó | Acciones |
|--------|----------|----------|
| `bloqueado` | Un rol respondió que no puede seguir: casi siempre le falta un dato, un acceso o una decisión | Indicación al rol y retomar · otra herramienta |
| `tareas` | Quedaron tareas sin terminar: no se pasa al cierre ni a la entrega con trabajo a medias | Indicación a una tarea (o a todas) · **saltear** la que ya no hace falta · otra herramienta · retomar |
| `plan` | Quien arma las tareas no creó ninguna | Volver a correr desde ese rol con una indicación · otra herramienta |
| `nada_pendiente` | Dijo que todo estaba hecho: **no es una falla**, la sesión terminó bien (el panel lo muestra en verde con lo que verificó) | Opcionales, por si sí faltaba algo: volver a correr desde ese rol con una indicación · otra herramienta |
| `herramienta` | Falló el paso y el respaldo no alcanzó | Otra herramienta o modelo para el rol · retomar |
| `sesion` / `instalar` | Ninguna herramienta del rol tiene sesión o está instalada | Iniciar sesión · otra herramienta · retomar |
| `integracion` | Una integración (Notion, Penpot…) no responde: clave o acceso vencido | Reconectar · retomar |
| `presupuesto` | Se alcanzó el tope de pasos de la sesión (`limits.max_steps`) o su tope de consumo en tokens (`limits.max_tokens`); el equipo ya no tiene tope en dólares) | Subir el tope (editor del equipo → Límites) · retomar |
| (sin `kind` propio) | Una sesión lanzada desde un frente del tablero del proyecto llegó al tope de consumo del frente o de su PC (tokens, o dólares en los de antes): se detiene antes del paso siguiente y el motivo lo dice | Subir el tope en el tablero del proyecto (Pisos) y retomar, o darla por terminada |
| `detenida` | La detuvo la persona (o quedó lista para volver a correr desde un rol) | Retomar · indicación · otra herramienta |
| `interno` | Falló opensoma, no un agente | Retomar |

**Dependencias que no se pueden cumplir.** Una tarea espera solo a las tareas que **esta etapa va a correr**
(`syncTasks` en `run/engine.mjs`). Quien arma el tablero a veces hace depender una tarea de otra que acá no se va a
terminar nunca: la de un rol de cierre (DevOps, el documentador), una sin rol, una de otra sesión o un número que no
existe. Para el tablero esa tarea queda «no lista» para siempre, y la sesión se frenaba con «depende de una tarea que
no terminó», sin decir cuál y sin salida: retomar volvía al mismo lugar. Esas dependencias no se esperan (queda el
evento `task_deps_ignored` con cuáles). Y si dos tareas se esperan entre sí, sin nada corriendo ni bloqueado que las
destrabe, se suelta la de número más bajo (`releaseDeadlock`). Cuando una tarea sí queda esperando a otra que se
bloqueó, el motivo dice a cuál («espera a TASK-3, que no terminó»).
| `cortada` | El proceso se cortó (se cerró opensoma, se apagó la PC) | Retomar |

### Las acciones

- **Retomar** (`engine.resume`): sigue desde donde quedó. Las tareas bloqueadas se reintentan con intentos nuevos
  y quien las trabaja recibe el motivo por el que se trabaron.
- **Indicación** (`recovery.addGuidance`): un texto de la persona que le llega al rol que se frenó en su próximo paso
  (o a quien trabaja la tarea indicada; sin tarea, a todas las que quedaron sin terminar). Va como devolución
  `persona (al retomar)`, igual que las de un revisor.
- **Otra herramienta para el rol** (`engine.setRunRoleOverride`): herramienta y modelo solo para esta sesión, en
  `.opensoma/runs/<id>/roles.json` (el `team.yaml` no se toca). También con la sesión andando, para cualquier rol que
  no esté trabajando: su próximo paso ya va con la nueva (el motor la toma en cada paso y el panel compila su agente
  en ese momento). Va en su propio archivo porque el orquestador reescribe `state.json` todo el tiempo.
- **Detener no falla por el estado a medio escribir**: el orquestador guarda `state.json` en un archivo aparte y le
  cambia el nombre (`save` en `engine.mjs`), así cortarlo en ese instante deja el estado anterior entero. Quien lo lee
  justo mientras se escribe espera un momento y lee de nuevo (`loadRun`), y `stopRun`, si lo último quedó cortado, usa
  lo que leyó antes de cortar. Antes salía «Unexpected end of JSON input» y la sesión no se podía detener.
- **Una sesión con el estado dañado** (un `state.json` que ya quedó cortado de antes): no se puede retomar, pero no
  traba al proyecto. `listRuns` la saltea (se pueden listar y empezar otras sesiones), y el panel lo dice en la
  sesión y en la lista en vez de «arrancando» para siempre (`stateDamaged` en `runs-fs.ts`), con el botón para
  eliminarla; su rama queda. Si era la sesión de un ítem del backlog, **la sesión nueva de ese ítem sigue su
  trabajo** (`damagedRunOf` en `engine.mjs`, desde `newRun`): parte de la rama de la dañada, junta las ramas de las
  tareas que estaban en curso (la que choca queda en su rama) y a quien planifica le llega qué tareas tenía y cómo
  iban, para que planifique solo lo que falta.
- **Volver a correr desde un rol de planificación** (`engine.prepareRerunFrom`): reubica la sesión en ese rol (sin
  sus devoluciones ni aprobaciones anteriores) y se retoma.
- **Saltear una tarea** (`recovery.skipTask`): cuenta como terminada (`skipped: true`) para que la sesión pueda seguir
  al cierre y la entrega. Queda anotado en la tarea, en el tablero y en el informe («salteada»).

## Reglas para quien toca el motor

- **Antes de preguntarle a la persona, que decida el equipo.** Todo camino nuevo hacia `personUnblocks` por algo que
  un agente no resuelve pasa antes por `teamTriage`; lo que hace otra tarea se espera (`pauseTask`), no se pregunta.
- **Antes de frenar, preguntá.** Si lo que traba la sesión lo puede resolver la persona, va por `personUnblocks` (le
  pregunta y espera), no por `stop`. `stop` queda para el tope de gasto, la persona que la detiene y los equipos con
  `ask_person: false`.
- **Nunca** dejes una sesión en un estado del que no se pueda salir: todo `stop(state, "failed" | "blocked", …)`
  tiene que caer en algún `kind` de `diagnoseRun` con al menos una acción. Si agregás un motivo nuevo, sumalo ahí y
  a `test/recovery.test.mjs`.
- El motivo (`state.reason`) es para la persona: decí qué pasó y qué hacer, sin jerga de una sola área.
- Lo que se le dice a un agente al retomar va por `feedback` (del rol o de la tarea), nunca reescribiendo su prompt.
