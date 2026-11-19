/**
 * La **propuesta de frentes**: el plan en que un director parte un pedido grande, antes de que entre al tablero del
 * proyecto (etapa 4 de docs/es/arquitectura/18-propuesta-varias-oficinas.md).
 *
 * El director puede ser un equipo de agentes (una sesión con el pack «programa») o una persona: en los dos casos deja
 * un archivo en el proyecto, `specs/programa/frentes.json` (con las especificaciones, que es donde viven los contratos
 * entre frentes), con los frentes, de cuáles depende cada uno y qué entrega. **No entra solo al tablero**: una persona lo mira en Pisos y decide sumarlo o descartarlo. Recién ahí se
 * crean las tareas (todas en un solo cambio del tablero compartido, `createSharedTasks`).
 *
 * El archivo es del proyecto (va en la rama de la sesión que lo escribió): opensoma no lo toca. Qué propuestas ya se
 * sumaron o descartaron se recuerda aparte, por su contenido (`.opensoma/programa/vistas.json`), así no se vuelven a
 * ofrecer; si el director la cambia, es una propuesta nueva.
 *
 * El archivo lo escribe un agente: no se confía en su forma. Se lee tolerante (acepta los nombres en castellano o en
 * inglés) y lo que no cierra se informa como problema en vez de romper.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createSharedTasks } from "./shared.mjs";

export const PLAN_FILE = join("specs", "programa", "frentes.json");
const SEEN_FILE = join(".opensoma", "programa", "vistas.json");
const MAX_FRONTS = 40;
const KEY = /^[\w-]{1,40}$/;

const text = (v, max) => {
  const s = typeof v === "string" || typeof v === "number" ? String(v).replace(/\r\n/g, "\n").trim().slice(0, max) : "";
  return s || null;
};
const pick = (o, ...names) => names.map((n) => o?.[n]).find((v) => v !== undefined && v !== null);

/**
 * Lee la propuesta que haya en el proyecto.
 * @returns {{ summary: string|null, fronts: { key: string, title: string, description: string|null, deliverables: string|null, dependsOn: string[], assignedTo: string|null }[], problems: string[] }|null}
 *   null: no hay propuesta. `problems`: lo que impide sumarla (se le muestra a la persona)
 */
export function readPlan(projectRoot) {
  const file = join(projectRoot, PLAN_FILE);
  if (!existsSync(file)) return null;
  const raw0 = readFileSync(file, "utf8");
  // Ya se sumó o se descartó tal como está: no se vuelve a ofrecer
  if (seen(projectRoot)[hashOf(raw0)]) return null;
  let doc;
  try {
    doc = JSON.parse(raw0.replace(/^\uFEFF/, ""));
  } catch (err) {
    return { summary: null, fronts: [], problems: [`La propuesta no se puede leer (no es JSON válido): ${err.message}`] };
  }
  const raw = pick(doc, "frentes", "fronts", "tareas", "tasks");
  if (!Array.isArray(raw) || !raw.length) return { summary: text(pick(doc, "resumen", "summary"), 2000), fronts: [], problems: ["La propuesta no tiene frentes"] };
  const problems = [];
  if (raw.length > MAX_FRONTS) problems.push(`La propuesta tiene ${raw.length} frentes: el máximo es ${MAX_FRONTS}`);
  const fronts = [];
  raw.slice(0, MAX_FRONTS).forEach((f, i) => {
    const key = text(pick(f, "clave", "key", "id"), 40) ?? `F${i + 1}`;
    const title = text(pick(f, "titulo", "título", "title"), 200);
    if (!KEY.test(key)) return problems.push(`El frente ${i + 1} tiene una clave inválida («${key}»): letras, números y guiones`);
    if (fronts.some((x) => x.key === key)) return problems.push(`Hay dos frentes con la clave «${key}»`);
    if (!title || title.length < 3) return problems.push(`El frente «${key}» no tiene título`);
    const deps = pick(f, "depende_de", "dependeDe", "dependsOn", "depends_on");
    fronts.push({
      key,
      title,
      description: text(pick(f, "detalle", "descripcion", "descripción", "description"), 8000),
      deliverables: text(pick(f, "entrega", "entregables", "deliverables"), 2000),
      dependsOn: [...new Set((Array.isArray(deps) ? deps : []).map((d) => String(d).trim()).filter(Boolean))].filter((d) => d !== key),
      assignedTo: text(pick(f, "pc", "oficina", "assignedTo"), 80),
    });
  });
  const keys = new Set(fronts.map((f) => f.key));
  for (const f of fronts) for (const d of f.dependsOn) if (!keys.has(d)) problems.push(`El frente «${f.key}» depende de «${d}», que no está en la propuesta`);
  // Un círculo de dependencias no se puede ordenar
  const byKey = new Map(fronts.map((f) => [f.key, f]));
  const state = new Map();
  const loops = (k) => {
    if (state.get(k) === "listo") return false;
    if (state.get(k) === "viendo") return true;
    state.set(k, "viendo");
    const found = (byKey.get(k)?.dependsOn ?? []).some((d) => byKey.has(d) && loops(d));
    state.set(k, "listo");
    return found;
  };
  if (fronts.some((f) => loops(f.key))) problems.push("Hay frentes que dependen unos de otros en círculo");
  return { summary: text(pick(doc, "resumen", "summary"), 2000), fronts, problems };
}

const hashOf = (raw) => createHash("sha256").update(raw.replace(/\r\n/g, "\n")).digest("hex").slice(0, 16);

function seen(projectRoot) {
  try {
    const doc = JSON.parse(readFileSync(join(projectRoot, SEEN_FILE), "utf8"));
    return doc && typeof doc === "object" ? doc : {};
  } catch {
    return {};
  }
}

/** Recuerda que la propuesta, tal como está ahora, ya se sumó o se descartó. */
function archive(projectRoot, what) {
  const file = join(projectRoot, PLAN_FILE);
  if (!existsSync(file)) return;
  const all = seen(projectRoot);
  all[hashOf(readFileSync(file, "utf8"))] = { what, at: new Date().toISOString() };
  const out = join(projectRoot, SEEN_FILE);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, `${JSON.stringify(all, null, 2)}\n`);
}

/**
 * Suma la propuesta al tablero del proyecto: una tarea por frente, con sus dependencias, en un solo cambio. La decide
 * una persona (`by`); la propuesta no se vuelve a ofrecer.
 * @returns {{ created: { key: string, id: string, title: string }[] }}
 */
export function applyPlan(projectRoot, { by = {} } = {}, hooks) {
  const plan = readPlan(projectRoot);
  if (!plan) throw new Error("No hay una propuesta de frentes para sumar");
  if (plan.problems.length) throw new Error(`La propuesta no se puede sumar:\n${plan.problems.join("\n")}`);
  const created = createSharedTasks(projectRoot, plan.fronts, { by }, hooks);
  archive(projectRoot, "sumada");
  return { created };
}

/** Descarta la propuesta (no se vuelve a ofrecer; el archivo del proyecto queda como está). */
export function discardPlan(projectRoot) {
  archive(projectRoot, "descartada");
  return { ok: true };
}
