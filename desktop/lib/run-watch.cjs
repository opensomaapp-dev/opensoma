const fs = require("node:fs");
const path = require("node:path");
const { tr, locale } = require("./i18n.cjs");

/**
 * Vigila las corridas del proyecto abierto (.opensoma/runs/<id>/events.jsonl) y decide qué avisar en el escritorio:
 * lo que necesita a una persona o lo que terminó. Cada aviso sale una sola vez.
 */

// Un paso sin novedades este tiempo puede estar trabado (el panel usa el mismo umbral)
const QUIET_MS = 10 * 60 * 1000;
// Corridas que se miran: las tocadas en las últimas 24 h (las viejas no avisan nada al abrir el proyecto)
const RECENT_MS = 24 * 60 * 60 * 1000;

// En el idioma de opensoma (lib/i18n.cjs): se traduce al armar cada aviso
const RUN_END = {
  done: () => tr("Sesión terminada"),
  failed: () => tr("La sesión falló"),
  blocked: () => tr("La sesión se bloqueó"),
  stopped: () => tr("Sesión detenida"),
};

const clock = (ms) => new Date(ms).toLocaleTimeString(locale() === "en" ? "en-US" : "es-AR", { hourCycle: "h23", hour: "2-digit", minute: "2-digit" });
const next = (e, otherwise) => (e.next ? tr("Sigue con {next}.", { next: e.next }) : otherwise);

/**
 * Avisos que salen de los eventos nuevos de una corrida.
 * @param {string} runId
 * @param {object[]} events  eventos nuevos (en orden)
 * @returns {{ key: string, title: string, body: string, runId: string }[]}
 */
function noticesFor(runId, events) {
  const out = [];
  for (const e of events) {
    if (e.type === "person_question")
      out.push({ key: `${runId}:consulta:${e.id}`, title: tr("{from} te hace una consulta", { from: e.from }), body: String(e.text || "").slice(0, 240), question: e.id });
    // Un pedido a otra oficina atado a una consulta de esta sesión: que quedó en espera de un frente, y que llegó
    else if (e.type === "office_waiting")
      out.push({ key: `${runId}:espera:${e.request}:${e.front ?? ""}`, title: tr("{pc} todavía no lo tiene: {role} sigue esperando", { pc: e.from || tr("Otra oficina"), role: e.role || tr("el equipo") }), body: String(e.text || "").slice(0, 240) });
    else if (e.type === "office_answer")
      out.push({ key: `${runId}:entrega:${e.request}`, title: tr("{pc} entregó lo que necesitaba {role}", { pc: e.from || tr("Otra oficina"), role: e.role || tr("el equipo") }), body: String(e.text || "").slice(0, 240) });
    else if (e.type === "gate") out.push({ key: `${runId}:gate:${e.key}`, title: tr("Aprobación pendiente"), body: e.message || tr("El equipo espera tu aprobación para seguir.") });
    else if (e.type === "run_status" && RUN_END[e.status]) out.push({ key: `${runId}:end:${e.status}:${e.at}`, title: RUN_END[e.status](), body: e.reason || "" });
    else if (e.type === "tool_no_session")
      out.push({ key: `${runId}:nosession:${e.tool}`, title: tr("{tool}: sin sesión iniciada", { tool: e.tool }), body: [e.hint && e.hint.replace(/\.?\s*$/, "."), next(e, tr("La sesión espera."))].filter(Boolean).join(" ") });
    else if (e.type === "tool_idle")
      out.push({ key: `${runId}:idle:${e.at}`, title: tr("{tool} se colgó", { tool: e.tool }), body: `${tr("{minutes} min sin actividad en {role}: se cortó.", { minutes: e.minutes, role: e.role })} ${next(e, tr("Se reintenta."))}` });
    else if (e.type === "consumption_alert" && e.kind !== "salida_gigante")
      out.push({ key: `${runId}:consumo:${e.kind}:${e.task ?? ""}`, title: e.kind === "tarea_cara" ? tr("{task}: consumo muy alto", { task: e.task }) : tr("Sesión con consumo muy alto"), body: String(e.text || "").slice(0, 240) });
    else if (e.type === "waiting_limit")
      out.push({ key: `${runId}:limit:${e.until}`, title: tr("Sin uso en las herramientas"), body: tr("El equipo sigue solo a las {time}.", { time: clock(e.until) }) });
  }
  return out.map((n) => ({ ...n, runId }));
}

