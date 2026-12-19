# 02 · Motor de sesiones

El motor está en [`src/run/engine.mjs`](../../../engine/src/run/engine.mjs). Una **sesión** (en el código: *run* o *corrida*)
es la ejecución de una orden por un equipo. Corre como proceso propio del ejecutor interno, separado del panel: si se
cierra el panel o opensoma, la sesión sigue.

## Entrada

La persona da la orden en la app (Sesiones → Nueva sesión, la Oficina o el celular). El panel
(`panel/src/lib/fs/runs-fs.ts → startRun`) lanza el ejecutor interno con:

```
engine/bin/opensoma.mjs run "Agregá el alta de usuarios"
```

y le pasa el resto por entorno: `OPENSOMA_RUN_ID`, `OPENSOMA_RUN_TEAM` (qué equipo instalado trabaja),
`OPENSOMA_RUN_FROM` (la sesión de la que parte), `OPENSOMA_RUN_SPEC` (la especificación: link de Notion, URL, archivos
o texto) y `OPENSOMA_RUN_PROJECT_TASK` (la tarea del tablero del proyecto, el compartido entre PCs, que trabaja la
sesión: arranca de lo último de la rama principal del repositorio, queda en `state.projectTask` con su tope de gasto y,
al terminar, la da por hecha; ver `project-task.mjs` y [18](18-propuesta-varias-oficinas.md)). El ejecutor también
acepta `--equipo`, `--desde` y `--spec` (las pruebas los usan); la persona nunca lo escribe.

- Sin equipo, trabaja el predeterminado (`team.yaml`). Queda guardado en `state.team`; todo lo que después carga el
  equipo de esa sesión (revisiones, chat con un rol, observabilidad) usa `loadTeam(projectRoot, state.team)`.
- [`src/runner/run.mjs`](../../../engine/src/runner/run.mjs) hace el *preflight* (equipo válido, los datos del proyecto que
  piden sus packs, una herramienta disponible para cada rol, los modelos de Ollama, las claves y los accesos de las
  integraciones, y compila el equipo) y llama a `createEngine(projectRoot).start(order, opts)`. Lo que había sin
  guardar en la carpeta no frena: queda guardado como punto de partida de la sesión.

`createEngine(projectRoot, deps)` recibe dependencias inyectables (`runStep`, `createBoard`, `runVerify`, `log`, y
también `availableTools`, `sleep`, `readPreferences`, `pullRequestReview`, `onEvent`): las pruebas reemplazan `runStep`
por un falso y así prueban todo el flujo sin herramientas reales.

## Cómo se ordena el trabajo: `planTeam(team)`

A partir de `stage` y `flow` de cada rol, `planTeam` arma. La regla: **todo agente que no planifica trabaja con las
tareas que le asigna la planificación en el tablero** (`role:<id>`); su etapa dice cuándo. No hay marca de «recibe
tareas»: alcanza con la etapa.

| Campo | Qué es |
|-------|--------|
| `runLevel` | Roles que trabajan una vez por sesión, antes de las tareas (analista, arquitecto, tech lead…), en orden topológico del flujo |
| `taskProducer` | El de `runLevel` que produce `tasks` (crea las tareas en el tablero) |
| `taskRoles` | Los de «Por cada tarea» (`stage: task`, o alcanzables por el flujo en un equipo viejo sin etapas): cada uno hace las tareas que tiene asignadas. Primero los que las arrancan, después los `chained` |
| `chained` | Los que reciben el trabajo de otro de su etapa (`a -> b` sin condición): cada tarea que termina `a` pasa por ellos (revisar, probar…) y se la pueden devolver a quien la hizo |
| `pipeline` | El conjunto de `taskRoles` |
| `assignable` | A quiénes les asigna tareas la planificación: `taskRoles` + `close` + `publish` |
| `close` | Roles de cierre (`stage: close`): documentación, integración final |
| `publish` | Entrega (`stage: publish`): al final, con todo verificado (abrir un PR, enviar un escrito) |

| `askable(id)` | A quién puede consultar cada rol: a cualquier otro del equipo (no se configura; un `consult:` de antes se ignora). Elige el agente: en su paso ve a cada compañero con lo que hace, su etapa y si ya trabajó en esa tarea o en la sesión (`roleTurn`) |

> Una entrega **por git** (publicar la rama, abrir o revisar un PR: lo dice lo que produce el rol o su descripción,
> `needsGit`) en un proyecto **sin git** (`versioning: carpeta`) no se lanza: queda como "no aplica" en su tarea y en
> la actividad (`delivery_skipped`). Las demás entregas (enviar un escrito, publicar una campaña) corren igual.
>
> **Antes de una entrega por git, se junta lo último de la rama principal** (`syncWithBase`): mientras la sesión
> trabajaba, otras sesiones u otras PCs del proyecto pudieron entregar cosas que tocan los mismos archivos. opensoma
> baja el remoto (`freshBase`) y, si la rama de la sesión no tiene lo último de `origin/main`, lo mergea en la carpeta
> integrada. Si quedan conflictos, el dev de las tareas los resuelve (`baseConflictPrompt`, paso `entrega-base-<rol>`,
> evento `base_synced`), opensoma cierra el merge y la verificación final se vuelve a correr con todo junto. Así el
> pull request no le llega con conflictos a la persona. Pasó en wa-banking-channel: el PR #3 (P-6) chocó con lo que
> ya habían entregado P-2 y P-3 (`scripts/verify_java.py` y `specs/fuentes/origen.md`, creados por las dos sesiones).
> Sin remoto, sin red o con la rama al día, se entrega como está. Se repite en cada vuelta de la entrega.

