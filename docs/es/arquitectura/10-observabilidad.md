# 10 · Observabilidad del consumo de IA

Módulo: [`src/run/observability.mjs`](../../../engine/src/run/observability.mjs). Pantalla: **Observabilidad** del panel
(`components/observability/ObservabilityPage.tsx`) y la tarjeta de consumo de **Inicio**.

## Fuente de datos

La fuente es el **registro de cada llamada** (`output.log`: comando + salida tal cual de la herramienta). Así se mide
igual lo viejo y lo nuevo, sin depender de que el motor haya guardado algo aparte.

| Origen (`source`) | Dónde están los registros |
|-------------------|---------------------------|
| `sesion` | `.opensoma/runs/<id>/steps/NNN-<rol>/output.log` (+ `events.jsonl` y `state.json` para rol, tarea, equipo, modelo pedido, duración, respaldo) |
| `chat-rol` | `.opensoma/runs/<id>/chats/<chat>/.pasos/NNN/output.log` (chat con un rol de la sesión) |
| `chat` | `.opensoma/chats/<id>/.pasos/NNN/output.log` (chat directo con una herramienta) |
| `despacho` | `.opensoma/runs/<id>/despachos/<n>/output.log` (sugerencia de a quién le toca un pedido, antes de enviarlo) |
| `arquitecto` | `.opensoma/propuestas/<id>/.pasos/NNN/output.log` (Armar con IA; `estado.json` da el modelo pedido) |

Lo extraído se guarda en caché por archivo (tamaño + fecha) en `.opensoma/observabilidad.json`
(`CACHE_VERSION`: subila si cambia la forma de extraer, así se recalcula todo).

## API del módulo

| Función | Qué hace |
|---------|----------|
| `toolFromLog(text)` | Qué herramienta corrió, a partir de la línea `$ <comando>` del registro |
| `extractConsumption(tool, text)` | Normaliza la salida de **una** llamada |
| `collectConsumption(projectRoot)` | Todas las llamadas del proyecto (más nuevas primero), con caché |
| `summarize(entries, { from, to })` | Totales, por día, por herramienta, por rol, por modelo, por origen; cobertura y % de caché; `performance` (rendimiento, abajo) |
| `TOOL_CAPABILITIES` | Qué se puede y qué no se puede saber de cada herramienta (se muestra tal cual) |
| `trend(entries, { from, to, reads })`, `trendByWeek` | Por semana (lunes a domingo; por día si todo cae en una semana): tokens por tarea terminada, % de retrabajo, % de relecturas y salidas gigantes |
| `previousRange(from, to)`, `headline(summary)` | El período anterior del mismo largo y los números de arriba de la pantalla, para comparar |
| `weekOf(day)` | Lunes de la semana de un día |
| `localDay(iso)` | Día local `AAAA-MM-DD` de una fecha |

En el panel (`panel/src/lib/fs/observability-fs.ts`) las llamadas se paginan en el servidor: `?pagina=N` (de a
25) devuelve `page`, `pages` y `pageSize`; sin `pagina` vienen todas (las usa el detalle de consumo de una sesión). Las tablas **Por sesión**, **Por equipo**,
**Por rol** y **Por modelo** llegan enteras en el resumen y la pantalla las pagina en el navegador (`usePaged` de
`components/ui/pager.tsx`: 10 sesiones u 8 filas por página); antes se cortaban en las primeras 30 o 12. Lo mismo
las **Lecturas** (por rol y los más leídos: el motor manda los 60 más leídos) y las **Salidas gigantes** (las 30 más
pesadas).

## Rendimiento (`summary.performance`)

El consumo contra el trabajo hecho: responde «¿en qué gasto y qué conviene cambiar del equipo?». Sale de los mismos
pasos de las sesiones (`source: "sesion"`), sin datos nuevos: `runSteps` lee de `events.jsonl` los `step_started` /
`step_finished` y los eventos `task` (título y si terminó), y a cada paso le pone:

| Campo | Cómo se calcula |
|-------|-----------------|
| `stage` | `tarea` si el paso es de una tarea; sin tarea, `plan` antes de la primera tarea y `cierre` después (cierre y entrega); `general` si la sesión no tuvo tareas. No lee el equipo: sirve igual para software, legal o marketing |
| `rework` | El rol ya había trabajado en esa misma tarea (o en esa etapa, sin tarea): corregir después de una devolución, revisar de nuevo, reintentar o pasar a un respaldo |
| `taskTitle`, `taskDone` | Del evento `task` de la sesión |

