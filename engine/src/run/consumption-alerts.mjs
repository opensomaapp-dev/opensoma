import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { bigOutputs, collectConsumption, extractConsumption, summarize } from "./observability.mjs";

/**
 * Avisos de consumo raro durante una sesión: el motor los revisa al terminar cada paso y los deja como eventos
 * `consumption_alert` (los muestran la sesión en vivo del panel y el celular, y opensoma avisa). Es agnóstico: compara
 * contra lo que suele gastar el mismo equipo en el mismo proyecto, sin saber de qué área es.
 *  - `salida_gigante`: un comando le devolvió más de 100 KB al agente en este paso (todo eso se paga en cada vuelta).
 *    Una vez por comando en la sesión: si se repite, ya está avisado.
 *  - `tarea_cara`: la tarea ya consumió FACTOR veces lo que suele costar una tarea terminada del equipo.
 *  - `sesion_cara`: la sesión ya consumió FACTOR veces lo que suele gastar una sesión del equipo.
 * Cada aviso sale una sola vez por tarea o sesión. Lo de siempre (la base) sale de la observabilidad del proyecto y
 * solo si su caché ya existe (`.opensoma/observabilidad.json`): sin ella, leer todo el historial frenaría la sesión.
 */
export const FACTOR = 3;
const MIN_TASKS = 5;
const MIN_SESSIONS = 3;

