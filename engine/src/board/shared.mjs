/**
 * El **tablero del proyecto**, compartido entre todas las PCs que trabajan sobre él (etapa 3 de «un proyecto, varias
 * oficinas», docs/es/arquitectura/18-propuesta-varias-oficinas.md).
 *
 * No es el tablero de una sesión (`board/store.mjs`, que sigue local y lo usan los agentes): acá van los **trabajos
 * grandes** del proyecto, los que se reparten entre oficinas. Cada PC ve los mismos, los toma para que otra no haga lo
 * mismo, y los da por terminados.
 *
 * Vive en el repositorio remoto del proyecto, en una referencia propia de git (`refs/opensoma/tablero`): no es una
 * rama ni aparece en la historia. Cada cambio es un commit sobre el anterior (`board/shared-ref.mjs`).
 *
 * **Sin servidor que arbitre.** Cada cambio baja lo último, aplica la operación y sube. Si en el medio otra PC subió
 * algo, git rechaza la subida: se baja de nuevo y se **vuelve a aplicar la operación** sobre lo nuevo. Así dos PCs no
 * pueden tomar la misma tarea: la segunda, al reintentar, la encuentra tomada.
 *
 * **Sin conexión se sigue trabajando.** Leer usa la última copia que se bajó. Un cambio que no llega al remoto queda
 * en una **cola** de esta PC (`.opensoma/tablero/pendientes.json`) y se ve en el tablero como «sin subir». Cuando
 * vuelve la conexión, la cola se sube sola, en orden, antes de cualquier otra cosa. Si mientras tanto otra PC hizo
 * algo que la contradice (tomó esa tarea), ese cambio no entra y queda un **aviso** para la persona.
 *
 * **Frentes** (etapa 4). Cada tarea del proyecto es un frente: puede **depender** de otras (no se toma hasta que
 * estén terminadas), estar **asignada** a una PC (solo esa la toma) y decir qué **entrega**. Con eso el tablero es el
 * programa del proyecto: qué espera a qué, qué bloquea a quién y en qué orden se integra (`withProgram`).
 *
 * **Costos** (etapa 7). Cada frente puede tener un **tope de gasto** y lleva lo que gastaron sus sesiones; cada PC
 * (oficina) puede tener el suyo. Si una sesión se frena porque su herramienta se quedó sin cupo, el frente lo dice
 * (`stalled`) para que se lo pueda pasar a otra PC.
 *
 * Corre `git` contra la red: llamarlo desde un proceso aparte (`engineCall` en el panel).
 */
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { remoteOf } from "../run/relay.mjs";
import { OfflineError, sharedRef } from "./shared-ref.mjs";

export { OfflineError };

export const BOARD_REF = "refs/opensoma/tablero";
const FILE = "tablero.json";
const STATUSES = ["todo", "doing", "done"];
const TASK_ID = /^P-\d{1,6}$/;
const RUN_ID = /^[\w-]{4,64}$/;
const MAX_TASKS = 2000;
const MAX_QUEUE = 200;
const MAX_NOTES = 20;
const MAX_OFFICES = 100;

/** La referencia del tablero en el remoto, y la última copia que se bajó (para leer sin conexión). */
const store = sharedRef({ ref: BOARD_REF, localCopy: "refs/opensoma/remoto/tablero", file: FILE, what: "el tablero del proyecto" });

const text = (v, max) => {
  const s = String(v ?? "").replace(/\r\n/g, "\n").trim().slice(0, max);
  return s || null;
};
const person = (by) => ({ account: text(by?.account, 200), floor: text(by?.floor, 80) });
const sameFloor = (a, b) => Boolean(a?.floor && b?.floor && a.floor === b.floor);
const whoText = (p) => p?.floor ?? p?.account ?? "otra PC";
/** Un monto en dólares, o null: positivo, con centavos, con un tope sensato. */
const money = (v) => {
  const n = Number(v);
  return v !== null && v !== "" && Number.isFinite(n) && n > 0 ? Math.min(Math.round(n * 100) / 100, 1_000_000) : null;
};

const MAX_DEPS = 20;
/** Las dependencias de una tarea, saneadas: ids del tablero, sin repetir y sin ella misma. */
function cleanDeps(v, self) {
  const out = [];
  for (const d of Array.isArray(v) ? v : []) {
    const id = String(d);
    if (TASK_ID.test(id) && id !== self && !out.includes(id)) out.push(id);
  }
  return out.slice(0, MAX_DEPS);
}

/**
 * Los **contratos** de un frente: los archivos del proyecto que dice que entrega (las rutas que nombra en «qué
 * entrega», como `specs/turnos/api.md`). Son lo que los frentes que dependen de él tienen que respetar.
 */
export function contractFiles(deliverables) {
  // Los enlaces no son archivos del proyecto
  const found = String(deliverables ?? "").replace(/https?:\/\/\S+/gi, " ").match(/[\w.@-]+(?:\/[\w.@-]+)+\.[a-z0-9]{1,8}\b/gi) ?? [];
  return [...new Set(found.filter((p) => !/^https?:/i.test(p) && !p.includes("..")))].slice(0, 20);
}

/**
 * El **programa** del proyecto: para cada tarea, a cuáles espera (dependencias sin terminar), a cuáles bloquea (las que
 * dependen de ella y no terminaron), su lugar en el **orden de integración** (primero lo que no depende de nada) y sus
 * **contratos**: los archivos que entrega y los que tiene que respetar (los de los frentes de los que depende).
 * No toca el tablero: se calcula al leerlo.
 * @param {object[]} tasks
 * @returns {object[]}  las mismas tareas con `waitingFor: string[]`, `blocks: string[]`, `order: number` (1 = primero),
 *   `contracts: string[]` y `expects: { from: string, file: string }[]`
 */
