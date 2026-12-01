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
 * **Backlog y sprints.** El equipo Scrum (el pack `scrum`) deja lo mismo en `specs/scrum/backlog.json`: los ítems del
 * backlog (`items`) y, si quiere, el objetivo de cada sprint (`sprints`). Se lee igual, y los objetivos entran al
 * tablero con los ítems. En qué sprint cae cada ítem **no se elige**: sale de las dependencias (`sprint`: 1 lo que no
 * espera a nada, 2 lo que espera a algo del 1…). Si hay propuesta en los dos archivos, gana la del backlog.
 *
 * **El oficio.** Cada ítem del backlog dice qué **oficio** pide (`oficio`: «interfaz web», «pruebas», «redacción»…):
 * el tipo de trabajo, en pocas palabras, sin nombrar ningún equipo (el equipo Scrum no sabe qué equipos tiene cada
 * PC). Con eso Pisos le muestra a la persona qué equipo instalado lo puede hacer (`panel/src/lib/craft.ts`).
 *
 * El archivo lo escribe un agente: no se confía en su forma. Se lee tolerante (acepta los nombres en castellano o en
 * inglés) y lo que no cierra se informa como problema en vez de romper.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createSharedTasks } from "./shared.mjs";

export const PLAN_FILE = join("specs", "programa", "frentes.json");
export const BACKLOG_FILE = join("specs", "scrum", "backlog.json");
/** Dónde puede estar la propuesta: primero el backlog del equipo Scrum, después los frentes del director. */
const PLAN_FILES = [BACKLOG_FILE, PLAN_FILE];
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
 * @returns {{ summary: string|null, fronts: { key: string, title: string, description: string|null, deliverables: string|null, craft: string|null, dependsOn: string[], assignedTo: string|null, sprint: number }[], goals: string[], file: string, problems: string[] }|null}
 *   null: no hay propuesta. `sprint`: en cuál cae cada ítem, contando desde 1 (sale de las dependencias) ·
 *   `goals`: el objetivo de cada sprint, en orden · `file`: de qué archivo salió ·
 *   `problems`: lo que impide sumarla (se le muestra a la persona)
 */
export function readPlan(projectRoot) {
  for (const rel of PLAN_FILES) {
    const file = join(projectRoot, rel);
    if (!existsSync(file)) continue;
    const raw = readFileSync(file, "utf8");
    // Ya se sumó o se descartó tal como está: no se vuelve a ofrecer
    if (seen(projectRoot)[hashOf(raw)]) continue;
    return { ...parsePlan(raw), file: rel.split("\\").join("/") };
  }
  return null;
}

/**
 * Lo que no cierra en el backlog que una sesión acaba de escribir (`specs/scrum/backlog.json`), para devolvérselo a
 * quien lo escribió antes de que siga: JSON inválido, claves repetidas, dependencias que no existen o en círculo,
 * sprints sin objetivo e ítems sin entrega o sin oficio. Vacío si no hay archivo, si es de antes de `since` o si está bien.
 * @param {string} dir  la carpeta de trabajo de la sesión
 * @param {string|number|null} [since]  desde cuándo cuenta (el inicio de la sesión)
 * @returns {string[]}
 */
export function backlogProblems(dir, since = null) {
  const file = join(dir, BACKLOG_FILE);
  if (!existsSync(file)) return [];
  try {
    if (since && statSync(file).mtimeMs < new Date(since).getTime()) return [];
  } catch {
    return [];
  }
  const plan = parsePlan(readFileSync(file, "utf8"));
  const problems = [...plan.problems];
  if (!problems.length) {
    const sprints = Math.max(0, ...plan.fronts.map((f) => f.sprint));
    if (plan.goals.length && plan.goals.length !== sprints) {
      problems.push(`De las dependencias salen ${sprints} sprint(s) y hay ${plan.goals.length} objetivo(s): tiene que haber uno por sprint`);
    }
    for (const f of plan.fronts) if (!f.deliverables) problems.push(`El ítem «${f.key}» no dice qué entrega`);
    // En un solo renglón: si faltan todos, que no sean treinta problemas
    const noCraft = plan.fronts.filter((f) => !f.craft).map((f) => `«${f.key}»`);
    if (noCraft.length) problems.push(`${noCraft.length === 1 ? "Un ítem no dice" : `${noCraft.length} ítems no dicen`} qué oficio pide (el campo "oficio": el tipo de trabajo, en pocas palabras, sin nombrar un equipo): ${noCraft.join(", ")}`);
  }
  return problems;
}

