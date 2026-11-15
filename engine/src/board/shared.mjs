/**
 * El **tablero del proyecto**, compartido entre todas las PCs que trabajan sobre él (etapa 3 de «un proyecto, varias
 * oficinas», docs/es/arquitectura/18-propuesta-varias-oficinas.md).
 *
 * No es el tablero de una sesión (`board/store.mjs`, que sigue local y lo usan los agentes): acá van los **trabajos
 * grandes** del proyecto, los que se reparten entre oficinas. Cada PC ve los mismos, los toma para que otra no haga lo
 * mismo, y los da por terminados.
 *
 * Vive en el repositorio remoto del proyecto, en una referencia propia de git (`refs/opensoma/tablero`): no es una
 * rama ni aparece en la historia. Cada cambio es un commit sobre el anterior.
 *
 * **Sin servidor que arbitre.** Cada cambio se hace así: se baja lo último, se aplica la operación y se sube. Si en el
 * medio otra PC subió algo, git rechaza la subida (no es la continuación de lo que hay): se baja de nuevo y se
 * **vuelve a aplicar la operación** sobre lo nuevo. Así dos PCs no pueden tomar la misma tarea: la segunda, al
 * reintentar, la encuentra tomada. No hay que mezclar versiones a mano.
 *
 * Leer funciona sin conexión (con la última copia que se bajó). Cambiar algo pide llegar al remoto.
 *
 * **Frentes** (etapa 4). Cada tarea del proyecto es un frente: puede **depender** de otras (no se toma hasta que
 * estén terminadas), estar **asignada** a una PC (solo esa la toma) y decir qué **entrega**. Con eso el tablero es el
 * programa del proyecto: qué espera a qué, qué bloquea a quién y en qué orden se integra (`withProgram`).
 * Corre `git` contra la red: llamarlo desde un proceso aparte (`engineCall` en el panel).
 */
import { gitRemote as g, NETWORK_MS, remoteOf } from "../run/relay.mjs";
import { identityArgs } from "../run/git.mjs";

export const BOARD_REF = "refs/opensoma/tablero";
/** La última copia que se bajó del remoto (para leer sin conexión). */
const LOCAL_COPY = "refs/opensoma/remoto/tablero";
const FILE = "tablero.json";
const STATUSES = ["todo", "doing", "done"];
const TASK_ID = /^P-\d{1,6}$/;
const MAX_TASKS = 2000;
const TRIES = 6;

const text = (v, max) => {
  const s = String(v ?? "").replace(/\r\n/g, "\n").trim().slice(0, max);
  return s || null;
};
const person = (by) => ({ account: text(by?.account, 200), floor: text(by?.floor, 80) });
const sameFloor = (a, b) => Boolean(a?.floor && b?.floor && a.floor === b.floor);
const whoText = (p) => p?.floor ?? p?.account ?? "otra PC";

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

const empty = () => ({ version: 1, seq: 0, tasks: [] });

/** El tablero tal como está en una referencia, validado (lo escribe otra PC: no se confía en su forma). */
function readAt(projectRoot, ref) {
  const raw = g(projectRoot, ["show", `${ref}:${FILE}`], { allowFail: true });
  if (!raw.ok) return empty();
  let doc;
  try {
    doc = JSON.parse(raw.out);
  } catch {
    return empty();
  }
  const tasks = (Array.isArray(doc?.tasks) ? doc.tasks : [])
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
      updatedAt: text(t.updatedAt, 40),
    }));
  const seq = Math.max(Number(doc?.seq) || 0, ...tasks.map((t) => Number(t.id.slice(2))), 0);
  return { version: 1, seq, tasks };
}

/**
 * Baja lo último del remoto. `tip`: el commit del tablero (null si todavía nadie creó una tarea).
 * @returns {{ remote: string, tip: string|null }}
 */
