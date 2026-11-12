import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";

/**
 * Uso de los planes (Claude Pro, ChatGPT Plus, Kiro…), según lo que informa cada herramienta en cada paso:
 *  - Claude Code: evento rate_limit_event de stream-json (ventana de 5 horas y semanal, con su renovación)
 *  - Codex:       rate_limits de la sesión (~/.codex/sessions/…/rollout-*.jsonl): 5 horas, semanal y plan
 *  - Kiro:        créditos de cada paso (se suman por mes)
 * Se guarda en ~/.opensoma/usage.json (el plan es del usuario, no de un proyecto).
 */

const FILE = () =>
  join(
    process.env.OPENSOMA_HOME || (process.env.NODE_TEST_CONTEXT ? join(tmpdir(), `opensoma-test-${process.pid}`) : join(homedir(), ".opensoma")),
    "usage.json",
  );

/** Ventana del plan según su duración en minutos (300 = 5 horas, 10080 = semana). */
function windowName(minutes) {
  if (minutes === 300) return "five_hour";
  if (minutes === 10080) return "seven_day";
  return `${minutes}m`;
}

const pct = (v) => (typeof v !== "number" || Number.isNaN(v) ? null : Math.round((v <= 1 ? v * 100 : v) * 10) / 10);
const toMs = (s) => (typeof s === "number" && s > 0 ? (s < 1e12 ? s * 1000 : s) : null);

/**
 * Claude Code stream-json: el último rate_limit_event del paso.
 * @returns {{ windows: Record<string, { usedPercent: number|null, resetsAt: number|null }>, status: string|null } | null}
 */
export function claudeRateLimit(stdout) {
  let info = null;
  for (const line of String(stdout).split(/\r?\n/)) {
    const t = line.trim();
    if (!t.startsWith("{") || !t.includes("rate_limit")) continue;
    try {
      const ev = JSON.parse(t);
      if (ev.type === "rate_limit_event" && ev.rate_limit_info) info = ev.rate_limit_info;
    } catch {
      /* línea cortada */
    }
  }
  if (!info) return null;
  const windows = {};
  for (const [name, w] of Object.entries(info.unifiedWindows ?? {})) {
    if (w) windows[name] = { usedPercent: pct(w.utilization), resetsAt: toMs(w.resetsAt) };
  }
  // Sin el detalle por ventana: la que informó el evento
  if (!Object.keys(windows).length && info.rateLimitType) {
    windows[info.rateLimitType] = { usedPercent: pct(info.utilization), resetsAt: toMs(info.resetsAt) };
  }
  return { windows, status: info.status ?? null };
}

/** rate_limits de un evento token_count de Codex → ventanas y plan. */
export function codexRateLimitsFrom(rateLimits) {
  if (!rateLimits) return null;
  const windows = {};
  for (const key of ["primary", "secondary"]) {
    const w = rateLimits[key];
    if (w && typeof w.window_minutes === "number") windows[windowName(w.window_minutes)] = { usedPercent: pct(w.used_percent), resetsAt: toMs(w.resets_at) };
  }
  return { windows, plan: rateLimits.plan_type ?? null };
}

/**
 * Codex: lee la sesión más reciente (escrita desde `sinceMs`) y devuelve su último rate_limits.
 * @param {number} sinceMs
 * @param {string} [codexHome]
 */
export function codexRateLimits(sinceMs, codexHome = process.env.CODEX_HOME || join(homedir(), ".codex")) {
  const sessions = join(codexHome, "sessions");
  if (!existsSync(sessions)) return null;
  // Carpetas de hoy y de ayer (sessions/AAAA/MM/DD): una sesión puede cruzar la medianoche
  const days = [0, 1].map((d) => {
    const t = new Date(Date.now() - d * 86_400_000);
    return join(sessions, String(t.getFullYear()), String(t.getMonth() + 1).padStart(2, "0"), String(t.getDate()).padStart(2, "0"));
  });
  let newest = null;
  for (const dir of days) {
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir).filter((x) => x.endsWith(".jsonl"))) {
      const m = statSync(join(dir, f)).mtimeMs;
      if (m >= sinceMs - 5_000 && (!newest || m > newest.m)) newest = { path: join(dir, f), m };
    }
  }
  if (!newest) return null;
  let last = null;
  for (const line of readFileSync(newest.path, "utf8").split(/\r?\n/)) {
    if (!line.includes('"rate_limits"')) continue;
    try {
      const ev = JSON.parse(line);
      const rl = ev.payload?.rate_limits ?? ev.rate_limits;
      if (rl) last = rl;
    } catch {
      /* línea cortada */
    }
  }
  return codexRateLimitsFrom(last);
}