## El ciclo

![Cómo corre una sesión](diagramas/sesion.png)

*(Editable: [`diagramas/sesion.drawio`](diagramas/sesion.drawio), se abre con draw.io.)*

```
newRun  ─▶  runLevel (planificación)  ─▶  tablero con tareas  ─▶  por tarea (en paralelo hasta limits.max_parallel):
                                                                  dev ─▶ tester ─▶ revisor ─▶ (changes_requested ↺ dev)
                                                                  ─▶ integrar + verify
        ─▶  close  ─▶  verificación final (verify) + reporte  ─▶  publish
```

- **La verificación del proyecto corre apenas quien hizo la tarea la entrega** (`trialVerify`), antes de pasársela a
  quien prueba o revisa: con el candado de integración, junta la rama de la tarea con lo ya integrado, corre `verify:`
  y deshace la unión (la integración de verdad sigue siendo al final, con todo aprobado). Si falla, la tarea vuelve a
  quien la hizo con el error (el mismo camino que una verificación que falla al integrar: `verify:<rol>` en
  `task.attempts`), sin que nadie más gaste un paso. Si pasa, queda en `task.trial` (`sha`, `base`, `ok`, `clean`):
  quien prueba o revisa lee en su encargo que la verificación **ya corrió y pasó** sobre ese mismo trabajo (no la
  devuelve porque en su entorno no se pueda correr), y al integrar no se repite si nadie tocó la tarea ni se integró
  nada desde entonces (y la verificación no regeneró archivos). Si la rama no se puede juntar, no se prueba: el
  conflicto se resuelve al integrar, como siempre. Antes la verificación corría recién al final: en Aurora el dev y
  el tester usaban una herramienta que en esa PC no podía arrancar las pruebas, el dev entregaba sin haberlas corrido
  y el tester lo devolvía (22 de sus 26 devoluciones lo decían).
- **Una devolución no repite todo el recorrido** (`skips` y `advance` en `taskPipeline`). Cuando alguien del recorrido
  da por buena una tarea, queda anotado cómo estaba (`task.approved[rol]`, un commit). Si después otro la devuelve y
  quien la hizo la corrige, los que ya la habían aprobado **no la revisan de nuevo** mientras lo que cambió desde su
  aprobación sea chico (`SMALL_FIX_LINES`, 200 líneas entre agregadas y sacadas, contadas por archivo con
  `changedByFile`): la mira quien la devolvió, y sigue con los que todavía no la vieron. En esa cuenta **no entran los
  archivos que escribe un programa**: los que regenera la verificación (`state.regenerated`) y los de versiones
  exactas de las dependencias (`writtenByAProgram`: `*-lock.*`, `*.lock`, `*.sum`), que con un arreglo de dos líneas
  mueven cientos. Tampoco la revisan de nuevo si el arreglo es más grande (hasta `ASKED_FIX_LINES`, 600) pero **todo
  lo que tocó está en los archivos que nombró quien la devolvió** (`namesFile` sobre su pedido). Si el arreglo tocó
  algo que nadie pidió, o rehízo el archivo, sí la vuelven a ver, pero reciben **solo lo que cambió desde su
  aprobación** («Lo que cambió desde que la aprobaste», `task.recheck`), no la tarea entera. Y a quien devolvió se le
  dice que es quien mira el arreglo: además de su pedido, le toca avisar si rompió algo que estaba bien. Quien devolvió recibe **solo lo que cambió desde su devolución** («Lo que cambió desde tu
  devolución», `task.verifySince`), también si escribe (el tester), en vez del cambio entero de la tarea. La
  verificación del proyecto corre igual al integrar. En Aurora el 59 % del consumo de una sesión fue después de una
  devolución: el revisor de código devolvía una tarea, el dev la corregía y el tester, que ya la había aprobado, la
  probaba entera otra vez y abría otra vuelta.
- **Revisores solo cuando hace falta** (`when_needed: true` en el rol). A quien reparte las tareas se le pide que en
  cada una marque cuáles de esos revisores la tienen que ver, con etiquetas `revisa:<rol>` (o `revisa:nadie`); la
  tarea guarda las marcas (`reviewMarks` → `task.reviewBy`) y el recorrido saltea al revisor que no está marcado. Una
  tarea **sin ninguna** etiqueta `revisa:` la revisan todos, como siempre: nadie se queda sin revisión porque quien
  planificó se olvidó. No vale para los pedidos con ruta propia (ahí la ruta ya dice quién interviene). En Aurora,
  seguridad revisó las 26 tareas de una sesión (46 millones de tokens) y devolvió 3.
