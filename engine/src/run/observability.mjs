import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { CATALOG } from "../tools/catalog.mjs";

/**
 * Observabilidad del consumo de IA: tokens, costo, créditos y tiempo de cada llamada a una herramienta, en sesiones,
 * chats, chats con roles y el arquitecto.
 *
 * La fuente es el registro de cada paso (output.log: la salida tal cual de la herramienta). Así lo de antes y lo de
 * ahora se mide igual, sin depender de que el motor haya guardado algo aparte. Lo extraído se guarda en caché por
 * archivo (tamaño y fecha) para no volver a leer registros que no cambiaron.
 *
 * Qué informa cada herramienta (relevado de sus salidas reales; ver TOOL_CAPABILITIES):
 *  - Claude Code: tokens (entrada, caché leída y creada, salida, pensamiento), costo en USD por modelo a precio de
 *    lista de la API, modelo real y si trabaja con el plan (login) o con clave de API.
 *  - Codex: tokens (la entrada INCLUYE la caché), razonamiento. Sin costo ni modelo.
 *  - Cursor: tokens (entrada sin caché, caché leída y escrita, salida). Sin costo; en modo auto no dice el modelo.
 *  - OpenCode (y Ollama por OpenCode): tokens por vuelta (la entrada NO incluye la caché; el razonamiento va aparte)
 *    y el costo que calcula con los precios del modelo.
 *  - GitHub Copilot: tokens por modelo (la entrada INCLUYE la caché), solicitudes premium, créditos de IA (AIU),
 *    modelo real (también en auto) y líneas de código cambiadas. Sin costo en USD.
 *  - Kiro: créditos y cuánto del contexto usó. Sin tokens ni modelo.
 */

// 4: cada llamada guarda sus salidas gigantes (bigOutputs)
// 5: Kilo y MiMo (variantes de OpenCode) se leían en cero
const CACHE_VERSION = 6;
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const has = (v) => typeof v === "number" && Number.isFinite(v);

/** Qué se puede y qué no se puede saber de cada herramienta (para mostrarlo tal cual). */
export const TOOL_CAPABILITIES = {
  "claude-code": {
    tokens: "si",
    cache: "si",
    reasoning: "si",
    cost: "si",
    credits: "no",
    model: "si",
    planUsage: "si",
    note: "Informa tokens por modelo (con caché y pensamiento) y cuánto queda del plan (5 horas y semana), que se ve en Uso de los planes.",
  },
  codex: {
    tokens: "si",
    cache: "si",
    reasoning: "si",
    cost: "no",
    credits: "no",
    model: "no",
    planUsage: "si",
    note: "Informa tokens (incluido el razonamiento) y cuánto queda del plan de ChatGPT, pero no el modelo que usó.",
  },
  cursor: {
    tokens: "si",
    cache: "si",
    reasoning: "no",
    cost: "no",
    credits: "no",
    model: "parcial",
    planUsage: "no",
    note: "Informa tokens. En modo auto no dice qué modelo usó. El uso del plan no se puede leer desde la línea de comandos.",
  },
  opencode: {
    tokens: "si",
    cache: "si",
    reasoning: "si",
    cost: "si",
    credits: "no",
    model: "si",
    planUsage: "no",
    note: "Informa tokens y el modelo de cada llamada (también con OpenRouter y sus modelos :free).",
  },
  copilot: {
    tokens: "si",
    cache: "si",
    reasoning: "si",
    cost: "no",
    credits: "si",
    model: "si",
    planUsage: "parcial",
    note: "Informa tokens por modelo, solicitudes premium y créditos de IA (AIU), y el modelo real aunque esté en auto.",
  },
  kiro: {
    tokens: "no",
    cache: "no",
    reasoning: "no",
    cost: "no",
    credits: "si",
    model: "no",
    planUsage: "no",
    note: "Solo informa créditos de Kiro y cuánto del contexto usó. No informa tokens ni modelo.",
  },
  kilocode: {
    tokens: "si",
    cache: "si",
    reasoning: "si",
    cost: "si",
    credits: "no",
    model: "si",
    planUsage: "no",
    note: "Variante de OpenCode: informa tokens y el modelo de cada llamada (también los gratis de Kilo).",
  },
  mimo: {
    tokens: "si",
    cache: "si",
    reasoning: "si",
    cost: "si",
    credits: "no",
    model: "si",
    planUsage: "no",
    note: "Variante de OpenCode: informa tokens y el modelo de cada llamada.",
  },
  antigravity: {
    tokens: "si",
    cache: "si",
    reasoning: "si",
    cost: "no",
    credits: "no",
    model: "no",
    planUsage: "no",
    note: "Informa tokens (con caché y pensamiento) al terminar, pero no el modelo que usó.",
  },
  ollama: {
    tokens: "si",
    cache: "si",
    reasoning: "si",
    cost: "si",
    credits: "no",
    model: "si",
    planUsage: "no",
    note: "Modelos locales a través de OpenCode: informa tokens; corre en tu PC o en la de tu equipo, sin plan.",
  },
};

const jsonLines = (text) => {
  const out = [];
  for (const line of String(text).split(/\r?\n/)) {
    const t = line.trim();
    if (!t.startsWith("{")) continue;
    try {
      out.push(JSON.parse(t));
    } catch {
      /* no es JSON */
    }
  }
  return out;
};