export function withProgram(tasks) {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const deps = (t) => (t.dependsOn ?? []).filter((d) => byId.has(d));
  // Orden: una tarea va después de todo aquello de lo que depende (si hubiera un ciclo, no se cuelga: corta ahí)
  const level = new Map();
  const levelOf = (t, path = new Set()) => {
    if (level.has(t.id)) return level.get(t.id);
    if (path.has(t.id)) return 0;
    path.add(t.id);
    const l = deps(t).reduce((m, d) => Math.max(m, levelOf(byId.get(d), path) + 1), 0);
    path.delete(t.id);
    level.set(t.id, l);
    return l;
  };
  const sorted = [...tasks].sort((a, b) => levelOf(a) - levelOf(b) || Number(a.id.slice(2)) - Number(b.id.slice(2)));
  const order = new Map(sorted.map((t, i) => [t.id, i + 1]));
  return tasks.map((t) => ({
    ...t,
    waitingFor: deps(t).filter((d) => byId.get(d).status !== "done"),
    blocks: t.status === "done" ? [] : tasks.filter((o) => o.status !== "done" && (o.dependsOn ?? []).includes(t.id)).map((o) => o.id),
    order: order.get(t.id),
    contracts: contractFiles(t.deliverables),
    expects: deps(t).flatMap((d) => contractFiles(byId.get(d).deliverables).map((file) => ({ from: d, file }))),
  }));
}

/** Las dependencias que se le quieren poner a una tarea: tienen que existir y no cerrar un círculo. */
function checkedDeps(doc, id, wanted) {
  const deps = cleanDeps(wanted, id);
  const byId = new Map(doc.tasks.map((t) => [t.id, t]));
  for (const d of deps) if (!byId.has(d)) throw new BoardError(`La tarea ${d} no está en el tablero del proyecto`);
  // ¿Alguna de ellas termina dependiendo de esta?
  const reaches = (from, seen = new Set()) => {
    if (from === id) return true;
    if (seen.has(from)) return false;
    seen.add(from);
    return (byId.get(from)?.dependsOn ?? []).some((d) => reaches(d, seen));
  };
  for (const d of deps) if (reaches(d)) throw new BoardError(`${id} no puede depender de ${d}: ${d} ya depende de ${id}`);
  return deps;
}

/** Un error del trabajo (la tarea ya está tomada, no existe): no se reintenta, se le muestra a la persona. */
export class BoardError extends Error {}

const empty = () => ({ version: 1, seq: 0, tasks: [], offices: {} });

const usd4 = (n) => Math.round(n * 10000) / 10000;
/** Una cantidad de tokens (un tope): un entero mayor que cero, o null. */
const tokenCap = (v) => {
  const n = Number(v);
  return v !== null && v !== "" && Number.isFinite(n) && n > 0 ? Math.min(Math.round(n), 1e12) : null;
};
/** Tokens usados: un entero, 0 si no vino o no es un número. */
const tokenCount = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.min(Math.round(n), 1e13) : 0;
};
/** Cuántos tokens usó cada herramienta: `{ herramienta: tokens }`, saneado. */
function cleanToolTokens(v) {
  const out = {};
  for (const [tool, n] of Object.entries(v && typeof v === "object" && !Array.isArray(v) ? v : {}).slice(0, 12)) {
    const name = text(tool, 60);
    if (name) out[name] = tokenCount(n);
  }
  return out;
}
/** Cuánto gastó cada herramienta: `{ herramienta: dólares }`, saneado. */
function cleanTools(v) {
  const out = {};
  for (const [tool, usd] of Object.entries(v && typeof v === "object" && !Array.isArray(v) ? v : {}).slice(0, 12)) {
    const name = text(tool, 60);
    const n = Number(usd);
    if (name && Number.isFinite(n) && n >= 0) out[name] = usd4(n);
  }
  return out;
}
/**
 * Lo gastado en un frente: el total y lo que puso cada sesión, con su PC y sus herramientas. Va por sesión para que
 * una que informa dos veces no sume doble, y para poder sumarlo después por oficina y por herramienta.
 */
function cleanSpent(s) {
  const runs = {};
  for (const [id, r] of Object.entries(s?.runs && typeof s.runs === "object" ? s.runs : {}).slice(0, 50)) {
    const n = Number(r?.usd);
    if (RUN_ID.test(id) && Number.isFinite(n) && n >= 0) runs[id] = { usd: usd4(n), floor: text(r.floor, 80), tools: cleanTools(r.tools), tokens: tokenCount(r.tokens), toolTokens: cleanToolTokens(r.toolTokens) };
  }
  return { usd: usd4(Object.values(runs).reduce((a, r) => a + r.usd, 0)), tokens: Object.values(runs).reduce((a, r) => a + r.tokens, 0), runs };
}

