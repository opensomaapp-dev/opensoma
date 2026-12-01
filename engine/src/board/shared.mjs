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
 * **La marcha del proyecto.** Cada operación deja un evento en el **registro** del tablero (`log`: quién tomó, soltó,
 * terminó o frenó qué) y lleva los **tiempos** de cada frente (`times`: cuánto trabajó, cuánto estuvo sin cupo o
 * esperando a una persona). El proyecto puede tener una **fecha objetivo** (`deadline`). Con eso `board/insight.mjs`
 * arma la línea de tiempo, la salud de cada frente y el avance contra la fecha, sin preguntarle nada a las otras PCs.
 * Cada sesión deja además **qué archivos tocó** su frente (`work`) y cuánto de su consumo fue **repetir** trabajo
 * (`redoTokens`, `roles`): de ahí salen los choques entre frentes antes de integrar y la eficiencia del consumo.
 *
 * **Pedidos entre oficinas** (`requests`). Una oficina necesita algo que hace (o va a hacer) otra: un dato, un
 * archivo, una decisión, lo que sea. El pedido queda en el tablero (`ask`), a la vista de todas las PCs. La otra lo
 * **responde** (`answer`) o dice que **todavía no está** y qué frente lo va a entregar (`hold`): ahí queda en espera,
 * y cuando ese frente se termina **se responde solo** con lo que entregó. Quien pidió recibe la respuesta en la
 * consulta que lo frenaba y su sesión sigue (`board/requests.mjs`). Todo deja su evento en el registro.
 *
 * **Backlog y sprints.** Para la persona, este tablero es el **backlog** del proyecto y cada tarea un **ítem** (en el
 * código siguen siendo tareas y frentes). Los sprints **salen de las dependencias**: el sprint en curso es todo lo que
 * hoy se puede hacer, y crece a medida que se entregan ítems: lo que esperaba a un ítem se destraba **cuando ese ítem
 * se termina** (no hace falta cerrar el sprint), y su sesión parte de lo del último sprint más las ramas de aquellos de
 * los que depende (`itemBase` en `run/project-task.mjs`). **Cerrar el sprint** (`closeSprint`) junta todo lo
 * terminado en una rama y abre **un solo pull request** para la persona (`board/sprint.mjs`); `sprint` en la tarea dice
 * en qué sprint se cerró, y el sprint guarda su rama y su PR (`branch`, `pr`). Lo que no se terminó pasa al sprint
 * que sigue. Cada cierre deja su **retro** (`board/retro.mjs`): los hechos del sprint y las acciones que una persona
 * acepta o descarta. Un tablero de antes de los sprints sigue andando: lo que ya estaba terminado cuenta como cerrado.
 *
 * Corre `git` contra la red: llamarlo desde un proceso aparte (`engineCall` en el panel).
 */
import { randomBytes } from "node:crypto";
import { cleanLook } from "../lib/office-looks.mjs";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { remoteOf } from "../run/relay.mjs";
import { boardInsight } from "./insight.mjs";
import { buildRetro } from "./retro.mjs";
import { OfflineError, sharedRef } from "./shared-ref.mjs";

export { OfflineError };

export const BOARD_REF = "refs/opensoma/tablero";
/** Cada cuánto avisa que sigue una PC que ayuda, y desde cuándo sin aviso la dueña puede recuperar la tarea. */
export const HELP_ALIVE_MS = 5 * 60_000;
export const HELP_STALE_MS = 20 * 60_000;
/** La última señal de quien ayuda (al tomarla o su último aviso). */
export function helpSeen(h) {
  const t = Date.parse(h?.helper?.seen ?? h?.helper?.at ?? "");
  return Number.isFinite(t) ? t : null;
}
/** ¿La PC que ayuda dejó de dar señales? */
export function helpStale(h, at = Date.now()) {
  const seen = helpSeen(h);
  return h?.status === "doing" && (seen === null || at - seen >= HELP_STALE_MS);
}
const FILE = "tablero.json";
const STATUSES = ["todo", "doing", "done"];
const TASK_ID = /^P-\d{1,6}$/;
const RUN_ID = /^[\w-]{4,64}$/;
const MAX_TASKS = 2000;
const MAX_QUEUE = 200;
const MAX_NOTES = 20;
const MAX_OFFICES = 100;
/** Cuántos eventos guarda el registro (los más nuevos): viaja entero en cada cambio, no puede crecer sin fin */
const MAX_LOG = 200;
const LOG_KINDS = ["created", "planned", "claimed", "released", "moved", "finished", "reopened", "removed", "stalled", "resumed", "waiting", "answered", "deadline", "integrated", "requested", "request_waiting", "request_answered", "request_cancelled", "sprint_closed", "help_lent", "help_taken", "help_done", "help_failed"];
/** Cuántos sprints cerrados se guardan (los más nuevos), y cuántas acciones tiene como mucho una retro */
const MAX_SPRINTS = 100;
const MAX_ACTIONS = 40;
const ACTION_STATUSES = ["open", "accepted", "discarded"];
/** Los pedidos entre oficinas: su número, sus estados y cuántos se guardan (los resueltos más viejos se van primero) */
const REQUEST_ID = /^R-\d{1,6}$/;
const REQUEST_STATUSES = ["open", "waiting", "answered"];
/** Cuántos mensajes de la charla de un pedido se guardan (los más nuevos). */
const MAX_MESSAGES = 40;
const MAX_REQUESTS = 300;
const QUESTION_ID = /^[a-z0-9]{10}$/;
const MAX_FILES = 150;
const MAX_USES = 60;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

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
 * Y su **sprint**: el número en que se cerró o, si todavía no, en cuál le toca (el que está en curso si ya se puede
 * hacer, aunque aquello de lo que depende esté terminado y sin cerrar; uno más por cada ítem sin terminar del que
 * depende, en cadena).
 * No toca el tablero: se calcula al leerlo.
 * @param {object[]} tasks
 * @param {number|null} [current]  el sprint en curso (si no se pasa, sale de las tareas: el último cerrado + 1)
 * @returns {object[]}  las mismas tareas con `waitingFor: string[]` (de las que depende y no terminaron),
 *   `waitingClose: string[]` (terminaron y todavía no se cerró su sprint: la sesión parte de sus ramas),
 *   `closed: boolean`, `sprint: number`,
 *   `blocks: string[]`, `order: number` (1 = primero), `contracts: string[]` y `expects: { from: string, file: string }[]`
 */
export function withProgram(tasks, current = null) {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const deps = (t) => (t.dependsOn ?? []).filter((d) => byId.has(d));
  const cur = current ?? Math.max(0, ...tasks.map((t) => (isClosed(t) ? t.sprint : 0))) + 1;
  // A cuántas entregas está de poder hacerse: 0 si no espera a nada sin terminar (con un ciclo no se cuelga: corta ahí)
  const wave = new Map();
  const waveOf = (t, path = new Set()) => {
    if (wave.has(t.id)) return wave.get(t.id);
    if (path.has(t.id)) return 0;
    path.add(t.id);
    const w = deps(t).map((d) => byId.get(d)).filter((d) => d.status !== "done").reduce((m, d) => Math.max(m, waveOf(d, path) + 1), 0);
    path.delete(t.id);
    wave.set(t.id, w);
    return w;
  };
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
    waitingClose: deps(t).filter((d) => byId.get(d).status === "done" && !isClosed(byId.get(d))),
    closed: isClosed(t),
    sprint: isClosed(t) ? t.sprint : cur + waveOf(t),
    blocks: t.status === "done" ? [] : tasks.filter((o) => o.status !== "done" && (o.dependsOn ?? []).includes(t.id)).map((o) => o.id),
    order: order.get(t.id),
    contracts: contractFiles(t.deliverables),
    expects: deps(t).flatMap((d) => contractFiles(byId.get(d).deliverables).map((file) => ({ from: d, file }))),
  }));
}

/** ¿Ya entró en un cierre de sprint? (terminada y con su número de sprint) */
function isClosed(t) {
  return t?.status === "done" && Number.isInteger(t.sprint);
}

/** El sprint en curso: el que sigue al último cerrado. */
export function currentSprint(doc) {
  return Math.max(0, ...(doc?.sprints ?? []).map((s) => s.n), ...(doc?.tasks ?? []).map((t) => (isClosed(t) ? t.sprint : 0))) + 1;
}

/**
 * Los sprints del proyecto, para mostrar: el que está en curso (con su objetivo y cuánto hay terminado para cerrar),
 * los objetivos de los que vienen y los que ya cerraron, con su retro.
 * @returns {{ current: number, goal: string|null, goals: Record<string, string>, closable: number, history: object[] }}
 */
export function sprintView(doc) {
  const current = currentSprint(doc);
  return {
    current,
    goal: doc?.goals?.[current] ?? null,
    goals: doc?.goals ?? {},
    closable: (doc?.tasks ?? []).filter((t) => t.status === "done" && !isClosed(t)).length,
    history: doc?.sprints ?? [],
  };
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

const empty = () => ({ version: 1, seq: 0, tasks: [], offices: {}, log: [], deadline: null, requests: [], reqSeq: 0, sprints: [], goals: {}, loose: cleanLoose(null), helps: [], helpSeq: 0, helpers: {} });

/** Una duración acumulada en milisegundos: un entero de cero para arriba. */
const duration = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.min(Math.round(n), 1e12) : 0;
};
const count = (v) => Math.min(duration(v), 100_000);
/** Los tiempos de un frente: cuándo se tomó por primera vez, cuánto trabajó y cuánto estuvo frenado. */
const cleanTimes = (t) =>
  t && typeof t === "object"
    ? { startedAt: text(t.startedAt, 40), releasedAt: text(t.releasedAt, 40), workedMs: duration(t.workedMs), stalledMs: duration(t.stalledMs), waitingMs: duration(t.waitingMs), stalls: count(t.stalls), reopened: count(t.reopened), ...(t.stallTools && typeof t.stallTools === "object" ? { stallTools: cleanCounts(t.stallTools) } : {}) }
    : null;