/** Los objetivos de los sprints que trae la propuesta: una lista de textos, o de `{ numero, objetivo }`. */
function goalsOf(doc) {
  const raw = pick(doc, "sprints", "objetivos", "goals");
  if (!Array.isArray(raw)) return [];
  const out = [];
  raw.slice(0, 50).forEach((g, i) => {
    const isObject = g && typeof g === "object";
    const n = isObject ? Number(pick(g, "numero", "número", "n", "sprint", "number")) : NaN;
    const goal = text(isObject ? pick(g, "objetivo", "goal", "meta") : g, 300);
    if (goal) out[Number.isInteger(n) && n >= 1 && n <= 50 ? n - 1 : i] = goal;
  });
  return Array.from(out, (g) => g ?? "");
}

function parsePlan(raw0) {
  let doc;
  try {
    doc = JSON.parse(raw0.replace(/^\uFEFF/, ""));
  } catch (err) {
    return { summary: null, fronts: [], goals: [], problems: [`La propuesta no se puede leer (no es JSON válido): ${err.message}`] };
  }
  const raw = pick(doc, "items", "ítems", "backlog", "frentes", "fronts", "tareas", "tasks");
  if (!Array.isArray(raw) || !raw.length) return { summary: text(pick(doc, "resumen", "summary"), 2000), fronts: [], goals: [], problems: ["La propuesta no tiene ítems"] };
  const problems = [];
  if (raw.length > MAX_FRONTS) problems.push(`La propuesta tiene ${raw.length} ítems: el máximo es ${MAX_FRONTS}`);
  const fronts = [];
  raw.slice(0, MAX_FRONTS).forEach((f, i) => {
    const key = text(pick(f, "clave", "key", "id"), 40) ?? `F${i + 1}`;
    const title = text(pick(f, "titulo", "título", "title"), 200);
    if (!KEY.test(key)) return problems.push(`El ítem ${i + 1} tiene una clave inválida («${key}»): letras, números y guiones`);
    if (fronts.some((x) => x.key === key)) return problems.push(`Hay dos ítems con la clave «${key}»`);
    if (!title || title.length < 3) return problems.push(`El ítem «${key}» no tiene título`);
    const deps = pick(f, "depende_de", "dependeDe", "dependsOn", "depends_on");
    fronts.push({
      key,
      title,
      description: text(pick(f, "detalle", "descripcion", "descripción", "description"), 8000),
      deliverables: text(pick(f, "entrega", "entregables", "deliverables"), 2000),
      craft: text(pick(f, "oficio", "craft", "trade"), 60),
      dependsOn: [...new Set((Array.isArray(deps) ? deps : []).map((d) => String(d).trim()).filter(Boolean))].filter((d) => d !== key),
      assignedTo: text(pick(f, "pc", "oficina", "assignedTo"), 80),
    });
  });
  const keys = new Set(fronts.map((f) => f.key));
  for (const f of fronts) for (const d of f.dependsOn) if (!keys.has(d)) problems.push(`El ítem «${f.key}» depende de «${d}», que no está en la propuesta`);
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
  if (fronts.some((f) => loops(f.key))) problems.push("Hay ítems que dependen unos de otros en círculo");
  // En qué sprint cae cada uno: 1 si no espera a nada; uno más que el último de los que espera
  const wave = new Map();
  const waveOf = (k, path = new Set()) => {
    if (wave.has(k)) return wave.get(k);
    if (path.has(k)) return 1;
    path.add(k);
    const w = (byKey.get(k)?.dependsOn ?? []).filter((d) => byKey.has(d)).reduce((m, d) => Math.max(m, waveOf(d, path) + 1), 1);
    path.delete(k);
    wave.set(k, w);
    return w;
  };
  for (const f of fronts) f.sprint = waveOf(f.key);
  return { summary: text(pick(doc, "resumen", "summary"), 2000), fronts, goals: goalsOf(doc), problems };
}

/** ¿Este contenido ya se sumó o se descartó? (lo usa también la propuesta de la retro, `board/sprint.mjs`) */
export function planFileSeen(projectRoot, raw) {
  return Boolean(seen(projectRoot)[hashOf(raw)]);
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

/** Recuerda que un archivo de propuesta, tal como está ahora, ya se sumó o se descartó. */
export function archivePlanFile(projectRoot, rel, what) {
  const file = join(projectRoot, rel);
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
  if (!plan) throw new Error("No hay una propuesta para sumar al backlog");
  if (plan.problems.length) throw new Error(`La propuesta no se puede sumar:\n${plan.problems.join("\n")}`);
  const created = createSharedTasks(projectRoot, plan.fronts, { by, goals: plan.goals }, hooks);
  archivePlanFile(projectRoot, plan.file, "sumada");
  return { created };
}

/** Descarta la propuesta (no se vuelve a ofrecer; el archivo del proyecto queda como está). */
export function discardPlan(projectRoot) {
  const plan = readPlan(projectRoot);
  if (plan) archivePlanFile(projectRoot, plan.file, "descartada");
  return { ok: true };
}