const median = (arr) => {
  const s = [...arr].sort((a, b) => a - b);
  if (!s.length) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * Lo que suele gastar el equipo (mediana de las tareas terminadas y de las sesiones), sin contar la sesión actual, y
 * lo que la sesión actual ya consumió (si se retoma, sigue sumando desde ahí).
 * @param {ReturnType<typeof collectConsumption>} entries
 */
export function baselineOf(entries, { runId, team, beforeStep = Infinity }) {
  const others = entries.filter((e) => e.source === "sesion" && e.ref !== runId && (!team || e.team === team));
  const s = summarize(others);
  const doneTasks = s.performance.tasks.filter((t) => t.done && t.tokens > 0).map((t) => t.tokens);
  const sessions = s.bySession.map((g) => g.tokens.total).filter((n) => n > 0);
  // Lo ya hecho en esta sesión (sin el paso que se está revisando ni los siguientes: esos los suma checkStep)
  const stepOf = (e) => Number(String(e.id).match(/steps[\\/](\d+)-/)?.[1] ?? 0);
  const own = entries.filter((e) => e.source === "sesion" && e.ref === runId && stepOf(e) < beforeStep);
  const taskTokens = {};
  for (const e of own) if (e.task) taskTokens[e.task] = (taskTokens[e.task] ?? 0) + e.tokens.total;
  return {
    task: doneTasks.length >= MIN_TASKS ? median(doneTasks) : null,
    session: sessions.length >= MIN_SESSIONS ? median(sessions) : null,
    tasksSeen: doneTasks.length,
    sessionsSeen: sessions.length,
    sessionTokens: own.reduce((a, e) => a + e.tokens.total, 0),
    taskTokens,
  };
}

const M = (n) => new Intl.NumberFormat("es-AR", { notation: "compact", maximumFractionDigits: 1 }).format(n);
const KB = (c) => (c >= 1024 * 1024 ? `${(c / 1024 / 1024).toFixed(1)} MB` : `${Math.round(c / 1024)} KB`);

/**
 * Revisa un paso terminado. Puro (para probarlo): recibe la base, lo ya avisado y el consumo del paso, y devuelve los
 * avisos nuevos (y actualiza lo acumulado).
 * @param {{ task: number|null, session: number|null, sessionTokens: number, taskTokens: Record<string, number> }} base
 * @param {Set<string>} sent
 * @param {{ step: number, role: string, task: string|null, tool: string, tokens: number, big: { label: string, chars: number }[] }} s
 */
export function checkStep(base, sent, s) {
  const out = [];
  base.sessionTokens += s.tokens;
  if (s.task) base.taskTokens[s.task] = (base.taskTokens[s.task] ?? 0) + s.tokens;
  // Una vez por comando en la sesión (sin rutas): el mismo `mvn verify` que se repite en cada tarea no avisa de nuevo
  const cmdKey = (label) => "big:" + String(label).replace(/["'`]/g, "").replace(/[A-Za-z]:\\[^\s]+|(?:\.{0,2}\/)?[\w.-]+(?:\/[\w.-]+)+/g, "").slice(0, 80);
  const big = s.big.filter((b) => !sent.has(cmdKey(b.label)));
  for (const b of big) sent.add(cmdKey(b.label));
  if (big.length) {
    const chars = big.reduce((a, b) => a + b.chars, 0);
    const top = [...big].sort((a, b) => b.chars - a.chars)[0];
    out.push({
      kind: "salida_gigante",
      step: s.step,
      role: s.role,
      task: s.task,
      tool: s.tool,
      count: big.length,
      chars,
      label: String(top.label).slice(0, 160),
      text: `${big.length === 1 ? "Un comando le devolvió" : `${big.length} comandos le devolvieron`} ${KB(chars)} a ${s.role} (${String(top.label).slice(0, 80)}): todo eso queda en su contexto y se paga en cada vuelta. Conviene que el comando muestre solo el resumen y los errores.`,
    });
  }
  const taskNow = s.task ? base.taskTokens[s.task] : 0;
  if (s.task && base.task && taskNow >= FACTOR * base.task && !sent.has(`tarea:${s.task}`)) {
    sent.add(`tarea:${s.task}`);
    out.push({
      kind: "tarea_cara",
      step: s.step,
      role: s.role,
      task: s.task,
      tool: s.tool,
      tokens: taskNow,
      usual: base.task,
      factor: Math.round((taskNow / base.task) * 10) / 10,
      text: `${s.task} ya consumió ${M(taskNow)} tokens: ${Math.round(taskNow / base.task)} veces lo que suele costar una tarea de este equipo (${M(base.task)}). Mirá si se repite una corrección o una verificación que falla.`,
    });
  }
  if (base.session && base.sessionTokens >= FACTOR * base.session && !sent.has("sesion")) {
    sent.add("sesion");
    out.push({
      kind: "sesion_cara",
      step: s.step,
      role: s.role,
      task: s.task,
      tool: s.tool,
      tokens: base.sessionTokens,
      usual: base.session,
      factor: Math.round((base.sessionTokens / base.session) * 10) / 10,
      text: `La sesión ya consumió ${M(base.sessionTokens)} tokens: ${Math.round(base.sessionTokens / base.session)} veces lo que suele gastar una sesión de este equipo (${M(base.session)}).`,
    });
  }
  return out;
}

/**
 * Vigilante de una sesión: la base se calcula la primera vez que hace falta (y solo con la caché de la observabilidad
 * ya armada). Nunca corta la sesión: si algo falla, no avisa y listo.
 */
export function createConsumptionWatch(projectRoot, { runId, team }) {
  let base = null;
  const sent = new Set();
  const load = (step) => {
    if (base) return base;
    base = { task: null, session: null, sessionTokens: 0, taskTokens: {} };
    try {
      if (existsSync(join(projectRoot, ".opensoma", "observabilidad.json"))) base = baselineOf(collectConsumption(projectRoot), { runId, team, beforeStep: step });
    } catch {
      /* sin base: solo avisa de las salidas gigantes */
    }
    return base;
  };
  return {
    /** Después de un paso: los avisos nuevos (vacío casi siempre). */
    afterStep({ step, role, task, tool, logFile }) {
      try {
        const b = load(step);
        const text = existsSync(logFile) ? readFileSync(logFile, "utf8") : "";
        const c = extractConsumption(tool, text);
        return checkStep(b, sent, { step, role, task: task ?? null, tool, tokens: c.tokens?.total ?? 0, big: bigOutputs(text) });
      } catch {
        return [];
      }
    },
  };
}