/** Herramienta a partir de la primera línea del registro ("$ <ejecutable> …"). */
export function toolFromLog(text) {
  const first = String(text).split(/\r?\n/, 1)[0].toLowerCase().replace(/\\/g, "/");
  if (!first.startsWith("$")) return null;
  const exe = (first.slice(1).trim().match(/^"([^"]+)"|^(\S+)/) ?? [])[1] ?? (first.slice(1).trim().split(/\s/)[0] || "");
  const name = basename(exe).replace(/\.(cmd|exe|ps1|bat)$/, "");
  if (name === "claude") return "claude-code";
  if (name === "codex") return "codex";
  if (name === "agent" || name === "cursor-agent") return "cursor";
  if (name === "opencode") return /--model\s+ollama\//.test(first) ? "ollama" : "opencode";
  if (name === "kiro-cli" || name === "kiro") return "kiro";
  if (name === "copilot") return "copilot";
  if (name === "kilo" || name === "kilocode") return "kilocode";
  if (name === "mimo") return "mimo";
  return null;
}

/** Herramientas del catálogo que escriben los mismos eventos que OpenCode (Kilo, MiMo): se leen igual. */
const OPENCODE_LIKE = new Set(CATALOG.filter((t) => t.headless?.output === "opencode").map((t) => t.id));

const emptyTokens = () => ({ input: 0, cacheRead: 0, cacheWrite: 0, output: 0, reasoning: 0, total: 0 });

/**
 * Los tokens que usó un paso, leídos de su salida (`output.log`): el total, con la caché adentro, que es la medida
 * pareja entre herramientas. 0 si la herramienta no los informa (Kiro), si el paso no dejó salida o si no se pudo leer.
 * @param {string} tool
 * @param {string} file  el `output.log` del paso
 */
export function tokensOfLog(tool, file) {
  try {
    if (!existsSync(file)) return 0;
    const n = extractConsumption(tool, readFileSync(file, "utf8")).tokens.total;
    return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  } catch {
    return 0;
  }
}

/**
 * Consumo de una llamada a partir de su salida, normalizado:
 *  tokens.input = entrada SIN caché; cacheRead / cacheWrite aparte; reasoning es informativo (en Claude, Codex y
 *  Copilot ya está dentro de output; en OpenCode va aparte y se suma al total).
 * @param {string} tool
 * @param {string} text  la salida completa (output.log)
 */