function fetchBoard(projectRoot) {
  const remote = remoteOf(projectRoot);
  const listed = g(projectRoot, ["ls-remote", remote, BOARD_REF], { allowFail: true, timeoutMs: NETWORK_MS });
  if (!listed.ok) throw new Error(`No se pudo llegar al repositorio remoto:\n${listed.err || listed.out}`);
  const tip = listed.out.split(/\s+/)[0] || null;
  if (!tip) return { remote, tip: null };
  const got = g(projectRoot, ["fetch", "--no-tags", remote, `+${BOARD_REF}:${LOCAL_COPY}`], { allowFail: true, timeoutMs: NETWORK_MS });
  if (!got.ok) throw new Error(`No se pudo bajar el tablero del proyecto:\n${got.err || got.out}`);
  return { remote, tip: g(projectRoot, ["rev-parse", "--verify", LOCAL_COPY]).out };
}

/**
 * El tablero del proyecto. Intenta ponerse al día con el remoto; si no llega, devuelve la última copia que tenía
 * (`offline: true`) con el motivo.
 * @returns {{ tasks: object[], offline: boolean, error: string|null, shared: boolean }}  `shared: false`: el proyecto
 *   no tiene repositorio remoto (no hay tablero compartido)
 */
export function sharedBoard(projectRoot) {
  try {
    remoteOf(projectRoot);
  } catch (err) {
    return { tasks: [], offline: false, error: err.message, shared: false };
  }
  try {
    const { tip } = fetchBoard(projectRoot);
    return { tasks: tip ? withProgram(readAt(projectRoot, LOCAL_COPY).tasks) : [], offline: false, error: null, shared: true };
  } catch (err) {
    const copy = g(projectRoot, ["rev-parse", "--verify", "--quiet", LOCAL_COPY], { allowFail: true });
    return { tasks: copy.ok ? withProgram(readAt(projectRoot, LOCAL_COPY).tasks) : [], offline: true, error: err.message, shared: true };
  }
}

const REJECTED = /non-fast-forward|fetch first|rejected|stale info|already exists|cannot lock ref|failed to update ref/i;

/**
 * Aplica una operación sobre lo último del remoto y la sube. Si otra PC subió algo en el medio, la vuelve a aplicar
 * sobre lo nuevo (ver arriba).
 * @param {string} projectRoot
 * @param {string} message  el mensaje del commit (qué se hizo)
 * @param {(doc: { seq: number, tasks: object[] }) => any} op  cambia `doc` y devuelve lo que la operación informa;
 *   tira `BoardError` si no se puede (ya tomada, no existe)
 * @param {{ beforePush?: (attempt: number) => void }} [hooks]  para las pruebas: algo que pasa justo antes de subir
 */
function apply(projectRoot, message, op, { beforePush } = {}) {
  let last = "";
  for (let attempt = 1; attempt <= TRIES; attempt++) {
    const { remote, tip } = fetchBoard(projectRoot);
    const doc = tip ? readAt(projectRoot, tip) : empty();
    const result = op(doc);
    if (doc.tasks.length > MAX_TASKS) throw new BoardError(`El tablero del proyecto llegó a su tope (${MAX_TASKS} tareas): eliminá las que ya no sirven`);
    const blob = g(projectRoot, ["hash-object", "-w", "--stdin"], { input: `${JSON.stringify(doc, null, 2)}\n` }).out;
    const tree = g(projectRoot, ["mktree"], { input: `100644 blob ${blob}\t${FILE}\n` }).out;
    const commit = g(projectRoot, [...identityArgs(projectRoot), "commit-tree", tree, ...(tip ? ["-p", tip] : []), "-m", message]).out;
    beforePush?.(attempt);
    // Sin forzar: si lo que hay en el remoto ya no es `tip`, git lo rechaza y se vuelve a empezar
    const pushed = g(projectRoot, ["push", remote, `${commit}:${BOARD_REF}`], { allowFail: true, timeoutMs: NETWORK_MS });
    if (pushed.ok) {
      g(projectRoot, ["update-ref", LOCAL_COPY, commit]);
      return result;
    }
    last = pushed.err || pushed.out;
    if (!REJECTED.test(last)) throw new Error(`No se pudo guardar en el tablero del proyecto:\n${last}`);
  }
  throw new Error(`El tablero del proyecto está cambiando mucho ahora mismo: probá de nuevo en un momento\n${last}`);
}

