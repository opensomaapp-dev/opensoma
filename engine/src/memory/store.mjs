import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

/**
 * Memoria del proyecto: lo que los agentes aprenden y le sirve al resto del equipo o a sesiones futuras (cómo se
 * compila, una trampa del entorno, una decisión tomada). Evita que cada rol lo vuelva a descubrir explorando.
 *
 * Se anota con la herramienta `recordar` del MCP de opensoma y opensoma la pasa resumida en cada paso
 * (prompts.mjs → knownBlock). Vive en .opensoma/memoria.json (fuera de git, como todo .opensoma). En un proyecto que
 * se trabaja entre varias PCs, se junta con la de las otras (`memory/shared.mjs`): cada nota dice de qué PC salió (`de`).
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
  // (si esta nota se había sacado a mano, vuelve: alguien la anotó de nuevo)
  const forgotten = forgottenMemory(root);
  delete forgotten[norm(text)];
  write(root, kept, forgotten);
  return same ?? kept.find((i) => i.texto === text);
}

/** La forma de comparar dos notas: la misma dicha con otra puntuación o mayúsculas es la misma. */
export const memoryKey = (texto) => norm(texto);

/** Las notas que se sacaron a mano (su clave → cuándo): la memoria compartida las saca también en las otras PCs. */
export function forgottenMemory(root) {
  try {
    const f = JSON.parse(readFileSync(file(root), "utf8")).forgotten;
    return f && typeof f === "object" && !Array.isArray(f) ? f : {};
  } catch {
    return {};
  }
}

function write(root, items, forgotten) {
  mkdirSync(dirname(file(root)), { recursive: true });
  const tmp = `${file(root)}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify({ items, ...(Object.keys(forgotten).length ? { forgotten } : {}) }, null, 1));
  renameSync(tmp, file(root));
}

/** Saca una nota (desde el panel, si quedó vieja o equivocada). Queda anotado que se sacó, para que no vuelva de otra PC. */
export function forget(root, id) {
  if (!existsSync(file(root))) return;
  const all = listMemory(root);
  const gone = all.find((i) => i.id === id);
  const forgotten = forgottenMemory(root);
  if (gone) forgotten[norm(gone.texto)] = new Date().toISOString();
  // Solo las últimas: es para que no vuelvan, no un historial
  const kept = Object.fromEntries(Object.entries(forgotten).sort((a, b) => String(b[1]).localeCompare(String(a[1]))).slice(0, 300));
  write(root, all.filter((i) => i.id !== id), kept);
}

/**
 * Reemplaza la memoria por la que resultó de juntarla con la de las otras PCs (`memory/shared.mjs`).
 * @param {object[]} items  las notas ya juntadas
 * @param {Record<string, string>} forgotten  las que se sacaron (clave → cuándo)
 */
export function replaceMemory(root, items, forgotten = {}) {
  write(root, items.sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, MAX_ITEMS), forgotten);
}

const LABEL = { dato: "dato", decision: "decisión", trampa: "ojo", comando: "comando" };

const line = (i) => `- [${LABEL[i.tipo] ?? i.tipo}] ${i.texto}${i.rol ? ` (${i.rol})` : ""}`;
const words = (t) => new Set(norm(t).split(/[^a-z0-9áéíóúñ_-]+/).filter((w) => w.length >= 5));

/**
 * La memoria que le llega a un paso, **elegida** y no solo «lo último»: con el tope por tamaño y lo más nuevo
 * primero, en un proyecto con 53 notas llegaban las 12 últimas (trampas del día) y **ninguna** de las 8 decisiones de
 * arquitectura, que eran las primeras que se habían anotado. Un agente sin las decisiones las vuelve a tomar por su
 * cuenta —distinto—, que es como empieza a inventar.
 *
 * Orden: 1) las **decisiones** (todas las que entren en dos tercios del tope: son lo que no se puede contradecir);
 * 2) lo que habla de **lo mismo que la tarea** (`about`: comparte nombres con su texto —un componente, una carpeta,
 * una clase—); 3) lo más reciente. Dentro de cada grupo, lo más nuevo primero.
 * @param {{ texto: string, tipo: string, rol?: string|null, at?: string }[]} items  la más nueva primero
 * @param {{ max?: number, about?: string }} [opts]
 * @returns {{ lines: string[], left: number }}  `left`: cuántas notas quedaron afuera
 */
export function pickMemory(items, { max = 6000, about = "" } = {}) {
  const taken = new Set();
  const lines = [];
  let size = 0;
  const take = (list, limit) => {
    for (const i of list) {
      if (taken.has(i)) continue;
      const l = line(i);
      if (size + l.length > limit) continue;
      taken.add(i);
      lines.push(l);
      size += l.length + 1;
    }
  };
  take(items.filter((i) => i.tipo === "decision"), Math.floor((max * 2) / 3));
  const topic = words(about);
  if (topic.size) {
    const score = (i) => [...words(i.texto)].filter((w) => topic.has(w)).length;
    take(items.map((i) => ({ i, n: score(i) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n).map((x) => x.i), max);
  }
  take(items, max);
  return { lines, left: items.length - taken.size };
}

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