/** El tablero a partir de su archivo, validado (lo escribe otra PC: no se confía en su forma). */
function parse(raw) {
  let doc;
  try {
    doc = raw ? JSON.parse(raw) : null;
  } catch {
    doc = null;
  }
  if (!doc || typeof doc !== "object") return empty();
  const tasks = (Array.isArray(doc.tasks) ? doc.tasks : [])
    .filter((t) => t && TASK_ID.test(String(t.id)) && typeof t.title === "string")
    .slice(0, MAX_TASKS)
    .map((t) => ({
      id: String(t.id),
      title: text(t.title, 200) ?? t.id,
      description: text(t.description, 8000),
      // El frente: de qué otras depende, a qué PC le toca y qué entrega
      dependsOn: cleanDeps(t.dependsOn, String(t.id)),
      assignedTo: text(t.assignedTo, 80),
      deliverables: text(t.deliverables, 2000),
      status: STATUSES.includes(t.status) ? t.status : "todo",
      createdAt: text(t.createdAt, 40),
      createdBy: person(t.createdBy),
      // Quién la tiene: la PC, la cuenta y, si la lanzó, su sesión
      claim: t.claim && typeof t.claim === "object" ? { ...person(t.claim), run: text(t.claim.run, 80), at: text(t.claim.at, 40) } : null,
      doneAt: text(t.doneAt, 40),
      doneBy: t.doneBy ? person(t.doneBy) : null,
      note: text(t.note, 2000),
      // Costos: su tope de gasto, lo que llevan gastado sus sesiones y, si se frenó por falta de cupo, con qué herramienta
      budgetUsd: money(t.budgetUsd),
      budgetTokens: tokenCap(t.budgetTokens),
      spent: t.spent && typeof t.spent === "object" ? cleanSpent(t.spent) : null,
      stalled: t.stalled && typeof t.stalled === "object" ? { tool: text(t.stalled.tool, 60), floor: text(t.stalled.floor, 80), text: text(t.stalled.text, 300), at: text(t.stalled.at, 40) } : null,
      updatedAt: text(t.updatedAt, 40),
    }));
  const seq = Math.max(Number(doc.seq) || 0, ...tasks.map((t) => Number(t.id.slice(2))), 0);
  const offices = {};
  for (const [name, o] of Object.entries(doc.offices && typeof doc.offices === "object" ? doc.offices : {}).slice(0, MAX_OFFICES)) {
    const floor = text(name, 80);
    if (floor && o && typeof o === "object" && (money(o.budgetUsd) !== null || tokenCap(o.budgetTokens) !== null)) offices[floor] = { budgetUsd: money(o.budgetUsd), budgetTokens: tokenCap(o.budgetTokens) };
  }
  return { version: 1, seq, tasks, offices };
}

const serialize = (doc) => `${JSON.stringify(doc, null, 2)}\n`;
const now = () => new Date().toISOString();

const find = (doc, id) => {
  if (!TASK_ID.test(String(id))) throw new BoardError("Tarea inválida");
  const t = doc.tasks.find((x) => x.id === id);
  if (!t) throw new BoardError(`La tarea ${id} ya no está en el tablero del proyecto`);
  return t;
};

const newTask = (id, f, by) => ({
  id,
  title: f.title,
  description: text(f.description, 8000),
  dependsOn: [],
  assignedTo: text(f.assignedTo, 80),
  deliverables: text(f.deliverables, 2000),
  status: "todo",
  createdAt: now(),
  createdBy: person(by),
  claim: null,
  doneAt: null,
  doneBy: null,
  note: null,
  budgetUsd: money(f.budgetUsd),
  budgetTokens: tokenCap(f.budgetTokens),
  spent: null,
  stalled: null,
  updatedAt: now(),
});

/** Suma a lo gastado en un frente lo que lleva una sesión (reemplaza lo que esa sesión había informado antes). */
function addSpent(task, { run, usd, tools, tokens = null, toolTokens = null, floor }) {
  // Vale con dólares, con tokens o con los dos (la mayoría de las herramientas informa solo tokens)
  const n = usd === null || usd === undefined ? 0 : Number(usd);
  if (!run || !RUN_ID.test(String(run)) || (usd === null && tokens === null) || !Number.isFinite(n) || n < 0) return;
  task.spent = cleanSpent({ runs: { ...(task.spent?.runs ?? {}), [run]: { usd: n, floor, tools, tokens, toolTokens } } });
}

/**
 * El **consumo** del proyecto, sumando lo que informaron todas las PCs: el total, por frente, por PC (con su tope) y
 * por herramienta. Sale del tablero: no hace falta preguntarle nada a las otras PCs.
 *
 * Se mide en **tokens**, que es lo que informa casi toda herramienta (Kiro no). El costo en dólares va al lado, pero
 * lo informan pocas (Claude Code): solo, deja en cero a un frente hecho entero con las demás.
 * @param {{ tasks: object[], offices?: object }} board
 * @returns {{ usd: number, tokens: number,
 *   fronts: { id: string, title: string, status: string, usd: number, tokens: number, budgetUsd: number|null, budgetTokens: number|null, over: boolean }[],
 *   offices: { floor: string, usd: number, tokens: number, budgetUsd: number|null, budgetTokens: number|null, over: boolean }[],
 *   tools: { tool: string, usd: number, tokens: number }[] }}
 */
export function boardCosts(board) {
  const byFloor = new Map();
  const byTool = new Map();
  const add = (map, key, usd, tokens) => {
    const was = map.get(key) ?? { usd: 0, tokens: 0 };
    map.set(key, { usd: was.usd + usd, tokens: was.tokens + tokens });
  };
  const over = (usd, tokens, budgetUsd, budgetTokens) => Boolean((budgetUsd && usd >= budgetUsd) || (budgetTokens && tokens >= budgetTokens));
  const fronts = [];
  for (const t of board?.tasks ?? []) {
    const usd = t.spent?.usd ?? 0;
    const tokens = t.spent?.tokens ?? 0;
    const budgetUsd = t.budgetUsd ?? null;
    const budgetTokens = t.budgetTokens ?? null;
    if (usd > 0 || tokens > 0 || budgetUsd || budgetTokens) fronts.push({ id: t.id, title: t.title, status: t.status, usd, tokens, budgetUsd, budgetTokens, over: over(usd, tokens, budgetUsd, budgetTokens) });
    for (const r of Object.values(t.spent?.runs ?? {})) {
      add(byFloor, r.floor ?? "—", r.usd, r.tokens ?? 0);
      for (const tool of new Set([...Object.keys(r.tools ?? {}), ...Object.keys(r.toolTokens ?? {})])) add(byTool, tool, r.tools?.[tool] ?? 0, r.toolTokens?.[tool] ?? 0);
    }
  }
  const caps = board?.offices ?? {};
  const floors = new Set([...byFloor.keys(), ...Object.keys(caps)]);
  const offices = [...floors].map((floor) => {
    const usd = usd4(byFloor.get(floor)?.usd ?? 0);
    const tokens = byFloor.get(floor)?.tokens ?? 0;
    const budgetUsd = caps[floor]?.budgetUsd ?? null;
    const budgetTokens = caps[floor]?.budgetTokens ?? null;
    return { floor, usd, tokens, budgetUsd, budgetTokens, over: over(usd, tokens, budgetUsd, budgetTokens) };
  });
  // Primero lo que más consumió (en tokens; a igual consumo, en dólares)
  const most = (a, b) => b.tokens - a.tokens || b.usd - a.usd;
  return {
    usd: usd4(fronts.reduce((a, f) => a + f.usd, 0)),
    tokens: fronts.reduce((a, f) => a + f.tokens, 0),
    fronts: fronts.sort(most),
    offices: offices.sort(most),
    tools: [...byTool].map(([tool, v]) => ({ tool, usd: usd4(v.usd), tokens: v.tokens })).sort(most),
  };
}