function read() {
  try {
    return existsSync(FILE()) ? JSON.parse(readFileSync(FILE(), "utf8")) : {};
  } catch {
    return {};
  }
}

function write(doc) {
  try {
    mkdirSync(dirname(FILE()), { recursive: true });
    writeFileSync(FILE(), `${JSON.stringify(doc, null, 2)}\n`);
  } catch {
    /* el medidor es informativo */
  }
}

/**
 * Guarda lo último que informó una herramienta.
 * @param {string} tool
 * @param {{ windows?: Record<string, { usedPercent: number|null, resetsAt: number|null }>, plan?: string|null, credits?: number|null }} info
 */
export function recordUsage(tool, info, now = Date.now()) {
  if (!info) return;
  const doc = read();
  const prev = doc[tool] ?? {};
  const next = { ...prev, at: new Date(now).toISOString() };
  if (info.plan) next.plan = info.plan;
  if (info.windows && Object.keys(info.windows).length) {
    next.windows = { ...(prev.windows ?? {}), ...info.windows };
    // Muestras de cada ventana (para medir el ritmo y proyectar cuándo se termina): solo las de la ventana actual
    next.samples = { ...(prev.samples ?? {}) };
    for (const [name, w] of Object.entries(info.windows)) {
      if (w.usedPercent === null || w.usedPercent === undefined) continue;
      const same = (prev.samples?.[name] ?? []).filter((x) => x.resetsAt === w.resetsAt);
      next.samples[name] = [...same, { at: now, used: w.usedPercent, resetsAt: w.resetsAt ?? null }].slice(-MAX_SAMPLES);
    }
  }
  if (typeof info.credits === "number" && info.credits > 0) {
    const month = new Date(now).toISOString().slice(0, 7);
    const used = prev.month?.key === month ? prev.month.credits : 0;
    next.month = { key: month, credits: Math.round((used + info.credits) * 100) / 100 };
  }
  doc[tool] = next;
  write(doc);
}

/** Otra cuenta en la herramienta: lo medido era de la anterior (ver accounts.mjs). */
export function forgetUsage(tool) {
  const doc = read();
  if (!(tool in doc)) return;
  delete doc[tool];
  write(doc);
}

/**
 * Uso actual de cada herramienta. Una ventana que ya se renovó queda **sin dato** (`usedPercent: null`, `renewed:
 * true`), no en 0%: opensoma solo se entera del uso cuando un paso corre con esa herramienta, y la persona puede
 * haberla usado por fuera (otra terminal, la web) desde la renovación. `at` dice cuándo fue la última lectura.
 * @returns {Record<string, { plan?: string, at: string, windows: Record<string, { usedPercent: number|null, resetsAt: number|null }>, monthCredits: number|null }>}
 */
export function planUsage(now = Date.now()) {
  const doc = read();
  const month = new Date(now).toISOString().slice(0, 7);
  const out = {};
  for (const [tool, u] of Object.entries(doc)) {
    const windows = {};
    for (const [name, w] of Object.entries(u.windows ?? {})) {
      windows[name] = w.resetsAt && w.resetsAt <= now ? { usedPercent: null, resetsAt: null, renewed: true } : w;
    }
    for (const name of Object.keys(windows)) windows[name] = { ...windows[name], projection: projectWindow(name, windows[name], u.samples?.[name] ?? [], now) };
    const monthCredits = u.month?.key === month ? u.month.credits : null;
    out[tool] = { plan: u.plan ?? null, at: u.at, windows, monthCredits, monthProjection: projectMonth(monthCredits, now) };
  }
  return out;
}