- **Quien no tiene tareas, las pide.** Al terminar quien reparte (`taskProducer`), el motor mira el tablero: si algún
  agente de `assignable` que no es `chained` no tiene ninguna tarea suya, se las pide a quien reparte una vez
  (`missingTasksText`, evento `tasks_requested`), y quien reparte las crea o explica por qué a ese no le toca nada.
  Si igual queda sin, un agente de Cierre o Entrega trabaja con la tarea de su paso (`ensureCloseTask`); si la
  planificación le dejó varias, las lee todas en su paso y quedan hechas juntas (`stageTaskText`,
  `finishOtherStageTasks`).
- `advance(state)` decide el próximo paso según el estado guardado: el motor es **reanudable** (si el proceso muere,
  `state.json` alcanza para seguir; ver `run-recovery.test.mjs`).
- `taskPipeline` lleva cada tarea por su cadena; `arbitrate` resuelve cuando el revisor y el dev no se ponen de acuerdo.
- `gates: [{ after: <rol> }]` frena la sesión después de ese rol hasta que la persona apruebe (`waitGate`).
  Si el rol es de los que trabajan por tarea (un revisor, un dev), no frena en cada tarea: frena una sola vez. Con
  roles de cierre, al terminar las tareas y antes del cierre (`tasks:<rol>`); sin cierre, con todo terminado y antes de
  la entrega (`final`). El mensaje dice qué rol la pidió y, si hay roles de entrega (publicar, enviar), que lo que
  falta es la entrega: la persona aprueba para que salga.
- Las vueltas de una tarea se cuentan **por cada par** (quién devuelve → a quién, `task.returns`), y el líder técnico
  decide una vez por par (`task.arbitratedBy`): en una cadena tester → revisor → seguridad, cada uno tiene las suyas.
  Antes se contaban todas juntas contra quien hizo la tarea: en Aurora el tester devolvió tres veces, decidió el
  líder técnico, y la primera devolución del revisor de código ya fue a la persona.
- **Sin acuerdo, en orden y una vez cada uno**: después de las vueltas decide el líder técnico y hay una vuelta con su
  decisión; si sigue sin acuerdo decide la persona (`task.personDecided`) y hay otra con la suya; si el que revisa
  vuelve a devolver, **no se pregunta de nuevo**: la tarea sigue su recorrido con lo pendiente anotado en la tarea.
  Antes, después de la respuesta de la persona, cada devolución nueva le volvía a preguntar lo mismo sin fin (pasó
  en Aurora con el revisor de código).
- `limits`: `max_attempts_per_task` (3), `max_parallel` (3), `max_steps` (150), `max_tokens` (sin tope), `review_other_tool`
  (false), `idle_minutes` (10), `step_minutes`, `ask_person` (true). `max_cost_usd` se sigue aceptando pero no se usa: con los planes, el costo que informan las
  herramientas no se paga.

## Un paso: `step(state, {role, cwd, prompt, …})`

1. Revisa los topes: el de gasto o de tokens que una persona le puso al frente del proyecto que trabaja la sesión
   (`state.projectTask.budgetUsd` / `budgetTokens`, si lo hay) el tope de pasos (`limits.max_steps`) y el tope de consumo del equipo (`limits.max_tokens`, en tokens: vale también
   con una sola PC). Cualquiera de los tres detiene la sesión, que se retoma subiéndolo.
2. Elige la herramienta: `toolChain(team, role)` = la del rol + las de respaldo (`fallback:` o `FAILOVER_ORDER`),
   filtradas por instaladas y sin límite de uso vigente (`exhaustedTools()`). Con `limits.review_other_tool`, quien
   revisa una tarea no usa la herramienta de quien la hizo: la del autor (`authorTool`: el último paso bueno del
   dueño de la tarea) va al final de la cadena. Si no hay otra instalada o con uso, revisa con la misma. En Aurora
   el dev y el tester corrían con Codex, que en esa PC no podía arrancar las pruebas: 22 de las 26 devoluciones del
   tester lo decían.
3. Arma la carpeta `.opensoma/runs/<id>/steps/NNN-<etiqueta>/` (la etiqueta es el rol en la planificación;
   `<tarea>-<rol>`, `cierre-<rol>`, `entrega-<rol>`… en el resto) con `prompt.md` (de [`prompts.mjs`](../../../engine/src/run/prompts.mjs)).
4. Llama a `runStep(step)` del adaptador (ver [04](04-adaptadores-de-herramientas.md)) con `onActivity` para la vista
   en vivo; la actividad va a `events.jsonl` (filtrada por `activity-filter.mjs`: no se muestra "voy a leer el prompt…").