/** Cuántas veces pasó algo con cada herramienta: `{ herramienta: veces }`, saneado. */
function cleanCounts(v) {
  const out = {};
  for (const [tool, n] of Object.entries(v && typeof v === "object" && !Array.isArray(v) ? v : {}).slice(0, 12)) {
    const name = text(tool, 60);
    if (name && count(n)) out[name] = count(n);
  }
  return out;
}
/** Un número de sprint: un entero de 0 (lo de antes de los sprints) para arriba, o null. */
const sprintNumber = (v) => (Number.isInteger(v) && v >= 0 && v <= 100_000 ? v : null);
/** Datos que escribió otra PC (los hechos de una retro), saneados: solo texto corto, números y listas con tope. */
function cleanJson(v, depth = 0) {
  if (typeof v === "string") return v.slice(0, 300);
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (typeof v === "boolean" || v === null) return v;
  if (depth >= 5 || typeof v !== "object") return null;
  if (Array.isArray(v)) return v.slice(0, 40).map((x) => cleanJson(x, depth + 1));
  return Object.fromEntries(Object.entries(v).slice(0, 40).map(([k, x]) => [String(k).slice(0, 60), cleanJson(x, depth + 1)]));
}
/** Una acción de una retro: qué cambiar, de dónde salió (opensoma o el equipo) y qué decidió la persona. */
function cleanAction(a) {
  const body = text(a?.text, 600);
  const id = text(a?.id, 120);
  if (!a || typeof a !== "object" || !body || !id) return null;
  return {
    id,
    kind: text(a.kind, 40) ?? "otro",
    source: a.source === "equipo" ? "equipo" : "auto",
    params: a.params && typeof a.params === "object" ? cleanJson(a.params, 3) : {},
    text: body,
    status: ACTION_STATUSES.includes(a.status) ? a.status : "open",
    ...(a.by ? { by: person(a.by), at: text(a.at, 40) } : {}),
  };
}
const cleanRetro = (r) =>
  r && typeof r === "object" && r.facts && typeof r.facts === "object"
    ? { at: text(r.at, 40), facts: cleanJson(r.facts), actions: (Array.isArray(r.actions) ? r.actions : []).map(cleanAction).filter(Boolean).slice(0, MAX_ACTIONS) }
    : null;
/** Números de ítems del tablero, sin repetir. */
const cleanIds = (v) => [...new Set((Array.isArray(v) ? v : []).map(String).filter((id) => TASK_ID.test(id)))].slice(0, 500);
/** Los sprints cerrados, saneados y en orden. */
const SPRINT_BRANCH = /^[\w./-]{1,120}$/;
/** El pull request de un sprint: `{ url, number }` (solo de GitHub y parecidos: un link https). */
function cleanPr(v) {
  const url = typeof v?.url === "string" && /^https:\/\/[^\s]{1,300}$/.test(v.url) ? v.url : null;
  if (!url) return null;
  const number = Number.isInteger(v.number) && v.number > 0 ? v.number : null;
  return { url, number };
}
function cleanSprints(v) {
  const out = [];
  for (const s of Array.isArray(v) ? v : []) {
    const n = sprintNumber(s?.n);
    if (!n || out.some((x) => x.n === n)) continue;
    out.push({
      n,
      goal: text(s.goal, 300),
      closedAt: text(s.closedAt, 40),
      closedBy: person(s.closedBy),
      items: cleanIds(s.items),
      carried: cleanIds(s.carried),
      opened: cleanIds(s.opened),
      run: RUN_ID.test(String(s.run ?? "")) ? String(s.run) : null,
      // La rama con todo lo del sprint (la del pull request) y el pull request que se abrió
      branch: typeof s.branch === "string" && SPRINT_BRANCH.test(s.branch) ? s.branch : null,
      pr: cleanPr(s.pr),
      retro: cleanRetro(s.retro),
    });
  }
  return out.sort((a, b) => a.n - b.n).slice(-MAX_SPRINTS);
}
/** El objetivo de cada sprint: `{ número: texto }`. */
function cleanGoals(v) {
  const out = {};
  for (const [n, g] of Object.entries(v && typeof v === "object" && !Array.isArray(v) ? v : {}).slice(0, 200)) {
    const goal = text(g, 300);
    if (sprintNumber(Number(n)) && goal) out[String(Number(n))] = goal;
  }
  return out;
}
/** Rutas de archivos del proyecto, saneadas: con barras hacia adelante, sin salir de la carpeta y sin repetir. */
function cleanPaths(v, max) {
  const out = [];
  for (const p of Array.isArray(v) ? v : []) {
    const path = String(p ?? "").replace(/\\/g, "/").trim();
    if (path && path.length <= 300 && !path.startsWith("/") && !path.split("/").includes("..") && !/[\u0000-\u001f]/.test(path) && !out.includes(path)) out.push(path);
    if (out.length >= max) break;
  }
  return out;
}
/**
 * Lo que tocó un frente: los archivos que cambió su sesión (`files`) y los que **usan** lo que cambió (`uses`, del
 * mapa de impacto). `more`: cambió más archivos de los que se guardan.
 */
const cleanWork = (w) => (w && typeof w === "object" && Array.isArray(w.files) ? { run: text(w.run, 80), at: text(w.at, 40), files: cleanPaths(w.files, MAX_FILES), uses: cleanPaths(w.uses, MAX_USES), more: Boolean(w.more) } : null);
/** El consumo de una sesión por rol y herramienta: `{ rol: { herramienta: { tokens, steps, redo } } }` (`redo`: pasos repetidos). */
function cleanRoles(v) {
  const out = {};
  for (const [role, tools] of Object.entries(v && typeof v === "object" && !Array.isArray(v) ? v : {}).slice(0, 16)) {
    const name = text(role, 60);
    if (!name || !tools || typeof tools !== "object") continue;
    const row = {};
    for (const [tool, n] of Object.entries(tools).slice(0, 8)) {
      const t = text(tool, 60);
      if (t && n && typeof n === "object") row[t] = { tokens: tokenCount(n.tokens), steps: count(n.steps), redo: count(n.redo) };
    }
    if (Object.keys(row).length) out[name] = row;
  }
  return out;
}
/** La fecha objetivo del proyecto: «AAAA-MM-DD» de un día que existe, o null. */
const cleanDate = (v) => (DATE.test(String(v ?? "")) && !Number.isNaN(Date.parse(`${v}T12:00:00`)) ? String(v) : null);
/** El registro, saneado (lo escribe otra PC). */
function cleanLog(v) {
  const out = [];
  for (const e of Array.isArray(v) ? v.slice(-MAX_LOG) : []) {
    if (!e || typeof e !== "object" || !LOG_KINDS.includes(e.kind) || Number.isNaN(Date.parse(e.at))) continue;
    const id = e.id !== null && e.id !== undefined && (TASK_ID.test(String(e.id)) || REQUEST_ID.test(String(e.id))) ? String(e.id) : null;
    out.push({ at: text(e.at, 40), kind: e.kind, id, title: text(e.title, 200), floor: text(e.floor, 80), account: text(e.account, 200), ...(e.to ? { to: text(e.to, 80) } : {}), ...(e.text ? { text: text(e.text, 300) } : {}) });
  }
  return out;
}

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
function cleanSpent(s, max = 50) {
  const runs = {};
  for (const [id, r] of Object.entries(s?.runs && typeof s.runs === "object" ? s.runs : {}).slice(0, max)) {
    const n = Number(r?.usd);
    if (RUN_ID.test(id) && Number.isFinite(n) && n >= 0) runs[id] = { usd: usd4(n), floor: text(r.floor, 80), tools: cleanTools(r.tools), tokens: tokenCount(r.tokens), toolTokens: cleanToolTokens(r.toolTokens), loops: count(r.loops), redoTokens: tokenCount(r.redoTokens), roles: cleanRoles(r.roles) };
  }
  return { usd: usd4(Object.values(runs).reduce((a, r) => a + r.usd, 0)), tokens: Object.values(runs).reduce((a, r) => a + r.tokens, 0), runs };
}

const MAX_LOOSE = 200;
/**
 * Lo que gastaron las sesiones del proyecto **que no salieron de un ítem** (la planificación que arma el backlog, una
 * sesión suelta): también es consumo del proyecto, y sin esto la pantalla de costos quedaba en cero aunque se hubiera
 * gastado. Va por sesión, como lo de los ítems (una que informa dos veces no suma doble). Si son demasiadas, las más
 * viejas se juntan en `rest` (el total por PC y por herramienta), así el total no baja.
 */