export function extractConsumption(tool, text) {
  const ev = jsonLines(text);
  const out = {
    tokens: emptyTokens(),
    hasTokens: false,
    costUsd: null,
    costKind: null, // "real" | "equivalente-api" | "calculado" | "gratis"
    credits: [], // { unit, amount }
    models: [], // { model, tokens, costUsd }
    model: null,
    auth: null, // "plan" | "api" | "local" | null
    apiDurationMs: null,
    contextPct: null,
    lines: null,
  };
  const t = out.tokens;

  if (tool === "claude-code") {
    const init = ev.find((e) => e.type === "system" && e.subtype === "init");
    const results = ev.filter((e) => e.type === "result");
    const r = results.at(-1);
    if (init?.apiKeySource) out.auth = init.apiKeySource === "none" ? "plan" : "api";
    if (init?.model) out.model = init.model;
    if (r) {
      const u = r.usage ?? {};
      if (has(u.input_tokens) || has(u.output_tokens)) {
        out.hasTokens = true;
        t.input = num(u.input_tokens);
        t.cacheRead = num(u.cache_read_input_tokens);
        t.cacheWrite = num(u.cache_creation_input_tokens);
        t.output = num(u.output_tokens);
        t.reasoning = num(u.output_tokens_details?.thinking_tokens);
      }
      // Por modelo (incluye los modelos auxiliares, como Haiku para tareas chicas)
      for (const [model, m] of Object.entries(r.modelUsage ?? {})) {
        out.models.push({
          model,
          tokens: { input: num(m.inputTokens), cacheRead: num(m.cacheReadInputTokens), cacheWrite: num(m.cacheCreationInputTokens), output: num(m.outputTokens), reasoning: num(m.thinkingTokens) },
          costUsd: has(m.costUSD) ? m.costUSD : null,
        });
      }
      // Los modelos auxiliares también consumen: el total sale de modelUsage cuando está
      if (out.models.length) {
        out.hasTokens = true;
        Object.assign(t, emptyTokens());
        for (const m of out.models) for (const k of ["input", "cacheRead", "cacheWrite", "output", "reasoning"]) t[k] += m.tokens[k];
      }
      if (has(r.total_cost_usd)) {
        out.costUsd = r.total_cost_usd;
        out.costKind = out.auth === "plan" ? "equivalente-api" : "real";
      }
      if (has(r.duration_api_ms) && r.duration_api_ms > 0) out.apiDurationMs = r.duration_api_ms;
      const main = out.models.slice().sort((a, b) => b.tokens.output - a.tokens.output)[0];
      if (main) out.model = main.model;
    }
    t.total = t.input + t.cacheRead + t.cacheWrite + t.output;
  } else if (tool === "codex") {
    for (const e of ev) {
      if (e.type !== "turn.completed" || !e.usage) continue;
      const u = e.usage;
      out.hasTokens = true;
      const cached = num(u.cached_input_tokens);
      const written = num(u.cache_write_input_tokens);
      // En Codex la entrada incluye lo que vino de la caché
      t.input += Math.max(0, num(u.input_tokens) - cached - written);
      t.cacheRead += cached;
      t.cacheWrite += written;
      t.output += num(u.output_tokens);
      t.reasoning += num(u.reasoning_output_tokens);
    }
    t.total = t.input + t.cacheRead + t.cacheWrite + t.output;
  } else if (tool === "cursor") {
    const init = ev.find((e) => e.type === "system" && e.subtype === "init");
    if (init?.model) out.model = String(init.model).toLowerCase() === "auto" ? "auto" : init.model;
    if (init?.apiKeySource) out.auth = init.apiKeySource === "login" ? "plan" : "api";
    for (const e of ev) {
      if (e.type !== "result" || !e.usage) continue;
      const u = e.usage;
      out.hasTokens = true;
      t.input += num(u.inputTokens);
      t.cacheRead += num(u.cacheReadTokens);
      t.cacheWrite += num(u.cacheWriteTokens);
      t.output += num(u.outputTokens);
      if (has(e.duration_api_ms)) out.apiDurationMs = (out.apiDurationMs ?? 0) + e.duration_api_ms;
    }
    t.total = t.input + t.cacheRead + t.cacheWrite + t.output;
  } else if (tool === "opencode" || tool === "ollama" || OPENCODE_LIKE.has(tool)) {
    let cost = 0;
    let sawCost = false;
    for (const e of ev) {
      const p = e.type === "step_finish" ? e.part : null;
      if (!p?.tokens) continue;
      out.hasTokens = true;
      t.input += num(p.tokens.input);
      t.output += num(p.tokens.output);
      t.reasoning += num(p.tokens.reasoning);
      t.cacheRead += num(p.tokens.cache?.read);
      t.cacheWrite += num(p.tokens.cache?.write);
      if (has(p.cost)) {
        cost += p.cost;
        sawCost = true;
      }
    }
    // En OpenCode el razonamiento va aparte de la salida
    t.total = t.input + t.cacheRead + t.cacheWrite + t.output + t.reasoning;
    if (tool === "ollama") {
      out.costUsd = 0;
      out.costKind = "gratis";
      out.auth = "local";
    } else if (sawCost) {
      out.costUsd = cost;
      out.costKind = cost > 0 ? "calculado" : "gratis";
    }
  } else if (tool === "copilot") {
    const resolved = ev.find((e) => e.type === "session.auto_mode_resolved")?.data?.chosenModel;
    const firstCall = ev.find((e) => e.type === "model.call_start")?.data?.model;
    out.model = resolved ?? firstCall ?? null;
    out.auth = "plan";
    // El último checkpoint tiene el acumulado de la sesión, por modelo
    const cp = ev.filter((e) => e.type === "session.usage_checkpoint").at(-1)?.data;
    for (const pm of cp?.providerModelMetrics ?? []) {
      const u = pm.metrics?.usage ?? {};
      const cacheRead = num(u.cacheReadTokens);
      const cacheWrite = num(u.cacheWriteTokens);
      // En Copilot la entrada incluye la caché (tokenDetails.input es la parte sin caché)
      const input = has(pm.metrics?.tokenDetails?.input?.tokenCount) ? pm.metrics.tokenDetails.input.tokenCount : Math.max(0, num(u.inputTokens) - cacheRead - cacheWrite);
      const mt = { input, cacheRead, cacheWrite, output: num(u.outputTokens), reasoning: num(u.reasoningTokens) };
      out.models.push({ model: pm.modelId, tokens: mt, costUsd: null });
      out.hasTokens = true;
      for (const k of Object.keys(mt)) t[k] += mt[k];
    }
    t.total = t.input + t.cacheRead + t.cacheWrite + t.output;
    const res = ev.filter((e) => e.type === "result").at(-1);
    const premium = has(res?.usage?.premiumRequests) ? res.usage.premiumRequests : has(cp?.totalPremiumRequests) ? cp.totalPremiumRequests : null;
    if (premium !== null) out.credits.push({ unit: "solicitudes premium", amount: premium });
    if (has(cp?.totalNanoAiu)) out.credits.push({ unit: "AIU (créditos de IA de Copilot)", amount: cp.totalNanoAiu / 1e9 });
    if (has(res?.usage?.totalApiDurationMs)) out.apiDurationMs = res.usage.totalApiDurationMs;
    const cc = res?.usage?.codeChanges;
    if (cc) out.lines = { added: num(cc.linesAdded), removed: num(cc.linesRemoved) };
  } else if (tool === "kiro") {
    out.auth = "plan";
    let credits = 0;
    let saw = false;
    let dur = 0;
    for (const e of ev) {
      for (const u of e.data?.meteringUsage ?? []) {
        if (has(u?.value)) {
          credits += u.value;
          saw = true;
        }
      }
      if (has(e.data?.contextUsagePercentage)) out.contextPct = Math.max(out.contextPct ?? 0, e.data.contextUsagePercentage);
      if (e.type === "metadata" && has(e.data?.turnDurationMs)) dur += e.data.turnDurationMs;
    }
    if (saw) out.credits.push({ unit: "créditos de Kiro", amount: credits });
    if (dur) out.apiDurationMs = dur;
  } else if (tool === "antigravity") {
    // El evento final {"event":"result","result":{usage}} trae la suma de los pasos; input_tokens ya viene sin la
    // caché (cache_read_tokens aparte) y el pensamiento va aparte de la salida, como en OpenCode
    const r = ev.filter((e) => e.event === "result").at(-1)?.result;
    const u = r?.usage;
    if (u && (has(u.input_tokens) || has(u.output_tokens))) {
      out.hasTokens = true;
      t.input = num(u.input_tokens);
      t.cacheRead = num(u.cache_read_tokens);
      t.output = num(u.output_tokens);
      t.reasoning = num(u.thinking_tokens);
    }
    if (has(r?.duration_seconds)) out.apiDurationMs = Math.round(r.duration_seconds * 1000);
    t.total = t.input + t.cacheRead + t.cacheWrite + t.output + t.reasoning;
  }
  return out;
}

// ─── Lo que hay en el proyecto ──────────────────────────────────────────────

const readJson = (p) => {
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return null;
  }
};
const dirs = (p) => (existsSync(p) ? readdirSync(p, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name) : []);

