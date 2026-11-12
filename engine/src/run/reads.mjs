import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * Lecturas de archivos de los agentes: cuántas veces se leyó cada archivo en una o varias sesiones, quién lo leyó y
 * cuánto se releyó (lo que se vuelve a leer es contexto que se paga de nuevo). Sale de la actividad que ya guarda
 * cada sesión (events.jsonl, eventos "activity" de tipo tool), sin tocar nada.
 *
 * Cada herramienta lo informa distinto: Claude «Read <ruta>», Cursor/OpenCode «read <ruta>», Copilot «Viewing file
 * <ruta>», Kiro «Reading <ruta>:<línea>», y Codex y las consolas leen con comandos («$ Get-Content …», «shell cat …»).
 */

// Lo que el agente lee para saber cómo trabajar (su rol, skills, reglas, el prompt del paso): no es del proyecto
const INSTRUCTIONS = /(^|\/)(\.cursor|\.codex|\.claude|\.kiro|\.agents|\.opensoma|\.gemini|\.qwen|\.github\/(agents|skills|instructions))\/|(^|\/)(prompt\.md|SKILL\.md|AGENTS\.md|CLAUDE\.md|GEMINI\.md)$/i;
// Comandos de consola que leen archivos, y sus opciones con valor (el valor no es un archivo)
const READ_CMD = /^(get-content|gc|cat|type|more|head|tail|sed|less|bat)$/i;
const OPT_WITH_VALUE = /^-(encoding|totalcount|tail|head|first|last|n|readcount|delimiter)$/i;
const SEARCH = /^(grep|glob|rg|select-string|get-childitem|ls|dir|find|findstr|search|codebase_search|list_dir|ls_dir|semsearch|grepsearch|findfiles|list)\b/i;
const EDIT = /^(edit|edita|crea|borra|write|multiedit|str_replace|apply_patch|create|delete|strreplace)\b/i;

/**
 * Qué hizo un evento de actividad: leer (con los archivos), buscar, editar u otra cosa.
 * @param {string} text  el texto del evento (ej. «read src/a.ts», «$ Get-Content a.md, b.md»)
 * @returns {{ kind: "read"|"search"|"edit"|"other", paths: string[] }}
 */