const find = (doc, id) => {
  if (!TASK_ID.test(String(id))) throw new BoardError("Tarea inválida");
  const t = doc.tasks.find((x) => x.id === id);
  if (!t) throw new BoardError(`La tarea ${id} ya no está en el tablero del proyecto`);
  return t;
};
const now = () => new Date().toISOString();

/**
 * Crea un trabajo del proyecto (un frente).
 * @param {{ title: string, description?: string|null, dependsOn?: string[], assignedTo?: string|null, deliverables?: string|null, by?: object }} input
 */
export function createSharedTask(projectRoot, { title, description = null, dependsOn = [], assignedTo = null, deliverables = null, by = {} }, hooks) {
  const t = text(title, 200);
  if (!t || t.length < 3) throw new BoardError("Escribí un título para la tarea");
  return apply(
    projectRoot,
    `Tablero: nueva tarea «${t.slice(0, 60)}»`,
    (doc) => {
      doc.seq += 1;
      const id = `P-${doc.seq}`;
      const task = { id, title: t, description: text(description, 8000), dependsOn: checkedDeps(doc, id, dependsOn), assignedTo: text(assignedTo, 80), deliverables: text(deliverables, 2000), status: "todo", createdAt: now(), createdBy: person(by), claim: null, doneAt: null, doneBy: null, note: null, updatedAt: now() };
      doc.tasks.push(task);
      return task;
    },
    hooks,
  );
}

/**
 * Crea varios frentes de una vez (una propuesta aprobada, `board/plan.mjs`), en **un solo cambio** del tablero: o
 * entran todos o ninguno. Entre ellos se nombran por una clave propia (`key`), que acá se cambia por el número que
 * le toca a cada uno.
 * @param {{ key: string, title: string, description?: string|null, deliverables?: string|null, dependsOn?: string[], assignedTo?: string|null }[]} fronts
 * @returns {{ key: string, id: string, title: string }[]}
 */