5. Con el resultado:
   - `detectUsageLimit(res)` → marca la herramienta (o el modelo) agotada hasta su hora de reinicio y **sigue con la
     próxima de la cadena** (`failover: auto`) o espera (`failover: off`).
   - `detectAuthFailure(res)` → marca "sin sesión" y prueba otra.
   - `idle` (colgado sin actividad) → corta y prueba otra.
   - `detectConfigFailure(res)` (modelo inexistente, sin herramientas, pedido inválido) → no reintenta: sigue con otra.
     OpenCode y Kilo esconden la causa en "Unexpected server error … ref": corren con `--print-logs` y `runners.mjs →
     opencodeCause` la lee de esa línea.
   - Falla sin causa conocida → reintenta una vez con la misma; si se repite, sigue con otra.
   - **Rescate** (`rescue` dentro de `step`): si la cadena del rol se queda sin opciones, suma las herramientas que
     vienen andando bien en la sesión, con el modelo con el que anduvieron (cada paso guarda su `model`), y si ninguna
     anduvo, las instaladas en el orden de respaldo. Evento `tool_rescue`. Detalle en [14](14-fallas-y-recuperacion.md).
   - Límite momentáneo del proveedor → espera y reintenta con la misma (hasta 2 veces) antes de pasar a otra. Si todas
     están sin uso y no hay rescate, espera a que se renueve la primera (`waiting_limit`).
   - Sandbox (Codex): si no lo dejó usar Docker, ese rol sigue sin sandbox y el paso se repite; si el agente se frenó
     por el sandbox, sigue otra herramienta del rol que no lo tenga (`tool_failed`).
   - Modelo local (Ollama) que falla o no cierra con `RESULTADO` → sigue la herramienta de respaldo del rol, si tiene
     (`local_escalated`).
   - Si la persona le cambió la herramienta o el modelo a un rol con la sesión andando, su próximo paso ya va con el
     nuevo.
6. Registra `step_finished` con costo, créditos, tokens y duración. Después, si el rol puede escribir
   (`access: write`), se guarda su trabajo en el espacio de trabajo (un commit por paso).

Qué recibe el agente en `prompt.md` (`prompts.mjs`): la orden, la especificación (y el **índice de sus secciones**
con rango de líneas si la tarea nombra `specs/…`), su tarea, lo que ya se sabe del proyecto (`project.yaml` + la
memoria), los cambios de la tarea, "Qué toca este cambio" (impacto, con tope) y, para quien revisa o prueba, cómo
hacerlo sin explorar (mapa, `buscar`, `donde_se_usa`). Detalle en [06](06-tablero-especificaciones-mcp.md).

Además, sin que nadie lo tenga que configurar en el equipo:

- **Planificación** (`earlierBlock`): cada rol recibe lo que dejaron los anteriores de la sesión, su respuesta final
  (`state.planNotes[rol]`, sin `RESULTADO`/`PARA`, hasta 2.000 caracteres; la guarda `handoff` al terminar el paso) y
  los archivos que escribieron (`sessionChanges`: `changedSince(startSha)` sin `.opensoma/`). Antes el tech-lead de
  H9 buscaba lo del arquitecto en el registro crudo de su paso (`.opensoma/runs/…/output.log`), ~50 mil tokens cada vez.
- **Devolver en la planificación**: un rol de planificación con un camino de vuelta a uno anterior (en el equipo
  Scrum, `scrum-master -> product-owner: { when: changes_requested }`) le devuelve el trabajo: ese rol lo corrige con
  la devolución como `feedback`, y la planificación sigue de ahí, pasando de nuevo por los que vienen después
  (`state.planReturns`). A quien corrige le llega el pedido **entero** (`returnRequest`), no sus últimas líneas. Y quien devolvió vuelve con su propio pedido y la respuesta de quien corrigió (`state.planAsked`), para comprobarlo punto por punto en los archivos, igual que en las tareas: antes volvía sin nada y le alcanzaba con que el otro dijera «aplicado». Es la regla para todo lo que un agente dice y otro necesita (un pedido de cambios, la respuesta de quien corrigió, lo que ve quien decide cuando no hay acuerdo, lo que un rol de la planificación le deja al siguiente): pasa por `said` (`prompts.mjs`), que lo deja entero hasta 12.000 caracteres y, si es más largo, conserva el principio y el final y avisa cuánto salteó del medio. Las pruebas lo comprueban con devoluciones largas, como las escriben los agentes de verdad (`realReturn` en `run-reviews.test.mjs`). Hasta 3 vueltas por par de roles (`MAX_PLAN_RETURNS`). A la cuarta, si quien revisa puede escribir
  (`access: write`), hay **una última vuelta**: quien lo hizo lo corrige una vez más, avisado de que es la última
  (`state.planLast`); si después de esa vuelven a pedirle cambios, la planificación sigue y lo pendiente le llega al
  rol siguiente. El que revisa no arregla el trabajo de otro. Solo si quien revisa no puede escribir decide la
  persona. Pasó en Aurora: el analista le devolvió el backlog al Product Owner tres veces, cada vez con dependencias
  nuevas, y la sesión terminó preguntándole a la
  persona algo que un agente podía corregir. Antes la condición se ofrecía pero no se seguía: el revisor, para que alguien corrigiera,
  hacía consultas, y quien responde una consulta no modifica archivos, así que preguntaba hasta bloquearse. Por eso
  a un rol con un camino de vuelta, al lado de las consultas, se le dice que una consulta es solo para preguntar.
  **Sin el camino escrito también funciona** (`implicitPlanBack`): un rol de planificación que no tiene ninguna
  devolución en su recorrido puede devolverle el trabajo a cualquiera de los que planificaron antes que él, con
  `RESULTADO: changes_requested` y una línea `PARA: <rol>` (sin `PARA`, va al anterior). Así un equipo cuyo
  `team.yaml` perdió ese camino (pasó en Aurora con el equipo scrum, al guardarlo desde la app) no termina pidiéndole
  a la persona que aplique los cambios.