export function classifyActivity(text) {
  const t = String(text ?? "").trim();
  const direct = t.match(/^(?:read|view|viewing file|viewing|reading|read file|readfile|view file)\s+(.+)$/i);
  if (direct) return { kind: "read", paths: splitPaths(direct[1]) };
  const shell = t.match(/^(?:\$|shell|bash|powershell|running command|run_terminal_cmd|terminal)\s+(.+)$/i);
  if (shell) {
    const paths = shellReads(shell[1]);
    if (paths.length) return { kind: "read", paths };
    const first = shell[1].replace(/^['"]+/, "").trim();
    return { kind: SEARCH.test(first) ? "search" : "other", paths: [] };
  }
  if (SEARCH.test(t)) return { kind: "search", paths: [] };
  if (EDIT.test(t)) return { kind: "edit", paths: [] };
  return { kind: "other", paths: [] };
}

/** «a.md:1, b.md:3» → [a.md, b.md] (Kiro pone la línea después de dos puntos). */
function splitPaths(s) {
  return String(s)
    .split(/,\s*/)
    .map((p) => clean(p.replace(/:\d+(-\d+)?$/, "")))
    .filter(Boolean);
}

const clean = (p) => String(p).trim().replace(/^['"`]+|['"`;)]+$/g, "").trim();

/** Archivos que lee una línea de consola (varios comandos con ; | && y listas separadas por coma). */
function shellReads(line) {
  const out = [];
  for (const part of String(line).replace(/^['"]+/, "").split(/;|\|\||&&|\|/)) {
    const words = part.trim().match(/"[^"]*"|'[^']*'|\S+/g) ?? [];
    if (!words.length || !READ_CMD.test(clean(words[0]))) continue;
    for (let i = 1; i < words.length; i++) {
      const w = clean(words[i]);
      if (!w) continue;
      if (OPT_WITH_VALUE.test(w)) {
        i++;
        continue;
      }
      if (w.startsWith("-") || /^\d+(,\d+)?p?$/.test(w) || /^[$(]/.test(w)) continue;
      out.push(...w.split(",").map(clean).filter(Boolean));
    }
  }
  return out.filter((p) => /[./\\]/.test(p) || /\.\w+$/.test(p));
}

/** Ruta relativa al proyecto, con barras normales (para comparar las de distintas herramientas). */
export function normalizePath(p, projectRoot = "") {
  let s = clean(p).replace(/\\\\/g, "/").replace(/\\/g, "/").replace(/^\.\//, "");
  const root = String(projectRoot).replace(/\\/g, "/").replace(/\/+$/, "");
  if (root && s.toLowerCase().startsWith(root.toLowerCase() + "/")) s = s.slice(root.length + 1);
  return s;
}

export const isInstructions = (rel) => INSTRUCTIONS.test(rel);

/**
 * Lecturas de las sesiones indicadas.
 * @param {string} projectRoot
 * @param {string[]} runIds
 * @returns {{ path: string, role: string, step: number|null, run: string }[]}  una por archivo leído
 */
export function readsOfRuns(projectRoot, runIds) {
  const out = [];
  for (const run of runIds) {
    const file = join(projectRoot, ".opensoma", "runs", run, "events.jsonl");
    for (const e of activityOf(file)) {
      const c = classifyActivity(e.text);
      if (c.kind === "read") for (const p of c.paths) out.push({ path: normalizePath(p, projectRoot), role: e.role, step: e.step ?? null, run, kind: "read", at: e.at ?? null });
      else if (c.kind === "search" || c.kind === "edit") out.push({ path: "", role: e.role, step: e.step ?? null, run, kind: c.kind, at: e.at ?? null });
    }
  }
  return out;
}

// Caché en memoria por archivo (tamaño + fecha): el panel lo pide seguido y events.jsonl solo crece
const cache = new Map();
function activityOf(file) {
  let st;
  try {
    st = statSync(file);
  } catch {
    return [];
  }
  const hit = cache.get(file);
  if (hit && hit.size === st.size && hit.mtimeMs === st.mtimeMs) return hit.items;
  const items = [];
  for (const line of readFileSync(file, "utf8").split("\n")) {
    if (!line.includes('"activity"') || !line.includes('"tool"')) continue;
    try {
      const e = JSON.parse(line);
      if (e.type === "activity" && e.kind === "tool") items.push({ text: e.text, role: e.role, step: e.step, at: e.at ?? null });
    } catch {
      /* línea cortada: se ignora */
    }
  }
  cache.set(file, { size: st.size, mtimeMs: st.mtimeMs, items });
  return items;
}

/**
 * Resumen para la observabilidad: lecturas, archivos distintos, relecturas (y cuánto contexto suman, aproximado por
 * el tamaño actual del archivo: ~4 caracteres por token), búsquedas, por rol y los archivos más leídos.
 * @param {ReturnType<typeof readsOfRuns>} items
 * @param {string} projectRoot
 */
export function summarizeReads(items, projectRoot) {
  const reads = items.filter((i) => i.kind === "read");
  const project = reads.filter((r) => !isInstructions(r.path));
  const key = (p) => p.toLowerCase();
  const files = new Map();
  for (const r of project) {
    const k = key(r.path);
    const f = files.get(k) ?? { path: r.path, count: 0, roles: new Set(), runs: new Set() };
    f.count += 1;
    f.roles.add(r.role);
    f.runs.add(r.run);
    files.set(k, f);
  }
  const sizeOf = (rel) => {
    try {
      const abs = join(projectRoot, rel);
      return existsSync(abs) ? statSync(abs).size : 0;
    } catch {
      return 0;
    }
  };
  // Los 60 más leídos: la pantalla los muestra con paginador (antes eran 15 y se cortaba en 12)
  const top = [...files.values()].sort((a, b) => b.count - a.count).slice(0, 60);
  const rereadTokens = [...files.values()].reduce((a, f) => a + (f.count > 1 ? ((f.count - 1) * sizeOf(f.path)) / 4 : 0), 0);
  const roles = new Map();
  for (const i of items) {
    const r = roles.get(i.role) ?? { role: i.role, reads: 0, files: new Set(), instructions: 0, searches: 0, edits: 0 };
    if (i.kind === "read") {
      if (isInstructions(i.path)) r.instructions += 1;
      else {
        r.reads += 1;
        r.files.add(key(i.path));
      }
    } else if (i.kind === "search") r.searches += 1;
    else if (i.kind === "edit") r.edits += 1;
    roles.set(i.role, r);
  }
  return {
    reads: project.length,
    files: files.size,
    rereads: project.length - files.size,
    rereadTokens: Math.round(rereadTokens),
    instructionReads: reads.length - project.length,
    searches: items.filter((i) => i.kind === "search").length,
    edits: items.filter((i) => i.kind === "edit").length,
    byRole: [...roles.values()]
      .map((r) => ({ role: r.role, reads: r.reads, files: r.files.size, rereads: r.reads - r.files.size, instructions: r.instructions, searches: r.searches, edits: r.edits }))
      .sort((a, b) => b.reads - a.reads),
    top: top.map((f) => ({ path: f.path, count: f.count, roles: [...f.roles], runs: f.runs.size, size: sizeOf(f.path) })),
  };
}

/** Las sesiones de un proyecto (ids), para cuando no se elige ninguna. */
export function runIdsOf(projectRoot) {
  const dir = join(projectRoot, ".opensoma", "runs");
  return existsSync(dir) ? readdirSync(dir).filter((d) => existsSync(join(dir, d, "events.jsonl"))) : [];
}
