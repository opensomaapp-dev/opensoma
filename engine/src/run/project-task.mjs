/**
 * Una sesión **atada a una tarea del tablero del proyecto** (el compartido entre PCs, `board/shared.mjs`): se lanza
 * desde la tarea y, cuando termina, la da por hecha sola. Así las otras PCs ven que ese trabajo está listo sin que
 * nadie tenga que acordarse de marcarlo (etapa 3 de docs/es/arquitectura/18-propuesta-varias-oficinas.md).
 *
 * También le cuenta al tablero **lo que gastó** en ese frente, y si se quedó **sin cupo** en sus herramientas (así se
 * lo pueden pasar a otra PC; etapa 7).
 *
 * Va aparte del motor (`engine.mjs`) porque el tablero compartido usa el relevo, y el relevo usa el motor.
 */
import { RUN_BRANCH_PREFIX, cleanProjectTask, noteProjectTask } from "./engine.mjs";
import { NETWORK_MS, gitRemote, publishRun, remoteOf } from "./relay.mjs";
import { TOOL_CONFIG_PATHS, git } from "./git.mjs";
import { changeImpact } from "../map/impact.mjs";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { dirname, join } from "node:path";
import { finishSharedTask, reportSharedTask, sharedBoard, spendShared, usesSharedBoard } from "../board/shared.mjs";

