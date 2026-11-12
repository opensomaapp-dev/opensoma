import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

/**
 * Memoria del proyecto: lo que los agentes aprenden y le sirve al resto del equipo o a sesiones futuras (cómo se
 * compila, una trampa del entorno, una decisión tomada). Evita que cada rol lo vuelva a descubrir explorando.
 *
 * Se anota con la herramienta `recordar` del MCP de opensoma y opensoma la pasa resumida en cada paso
 * (prompts.mjs → knownBlock). Vive en .opensoma/memoria.json (fuera de git, como todo .opensoma).
 */

export const MEMORY_KINDS = ["dato", "decision", "trampa", "comando"];
const MAX_ITEMS = 200;
const MAX_TEXT = 500;

const file = (root) => join(root, ".opensoma", "memoria.json");
const norm = (t) => String(t).toLowerCase().replace(/[\s.,;:!¡?¿"'`]+/g, " ").trim();

/** @returns {{ id: string, texto: string, tipo: string, rol: string|null, run: string|null, at: string, veces: number }[]} */
export function listMemory(root, { buscar = "" } = {}) {
  let items = [];
  try {
    items = JSON.parse(readFileSync(file(root), "utf8")).items ?? [];
  } catch {
    /* sin memoria todavía */
  }
  const q = norm(buscar);
  return items.filter((i) => !q || norm(`${i.texto} ${i.tipo} ${i.rol ?? ""}`).includes(q)).sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

/**
 * Anota algo en la memoria. Lo mismo dicho otra vez no se duplica: se actualiza la fecha y cuántas veces se anotó.
 * @param {string} root
 * @param {{ texto: string, tipo?: string, rol?: string|null, run?: string|null }} nota
 */
export function remember(root, { texto, tipo = "dato", rol = null, run = null }) {
  const text = String(texto ?? "").replace(/\s+/g, " ").trim();
  if (text.length < 8) throw new Error("Anotá algo concreto (una oración que le sirva a otro rol).");
  if (text.length > MAX_TEXT) throw new Error(`Muy largo: la memoria es para notas cortas (hasta ${MAX_TEXT} caracteres). Lo extenso va en un archivo del proyecto.`);
  const kind = MEMORY_KINDS.includes(tipo) ? tipo : "dato";
  const items = listMemory(root);
  const same = items.find((i) => norm(i.texto) === norm(text));
  const at = new Date().toISOString();
  if (same) Object.assign(same, { at, veces: (same.veces ?? 1) + 1, tipo: kind });
  else items.unshift({ id: Math.random().toString(36).slice(2, 10), texto: text, tipo: kind, rol, run, at, veces: 1 });
  const kept = items.sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, MAX_ITEMS);
  // Escribir y renombrar: si dos agentes anotan a la vez, nadie lee un archivo a medias
  mkdirSync(dirname(file(root)), { recursive: true });
  const tmp = `${file(root)}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify({ items: kept }, null, 1));
  renameSync(tmp, file(root));
  return same ?? kept.find((i) => i.texto === text);
}

/** Saca una nota (desde el panel, si quedó vieja o equivocada). */
export function forget(root, id) {
  const items = listMemory(root).filter((i) => i.id !== id);
  if (!existsSync(file(root))) return;
  writeFileSync(file(root), JSON.stringify({ items }, null, 1));
}

const LABEL = { dato: "dato", decision: "decisión", trampa: "ojo", comando: "comando" };

/** La memoria como texto para un agente (las más recientes primero, hasta `max` caracteres). */
export function formatMemory(items, max = 3000) {
  const out = [];
  let size = 0;
  for (const i of items) {
    const line = `- [${LABEL[i.tipo] ?? i.tipo}] ${i.texto}${i.rol ? ` (${i.rol})` : ""}`;
    if (size + line.length > max) break;
    out.push(line);
    size += line.length + 1;
  }
  return out;
}