/** Pasos abiertos (empezados y no terminados) con la hora de su último evento. */
function openSteps(events) {
  const m = new Map();
  for (const e of events) {
    const at = Date.parse(e.at);
    if (e.type === "step_started") m.set(e.step, { step: e.step, role: e.role, task: e.task, last: at, human: false });
    else if (e.type === "step_finished") m.delete(e.step);
    else if (e.step !== undefined && m.has(e.step)) {
      const s = m.get(e.step);
      s.last = at;
      if (e.type === "step_handoff") s.human = true;
      if (e.type === "step_returned") s.human = false;
    }
  }
  return [...m.values()];
}

/** Pasos que llevan QUIET_MS sin novedades (los que están en manos de una persona no cuentan). */
function quietNotices(runId, events, now) {
  return openSteps(events)
    .filter((s) => !s.human && now - s.last >= QUIET_MS)
    .map((s) => ({
      key: `${runId}:quiet:${s.step}:${s.last}`,
      runId,
      title: tr("{role}: sin novedades hace {minutes} min", { role: s.role, minutes: Math.round((now - s.last) / 60000) }),
      body: `${s.task ? `${s.task}. ` : ""}${tr("Puede estar trabado: mirá la sesión, tomá el control o detenela.")}`,
    }));
}

/**
 * Vigilante para un proyecto. `tick()` lee lo nuevo y devuelve los avisos que todavía no salieron.
 * La primera lectura de cada corrida no avisa lo que ya había pasado (solo lo que pase desde ahora).
 */
function createRunWatch(projectRoot, { now = () => Date.now() } = {}) {
  const runsDir = path.join(projectRoot, ".opensoma", "runs");
  const runs = new Map(); // id → { offset, events, primed }
  const sent = new Set();

  function read(id) {
    const file = path.join(runsDir, id, "events.jsonl");
    let st;
    try {
      st = fs.statSync(file);
    } catch {
      return null;
    }
    const r = runs.get(id) ?? { offset: 0, events: [], primed: false, rest: "" };
    runs.set(id, r);
    if (st.size < r.offset) Object.assign(r, { offset: 0, events: [], rest: "" });
    if (st.size === r.offset) return { r, fresh: [] };
    const fd = fs.openSync(file, "r");
    const buf = Buffer.alloc(st.size - r.offset);
    fs.readSync(fd, buf, 0, buf.length, r.offset);
    fs.closeSync(fd);
    r.offset = st.size;
    const lines = (r.rest + buf.toString("utf8")).split("\n");
    r.rest = lines.pop();
    const fresh = [];
    for (const l of lines) {
      try {
        fresh.push(JSON.parse(l));
      } catch {
        /* línea a medio escribir o rota */
      }
    }
    r.events.push(...fresh);
    return { r, fresh };
  }

  function tick() {
    if (!fs.existsSync(runsDir)) return [];
    const out = [];
    for (const id of fs.readdirSync(runsDir)) {
      const file = path.join(runsDir, id, "events.jsonl");
      let mtime;
      try {
        mtime = fs.statSync(file).mtimeMs;
      } catch {
        continue;
      }
      if (!runs.has(id) && now() - mtime > RECENT_MS) continue;
      const got = read(id);
      if (!got) continue;
      const { r, fresh } = got;
      const candidates = [...(r.primed ? noticesFor(id, fresh) : []), ...quietNotices(id, r.events, now())];
      if (!r.primed) {
        // Lo de antes de abrir opensoma no se avisa (pero un paso trabado sí)
        for (const n of noticesFor(id, fresh)) sent.add(n.key);
        r.primed = true;
      }
      for (const n of candidates) {
        if (sent.has(n.key)) continue;
        sent.add(n.key);
        out.push(n);
      }
    }
    return out;
  }

  return { tick };
}

module.exports = { QUIET_MS, createRunWatch, noticesFor, openSteps, quietNotices };