const MAX_SAMPLES = 40;
const MINUTE = 60_000;

/** Duración de una ventana en ms (five_hour, seven_day o «<minutos>m»). */
function windowMs(name) {
  if (name === "five_hour") return 300 * MINUTE;
  if (name === "seven_day") return 10080 * MINUTE;
  const m = /^(\d+)m$/.exec(name);
  return m ? Number(m[1]) * MINUTE : null;
}

/**
 * ¿Cuándo se termina esta ventana al ritmo actual? El ritmo sale de las muestras recientes (el último cuarto de la
 * ventana, al menos 10 minutos entre la primera y la última) o, si no alcanzan, del promedio desde que empezó la
 * ventana. Es una estimación: si se deja de trabajar, no se termina.
 * @returns {{ exhaustAt: number|null, beforeReset: boolean, perHour: number, basis: "reciente"|"ventana", soon: boolean } | null}
 */
export function projectWindow(name, w, samples, now = Date.now()) {
  const len = windowMs(name);
  if (!len || !w || w.usedPercent === null || w.usedPercent === undefined || !w.resetsAt || w.resetsAt <= now) return null;
  if (w.usedPercent >= 100) return { exhaustAt: now, beforeReset: true, perHour: 0, basis: "ventana", soon: true };
  const own = samples.filter((x) => x.resetsAt === w.resetsAt).sort((a, b) => a.at - b.at);
  const last = own.at(-1) ?? null;
  const lastAt = last?.at ?? now;
  let rate = null;
  let basis = "ventana";
  if (own.length >= 2) {
    const recent = own.filter((x) => x.at >= lastAt - len / 4);
    const first = recent[0];
    if (first && lastAt - first.at >= 10 * MINUTE && last.used >= first.used) {
      rate = (last.used - first.used) / (lastAt - first.at);
      basis = "reciente";
    }
  }
  if (rate === null) {
    const elapsed = lastAt - (w.resetsAt - len);
    if (elapsed < 10 * MINUTE || !w.usedPercent) return null;
    rate = w.usedPercent / elapsed;
  }
  const perHour = Math.round(rate * 60 * MINUTE * 10) / 10;
  if (rate <= 0) return { exhaustAt: null, beforeReset: false, perHour: 0, basis, soon: false };
  const exhaustAt = Math.max(now, Math.round(lastAt + (100 - w.usedPercent) / rate));
  // soon: se termina en menos de una hora (la pantalla lo marca en rojo)
  return { exhaustAt, beforeReset: exhaustAt < w.resetsAt, perHour, basis, soon: exhaustAt < w.resetsAt && exhaustAt - now < 60 * MINUTE };
}

/** Créditos del mes (Kiro) al ritmo de lo que va del mes: cuántos se usarían hasta fin de mes. */
export function projectMonth(credits, now = Date.now()) {
  if (!credits) return null;
  const d = new Date(now);
  const start = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  const end = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
  const elapsed = now - start;
  if (elapsed < 24 * 60 * MINUTE) return null;
  return Math.round(((credits * (end - start)) / elapsed) * 10) / 10;
}

/**
 * Avisos antes de arrancar: herramientas que el equipo usa y a las que les queda poco (≥ 80% en alguna ventana).
 * @param {string[]} tools  herramientas que va a usar el equipo
 */
export function usageWarnings(tools, now = Date.now(), threshold = 80) {
  const usage = planUsage(now);
  const label = { five_hour: "5 horas", seven_day: "semana" };
  const out = [];
  for (const tool of tools) {
    for (const [name, w] of Object.entries(usage[tool]?.windows ?? {})) {
      if (w.usedPercent !== null && w.usedPercent >= threshold) {
        const when = w.resetsAt ? ` (se renueva ${new Date(w.resetsAt).toLocaleString("es-AR", { weekday: "short", hourCycle: "h23", hour: "2-digit", minute: "2-digit" })})` : "";
        out.push({ tool, window: name, usedPercent: w.usedPercent, message: `${tool}: ${w.usedPercent}% usado de la ventana de ${label[name] ?? name}${when}` });
      }
    }
  }
  return out;
}