/**
 * Datos de cada paso de una sesión (rol, tarea, herramienta, modelo pedido, cuándo, si salió bien), en qué **etapa**
 * fue y si fue **retrabajo**; y las tareas de la sesión (título y si terminó).
 *  - Etapa (sin leer el equipo, sirve para cualquier área): `tarea` si el paso es de una tarea; sin tarea, `plan`
 *    antes de la primera tarea y `cierre` después (cierre y entrega); `general` si la sesión no tuvo tareas.
 *  - Retrabajo: un rol que vuelve a trabajar en la misma tarea (o en la misma etapa sin tarea): correcciones después
 *    de una devolución, revisar de nuevo, reintentos y respaldos de un paso que falló.
 */
function runSteps(runDir) {
  const steps = new Map();
  const tasks = new Map();
  const file = join(runDir, "events.jsonl");
  if (!existsSync(file)) return { steps, tasks };
  for (const line of readFileSync(file, "utf8").split("\n")) {
    if (!line.includes('"step_') && !/"type":\s*"task"/.test(line)) continue;
    let e;
    try {
      e = JSON.parse(line);
    } catch {
      continue;
    }
    if (e.type === "step_started") steps.set(e.step, { role: e.role, task: e.task ?? null, tool: e.tool, model: e.model ?? null, startedAt: e.at, fallback: Boolean(e.fallback) });
    if (e.type === "step_finished") {
      const s = steps.get(e.step) ?? {};
      steps.set(e.step, { ...s, finishedAt: e.at, ok: e.ok, durationMs: e.durationMs ?? null });
    }
    if (e.type === "task" && e.task) {
      const prev = tasks.get(e.task) ?? { title: null, done: false };
      tasks.set(e.task, { title: e.title ?? prev.title, done: prev.done || e.status === "done" });
    }
  }
  const order = [...steps.keys()].sort((a, b) => a - b);
  const firstTask = order.find((n) => steps.get(n).task);
  const seen = new Set();
  for (const n of order) {
    const s = steps.get(n);
    s.stage = s.task ? "tarea" : firstTask === undefined ? "general" : n < firstTask ? "plan" : "cierre";
    const key = `${s.task ?? s.stage}|${s.role}`;
    s.rework = seen.has(key);
    seen.add(key);
  }
  return { steps, tasks };
}

/** Cada llamada registrada en el proyecto: dónde está su registro y de qué es. */
function listCalls(projectRoot) {
  const base = join(projectRoot, ".opensoma");
  const calls = [];
  // Sesiones: .opensoma/runs/<id>/steps/<NNN-etiqueta>/output.log
  for (const runId of dirs(join(base, "runs"))) {
    const runDir = join(base, "runs", runId);
    const state = readJson(join(runDir, "state.json"));
    const { steps: meta, tasks } = runSteps(runDir);
    for (const d of dirs(join(runDir, "steps"))) {
      const log = join(runDir, "steps", d, "output.log");
      if (!existsSync(log)) continue;
      const n = Number(d.split("-")[0]);
      const m = meta.get(n) ?? {};
      calls.push({ log, source: "sesion", ref: runId, refLabel: state?.order ?? runId, team: state?.team ?? null, role: m.role ?? d.replace(/^\d+-/, ""), task: m.task ?? null, tool: m.tool ?? null, requestedModel: m.model ?? null, at: m.finishedAt ?? m.startedAt ?? null, ok: m.ok ?? null, durationMs: m.durationMs ?? null, fallback: m.fallback ?? false, stage: m.stage ?? null, rework: m.rework ?? false, taskTitle: m.task ? (tasks.get(m.task)?.title ?? null) : null, taskDone: m.task ? (tasks.get(m.task)?.done ?? false) : false });
    }
    // Chats con un rol de la sesión (Revisor): .opensoma/runs/<id>/chats/<chat>/.pasos/<NNN>/output.log
    for (const chatId of dirs(join(runDir, "chats"))) {
      const chatDir = join(runDir, "chats", chatId);
      const chat = readJson(join(chatDir, "conversacion.json"));
      for (const p of dirs(join(chatDir, ".pasos"))) {
        const log = join(chatDir, ".pasos", p, "output.log");
        if (existsSync(log)) calls.push({ log, source: "chat-rol", ref: runId, refLabel: `Chat con ${chat?.role ?? "un rol"}`, team: state?.team ?? null, role: chat?.role ?? null, task: null, tool: null, requestedModel: null, at: null, ok: null, durationMs: null });
      }
    }
    // Sugerencias del despachador antes de enviar un pedido: .opensoma/runs/<id>/despachos/<n>/output.log
    for (const d of dirs(join(runDir, "despachos"))) {
      const log = join(runDir, "despachos", d, "output.log");
      if (existsSync(log)) calls.push({ log, source: "despacho", ref: runId, refLabel: state?.order ?? runId, team: state?.team ?? null, role: "despachador", task: null, tool: null, requestedModel: null, at: null, ok: null, durationMs: null });
    }
  }
  // Chats con una herramienta (editor, pantalla Chat, celular): .opensoma/chats/<id>/.pasos/<NNN>/output.log
  for (const chatId of dirs(join(base, "chats"))) {
    const chatDir = join(base, "chats", chatId);
    const chat = readJson(join(chatDir, "conversacion.json"));
    const title = chat?.messages?.find((m) => m.from === "persona")?.text?.slice(0, 80) ?? "Chat";
    for (const p of dirs(join(chatDir, ".pasos"))) {
      const log = join(chatDir, ".pasos", p, "output.log");
      if (existsSync(log)) calls.push({ log, source: "chat", ref: chatId, refLabel: title, role: null, task: null, tool: chat?.tool ?? null, requestedModel: chat?.model ?? null, at: null, ok: null, durationMs: null });
    }
  }
  // Arquitecto: .opensoma/propuestas/<id>/.pasos/<NN>/output.log
  for (const id of dirs(join(base, "propuestas"))) {
    const dir = join(base, "propuestas", id);
    const st = readJson(join(dir, "estado.json"));
    for (const p of dirs(join(dir, ".pasos"))) {
      const log = join(dir, ".pasos", p, "output.log");
      if (existsSync(log)) calls.push({ log, source: "arquitecto", ref: id, refLabel: st?.input?.company?.slice(0, 80) ?? id, role: "arquitecto", task: null, tool: null, requestedModel: st?.input?.model ?? null, at: null, ok: null, durationMs: null });
    }
  }
  return calls;
}