`performanceOf` (en `summarize`) arma:

| Campo | Qué es |
|-------|--------|
| `tasks` | Cada tarea: pasos, cuántos fueron retrabajo, tokens, tiempo de IA, errores, herramientas y si terminó (más caras primero) |
| `tasksDone`, `perDone` | Tareas terminadas y lo que cuesta en promedio sacar una: tokens, tiempo y pasos |
| `byStage` | Planificación, tareas, cierre y entrega, sesiones sin tareas: pasos, tokens, tiempo y qué parte del consumo |
| `rework` | Pasos, tokens y tiempo de retrabajo, y qué parte del consumo fueron |
| `byTool`, `byRole` | Pasos, errores (`errorRate`), tiempo promedio por paso, pasos de respaldo (`fallback`: por herramienta, los que hizo como respaldo de otra), retrabajo y tokens por paso (solo de los pasos que informan tokens) |

La pantalla lo muestra en la sección **Rendimiento** (`components/observability/PerformanceSection.tsx`):
indicadores, barra de consumo por etapa, **Tareas más caras** y **Rendimiento por herramienta / por rol**, todas
con paginador. Caso real (wa-banking-channel, 703 pasos): 3,8 M de tokens y 15 min por tarea terminada, 22 % de
retrabajo y OpenCode con 33 % de pasos con error.

### Tendencia por semana y comparación con el período anterior

**¿Funcionan los ahorros?** `trendByWeek` arma una fila por semana: una tarea cuenta en la semana de su último paso;
el retrabajo es la parte de los tokens de los pasos de sesión de esa semana; la **relectura** es leer de nuevo un
archivo que ya se había leído **en la misma sesión** (las lecturas traen su fecha `at` desde `reads.mjs`), así no
depende del período elegido. La tarjeta **¿Funcionan los ahorros?** (`components/observability/trend-parts.tsx`)
muestra tres gráficos chicos (tokens por tarea terminada, retrabajo y relecturas, salidas gigantes). Si todas las
sesiones del período caen en una misma semana (un proyecto que recién empieza), `trend` la arma **por día** y la
tarjeta lo dice; con un solo día lo explica en vez de dibujar un punto solo.

**Comparar:** `observability-fs.ts` resume también el período anterior del mismo largo, con los mismos filtros
(`previousRange` + `headline`: `previous` y `current` en la respuesta). Sin **Todo** no hay con qué comparar
(`previous: null`), y tampoco si el período anterior no tuvo llamadas. Cada indicador muestra cuánto cambió
(`delta`): en % (o ×N si se multiplicó más de diez veces), y en **puntos** para los porcentajes (caché, retrabajo).
Verde o rojo solo donde subir es claramente bueno o malo (caché y tareas terminadas: subir es bueno; tokens por tarea
y retrabajo: subir es malo); tokens, llamadas y créditos quedan neutros, porque dependen de cuánto se trabajó.

No compara el modelo pedido con el que se usó: cada herramienta nombra los modelos distinto (`sonnet` contra
`claude-sonnet-…`) y la comparación daría diferencias falsas.

## Lecturas de archivos (`src/run/reads.mjs`)

Mide cuánto contexto se gasta releyendo: cada lectura de archivo de los agentes sale de la actividad de las sesiones.

| Función | Qué hace |
|---------|----------|
| `classifyActivity(text)` | Si una acción es lectura, búsqueda o edición, y de qué archivo |
| `readsOfRuns(projectRoot, runIds)` | Todas las lecturas de esas sesiones |
| `summarizeReads(items, projectRoot)` | Lecturas, archivos distintos, relecturas, tokens estimados de relectura, por rol y los más releídos |

La tarjeta **Lecturas de archivos** de Observabilidad lo muestra; es la medición del ahorro de tokens (mapa,
memoria, índice de la especificación: ver [06](06-tablero-especificaciones-mcp.md)).

## Salidas gigantes (`bigOutputs`)