/**
 * Cuánto le queda para gastar a una sesión de `floor` que va a trabajar el frente `id`: lo que falta para el tope
 * del frente y para el de su PC, lo que sea menor, en dólares y en tokens (cada medida con sus topes). null: no hay
 * tope en esa medida. 0 o menos en cualquiera: ya no se puede lanzar.
 * @returns {{ budgetUsd: number|null, budgetTokens: number|null, why: string|null }}  `why`: qué tope manda («el tope de P-3», «el tope de PC-A»): el que ya se gastó, o el más ajustado
 */
export function remainingBudget(board, id, floor) {
  const task = (board?.tasks ?? []).find((t) => t.id === id);
  const costs = boardCosts(board);
  const office = costs.offices.find((o) => o.floor === floor);
  const n = (v) => Math.round(v).toLocaleString("es-AR");
  const usd = [];
  if (task?.budgetUsd) usd.push({ left: task.budgetUsd - (task.spent?.usd ?? 0), why: `el tope de ${id} (USD ${task.budgetUsd.toFixed(2)})` });
  if (office?.budgetUsd) usd.push({ left: office.budgetUsd - office.usd, why: `el tope de ${floor} en este proyecto (USD ${office.budgetUsd.toFixed(2)})` });
  const tokens = [];
  if (task?.budgetTokens) tokens.push({ left: task.budgetTokens - (task.spent?.tokens ?? 0), why: `el tope de ${id} (${n(task.budgetTokens)} tokens)` });
  if (office?.budgetTokens) tokens.push({ left: office.budgetTokens - office.tokens, why: `el tope de ${floor} en este proyecto (${n(office.budgetTokens)} tokens)` });
  const minUsd = usd.sort((a, b) => a.left - b.left)[0] ?? null;
  const minTokens = tokens.sort((a, b) => a.left - b.left)[0] ?? null;
  // Cuál se nombra: el que ya se gastó; si ninguno, el de tokens (es el que vale para todas las herramientas)
  const spentOut = [minTokens, minUsd].find((m) => m && m.left <= 0);
  return {
    budgetUsd: minUsd ? Math.round(minUsd.left * 100) / 100 : null,
    budgetTokens: minTokens ? Math.round(minTokens.left) : null,
    why: (spentOut ?? minTokens ?? minUsd)?.why ?? null,
  };
}

/**
 * Las operaciones del tablero, como cambios sobre el documento: `(doc, args) => lo que informa`. Tiran `BoardError`
 * si no se puede (ya tomada, no existe). Son las mismas cuando el cambio se sube en el momento y cuando sale de la
 * cola de lo hecho sin conexión.
 */