export function cleanLoose(v) {
  const spent = cleanSpent({ runs: v?.runs }, MAX_LOOSE * 2);
  const rest = { usd: 0, tokens: 0, floors: {}, tools: {} };
  const add = (map, key, usd, tokens) => {
    const k = text(key, 80) ?? "—";
    const was = map[k] ?? { usd: 0, tokens: 0 };
    map[k] = { usd: usd4(was.usd + usd), tokens: was.tokens + tokens };
  };
  const old = v?.rest && typeof v.rest === "object" ? v.rest : {};
  for (const [k, r] of Object.entries(old.floors && typeof old.floors === "object" ? old.floors : {}).slice(0, MAX_OFFICES)) add(rest.floors, k, money(r?.usd) ?? 0, tokenCount(r?.tokens));
  for (const [k, r] of Object.entries(old.tools && typeof old.tools === "object" ? old.tools : {}).slice(0, 24)) add(rest.tools, k, money(r?.usd) ?? 0, tokenCount(r?.tokens));
  // Las sesiones van por id, que empieza con la fecha: las más viejas primero
  const ids = Object.keys(spent.runs).sort();
  for (const id of ids.slice(0, Math.max(0, ids.length - MAX_LOOSE))) {
    const r = spent.runs[id];
    add(rest.floors, r.floor, r.usd, r.tokens);
    for (const tool of new Set([...Object.keys(r.tools), ...Object.keys(r.toolTokens)])) add(rest.tools, tool, r.tools[tool] ?? 0, r.toolTokens[tool] ?? 0);
    delete spent.runs[id];
  }
  rest.usd = usd4(Object.values(rest.floors).reduce((a, r) => a + r.usd, 0));
  rest.tokens = Object.values(rest.floors).reduce((a, r) => a + r.tokens, 0);
  const runs = Object.values(spent.runs);
  return {
    usd: usd4(rest.usd + runs.reduce((a, r) => a + r.usd, 0)),
    tokens: rest.tokens + runs.reduce((a, r) => a + r.tokens, 0),
    runs: spent.runs,
    rest,
  };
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
  // Un tablero de antes de los sprints: lo que ya estaba terminado cuenta como cerrado (si no, frenaría a lo que sigue)
  const legacy = !Array.isArray(doc.sprints);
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
      // Qué oficio pide (el tipo de trabajo, en palabras): con eso Pisos sugiere qué equipo lo puede hacer
      craft: text(t.craft, 60),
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
      // Su sesión espera a una persona (una aprobación, una consulta), y los tiempos que lleva
      waiting: t.waiting && typeof t.waiting === "object" ? { floor: text(t.waiting.floor, 80), text: text(t.waiting.text, 300), at: text(t.waiting.at, 40) } : null,
      times: cleanTimes(t.times),
      // Qué archivos tocó su sesión, y cuándo entró en una integración
      work: cleanWork(t.work),
      integratedAt: text(t.integratedAt, 40),
      // En qué sprint se cerró (null: todavía no)
      sprint: t.status === "done" ? (sprintNumber(t.sprint) ?? (legacy ? 0 : null)) : null,
      updatedAt: text(t.updatedAt, 40),
    }));
  const seq = Math.max(Number(doc.seq) || 0, ...tasks.map((t) => Number(t.id.slice(2))), 0);
  const offices = {};
  for (const [name, o] of Object.entries(doc.offices && typeof doc.offices === "object" ? doc.offices : {}).slice(0, MAX_OFFICES)) {
    const floor = text(name, 80);
    if (floor && o && typeof o === "object" && (money(o.budgetUsd) !== null || tokenCap(o.budgetTokens) !== null)) offices[floor] = { budgetUsd: money(o.budgetUsd), budgetTokens: tokenCap(o.budgetTokens) };
  }
  const requests = cleanRequests(doc.requests);
  const reqSeq = Math.max(Number(doc.reqSeq) || 0, ...requests.map((r) => Number(r.id.slice(2))), 0);
  return { version: 1, seq, tasks, offices, log: cleanLog(doc.log), deadline: cleanDate(doc.deadline), requests, reqSeq, sprints: cleanSprints(doc.sprints), goals: cleanGoals(doc.goals), loose: cleanLoose(doc.loose), ...helpsOf(doc) };
}

/**
 * **La ayuda entre oficinas** (*swarming*): una sesión que trabaja un ítem le **presta** a una oficina libre una de
 * sus tareas internas (una que todavía no empezó y no espera a otra). La otra PC la hace en su rama, partiendo de la
 * rama del ítem, y la sube; la sesión dueña la junta y la pasa por su revisión. Estados: `open` (prestada, nadie la
 * tomó), `doing` (la tomó otra PC), `done` (la terminó y subió su rama), `failed` (no pudo: la hace la dueña),
 * `merged` (la dueña ya la juntó), `cancelled` (la dueña la recuperó antes de que la tomaran).
 */
const HELP_ID = /^A-\d{1,6}$/;
const HELP_STATUSES = ["open", "doing", "done", "failed", "merged", "cancelled"];
const MAX_HELPS = 300;
const BRANCH = /^[\w./-]{1,200}$/;
const SHA = /^[0-9a-f]{7,64}$/;
function cleanHelps(v) {
  const out = [];
  for (const h of Array.isArray(v) ? v : []) {
    if (!h || typeof h !== "object" || !HELP_ID.test(String(h.id)) || !TASK_ID.test(String(h.item)) || !text(h.task, 40)) continue;
    const branch = (b) => (BRANCH.test(String(b ?? "")) && !String(b).includes("..") ? String(b) : null);
    const sha = (s) => (SHA.test(String(s ?? "")) ? String(s) : null);
    out.push({
      id: String(h.id),
      // El ítem del backlog y la tarea interna de su sesión que se presta
      item: String(h.item),
      task: text(h.task, 40),
      title: text(h.title, 200) ?? text(h.task, 40),
      text: text(h.text, 8000),
      // Qué rol del equipo dueño la hace, ese equipo y sus packs (la otra PC busca o instala uno con ese rol)
      role: text(h.role, 60),
      team: text(h.team, 80),
      packs: (Array.isArray(h.packs) ? h.packs : []).map((p) => text(p, 64)).filter(Boolean).slice(0, 12),
      // De dónde parte: la rama de la sesión dueña en el remoto, en ese commit
      base: branch(h.base),
      sha: sha(h.sha),
      owner: { ...person(h.owner), run: RUN_ID.test(String(h.owner?.run ?? "")) ? String(h.owner.run) : null },
      helper: h.helper && typeof h.helper === "object" ? { ...person(h.helper), run: RUN_ID.test(String(h.helper.run ?? "")) ? String(h.helper.run) : null, at: text(h.helper.at, 40), ...(text(h.helper.seen, 40) ? { seen: text(h.helper.seen, 40) } : {}) } : null,
      status: HELP_STATUSES.includes(h.status) ? h.status : "open",
      // Lo que entregó: su rama en el remoto y su commit; o por qué no pudo
      result: h.result && typeof h.result === "object" ? { branch: branch(h.result.branch), sha: sha(h.result.sha), note: text(h.result.note, 2000) } : null,
      createdAt: text(h.createdAt, 40),
      updatedAt: text(h.updatedAt, 40),
    });
  }
  // Si son demasiadas, se van primero las ya resueltas más viejas
  const settled = (h) => ["merged", "cancelled", "failed"].includes(h.status);
  while (out.length > MAX_HELPS) {
    const i = out.findIndex(settled);
    out.splice(i === -1 ? 0 : i, 1);
  }
  return out;
}
/** Las oficinas que se ofrecen para ayudar: `{ PC: { idle, team, at } }` (`idle`: terminó lo suyo y no tiene qué tomar). */
function cleanHelpers(v) {
  const out = {};
  for (const [name, o] of Object.entries(v && typeof v === "object" && !Array.isArray(v) ? v : {}).slice(0, MAX_OFFICES)) {
    const floor = text(name, 80);
    if (floor && o && typeof o === "object" && o.idle === true) out[floor] = { idle: true, team: text(o.team, 80), at: text(o.at, 40) };
  }
  return out;
}

/** Los pedidos entre oficinas, saneados. Si son demasiados, se van los resueltos más viejos. */
function cleanRequests(v) {
  const out = [];
  for (const r of Array.isArray(v) ? v : []) {
    if (!r || typeof r !== "object" || !REQUEST_ID.test(String(r.id)) || !text(r.text, 2000)) continue;
    const a = r.answer && typeof r.answer === "object" && text(r.answer.text, 4000) ? r.answer : null;
    out.push({
      id: String(r.id),
      text: text(r.text, 2000),
      from: person(r.from),
      // A quién se le pide: una PC, o null (a cualquiera que lo tenga)
      to: text(r.to, 80),
      // Para qué es en la oficina que pide: su sesión, la consulta que la frena, la tarea y el rol que preguntó
      run: RUN_ID.test(String(r.run ?? "")) ? String(r.run) : null,
      question: QUESTION_ID.test(String(r.question ?? "")) ? String(r.question) : null,
      task: text(r.task, 40),
      role: text(r.role, 80),
      // Cómo vistió la persona a su Vos en la oficina que pide: así su visita se ve igual en la sala de la otra
      look: cleanLook(r.look),
      status: a ? "answered" : REQUEST_STATUSES.includes(r.status) && r.status !== "answered" ? r.status : "open",
      // En espera: el frente que lo va a entregar, y lo que dijo quien lo dejó en espera
      waitingFor: TASK_ID.test(String(r.waitingFor ?? "")) ? String(r.waitingFor) : null,
      hold: r.hold && typeof r.hold === "object" ? { text: text(r.hold.text, 600), by: person(r.hold.by), at: text(r.hold.at, 40) } : null,
      // La charla de la videollamada entre las dos oficinas mientras se resuelve (lo que se dicen antes de la respuesta)
      messages: (Array.isArray(r.messages) ? r.messages : [])
        .filter((m) => m && typeof m === "object" && text(m.text, 1000))
        .slice(-MAX_MESSAGES)
        .map((m) => ({ text: text(m.text, 1000), by: person(m.by), at: text(m.at, 40), ...(m.busy === true ? { busy: true } : {}), ...(m.accepted === true ? { accepted: true } : {}), ...(m.ended === true ? { ended: true } : {}) })),
      answer: a ? { text: text(a.text, 4000), files: cleanPaths(a.files, 20), by: person(a.by), at: text(a.at, 40), front: TASK_ID.test(String(a.front ?? "")) ? String(a.front) : null, auto: Boolean(a.auto), ...(a.hungUp === true ? { hungUp: true } : {}) } : null,
      createdAt: text(r.createdAt, 40),
      updatedAt: text(r.updatedAt, 40),
    });
  }
  if (out.length <= MAX_REQUESTS) return out;
  const extra = out.length - MAX_REQUESTS;
  const old = new Set(out.filter((r) => r.status === "answered").slice(0, extra).map((r) => r.id));
  return out.filter((r) => !old.has(r.id)).slice(-MAX_REQUESTS);
}

