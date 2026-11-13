# 10 · Observability of AI usage

Module: [`src/run/observability.mjs`](../../../engine/src/run/observability.mjs). Screen: the panel's **Observabilidad**
(Observability; `components/observability/ObservabilityPage.tsx`) and the usage card on **Inicio** (Home).

## Data source

The source is the **log of each call** (`output.log`: command + the tool's output as is). That way old and new are
measured the same, without depending on the engine having saved something separately.

| Origin (`source`) | Where the logs are |
|-------------------|---------------------------|
| `sesion` (session) | `.opensoma/runs/<id>/steps/NNN-<role>/output.log` (+ `events.jsonl` and `state.json` for role, task, team, requested model, duration, fallback) |
| `chat-rol` (role chat) | `.opensoma/runs/<id>/chats/<chat>/.pasos/NNN/output.log` (chat with a session's role) |
| `chat` | `.opensoma/chats/<id>/.pasos/NNN/output.log` (direct chat with a tool) |
| `despacho` (dispatch) | `.opensoma/runs/<id>/despachos/<n>/output.log` (suggestion of whose turn a request is, before sending it) |
| `arquitecto` (architect) | `.opensoma/propuestas/<id>/.pasos/NNN/output.log` (Build with AI; `estado.json` gives the requested model) |

What is extracted is cached per file (size + date) in `.opensoma/observabilidad.json` (`CACHE_VERSION`: bump it if the
extraction changes, so everything is recomputed).

## The module's API

| Function | What it does |
|---------|----------|
| `toolFromLog(text)` | Which tool ran, from the log's `$ <command>` line |
| `extractConsumption(tool, text)` | Normalizes **one** call's output |
| `collectConsumption(projectRoot)` | All the project's calls (newest first), with cache |
| `summarize(entries, { from, to })` | Totals, per day, per tool, per role, per model, per origin; coverage and % of cache; `performance` (below) |
| `TOOL_CAPABILITIES` | What can and cannot be known about each tool (shown as is) |
| `trend(entries, { from, to, reads })`, `trendByWeek` | Per week (Monday to Sunday; per day if everything falls in one week): tokens per finished task, % of rework, % of rereads and giant outputs |
| `previousRange(from, to)`, `headline(summary)` | The previous period of the same length and the numbers at the top of the screen, to compare |
| `weekOf(day)` | Monday of a day's week |
| `localDay(iso)` | A date's local day `YYYY-MM-DD` |

In the panel (`panel/src/lib/fs/observability-fs.ts`) the calls are paged on the server: `?pagina=N` (25 at a time)
returns `page`, `pages` and `pageSize`; without `pagina` they all come (a session's usage detail uses them). The **Por
sesión**, **Por equipo**, **Por rol** and **Por modelo** tables (per session, team, role, model) arrive whole in the
summary and the screen pages them in the browser (`usePaged` from `components/ui/pager.tsx`: 10 sessions or 8 rows per
page); before they were cut to the first 30 or 12. The same for the **Lecturas** (Reads; per role and the most read:
the engine sends the 60 most read) and the **Salidas gigantes** (Giant outputs; the 30 heaviest).

## Performance (`summary.performance`)

Usage against the work done: it answers «what do I spend on and what is worth changing in the team?». It comes from the
same session steps (`source: "sesion"`), without new data: `runSteps` reads from `events.jsonl` the `step_started` /
`step_finished` and the `task` events (title and whether it finished), and sets on each step:

| Field | How it is computed |
|-------|-----------------|
| `stage` | `tarea` (task) if the step belongs to a task; without a task, `plan` before the first task and `cierre` (closing) after (closing and delivery); `general` if the session had no tasks. It does not read the team: it works the same for software, legal or marketing |
| `rework` | The role had already worked on that same task (or on that stage, without a task): fix after a send-back, review again, retry or move to a fallback |
| `taskTitle`, `taskDone` | From the session's `task` event |

`performanceOf` (in `summarize`) builds:

| Field | What it is |
|-------|--------|
| `tasks` | Each task: steps, how many were rework, tokens, AI time, errors, tools and whether it finished (most expensive first) |
| `tasksDone`, `perDone` | Finished tasks and what it costs on average to get one out: tokens, time and steps |
| `byStage` | Planning, tasks, closing and delivery, sessions without tasks: steps, tokens, time and what share of the usage |
| `rework` | Rework steps, tokens and time, and what share of the usage they were |
| `byTool`, `byRole` | Steps, errors (`errorRate`), average time per step, fallback steps (`fallback`: per tool, the ones it did as another's fallback), rework and tokens per step (only from the steps that report tokens) |

The screen shows it in the **Rendimiento** (Performance) section (`components/observability/PerformanceSection.tsx`):
indicators, usage bar per stage, **Tareas más caras** (Most expensive tasks) and **Rendimiento por herramienta / por
rol** (Performance per tool / per role), all with a pager. A real case (wa-banking-channel, 703 steps): 3.8 M tokens and
15 min per finished task, 22 % rework and OpenCode with 33 % of steps with errors.

### Weekly trend and comparison with the previous period

**¿Funcionan los ahorros?** (Do the savings work?) `trendByWeek` builds one row per week: a task counts in the week of
its last step; the rework is the share of the tokens of that week's session steps; the **reread** is reading again a
file that had already been read **in the same session** (the reads bring their date `at` from `reads.mjs`), so it does
not depend on the chosen period. The **¿Funcionan los ahorros?** card (`components/observability/trend-parts.tsx`)
shows three small charts (tokens per finished task, rework and rereads, giant outputs). If all the period's sessions
fall in the same week (a project that is just starting), `trend` builds it **per day** and the card says so; with a
single day it explains it instead of drawing a lone point.

**Compare:** `observability-fs.ts` also summarizes the previous period of the same length, with the same filters
(`previousRange` + `headline`: `previous` and `current` in the answer). With **Todo** (All) there is nothing to compare
with (`previous: null`), nor if the previous period had no calls. Each indicator shows how much it changed (`delta`): in
% (or ×N if it multiplied more than ten times), and in **points** for the percentages (cache, rework). Green or red
only where going up is clearly good or bad (cache and finished tasks: going up is good; tokens per task and rework:
going up is bad); tokens, calls and credits stay neutral, because they depend on how much was worked.

It does not compare the requested model with the one used: each tool names models differently (`sonnet` versus
`claude-sonnet-…`) and the comparison would give false differences.

## File reads (`src/run/reads.mjs`)

It measures how much context is spent rereading: each file read by the agents comes from the sessions' activity.

| Function | What it does |
|---------|----------|
| `classifyActivity(text)` | Whether an action is a read, a search or an edit, and of which file |
| `readsOfRuns(projectRoot, runIds)` | All those sessions' reads |
| `summarizeReads(items, projectRoot)` | Reads, distinct files, rereads, estimated reread tokens, per role and the most reread |

Observability's **Lecturas de archivos** (File reads) card shows it; it is the measurement of the token saving (map,
memory, specification index: see [06](06-board-specs-mcp.md)).

## Giant outputs (`bigOutputs`)

What a command returns to the agent stays in its context and is resent on every turn. `bigOutputs(text)` looks in each
call's log for outputs of more than `BIG_OUTPUT_CHARS` (100 KB) and which command it was. It is agnostic: the giant
output is a huge line in the log, with any tool; the command comes from the known fields (Codex `item.command`,
OpenCode/Kilo `part.state.input.command`, Claude Code the `tool_use` announced before with the same id) or stays as "a
tool's output". It goes in each call (`bigOutputs`, cache version 4) and `summarize` groups it by command (without
paths), with roles and volume. Observability's **Salidas gigantes** (Giant outputs) card shows it.

A real case: in wa-banking-channel, 95 outputs (80 MB) of the integration verification and `mvnw verify` with Spring's
and Testcontainers' full logs doubled the dev's and the tester's usage.

## Projects summary (`src/run/projects-overview.mjs`)

`projectOverview(root, { days })`: usage per day (`dailyRows`), sessions, tasks and the session that is working now
(`workingNow`, from `events.jsonl`). opensoma's home (all the projects) and the phone's use it. For opensoma's home it also
brings:

| Field | What it is |
|-------|--------|
| `attention` | `attentionOf`: sessions waiting for approval, unanswered questions (from the last week), sessions halted in the last 2 days and task or session `consumption_alert` notices from the last day; the newest first |
| `doneTasks` | Each finished task with its last step's day and what it consumed: the home computes each project's tokens per finished task in the period |
| `daily[].st`, `daily[].rw` | Session step tokens and, of those, the rework ones: each project's % of rework with the same filters |

The home compares each number with the previous period of the same length with the same rows per day (nothing else
has to be asked for), and the plan usage arrives separately (`agents.mjs planes`: `planUsage` + `exhaustedTools`).

### A normalized call

```js
{
  id, at, day, source, ref, refLabel, team, role, task,
  tool, model, requestedModel, ok, durationMs, apiDurationMs, fallback,
  tokens: { input, cacheRead, cacheWrite, output, reasoning, total },  // input WITHOUT cache, always
  hasTokens,
  costUsd, costKind,          // "real" | "equivalente-api" | "calculado" | "gratis" | null
  credits: [{ unit, amount }],// premium requests, AIU, Kiro credits…
  models: [...],              // per model, if the tool details it
  auth,                       // "plan" | "api" | "local"
  contextPct, lines,          // % of context (Kiro), changed lines (Copilot)
}
```

## What each tool reports

Surveyed from their real outputs (see the samples in `test/observability.test.mjs`).

| Tool | Tokens | Does the input include the cache? | Cost | Credits | Model |
|-------------|--------|-------------------------------|-------|----------|--------|
| Claude Code | yes, per model (includes auxiliaries) | no (it comes separately) | USD at the API's list price → `equivalente-api` with the plan, `real` with an API key | — | yes |
| Codex | yes + reasoning | **yes** (it is separated so as not to count it twice) | no | — | no |
| Cursor | yes | no | no | — | in `auto` it does not say |
| OpenCode / Ollama | yes, per turn; reasoning separately (added to the total) | no | it computes it (`calculado`; 0 = `gratis`) | — | yes |
| Kilo Code, MiMo Code | same as OpenCode (same `step_finish` events): every catalog tool with `headless.output: "opencode"` is read with that reader (`OPENCODE_LIKE`). Before they had no reader and their steps added up to zero; `CACHE_VERSION` 5 reads them again | no | it computes it | — | yes |
| Antigravity | yes, from the final `result.usage` event (sum of the steps); cache read and thinking separately (thinking is added to the total). Before its steps added up to zero; `CACHE_VERSION` 6 reads them again | no | no | — | no |
| GitHub Copilot | yes, per model | **yes** | no | premium requests + AIU | yes (also in auto) |
| Kiro | **no** | — | no | Kiro credits | no; % of context |

Normalization rules:

- `tokens.input` is always **without** cache; `total = input + cacheRead + cacheWrite + output (+ reasoning if the tool
  reports it separately)`.
- Data is never invented: what the tool does not report stays `null` and the screen says so ("Cursor no informa el
  costo", Cursor does not report the cost). The **coverage** (`summary.coverage`) shows what share of the calls has
  tokens, cost and model.
- Claude's `equivalente-api` cost with the plan **is not what is paid** (the plan is fixed): it is shown separately
  from the real cost.

## Add a tool

1. `TOOL_CAPABILITIES.<tool>` with `tokens/cache/reasoning/cost/credits/model/planUsage` (`si` | `no` | `parcial`) and a
   `note` in simple Spanish.
2. A branch in `extractConsumption` that reads its output (one JSON line per event) and fills the normalized object.
3. `toolFromLog`: recognize its executable.
4. A test with a real output (without secrets) in `test/observability.test.mjs`.
5. If the shape of what is extracted changes, bump `CACHE_VERSION`.

## Plan usage (separately)

`src/run/usage.mjs` keeps how much of the **plans' quota** is left (Claude: `rate_limit` from its output; Codex: its
session files; Kiro: credits) in `~/.opensoma/usage.json`, with warnings at 80 % (`usageWarnings`). The **Uso de los
planes** (Plan usage) card shows it (Observability, Tools and opensoma's home).

**When it runs out, at the current pace.** `recordUsage` also keeps some samples of each window (`samples`: time and %
used, only of the current window, up to 40). `projectWindow` estimates the time it reaches 100 %: with the pace of the
window's last quarter (`basis: "reciente"`, at least 10 minutes between samples) or, if that is not enough, with the
average since the window started (`"ventana"`). `planUsage` returns it in each window (`projection`: `exhaustAt`,
`beforeReset`, `perHour`, `soon` = less than an hour). The card says «at the current pace (X % per hour) it runs out at
HH:MM, before renewing» (in red if less than an hour is left) or «it lasts until it renews», and warns at the top which
ones run out of usage before renewing. For Kiro, `projectMonth` says how many credits would be used at month's end at
this pace (without knowing the plan's cap). It is an estimate: if work stops, it does not run out.

**A window that renewed stays without data, not at 0 %.** opensoma only reads the usage when a step runs with that
tool; since the renewal, the person may have used it outside (another terminal, the web, another program) and that also
consumes the plan. That is why `planUsage` returns it with `usedPercent: null` and `renewed: true`, and the screens (the
panel's card, opensoma's home, the phone's Tools) say «se renovó y no hay datos nuevos desde <the last reading>» (it
renewed and there is no new data since…) instead of showing 0 %.

## Odd usage notices (`src/run/consumption-alerts.mjs`)

The engine checks each step when it finishes (`createConsumptionWatch` in `step`, one per session) and, if it is odd,
leaves a `consumption_alert` event in the session:

| `kind` | When | Where it is seen |
|--------|--------|-------------|
| `salida_gigante` (giant output) | A command returned more than 100 KB to the agent. Once per command in the session (without paths: the same `mvn verify` does not notify again) | Session activity (panel and phone) |
| `tarea_cara` (expensive task) | The task already consumed `FACTOR` (3) times the median of the same team's finished tasks (with at least 5) | Activity + opensoma notice (desktop and phone) |
| `sesion_cara` (expensive session) | The session already consumed 3 times the median of the same team's sessions (with at least 3) | Activity + opensoma notice |

Each notice goes out only once. The usual (`baselineOf`) comes from the project's observability, without the current
session, and **only if its cache already exists** (`.opensoma/observabilidad.json`): reading the whole history without
it would slow the session down. Without a cache it only warns about giant outputs. It never cuts the session: if
something fails, it does not warn. With wa-banking-channel's real sessions it would have warned of 12 expensive tasks
out of 127 (the same ones that come out on top in Most expensive tasks), no expensive session and 33 giant outputs in
19 sessions.