const OPS = {
  create(doc, { title, description = null, dependsOn = [], assignedTo = null, deliverables = null, budgetUsd = null, budgetTokens = null, by = {} }) {
    const t = text(title, 200);
    if (!t || t.length < 3) throw new BoardError("Escribí un título para la tarea");
    doc.seq += 1;
    const id = `P-${doc.seq}`;
    const task = newTask(id, { title: t, description, assignedTo, deliverables, budgetUsd, budgetTokens }, by);
    task.dependsOn = checkedDeps(doc, id, dependsOn);
    doc.tasks.push(task);
    return task;
  },
  createMany(doc, { fronts, by = {} }) {
    const list = Array.isArray(fronts) ? fronts : [];
    if (!list.length) throw new BoardError("No hay frentes para sumar");
    const ids = new Map(list.map((f, i) => [String(f.key), `P-${doc.seq + i + 1}`]));
    doc.seq += list.length;
    const created = [];
    for (const f of list) {
      const id = ids.get(String(f.key));
      const t = text(f.title, 200);
      if (!t || t.length < 3) throw new BoardError(`El frente «${f.key}» no tiene título`);
      // Todavía sin dependencias: se validan cuando ya están todos (pueden nombrarse en cualquier orden)
      doc.tasks.push(newTask(id, { ...f, title: t }, by));
      created.push({ key: String(f.key), id, title: t });
    }
    for (const f of list) {
      const task = doc.tasks.find((x) => x.id === ids.get(String(f.key)));
      const deps = (f.dependsOn ?? []).map((d) => ids.get(String(d)));
      if (deps.some((d) => !d)) throw new BoardError(`El frente «${f.key}» depende de uno que no está en la propuesta`);
      task.dependsOn = checkedDeps(doc, task.id, deps);
    }
    return created;
  },
  edit(doc, { id, patch = {} }) {
    const { title, description, dependsOn, assignedTo, deliverables, budgetUsd, budgetTokens } = patch;
    const task = find(doc, id);
    if (title !== undefined) {
      const t = text(title, 200);
      if (!t || t.length < 3) throw new BoardError("Escribí un título para la tarea");
      task.title = t;
    }
    if (description !== undefined) task.description = text(description, 8000);
    if (dependsOn !== undefined) task.dependsOn = checkedDeps(doc, id, dependsOn);
    if (assignedTo !== undefined) {
      const to = text(assignedTo, 80);
      // En curso en una PC no se le pasa a otra: primero se suelta
      if (to && task.status === "doing" && task.claim?.floor && task.claim.floor !== to) throw new BoardError(`${id} la tiene ${whoText(task.claim)}: soltala antes de asignarla a otra PC`);
      task.assignedTo = to;
    }
    if (deliverables !== undefined) task.deliverables = text(deliverables, 2000);
    if (budgetUsd !== undefined) task.budgetUsd = money(budgetUsd);
    if (budgetTokens !== undefined) task.budgetTokens = tokenCap(budgetTokens);
    task.updatedAt = now();
    return task;
  },
  claim(doc, { id, by = {}, run = null }) {
    const me = person(by);
    if (!me.floor) throw new BoardError("No se sabe qué PC la toma");
    const task = find(doc, id);
    if (task.status === "done") throw new BoardError(`${id} ya está terminada`);
    if (task.claim && !sameFloor(task.claim, me)) throw new BoardError(`${id} ya la tomó ${whoText(task.claim)}`);
    if (task.assignedTo && task.assignedTo !== me.floor) throw new BoardError(`${id} está asignada a ${task.assignedTo}`);
    // Un frente no arranca hasta que estén terminados aquellos de los que depende
    const waiting = (task.dependsOn ?? []).filter((d) => doc.tasks.some((o) => o.id === d && o.status !== "done"));
    if (waiting.length) throw new BoardError(`${id} espera a ${waiting.join(", ")}: ${waiting.length > 1 ? "tienen" : "tiene"} que terminar antes`);
    task.status = "doing";
    task.claim = { ...me, run: text(run, 80) ?? task.claim?.run ?? null, at: task.claim?.at ?? now() };
    task.stalled = null;
    task.updatedAt = now();
    return task;
  },
  release(doc, { id, by = {}, force = false }) {
    const me = person(by);
    const task = find(doc, id);
    if (task.status !== "doing") throw new BoardError(`${id} no está en curso`);
    if (task.claim && !sameFloor(task.claim, me) && !force) throw new BoardError(`${id} la tiene ${whoText(task.claim)}: solo esa PC la suelta`);
    task.status = "todo";
    task.claim = null;
    task.updatedAt = now();
    return task;
  },
  /** Pasar un frente a otra PC (la que lo tenía se quedó sin cupo): se suelta y queda asignado a esa. */
  move(doc, { id, to }) {
    const task = find(doc, id);
    const floor = text(to, 80);
    if (!floor) throw new BoardError("Elegí a qué PC pasarla");
    if (task.status === "done") throw new BoardError(`${id} ya está terminada`);
    task.status = "todo";
    task.claim = null;
    task.assignedTo = floor;
    task.updatedAt = now();
    return task;
  },
  finish(doc, { id, by = {}, note = null, run = null, usd = null, tools = null, tokens = null, toolTokens = null }) {
    const me = person(by);
    const task = find(doc, id);
    if (task.status === "done") return task;
    if (task.claim && !sameFloor(task.claim, me)) throw new BoardError(`${id} la tiene ${whoText(task.claim)}: la termina esa PC`);
    task.status = "done";
    task.doneAt = now();
    task.doneBy = me;
    if (note !== null) task.note = text(note, 2000);
    addSpent(task, { run, usd, tools, tokens, toolTokens, floor: me.floor });
    task.stalled = null;
    task.updatedAt = now();
    return task;
  },
  /** Lo que una sesión lleva gastado en su frente y, si se frenó por falta de cupo, con qué herramienta. No lo termina. */
  report(doc, { id, by = {}, run = null, usd = null, tools = null, tokens = null, toolTokens = null, stalled = undefined }) {
    const me = person(by);
    const task = find(doc, id);
    if (task.claim && !sameFloor(task.claim, me)) throw new BoardError(`${id} la tiene ${whoText(task.claim)}`);
    addSpent(task, { run, usd, tools, tokens, toolTokens, floor: me.floor });
    if (stalled !== undefined) task.stalled = stalled ? { tool: text(stalled.tool, 60), floor: me.floor, text: text(stalled.text, 300), at: now() } : null;
    task.updatedAt = now();
    return task;
  },
  reopen(doc, { id }) {
    const task = find(doc, id);
    if (task.status !== "done") throw new BoardError(`${id} no está terminada`);
    task.status = "todo";
    task.claim = null;
    task.doneAt = null;
    task.doneBy = null;
    task.updatedAt = now();
    return task;
  },
  remove(doc, { id, by = {} }) {
    const me = person(by);
    const task = find(doc, id);
    if (task.status === "doing" && task.claim && !sameFloor(task.claim, me)) throw new BoardError(`${id} la está haciendo ${whoText(task.claim)}: no se quita`);
    doc.tasks = doc.tasks.filter((t) => t.id !== id);
    // Las que dependían de ella dejan de esperarla
    for (const t of doc.tasks) if ((t.dependsOn ?? []).includes(id)) t.dependsOn = t.dependsOn.filter((d) => d !== id);
    return { id };
  },
  /**
   * El tope de una PC (una oficina) en este proyecto, en tokens y/o en dólares; null lo saca. Lo que no se pasa
   * (`undefined`) queda como estaba.
   */
  office(doc, { floor, budgetUsd, budgetTokens }) {
    const name = text(floor, 80);
    if (!name) throw new BoardError("Falta el nombre de la PC");
    doc.offices ??= {};
    const was = doc.offices[name] ?? { budgetUsd: null, budgetTokens: null };
    const next = { budgetUsd: budgetUsd === undefined ? (was.budgetUsd ?? null) : money(budgetUsd), budgetTokens: budgetTokens === undefined ? (was.budgetTokens ?? null) : tokenCap(budgetTokens) };
    if (next.budgetUsd === null && next.budgetTokens === null) delete doc.offices[name];
    else {
      if (!doc.offices[name] && Object.keys(doc.offices).length >= MAX_OFFICES) throw new BoardError("Hay demasiadas PCs con tope en este proyecto");
      doc.offices[name] = next;
    }
    return { floor: name, ...next };
  },
};