- **Cierre** (`changedBlock` en `closePrompt`): la lista de archivos creados o cambiados en la sesión, para trabajar
  sobre eso y no recorrer el proyecto entero (el documentador de wa-banking-channel gastaba ~4,5 M de tokens por paso).
  Sin git (equipos en una carpeta) la lista no está y el paso sigue como antes.
- **El cierre también devuelve** (`closeReturnTargets`, `closeBack`, `closeReturnBlock` en `closePrompt`): un rol del
  cierre que, al hacer su parte, encuentra algo mal en lo integrado (quien documenta ve que una respuesta no es la que
  pide la especificación) termina con `RESULTADO: changes_requested` y una línea `PARA: <rol>`. Quien lo hizo lo
  corrige sobre lo integrado (`deliveryFixPrompt` con `close`, paso `cierre-correccion-<rol>`, commit
  `<rol>: cambios pedidos por <rol del cierre>`) y el mismo rol del cierre **hace su parte de nuevo**, con lo que pidió
  y lo que le respondieron. Antes el cierre no tenía vuelta atrás: solo podía avisarlo en su respuesta y la sesión
  entregaba igual. **A quién puede devolver** no se configura: a los que escriben y trabajaron antes que él (los que
  hacen las tareas y los del cierre que ya pasaron); sin `PARA`, a quien hace las tareas. Si el equipo escribió sus
  caminos (`documentador -> dev: { when: changes_requested }`), valen esos. No depende de qué roles tenga el equipo ni
  de su oficio. La verificación final corre después del cierre, como siempre, sobre lo corregido. Las vueltas quedan
  en `state.closeReturns` y `state.closeHistory`.

## No trabarse: escalar, decidir y resolver solo

Antes de bloquear una tarea o la entrega, el motor intenta lo que haría un equipo con experiencia:

- **Escalar a una herramienta más capaz** (`strongerRole`, `escalate`): si un rol no logra resolver los conflictos al
  integrar, que pase la verificación o lo que le devuelve un revisor, la última vuelta la hace la herramienta más capaz
  **de su propia cadena** (`STRENGTH`: Claude Code > Codex > Cursor > Copilot > OpenCode > Kiro), entre las
  instaladas y con sesión. Evento `escalated`.
- **Entrega trabada** (el revisor del PR sigue pidiendo cambios): primero corrige la herramienta más capaz del que
  corrige; si igual insiste, **decide el líder técnico** (`deliveryDecision`, `deliveryArbitrationPrompt`): si lo
  pendiente no es imprescindible, se entrega y queda anotado como mejora; si lo es, se frena con su lista.
- **Cierre trabado** (un rol del cierre sigue pidiendo cambios): igual que en la entrega. Pasadas las vueltas del
  equipo (`max_attempts_per_task`), una más con la herramienta más capaz de quien corrige; si igual insiste, **decide
  quien armó las tareas** (`deliveryDecision` con `where: "el cierre"`): si lo pendiente no es imprescindible, el
  cierre sigue y queda anotado en la tarea; si lo es, se frena con su lista.
- **Hilos de revisión que se cierran**: cuando el revisor del PR pidió cambios y alguien los corrigió, la entrega se
  repite con lo que pidió y lo que respondió quien corrigió (`state.deliveryHistory[].reply/by`,
  `deliveryThreadsBlock` en `prompts.mjs`): quien publica contesta en cada hilo qué se cambió
  (`addPullRequestReviewThreadReply`) y quien revisa cierra los que comprueba arreglados (`resolveReviewThread`). Lo que
  no bloquea va al tablero como tarea con `pendiente` y `run:<id>` (sin `role:`, así el motor no la toma en esta sesión).