/** Desde qué tamaño una salida de herramienta es "gigante" (todo eso queda en el contexto del agente). */
export const BIG_OUTPUT_CHARS = 100 * 1024;

/**
 * Salidas gigantes de una llamada: comandos o herramientas que le devolvieron al agente más de BIG_OUTPUT_CHARS. Todo
 * eso queda en su contexto y se reenvía en cada vuelta (en wa-banking-channel, 90 verificaciones con logs completos de
 * Spring y Testcontainers, 72 MB, duplicaron el consumo de dev y tester). Vale para cualquier herramienta: la salida
 * gigante es una línea enorme del registro; qué comando fue se saca de los campos conocidos de cada una.
 * @param {string} text  el output.log de la llamada
 * @returns {{ chars: number, label: string }[]}  como mucho 20, las más grandes primero
 */
export function bigOutputs(text) {
  const out = [];
  const names = new Map(); // id de una llamada a herramienta → qué era (Claude Code y Copilot la anuncian antes)
  const short = (s) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, 160);
  for (const line of String(text ?? "").split(/\r?\n/)) {
    const big = line.length > BIG_OUTPUT_CHARS;
    // Solo se parsean las líneas que pueden anunciar una herramienta o traer una salida gigante (los registros pesan MB)
    if (!big && !/"tool_use"|"toolCallId"|"tool_call_id"/.test(line)) continue;
    let ev = null;
    try {
      ev = JSON.parse(line);
    } catch {
      /* línea de texto */
    }
    if (ev && !big) {
      for (const c of ev.message?.content ?? []) if (c?.type === "tool_use") names.set(c.id, short(c.input?.command ?? c.input?.file_path ?? c.input?.pattern ?? c.name));
      continue;
    }
    if (!big) continue;
    const resultId = ev?.message?.content?.find?.((c) => c?.type === "tool_result")?.tool_use_id;
    const label =
      short(ev?.item?.command) || // Codex
      short(ev?.part?.state?.input?.command ?? ev?.part?.state?.title ?? ev?.part?.tool) || // OpenCode, Kilo
      (resultId ? names.get(resultId) : "") || // Claude Code
      short(ev?.tool_name ?? ev?.name ?? ev?.tool?.name) ||
      (ev ? "salida de una herramienta" : short(line.slice(0, 80)));
    out.push({ chars: line.length, label });
  }
  return out.sort((a, b) => b.chars - a.chars).slice(0, 20);
}

/**
 * Todas las llamadas a herramientas de IA del proyecto con su consumo normalizado. Lo extraído se guarda en
 * .opensoma/observabilidad.json por archivo (solo se vuelve a leer lo que cambió).
 * @param {string} projectRoot
 */