export function createSharedTasks(projectRoot, fronts, { by = {} } = {}, hooks) {
  const list = Array.isArray(fronts) ? fronts : [];
  if (!list.length) throw new BoardError("No hay frentes para sumar");
  return apply(
    projectRoot,
    `Tablero: se sumaron ${list.length} frentes de una propuesta`,
    (doc) => {
      const ids = new Map(list.map((f, i) => [String(f.key), `P-${doc.seq + i + 1}`]));
      doc.seq += list.length;
      const created = [];
      for (const f of list) {
        const id = ids.get(String(f.key));
        const t = text(f.title, 200);
        if (!t || t.length < 3) throw new BoardError(`El frente «${f.key}» no tiene título`);
        // Todavía sin dependencias: se validan cuando ya están todos (pueden nombrarse en cualquier orden)
        doc.tasks.push({ id, title: t, description: text(f.description, 8000), dependsOn: [], assignedTo: text(f.assignedTo, 80), deliverables: text(f.deliverables, 2000), status: "todo", createdAt: now(), createdBy: person(by), claim: null, doneAt: null, doneBy: null, note: null, updatedAt: now() });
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
    hooks,
  );
}

/** Cambia el título, la descripción o lo del frente (de qué depende, a qué PC le toca, qué entrega). Lo que no se pasa, queda. */
export function editSharedTask(projectRoot, id, { title, description, dependsOn, assignedTo, deliverables }, hooks) {
  return apply(
    projectRoot,
    `Tablero: se editó ${id}`,
    (doc) => {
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
      task.updatedAt = now();
      return task;
    },
    hooks,
  );
}

/**
 * Toma una tarea para esta PC (pasa a «en curso»). Si ya la tiene otra PC, no se puede: es justo lo que evita que dos
 * oficinas hagan lo mismo.
 * @param {{ by: { account?: string|null, floor?: string|null }, run?: string|null }} opts  `run`: la sesión que la trabaja
 */
export function claimSharedTask(projectRoot, id, { by = {}, run = null } = {}, hooks) {
  const me = person(by);
  if (!me.floor) throw new BoardError("No se sabe qué PC la toma");
  return apply(
    projectRoot,
    `Tablero: ${me.floor} toma ${id}`,
    (doc) => {
      const task = find(doc, id);
      if (task.status === "done") throw new BoardError(`${id} ya está terminada`);
      if (task.claim && !sameFloor(task.claim, me)) throw new BoardError(`${id} ya la tomó ${whoText(task.claim)}`);
      if (task.assignedTo && task.assignedTo !== me.floor) throw new BoardError(`${id} está asignada a ${task.assignedTo}`);
      // Un frente no arranca hasta que estén terminados aquellos de los que depende
      const waiting = (task.dependsOn ?? []).filter((d) => doc.tasks.some((o) => o.id === d && o.status !== "done"));
      if (waiting.length) throw new BoardError(`${id} espera a ${waiting.join(", ")}: ${waiting.length > 1 ? "tienen" : "tiene"} que terminar antes`);
      task.status = "doing";
      task.claim = { ...me, run: text(run, 80) ?? task.claim?.run ?? null, at: task.claim?.at ?? now() };
      task.updatedAt = now();
      return task;
    },
    hooks,
  );
}

/** Suelta una tarea (vuelve a «por hacer»). La suelta la PC que la tiene; otra solo con `force` (una PC que ya no está). */
export function releaseSharedTask(projectRoot, id, { by = {}, force = false } = {}, hooks) {
  const me = person(by);
  return apply(
    projectRoot,
    `Tablero: se soltó ${id}`,
    (doc) => {
      const task = find(doc, id);
      if (task.status !== "doing") throw new BoardError(`${id} no está en curso`);
      if (task.claim && !sameFloor(task.claim, me) && !force) throw new BoardError(`${id} la tiene ${whoText(task.claim)}: solo esa PC la suelta`);
      task.status = "todo";
      task.claim = null;
      task.updatedAt = now();
      return task;
    },
    hooks,
  );
}

/** Da una tarea por terminada, con una nota opcional (qué quedó, dónde). */
export function finishSharedTask(projectRoot, id, { by = {}, note = null } = {}, hooks) {
  const me = person(by);
  return apply(
    projectRoot,
    `Tablero: se terminó ${id}`,
    (doc) => {
      const task = find(doc, id);
      if (task.status === "done") return task;
      if (task.claim && !sameFloor(task.claim, me)) throw new BoardError(`${id} la tiene ${whoText(task.claim)}: la termina esa PC`);
      task.status = "done";
      task.doneAt = now();
      task.doneBy = me;
      if (note !== null) task.note = text(note, 2000);
      task.updatedAt = now();
      return task;
    },
    hooks,
  );
}

/** Vuelve a abrir una tarea terminada. */
export function reopenSharedTask(projectRoot, id, _opts = {}, hooks) {
  return apply(
    projectRoot,
    `Tablero: se reabrió ${id}`,
    (doc) => {
      const task = find(doc, id);
      if (task.status !== "done") throw new BoardError(`${id} no está terminada`);
      task.status = "todo";
      task.claim = null;
      task.doneAt = null;
      task.doneBy = null;
      task.updatedAt = now();
      return task;
    },
    hooks,
  );
}

/** Saca una tarea del tablero. Una que está en curso en otra PC no se saca. */
export function removeSharedTask(projectRoot, id, { by = {} } = {}, hooks) {
  const me = person(by);
  return apply(
    projectRoot,
    `Tablero: se quitó ${id}`,
    (doc) => {
      const task = find(doc, id);
      if (task.status === "doing" && task.claim && !sameFloor(task.claim, me)) throw new BoardError(`${id} la está haciendo ${whoText(task.claim)}: no se quita`);
      doc.tasks = doc.tasks.filter((t) => t.id !== id);
      // Las que dependían de ella dejan de esperarla
      for (const t of doc.tasks) if ((t.dependsOn ?? []).includes(id)) t.dependsOn = t.dependsOn.filter((d) => d !== id);
      return { id };
    },
    hooks,
  );
}