- **Atender la revisión de PRs ya abiertos** (`pr-review.mjs`): si la orden nombra PRs ("Resolver los comentarios de
  revisión de los PR #2, #3 y #4", `referencedPullRequests`), al empezar se leen con `gh` la última revisión que pidió
  cambios y los hilos sin resolver de cada uno (`pullRequestReview`), se guardan en
  `.opensoma/runs/<id>/revision-prs.md` (`state.prReview`, evento `pr_review_loaded`) y se suman a la especificación:
  completos para quien planifica (una tarea por punto, con el id del hilo) y solo la ruta en los pasos de las tareas.
  En la entrega se contestan y se cierran esos hilos. Pasó en wa-banking-channel: los PRs de H0–H3 quedaron con
  "CAMBIOS REQUERIDOS" sin que nadie volviera a trabajar, y los de H8/H9, corregidos, con los hilos abiertos.
- **Conflictos en archivos que regenera la verificación** (ej. un `openapi.json` generado): `saveRegenerated` los
  recuerda (`state.regenerated`) y `mergeBranch`/`mergeForResolution` los resuelven solos quedándose con lo integrado;
  la verificación los vuelve a generar. Evento `integration_autoresolved`.
- **Git sin límites tontos**: `git()` lee salidas de hasta 512 MB (antes, un `status` con miles de archivos
  reventaba con `ENOBUFS`), y `ensureRunExcludes` anota en `.git/info/exclude` los compilados y las cachés de
  dependencias (`.m2-local`, `node_modules`, `target`…) para que nunca entren en los commits de una sesión.
- **Herramientas lentas**: un paso tiene tope de tiempo (`limits.step_minutes`; si no, 30 min) y se considera
  colgado tras `limits.idle_minutes` (10) sin ninguna salida. Una herramienta que llega al tope **mientras
  trabajaba** (no colgada) sigue **una vez en su misma conversación**, con otro tope entero y solo el pedido de
  seguir donde quedó (no vuelve a leer nada) **y en qué se le fue el tiempo**: lo que más esperó, sacado de la
  actividad del paso (`timeSpent` en `prompts.mjs`: cada cosa dura hasta la siguiente, lo repetido se suma, y solo
  figura lo que llevó dos minutos o más y al menos el 15 % del paso), con el pedido de no repetirlo igual si no es el
  trabajo de la tarea. Además el encargo de cada tarea avisa que el paso tiene un tope y que lo de alrededor
  (evidencia, comprobaciones) va por el camino corto y una sola vez; si la herramienta no retoma conversaciones, o vuelve a llegar al tope,
  vale lo que sigue. En los dos casos el paso sigue **enseguida** con la siguiente herramienta del rol, sin reintentar
  con la lenta, y esa herramienta queda al final de la cadena del rol el resto de la sesión (`state.slowTools`).
  Eventos `tool_slow` y `tool_idle`. `OPENSOMA_STEP_MS` y `OPENSOMA_IDLE_MS` pisan esos topes (en milisegundos).
- **Guardián de consolas** (Windows, [`console-guard.mjs`](../../../engine/src/run/console-guard.mjs)): si un paso empieza a
  abrir ventanas de consola (más de 3 nuevas), se corta enseguida, se cierran esas ventanas y el paso sigue con la
  siguiente herramienta del rol (como una herramienta colgada). El registro del paso y el evento `console_storm` dicen
  qué programas corría. `OPENSOMA_GUARDIAN_CONSOLAS=0` lo apaga.
- **Consumo raro:** al terminar cada paso, `consumption-alerts.mjs` revisa su consumo y deja un evento
  `consumption_alert` si hubo una salida gigante o si la tarea o la sesión ya van 3 veces por encima de lo que suele
  gastar el equipo. No frena nada: avisa (ver [10](10-observabilidad.md)).

## Protocolo de respuesta de los agentes

Cada prompt termina pidiendo una línea de resultado. El motor toma la **última** (`prompts.mjs → parseResult`):

| Línea | Significa |
|-------|-----------|
| `RESULTADO: ok` | Terminé |
| `RESULTADO: <condición>` | Una de las condiciones `when:` de los caminos salientes del rol (ej. `changes_requested`, `aprobado`) |
| `RESULTADO: pregunta` + `PARA: <rol>` | Necesito una definición de otro rol: el motor le pregunta y vuelve con la respuesta |
| `RESULTADO: pregunta` + `PARA: persona` | Consulta a la persona: esa parte espera (el resto sigue). Ver `questions.mjs` |
| `RESULTADO: bloqueado` | Nadie del equipo lo puede resolver: la tarea queda bloqueada con el motivo |
| `RESULTADO: nada_pendiente` | Solo quien crea las tareas: todo lo que pide la orden ya está hecho; la sesión termina sin trabajo pendiente |

**Los datos del proyecto salen de la especificación** (`projectFactsBlock` en `prompts.mjs`). Todo paso de
planificación, del equipo que sea, recibe la misma indicación: lo propio del proyecto (nombres, dónde va cada cosa,
convenciones, reglas, con qué se conecta, el orden) sale de la orden, de la especificación y de lo que ya hay en la
carpeta; los nombres y ejemplos de las reglas y skills no son datos del proyecto. Lo que falte se le pregunta a la
persona ahí, todo junto y antes de que el equipo ejecute, y la respuesta queda anotada en la entrega de ese rol. No
depende de que cada pack lo diga: vale igual para un equipo de software, de diseño o de contenidos.

## Una sesión a la vez y sesiones en cadena

Explicación para la persona: [funcionalidades/sesiones-en-cadena.md](../funcionalidades/sesiones-en-cadena.md).

- **Una a la vez** (`activeRun`, `assertNoOtherActiveRun`): todas las sesiones usan la misma carpeta, cada una en su
  rama. `newRun`, `resume`, `approve` y `reject` cortan si otra sesión está `running` con su proceso vivo o
  `waiting_approval`. El panel hace el mismo control antes de lanzar el ejecutor interno (409) y, al mandar comentarios a una sesión
  con otra trabajando, no la retoma (`otherWorking`). También corta (409) si otra sesión se lanzó recién y todavía no
  escribió su estado (`startingRun`).
- **En cadena** (`start(order, { from })`, el panel lo pasa en `OPENSOMA_RUN_FROM`): se hace checkout de la
  rama de esa sesión y se parte de ahí (`baseBranch`). Sin `from`, si la carpeta quedó en `feature/<id>` de una
  sesión, se toma esa (antes pasaba sin decirlo).
- `state.continuesFrom` = `{ id, order, team, status, branch, report }` (`report`: el `ENTREGA.md` de la anterior).
  Los roles de planificación lo reciben en `runLevelPrompt` (`previousBlock`). El evento `run_started` lleva
  `continuesFrom`.

## Despachador (pedidos de la persona)

Módulos: [`src/run/dispatch.mjs`](../../../engine/src/run/dispatch.mjs) (prompt, lectura y validación de la ruta, sin efectos) y
[`src/run/dispatch-suggest.mjs`](../../../engine/src/run/dispatch-suggest.mjs) (sugerencia antes de enviar, desde el panel).
Explicación para la persona: [funcionalidades/despachador.md](../funcionalidades/despachador.md).

Un pedido de la persona (`requestChanges`, desde Código, Revisor o celular) no usa la cadena fija del equipo: tiene
una **ruta propia**, la lista ordenada de roles que intervienen.

| Etiqueta en el tablero | Significa |
|------------------------|-----------|
| `despachar` | Sin ruta: el motor la decide antes de empezar la tarea (`dispatchTask`) |
| `ruta:a>b>c` | Ruta decidida (por la IA o elegida por la persona) |
| `ruta-control` | La ruta la sugirió la IA y la persona la aceptó tal cual: se controla al final |

- **Quién decide:** la IA por defecto (`readPreferences`, inicio de opensoma) o, si no hay, la herramienta del rol que
  planifica. Corre como un paso de solo lectura con un "rol" virtual `despachador` (`role.virtual` → sin `--agent`),
  con el mismo respaldo entre herramientas, presupuesto y registro que cualquier paso.
- **Qué lee:** solo lo que el equipo dice de sí mismo (descripción, etapa, permisos, flujo) y el pedido
  (`dispatchPrompt`). Nada específico de software: es agnóstico.
- **Qué responde:** `RUTA: {"roles": [...], "motivo": "..."}` (`readDispatch`).
- **Límites** (`validateRoute`): solo roles que existen, sin repetir, y el primero con `access: write` (quien hace el
  trabajo). Si no queda una ruta usable → recorrido completo de siempre.
- **Recorrido con ruta** (`taskPipeline`): se sigue el orden de la ruta; cualquier rol de la ruta puede recibir la tarea
  (también uno de cierre); los que vienen después del primero pueden devolverle el trabajo (`taskOutcomes` agrega
  `changes_requested`). La integración y `verify:` se hacen igual. El cierre y la entrega se repiten después.
- **Control** (`checkRoute`, una vez): con la ruta decidida por la IA, al terminar se le pasa lo que realmente cambió
  (`routeCheckPrompt`) y responde `RUTA: {"agregar": [...]}`; esos roles se suman al final de la ruta.
- **Eventos:** `dispatch_started`, `dispatch` (`route`, `reason`, `added`). Además `task_phase` (`preparando`,
  `integrando`) para que el panel muestre el trabajo de opensoma sin agente.
- **Sugerencia previa** (pantalla Código): `suggestCodeRoutes` corre `suggestRoute` por archivo en paralelo; el
  registro queda en `.opensoma/runs/<id>/despachos/<n>/`. `sendCodeComments(…, { routes })` manda la ruta elegida.

## Espacio de trabajo ([`engine/src/run/workspace/`](../../../engine/src/run/workspace/index.mjs))

El motor no sabe de git: le pide operaciones a un proveedor.

- **git**: cada sesión en su rama `feature/<id>` (`run_branch: true`), un commit por paso, tareas en paralelo en
  *worktrees* propios y merge al terminar. Lo que había sin guardar al empezar se guarda solo como primer commit de la
  sesión (`savePending`); `assertCleanProject` solo se exige al volver a la rama de una sesión (`ensureOn`: retomar,
  aprobar, continuar otra).
- **carpeta**: sin git. Versiones propias por hash de contenido en `.opensoma/versions/` para ver qué cambió y volver
  atrás; las tareas van de a una.

**Tareas que integran una rama** (etiqueta `integrar:<rama>`, `integrateRef`): antes del primer paso de la tarea,
opensoma trae lo último (`fetch`) y mergea esa rama en la de la sesión (`mergeForResolution`). Sin conflictos queda
commiteado y la tarea empieza después (su diff no arrastra la rama entera); con conflictos, el rol los recibe marcados
y opensoma cierra el merge al guardar (`commitAll` con el merge a medias). Evento `branch_integrated`. Lo usa el equipo
de release para juntar los PRs abiertos sin que ningún agente mergee ni commitee con git.

**Pausas entre roles de entrega**: un `gates: - after: <rol de entrega>` frena la sesión después de ese rol si quedan
más (ej. abrir el PR de la release → aprobación → mergear y etiquetar). Si después hay una corrección, la aprobación
se vuelve a pedir. El rol que sigue recibe que la persona ya aprobó (`approvedAfter` en `publishPrompt`): sin eso, el
lanzador de una release volvía a pedir "aprobación explícita" para mergear.

**Integración sin trabas falsas.** Cada tarea hecha en su copia se integra con un merge en la carpeta del proyecto:
- Si el merge choca con lo que otra tarea ya integró (conflicto real), se le devuelve al dev con los conflictos
  marcados en su copia (`task.mergeConflict` guarda qué archivos).
- Si el dev lo resolvió **juntando las dos versiones** (`git.mjs` → `onlyCombined`: sin marcadores, con todas las
  líneas de los dos lados y sin tocar otro archivo), la tarea va directo a integrarse sin repetir tester ni revisor:
  lo de cada lado ya pasó por ellos (evento `merge_combined`). Sin verificación del proyecto, solo para archivos de
  texto (`.md`, `.txt`…); si hizo `git add` o commit, o cambió algo más, recorrido completo. Medido en H9: tres
  tareas en paralelo sumaron su sección al mismo README y cada conflicto repetía dev, tester y revisor (12 % de la
  entrada de la sesión).
- Si lo frenan **archivos sin guardar** en la carpeta del proyecto ("would be overwritten by merge", `mergeBlockers`),
  no es un problema de la tarea: los que solo cambian finales de línea se restauran (`restoreUnchanged`, mismo
  contenido) y los demás se guardan (`commitFiles`); se reintenta. Si aun así no se puede, la tarea se bloquea con
  una explicación para la persona, sin mandarla al dev.
- Después de una verificación exitosa se guardan los archivos del repositorio que ella regeneró (`saveRegenerated`:
  un `openapi.json`, código generado), así no frenan la integración siguiente.

Se elige con `versioning: git | carpeta` (si no, git cuando hay repositorio con commits). `workspace: project |
worktrees` dice si el equipo escribe en la carpeta del proyecto o en copias.

## Tomar el control ([`src/run/handoff.mjs`](../../../engine/src/run/handoff.mjs))

Una persona puede **tomar el control** de un paso en curso y devolverlo:

1. El panel escribe `steps/NNN-<etiqueta>/control.json` `{ action: "takeover" }`.
2. `runStep` corta la herramienta apenas conoce su id de sesión (`sessionFrom(ev)`) y escribe `handoff.json` con el
   comando interactivo equivalente (`interactiveCommand`: mismos permisos y MCP).
3. opensoma abre una terminal con ese comando; la persona trabaja.
4. Al devolver (`action: "return"`), el motor retoma la **misma sesión** de la herramienta con un mensaje de cierre.

Herramientas que lo soportan: `HANDOFF_TOOLS` (todas las actuales).

## Otras funciones que usan la sesión

| Módulo | Para qué |
|--------|----------|
| `review.mjs → requestChanges` | La persona pide cambios (desde Revisión, el editor de código o el celular): se crea una tarea nueva para el rol dueño |
| `revision.mjs` | Lista los archivos cambiados de la sesión y su diff |
| `code-review.mjs` | Comentarios en archivos desde el editor "Código" → tareas para el equipo |
| `chat.mjs` | Chat con un rol del equipo de una sesión. No deja escribirle a un rol que está con un paso de la sesión (`roleBusy`: la sesión andando y un `step_started` suyo sin su `step_finished`). Antes de responder revisa la sesión iniciada **solo de la herramienta que le toca** (`usableTools([herramienta])`), y la de respaldo recién si la primera falla: revisar todas las instaladas eran varios segundos por mensaje Desde el segundo mensaje **retoma la sesión de la herramienta** (`chat.session`: con cuál y su id, que devuelve `runStep` en `sessionId`) y le manda solo lo nuevo (`followUpFor`), en vez de arrancarla de cero con toda la conversación; solo con las que retoman por id (`canResume` de `runners.mjs`, las mismas de tomar el control). Si falla al retomar y no es por el cupo ni por la cuenta, prueba una vez más de cero con todo el chat. `tool-chat.mjs` (el chat directo con una herramienta) hace lo mismo. |
| `verify.mjs` | Corre `verify:` (ej. `mvn -q test`) sobre el proyecto integrado |
| `stopRun`, `deleteRun` | Parar (mata el árbol de procesos) y borrar una sesión (opcionalmente su rama) |
| `recovery.mjs` | Por qué se frenó una sesión y cómo destrabarla (ver [14](14-fallas-y-recuperacion.md)) |
| `project-task.mjs` | La sesión atada a una tarea del tablero del proyecto (el compartido entre PCs): la recibe por entorno y la da por hecha al terminar |
| `memory/shared.mjs → syncMemory` | En un proyecto compartido entre PCs, pone al día la memoria antes y después de la sesión |
| `audit.mjs`, `relay.mjs`, `integrate.mjs` | Quién hizo qué, publicar una sesión y traerla en otra PC, juntar las ramas de los frentes (ver [18](18-propuesta-varias-oficinas.md)) |

## Archivos de una sesión

```
.opensoma/runs/<id>/
  state.json          estado completo (orden, equipo, tareas, pasos, costo, estado)
  events.jsonl        un evento por línea: run_started, step_started, activity, step_finished, task_*, gate, …
  ENTREGA.md          reporte final (qué se hizo, tareas, intentos, verificación)
  consultas/          preguntas a la persona y sus respuestas
  cli.log             lo que escribe el ejecutor interno
  launch.json         cómo se lanzó (para reintentar si no llegó a arrancar)
  roles.json          cambios de herramienta o modelo hechos solo para esta sesión
  chats/<chat>/       chats con los roles (conversacion.json, actividad.jsonl)
  despachos/<n>/      sugerencias del despachador antes de enviar un pedido
  revision-prs.md     lo pendiente de la revisión de los PRs que nombra la orden
  steps/NNN-<etiqueta>/
    prompt.md         lo que recibió el agente
    output.log        comando + stdout + stderr completos de la herramienta
    control.json / handoff.json   tomar el control
```