/** Lo que dice el commit de cada operación (y el aviso, si después no entra). */
const MESSAGE = {
  create: (a) => `nueva tarea «${String(a.title ?? "").trim().slice(0, 60)}»`,
  createMany: (a) => `se sumaron ${a.fronts?.length ?? 0} frentes de una propuesta`,
  edit: (a) => `se editó ${a.id}`,
  claim: (a) => `${a.by?.floor ?? "una PC"} toma ${a.id}`,
  release: (a) => `se soltó ${a.id}`,
  move: (a) => `${a.id} pasa a ${a.to}`,
  finish: (a) => `se terminó ${a.id}`,
  report: (a) => `gasto de ${a.id}`,
  reopen: (a) => `se reabrió ${a.id}`,
  remove: (a) => `se quitó ${a.id}`,
  office: (a) => `tope de gasto de ${a.floor}`,
};

// ─── Lo hecho sin conexión: la cola y los avisos ────────────────────────────────────────────────────────────────

const localDir = (projectRoot) => join(projectRoot, ".opensoma", "tablero");
const queueFile = (projectRoot) => join(localDir(projectRoot), "pendientes.json");
const notesFile = (projectRoot) => join(localDir(projectRoot), "avisos.json");

function readList(file, key) {
  try {
    const v = JSON.parse(readFileSync(file, "utf8"))?.[key];
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
function writeList(projectRoot, file, key, list) {
  if (!list.length) return void rmSync(file, { force: true });
  mkdirSync(localDir(projectRoot), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify({ [key]: list }, null, 2)}\n`);
  renameSync(tmp, file);
}

/** Una tarea creada sin conexión todavía no tiene número: en la cola se la nombra por la clave de su creación. */
const REF = /^@[a-f0-9]{8}$/;
/**
 * Los argumentos de una operación de la cola, con las claves cambiadas por los números que ya se conocen.
 * @param {boolean} strict  una clave sin número es un error (la tarea no se llegó a crear); si no, se deja como está
 */
function resolve(args, ids, strict = true) {
  const one = (id) => {
    if (!REF.test(String(id))) return id;
    if (ids.has(id)) return ids.get(id);
    if (strict) throw new BoardError("la tarea de la que dependía no se llegó a crear");
    return id;
  };
  const out = { ...args };
  if (out.id !== undefined) out.id = one(out.id);
  if (Array.isArray(out.dependsOn)) out.dependsOn = out.dependsOn.map(one);
  if (out.patch && Array.isArray(out.patch.dependsOn)) out.patch = { ...out.patch, dependsOn: out.patch.dependsOn.map(one) };
  return out;
}

/**
 * La última copia del tablero con lo de la cola aplicado encima: lo que la persona ve mientras no hay conexión.
 * @returns {{ doc: object, pending: Set<string>, provisional: Map<string, string> }}  `pending`: las tareas con algo
 *   sin subir · `provisional`: el número provisorio de cada tarea creada sin conexión → su clave en la cola
 */
function offlineView(projectRoot) {
  const doc = parse(store.copyTip(projectRoot) ? store.show(projectRoot) : null);
  const ids = new Map();
  const pending = new Set();
  const provisional = new Map();
  for (const q of readList(queueFile(projectRoot), "ops")) {
    try {
      const args = resolve(q.args ?? {}, ids);
      const r = OPS[q.kind]?.(doc, args);
      if (q.kind === "create" && r?.id) {
        ids.set(`@${q.key}`, r.id);
        provisional.set(r.id, `@${q.key}`);
      }
      for (const id of q.kind === "createMany" ? (r ?? []).map((x) => x.id) : [r?.id ?? args.id]) if (id) pending.add(id);
    } catch {
      /* ya no cierra con la copia: se va a informar cuando se intente subir */
    }
  }
  return { doc, pending, provisional };
}

/** Guarda en la cola un cambio que no llegó al remoto. Devuelve lo que la operación informa, visto sobre la última copia. */
function enqueue(projectRoot, kind, args) {
  const queue = readList(queueFile(projectRoot), "ops");
  if (queue.length >= MAX_QUEUE) throw new Error("Hay demasiados cambios sin subir en esta PC: esperá a que vuelva la conexión");
  const view = offlineView(projectRoot);
  // Lo que se pide tiene que cerrar con lo que se ve (si no, se le dice ya a la persona)
  const result = OPS[kind](view.doc, args);
  // Las tareas creadas sin conexión se nombran por su clave: su número definitivo se sabe al subir
  const ref = (id) => view.provisional.get(id) ?? id;
  const stored = { ...args };
  if (stored.id !== undefined) stored.id = ref(stored.id);
  if (Array.isArray(stored.dependsOn)) stored.dependsOn = stored.dependsOn.map(ref);
  if (stored.patch && Array.isArray(stored.patch.dependsOn)) stored.patch = { ...stored.patch, dependsOn: stored.patch.dependsOn.map(ref) };
  writeList(projectRoot, queueFile(projectRoot), "ops", [...queue, { key: randomBytes(4).toString("hex"), kind, args: stored, at: now() }]);
  return Array.isArray(result) ? result : { ...result, pending: true };
}

/** Un cambio sobre lo último del remoto (se vuelve a aplicar si otra PC subió algo en el medio). */
function push(projectRoot, kind, args, hooks) {
  return store.apply(
    projectRoot,
    `Tablero: ${MESSAGE[kind](args)}`,
    (raw) => {
      const doc = parse(raw);
      const result = OPS[kind](doc, args);
      if (doc.tasks.length > MAX_TASKS) throw new BoardError(`El tablero del proyecto llegó a su tope (${MAX_TASKS} tareas): eliminá las que ya no sirven`);
      return { text: serialize(doc), result };
    },
    hooks,
  );
}

/**
 * Sube lo que quedó en la cola, en orden. Lo que ya no se puede (otra PC hizo algo que lo contradice) no entra y queda
 * como aviso. Si todavía no hay conexión, tira `OfflineError` y la cola queda como estaba.
 */
function flush(projectRoot) {
  const file = queueFile(projectRoot);
  if (!existsSync(file)) return;
  let queue = readList(file, "ops");
  const ids = new Map();
  const notes = [];
  try {
    while (queue.length) {
      const q = queue[0];
      try {
        if (!OPS[q.kind]) throw new BoardError("operación desconocida");
        const r = push(projectRoot, q.kind, resolve(q.args ?? {}, ids));
        if (q.kind === "create" && r?.id) ids.set(`@${q.key}`, r.id);
      } catch (err) {
        if (!(err instanceof BoardError)) throw err;
        notes.push({ at: now(), text: `No entró un cambio hecho sin conexión (${MESSAGE[q.kind]?.(q.args ?? {}) ?? q.kind}): ${err.message}` });
      }
      // Lo que ya subió sale de la cola; las claves de lo recién creado quedan resueltas, por si se corta a la mitad
      queue = queue.slice(1).map((x) => ({ ...x, args: resolve(x.args ?? {}, ids, false) }));
      writeList(projectRoot, file, "ops", queue);
    }
  } finally {
    if (notes.length) writeList(projectRoot, notesFile(projectRoot), "notes", [...readList(notesFile(projectRoot), "notes"), ...notes].slice(-MAX_NOTES));
  }
}

/** Los avisos de cambios hechos sin conexión que no entraron (la persona los descarta con `clearSharedNotes`). */
const readNotes = (projectRoot) =>
  readList(notesFile(projectRoot), "notes")
    .filter((n) => n && typeof n.text === "string")
    .map((n) => ({ at: String(n.at ?? ""), text: n.text.slice(0, 500) }));

/** Da por leídos los avisos de cambios que no entraron. */
export function clearSharedNotes(projectRoot) {
  rmSync(notesFile(projectRoot), { force: true });
  return { ok: true };
}

// ─── Leer ───────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * El tablero del proyecto. Intenta ponerse al día con el remoto (y subir lo que quedó sin subir); si no llega,
 * devuelve la última copia que tenía (`offline: true`) con lo de la cola aplicado encima, y el motivo.
 * @returns {{ tasks: object[], offices: object, costs: object, offline: boolean, error: string|null, shared: boolean, queued: number, notes: { at: string, text: string }[] }}
 *   `costs`: lo gastado, sumando todas las PCs (`boardCosts`) · `shared: false`: el proyecto no tiene repositorio remoto (no hay tablero compartido) · `queued`: cuántos cambios
 *   de esta PC esperan conexión (sus tareas vienen con `pending: true`) · `notes`: cambios hechos sin conexión que
 *   no entraron
 */
export function sharedBoard(projectRoot) {
  try {
    remoteOf(projectRoot);
  } catch (err) {
    return { tasks: [], offices: {}, costs: boardCosts(null), offline: false, error: err.message, shared: false, queued: 0, notes: [] };
  }
  try {
    flush(projectRoot);
    const { tip } = store.fetch(projectRoot);
    const doc = parse(tip ? store.show(projectRoot, tip) : null);
    return { tasks: withProgram(doc.tasks), offices: doc.offices, costs: boardCosts(doc), offline: false, error: null, shared: true, queued: 0, notes: readNotes(projectRoot) };
  } catch (err) {
    const view = offlineView(projectRoot);
    const tasks = withProgram(view.doc.tasks).map((t) => (view.pending.has(t.id) ? { ...t, pending: true } : t));
    return { tasks, offices: view.doc.offices, costs: boardCosts(view.doc), offline: true, error: err.message, shared: true, queued: readList(queueFile(projectRoot), "ops").length, notes: readNotes(projectRoot) };
  }
}

/** El commit del tablero en el remoto, sin bajarlo (un solo viaje a la red): para saber si cambió. null si no hay o no se llega. */
export function sharedBoardTip(projectRoot) {
  try {
    return store.fetch(projectRoot).tip;
  } catch {
    return null;
  }
}

/** Cuánto le queda para gastar a una sesión de `floor` que va a trabajar `id`, con el tablero como está ahora en el remoto. */
export function launchBudget(projectRoot, id, floor) {
  const board = sharedBoard(projectRoot);
  return { ...remainingBudget(board, id, floor), offline: board.offline };
}

/** ¿Este proyecto ya usa el tablero compartido? (alguna vez se bajó): es un proyecto que se trabaja entre varias PCs. */
export function usesSharedBoard(projectRoot) {
  try {
    return Boolean(store.copyTip(projectRoot));
  } catch {
    return false;
  }
}

/** Quién subió qué al tablero y cuándo (de la última copia que se bajó; la más nueva primero). Para la auditoría. */
export function sharedBoardHistory(projectRoot, opts) {
  return store.history(projectRoot, opts);
}

// ─── Cambiar ────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Hace un cambio en el tablero: sube primero lo que hubiera quedado sin subir, y después este. Si no hay conexión, lo
 * deja en la cola (y devuelve lo que informa, con `pending: true`).
 * @param {{ beforePush?: (attempt: number) => void }} [hooks]  para las pruebas
 */
function change(projectRoot, kind, args, hooks) {
  try {
    flush(projectRoot);
    return push(projectRoot, kind, args, hooks);
  } catch (err) {
    if (!(err instanceof OfflineError)) throw err;
    return enqueue(projectRoot, kind, args);
  }
}

/**
 * Crea un trabajo del proyecto (un frente).
 * @param {{ title: string, description?: string|null, dependsOn?: string[], assignedTo?: string|null, deliverables?: string|null, budgetUsd?: number|null, by?: object }} input
 */
export function createSharedTask(projectRoot, input, hooks) {
  const t = text(input?.title, 200);
  if (!t || t.length < 3) throw new BoardError("Escribí un título para la tarea");
  return change(projectRoot, "create", { ...input, title: t }, hooks);
}

/**
 * Crea varios frentes de una vez (una propuesta aprobada, `board/plan.mjs`), en **un solo cambio** del tablero: o
 * entran todos o ninguno. Entre ellos se nombran por una clave propia (`key`), que acá se cambia por el número que
 * le toca a cada uno.
 * @param {{ key: string, title: string, description?: string|null, deliverables?: string|null, dependsOn?: string[], assignedTo?: string|null, budgetUsd?: number|null }[]} fronts
 * @returns {{ key: string, id: string, title: string }[]}
 */
export function createSharedTasks(projectRoot, fronts, { by = {} } = {}, hooks) {
  if (!Array.isArray(fronts) || !fronts.length) throw new BoardError("No hay frentes para sumar");
  return change(projectRoot, "createMany", { fronts, by }, hooks);
}

/** Cambia el título, la descripción o lo del frente (de qué depende, a qué PC le toca, qué entrega, su tope). Lo que no se pasa, queda. */
export function editSharedTask(projectRoot, id, patch, hooks) {
  return change(projectRoot, "edit", { id, patch: Object.fromEntries(Object.entries(patch ?? {}).filter(([, v]) => v !== undefined)) }, hooks);
}

/**
 * Toma una tarea para esta PC (pasa a «en curso»). Si ya la tiene otra PC, no se puede: es justo lo que evita que dos
 * oficinas hagan lo mismo.
 * @param {{ by: { account?: string|null, floor?: string|null }, run?: string|null }} opts  `run`: la sesión que la trabaja
 */
export function claimSharedTask(projectRoot, id, { by = {}, run = null } = {}, hooks) {
  if (!TASK_ID.test(String(id))) throw new BoardError("Tarea inválida");
  if (!person(by).floor) throw new BoardError("No se sabe qué PC la toma");
  return change(projectRoot, "claim", { id, by, run }, hooks);
}

/** Suelta una tarea (vuelve a «por hacer»). La suelta la PC que la tiene; otra solo con `force` (una PC que ya no está). */
export function releaseSharedTask(projectRoot, id, { by = {}, force = false } = {}, hooks) {
  return change(projectRoot, "release", { id, by, force }, hooks);
}

/** Pasa un frente a otra PC: se suelta (si estaba en curso) y queda asignado a `to`. */
export function moveSharedTask(projectRoot, id, { to, by = {} } = {}, hooks) {
  return change(projectRoot, "move", { id, to, by }, hooks);
}

/**
 * Da una tarea por terminada, con una nota opcional (qué quedó, dónde) y lo que gastó la sesión que la hizo.
 * @param {{ by?: object, note?: string|null, run?: string|null, usd?: number|null, tools?: Record<string, number>|null }} [opts]  `tools`: cuánto gastó cada herramienta
 */
export function finishSharedTask(projectRoot, id, { by = {}, note = null, run = null, usd = null, tools = null, tokens = null, toolTokens = null } = {}, hooks) {
  return change(projectRoot, "finish", { id, by, note, run, usd, tools, tokens, toolTokens }, hooks);
}

/**
 * Lo que una sesión lleva gastado en su frente, sin terminarlo, y si se frenó porque su herramienta se quedó sin cupo.
 * @param {{ by?: object, run?: string|null, usd?: number|null, tools?: Record<string, number>|null, stalled?: { tool?: string, text?: string }|null }} [opts]
 */
export function reportSharedTask(projectRoot, id, { by = {}, run = null, usd = null, tools = null, tokens = null, toolTokens = null, stalled } = {}, hooks) {
  return change(projectRoot, "report", { id, by, run, usd, tools, tokens, toolTokens, ...(stalled !== undefined ? { stalled } : {}) }, hooks);
}

/** Vuelve a abrir una tarea terminada. */
export function reopenSharedTask(projectRoot, id, _opts = {}, hooks) {
  return change(projectRoot, "reopen", { id }, hooks);
}

/** Saca una tarea del tablero. Una que está en curso en otra PC no se saca. */
export function removeSharedTask(projectRoot, id, { by = {} } = {}, hooks) {
  return change(projectRoot, "remove", { id, by }, hooks);
}

/** El tope de gasto de una PC (una oficina) en este proyecto, en dólares; null lo saca. */
export function setOfficeBudget(projectRoot, floor, budget, hooks) {
  // `budget`: un número (dólares, como antes) o `{ budgetUsd?, budgetTokens? }` (lo que no viene, queda como estaba)
  const b = budget && typeof budget === "object" ? { budgetUsd: budget.budgetUsd, budgetTokens: budget.budgetTokens } : { budgetUsd: budget };
  return change(projectRoot, "office", { floor, ...b }, hooks);
}