export function collectConsumption(projectRoot) {
  const cacheFile = join(projectRoot, ".opensoma", "observabilidad.json");
  const cache = readJson(cacheFile);
  const prev = cache?.version === CACHE_VERSION ? (cache.files ?? {}) : {};
  const next = {};
  let changed = false;
  const entries = [];
  for (const c of listCalls(projectRoot)) {
    const rel = relative(projectRoot, c.log).replace(/\\/g, "/");
    const st = statSync(c.log);
    let hit = prev[rel];
    if (!hit || hit.size !== st.size || hit.mtimeMs !== st.mtimeMs) {
      const text = readFileSync(c.log, "utf8");
      const tool = c.tool ?? toolFromLog(text);
      hit = { size: st.size, mtimeMs: st.mtimeMs, tool, consumo: tool ? extractConsumption(tool, text) : null, big: bigOutputs(text) };
      changed = true;
    }
    next[rel] = hit;
    const tool = c.tool ?? hit.tool;
    if (!tool) continue;
    const consumo = hit.consumo ?? extractConsumption(tool, "");
    const at = c.at ?? new Date(st.mtimeMs).toISOString();
    entries.push({
      ...consumo,
      id: rel,
      at,
      day: localDay(at),
      source: c.source,
      ref: c.ref,
      refLabel: c.refLabel,
      team: c.team ?? null,
      role: c.role,
      task: c.task,
      tool,
      model: consumo.model ?? c.requestedModel ?? null,
      requestedModel: c.requestedModel,
      ok: c.ok,
      durationMs: c.durationMs,
      fallback: c.fallback ?? false,
      stage: c.stage ?? null,
      rework: c.rework ?? false,
      taskTitle: c.taskTitle ?? null,
      taskDone: c.taskDone ?? false,
      bigOutputs: hit.big ?? [],
    });
  }
  if (changed || Object.keys(prev).length !== Object.keys(next).length) {
    try {
      mkdirSync(dirname(cacheFile), { recursive: true });
      writeFileSync(cacheFile, JSON.stringify({ version: CACHE_VERSION, files: next }));
    } catch {
      /* sin caché: se vuelve a leer la próxima vez */
    }
  }
  return entries.sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

/** Día local (AAAA-MM-DD) de una fecha. */
export function localDay(iso) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Resumen para la pantalla: totales, por día, por herramienta, por rol, por modelo, por origen, créditos y cuánto
 * de lo consumido trae cada dato (cobertura).
 * @param {ReturnType<typeof collectConsumption>} entries
 * @param {{ from?: string|null, to?: string|null }} [range]  días AAAA-MM-DD inclusive
 */
export function summarize(entries, { from = null, to = null } = {}) {
  const list = entries.filter((e) => (!from || e.day >= from) && (!to || e.day <= to));
  const sumTokens = (arr) => arr.reduce((a, e) => ({ input: a.input + e.tokens.input, cacheRead: a.cacheRead + e.tokens.cacheRead, cacheWrite: a.cacheWrite + e.tokens.cacheWrite, output: a.output + e.tokens.output, reasoning: a.reasoning + e.tokens.reasoning, total: a.total + e.tokens.total }), emptyTokens());
  const costOf = (arr, kinds) => arr.filter((e) => e.costUsd !== null && kinds.includes(e.costKind)).reduce((a, e) => a + e.costUsd, 0);
  const creditsOf = (arr) => {
    const m = {};
    for (const e of arr) for (const c of e.credits) m[c.unit] = (m[c.unit] ?? 0) + c.amount;
    return Object.entries(m).map(([unit, amount]) => ({ unit, amount }));
  };
  const group = (key) => {
    const m = new Map();
    for (const e of list) {
      const k = key(e) ?? "—";
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(e);
    }
    return [...m.entries()]
      .map(([k, arr]) => ({
        key: k,
        calls: arr.length,
        tokens: sumTokens(arr),
        costReal: costOf(arr, ["real", "calculado"]),
        costEquivalent: costOf(arr, ["equivalente-api"]),
        credits: creditsOf(arr),
        durationMs: arr.reduce((a, e) => a + num(e.durationMs ?? e.apiDurationMs), 0),
        withTokens: arr.filter((e) => e.hasTokens).length,
      }))
      .sort((a, b) => b.tokens.total - a.tokens.total || b.calls - a.calls);
  };
  const days = new Map();
  for (const e of list) {
    if (!days.has(e.day)) days.set(e.day, { day: e.day, tokens: 0, input: 0, cacheRead: 0, cacheWrite: 0, output: 0, costReal: 0, costEquivalent: 0, calls: 0, byTool: {} });
    const d = days.get(e.day);
    d.tokens += e.tokens.total;
    d.input += e.tokens.input;
    d.cacheRead += e.tokens.cacheRead;
    d.cacheWrite += e.tokens.cacheWrite;
    d.output += e.tokens.output;
    d.calls += 1;
    d.byTool[e.tool] = (d.byTool[e.tool] ?? 0) + e.tokens.total;
    if (e.costUsd !== null && (e.costKind === "real" || e.costKind === "calculado")) d.costReal += e.costUsd;
    if (e.costUsd !== null && e.costKind === "equivalente-api") d.costEquivalent += e.costUsd;
  }
  const tokens = sumTokens(list);
  const promptTokens = tokens.input + tokens.cacheRead + tokens.cacheWrite;
  // Salidas gigantes: qué comandos las producen (agrupados sin rutas ni comillas) y en qué roles
  const bigByLabel = new Map();
  let bigCount = 0;
  let bigChars = 0;
  for (const e of list) {
    for (const b of e.bigOutputs ?? []) {
      bigCount++;
      bigChars += b.chars;
      const key = String(b.label).replace(/["'`]/g, "").replace(/[A-Za-z]:\\[^\s]+|(?:\.{0,2}\/)?[\w.-]+(?:\/[\w.-]+)+/g, (m) => m.split(/[\\/]/).pop()).slice(0, 120);
      const g = bigByLabel.get(key) ?? { label: key, count: 0, chars: 0, max: 0, roles: new Set(), calls: new Set() };
      g.count++;
      g.chars += b.chars;
      g.max = Math.max(g.max, b.chars);
      if (e.role) g.roles.add(e.role);
      g.calls.add(e.id);
      bigByLabel.set(key, g);
    }
  }
  const bigOutputsSummary = {
    outputs: bigCount,
    chars: bigChars,
    calls: list.filter((e) => e.bigOutputs?.length).length,
    top: [...bigByLabel.values()]
      .sort((a, b) => b.chars - a.chars)
      // Las 30 más pesadas: la pantalla las muestra con paginador
      .slice(0, 30)
      .map((g) => ({ label: g.label, count: g.count, chars: g.chars, max: g.max, roles: [...g.roles], calls: g.calls.size })),
  };
  return {
    calls: list.length,
    bigOutputs: bigOutputsSummary,
    performance: performanceOf(list, sumTokens),
    tokens,
    cacheHitRate: promptTokens ? tokens.cacheRead / promptTokens : null,
    costReal: costOf(list, ["real", "calculado"]),
    costEquivalent: costOf(list, ["equivalente-api"]),
    credits: creditsOf(list),
    aiTimeMs: list.reduce((a, e) => a + num(e.apiDurationMs ?? e.durationMs), 0),
    coverage: {
      tokens: list.length ? list.filter((e) => e.hasTokens).length / list.length : null,
      cost: list.length ? list.filter((e) => e.costUsd !== null).length / list.length : null,
      model: list.length ? list.filter((e) => e.model && e.model !== "auto").length / list.length : null,
    },
    failed: list.filter((e) => e.ok === false).length,
    byDay: [...days.values()].sort((a, b) => a.day.localeCompare(b.day)),
    byTool: group((e) => e.tool),
    byRole: group((e) => e.role ?? (e.source === "chat" ? "chat" : null)),
    byModel: group((e) => e.model),
    bySource: group((e) => e.source),
    // El proyecto con sus sesiones: cuánto consumió cada una (con sus chats con roles y su despacho) y cada equipo
    bySession: group((e) => (SESSION_SOURCES.includes(e.source) ? e.ref : null))
      .filter((g) => g.key !== "—")
      .map((g) => {
        const own = list.filter((e) => SESSION_SOURCES.includes(e.source) && e.ref === g.key);
        const ats = own.map((e) => String(e.at)).sort();
        const main = own.find((e) => e.source === "sesion") ?? own[0];
        return { ...g, label: main?.refLabel ?? g.key, team: own.find((e) => e.team)?.team ?? null, from: ats[0] ?? null, to: ats.at(-1) ?? null };
      })
      .sort((a, b) => String(b.to).localeCompare(String(a.to))),
    byTeam: group((e) => e.team).filter((g) => g.key !== "—"),
  };
}

/**
 * Rendimiento: el consumo contra lo que se hizo. Solo los pasos de las sesiones (los chats y el arquitecto no son
 * trabajo de una tarea).
 *  - `tasks`: cada tarea con lo que costó (tokens, tiempo, pasos y cuántos fueron retrabajo) y si terminó; `perDone`,
 *    el promedio de las terminadas (lo que cuesta, en general, sacar una tarea).
 *  - `byStage`: planificación, tareas, cierre y entrega (y sesiones sin tareas).
 *  - `rework`: los pasos que repitieron un rol en la misma tarea o etapa, y qué parte del consumo fueron.
 *  - `byTool` / `byRole`: errores, tiempo promedio por paso, pasos hechos como respaldo y tokens por paso.
 */
function performanceOf(list, sumTokens) {
  const steps = list.filter((e) => e.source === "sesion");
  const total = sumTokens(steps).total;
  const timeOf = (arr) => arr.reduce((a, e) => a + num(e.durationMs ?? e.apiDurationMs), 0);
  const tasks = new Map();
  for (const e of steps.filter((x) => x.task)) {
    const k = `${e.ref}|${e.task}`;
    const t = tasks.get(k) ?? { run: e.ref, runLabel: e.refLabel, team: e.team ?? null, task: e.task, title: e.taskTitle ?? null, done: Boolean(e.taskDone), calls: [], tools: new Set() };
    t.calls.push(e);
    t.tools.add(e.tool);
    tasks.set(k, t);
  }
  const taskRows = [...tasks.values()]
    .map((t) => ({
      run: t.run,
      runLabel: t.runLabel,
      team: t.team,
      task: t.task,
      title: t.title,
      done: t.done,
      steps: t.calls.length,
      reworkSteps: t.calls.filter((e) => e.rework).length,
      tokens: sumTokens(t.calls).total,
      durationMs: timeOf(t.calls),
      failed: t.calls.filter((e) => e.ok === false).length,
      tools: [...t.tools],
      lastAt: t.calls.map((e) => String(e.at)).sort().at(-1) ?? null,
    }))
    .sort((a, b) => b.tokens - a.tokens);
  const done = taskRows.filter((t) => t.done);
  const avg = (arr, f) => (arr.length ? arr.reduce((a, x) => a + f(x), 0) / arr.length : null);
  const byStage = ["plan", "tarea", "cierre", "general"]
    .map((k) => {
      const arr = steps.filter((e) => e.stage === k);
      const tokens = sumTokens(arr).total;
      return { key: k, steps: arr.length, tokens, durationMs: timeOf(arr), share: total ? tokens / total : 0 };
    })
    .filter((g) => g.steps);
  const reworkSteps = steps.filter((e) => e.rework);
  const reworkTokens = sumTokens(reworkSteps).total;
  const perf = (key) => {
    const m = new Map();
    for (const e of steps) {
      const k = key(e) ?? "—";
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(e);
    }
    return [...m.entries()]
      .map(([k, arr]) => {
        const timed = arr.filter((e) => num(e.durationMs) > 0);
        const withTokens = arr.filter((e) => e.hasTokens);
        const failed = arr.filter((e) => e.ok === false).length;
        return {
          key: k,
          steps: arr.length,
          failed,
          errorRate: arr.length ? failed / arr.length : 0,
          avgMs: timed.length ? timeOf(timed) / timed.length : null,
          fallback: arr.filter((e) => e.fallback).length,
          rework: arr.filter((e) => e.rework).length,
          tokensPerStep: withTokens.length ? sumTokens(withTokens).total / withTokens.length : null,
          tokens: sumTokens(arr).total,
        };
      })
      .sort((a, b) => b.steps - a.steps);
  };
  return {
    steps: steps.length,
    tasks: taskRows,
    tasksDone: done.length,
    perDone: {
      tokens: avg(done, (t) => t.tokens),
      durationMs: avg(done, (t) => t.durationMs),
      steps: avg(done, (t) => t.steps),
    },
    byStage,
    rework: { steps: reworkSteps.length, tokens: reworkTokens, share: total ? reworkTokens / total : 0, durationMs: timeOf(reworkSteps) },
    byTool: perf((e) => e.tool),
    byRole: perf((e) => e.role),
  };
}

/** Lunes (día local AAAA-MM-DD) de la semana de un día. */
export function weekOf(day) {
  const [y, m, d] = String(day).split("-").map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return localDay(date.toISOString());
}

/**
 * ¿Funcionan los ahorros? Por semana (lunes a domingo): lo que cuesta una tarea terminada, qué parte del consumo fue
 * retrabajo, cuánto se relee y cuántas salidas gigantes hubo. Después de un cambio (el mapa, la memoria, filtrar una
 * verificación) se ve si bajó.
 *  - Una tarea cuenta en la semana de su último paso, con todo lo que consumió en el período.
 *  - Relectura: leer de nuevo un archivo que ya se había leído en la misma sesión (no depende del período elegido).
 * @param {ReturnType<typeof collectConsumption>} entries  ya filtradas (herramientas, equipos, sesiones)
 * `unit: "dia"` agrupa por día en vez de por semana (`trend` lo usa cuando no hay dos semanas con sesiones).
 * @param {{ from?: string|null, to?: string|null, reads?: { run: string, path: string, kind: string, at: string|null }[], unit?: "semana"|"dia" }} [opts]
 */
export function trendByWeek(entries, { from = null, to = null, reads = [], unit = "semana" } = {}) {
  const inRange = (day) => (!from || day >= from) && (!to || day <= to);
  const list = entries.filter((e) => inRange(e.day));
  const weeks = new Map();
  const week = (day) => {
    const k = unit === "dia" ? day : weekOf(day);
    if (!weeks.has(k)) weeks.set(k, { week: k, tokens: 0, steps: 0, stepTokens: 0, reworkTokens: 0, tasksDone: 0, doneTokens: 0, bigOutputs: 0, reads: 0, rereads: 0 });
    return weeks.get(k);
  };
  for (const e of list) {
    const w = week(e.day);
    w.tokens += e.tokens.total;
    w.bigOutputs += e.bigOutputs?.length ?? 0;
    if (e.source !== "sesion") continue;
    w.steps += 1;
    w.stepTokens += e.tokens.total;
    if (e.rework) w.reworkTokens += e.tokens.total;
  }
  const sum = (arr) => arr.reduce((a, e) => a + e.tokens.total, 0);
  for (const t of performanceOf(list, (arr) => ({ total: sum(arr) })).tasks) {
    if (!t.done || !t.lastAt || t.lastAt === "null") continue;
    const w = week(localDay(t.lastAt));
    w.tasksDone += 1;
    w.doneTokens += t.tokens;
  }
  const seen = new Set();
  const ordered = [...reads].filter((r) => r.kind === "read" && r.at).sort((a, b) => String(a.at).localeCompare(String(b.at)));
  for (const r of ordered) {
    const key = `${r.run}|${String(r.path).toLowerCase()}`;
    const again = seen.has(key);
    seen.add(key);
    const day = localDay(r.at);
    if (!inRange(day)) continue;
    const w = week(day);
    w.reads += 1;
    if (again) w.rereads += 1;
  }
  return [...weeks.values()]
    .sort((a, b) => a.week.localeCompare(b.week))
    .map((w) => ({
      week: w.week,
      tokens: w.tokens,
      steps: w.steps,
      tasksDone: w.tasksDone,
      tokensPerDone: w.tasksDone ? w.doneTokens / w.tasksDone : null,
      reworkShare: w.stepTokens ? w.reworkTokens / w.stepTokens : null,
      rereadShare: w.reads ? w.rereads / w.reads : null,
      bigOutputs: w.bigOutputs,
    }));
}

/**
 * La tendencia para la pantalla: por semana; si las sesiones del período caen todas en una misma semana (un proyecto
 * que recién empieza), por día, así igual se ve cómo viene.
 * @returns {{ unit: "semana"|"dia", rows: ReturnType<typeof trendByWeek> }}
 */
export function trend(entries, opts = {}) {
  const weekly = trendByWeek(entries, opts);
  if (weekly.length >= 2) return { unit: "semana", rows: weekly };
  return { unit: "dia", rows: trendByWeek(entries, { ...opts, unit: "dia" }) };
}

/**
 * El período anterior del mismo largo, para comparar («+35 % frente a los 30 días anteriores»). Sin `from` (todo el
 * historial) no hay con qué comparar.
 * @param {string|null} from  AAAA-MM-DD
 * @param {string|null} to    AAAA-MM-DD (sin `to`: hasta hoy)
 */
export function previousRange(from, to, today = localDay(new Date().toISOString())) {
  if (!from) return null;
  const toDate = (s) => {
    const [y, m, d] = s.split("-").map(Number);
    return new Date(y, m - 1, d);
  };
  const end = toDate(to ?? today);
  const start = toDate(from);
  const days = Math.round((end - start) / 86400000) + 1;
  if (days < 1) return null;
  const prevTo = new Date(start);
  prevTo.setDate(prevTo.getDate() - 1);
  const prevFrom = new Date(prevTo);
  prevFrom.setDate(prevFrom.getDate() - (days - 1));
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return { from: iso(prevFrom), to: iso(prevTo), days };
}

/** Los números de arriba de la pantalla, para comparar dos períodos. */
export function headline(summary) {
  const credits = Object.fromEntries(summary.credits.map((c) => [c.unit, c.amount]));
  return {
    calls: summary.calls,
    tokens: summary.tokens.total,
    cacheHitRate: summary.cacheHitRate,
    aiTimeMs: summary.aiTimeMs,
    failed: summary.failed,
    credits,
    tasksDone: summary.performance.tasksDone,
    tokensPerDone: summary.performance.perDone.tokens,
    reworkShare: summary.performance.steps ? summary.performance.rework.share : null,
  };
}

/** Lo que pertenece a una sesión (sus pasos, los chats con sus roles y el despacho de sus pedidos). */
const SESSION_SOURCES = ["sesion", "chat-rol", "despacho"];