/** La tarea que eligió la persona al lanzar la sesión (el panel la pasa por entorno, como el equipo y la especificación). */
export function projectTaskFromEnv() {
  try {
    const raw = process.env.OPENSOMA_RUN_PROJECT_TASK;
    return raw ? cleanProjectTask(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

/**
 * Quién lanzó la sesión: la cuenta (el panel la deja en el `launch.json` de la sesión) y la PC. La PC es el nombre de
 * esta máquina, el mismo con el que opensoma la nombra en el tablero (`x-opensoma-piso`): así sirve también para una
 * sesión que se retoma, se aprueba o se rechaza, y para las que se lanzaron antes de que se guardara.
 * @returns {{ account: string|null, floor: string }}
 */
export function launchedBy(projectRoot, runId) {
  const s = (v, max) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
  let by = null;
  try {
    const file = join(projectRoot, ".opensoma", "runs", String(runId), "launch.json");
    const raw = existsSync(file) ? JSON.parse(readFileSync(file, "utf8"))?.env?.OPENSOMA_RUN_BY : process.env.OPENSOMA_RUN_BY;
    by = raw ? JSON.parse(raw) : null;
  } catch {
    /* sin el dato: queda la PC */
  }
  return { account: s(by?.account, 200), floor: s(by?.floor, 80) ?? hostname().slice(0, 80) };
}

const reportedFile = (projectRoot) => join(projectRoot, ".opensoma", "tablero", "gastos-informados.json");
function readReported(projectRoot) {
  try {
    const v = JSON.parse(readFileSync(reportedFile(projectRoot), "utf8"));
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

/**
 * Las sesiones del proyecto **que no salieron de un ítem** (la planificación que arma el backlog, una suelta): le
 * cuenta al tablero del proyecto lo que gastó cada una, así suma al consumo de su PC y del proyecto. Antes solo se
 * contaban las de los ítems, y la pantalla de consumo quedaba en cero aunque la planificación hubiera gastado.
 *
 * Recorre todas las sesiones de esta PC y sube las que gastaron algo que todavía no informó (lo informado se anota
 * en `.opensoma/tablero/gastos-informados.json`): así también entran las que terminaron antes de este cambio, o
 * mientras no había conexión. Solo en un proyecto que ya usa el tablero compartido: con una sola PC no hay nada que
 * sumar, y no se crea el tablero en el remoto por esto.
 * @returns {{ runs: string[], error: string|null }|null}  null: no había nada que informar
 */
export function reportLooseRuns(projectRoot, { spend = spendShared, uses = usesSharedBoard } = {}) {
  if (!uses(projectRoot)) return null;
  const dir = join(projectRoot, ".opensoma", "runs");
  let ids = [];
  try {
    ids = readdirSync(dir).sort();
  } catch {
    return null;
  }
  const reported = readReported(projectRoot);
  const done = [];
  let error = null;
  for (const id of ids) {
    let state;
    try {
      state = JSON.parse(readFileSync(join(dir, id, "state.json"), "utf8"));
    } catch {
      continue;
    }
    // (lo de una sesión que ayudó a otra oficina suma a ese ítem: lo informa al terminar, run/help.mjs)
    if (!state?.id || state.projectTask?.id || state.help) continue;
    const spent = spentOf(state);
    if (!(spent.usd > 0) && !(spent.tokens > 0)) continue;
    const mark = `${spent.tokens}|${spent.usd}`;
    if (reported[state.id] === mark) continue;
    try {
      spend(projectRoot, { by: launchedBy(projectRoot, state.id), ...spent });
      // Sin conexión queda en la cola del tablero y sube sola: ya cuenta como informada
      reported[state.id] = mark;
      done.push(state.id);
    } catch (err) {
      error = firstLine(err.message) || "no se pudo";
      break;
    }
  }
  if (done.length) {
    try {
      mkdirSync(dirname(reportedFile(projectRoot)), { recursive: true });
      writeFileSync(reportedFile(projectRoot), JSON.stringify(reported, null, 2));
    } catch {
      /* la próxima vez se vuelve a informar: reemplaza, no suma doble */
    }
  }
  return done.length || error ? { runs: done, error } : null;
}

const firstLine = (s) => String(s ?? "").split("\n")[0].trim();
/** Cuánto gastó cada herramienta que trabajó en la sesión: `{ herramienta: dólares }`. */
function toolsOf(state) {
  const out = {};
  for (const s of state?.steps ?? []) if (typeof s?.tool === "string" && s.tool) out[s.tool] = Math.round(((out[s.tool] ?? 0) + (Number(s.costUsd) || 0)) * 10000) / 10000;
  return out;
}
/** Cuántos tokens usó cada herramienta en la sesión: `{ herramienta: tokens }`. */
function toolTokensOf(state) {
  const out = {};
  for (const s of state?.steps ?? []) if (typeof s?.tool === "string" && s.tool && Number(s.tokens) > 0) out[s.tool] = (out[s.tool] ?? 0) + Number(s.tokens);
  return out;
}
/** Cuántas vueltas tuvo que dar la sesión: las veces que el revisor (o los tests) le devolvió una tarea a quien la hizo. */
const loopsOf = (state) => Object.values(state?.tasks ?? {}).reduce((n, t) => n + Object.values(t?.attempts ?? {}).reduce((a, v) => a + (Number(v) || 0), 0), 0);
/**
 * El consumo de la sesión **por rol y herramienta**, y cuánto fue **repetir**: un paso es repetido cuando el mismo
 * rol ya había trabajado esa misma tarea (el revisor la devolvió, fallaron los tests, la herramienta falló y siguió
 * otra). Es lo que se podría haber ahorrado.
 * @returns {{ redoTokens: number, roles: Record<string, Record<string, { tokens: number, steps: number, redo: number }>> }}
 */
export function effortOf(state) {
  const seen = new Set();
  const roles = {};
  let redoTokens = 0;
  for (const s of state?.steps ?? []) {
    if (typeof s?.role !== "string" || !s.role || typeof s?.tool !== "string" || !s.tool) continue;
    const key = `${s.task ?? ""}|${s.role}`;
    const again = seen.has(key);
    seen.add(key);
    const tokens = Number(s.tokens) || 0;
    const row = ((roles[s.role] ??= {})[s.tool] ??= { tokens: 0, steps: 0, redo: 0 });
    row.tokens += tokens;
    row.steps += 1;
    if (again) {
      row.redo += 1;
      redoTokens += tokens;
    }
  }
  return { redoTokens, roles };
}

const MAX_FILES = 150;
const MAX_USES = 60;
const MAX_DIFF = 4_000_000;
/**
 * Lo que **tocó** la sesión hasta ahora: los archivos que cambió su rama desde donde arrancó y, con el mapa de
 * impacto (`map/impact.mjs`), los archivos que **usan** lo que cambió. Con eso el tablero avisa, antes de integrar,
 * qué frentes de otras PCs van a chocar con este. Es una ayuda: si no se puede calcular, la sesión sigue igual.
 * @returns {{ files: string[], uses: string[], more: boolean }|null}  null: no se sabe (sin rama, sin git)
 */
export function workOf(projectRoot, state) {
  try {
    const base = state?.startSha;
    const head = state?.branch;
    if (!base || !head || state.mode === "project") return null;
    const range = `${base}...refs/heads/${head}`;
    const named = git(projectRoot, ["diff", "--name-only", range], { allowFail: true });
    if (!named.ok) return null;
    // La configuración de opensoma y de las herramientas, y las especificaciones, no son el trabajo que choca
    const own = (f) => TOOL_CONFIG_PATHS.some((p) => f === p || f.startsWith(`${p}/`)) || f.startsWith("specs/");
    const all = named.out.split("\n").map((f) => f.trim()).filter((f) => f && !own(f));
    const files = all.slice(0, MAX_FILES);
    let uses = [];
    try {
      const diff = git(projectRoot, ["diff", range], { allowFail: true });
      // Un cambio enorme (una carpeta generada) no se analiza: alcanza con los archivos
      if (diff.ok && diff.out.length <= MAX_DIFF) {
        const dir = state.integrationDir ?? projectRoot;
        const touched = new Set(all);
        const found = new Set();
        for (const f of changeImpact(dir, diff.out, { maxSymbols: 30, maxUses: 8 }).files) for (const c of f.changed) for (const u of c.uses) if (!touched.has(u.path)) found.add(u.path);
        uses = [...found].sort().slice(0, MAX_USES);
      }
    } catch {
      /* sin mapa de impacto: quedan los archivos */
    }
    return { files, uses, more: all.length > files.length };
  } catch {
    return null;
  }
}

/** Lo que la sesión lleva gastado, para el tablero: en tokens (lo que informan casi todas las herramientas) y en dólares (lo que informan pocas), y su retrabajo. */
const spentOf = (state) => {
  const effort = effortOf(state);
  return {
    run: state.id,
    usd: Number(state.costUsd) || 0,
    tools: toolsOf(state),
    tokens: Number(state.tokens) || 0,
    toolTokens: toolTokensOf(state),
    loops: loopsOf(state),
    ...(Object.keys(effort.roles).length ? effort : {}),
  };
};

/**
 * Si la sesión terminó y trabajaba una tarea del proyecto, la da por terminada en el tablero compartido (una sola vez),
 * con lo que gastó, y deja en la sesión cómo salió. Sin conexión, el cambio queda en la cola del tablero y sube solo
 * al volver. Si no se pudo (la tomó otra PC), la tarea queda «en curso»: se termina a mano desde Pisos, o sola la
 * próxima vez que la sesión se retome y termine.
 *
 * Si la sesión **no terminó** (se detuvo, falló o quedó esperando), informa igual lo que lleva gastado.
 *
 * No se marca si quedaron tareas de la sesión sin hacer: «terminada» con pendientes no es el trabajo hecho.
 * @param {string} projectRoot
 * @param {object} state  la sesión como quedó
 * @param {{ finish?: typeof finishSharedTask, report?: typeof reportSharedTask, work?: typeof workOf }} [deps]  para las pruebas
 * @returns {{ task: string, ok: boolean, error: string|null, queued?: boolean }|null}  null: no había nada que marcar
 */
export function closeProjectTask(projectRoot, state, { finish = finishSharedTask, report = reportSharedTask, work = workOf } = {}) {
  const task = state?.projectTask;
  if (!task?.id || task.doneAt) return null;
  // Con lo gastado va lo que tocó: así el tablero puede avisar de los choques con los otros frentes
  const touched = work(projectRoot, state);
  const spent = { ...spentOf(state), ...(touched ? { work: touched } : {}) };
  if (state.status !== "done" || Object.values(state.tasks ?? {}).some((t) => t.status !== "done")) {
    // No terminó: el frente sigue en curso, pero que se vea lo que lleva gastado
    if (spent.usd > 0 || spent.tokens > 0) {
      try {
        report(projectRoot, task.id, { by: task.by, ...spent });
      } catch {
        /* informativo */
      }
    }
    return null;
  }
  const note = [`Sesión ${state.id}`, state.branch && state.branch !== state.baseBranch ? `rama ${state.branch}` : null, state.nothingPending ? "ya estaba hecho" : null].filter(Boolean).join(" · ");
  let result;
  try {
    const r = finish(projectRoot, task.id, { by: task.by, note, ...spent });
    result = { ok: true, error: null, ...(r?.pending ? { queued: true } : {}) };
  } catch (err) {
    result = { ok: false, error: firstLine(err.message) || "no se pudo" };
  }
  try {
    noteProjectTask(projectRoot, state.id, result);
  } catch {
    /* informativo: el tablero ya quedó como quedó */
  }
  return { task: task.id, ...result };
}

/**
 * Lo que el ejecutor escucha del motor para avisarle al tablero del proyecto: cuando la sesión queda **esperando
 * cupo** (todas las herramientas del rol sin uso, hasta una hora), el frente lo dice, con lo gastado hasta ahí; cuando
 * vuelve a trabajar, se saca el aviso. Un límite momentáneo (se reintenta en minutos) no cuenta.
 *
 * Lo mismo cuando queda **esperando a una persona** (una aprobación o una consulta): desde otra PC se ve que ese
 * frente no avanza porque alguien tiene que contestar, y hace cuánto.
 * @returns {(state: object, event: object) => void}  para `createEngine(…, { onEvent })`
 */
export function projectTaskEvents(projectRoot, { report = reportSharedTask, work = workOf } = {}) {
  let stalled = false;
  let waiting = false;
  return (state, event) => {
    const task = state?.projectTask;
    if (!task?.id || task.doneAt) return;
    const send = (extra) => {
      try {
        const touched = work(projectRoot, state);
        report(projectRoot, task.id, { by: task.by, ...spentOf(state), ...(touched ? { work: touched } : {}), ...extra });
      } catch {
        /* informativo: la sesión sigue igual */
      }
    };
    if (event?.type === "waiting_limit" && !event.retry && !stalled) {
      stalled = true;
      const until = new Date(event.until);
      const when = Number.isNaN(until.getTime()) ? "" : ` hasta las ${until.toLocaleTimeString("es-AR", { hourCycle: "h23", hour: "2-digit", minute: "2-digit" })}`;
      send({ stalled: { tool: (event.tools ?? []).join(", "), text: `${event.role ?? "un rol"} sin cupo${when}` } });
    } else if ((event?.type === "gate" || event?.type === "person_question") && !waiting) {
      waiting = true;
      send({ waiting: { text: event.type === "gate" ? "espera una aprobación" : "espera una respuesta" } });
    } else if (event?.type === "gate_resolved") {
      // Una aprobación se resuelve en un proceso nuevo (el que esperaba ya terminó), que no sabe que el frente había
      // quedado esperando: se avisa siempre
      waiting = false;
      send({ waiting: null });
    } else if (event?.type === "step_started" && (stalled || waiting)) {
      const extra = { ...(stalled ? { stalled: null } : {}), ...(waiting ? { waiting: null } : {}) };
      stalled = false;
      waiting = false;
      send(extra);
    }
  };
}

/**
 * **De dónde parte la sesión de un ítem del backlog.** Los ítems ya no esperan a que cierre el sprint para arrancar:
 * lo que depende de un ítem se puede hacer apenas ese ítem se entregó. Entonces la sesión parte de:
 *  1. **lo del último sprint cerrado**, si su pull request todavía no se mergeó (su rama `sprint/<n>` en el remoto);
 *     si ya se mergeó, o no hay, de la rama principal;
 *  2. más **las ramas de los ítems de los que depende** que se terminaron y todavía no están ahí (las publicó la PC
 *     que los hizo al terminar; las de esta PC están acá).
 * Juntar esas ramas lo hace el motor al arrancar (`newRun`, con `base`): si alguna choca, una tarea del dev la junta.
 * @returns {{ ref: string, branch: string, label: string, merges: { id: string, ref: string, label: string }[] }|null}
 *   null: sin tablero compartido o sin conexión (el motor parte de la rama principal, como siempre)
 * @throws si un ítem del que depende se terminó en otra PC y su rama no está en el remoto (que lo entregue esa PC)
 */
export function itemBase(projectRoot, taskId, { board = sharedBoard } = {}) {
  let b;
  try {
    b = board(projectRoot);
  } catch {
    return null;
  }
  if (!b?.shared || b.offline) return null;
  const remote = remoteOf(projectRoot);
  if (!gitRemote(projectRoot, ["fetch", "--no-tags", "--prune", remote], { allowFail: true, timeoutMs: NETWORK_MS }).ok) return null;
  const has = (ref) => gitRemote(projectRoot, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`], { allowFail: true }).ok;
  const within = (a, c) => gitRemote(projectRoot, ["merge-base", "--is-ancestor", a, c], { allowFail: true }).ok;
  const head = gitRemote(projectRoot, ["symbolic-ref", "--quiet", "--short", `refs/remotes/${remote}/HEAD`], { allowFail: true });
  const mainRef = [head.ok ? head.out : null, `${remote}/main`, `${remote}/master`].find((r) => r && has(r));
  if (!mainRef) return null;
  let base = { ref: mainRef, branch: mainRef.slice(remote.length + 1), label: `lo último de ${mainRef}` };
  // El último sprint cerrado con su rama: si su PR no se mergeó todavía, se parte de ahí (trae todo lo cerrado)
  const last = [...(b.sprints?.history ?? [])].reverse().find((s) => s.branch);
  if (last && has(`${remote}/${last.branch}`) && !within(`${remote}/${last.branch}`, mainRef)) {
    base = { ref: `${remote}/${last.branch}`, branch: last.branch, label: `lo del sprint ${last.n} (${last.branch}, su PR todavía no se mergeó)` };
  }
  const task = b.tasks.find((t) => t.id === taskId);
  const merges = [];
  const missing = [];
  for (const depId of task?.dependsOn ?? []) {
    const dep = b.tasks.find((t) => t.id === depId);
    const run = dep?.status === "done" && /^[\w-]{4,64}$/.test(String(dep.claim?.run ?? "")) ? dep.claim.run : null;
    if (!run) continue; // sin terminar no se puede tomar; terminado a mano no tiene rama
    const branch = `${RUN_BRANCH_PREFIX}${run}`;
    const ref = has(`${remote}/${branch}`) ? `${remote}/${branch}` : has(`refs/heads/${branch}`) ? branch : null;
    if (!ref) {
      missing.push(`${depId} (${dep.doneBy?.floor ?? dep.claim?.floor ?? "otra PC"})`);
      continue;
    }
    if (within(ref, base.ref)) continue;
    merges.push({ id: depId, ref, label: branch });
  }
  if (missing.length) {
    throw new Error(`Lo de ${missing.join(", ")} está terminado pero su rama no se entregó: entregalo desde esa PC (en su sesión, «Entregar») y volvé a lanzar este ítem`);
  }
  return { ...base, merges };
}

/**
 * **Entregar el ítem**: al terminar su sesión, opensoma publica su rama (y su relevo) en el remoto, así lo puede
 * juntar el cierre del sprint desde cualquier PC y los ítems que dependen de este parten de ella. No abre un pull
 * request: el PR sale uno solo al cerrar el sprint. Si no se pudo (sin red), la sesión tiene el botón «Entregar».
 * @returns {{ ok: boolean, branch?: string, error?: string }|null}  null: no es la sesión de un ítem terminado
 */
export function deliverItem(projectRoot, state, { publish = publishRun } = {}) {
  if (!state?.projectTask?.id || state.status !== "done" || (state.versioning ?? "git") !== "git" || state.help) return null;
  if (Object.values(state.tasks ?? {}).some((t) => t.status !== "done")) return null;
  try {
    const r = publish(projectRoot, state.id, { by: launchedBy(projectRoot, state.id) });
    return { ok: true, branch: r.branch };
  } catch (err) {
    return { ok: false, error: firstLine(err.message) || "no se pudo" };
  }
}