const serialize = (doc) => `${JSON.stringify(doc, null, 2)}\n`;
/** La hora de lo que se está aplicando: ahora, salvo un cambio hecho sin conexión, que lleva la hora en que se hizo. */
let clock = null;
const now = () => clock ?? new Date().toISOString();
/** Aplica algo con la hora en que se hizo de verdad (un cambio de la cola), si es una hora creíble. */
function at(when, fn) {
  const t = Date.parse(when ?? "");
  const was = clock;
  clock = Number.isFinite(t) && t <= Date.now() ? new Date(t).toISOString() : null;
  try {
    return fn();
  } finally {
    clock = was;
  }
}

/** Suma un evento al registro del tablero (se queda con los más nuevos). */
function logEvent(doc, kind, task, by, extra = {}) {
  const who = person(by);
  doc.log = [...(doc.log ?? []), { at: now(), kind, id: task?.id ?? null, title: task?.title ?? null, floor: who.floor, account: who.account, ...extra }].slice(-MAX_LOG);
}
const elapsed = (from) => {
  const t = Date.parse(from ?? "");
  return Number.isFinite(t) ? Math.max(0, Date.parse(now()) - t) : 0;
};
const timesOf = (task) => (task.times ??= { startedAt: null, releasedAt: null, workedMs: 0, stalledMs: 0, waitingMs: 0, stalls: 0, reopened: 0 });
/** Cierra lo que el frente tenía abierto (sin cupo, esperando a una persona) y suma el tiempo que estuvo así. */
function closePauses(task) {
  const times = timesOf(task);
  if (task.stalled) times.stalledMs += elapsed(task.stalled.at);
  if (task.waiting) times.waitingMs += elapsed(task.waiting.at);
  task.stalled = null;
  task.waiting = null;
}
/** El frente deja de estar en curso (se soltó, se pasó, se terminó): suma lo que trabajó desde que se tomó. */
function closeWork(task) {
  closePauses(task);
  if (task.status === "doing" && task.claim?.at) timesOf(task).workedMs += elapsed(task.claim.at);
}

const find = (doc, id) => {
  if (!TASK_ID.test(String(id))) throw new BoardError("Tarea inválida");
  const t = doc.tasks.find((x) => x.id === id);
  if (!t) throw new BoardError(`La tarea ${id} ya no está en el tablero del proyecto`);
  return t;
};

/** Las ayudas y su numeración (que no se repite aunque se vayan las viejas). */
function helpsOf(doc) {
  const helps = cleanHelps(doc.helps);
  return { helps, helpSeq: Math.max(Number(doc.helpSeq) || 0, ...helps.map((h) => Number(h.id.slice(2))), 0), helpers: cleanHelpers(doc.helpers) };
}
const findHelp = (doc, id) => {
  if (!HELP_ID.test(String(id))) throw new BoardError("Ayuda inválida");
  const h = (doc.helps ?? []).find((x) => x.id === id);
  if (!h) throw new BoardError(`La ayuda ${id} ya no está en el tablero del proyecto`);
  return h;
};

const findRequest = (doc, id) => {
  if (!REQUEST_ID.test(String(id))) throw new BoardError("Pedido inválido");
  const r = (doc.requests ?? []).find((x) => x.id === id);
  if (!r) throw new BoardError(`El pedido ${id} ya no está en el tablero del proyecto`);
  return r;
};
/** El pedido como evento del registro (el título es el principio de lo que se pide). */
const asEvent = (r) => ({ id: r.id, title: r.text.split("\n")[0].slice(0, 200) });
/** Responde un pedido (a mano, o solo al terminar el frente que lo iba a entregar). */
function answerInto(doc, r, { text: body, files = [], by = {}, front = null, auto = false }) {
  const t = text(body, 4000);
  if (!t) throw new BoardError("Escribí la respuesta");
  r.answer = { text: t, files: cleanPaths(files, 20), by: person(by), at: now(), front, auto };
  r.status = "answered";
  r.waitingFor = null;
  r.updatedAt = now();
  logEvent(doc, "request_answered", asEvent(r), by, { to: r.from.floor ?? undefined, text: t.slice(0, 300) });
  return r;
}

const newTask = (id, f, by) => ({
  id,
  title: f.title,
  description: text(f.description, 8000),
  dependsOn: [],
  assignedTo: text(f.assignedTo, 80),
  deliverables: text(f.deliverables, 2000),
  craft: text(f.craft, 60),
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
  waiting: null,
  times: null,
  work: null,
  integratedAt: null,
  sprint: null,
  updatedAt: now(),
});