Lo que un comando le devuelve al agente queda en su contexto y se reenvía en cada vuelta. `bigOutputs(text)` busca en
el registro de cada llamada las salidas de más de `BIG_OUTPUT_CHARS` (100 KB) y qué comando fue. Es agnóstico: la
salida gigante es una línea enorme del registro, con cualquier herramienta; el comando sale de los campos conocidos
(Codex `item.command`, OpenCode/Kilo `part.state.input.command`, Claude Code el `tool_use` anunciado antes con el mismo
id) o queda como "salida de una herramienta". Va en cada llamada (`bigOutputs`, caché versión 4) y `summarize` la
agrupa por comando (sin rutas), con roles y volumen. La tarjeta **Salidas gigantes** de Observabilidad la muestra.

Caso real: en wa-banking-channel, 95 salidas (80 MB) de la verificación de integración y `mvnw verify` con los logs
completos de Spring y Testcontainers duplicaron el consumo de dev y tester.

## Resumen de proyectos (`src/run/projects-overview.mjs`)

`projectOverview(root, { days })`: consumo por día (`dailyRows`), sesiones, tareas y la sesión que está trabajando
ahora (`workingNow`, desde `events.jsonl`). Lo usan el inicio de opensoma (todos los proyectos) y el del celular. Para el
inicio de opensoma trae además:

| Campo | Qué es |
|-------|--------|
| `attention` | `attentionOf`: sesiones que esperan aprobación, consultas sin responder (de la última semana), sesiones frenadas en los últimos 2 días y avisos `consumption_alert` de tarea o sesión del último día; las más nuevas primero |
| `doneTasks` | Cada tarea terminada con el día de su último paso y lo que consumió: el inicio calcula los tokens por tarea terminada de cada proyecto en el período |
| `daily[].st`, `daily[].rw` | Tokens de pasos de sesión y, de esos, los de retrabajo: el % de retrabajo de cada proyecto con los mismos filtros |

El inicio compara cada número con el período anterior del mismo largo con las mismas filas por día (no hace falta
pedir nada más), y el uso de los planes llega aparte (`agents.mjs planes`: `planUsage` + `exhaustedTools`).

### Una llamada normalizada

```js
{
  id, at, day, source, ref, refLabel, team, role, task,
  tool, model, requestedModel, ok, durationMs, apiDurationMs, fallback,
  tokens: { input, cacheRead, cacheWrite, output, reasoning, total },  // input SIN caché, siempre
  hasTokens,
  costUsd, costKind,          // "real" | "equivalente-api" | "calculado" | "gratis" | null
  credits: [{ unit, amount }],// solicitudes premium, AIU, créditos de Kiro…
  models: [...],              // por modelo, si la herramienta lo detalla
  auth,                       // "plan" | "api" | "local"
  contextPct, lines,          // % de contexto (Kiro), líneas cambiadas (Copilot)
}
```

## Qué informa cada herramienta

Relevado de sus salidas reales (ver las muestras en `test/observability.test.mjs`).

| Herramienta | Tokens | ¿La entrada incluye la caché? | Costo | Créditos | Modelo |
|-------------|--------|-------------------------------|-------|----------|--------|
| Claude Code | sí, por modelo (incluye auxiliares) | no (viene aparte) | USD a precio de lista de la API → `equivalente-api` con el plan, `real` con clave de API | — | sí |
| Codex | sí + razonamiento | **sí** (se separa para no contarla dos veces) | no | — | no |
| Cursor | sí | no | no | — | en `auto` no lo dice |
| OpenCode / Ollama | sí, por vuelta; razonamiento aparte (se suma al total) | no | lo calcula él (`calculado`; 0 = `gratis`) | — | sí |
| Kilo Code, MiMo Code | igual que OpenCode (mismos eventos `step_finish`): toda herramienta del catálogo con `headless.output: "opencode"` se lee con ese lector (`OPENCODE_LIKE`). Antes no tenían lector y sus pasos sumaban cero; `CACHE_VERSION` 5 los vuelve a leer | no | lo calcula él | — | sí |
| Antigravity | sí, del evento final `result.usage` (suma de los pasos); caché leída y pensamiento aparte (el pensamiento se suma al total). Antes sus pasos sumaban cero; `CACHE_VERSION` 6 los vuelve a leer | no | no | — | no |
| GitHub Copilot | sí, por modelo | **sí** | no | solicitudes premium + AIU | sí (también en auto) |
| Kiro | **no** | — | no | créditos de Kiro | no; % de contexto |

Reglas de normalización:

- `tokens.input` es siempre **sin** caché; `total = input + cacheRead + cacheWrite + output (+ reasoning si la
  herramienta lo informa aparte)`.
