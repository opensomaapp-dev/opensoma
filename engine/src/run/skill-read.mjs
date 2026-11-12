/**
 * ¿Qué skills abrió de verdad el agente en un paso? Se mira solo lo que el agente HIZO con sus herramientas
 * (leer un archivo, correr un comando, invocar la herramienta Skill), nunca el texto que escribió ni lo que le
 * devolvieron: si lista la carpeta de skills o un SKILL.md nombra a otra skill, eso no cuenta como leída.
 */

/** Eventos que no son acciones del agente (arranque, metadatos, resultado final). */
const NOT_ACTIONS = new Set(["system", "init", "metadata", "runStarted", "runFinished", "result", "turn.completed", "thread.started", "step_start", "step_finish"]);
/** Texto escrito por el agente (se descarta si es texto). */
const DROP_TEXT = new Set(["text", "finalText", "content", "thinking", "delta"]);
/** Lo que devolvió una herramienta (listados, salidas de comandos): se descarta siempre. */
const DROP_ALWAYS = new Set(["output", "stdout", "stderr", "rawOutput", "aggregated_output", "result", "tool_use_result", "filenames", "metadata"]);
const SKILL_PATH = /skills\/+([A-Za-z0-9._-]+)\/+SKILL\.md/gi;

function strip(value) {
  if (Array.isArray(value)) return value.map(strip);
  if (!value || typeof value !== "object") return value;
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (DROP_ALWAYS.has(k) || (DROP_TEXT.has(k) && typeof v === "string")) continue;
    out[k] = strip(v);
  }
  return out;
}

/** Eventos que traen resultados de herramientas, no acciones (Claude: "user" con tool_result; Cursor: tool_call completed). */
function isToolResult(ev) {
  return ev.type === "user" || (ev.type === "tool_call" && ev.subtype === "completed");
}

/**
 * Herramienta "Skill" (Claude Code) o "skill" (OpenCode, GitHub Copilot): la skill va por nombre, no por ruta.
 * Copilot la nombra con `toolName` o `name` y le pasa `arguments: { skill }`.
 */
function skillToolNames(value, found) {
  if (Array.isArray(value)) {
    for (const v of value) skillToolNames(v, found);
    return;
  }
  if (!value || typeof value !== "object") return;
  const name = value.name ?? value.tool ?? value.toolName;
  if (typeof name === "string" && name.toLowerCase() === "skill") {
    const input = value.input ?? value.state?.input ?? value.args ?? value.arguments ?? {};
    const s = input.skill ?? input.name ?? input.command;
    if (typeof s === "string" && /^[A-Za-z0-9._-]+$/.test(s)) found.add(s.toLowerCase());
  }
  for (const v of Object.values(value)) skillToolNames(v, found);
}

/**
 * Skills leídas en la salida de un paso (stream-json de cualquier herramienta, una línea por evento).
 * @param {string} stdout
 * @returns {string[]}
 */
export function skillsReadIn(stdout) {
  const found = new Set();
  for (const line of String(stdout ?? "").split(/\r?\n/)) {
    const t = line.trim();
    if (!t.startsWith("{")) continue;
    let ev;
    try {
      ev = JSON.parse(t);
    } catch {
      continue;
    }
    if (NOT_ACTIONS.has(ev.type) || isToolResult(ev)) continue;
    const clean = strip(ev);
    skillToolNames(clean, found);
    // Las barras invertidas de Windows llegan escapadas en el JSON (\\): se normalizan a /
    const s = JSON.stringify(clean).replace(/\\\\/g, "/");
    for (const m of s.matchAll(SKILL_PATH)) found.add(m[1].toLowerCase());
  }
  return [...found].sort();
}