/** Suma a lo gastado en un frente lo que lleva una sesión (reemplaza lo que esa sesión había informado antes). */
function addSpent(task, { run, usd, tools, tokens = null, toolTokens = null, loops = null, redoTokens = null, roles = null, work = null, floor }) {
  // Qué archivos lleva tocados (lo último que informó una sesión reemplaza lo anterior: su rama trae todo)
  if (work && run && RUN_ID.test(String(run))) task.work = cleanWork({ ...work, run, at: now() });
  // Vale con dólares, con tokens o con los dos (la mayoría de las herramientas informa solo tokens)
  const n = usd === null || usd === undefined ? 0 : Number(usd);
  if (!run || !RUN_ID.test(String(run)) || (usd === null && tokens === null) || !Number.isFinite(n) || n < 0) return;
  task.spent = cleanSpent({ runs: { ...(task.spent?.runs ?? {}), [run]: { usd: n, floor, tools, tokens, toolTokens, loops, redoTokens, roles } } });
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
  // Las sesiones que no salieron de un ítem (la planificación, una suelta): suman a su PC y a su herramienta
  const loose = board?.loose ?? null;
  for (const r of Object.values(loose?.runs ?? {})) {
    add(byFloor, r.floor ?? "—", r.usd, r.tokens ?? 0);
    for (const tool of new Set([...Object.keys(r.tools ?? {}), ...Object.keys(r.toolTokens ?? {})])) add(byTool, tool, r.tools?.[tool] ?? 0, r.toolTokens?.[tool] ?? 0);
  }
  for (const [floor, r] of Object.entries(loose?.rest?.floors ?? {})) add(byFloor, floor, r.usd, r.tokens);
  for (const [tool, r] of Object.entries(loose?.rest?.tools ?? {})) add(byTool, tool, r.usd, r.tokens);
  const looseUsd = usd4(loose?.usd ?? 0);
  const looseTokens = loose?.tokens ?? 0;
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
    usd: usd4(fronts.reduce((a, f) => a + f.usd, 0) + looseUsd),
    tokens: fronts.reduce((a, f) => a + f.tokens, 0) + looseTokens,
    fronts: fronts.sort(most),
    // Lo de las sesiones sin ítem (ya está sumado en el total, en las PCs y en las herramientas)
    loose: { usd: looseUsd, tokens: looseTokens, runs: Object.keys(loose?.runs ?? {}).length },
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
  create(doc, { title, description = null, dependsOn = [], assignedTo = null, deliverables = null, craft = null, budgetUsd = null, budgetTokens = null, by = {} }) {
    const t = text(title, 200);
    if (!t || t.length < 3) throw new BoardError("Escribí un título para la tarea");
    doc.seq += 1;
    const id = `P-${doc.seq}`;
    const task = newTask(id, { title: t, description, assignedTo, deliverables, craft, budgetUsd, budgetTokens }, by);
    task.dependsOn = checkedDeps(doc, id, dependsOn);
    doc.tasks.push(task);
    logEvent(doc, "created", task, by);
    return task;
  },
  createMany(doc, { fronts, goals = [], by = {} }) {
    const list = Array.isArray(fronts) ? fronts : [];
    if (!list.length) throw new BoardError("No hay ítems para sumar");
    // Los objetivos que trae la propuesta: el primero es del sprint en curso (no pisan uno que ya estaba)
    const first = currentSprint(doc);
    doc.goals ??= {};
    (Array.isArray(goals) ? goals : []).slice(0, 50).forEach((g, i) => {
      const goal = text(g, 300);
      if (goal && !doc.goals[first + i]) doc.goals[first + i] = goal;
    });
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
    logEvent(doc, "planned", null, by, { text: String(created.length) });
    return created;
  },
  edit(doc, { id, patch = {} }) {
    const { title, description, dependsOn, assignedTo, deliverables, craft, budgetUsd, budgetTokens } = patch;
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
    if (craft !== undefined) task.craft = text(craft, 60);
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
    // Terminados alcanza (no hace falta cerrar el sprint): la sesión parte de sus ramas (`itemBase`)
    // Volver a tomar la que ya se tiene (la sesión que se retoma) no es una novedad
    const fresh = task.status !== "doing" || !task.claim;
    closePauses(task);
    task.status = "doing";
    task.claim = { ...me, run: text(run, 80) ?? task.claim?.run ?? null, at: task.claim?.at ?? now() };
    if (fresh) {
      timesOf(task).startedAt ??= now();
      logEvent(doc, "claimed", task, me);
    }
    task.updatedAt = now();
    return task;
  },
  release(doc, { id, by = {}, force = false }) {
    const me = person(by);
    const task = find(doc, id);
    if (task.status !== "doing") throw new BoardError(`${id} no está en curso`);
    if (task.claim && !sameFloor(task.claim, me) && !force) throw new BoardError(`${id} la tiene ${whoText(task.claim)}: solo esa PC la suelta`);
    closeWork(task);
    timesOf(task).releasedAt = now();
    task.status = "todo";
    task.claim = null;
    task.updatedAt = now();
    logEvent(doc, "released", task, me);
    return task;
  },
  /** Pasar un frente a otra PC (la que lo tenía se quedó sin cupo): se suelta y queda asignado a esa. */
  move(doc, { id, to, by = {} }) {
    const task = find(doc, id);
    const floor = text(to, 80);
    if (!floor) throw new BoardError("Elegí a qué PC pasarla");
    if (task.status === "done") throw new BoardError(`${id} ya está terminada`);
    closeWork(task);
    timesOf(task).releasedAt = now();
    logEvent(doc, "moved", task, by, { to: floor });
    task.status = "todo";
    task.claim = null;
    task.assignedTo = floor;
    task.updatedAt = now();
    return task;
  },
  finish(doc, { id, by = {}, note = null, run = null, usd = null, tools = null, tokens = null, toolTokens = null, loops = null, redoTokens = null, roles = null, work = null }) {
    const me = person(by);
    const task = find(doc, id);
    if (task.status === "done") return task;
    if (task.claim && !sameFloor(task.claim, me)) throw new BoardError(`${id} la tiene ${whoText(task.claim)}: la termina esa PC`);
    closeWork(task);
    logEvent(doc, "finished", task, me);
    task.status = "done";
    task.doneAt = now();
    task.doneBy = me;
    if (note !== null) task.note = text(note, 2000);
    addSpent(task, { run, usd, tools, tokens, toolTokens, loops, redoTokens, roles, work, floor: me.floor });
    task.updatedAt = now();
    // Los pedidos de otras oficinas que esperaban este frente se responden solos, con lo que entregó
    for (const r of doc.requests ?? []) {
      if (r.status !== "waiting" || r.waitingFor !== id) continue;
      const parts = [`${id} «${task.title}» ya está terminado (${whoText(me)}).`];
      if (task.deliverables) parts.push(`Qué entrega: ${task.deliverables}`);
      if (task.note) parts.push(`Nota: ${task.note}`);
      const branch = task.claim?.run ? `feature/${task.claim.run}` : null;
      if (branch) parts.push(`Está en la rama ${branch} del repositorio${task.integratedAt ? " (ya integrada)" : ""}.`);
      answerInto(doc, r, { text: parts.join("\n"), files: [...contractFiles(task.deliverables), ...(task.work?.files ?? [])].slice(0, 20), by: me, front: id, auto: true });
    }
    return task;
  },
  /** Lo que una sesión lleva gastado en su frente y, si se frenó por falta de cupo, con qué herramienta. No lo termina. */
  /** Lo que gastó una sesión que no salió de un ítem (reemplaza lo que esa sesión había informado antes). */
  spend(doc, { by = {}, run = null, usd = null, tools = null, tokens = null, toolTokens = null, loops = null, redoTokens = null, roles = null }) {
    const me = person(by);
    const n = usd === null || usd === undefined ? 0 : Number(usd);
    if (!run || !RUN_ID.test(String(run)) || (usd === null && tokens === null) || !Number.isFinite(n) || n < 0) throw new BoardError("Falta la sesión o lo que gastó");
    doc.loose = cleanLoose({ ...doc.loose, runs: { ...(doc.loose?.runs ?? {}), [run]: { usd: n, floor: me.floor, tools, tokens, toolTokens, loops, redoTokens, roles } } });
    return { run: String(run), usd: doc.loose.runs[run]?.usd ?? 0, tokens: doc.loose.runs[run]?.tokens ?? 0 };
  },
  report(doc, { id, by = {}, run = null, usd = null, tools = null, tokens = null, toolTokens = null, loops = null, redoTokens = null, roles = null, work = null, stalled = undefined, waiting = undefined }) {
    const me = person(by);
    const task = find(doc, id);
    if (task.claim && !sameFloor(task.claim, me)) throw new BoardError(`${id} la tiene ${whoText(task.claim)}`);
    addSpent(task, { run, usd, tools, tokens, toolTokens, loops, redoTokens, roles, work, floor: me.floor });
    const times = timesOf(task);
    if (stalled !== undefined) {
      if (stalled && !task.stalled) {
        times.stalls += 1;
        const tool = text(stalled.tool, 60);
        if (tool) times.stallTools = { ...(times.stallTools ?? {}), [tool]: (times.stallTools?.[tool] ?? 0) + 1 };
        logEvent(doc, "stalled", task, me, { text: text(stalled.text, 300) ?? text(stalled.tool, 60) });
      } else if (!stalled && task.stalled) {
        times.stalledMs += elapsed(task.stalled.at);
        logEvent(doc, "resumed", task, me);
      }
      // Sigue frenada: se queda con la hora en que empezó
      task.stalled = stalled ? { tool: text(stalled.tool, 60), floor: me.floor, text: text(stalled.text, 300), at: task.stalled?.at ?? now() } : null;
    }
    // Su sesión espera a una persona (una aprobación, una consulta), o dejó de esperar
    if (waiting !== undefined) {
      if (waiting && !task.waiting) logEvent(doc, "waiting", task, me, { text: text(waiting.text, 300) });
      else if (!waiting && task.waiting) {
        times.waitingMs += elapsed(task.waiting.at);
        logEvent(doc, "answered", task, me);
      }
      task.waiting = waiting ? { floor: me.floor, text: text(waiting.text, 300), at: task.waiting?.at ?? now() } : null;
    }
    task.updatedAt = now();
    return task;
  },
  reopen(doc, { id, by = {} }) {
    const task = find(doc, id);
    if (task.status !== "done") throw new BoardError(`${id} no está terminada`);
    timesOf(task).reopened += 1;
    timesOf(task).releasedAt = now();
    logEvent(doc, "reopened", task, by);
    task.integratedAt = null;
    task.sprint = null;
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
    logEvent(doc, "removed", task, me);
    // Las que dependían de ella dejan de esperarla
    for (const t of doc.tasks) if ((t.dependsOn ?? []).includes(id)) t.dependsOn = t.dependsOn.filter((d) => d !== id);
    // Y los pedidos que lo esperaban vuelven a quedar abiertos: ya nadie lo va a entregar
    for (const r of doc.requests ?? []) {
      if (r.waitingFor !== id) continue;
      r.status = "open";
      r.waitingFor = null;
      r.updatedAt = now();
    }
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
  /** Estos frentes entraron en una integración (se juntaron sin chocar): entre ellos ya no hay choque que avisar. */
  integrated(doc, { ids = [], by = {} }) {
    const done = [];
    for (const id of new Set((Array.isArray(ids) ? ids : []).map(String))) {
      const task = doc.tasks.find((t) => t.id === id);
      if (!task) continue;
      task.integratedAt = now();
      done.push(id);
    }
    if (done.length) logEvent(doc, "integrated", null, by, { text: done.join(", ") });
    return { integrated: done };
  },
  /**
   * Una oficina le pide algo a otra (o a cualquiera). `run`, `question`, `task` y `role` dicen para qué es en la
   * oficina que pide: al llegar la respuesta, esa consulta se contesta sola y la sesión sigue.
   */
  ask(doc, { text: body, to = null, by = {}, run = null, question = null, task = null, role = null, look = null }) {
    const me = person(by);
    if (!me.floor) throw new BoardError("No se sabe qué PC lo pide");
    const t = text(body, 2000);
    if (!t || t.length < 3) throw new BoardError("Escribí qué necesitás de la otra oficina");
    const target = text(to, 80);
    if (target && target === me.floor) throw new BoardError("El pedido es para otra oficina, no para esta PC");
    doc.requests ??= [];
    if (doc.requests.filter((r) => r.status !== "answered").length >= 100) throw new BoardError("Hay demasiados pedidos sin responder en este proyecto");
    doc.reqSeq = (doc.reqSeq ?? 0) + 1;
    const r = cleanRequests([{ id: `R-${doc.reqSeq}`, text: t, from: me, to: target, run, question, task, role, look, status: "open", createdAt: now(), updatedAt: now() }])[0];
    doc.requests.push(r);
    logEvent(doc, "requested", asEvent(r), me, { to: target ?? undefined, text: t.slice(0, 300) });
    return r;
  },
  /** «Todavía no está»: el pedido queda en espera del frente que lo va a entregar (se responde solo cuando termine). */
  hold(doc, { id, front, text: body = null, by = {} }) {
    const me = person(by);
    const r = findRequest(doc, id);
    if (r.status === "answered") throw new BoardError(`${id} ya tiene respuesta`);
    if (sameFloor(r.from, me)) throw new BoardError("Lo deja en espera la oficina a la que se lo pediste");
    const task = find(doc, front);
    if (task.status === "done") throw new BoardError(`${front} ya está terminado: respondé el pedido con lo que entregó`);
    r.status = "waiting";
    r.waitingFor = task.id;
    r.hold = { text: text(body, 600), by: me, at: now() };
    r.updatedAt = now();
    logEvent(doc, "request_waiting", asEvent(r), me, { to: task.id, text: text(body, 300) ?? undefined });
    return r;
  },
  /** La respuesta de la otra oficina: un texto y, si corresponde, los archivos del proyecto donde está lo pedido. */
  answer(doc, { id, text: body, files = [], by = {}, auto = false }) {
    const me = person(by);
    const r = findRequest(doc, id);
    if (r.status === "answered") throw new BoardError(`${id} ya tiene respuesta`);
    if (sameFloor(r.from, me)) throw new BoardError("Lo responde la oficina a la que se lo pediste (si ya no hace falta, retiralo)");
    return answerInto(doc, r, { text: body, files, by: me, auto: Boolean(auto) });
  },
  /**
   * Un mensaje en la charla de un pedido (la videollamada entre las dos oficinas): una aclaración, una pregunta de
   * vuelta, «ya casi». Lo dicen la oficina que pidió y la que lo resuelve; la respuesta sigue siendo `answer`.
   */
  say(doc, { id, text: body, by = {}, busy = false, accepted = false, ended = false }) {
    const me = person(by);
    if (!me.floor) throw new BoardError("No se sabe qué PC lo dice");
    const r = findRequest(doc, id);
    if (r.status === "answered") throw new BoardError(`${id} ya tiene respuesta`);
    if (!sameFloor(r.from, me) && r.to && r.to !== me.floor) throw new BoardError(`${id} es entre ${whoText(r.from)} y ${r.to}`);
    const t = text(body, 1000);
    if (!t) throw new BoardError("Escribí el mensaje");
    // `accepted`: quien recibía la llamada la atendió (recién ahí, en el juego de quien llamó, empieza la llamada)
    // `busy`: quien recibía la llamada la cortó («ahora no puedo: intentá más tarde»); el juego de quien llamó la corta
    r.messages = [...(r.messages ?? []), { text: t, by: me, at: now(), ...(busy === true ? { busy: true } : {}), ...(accepted === true ? { accepted: true } : {}), ...(ended === true ? { ended: true } : {}) }].slice(-MAX_MESSAGES);
    // `ended`: alguien cortó la llamada con el botón. Si el pedido era solo la llamada (no lo espera la consulta de
    // ninguna sesión), con eso queda cerrado; si lo espera una sesión, sigue abierto hasta su respuesta de verdad
    if (ended === true && !r.run && !r.question) {
      r.status = "answered";
      r.answer = { text: t, files: [], by: me, at: now(), front: null, hungUp: true };
    }
    r.updatedAt = now();
    return { id, messages: r.messages.length };
  },
  /**
   * Una PC se ofrece para ayudar (`idle`: terminó lo suyo y no tiene qué tomar en el sprint) o deja de ofrecerse.
   * `team`: con qué equipo ayudaría (para mostrarlo; la sesión dueña igual presta a cualquiera).
   */
  offer(doc, { by = {}, idle = false, team = null }) {
    const me = person(by);
    if (!me.floor) throw new BoardError("No se sabe qué PC se ofrece");
    doc.helpers = { ...(doc.helpers ?? {}) };
    if (idle) doc.helpers[me.floor] = { idle: true, team: text(team, 80), at: doc.helpers[me.floor]?.at ?? now() };
    else delete doc.helpers[me.floor];
    return { floor: me.floor, idle: Boolean(idle) };
  },
  /** La sesión que trabaja un ítem presta una de sus tareas internas a otra oficina. */
  lend(doc, { by = {}, item, run, task, title = null, text: body = null, role = null, team = null, packs = [], base, sha }) {
    const me = person(by);
    const t = find(doc, item);
    if (t.status !== "doing" || !sameFloor(t.claim, me)) throw new BoardError(`${item} no lo está trabajando esta PC`);
    if (!RUN_ID.test(String(run ?? "")) || !text(task, 40)) throw new BoardError("Falta la sesión o la tarea que se presta");
    if (!BRANCH.test(String(base ?? "")) || String(base).includes("..") || !SHA.test(String(sha ?? ""))) throw new BoardError("Falta la rama de la que parte la ayuda");
    const live = (doc.helps ?? []).find((h) => h.owner?.run === run && h.task === task && ["open", "doing", "done"].includes(h.status));
    if (live) return live;
    doc.helpSeq = (doc.helpSeq ?? 0) + 1;
    const h = cleanHelps([{ id: `A-${doc.helpSeq}`, item, task, title, text: body, role, team, packs, base, sha, owner: { ...me, run }, status: "open", createdAt: now(), updatedAt: now() }])[0];
    doc.helps = [...(doc.helps ?? []), h];
    logEvent(doc, "help_lent", t, me, { text: `${task}: ${h.title}`.slice(0, 300) });
    return h;
  },
  /** Una oficina libre toma una ayuda (con la sesión que la va a hacer). */
  helpTake(doc, { id, by = {}, run = null }) {
    const me = person(by);
    const h = findHelp(doc, id);
    if (sameFloor(h.owner, me)) throw new BoardError(`${id} es de esta misma PC`);
    if (h.status !== "open") throw new BoardError(h.status === "doing" ? `${id} ya la tomó ${whoText(h.helper)}` : `${id} ya no espera ayuda`);
    h.status = "doing";
    h.helper = { ...me, run: RUN_ID.test(String(run ?? "")) ? String(run) : null, at: now() };
    h.updatedAt = now();
    // Ya no está libre: está ayudando
    if (doc.helpers?.[me.floor]) {
      doc.helpers = { ...doc.helpers };
      delete doc.helpers[me.floor];
    }
    logEvent(doc, "help_taken", { id: h.item, title: h.title }, me, { text: `${h.task} (${h.id})` });
    return h;
  },
  /**
   * Quien ayudaba termina: `ok` con la rama que subió, o sin poder (vuelve a la dueña). Lo que gastó suma al ítem, con
   * su PC (así el consumo del ítem es todo lo que costó, lo haya hecho quien lo haya hecho).
   */
  helpFinish(doc, { id, by = {}, ok = false, branch = null, sha = null, note = null, run = null, usd = null, tools = null, tokens = null, toolTokens = null, loops = null, redoTokens = null, roles = null }) {
    const me = person(by);
    const h = findHelp(doc, id);
    if (!sameFloor(h.helper, me)) throw new BoardError(`${id} la está haciendo ${whoText(h.helper)}`);
    if (h.status !== "doing") throw new BoardError(`${id} ya no está en curso`);
    if (ok && (!BRANCH.test(String(branch ?? "")) || String(branch).includes(".."))) throw new BoardError("Falta la rama con lo que hizo");
    h.status = ok ? "done" : "failed";
    h.result = { branch: ok ? String(branch) : null, sha: SHA.test(String(sha ?? "")) ? String(sha) : null, note: text(note, 2000) };
    h.updatedAt = now();
    const item = doc.tasks.find((x) => x.id === h.item);
    if (item && run) addSpent(item, { run, usd, tools, tokens, toolTokens, loops, redoTokens, roles, floor: me.floor });
    logEvent(doc, ok ? "help_done" : "help_failed", { id: h.item, title: h.title }, me, { text: `${h.task} (${h.id})${note ? `: ${text(note, 200)}` : ""}` });
    return h;
  },
  /** La sesión dueña ya juntó lo que hizo la otra PC. */
  helpMerged(doc, { id, by = {} }) {
    const me = person(by);
    const h = findHelp(doc, id);
    if (!sameFloor(h.owner, me)) throw new BoardError(`${id} es de ${whoText(h.owner)}`);
    if (h.status === "done") {
      h.status = "merged";
      h.updatedAt = now();
    }
    return h;
  },
  /** La sesión dueña recupera una ayuda que nadie tomó (la hace ella). Si ya la tomaron, no se puede: sigue la otra PC. */
  helpCancel(doc, { id, by = {}, stale = false }) {
    const me = person(by);
    const h = findHelp(doc, id);
    if (!sameFloor(h.owner, me)) throw new BoardError(`${id} es de ${whoText(h.owner)}`);
    if (h.status === "doing") {
      // Tomada, pero la otra PC no da señales hace rato (se cerró opensoma, su sesión espera a alguien que no está, se
      // cortó la conexión): la dueña, que ya no tiene otra cosa que hacer, la recupera. Si quien ayudaba vuelve, ya no
      // la puede entregar (`helpFinish`: «ya no está en curso») y su sesión se detiene (`settleHelps`).
      if (!stale || !helpStale(h)) throw new BoardError(`${id} ya la tomó ${whoText(h.helper)}`);
      h.status = "cancelled";
      h.result = { branch: null, sha: null, note: `${whoText(h.helper)} no daba señales: la recuperó ${whoText(h.owner)}` };
      h.updatedAt = now();
      return h;
    }
    if (h.status === "open") {
      h.status = "cancelled";
      h.updatedAt = now();
    }
    return h;
  },
  /** Quien ayuda avisa que sigue trabajando (así la dueña no la recupera). */
  helpAlive(doc, { id, by = {} }) {
    const me = person(by);
    const h = findHelp(doc, id);
    if (!sameFloor(h.helper, me)) throw new BoardError(`${id} la está haciendo ${whoText(h.helper)}`);
    if (h.status !== "doing") throw new BoardError(`${id} ya no está en curso`);
    h.helper = { ...h.helper, seen: now() };
    return h;
  },
  /** Quien lo pidió lo retira (ya no hace falta). */
  cancel(doc, { id, by = {} }) {
    const me = person(by);
    const r = findRequest(doc, id);
    if (!sameFloor(r.from, me)) throw new BoardError(`${id} lo pidió ${whoText(r.from)}: lo retira esa PC`);
    doc.requests = doc.requests.filter((x) => x.id !== id);
    logEvent(doc, "request_cancelled", asEvent(r), me);
    return { id };
  },
  /** La fecha objetivo del proyecto («AAAA-MM-DD»); null la saca. */
  /**
   * **Cierra el sprint**: lo terminado que todavía no estaba cerrado (o solo `ids`) queda en el sprint en curso, lo que
   * dependía de eso se destraba y lo que no se terminó pasa al que sigue. Deja la retro armada (`board/retro.mjs`).
   * `integration`: lo que informó la integración de este cierre, si hubo (`run/integrate.mjs`).
   */
  closeSprint(doc, { ids = null, by = {}, run = null, integration = null, branch = null, pr = null }) {
    const n = currentSprint(doc);
    const open = doc.tasks.filter((t) => t.status === "done" && !isClosed(t));
    const wanted = Array.isArray(ids) ? open.filter((t) => ids.map(String).includes(t.id)) : open;
    if (!wanted.length) throw new BoardError("Todavía no hay nada terminado para cerrar el sprint");
    // Lo que era de este sprint y no se terminó pasa al que sigue
    const carried = withProgram(doc.tasks, n).filter((t) => t.status !== "done" && t.sprint === n).map((t) => t.id);
    for (const t of wanted) {
      t.sprint = n;
      t.updatedAt = now();
    }
    const opened = withProgram(doc.tasks, n + 1).filter((t) => t.status !== "done" && t.sprint === n + 1 && !carried.includes(t.id)).map((t) => t.id);
    doc.sprints ??= [];
    const since = doc.sprints.length ? doc.sprints[doc.sprints.length - 1].closedAt : null;
    const sprint = { n, goal: doc.goals?.[n] ?? null, closedAt: now(), closedBy: person(by), items: wanted.map((t) => t.id), carried, opened, run: RUN_ID.test(String(run ?? "")) ? String(run) : null, branch: typeof branch === "string" && SPRINT_BRANCH.test(branch) ? branch : null, pr: cleanPr(pr), retro: null };
    sprint.retro = cleanRetro(buildRetro(doc, { ...sprint, since }, integration, now()));
    doc.sprints = [...doc.sprints, sprint].slice(-MAX_SPRINTS);
    logEvent(doc, "sprint_closed", null, by, { text: String(n) });
    return { sprint: n, items: sprint.items, carried, opened, retro: sprint.retro, branch: sprint.branch, pr: sprint.pr };
  },
  /** El objetivo de un sprint (el que está en curso o uno que viene); vacío lo saca. */
  sprintGoal(doc, { n, text: body = null }) {
    const sprint = sprintNumber(Number(n));
    if (!sprint || sprint < currentSprint(doc)) throw new BoardError("Ese sprint ya cerró");
    doc.goals ??= {};
    const goal = text(body, 300);
    if (goal) doc.goals[sprint] = goal;
    else delete doc.goals[sprint];
    return { sprint, goal };
  },
  /** La persona acepta o descarta una acción de una retro (o la vuelve a dejar abierta). */
  retroAction(doc, { n, id, status, by = {} }) {
    const sprint = (doc.sprints ?? []).find((s) => s.n === Number(n));
    const action = sprint?.retro?.actions.find((a) => a.id === String(id));
    if (!action) throw new BoardError("Esa acción ya no está en la retro");
    if (!ACTION_STATUSES.includes(status)) throw new BoardError("Estado inválido");
    action.status = status;
    action.by = person(by);
    action.at = now();
    return { sprint: sprint.n, action };
  },
  /** El equipo Scrum (o una persona) suma acciones a la retro de un sprint cerrado. Las repetidas no entran dos veces. */
  retroPropose(doc, { n, actions = [], by = {} }) {
    const sprint = (doc.sprints ?? []).find((s) => s.n === Number(n));
    if (!sprint?.retro) throw new BoardError(`El sprint ${n} no tiene una retro (todavía no cerró)`);
    const added = [];
    for (const a of Array.isArray(actions) ? actions : []) {
      const body = text(a?.text, 600);
      if (!body || sprint.retro.actions.some((x) => x.text === body) || sprint.retro.actions.length >= MAX_ACTIONS) continue;
      const action = cleanAction({ id: `equipo:${randomBytes(4).toString("hex")}`, kind: text(a.kind, 40) ?? "otro", source: "equipo", text: body, status: "open" });
      sprint.retro.actions.push(action);
      added.push(action.id);
    }
    if (!added.length) throw new BoardError("No hay acciones nuevas para sumar a la retro");
    void by;
    return { sprint: sprint.n, added };
  },
  deadline(doc, { date = null, by = {} }) {
    const next = date === null || date === "" ? null : cleanDate(date);
    if (date && !next) throw new BoardError("Esa fecha no es válida");
    if (next !== (doc.deadline ?? null)) logEvent(doc, "deadline", null, by, next ? { text: next } : {});
    doc.deadline = next;
    return { deadline: next };
  },
};

/** Lo que dice el commit de cada operación (y el aviso, si después no entra). */
const MESSAGE = {
  create: (a) => `nueva tarea «${String(a.title ?? "").trim().slice(0, 60)}»`,
  createMany: (a) => `se sumaron ${a.fronts?.length ?? 0} ítems de una propuesta`,
  closeSprint: () => "se cerró el sprint",
  sprintGoal: (a) => `objetivo del sprint ${a.n}`,
  retroAction: (a) => `retro del sprint ${a.n}`,
  retroPropose: (a) => `acciones para la retro del sprint ${a.n}`,
  edit: (a) => `se editó ${a.id}`,
  claim: (a) => `${a.by?.floor ?? "una PC"} toma ${a.id}`,
  release: (a) => `se soltó ${a.id}`,
  move: (a) => `${a.id} pasa a ${a.to}`,
  finish: (a) => `se terminó ${a.id}`,
  report: (a) => `gasto de ${a.id}`,
  spend: (a) => `gasto de la sesión ${a.run}`,
  offer: (a) => `${a.by?.floor ?? "una PC"} ${a.idle ? "se ofrece para ayudar" : "deja de ofrecerse"}`,
  lend: (a) => `${a.item} presta ${a.task}`,
  helpTake: (a) => `${a.by?.floor ?? "una PC"} toma ${a.id}`,
  helpFinish: (a) => `${a.id} ${a.ok ? "terminada" : "no se pudo"}`,
  helpMerged: (a) => `${a.id} juntada`,
  helpCancel: (a) => `${a.id} recuperada`,
  helpAlive: (a) => `${a.id} sigue en curso`,
  reopen: (a) => `se reabrió ${a.id}`,
  remove: (a) => `se quitó ${a.id}`,
  office: (a) => `tope de gasto de ${a.floor}`,
  integrated: (a) => `se integraron ${(a.ids ?? []).join(", ")}`,
  deadline: (a) => (a.date ? `fecha objetivo ${a.date}` : "sin fecha objetivo"),
  ask: (a) => `${a.by?.floor ?? "una PC"} pide algo${a.to ? ` a ${a.to}` : ""}`,
  hold: (a) => `${a.id} espera a ${a.front}`,
  answer: (a) => `respuesta a ${a.id}`,
  cancel: (a) => `se retiró ${a.id}`,
  say: (a) => `mensaje en ${a.id}`,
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
      const r = at(q.at, () => OPS[q.kind]?.(doc, args));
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
        // Con la hora en que se hizo (no la de ahora): la línea de tiempo y los tiempos del frente cuentan lo que pasó
        const r = at(q.at, () => push(projectRoot, q.kind, resolve(q.args ?? {}, ids)));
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
 * @returns {{ tasks: object[], offices: object, costs: object, insight: object, deadline: string|null, offline: boolean, error: string|null, shared: boolean, queued: number, notes: { at: string, text: string }[] }}
 *   `costs`: lo gastado, sumando todas las PCs (`boardCosts`) · `insight`: la marcha del proyecto (`boardInsight`:
 *   avance contra la fecha, salud de cada frente, línea de tiempo) · `deadline`: la fecha objetivo · `shared: false`: el proyecto no tiene repositorio remoto (no hay tablero compartido) · `queued`: cuántos cambios
 *   de esta PC esperan conexión (sus tareas vienen con `pending: true`) · `notes`: cambios hechos sin conexión que
 *   no entraron
 */
export function sharedBoard(projectRoot) {
  try {
    remoteOf(projectRoot);
  } catch (err) {
    return { tasks: [], offices: {}, costs: boardCosts(null), insight: boardInsight(null), deadline: null, requests: [], sprints: sprintView(null), helps: [], helpers: {}, offline: false, error: err.message, shared: false, queued: 0, notes: [] };
  }
  try {
    flush(projectRoot);
    const { tip } = store.fetch(projectRoot);
    const doc = parse(tip ? store.show(projectRoot, tip) : null);
    return { tasks: withProgram(doc.tasks, currentSprint(doc)), offices: doc.offices, costs: boardCosts(doc), insight: boardInsight(doc), deadline: doc.deadline, requests: doc.requests, sprints: sprintView(doc), helps: doc.helps, helpers: doc.helpers, offline: false, error: null, shared: true, queued: 0, notes: readNotes(projectRoot) };
  } catch (err) {
    const view = offlineView(projectRoot);
    const tasks = withProgram(view.doc.tasks, currentSprint(view.doc)).map((t) => (view.pending.has(t.id) ? { ...t, pending: true } : t));
    return { tasks, offices: view.doc.offices, costs: boardCosts(view.doc), insight: boardInsight(view.doc), deadline: view.doc.deadline, requests: view.doc.requests, sprints: sprintView(view.doc), helps: view.doc.helps, helpers: view.doc.helpers, offline: true, error: err.message, shared: true, queued: readList(queueFile(projectRoot), "ops").length, notes: readNotes(projectRoot) };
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
 * @param {{ title: string, description?: string|null, dependsOn?: string[], assignedTo?: string|null, deliverables?: string|null, craft?: string|null, budgetUsd?: number|null, by?: object }} input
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
 * @param {{ key: string, title: string, description?: string|null, deliverables?: string|null, craft?: string|null, dependsOn?: string[], assignedTo?: string|null, budgetUsd?: number|null }[]} fronts
 * @returns {{ key: string, id: string, title: string }[]}
 */
export function createSharedTasks(projectRoot, fronts, { by = {}, goals = [] } = {}, hooks) {
  if (!Array.isArray(fronts) || !fronts.length) throw new BoardError("No hay ítems para sumar");
  return change(projectRoot, "createMany", { fronts, goals, by }, hooks);
}

/**
 * Cierra el sprint en el tablero (ver `closeSprint` arriba). Juntar las ramas va antes y aparte: `board/sprint.mjs`.
 * @param {{ ids?: string[]|null, by?: object, run?: string|null, integration?: object|null }} [opts]
 * @returns {{ sprint: number, items: string[], carried: string[], opened: string[], retro: object }}
 */
export function closeSharedSprint(projectRoot, { ids = null, by = {}, run = null, integration = null, branch = null, pr = null } = {}, hooks) {
  return change(projectRoot, "closeSprint", { ids, by, run, integration, branch, pr }, hooks);
}

/** El objetivo de un sprint que todavía no cerró; vacío lo saca. */
export function setSprintGoal(projectRoot, n, goal, hooks) {
  return change(projectRoot, "sprintGoal", { n, text: goal }, hooks);
}

/** Acepta (`accepted`), descarta (`discarded`) o reabre (`open`) una acción de la retro de un sprint. */
export function decideRetroAction(projectRoot, n, id, status, { by = {} } = {}, hooks) {
  return change(projectRoot, "retroAction", { n, id, status, by }, hooks);
}

/** Suma acciones a la retro de un sprint cerrado (las que propone el equipo Scrum). */
export function proposeRetroActions(projectRoot, n, actions, { by = {} } = {}, hooks) {
  return change(projectRoot, "retroPropose", { n, actions, by }, hooks);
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
export function finishSharedTask(projectRoot, id, { by = {}, note = null, run = null, usd = null, tools = null, tokens = null, toolTokens = null, loops = null, redoTokens = null, roles = null, work = null } = {}, hooks) {
  return change(projectRoot, "finish", { id, by, note, run, usd, tools, tokens, toolTokens, loops, redoTokens, roles, work }, hooks);
}

/**
 * Lo que gastó una sesión del proyecto que **no salió de un ítem** (la planificación, una suelta): suma al consumo
 * de su PC y del proyecto. Sin conexión queda en la cola.
 * @param {{ by?: object, run: string, usd?: number|null, tools?: object|null, tokens?: number|null, toolTokens?: object|null, loops?: number|null, redoTokens?: number|null, roles?: object|null }} spent
 */
export function spendShared(projectRoot, { by = {}, run, usd = null, tools = null, tokens = null, toolTokens = null, loops = null, redoTokens = null, roles = null }, hooks) {
  return change(projectRoot, "spend", { by, run, usd, tools, tokens, toolTokens, loops, redoTokens, roles }, hooks);
}

/**
 * Lo que una sesión lleva gastado en su frente, sin terminarlo, y si se frenó porque su herramienta se quedó sin cupo.
 * También si quedó **esperando a una persona** (una aprobación, una consulta) y cuántas vueltas le pidió el revisor.
 * @param {{ by?: object, run?: string|null, usd?: number|null, tools?: Record<string, number>|null, loops?: number|null, stalled?: { tool?: string, text?: string }|null, waiting?: { text?: string }|null }} [opts]
 */
export function reportSharedTask(projectRoot, id, { by = {}, run = null, usd = null, tools = null, tokens = null, toolTokens = null, loops = null, redoTokens = null, roles = null, work = null, stalled, waiting } = {}, hooks) {
  return change(projectRoot, "report", { id, by, run, usd, tools, tokens, toolTokens, loops, redoTokens, roles, work, ...(stalled !== undefined ? { stalled } : {}), ...(waiting !== undefined ? { waiting } : {}) }, hooks);
}

/** Vuelve a abrir una tarea terminada. */
export function reopenSharedTask(projectRoot, id, { by = {} } = {}, hooks) {
  return change(projectRoot, "reopen", { id, by }, hooks);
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

/** Marca los frentes que entraron en una integración (`run/integrate.mjs`): entre ellos ya no hay choque que avisar. */
export function markIntegrated(projectRoot, ids, { by = {} } = {}, hooks) {
  return change(projectRoot, "integrated", { ids, by }, hooks);
}

/** La fecha objetivo del proyecto («AAAA-MM-DD»), contra la que se mide el avance; null la saca. */
/**
 * Un pedido de esta oficina a otra (ver arriba, «Pedidos entre oficinas»).
 * @param {{ text: string, to?: string|null, by?: object, run?: string|null, question?: string|null, task?: string|null, role?: string|null }} input
 */
export function askOffice(projectRoot, input, hooks) {
  return change(projectRoot, "ask", { ...input }, hooks);
}

/** «Todavía no está»: el pedido espera al frente `front` y se responde solo cuando termine. */
export function holdRequest(projectRoot, id, { front, text: body = null, by = {} } = {}, hooks) {
  return change(projectRoot, "hold", { id, front, text: body, by }, hooks);
}

/** La respuesta a un pedido de otra oficina. `auto`: la dio la oficina sola, sin una persona (`board/request-auto.mjs`). */
/** Un mensaje en la charla de un pedido (la videollamada entre las dos oficinas). */
export function sayInRequest(projectRoot, id, { text: body, by = {}, busy = false, accepted = false, ended = false } = {}, hooks) {
  return change(projectRoot, "say", { id, text: body, by, busy: busy === true, accepted: accepted === true, ended: ended === true }, hooks);
}

export function answerRequest(projectRoot, id, { text: body, files = [], by = {}, auto = false } = {}, hooks) {
  return change(projectRoot, "answer", { id, text: body, files, by, auto }, hooks);
}

/** Quien pidió retira su pedido. */
export function cancelRequest(projectRoot, id, { by = {} } = {}, hooks) {
  return change(projectRoot, "cancel", { id, by }, hooks);
}

// ─── La ayuda entre oficinas ────────────────────────────────────────────────────────────────────────────────────

/** Esta PC se ofrece para ayudar (terminó lo suyo y no tiene qué tomar) o deja de ofrecerse. */
export function offerHelp(projectRoot, { by = {}, idle = false, team = null } = {}, hooks) {
  return change(projectRoot, "offer", { by, idle: idle === true, team }, hooks);
}
/** La sesión de un ítem presta una tarea interna (ver `lend`). */
export function lendTask(projectRoot, args, hooks) {
  return change(projectRoot, "lend", args, hooks);
}
export function takeHelp(projectRoot, id, { by = {}, run = null } = {}, hooks) {
  return change(projectRoot, "helpTake", { id, by, run }, hooks);
}
export function finishHelp(projectRoot, id, args = {}, hooks) {
  return change(projectRoot, "helpFinish", { ...args, id }, hooks);
}
export function mergedHelp(projectRoot, id, { by = {} } = {}, hooks) {
  return change(projectRoot, "helpMerged", { id, by }, hooks);
}
export function cancelHelp(projectRoot, id, { by = {}, stale = false } = {}, hooks) {
  return change(projectRoot, "helpCancel", { id, by, stale }, hooks);
}
/** Quien ayuda avisa que sigue (cada `HELP_ALIVE_MS` mientras su sesión trabaja). */
export function aliveHelp(projectRoot, id, { by = {} } = {}, hooks) {
  return change(projectRoot, "helpAlive", { id, by }, hooks);
}

export function setProjectDeadline(projectRoot, date, { by = {} } = {}, hooks) {
  return change(projectRoot, "deadline", { date, by }, hooks);
}