- Nunca se inventan datos: lo que la herramienta no informa queda en `null` y la pantalla lo dice ("Cursor no informa
  el costo"). La **cobertura** (`summary.coverage`) muestra qué parte de las llamadas tiene tokens, costo y modelo.
- El costo `equivalente-api` de Claude con el plan **no es lo que se paga** (el plan es fijo): se muestra separado del
  costo real.

## Agregar una herramienta

1. `TOOL_CAPABILITIES.<tool>` con `tokens/cache/reasoning/cost/credits/model/planUsage` (`si` | `no` | `parcial`) y
   una `note` en castellano simple.
2. Rama en `extractConsumption` que lea su salida (una línea JSON por evento) y llene el objeto normalizado.
3. `toolFromLog`: reconocer su ejecutable.
4. Prueba con una salida real (sin secretos) en `test/observability.test.mjs`.
5. Si cambia la forma de lo extraído, subí `CACHE_VERSION`.

## Uso de los planes (aparte)

`src/run/usage.mjs` lleva cuánto queda del **cupo de los planes** (Claude: `rate_limit` de su salida; Codex: sus
archivos de sesión; Kiro: créditos) en `~/.opensoma/usage.json`, con avisos al 80 % (`usageWarnings`). Lo muestra
la tarjeta **Uso de los planes** (Observabilidad, Herramientas y el inicio de opensoma).

**Cuándo se termina, al ritmo actual.** `recordUsage` guarda además unas muestras de cada ventana (`samples`: hora y %
usado, solo de la ventana actual, hasta 40). `projectWindow` estima la hora en que llega al 100 %: con el ritmo de la
última cuarta parte de la ventana (`basis: "reciente"`, al menos 10 minutos entre muestras) o, si no alcanza, con el
promedio desde que empezó la ventana (`"ventana"`). `planUsage` la devuelve en cada ventana (`projection`:
`exhaustAt`, `beforeReset`, `perHour`, `soon` = menos de una hora). La tarjeta dice «al ritmo actual (X % por hora) se
termina a las HH:MM, antes de renovarse» (en rojo si falta menos de una hora) o «alcanza hasta que se renueva», y
avisa arriba cuáles se quedan sin uso antes de renovarse. Para Kiro, `projectMonth` dice cuántos créditos se usarían
a fin de mes a este ritmo (sin conocer el tope del plan). Es una estimación: si se deja de trabajar, no se termina.

**Una ventana que se renovó queda sin dato, no en 0 %.** opensoma solo lee el uso cuando un paso corre con esa
herramienta; desde la renovación, la persona pudo usarla por fuera (otra terminal, la web, otro programa) y eso también
consume el plan. Por eso `planUsage` la devuelve con `usedPercent: null` y `renewed: true`, y las pantallas (la
tarjeta del panel, el inicio de opensoma, Herramientas del celular) dicen «se renovó y no hay datos
nuevos desde <la última lectura>» en vez de mostrar 0 %.

## Avisos de consumo raro (`src/run/consumption-alerts.mjs`)

El motor revisa cada paso al terminarlo (`createConsumptionWatch` en `step`, una por sesión) y, si es raro, deja un
evento `consumption_alert` en la sesión:

| `kind` | Cuándo | Dónde se ve |
|--------|--------|-------------|
| `salida_gigante` | Un comando le devolvió más de 100 KB al agente. Una vez por comando en la sesión (sin rutas: el mismo `mvn verify` no vuelve a avisar) | Actividad de la sesión (panel y celular) |
| `tarea_cara` | La tarea ya consumió `FACTOR` (3) veces la mediana de las tareas terminadas del mismo equipo (con al menos 5) | Actividad + aviso de opensoma (escritorio y celular) |
| `sesion_cara` | La sesión ya consumió 3 veces la mediana de las sesiones del mismo equipo (con al menos 3) | Actividad + aviso de opensoma |

Cada aviso sale una sola vez. Lo de siempre (`baselineOf`) sale de la observabilidad del proyecto, sin la sesión
actual, y **solo si su caché ya existe** (`.opensoma/observabilidad.json`): leer todo el historial sin ella frenaría la
sesión. Sin caché solo avisa de las salidas gigantes. Nunca corta la sesión: si algo falla, no avisa. Con las
sesiones reales de wa-banking-channel habría avisado 12 tareas caras de 127 (las mismas que salen arriba en Tareas
más caras), ninguna sesión cara y 33 salidas gigantes en 19 sesiones.
