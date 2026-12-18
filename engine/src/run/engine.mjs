import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { basename, dirname, join, resolve } from "node:path";
import { homedir } from "node:os";
import { createHash, randomBytes } from "node:crypto";
import { loadRunTeam, loadTeam, runRoleOverrides, untrackSomaFiles } from "../team/build.mjs";
import { agentName } from "../team/render.mjs";
import { assertCleanProject, chooseKind, createWorkspace } from "./workspace/index.mjs";
import { listSpecs, setSpecStatus } from "../specs/store.mjs";
import { canResume, runStep as defaultRunStep, usableTools } from "./runners.mjs";
import { tokensOfLog } from "./observability.mjs";
import { LOGIN_HINT, clearAuthFailure, detectAuthFailure, detectConfigFailure, detectUsageLimit, exhaustedTools, limitKey, markAuthFailure, markExhausted } from "./limits.mjs";
import { FAILOVER_ORDER, TOOLS, isLocalModel, toolChain } from "../team/spec.mjs";
import { BOARD_MCP, boardServer, createBoard as defaultCreateBoard, runLabel } from "./board.mjs";
import { changeImpact, formatImpact } from "../map/impact.mjs";
import { deleteTask, listTasks as listBoardTasks } from "../board/store.mjs";
import { currentBranch, ensureRunExcludes, git as runGit } from "./git.mjs";
import { CATALOG } from "../tools/catalog.mjs";

/** Archivos de MCP del proyecto de las herramientas del catálogo (se copian a las copias de trabajo). */
const GENERIC_MCP_FILES = CATALOG.filter((t) => t.mcp?.file).map((t) => ({ file: t.mcp.file, format: t.mcp.format ?? null }));
import { runVerify as defaultRunVerify } from "./verify.mjs";
import { assignedSkills, skillUsage, skillUsageMarkdown } from "./skill-usage.mjs";
import { createConsumptionWatch } from "./consumption-alerts.mjs";
import { getAccessToken, oauthEnvVar } from "../lib/mcp-oauth.mjs";
import { secretsOutOfScope } from "../lib/secret-scope.mjs";
import { PERSON, askPerson, markUsed, openQuestionFor, waitAnswer } from "./questions.mjs";
import { isInternalActivity } from "./activity-filter.mjs";
import { DISPATCH_LABEL, dispatchPrompt, dispatcherAgent, readDispatch, readRouteCheck, routeCheckPrompt, routeFromLabels, routeLabel, validateRoute } from "./dispatch.mjs";
import { readPreferences } from "../lib/preferences.mjs";
import { loadPrReview, pullRequestReview } from "./pr-review.mjs";
import {
  RESULT_BLOCKED,
  RESULT_NOTHING,
  arbitrationPrompt,
  deliveryArbitrationPrompt,
  testExcerpt,
  failingTests,
  verifySummary,
  finalFixPrompt,
  baseConflictPrompt,
  RESULT_OK,
  RESULT_QUESTION,
  RESULT_WAIT,
  parseTriage,
  parseWait,
  triagePrompt,
  answerPrompt,
  closePrompt,
  publishPrompt,
  deliveryFixPrompt,
  parseDeliverables,
  parseQuestion,
  parseResult,
  runLevelPrompt,
  specInline,
  taskPrompt,
  said, timeCapNudge,
  returnGist,
} from "./prompts.mjs";

/**
 * Orquestador de una corrida (`opensoma run`). Trabaja como un equipo humano:
 *
 * 1. Planificación — analista, tech lead… en orden, en el worktree de integración (rama feature/<id>).
 *    El que produce `tasks` las crea en el tablero.
 * 2. Tareas — cada tarea recorre el flujo (dev → tester → reviewer…) en su propio worktree.
 *    `reviewer -> dev: { when: changes_requested }` vuelve atrás con la devolución.
 *    Al terminar se integra en la rama de la corrida y se corre `verify` (los tests del proyecto):
 *    si fallan, se deshace la integración y la tarea vuelve al dev con el error.
 * 3. Cierre — DevOps, documentación… trabajan sobre todo lo integrado.
 * 4. Entrega — verificación final + informe ENTREGA.md.
 *
 * Cualquier rol puede consultar a cualquier otro del equipo (`RESULTADO: pregunta` + `PARA: <rol>`):
 * el orquestador le lleva la pregunta, trae la respuesta y el rol sigue. Con `PARA: persona` le pregunta a la persona:
 * esa parte de la corrida espera su respuesta (panel, celular o CLI) y el resto del equipo sigue trabajando.
 * Aprobaciones (gates): la corrida se frena hasta `approve` / `reject`.
 * El estado vive en .opensoma/runs/<id>/state.json: se puede cortar y retomar.
 */

/**
 * Tope de un paso (minutos) si el team.yaml no dice otro (limits.step_minutes): los que trabajan las tareas pueden
 * compilar y probar, y planificar también puede ser largo (un arquitecto que escribe la especificación y sus
 * decisiones: en Aurora, Claude Code iba por el tercer documento de seis cuando lo cortaron los 15 minutos de antes).
 * Pasado el tope, la herramienta que venía trabajando sigue una vez en su misma conversación (ver `step`); recién
 * después el paso pasa a otra herramienta del rol.
 */
const STEP_MINUTES = { task: 30, other: 30 };
const MAX_QUESTIONS_PER_STEP = 3;
// Cuántas veces decide quien coordina por el mismo trabado (agente y tarea) antes de pasárselo a la persona
const MAX_TRIAGES = 3;

/**
 * ¿El agente dice, de su propio trabajo, que lo dejó **incompleto**? («El trabajo quedó incompleto», «the work is
 * incomplete», «no pude terminar»). Habla de lo suyo: «TASK-26 sigue incompleta», dicho por quien revisa o decide, no
 * cuenta. Lo usa `step` para no pasarle a quien revisa algo que quien lo hizo ya sabe que no está.
 */
const INCOMPLETE_TEXT =
  /\b(?:el\s+)?trabajo\s+(?:qued[oó]|est[aá]|sigue|queda)\s+[*_`]*incompleto|\bqued[oó]\s+[*_`]*incompleto[*_`]*\s*[.:;,]|\bno\s+(?:lo\s+)?(?:pude|logr[eé]|llegu[eé]\s+a)\s+(?:terminar|completar)|\b(?:the\s+)?work\s+(?:is|remains|was\s+left|is\s+still)\s+[*_`]*incomplete|\bleft\s+(?:it|the\s+work)\s+[*_`]*incomplete|\b(?:could\s*n[o']t|was\s+not\s+able\s+to|wasn't\s+able\s+to)\s+(?:finish|complete)\b/i;
export function declaresIncomplete(text) {
  return INCOMPLETE_TEXT.test(String(text ?? ""));
}
/** Cuántas veces se le pide a la misma herramienta que termine lo que ella misma dijo que dejó incompleto. */
const MAX_FINISH_NUDGES = 2;

/**
 * Con qué herramienta **hizo** la tarea su dueño (el último paso suyo que terminó bien), para que quien la revisa use
 * otra. null si quien pregunta es el dueño, o si todavía nadie la trabajó.
 */
export function authorTool(state, taskId, roleId) {
  const owner = state.tasks?.[taskId]?.role;
  if (!owner || owner === roleId) return null;
  for (let i = (state.steps ?? []).length - 1; i >= 0; i--) {
    const s = state.steps[i];
    if (s.task === taskId && s.role === owner && s.ok && s.tool) return s.tool;
  }
  return null;
}

/**
 * Hasta cuántas líneas cambiadas un arreglo es **chico**: quien ya había aprobado la tarea no la vuelve a revisar por
 * eso (lo mira quien lo pidió). Más que esto ya es otro trabajo, y vuelve a pasar por todos.
 */
export const SMALL_FIX_LINES = 200;

/**
 * Hasta cuántas líneas quien ya aprobó no vuelve a mirar un arreglo que tocó **solo los archivos que nombró quien
 * devolvió la tarea** (más que eso ya es rehacer el trabajo, lo haya pedido quien lo haya pedido).
 */
export const ASKED_FIX_LINES = 600;

/**
 * Archivos que escribe un programa y nadie revisa a mano (los de versiones exactas de las dependencias): no cuentan
 * para saber si un arreglo es chico. Un arreglo de dos líneas que cambia una dependencia mueve cientos de líneas de
 * estos archivos, y con eso la tarea volvía a pasar por todos.
 */
const WRITTEN_BY_A_PROGRAM = /(^|\/)[^/]*([-.]lock(\.[a-z0-9]+)?|\.lockb|\.sum)$/i;
export const writtenByAProgram = (file) => WRITTEN_BY_A_PROGRAM.test(String(file ?? ""));

/** Cuántas líneas cambió un diff en cada archivo (sirve el de git y el de las versiones propias). */
export function changedByFile(diff) {
  const out = new Map();
  let file = "";
  for (const l of String(diff ?? "").split("\n")) {
    const head = l.match(/^diff --git a\/(.+?) b\/(.+)$/);
    if (head) {
      file = head[2];
      if (!out.has(file)) out.set(file, 0);
      continue;
    }
    if (l.startsWith("+++") || l.startsWith("---")) continue;
    if (l[0] === "+" || l[0] === "-") out.set(file, (out.get(file) ?? 0) + 1);
  }
  return out;
}

/**
 * Si un pedido (la devolución de quien revisa) nombra un archivo: por su ruta o por su nombre. Un nombre muy corto
 * (`a.ts`) solo vale con la ruta, para que no coincida con cualquier cosa.
 */
export function namesFile(request, file) {
  const text = String(request ?? "");
  const path = String(file ?? "").replace(/\\/g, "/");
  if (!path) return false;
  if (text.includes(path)) return true;
  const base = path.split("/").pop();
  return base.length >= 6 && text.includes(base);
}

/** Cuántas líneas agrega o saca un diff (sin contar los encabezados `+++` / `---` de cada archivo). */
export function changedLines(diff) {
  let n = 0;
  for (const l of String(diff ?? "").split("\n")) {
    if ((l[0] === "+" || l[0] === "-") && !l.startsWith("+++") && !l.startsWith("---")) n++;
  }
  return n;
}

/**
 * Qué revisores «solo cuando hace falta» marcó quien planificó para una tarea (etiquetas `revisa:<rol>`;
 * `revisa:nadie` = ninguno). null si la tarea no tiene ninguna de esas etiquetas: entonces la revisan todos, como
 * siempre (nadie se queda sin revisión porque quien planificó se olvidó de marcar).
 */
export function reviewMarks(labels) {
  const marks = (labels ?? []).map((x) => /^revisa:(\S+)$/.exec(x)?.[1]).filter(Boolean);
  return marks.length ? marks : null;
}

export function runsDir(projectRoot) {
  return join(projectRoot, ".opensoma", "runs");
}

function statePath(projectRoot, id) {
  return join(runsDir(projectRoot), id, "state.json");
}

export function loadRun(projectRoot, id) {
  const p = statePath(projectRoot, id);
  if (!existsSync(p)) throw new Error(`No existe la corrida ${id}`);
  // El orquestador lo reescribe a cada rato desde otro proceso: si justo se lee a medio escribir (o Windows no deja
  // abrirlo en ese instante), se espera un momento y se lee de nuevo, en vez de fallar con «Unexpected end of JSON input»
  for (let i = 0; ; i++) {
    try {
      return JSON.parse(readFileSync(p, "utf8"));
    } catch (err) {
      if (i < 10) {
        pause(30);
        continue;
      }
      throw new Error(`No se pudo leer el estado de la sesión ${id} (${err.message})`);
    }
  }
}

/** Espera sin soltar el hilo (para reintentos cortos sobre un archivo que otro proceso está tocando). */
function pause(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/**
 * La sesión que está trabajando ahora en el proyecto, o esperando una aprobación tuya (las dos tienen la carpeta del
 * proyecto en su rama). Una sola a la vez: dos sesiones en la misma carpeta se cambian la rama entre ellas y mezclan
 * su trabajo. Una sesión detenida, bloqueada, terminada o cuyo proceso se cortó no cuenta.
 * @returns {object|null}
 */
export function activeRun(projectRoot, exceptId = null) {
  return (
    listRuns(projectRoot).find((s) => s.id !== exceptId && ((s.status === "running" && isAlive(s.pid)) || s.status === "waiting_approval")) ?? null
  );
}

/** Corta si otra sesión está trabajando en el proyecto (para empezar, retomar o aprobar). */
export function assertNoOtherActiveRun(projectRoot, exceptId, what) {
  const a = activeRun(projectRoot, exceptId);
  if (!a) return;
  const order = String(a.order ?? "").split("\n")[0].slice(0, 80);
  throw new Error(
    `Ya hay una sesión trabajando en este proyecto: «${order}» (${a.id}${a.status === "waiting_approval" ? ", esperando tu aprobación" : ""}). ` +
      `Una sesión a la vez: esperá a que termine, o detenela, antes de ${what}.`,
  );
}

/**
 * Lo que la sesión nueva necesita saber de la anterior a la que continúa (orden, equipo, estado y el resumen de su
 * entrega). Agnóstico: es lo que la sesión anterior dejó escrito, sea código, un escrito o una campaña.
 */
function previousRunInfo(projectRoot, prev) {
  let report = null;
  try {
    report = readFileSync(join(runsDir(projectRoot), prev.id, "ENTREGA.md"), "utf8").slice(0, 8000);
  } catch {
    /* sin informe todavía (sesión detenida o bloqueada) */
  }
  return { id: prev.id, order: prev.order, team: prev.team ?? null, status: prev.status, branch: prev.branch ?? null, report };
}

/**
 * La sesión de ese ítem del backlog cuyo estado se dañó (su `state.json` existe y no se puede leer) y cuya rama sigue
 * en el repositorio: la más nueva, o null. De ella queda cómo se lanzó (`launch.json`), sus eventos y sus ramas (la
 * de la sesión y las de las tareas que estaban en curso). Con eso una sesión nueva del ítem sigue su trabajo.
 */
export function damagedRunOf(projectRoot, itemId) {
  const dir = runsDir(projectRoot);
  if (!itemId || !existsSync(dir)) return null;
  for (const id of readdirSync(dir).sort().reverse()) {
    const p = statePath(projectRoot, id);
    if (!existsSync(p)) continue;
    try {
      JSON.parse(readFileSync(p, "utf8"));
      continue;
    } catch {
      /* dañado: sirve */
    }
    let launch = null;
    try {
      launch = JSON.parse(readFileSync(join(dir, id, "launch.json"), "utf8"));
      if (JSON.parse(launch.env?.OPENSOMA_RUN_PROJECT_TASK ?? "null")?.id !== itemId) continue;
    } catch {
      continue;
    }
    const branch = `${RUN_BRANCH_PREFIX}${id}`;
    if (!runGit(projectRoot, ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`], { allowFail: true }).ok) continue;
    const taskBranches = runGit(projectRoot, ["for-each-ref", "--format=%(refname:short)", `refs/heads/${branch}-*`], { allowFail: true })
      .out.split("\n")
      .filter(Boolean);
    // Qué tareas tenía y cómo iban, por los eventos (lo último que se supo de cada una)
    const tasks = new Map();
    try {
      for (const line of readFileSync(join(dir, id, "events.jsonl"), "utf8").split("\n")) {
        if (!line) continue;
        let e;
        try {
          e = JSON.parse(line);
        } catch {
          continue;
        }
        if (e.type === "task" && e.task) tasks.set(e.task, { title: e.title ?? tasks.get(e.task)?.title ?? "", status: e.status ?? tasks.get(e.task)?.status ?? "" });
      }
    } catch {
      /* sin eventos: se sigue igual, desde la rama */
    }
    const report = [
      "Esa sesión se cortó antes de terminar y su estado se perdió. Lo que hizo está en la carpeta: lo que había integrado y, sin revisar del todo, lo que tenían hecho las tareas que estaban en curso.",
      "Mirá qué quedó hecho y planificá solo lo que falta (y revisar lo que quedó sin revisar).",
      ...(tasks.size ? ["", "Las tareas que tenía, con lo último que se supo de cada una:", ...[...tasks].map(([t, v]) => `- ${t}: ${v.title} (${v.status || "sin dato"})`)] : []),
    ].join("\n");
    return { id, branch, taskBranches, merged: [], order: String(launch.args?.[1] ?? ""), report };
  }
  return null;
}

export function listRuns(projectRoot) {
  const dir = runsDir(projectRoot);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((id) => existsSync(statePath(projectRoot, id)))
    // Una sesión con el estado dañado (se cortó la PC a medio guardar) no puede dejar al proyecto sin lista de
    // sesiones ni sin poder empezar otra: se saltea
    .flatMap((id) => {
      try {
        return [loadRun(projectRoot, id)];
      } catch {
        return [];
      }
    })
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

function save(state) {
  const p = statePath(state.projectRoot, state.id);
  mkdirSync(dirname(p), { recursive: true });
  state.updatedAt = new Date().toISOString();
  const text = `${JSON.stringify(state, null, 2)}\n`;
  // Se escribe aparte y se cambia de nombre: si al orquestador lo cortan (Detener) a medio escribir, el estado
  // anterior queda entero. Antes quedaba un state.json cortado y la sesión no se podía detener ni abrir.
  const tmp = `${p}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, text);
    for (let i = 0; ; i++) {
      try {
        renameSync(tmp, p);
        break;
      } catch (err) {
        // Windows: otro proceso (el panel) lo tiene abierto para leer en este instante
        if (i >= 10) throw err;
        pause(30);
      }
    }
  } catch {
    writeFileSync(p, text);
    rmSync(tmp, { force: true });
  }
}

export { assertCleanProject };

/** Carpeta de worktrees (modo worktrees): al lado del proyecto, para que tests/linters del proyecto no los vean. */
function worktreesRoot(projectRoot, runId) {
  return join(dirname(projectRoot), `${basename(projectRoot)}-opensoma`, runId);
}

/**
 * Modo proyecto con varios devs a la vez: cada uno escribe en una copia de trabajo temporal fuera
 * del proyecto (en ~/.opensoma/work) y su tarea se integra al proyecto apenas se aprueba.
 * Se borra sola al integrarse: el usuario solo ve el código en su carpeta.
 */
function parallelWorkRoot(projectRoot, runId) {
  const hash = createHash("sha1").update(projectRoot).digest("hex").slice(0, 8);
  return join(process.env.OPENSOMA_WORK_DIR || join(homedir(), ".opensoma", "work"), `${basename(projectRoot)}-${hash}`, runId);
}

/** Cuántos agentes pueden trabajar a la vez en tareas: réplicas de cada uno de «Por cada tarea», con el tope del equipo. */
function parallelism(team, plan) {
  const replicas = plan.taskRoles.reduce((n, id) => n + (plan.byId.get(id).replicas ?? 1), 0);
  return Math.max(1, Math.min(team.limits.maxParallel, replicas));
}

/** Orden topológico de `ids` según las aristas sin condición; empate = orden del YAML. */
function topo(ids, flow) {
  const set = new Set(ids);
  const edges = flow.filter((e) => !e.when && set.has(e.from) && set.has(e.to));
  const indeg = new Map(ids.map((id) => [id, 0]));
  for (const e of edges) indeg.set(e.to, indeg.get(e.to) + 1);
  const order = [];
  const pending = [...ids];
  while (pending.length) {
    const i = pending.findIndex((id) => indeg.get(id) === 0);
    const id = pending.splice(i === -1 ? 0 : i, 1)[0];
    order.push(id);
    for (const e of edges) if (e.from === id) indeg.set(e.to, indeg.get(e.to) - 1);
  }
  return order;
}

/**
 * Estructura del equipo para el orquestador: qué roles planifican, cuáles trabajan por tarea
 * y cuáles cierran. `stage` explícito manda; si no, se deduce del flujo.
 *
 * Todo agente que no es de planificación trabaja con las tareas que le asignó la planificación en el tablero
 * (`role:<id>`): la etapa dice cuándo. Los de «Por cada tarea» (`taskRoles`) hacen las suyas y, si el recorrido lo
 * dice (`a -> b` sin condición), le pasan cada tarea terminada al siguiente (revisar, probar…): esos son los
 * `chained`, que además trabajan sobre lo que les pasan. Los de Cierre y Entrega hacen las suyas al final.
 */
export function planTeam(team) {
  const byId = new Map(team.roles.map((r) => [r.id, r]));
  const stageOf = (id) => byId.get(id)?.stage ?? null;
  const LATE = ["plan", "close", "publish"];
  // Por tarea: los de esa etapa y los que se alcanzan desde ellos por el recorrido (sin cruzar a planificación o
  // cierre). Un equipo viejo sin etapas escritas arranca de los que consumen "tasks"
  const seeds = team.roles.filter((r) => r.stage === "task" || (!r.stage && r.consumes.includes("tasks"))).map((r) => r.id);
  const reached = new Set();
  const stack = [...seeds];
  while (stack.length) {
    const id = stack.pop();
    if (reached.has(id) || LATE.includes(stageOf(id))) continue;
    reached.add(id);
    for (const e of team.flow) if (e.from === id) stack.push(e.to);
  }
  // Los que reciben el trabajo de otro de su etapa cuando termina (el recorrido sin condición)
  const chained = new Set([...reached].filter((id) => team.flow.some((e) => !e.when && e.to === id && e.from !== id && reached.has(e.from))));
  // Primero los que arrancan las tareas, después los del recorrido, cada grupo en orden de flujo
  // (empate: el orden del YAML)
  const ordered = topo(team.roles.map((r) => r.id).filter((id) => reached.has(id)), team.flow);
  const taskRoles = [...ordered.filter((id) => !chained.has(id)), ...ordered.filter((id) => chained.has(id))];
  const taskRole = taskRoles[0] ?? null;
  const pipeline = new Set(taskRoles);

  const close = topo(team.roles.filter((r) => r.stage === "close").map((r) => r.id), team.flow);
  // Entrega: al final, con todo terminado y verificado (publicar, enviar…)
  const publish = topo(team.roles.filter((r) => r.stage === "publish").map((r) => r.id), team.flow);
  const runLevel = topo(
    team.roles.map((r) => r.id).filter((id) => !pipeline.has(id) && !close.includes(id) && !publish.includes(id)),
    team.flow,
  );
  const taskProducer = runLevel.find((id) => byId.get(id).produces.includes("tasks")) ?? null;

  /**
   * A quién puede consultar un rol: a cualquier otro del equipo (los agentes se arreglan entre ellos; no se configura).
   * Quien responde lo hace en solo lectura, viendo lo que lleva hecho, así que no hay riesgo en preguntarle a cualquiera.
   * (`consult:` de un team.yaml de antes ya no se usa.)
   */
  const askable = (id) => team.roles.map((r) => r.id).filter((x) => x !== id);
  // A quiénes les asigna tareas la planificación: todos los que no planifican
  const assignable = [...taskRoles, ...close, ...publish];
  return { byId, taskRole, taskRoles, chained, pipeline, runLevel, close, publish, taskProducer, askable, assignable };
}

/** Lo que se le dice a quien planifica cuando hay agentes sin tareas: las piden. */
function missingTasksText(state, plan, missing) {
  const where = (id) => (plan.close.includes(id) ? "Cierre" : plan.publish.includes(id) ? "Entrega" : "Por cada tarea");
  return (
    "Estos agentes no tienen tareas asignadas en el tablero y te las piden: cada agente que no planifica trabaja con las " +
    "tareas que le dejás vos.\n\n" +
    missing.map((id) => `- \`role:${id}\` (${where(id)})${plan.byId.get(id)?.description ? ` — ${plan.byId.get(id).description}` : ""}`).join("\n") +
    `\n\nCreales las suyas con \`task_create\` (etiquetas \`run:${state.id}\` y \`role:<agente>\`), según lo que hace cada uno y lo ` +
    "que pide la orden; las de Cierre y Entrega, que dependan de las demás. Si a alguno de verdad no le toca nada en esta " +
    "orden, decilo en tu respuesta (con el porqué) y no le inventes trabajo."
  );
}

/** Devolución al desarrollador de la tarea: siempre posible para los roles que la trabajan después de él. */
const RETURN_TO_OWNER = "changes_requested";
/**
 * Cuántas veces un rol de planificación le puede devolver el trabajo a uno anterior (el revisor del backlog al que lo
 * escribió) antes de frenar la sesión para que lo mire una persona: si no se ponen de acuerdo, dar vueltas gasta.
 */
const MAX_PLAN_RETURNS = 3;

/**
 * Resultados posibles de un rol = condiciones de sus caminos salientes. Además, los roles que trabajan una tarea
 * después del dev (tester, reviewer…) siempre pueden devolvérsela (changes_requested), aunque el flujo no lo diga:
 * si encuentran un defecto en código que no les toca, el equipo lo resuelve solo en vez de trabarse.
 */
/**
 * Rama de cada sesión: `feature/<id>`. Antes era `opensoma/<id>` y el nombre de la herramienta quedaba en cada PR; las
 * sesiones viejas se siguen reconociendo.
 */
export const RUN_BRANCH_PREFIX = "feature/";
export const RUN_BRANCH = /^(?:feature|opensoma)\/([\w-]+)$/;

/** Rama que pide integrar una tarea (etiqueta `integrar:<rama>`), o null. */
export function integrateRef(labels) {
  const l = (labels ?? []).find((x) => /^integrar:\S+$/.test(x));
  return l ? l.slice("integrar:".length) : null;
}

// Archivos de texto (documentación, contratos, briefs): un conflicto que se resolvió juntando las dos versiones no
// necesita verificación del proyecto para confiar en el resultado
const TEXT_DOC = /\.(md|mdx|markdown|txt|rst|adoc)$/i;
const CONTAINER_TEXT = /\b(docker|podman|kubectl|minikube|helm|nerdctl)\b/i;

/** Herramientas que encierran al agente en un sandbox (puede no dejarle llegar a Docker, al .git o a la red). */
const SANDBOXED_TOOLS = ["codex"];
/** Lo que dice un agente cuando el sandbox le bloqueó algo (ej. "Permission denied al crear .git/index.lock"). */
const SANDBOX_BLOCK_TEXT =
  /sandbox|index\.lock|cannot connect to the docker daemon|docker daemon|dockerDesktopLinuxEngine|docker_engine|npipe|permission denied|access (is )?denied|operation not permitted|\bEPERM\b|\bEACCES\b|signal pipe|solo lectura de \.git|no (tengo|tiene) acceso a docker|AccessDeniedException|fall[óo] al descargar|no (pude|pudo|se pudo) descargar|could not (download|resolve|transfer)|writing outside of the project/i;

/**
 * El agente terminó "bien", pero contando que el sandbox no le dejó llegar a Docker. Pasó con el equipo de QA de
 * wa-banking-channel: Codex probó el canal sin poder levantar el entorno ("permiso denegado al pipe
 * dockerDesktopLinuxEngine"), salteó lo que lo necesitaba y el informe salió NO_APTO sin haber probado nada de verdad.
 */
const DOCKER_SANDBOX_TEXT =
  /dockerDesktopLinuxEngine|docker_engine|cannot connect to the docker daemon|(docker|npipe)[^\n]{0,80}(permission denied|access (is )?denied|acceso denegado|permiso denegado)/i;

/**
 * ¿El rol necesita la máquina completa? Escribe y el equipo trabaja con contenedores: su verificación los usa, o el rol
 * es de devops/plataforma o habla de ellos. Con Codex, el sandbox no deja llegar al daemon de Docker: estos pasos van sin
 * sandbox, como los de entrega (y como Claude Code). Agnóstico: lo dice el equipo, no un lenguaje.
 */
export function needsHostAccess(team, role) {
  if (role.access !== "write" || role.virtual) return false;
  if (CONTAINER_TEXT.test(String(team.verify?.command ?? ""))) return true;
  if (/^(devops|plataforma|platform|infra)/i.test(String(role.area ?? ""))) return true;
  return CONTAINER_TEXT.test(`${role.description ?? ""} ${role.id}`);
}

/**
 * ¿El paso usó alguna herramienta de ese servidor MCP? Se mira el registro tal cual de la herramienta: cada una
 * nombra distinto las herramientas MCP (mcp__notion__fetch, notion_notion-fetch, notion-search…), pero todas llevan
 * el nombre del servidor en el campo de la herramienta.
 */
function usedMcp(logFile, server) {
  try {
    const log = readFileSync(logFile, "utf8");
    const name = server.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`"(tool|name|tool_name|toolName)"\\s*:\\s*"[^"]*${name}`, "i").test(log);
  } catch {
    return true; // sin registro no se puede saber: no se traba la sesión por eso
  }
}

/**
 * A quiénes de la planificación les puede devolver el trabajo un rol que no tiene ese camino escrito: los roles de
 * planificación que trabajaron antes que él. Un revisor (el Scrum Master) sin `-> x: { when: changes_requested }` solo
 * podía preguntar; quien responde una consulta no modifica nada, así que nadie aplicaba los cambios y terminaba
 * pidiéndoselo a la persona (pasó en Aurora: el camino se había perdido al guardar el equipo desde la app). Ahora el
 * equipo se arregla solo aunque el team.yaml no lo diga.
 */
function implicitPlanBack(team, roleId) {
  const plan = planTeam(team);
  const i = plan.runLevel.indexOf(roleId);
  if (i <= 0 || team.flow.some((e) => e.from === roleId && e.when)) return [];
  return plan.runLevel.slice(0, i);
}

/**
 * A quiénes de la planificación les puede devolver el trabajo un rol: los de su recorrido (`a -> b: { when: … }`,
 * puede haber varios: el Scrum Master al analista o al Product Owner) o, si no tiene ninguno escrito, los que
 * trabajaron antes. Con varios, elige con una línea `PARA: <rol>`.
 */
function planReturnTargets(team, roleId) {
  const plan = planTeam(team);
  const i = plan.runLevel.indexOf(roleId);
  if (i <= 0) return [];
  const written = team.flow.filter((e) => e.from === roleId && e.when && plan.runLevel.indexOf(e.to) >= 0 && plan.runLevel.indexOf(e.to) < i).map((e) => e.to);
  return written.length ? [...new Set(written)] : implicitPlanBack(team, roleId);
}

/**
 * A quiénes les puede devolver el trabajo un rol del cierre: los de su recorrido (`a -> b: { when: … }`) o, si no
 * tiene ninguno escrito, los que **hicieron** algo antes que él y pueden corregirlo (escriben): los que trabajan las
 * tareas y los del cierre que ya pasaron. Antes el cierre no tenía vuelta atrás: quien encontraba algo mal en lo
 * integrado (el que documenta ve que una respuesta no es la que pide la especificación) solo podía avisarlo en su
 * respuesta, y la sesión entregaba igual. Quien lo hizo es quien lo corrige, también al final.
 */
function closeReturnTargets(team, roleId) {
  const plan = planTeam(team);
  const i = plan.close.indexOf(roleId);
  if (i < 0) return [];
  const before = (id) => plan.pipeline.has(id) || (plan.close.indexOf(id) >= 0 && plan.close.indexOf(id) < i);
  const written = team.flow.filter((e) => e.from === roleId && e.when && e.to !== roleId && before(e.to)).map((e) => e.to);
  if (written.length) return [...new Set(written)];
  if (team.flow.some((e) => e.from === roleId && e.when)) return [];
  return [...plan.taskRoles, ...plan.close.slice(0, i)].filter((id) => plan.byId.get(id).access === "write");
}

function outcomesFor(team, roleId) {
  const out = new Set(team.flow.filter((e) => e.from === roleId && e.when).map((e) => e.when));
  const plan = planTeam(team);
  // Quien recibe el trabajo de otro en el recorrido siempre se lo puede devolver a quien hizo la tarea
  if (plan.chained.has(roleId)) out.add(RETURN_TO_OWNER);
  // En la planificación, a quien trabajó antes (ver implicitPlanBack)
  if (implicitPlanBack(team, roleId).length) out.add(RETURN_TO_OWNER);
  // En el cierre, a quien hizo lo que no cierra (ver closeReturnTargets)
  if (closeReturnTargets(team, roleId).length) out.add(RETURN_TO_OWNER);
  return [...out];
}

/**
 * @param {object} deps  inyectables para tests: runStep, createBoard, runVerify, log
 */
export function createEngine(projectRootIn, deps = {}) {
  // Siempre la misma forma de la ruta (C:/x y C:\x son la misma carpeta): las carpetas se comparan como texto
  const projectRoot = resolve(projectRootIn);
  const runStep = deps.runStep ?? defaultRunStep;
  const runVerify = deps.runVerify ?? defaultRunVerify;
  const board = (deps.createBoard ?? defaultCreateBoard)(projectRoot);
  const log = deps.log ?? (() => {});
  // Qué herramientas hay en esta PC (null = no se mira: tests con runStep falso)
  let toolsCache;
  const toolsAvailable = deps.availableTools ?? (deps.runStep ? () => null : () => (toolsCache ??= usableTools()));
  const sleepMs = deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  // IA por defecto de la persona (la usa el despachador de pedidos)
  const preferences = deps.readPreferences ?? readPreferences;

  // Espacio de trabajo de cada corrida (git o carpeta): el motor no llama a git, le pide al proveedor
  const workspaces = {};
  /** Proveedor de la corrida (las corridas de antes de los proveedores son git). */
  const W = (state) => (workspaces[state.versioning ?? "git"] ??= createWorkspace(projectRoot, state.versioning ?? "git"));


  // ── La ayuda entre oficinas (docs/es/arquitectura/21-ayuda-entre-oficinas.md) ─────────────────────────────────
  // `deps.help` lo pone el ejecutor (run/help.mjs): habla con el tablero del proyecto y con el remoto. Sin eso (las
  // pruebas, una sola PC) la sesión trabaja como siempre.
  const help = deps.help ?? null;
  const HELP_EVERY_MS = deps.helpEveryMs ?? 60_000;
  const helpChecked = new Map();
  const HELP_ALIVE_EVERY_MS = deps.helpAliveMs ?? 5 * 60_000;
  /** Las sesiones que están esperando una respuesta de la persona (cuántas consultas abiertas). */
  const askingPerson = new Map();

  /**
   * Una sesión que ayuda a otra oficina avisa cada tanto que sigue trabajando, así la dueña no la recupera. Mientras
   * espera a la persona no avisa: en esta PC puede no haber nadie, y la dueña, si ya no tiene otra cosa, la hace ella.
   * @returns {() => void}  para dejar de avisar
   */
  function helpHeartbeat(state) {
    if (!state.help || !help?.alive) return () => {};
    const beat = () => {
      if (state.status !== "running" || (askingPerson.get(state.id) ?? 0) > 0) return;
      Promise.resolve()
        .then(() => help.alive(state))
        .catch((err) => log(`! ayuda: no se pudo avisar que sigue: ${firstLine(err.message)}`));
    };
    beat();
    const timer = setInterval(beat, HELP_ALIVE_EVERY_MS);
    timer.unref?.();
    return () => clearInterval(timer);
  }

  /** ¿Se puede prestar esta tarea? Una común (sin integrar ramas ni rutas de un pedido), sin empezar y que ninguna otra espere. */
  function lendable(state, t) {
    if (t.status !== "pending" || !t.boardReady || t.integrate || t.dispatch || t.route || t.startAt || t.noLend || t.helped) return false;
    if (Object.keys(t.attempts ?? {}).length || t.startSha) return false;
    // Las que otras esperan las hace la dueña: prestarlas demoraría todo lo que viene atrás
    return !Object.values(state.tasks).some((o) => o.waitingFor?.includes(t.id));
  }

  /**
   * Una vuelta de la ayuda: junta lo que volvió de otra PC, recupera lo que nadie tomó si la sesión tiene lugar, y
   * presta lo que no va a poder empezar ahora si hay una oficina libre. Cada `HELP_EVERY_MS` (va contra la red).
   * @param {object[]} waiting  las tareas listas que esta vuelta no empezó (no hay lugar)
   * @param {number} free  cuántas tareas más podría empezar ahora
   * @returns {Promise<boolean>}  si alguna tarea volvió para hacerse acá
   */
  async function helpRound(state, plan, team, { waiting, free, force = false }) {
    if (!help || !state.projectTask?.id || state.help) return false;
    const lent = Object.values(state.tasks).filter((t) => t.lent && !t.helped);
    const last = helpChecked.get(state.id) ?? 0;
    if (!force && Date.now() - last < HELP_EVERY_MS) return false;
    let changed = false;
    helpChecked.set(state.id, Date.now());
    // 1. Lo que volvió
    let news = [];
    try {
      news = lent.length ? await help.poll(state, lent.map((t) => t.lent.id)) : [];
    } catch (err) {
      log(`! ayuda: no se pudo leer el tablero del proyecto: ${firstLine(err.message)}`);
    }
    for (const r of news) {
      const task = lent.find((t) => t.lent.id === r.id);
      if (!task) continue;
      if (r.status === "doing") task.lent.stale = Boolean(r.stale);
      if (r.status === "doing" && !task.lent.floor) {
        task.lent.floor = r.floor ?? null;
        emit(state, { type: "help_taken", task: task.id, help: r.id, floor: r.floor ?? null });
        note(task.id, `La tomó ${r.floor ?? "otra oficina"} (${r.id}).`);
      } else if (r.status === "done" && r.ref) {
        // Vuelve como una tarea que integra la rama de quien ayudó: el dueño la junta y la revisa su equipo
        task.helped = { id: r.id, floor: r.floor ?? null, ref: r.ref, note: r.note ?? null };
        task.integrate = r.ref;
        task.integrated = false;
        task.status = "pending";
        changed = true;
        emit(state, { type: "help_back", task: task.id, help: r.id, floor: r.floor ?? null, ref: r.ref });
        note(task.id, `${r.floor ?? "Otra oficina"} la terminó (${r.id}): se junta ${r.ref} y la revisa el equipo.`);
      } else if (r.status === "failed" || r.status === "cancelled") {
        // No pudo (o se recuperó): la hace esta sesión, y no se vuelve a prestar
        delete task.lent;
        task.noLend = true;
        task.status = "pending";
        changed = true;
        emit(state, { type: "help_returned", task: task.id, help: r.id, floor: r.floor ?? null, reason: r.note ?? null });
        note(task.id, `${r.floor ?? "La otra oficina"} no pudo terminarla (${r.id}): la hace esta sesión.${r.note ? ` ${r.note}` : ""}`);
      }
    }
    // Lo que ya se juntó y pasó la revisión: queda anotado en el tablero del proyecto
    for (const t of Object.values(state.tasks)) {
      if (t.helped && t.status === "done" && !t.helped.merged) {
        try {
          await help.merged(state, t.helped.id);
          t.helped.merged = true;
        } catch {
          /* informativo: se reintenta en la vuelta que sigue */
        }
      }
    }
    // 2. Con lugar y nada para empezar: lo prestado que nadie tomó lo hace esta sesión (nunca espera a una ayuda
    // que nadie tomó). Y lo que tomó otra PC que dejó de dar señales (se cerró opensoma, su sesión espera a alguien
    // que no está), también: nunca espera para siempre a una ayuda que no avanza.
    if (free > 0 && !waiting.length) {
      for (const t of Object.values(state.tasks).filter((x) => x.lent && (!x.lent.floor || x.lent.stale) && !x.helped && x.status === "running")) {
        const stale = Boolean(t.lent.floor);
        let got = false;
        try {
          got = await help.cancel(state, t.lent.id, { stale });
        } catch {
          got = false;
        }
        if (!got) continue;
        const reason = stale ? `${t.lent.floor} no daba señales y esta sesión tiene lugar` : "nadie la tomó y esta sesión tiene lugar";
        emit(state, { type: "help_returned", task: t.id, help: t.lent.id, floor: stale ? t.lent.floor : null, reason });
        if (stale) note(t.id, `${t.lent.floor} la había tomado (${t.lent.id}) pero no daba señales: la hace esta sesión.`);
        delete t.lent;
        t.noLend = true;
        t.status = "pending";
        changed = true;
      }
    }
    // 3. Prestar lo que no va a poder empezar ahora, si hay oficinas libres
    const candidates = waiting.filter((t) => lendable(state, t));
    if (candidates.length) {
      let lentNow = [];
      try {
        lentNow = await help.lend(
          state,
          candidates.map((t) => ({ id: t.id, title: t.title, role: t.role ?? plan.taskRole, text: safeView(t.id) })),
        );
      } catch (err) {
        log(`! ayuda: no se pudo prestar: ${firstLine(err.message)}`);
      }
      for (const l of lentNow) {
        const task = state.tasks[l.task];
        if (!task || task.status !== "pending") continue;
        task.status = "running";
        task.lent = { id: l.id, floor: null, at: new Date().toISOString() };
        emit(state, { type: "help_lent", task: task.id, help: l.id, title: task.title });
        note(task.id, `Prestada a otra oficina (${l.id}): la hace la PC que la tome; esta sesión sigue con las demás.`);
        log(`🤝 ${task.id} prestada a otra oficina (${l.id})`);
      }
    }
    save(state);
    return changed;
  }
  /** ¿Quedan tareas prestadas que todavía no volvieron? */
  const helpPending = (state) => Object.values(state.tasks).some((t) => t.lent && !t.helped && t.status === "running");

  /**
   * Antes de entregar por git (publicar la rama, abrir el pull request): trae lo último de la rama principal del
   * remoto y lo junta en la rama de la sesión. Mientras esta trabajaba, otras sesiones (u otras PCs del proyecto)
   * entregaron cosas que tocan los mismos archivos; sin esto el pull request llegaba con conflictos para la persona.
   * Si quedan conflictos los resuelve un dev, y la verificación final se vuelve a correr con todo junto.
   * @returns {Promise<object|null>}  el estado si la sesión se frenó; null si sigue la entrega
   */
  async function syncWithBase(state, team, plan) {
    if (state.help || itemDelivery(state) || !state.integrationDir || (state.publishIndex ?? 0) > 0 || gitDeliveryMissing(state)) return null;
    if (!plan.publish.some((id) => plan.byId.has(id) && needsGit(plan.byId.get(id)))) return null;
    const ws = W(state);
    const dir = state.integrationDir;
    let fresh = null;
    try {
      fresh = ws.freshBase?.() ?? null;
    } catch {
      fresh = null;
    }
    // Sin remoto, sin red o ya al día: se entrega como está
    if (!fresh?.ref || !ws.contains || ws.contains(dir, fresh.ref)) return null;
    const message = `Merge ${fresh.ref} antes de entregar`;
    const sync = ws.mergeForResolution(dir, fresh.ref, message, { regenerable: state.regenerated ?? [] });
    if (!sync.ok && !sync.conflicts?.length) {
      log(`! no se pudo juntar ${fresh.ref} antes de entregar: ${firstLine(sync.detail ?? "")}`);
      return null;
    }
    let files = sync.ok ? [] : sync.conflicts;
    emit(state, { type: "base_synced", ref: fresh.ref, conflicts: files });
    log(`· antes de entregar se juntó lo último de ${fresh.ref}${files.length ? `: conflictos en ${files.join(", ")}` : ""}`);
    if (files.length) {
      const fixer = plan.taskRole ? plan.byId.get(plan.taskRole) : null;
      if (!fixer) {
        // Sin un dev que los resuelva, se deja como estaba: el pull request mostrará los conflictos
        runGit(dir, ["merge", "--abort"], { allowFail: true });
        log(`! sin un rol que resuelva los conflictos con ${fresh.ref}: se entrega sin juntarlo`);
        return null;
      }
      const marked = (f) => {
        try {
          return /^(<{7}|>{7})( |$)/m.test(readFileSync(join(dir, f), "utf8"));
        } catch {
          return false; // lo borró al resolver
        }
      };
      for (let attempt = 1; ; attempt++) {
        emit(state, { type: "handoff", task: null, from: `lo último de ${fresh.ref}`, to: fixer.id, when: "conflictos", attempt, text: files.join(", ") });
        const res = await roleTurn(state, team, plan, {
          role: fixer,
          cwd: dir,
          label: `entrega-base-${fixer.id}`,
          feedback: [],
          buildPrompt: (feedback, askable) => baseConflictPrompt({ run: state, role: fixer, cwd: dir, base: fresh.ref, files, attempt, feedback, outcomes: [], askable }),
        });
        if (!res.ok) return stop(state, res.budget ? "stopped" : "failed", `${fixer.id}: ${res.error}`);
        if (res.result === RESULT_BLOCKED) return stop(state, "blocked", `${fixer.id} no pudo juntar lo último de ${fresh.ref}:\n${tail(res.text)}`);
        const left = files.filter(marked);
        if (!left.length) break;
        if (attempt >= team.limits.maxAttemptsPerTask) return stop(state, "blocked", `Quedan conflictos con ${fresh.ref} sin resolver en: ${left.join(", ")}`);
        files = left;
      }
    }
    // Cierra el merge (con conflictos resueltos) y lo entregado se verifica de nuevo con todo junto
    ws.save(dir, message);
    if (state.verify) state.verify.final = false;
    save(state);
    return null;
  }

  // Integrar + verificar de a una tarea por vez (git y los tests no se pisan)
  let integrationLock = Promise.resolve();
  const withIntegrationLock = (fn) => {
    const p = integrationLock.then(fn);
    integrationLock = p.catch(() => {});
    return p;
  };

  function newRun(order, { id, spec, team: teamName = null, from = null, projectTask = null, help: helpIn = null, base: baseIn = null } = {}) {
    const helping = cleanHelp(helpIn);
    assertNoOtherActiveRun(projectRoot, null, "empezar otra");
    const team = loadTeam(projectRoot, teamName);
    const versioning = chooseKind(projectRoot, team.versioning ?? null);
    const ws = (workspaces[versioning] ??= createWorkspace(projectRoot, versioning));
    ws.check();
    // Continuar lo que hizo otra sesión (ej. el equipo de front sobre lo que construyó el de backend): se parte de su rama
    let prev = null;
    if (from) {
      if (!existsSync(statePath(projectRoot, from))) throw new Error(`No existe la sesión ${from} en este proyecto`);
      prev = loadRun(projectRoot, from);
      if (versioning === "git" && prev.branch && prev.branch !== ws.currentRef()) ws.ensureOn(prev.branch);
    }
    const plan = planTeam(team);
    if (!plan.runLevel.length && !plan.taskRole) throw new Error("El equipo no tiene roles para ejecutar");
    if (plan.taskRole && !plan.taskProducer) {
      throw new Error(`El rol ${plan.taskRole} consume "tasks" pero ningún rol de planificación las produce`);
    }
    const runId = id ?? `${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${randomBytes(2).toString("hex")}`;
    // project (por defecto): el equipo escribe en la carpeta del proyecto.
    // worktrees (opcional, solo git): cada tarea en una copia aislada.
    const mode = team.workspace ?? "project";
    // Con git, la corrida trabaja en su propia rama, en la misma carpeta (main queda intacta)
    const runBranch = versioning === "git" && mode === "project" && team.runBranch !== false ? `${RUN_BRANCH_PREFIX}${runId}` : null;
    // La sesión de un frente del proyecto (el tablero que comparten las PCs) arranca de lo último de la rama principal
    // del repositorio: lo que ya entregaron las otras PCs. No de donde quedó parada esta carpeta (la rama de la sesión
    // anterior): así nadie tiene que cambiar de rama ni traer nada a mano entre un frente y el siguiente.
    let fresh = null;
    // Una sesión que **ayuda a otra oficina** parte de la rama de la sesión dueña, en el commit en que se la prestó
    if (helping) {
      if (!runBranch) throw new Error("Para ayudar a otra oficina el proyecto tiene que trabajar con git y ramas");
      const got = ws.fetchCommit(helping.sha);
      if (!got) throw new Error(`No se pudo bajar la rama ${helping.base} de la otra oficina (¿hay conexión con el repositorio remoto?)`);
      ws.startBranchFrom(runBranch, helping.sha);
      fresh = { branch: helping.base, ref: helping.sha };
      log(`· ayuda a ${helping.owner ?? "otra oficina"}: parte de ${helping.base} (${helping.sha.slice(0, 8)})`);
    }
    // Una sesión anterior de este mismo ítem cuyo estado se dañó (no se puede retomar): esta sigue desde su rama, con
    // lo que ya había integrado y lo que sus tareas tenían hecho, en vez de empezar de cero
    let lost = null;
    if (projectTask && !prev && runBranch && !helping) {
      try {
        lost = damagedRunOf(projectRoot, cleanProjectTask(projectTask)?.id);
        if (lost) {
          ws.startBranchFrom(runBranch, lost.branch);
          fresh = { branch: baseIn?.branch ?? baseIn?.ref ?? ws.freshBase()?.branch ?? lost.branch, ref: lost.branch };
          log(`· sigue lo de la sesión ${lost.id}, que se cortó y no se puede retomar (parte de ${lost.branch})`);
          for (const b of lost.taskBranches) {
            if (ws.contains(projectRoot, b)) continue;
            const r = ws.mergeForResolution(projectRoot, b, `Merge ${b}: lo que tenía hecho la sesión ${lost.id}`, {});
            if (r.ok) {
              lost.merged.push(b);
              log(`· se juntó lo de ${b}`);
            } else {
              runGit(projectRoot, ["merge", "--abort"], { allowFail: true });
              log(`! lo de ${b} choca con lo ya integrado: queda en su rama, sin juntar`);
            }
          }
        }
      } catch (err) {
        if (!fresh) lost = null;
        log(`! no se pudo seguir desde la sesión que se cortó: ${String(err.message).split("\n").slice(-1)[0]}`);
      }
    }
    // Lo que esta sesión de un ítem no pudo juntar al arrancar (chocó): una tarea lo junta antes que las demás
    const startConflicts = [];
    if (projectTask && !prev && runBranch && !helping && !lost && baseIn?.ref) {
      // Un ítem del backlog parte de lo del último sprint (si su PR no se mergeó todavía) y de las ramas de los ítems
      // de los que depende que ya se entregaron (`itemBase` en project-task.mjs): no espera a que cierre el sprint
      try {
        ws.startBranchFrom(runBranch, baseIn.ref);
        fresh = { branch: baseIn.branch ?? baseIn.ref, ref: baseIn.ref };
        log(`· parte de ${baseIn.label ?? baseIn.ref}`);
        for (const m of baseIn.merges ?? []) {
          const r = ws.mergeForResolution(projectRoot, m.ref, `Merge ${m.id}: ${m.label ?? m.ref}`, {});
          if (r.ok) {
            log(`· se juntó lo de ${m.id} (${m.label ?? m.ref})`);
            continue;
          }
          runGit(projectRoot, ["merge", "--abort"], { allowFail: true });
          startConflicts.push({ ...m, files: r.conflicts ?? [] });
          log(`! lo de ${m.id} choca con lo del sprint${r.conflicts?.length ? ` (${r.conflicts.join(", ")})` : ""}: lo junta una tarea antes que las demás`);
        }
      } catch (err) {
        fresh = null;
        log(`! no se pudo partir de lo del sprint: ${String(err.message).split("\n").slice(-1)[0]}`);
      }
    }
    if (projectTask && !prev && runBranch && !helping && !fresh) {
      try {
        fresh = ws.freshBase();
        if (fresh) ws.startBranchFrom(runBranch, fresh.ref);
      } catch (err) {
        fresh = null;
        log(`! no se pudo partir de lo último de la rama principal del repositorio: se sigue desde donde está la carpeta (${String(err.message).split("\n").slice(-1)[0]})`);
      }
      if (fresh) log(`· parte de lo último de ${fresh.ref}`);
    }
    const baseBranch = fresh ? fresh.branch : ws.currentRef();
    // Sin elegir: si la carpeta quedó en la rama de otra sesión, esta continúa ese trabajo (se dice, no pasa a escondidas)
    if (!prev && !fresh && versioning === "git") {
      const m = String(baseBranch ?? "").match(RUN_BRANCH);
      if (m && existsSync(statePath(projectRoot, m[1]))) {
        try {
          prev = loadRun(projectRoot, m[1]);
        } catch {
          /* su estado está dañado: se sigue desde la rama, sin sus datos */
        }
      }
    }
    if (mode === "worktrees" && !ws.supportsCopies) throw new Error('workspace: worktrees necesita git (versioning: git); sin git el equipo trabaja en la carpeta del proyecto.');
    if (runBranch && !fresh) ws.startBranch(runBranch);
    // Compilados y cachés de dependencias que creen los agentes no entran en los commits de la sesión
    if (versioning === "git") ensureRunExcludes(projectRoot);
    // Lo que había sin guardar en la carpeta es el punto de partida de la corrida: opensoma lo guarda solo (en la rama
    // de la corrida). Nadie tiene que hacer commits a mano, y el trabajo del equipo se ve aparte de lo que ya había.
    const pendingSaved = ws.savePending(`Punto de partida de la sesión ${runId} (cambios que había sin guardar)`);
    if (pendingSaved) log(`· ${pendingSaved} cambio(s) sin guardar: quedan como punto de partida de la corrida`);
    // Archivos de los agentes que quedaron commiteados de antes (ej. los de Copilot, antes de estar en el .gitignore):
    // salen del repositorio en la rama de la sesión (siguen en la carpeta). Las exclusiones (.git/info/exclude) ya las escribió team build.
    if (versioning === "git") {
      const untracked = untrackSomaFiles(projectRoot);
      if (untracked) log(`· ${untracked} archivo(s) de los agentes o de trabajo local salen del repositorio (siguen en la carpeta; no se suben)`);
    }
    // Varias tareas a la vez necesitan copias aparte (git); sin git, de a una
    const parallel = plan.taskRole && ws.supportsCopies ? parallelism(team, plan) : 1;
    const wt = mode === "worktrees" ? worktreesRoot(projectRoot, runId) : parallel > 1 ? parallelWorkRoot(projectRoot, runId) : null;
    const state = {
      id: runId,
      order,
      spec: spec ?? null,
      projectRoot,
      mode,
      versioning,
      team: team.name,
      baseBranch,
      branch: mode === "project" ? (runBranch ?? baseBranch) : `${RUN_BRANCH_PREFIX}${runId}`,
      startSha: ws.head(projectRoot),
      pendingSaved,
      integrationDir: mode === "project" ? projectRoot : ws.cwdIn(join(wt, "integration")),
      worktrees: wt,
      parallel,
      status: "running",
      reason: null,
      costUsd: 0,
      runLevel: { index: 0 },
      closeIndex: 0,
      approvedGates: [],
      gate: null,
      feedback: {},
      tasks: {},
      steps: [],
      stepSeq: 0,
      questions: 0,
      verify: null,
      report: null,
      // El equipo con el que trabaja esta sesión (puede haber varios instalados) y su foto para el panel
      team: team.name,
      // La sesión anterior que esta continúa (su trabajo es el punto de partida)
      continuesFrom: prev ? previousRunInfo(projectRoot, prev) : lost ? { id: lost.id, order: lost.order, team: null, status: "running", branch: lost.branch, report: lost.report } : null,
      // La tarea del tablero del proyecto (el compartido entre PCs) que esta sesión trabaja: al terminar, la da por hecha
      projectTask: cleanProjectTask(projectTask),
      // La ayuda a otra oficina que hace esta sesión (una tarea interna de la sesión de otra PC)
      ...(helping ? { help: helping } : {}),
      teamSnapshot: {
        roles: team.roles.map((r) => ({
          id: r.id,
          tool: r.tool,
          model: r.model,
          replicas: r.replicas,
          access: r.access,
          description: r.description,
          mcp: r.mcp,
        })),
        flow: team.flow,
        gates: team.gates,
        limits: team.limits,
        runLevel: plan.runLevel,
        taskRoles: plan.taskRoles,
        pipeline: [...plan.pipeline],
        close: plan.close,
        publish: plan.publish,
        verify: team.verify?.command ?? null,
      },
      createdAt: new Date().toISOString(),
    };
    // La orden nombra pull requests ("resolver los comentarios del PR #2"): lo pendiente de su revisión es parte de
    // lo que hay que hacer, y al entregar se responden y se cierran sus hilos
    if (versioning === "git") {
      try {
        const review = loadPrReview(projectRoot, runId, order, deps.pullRequestReview ?? pullRequestReview);
        if (review) {
          state.prReview = review;
          for (const e of review.errors) log(`! revisión de PRs: ${e}`);
          log(`· revisión de PRs: ${review.pending} pendiente(s) en ${review.prs.map((p) => `#${p.number}`).join(", ") || "ningún PR"} → ${review.file}`);
        }
      } catch (err) {
        log(`! no se pudo leer la revisión de los PRs: ${err.message}`);
      }
    }
    // Una sesión de ayuda no planifica: su única tarea es la que le prestaron
    if (helping) {
      const role = plan.taskRoles.includes(helping.role) ? helping.role : plan.taskRole;
      if (!role) throw new Error("El equipo elegido para ayudar no tiene un rol que haga tareas");
      board.createTask({
        title: `${helping.task}: ${helping.title}`.slice(0, 200),
        description: `${helping.text ?? helping.title}

(Ayuda a ${helping.owner ?? "otra oficina"}: es la tarea ${helping.task} del ítem ${helping.item} de su sesión.)`,
        labels: [runLabel(runId), `role:${role}`],
      });
      state.runLevel.index = plan.runLevel.length;
    }
    // Lo que chocó al arrancar: una tarea del dev lo junta (el merge lo hace opensoma y le quedan los conflictos
    // marcados), y la orden le avisa a quien planifica que lo que use eso va después
    const integrator = plan.taskRole;
    if (startConflicts.length && integrator) {
      const made = [];
      for (const m of startConflicts) {
        try {
          const taskId = board.createTask({
            title: `Juntar lo de ${m.id} con lo del sprint`.slice(0, 200),
            description: `La sesión parte de lo del sprint y de lo que ya entregaron los ítems de los que depende. Lo de **${m.id}** (\`${m.label ?? m.ref}\`) choca${m.files.length ? ` en:\n${m.files.map((f) => `- \`${f}\``).join("\n")}` : ""}\n\nJuntalo sin perder lo de ninguno de los dos lados.`,
            labels: [runLabel(runId), `role:${integrator}`, `integrar:${m.ref}`],
          });
          made.push(`${taskId} (${m.id})`);
        } catch (err) {
          log(`! no se pudo crear la tarea para juntar ${m.id}: ${err.message}`);
        }
      }
      if (made.length) {
        state.order = `${order}\n\nAntes de empezar: ${made.join(", ")} junta lo que ya entregaron otros ítems y chocó con lo del sprint. Las tareas que usen eso tienen que depender de ${made.length > 1 ? "esas tareas" : "esa tarea"}.`;
        state.startConflicts = startConflicts.map((m) => ({ id: m.id, ref: m.ref, files: m.files }));
      }
    }
    if (baseIn?.ref && fresh) state.itemBase = { label: baseIn.label ?? baseIn.ref, merged: (baseIn.merges ?? []).filter((m) => !startConflicts.some((c) => c.ref === m.ref)).map((m) => m.id) };
    save(state);
    emit(state, { type: "run_started", order, spec: state.spec, ...(helping ? { help: helping.id } : {}), ...(state.continuesFrom ? { continuesFrom: state.continuesFrom.id } : {}), ...(state.projectTask ? { projectTask: state.projectTask.id } : {}) });
    if (state.prReview) emit(state, { type: "pr_review_loaded", prs: state.prReview.prs, pending: state.prReview.pending, file: state.prReview.file, errors: state.prReview.errors });
    return state;
  }

  // Avisos de consumo raro (salidas gigantes, una tarea o la sesión muy por encima de lo de siempre): uno por sesión
  const consumptionWatches = new Map();
  function consumptionAlerts(state, stepInfo) {
    if (!consumptionWatches.has(state.id)) consumptionWatches.set(state.id, createConsumptionWatch(projectRoot, { runId: state.id, team: state.team ?? null }));
    for (const a of consumptionWatches.get(state.id).afterStep(stepInfo)) {
      emit(state, { type: "consumption_alert", ...a });
      log(`⚠ consumo: ${a.text}`);
    }
  }

  /** Evento para el panel en vivo: una línea JSON en .opensoma/runs/<id>/events.jsonl */
  function emit(state, event) {
    try {
      const p = join(runsDir(projectRoot), state.id, "events.jsonl");
      mkdirSync(dirname(p), { recursive: true });
      appendFileSync(p, `${JSON.stringify({ at: new Date().toISOString(), ...event })}\n`);
    } catch {
      /* el panel es informativo: nunca corta la corrida */
    }
    // Quien lanzó el motor puede enterarse de lo que pasa (el ejecutor avisa al tablero del proyecto que una sesión
    // se quedó sin cupo: el motor no puede, porque el tablero compartido usa el relevo y el relevo usa el motor)
    try {
      deps.onEvent?.(state, event);
    } catch {
      /* informativo */
    }
  }

  function prepareWorktree(state, dir, branch, from) {
    // Modo proyecto: se trabaja en la carpeta del usuario tal cual (ya tiene su config y su MCP)
    if (dir === projectRoot) return;
    W(state).prepareCopy(W(state).rootOf(dir), branch, from);
    syncToolConfig(dir);
  }

  /** Copia a una copia de trabajo la config de herramientas del proyecto (agentes, skills, MCP) apuntando al tablero. */
  function syncToolConfig(dir) {
    if (dir === projectRoot) return;
    // Config de herramientas (puede no estar commiteada) + MCP apuntando al tablero principal
    // Con el .gitignore de soma estos no viajan por git: se copian para que el agente tenga su rol, skills y proyecto
    // .opensoma/library: las reglas que los agentes con modelo local leen por archivo
    for (const p of [".claude", ".cursor", ".kiro", ".codex", ".agents", ".opencode", ".github/agents", ".github/skills", ".opensoma/library", ".mcp.json", "opencode.json", "AGENTS.md", "team.yaml", "project.yaml"]) {
      const src = join(projectRoot, p);
      if (existsSync(src)) cpSync(src, join(dir, p), { recursive: true, force: true });
    }
    rewriteJson(join(dir, "opencode.json"), (cfg) => {
      cfg.mcp = cfg.mcp ?? {};
      const s = boardServer(projectRoot);
      delete cfg.mcp.backlog;
      cfg.mcp[BOARD_MCP] = { type: "local", command: [s.command, ...s.args], enabled: true };
    });
    // Kiro: el tablero va dentro de cada agente; en la copia tiene que apuntar al tablero del proyecto
    const kiroAgents = join(dir, ".kiro", "agents");
    if (existsSync(kiroAgents)) {
      for (const f of readdirSync(kiroAgents).filter((x) => x.endsWith(".json"))) {
        rewriteJson(join(kiroAgents, f), (cfg) => {
          if (cfg.mcpServers?.[BOARD_MCP]) cfg.mcpServers[BOARD_MCP] = boardServer(projectRoot);
        });
      }
    }
    rewriteJson(join(dir, ".cursor", "mcp.json"), (cfg) => {
      cfg.mcpServers = cfg.mcpServers ?? {};
      cfg.mcpServers[BOARD_MCP] = boardServer(projectRoot);
    });
    // Herramientas del catálogo con MCP en un archivo del proyecto (Gemini, Droid, Qwen…)
    for (const { file, format } of GENERIC_MCP_FILES) {
      const src = join(projectRoot, file);
      if (!existsSync(src)) continue;
      mkdirSync(dirname(join(dir, file)), { recursive: true });
      cpSync(src, join(dir, file), { force: true });
      rewriteJson(join(dir, file), (cfg) => {
        const s = boardServer(projectRoot);
        if (format === "opencode") {
          // Variantes de OpenCode (Kilo): su formato "mcp"
          cfg.mcp = cfg.mcp ?? {};
          cfg.mcp[BOARD_MCP] = { type: "local", command: [s.command, ...s.args], enabled: true };
        } else {
          cfg.mcpServers = cfg.mcpServers ?? {};
          cfg.mcpServers[BOARD_MCP] = s;
        }
      });
    }
  }

  async function step(state, { role, cwd, prompt, label, taskId, access }) {
    // La actividad del intento en curso, con su hora: para decirle en qué se le fue el tiempo si llega al tope.
    // Va acá arriba porque `runOn` la usa y el modelo local lo llama antes que el resto
    let stepActivity = [];
    const team = loadRunTeam(projectRoot, state);
    // Con la sesión andando, la persona puede cambiarle la herramienta a un rol que no está trabajando: el próximo
    // paso de ese rol ya va con la nueva (el rol que llega es de cuando arrancó la etapa)
    // (salvo que el motor lo haya pasado a propósito a una más capaz: escalada)
    const fresh = role.strengthened ? null : team.roles.find((r) => r.id === role.id);
    if (fresh && (fresh.tool !== role.tool || fresh.model !== role.model)) {
      // Su agente en la herramienta nueva se compiló al cambiarla (en el proyecto): que llegue a la copia de trabajo
      if (fresh.tool !== role.tool && cwd) syncToolConfig(cwd);
      role = { ...role, tool: fresh.tool, model: fresh.model, fallback: fresh.fallback };
    }
    // Sin tope en dólares: con planes (Claude Pro, ChatGPT Plus…) el "costo" que informan algunas herramientas es un
    // equivalente que no se paga, y frenaba sesiones por plata que nadie gasta. El freno es max_steps (pasos) y el
    // límite de cada plan. limits.max_cost_usd se sigue aceptando en el team.yaml, pero no se usa.
    // El tope que sí frena es el que una persona le puso al frente del proyecto que trabaja esta sesión (o a su PC),
    // en el tablero compartido: es explícito y de esa tarea, no un número del equipo.
    const cap = state.projectTask?.budgetUsd;
    if (cap && state.costUsd >= cap) {
      return {
        ok: false,
        text: "",
        costUsd: 0,
        error: `se alcanzó el tope de gasto de ${state.projectTask.id} (USD ${cap.toFixed(2)}; la sesión lleva USD ${state.costUsd.toFixed(2)}): subí el tope en el tablero del proyecto y retomá, o dala por terminada`,
        budget: true,
      };
    }
    // El tope en tokens: es el que vale para todas las herramientas (casi ninguna informa cuánto costó en dólares,
    // pero casi todas informan cuánto usaron)
    const capTokens = state.projectTask?.budgetTokens;
    if (capTokens && (state.tokens ?? 0) >= capTokens) {
      const n = (v) => Math.round(v).toLocaleString("es-AR");
      return {
        ok: false,
        text: "",
        costUsd: 0,
        error: `se alcanzó el tope de consumo de ${state.projectTask.id} (${n(capTokens)} tokens; la sesión lleva ${n(state.tokens ?? 0)}): subí el tope en el tablero del proyecto y retomá, o dala por terminada`,
        budget: true,
      };
    }
    const maxSteps = team.limits.maxSteps ?? 150;
    if (state.steps.length >= maxSteps) {
      return {
        ok: false,
        text: "",
        costUsd: 0,
        error: `se alcanzó el tope de ${maxSteps} pasos de agentes en esta corrida (limits.max_steps): se frena para no gastar de más`,
        budget: true,
      };
    }
    // El tope de consumo que la persona le puso al equipo (Límites): vale también con una sola PC, sin tablero del
    // proyecto. Va en tokens por lo mismo que el del frente; se detiene y se retoma subiéndolo
    const maxTokens = team.limits.maxTokens;
    if (maxTokens && (state.tokens ?? 0) >= maxTokens) {
      const n = (v) => Math.round(v).toLocaleString("es-AR");
      return {
        ok: false,
        text: "",
        costUsd: 0,
        error: `se alcanzó el tope de ${n(maxTokens)} tokens de esta sesión (limits.max_tokens; lleva ${n(state.tokens ?? 0)}): se frena para no gastar de más`,
        budget: true,
      };
    }
    // Herramientas con login (OAuth): token vigente en el entorno del agente, renovado si hace falta.
    // Las del rol son obligatorias; las demás se intentan porque OpenCode/Cursor las cargan para todos.
    for (const m of team.mcp.filter((x) => x.auth === "oauth")) {
      try {
        process.env[oauthEnvVar(m.name)] = await getAccessToken(projectRoot, m.name);
      } catch (err) {
        if (role.mcp?.includes(m.name)) return { ok: false, text: "", costUsd: 0, error: err.message };
      }
    }

    // Ollama del equipo (esta PC o un servidor): el CLI de ollama y OpenCode lo toman de OLLAMA_HOST
    if (team.ollama?.url) process.env.OLLAMA_HOST = team.ollama.url;
    // Balanceo entre planes: la herramienta del rol y, si se quedó sin uso, la siguiente instalada de su cadena.
    // Si todas están agotadas, se espera a que se renueve la primera (la corrida no se traba ni se pierde nada).
    const avail = toolsAvailable();
    let chain = toolChain(team, role).filter((t) => avail === null || avail[t]);
    // Las que ya se demoraron o colgaron con este rol en esta sesión van al final (si hay otras)
    const slow = state.slowTools?.[role.id] ?? [];
    if (slow.length) chain = [...chain.filter((t) => !slow.includes(t)), ...chain.filter((t) => slow.includes(t))];
    if (!chain.length) {
      return { ok: false, text: "", costUsd: 0, error: `ninguna herramienta de ${role.id} está instalada (${toolChain(team, role).join(", ")})` };
    }
    // **Quien revisa no usa la herramienta de quien lo hizo** (si el equipo lo pide y el rol tiene otra): la del
    // autor va al final de la cadena. En Aurora el dev y el tester corrían los dos con Codex, que en esa PC no podía
    // arrancar las pruebas ni el navegador: el dev entregaba a ciegas y el tester revisaba a ciegas (22 de sus 26
    // devoluciones lo decían). Si no hay otra instalada o con cupo, revisa con la misma: no se frena por esto.
    if (team.limits.reviewOtherTool && taskId && chain.length > 1) {
      const author = authorTool(state, taskId, role.id);
      if (author && chain[0] === author) {
        chain = [...chain.filter((t) => t !== author), author];
        log(`⇄ ${role.id}: ${taskId} la hizo ${author} → revisa con ${chain[0]}`);
      }
    }
    // Rescate: herramientas fuera de la cadena del rol que se suman si la cadena se queda sin opciones, con el modelo
    // con el que anduvieron (ver rescue)
    const rescueModel = {};
    // Con qué modelo trabaja cada herramienta de la cadena, y qué se marca agotado (la herramienta o el modelo)
    const modelFor = (tool) =>
      tool === role.tool ? role.model : tool in rescueModel ? rescueModel[tool] : tool === "cursor" || tool === "kiro" || tool === "copilot" ? "auto" : null;
    const keyOf = (tool) => limitKey(tool, modelFor(tool));
    // Modelo local (Ollama): no hay plan que se agote. Si no logra terminar su parte (falla o no contesta con
    // la línea RESULTADO), el paso pasa a la herramienta de respaldo del rol, si tiene (escalado de calidad).
    if (isLocalModel(role.model) && chain[0] === role.tool) {
      const res = await runOn(chain[0]);
      if (res.ok && parseResult(res.text, outcomesFor(team, role.id)) !== null) return res;
      const why = res.ok ? `${role.model} no terminó su parte (no respondió con la línea RESULTADO)` : `${role.model} falló: ${res.error}`;
      if (chain.length === 1) return { ...res, ok: false, error: why };
      emit(state, { type: "local_escalated", role: role.id, task: taskId ?? null, model: role.model, next: chain[1], reason: why });
      log(`⚠ ${role.id}: ${why} → sigue en ${chain[1]}`);
      chain = chain.slice(1);
    }
    // Herramientas que se colgaron en este paso (el vigilante las cortó): el paso sigue en otra de la cadena
    const hung = new Set();
    let lastHung = null;
    // Herramientas que fallaron con un error que no se arregla reintentando (ej. su modelo no acepta herramientas)
    const broken = new Set();
    // Herramientas que se dieron por bloqueadas en este paso: a la primera, lo intenta otra (ver más abajo)
    const blockedOn = new Set();
    // Herramientas a las que ya se les pidió que sigan después de un «bloqueado» (una vez cada una), y lo que se les dice
    const nudged = new Set();
    let nudge = "";
    // …y la conversación de la herramienta que cortó: si la puede retomar, sigue ahí (con todo lo que ya leyó) en vez
    // de empezar de cero. En Aurora, Codex volvió a leer las 32 páginas de la fuente: casi un millón de tokens.
    let nudgeSession = null;
    // A las que se cortó por tiempo y se les pidió seguir en su conversación (una vez cada una)
    const continued = new Set();
    // Cuántas veces se le pidió a cada una que termine lo que entregó diciendo que estaba incompleto
    const unfinished = new Map();
    // Fallas sin causa conocida por herramienta en este paso (se cayó, error interno): a la segunda se pasa a otra
    const failures = {};
    let rescued = false;
    /**
     * Una falla de la herramienta o del modelo (modelo retirado, sin créditos, sin sesión, colgada) no frena la sesión:
     * si la cadena del rol se quedó sin opciones, se suman las herramientas que vienen andando bien en esta sesión, con
     * el modelo con el que anduvieron (las más recientes primero). Si ninguna anduvo todavía, las instaladas en el
     * orden de respaldo. Devuelve la primera que se puede usar ya, o null.
     */
    const rescue = (why) => {
      if (rescued) return null;
      rescued = true;
      const proven = [];
      for (const s of [...state.steps].reverse()) {
        if (!s.ok || !s.tool || s.tool === "ollama" || isLocalModel(s.model) || proven.includes(s.tool)) continue;
        proven.push(s.tool);
        if (s.tool !== role.tool && "model" in s) rescueModel[s.tool] = s.model ?? null;
      }
      const ok = (t) => !chain.includes(t) && (avail === null || avail[t]) && !(state.noSession ?? {})[t];
      const extra = [...proven.filter(ok), ...FAILOVER_ORDER.filter((t) => ok(t) && !proven.includes(t))];
      if (!extra.length) return null;
      chain = [...chain, ...extra];
      const first = extra.find((t) => !exhaustedTools()[keyOf(t)]) ?? null;
      emit(state, { type: "tool_rescue", role: role.id, task: taskId ?? null, reason: why, tools: extra, next: first, model: first ? modelFor(first) : null, proven: first ? proven.includes(first) : false });
      log(`↪ ${role.id}: ${why} → sigue con ${extra.join(", ")}${proven.length ? " (las que vienen andando en esta sesión primero)" : ""}`);
      return first;
    };
    for (;;) {
      // Herramientas sin sesión (login vencido): no se usan más en esta corrida hasta retomarla
      const noSession = state.noSession ?? {};
      const usable = chain.filter((t) => !noSession[t] && !hung.has(t) && !broken.has(t));
      if (!usable.length && !rescued) {
        rescue(lastHung ? "sus herramientas se colgaron o tardaron demasiado" : "ninguna de sus herramientas pudo");
        if (chain.some((t) => !(state.noSession ?? {})[t] && !hung.has(t) && !broken.has(t))) continue;
      }
      if (!usable.length && lastHung) return lastHung;
      if (!usable.length) {
        return {
          ok: false,
          text: "",
          costUsd: 0,
          noSession: true,
          error:
            `ninguna herramienta de ${role.id} tiene sesión iniciada: ` +
            chain.map((t) => `${t} → ${LOGIN_HINT[t] ?? "iniciá sesión"}`).join("; ") +
            ". Iniciá sesión y retomá la corrida.",
        };
      }
      const busy = exhaustedTools();
      const tool = usable.find((t) => !busy[keyOf(t)]);
      // Todas sin uso: antes de esperar horas a que se renueve un plan, otra que venga andando en la sesión
      if (!tool && rescue("todas sus herramientas están sin uso")) continue;
      if (!tool) {
        const until = Math.min(...usable.map((t) => busy[keyOf(t)].until));
        const when = new Date(until);
        emit(state, { type: "waiting_limit", role: role.id, task: taskId ?? null, tools: chain, until: when.toISOString() });
        log(`⏳ ${role.id}: ${chain.join(", ")} sin uso; sigue a las ${when.toLocaleTimeString("es-AR", { hourCycle: "h23", hour: "2-digit", minute: "2-digit" })}`);
        await sleepMs(Math.max(1000, until - Date.now()));
        continue;
      }
      const resumed = nudgeSession;
      const asked = nudge;
      const res = await runOn(tool, nudge, nudgeSession);
      nudge = "";
      nudgeSession = null;
      // No pudo retomar su conversación (ya no existe, o la herramienta no la aceptó): el mismo pedido, de cero
      if (resumed && !res.ok && !res.idle && !res.timedOut && !res.consoleStorm) {
        nudge = asked;
        log(`↺ ${tool} no pudo retomar su conversación → se le pide de nuevo, de cero`);
        continue;
      }
      // Terminó, pero el sandbox no le dejó usar Docker: lo que hizo no probó nada de verdad. Desde ahora ese rol va sin
      // sandbox (como los que trabajan con contenedores) y el paso se repite una vez.
      if (res.ok && res.result !== RESULT_BLOCKED && SANDBOXED_TOOLS.includes(tool) && !state.hostAccess?.[role.id] && role.access === "write" && DOCKER_SANDBOX_TEXT.test(res.text ?? "")) {
        state.hostAccess = { ...(state.hostAccess ?? {}), [role.id]: true };
        save(state);
        const line = String(res.text).split(/\r?\n/).find((l) => DOCKER_SANDBOX_TEXT.test(l))?.trim().slice(0, 240) ?? "";
        emit(state, { type: "tool_failed", tool, model: modelFor(tool), role: role.id, task: taskId ?? null, message: `su sandbox no le dejó usar Docker (se repite sin sandbox): ${line}`, next: tool });
        log(`⚠ ${tool}: su sandbox no le dejó usar Docker → ${role.id} sigue sin sandbox y se repite el paso`);
        continue;
      }
      // Red de seguridad: el agente se frenó porque el sandbox de su herramienta no le dejó hacer algo (Docker, .git,
      // la red). No es un bloqueo del trabajo: otra herramienta del rol, sin ese sandbox, puede seguir.
      const sandboxed = res.ok && res.result === RESULT_BLOCKED && SANDBOXED_TOOLS.includes(tool) && SANDBOX_BLOCK_TEXT.test(res.text ?? "");
      // Si el rol escribe y todavía corría encerrado: se repite el paso con la misma herramienta **sin sandbox** (como
      // los roles que usan contenedores). Pasó con Maven: el sandbox de Codex no lo dejó guardar una dependencia nueva
      // en la carpeta de descargas de la persona, y la tarea quedaba trabada sin que el trabajo tuviera nada malo.
      if (sandboxed && role.access === "write" && !state.hostAccess?.[role.id] && !needsHostAccess(team, role)) {
        state.hostAccess = { ...(state.hostAccess ?? {}), [role.id]: true };
        save(state);
        const line = String(res.text).split(/\r?\n/).find((l) => SANDBOX_BLOCK_TEXT.test(l))?.trim().slice(0, 240) ?? "";
        emit(state, { type: "tool_failed", tool, model: modelFor(tool), role: role.id, task: taskId ?? null, message: `su sandbox no le dejó seguir (se repite sin sandbox): ${line}`, next: tool });
        log(`⚠ ${tool}: su sandbox no le dejó seguir → ${role.id} sigue sin sandbox y se repite el paso`);
        continue;
      }
      if (sandboxed) {
        broken.add(tool);
        blockedOn.add(tool);
        state.slowTools = { ...(state.slowTools ?? {}), [role.id]: [...new Set([...(state.slowTools?.[role.id] ?? []), tool])] };
        const next = usable.find((t) => t !== tool && !broken.has(t) && !SANDBOXED_TOOLS.includes(t) && !exhaustedTools()[keyOf(t)]) ?? rescue(`${tool}: su sandbox no le dejó seguir`);
        const line = String(res.text).split(/\r?\n/).find((l) => SANDBOX_BLOCK_TEXT.test(l))?.trim().slice(0, 240) ?? "";
        emit(state, { type: "tool_failed", tool, model: modelFor(tool), role: role.id, task: taskId ?? null, message: `su sandbox no le dejó seguir: ${line}`, next });
        log(`⚠ ${tool}: su sandbox no le dejó seguir${next ? ` → sigue ${next}` : ""}`);
        if (next) continue;
        return res;
      }
      // **Un «bloqueado» no se acepta de una sola herramienta.** Muchas veces lo que frena es el entorno de esa
      // herramienta (su sandbox, un permiso, algo que no le dejaron bajar) y no el trabajo: antes de dejar la tarea
      // trabada, lo intenta otra herramienta del rol (o una que venga andando en la sesión). Si esa también se da por
      // bloqueada, ahí sí queda trabada: es algo que tiene que resolver la persona (ej. Docker apagado).
      // **Entregó con «ok» diciendo que el trabajo quedó incompleto**: no se le pasa a quien revisa algo que quien lo
      // hizo ya sabe que no está. Sigue ella, en su misma conversación, hasta dos veces. Pasó en Aurora (TASK-26): el dev
      // (Codex) trabajaba dos o tres minutos, decía «el trabajo quedó incompleto» y entregaba; el tester lo devolvía
      // por lo mismo, cuatro vueltas, hasta que la pregunta le llegó a la persona como si no se pusieran de acuerdo.
      // Lo que esa herramienta no puede hacer (ej. no puede abrir un navegador) lo dice con «bloqueado», y sigue otra.
      if (res.ok && res.result === RESULT_OK && taskId && role.access === "write" && declaresIncomplete(res.text) && (unfinished.get(tool) ?? 0) < MAX_FINISH_NUDGES) {
        unfinished.set(tool, (unfinished.get(tool) ?? 0) + 1);
        // (si ahora se da por bloqueada, es de verdad: no se le pide de nuevo que siga, pasa a otra)
        nudged.add(tool);
        nudge =
          "## Terminá el trabajo: lo entregaste incompleto\n\n" +
          `Cerraste con \`RESULTADO: ${RESULT_OK}\` pero vos mismo dijiste que el trabajo quedó incompleto. \`${RESULT_OK}\` es para ` +
          "cuando tu parte está **terminada**: quien revisa no puede aprobar algo que le falta, y te lo va a devolver por lo mismo.\n\n" +
          "Hacé ahora **todo** lo que falta, en este mismo paso, sin entregar avances parciales. Si algo de lo que falta " +
          "no lo podés hacer con esta herramienta desde esta PC (por ejemplo, no te deja abrir un navegador o correr un " +
          `programa), hacé todo lo demás, decí exactamente qué no pudiste y por qué, y terminá con \`RESULTADO: ${RESULT_BLOCKED}\`: ` +
          "lo va a seguir otra herramienta desde donde lo dejaste.";
        nudgeSession = canResume(tool) ? (res.sessionId ?? null) : null;
        emit(state, { type: "run_status", status: "running", reason: `${role.id} (${tool}) entregó diciendo que quedó incompleto: se le pide que lo termine` });
        log(`↺ ${tool} entregó incompleto → se le pide que termine`);
        continue;
      }
      // **Antes de cambiar de herramienta, se le pide a la misma que siga, una vez.** Muchas veces «bloqueado» no es un
      // bloqueo: la herramienta cortó con el trabajo a medias. Pasó en Aurora: Codex leyó 4 fichas de 30, terminó al
      // minuto con «la lectura de las demás quedó pendiente… bloqueado», y el paso pasó a Cursor, que estuvo 35 minutos
      // y se colgó. Cambiar de herramienta empieza todo de cero con otra que puede ser más lenta.
      if (res.ok && res.result === RESULT_BLOCKED && !nudged.has(tool)) {
        nudged.add(tool);
        const said = (cleanText(res.text).split(/\r?\n/).filter((l) => l.trim()).slice(-3).join(" ") ?? "").trim().slice(0, 500);
        nudge =
          "## Seguí: eso no es un bloqueo\n\n" +
          `En el intento anterior cortaste con \`RESULTADO: ${RESULT_BLOCKED}\` y dijiste: «${said}».\n\n` +
          `\`${RESULT_BLOCKED}\` es solo para lo que ningún agente puede hacer desde esta PC (instalar un programa, un permiso, ` +
          "iniciar sesión en un servicio). Que te quede trabajo por hacer no es un bloqueo: si faltaba leer, leelo ahora " +
          "(de a partes, si es mucho); si faltaba escribir, escribilo. Hacé el trabajo **entero** en este paso y terminá con " +
          "el resultado que corresponda. Solo si de verdad hace falta algo que ningún agente puede hacer, decí exactamente qué.";
        // (una herramienta que no retoma por id recibe el encargo entero, con el pedido de seguir)
        nudgeSession = canResume(tool) ? (res.sessionId ?? null) : null;
        emit(state, { type: "run_status", status: "running", reason: `${role.id} (${tool}) cortó con «bloqueado» sin terminar: se le pide que siga` });
        log(`↺ ${tool} se dio por bloqueado → se le pide que siga`);
        continue;
      }
      if (res.ok && res.result === RESULT_BLOCKED && blockedOn.size < 1) {
        blockedOn.add(tool);
        broken.add(tool);
        const next = usable.find((t) => t !== tool && !broken.has(t) && !exhaustedTools()[keyOf(t)]) ?? rescue(`${tool} se dio por bloqueado`);
        if (next) {
          // Lo último que contó antes de la línea de resultado: suele ser el porqué
          const line = (cleanText(res.text).split(/\r?\n/).filter((l) => l.trim()).pop() ?? "").trim().slice(0, 240);
          emit(state, { type: "tool_failed", tool, model: modelFor(tool), role: role.id, task: taskId ?? null, message: `se dio por bloqueado; lo intenta otra herramienta: ${line}`, next });
          log(`⚠ ${tool} se dio por bloqueado → lo intenta ${next}`);
          continue;
        }
        return res;
      }
      // **Se cortó por tiempo mientras trabajaba** (no estaba colgada): antes de pasar a otra herramienta, que empieza
      // de cero y vuelve a leer todo, sigue ella una vez en su misma conversación, con otro tope entero. Pasó en Aurora:
      // al arquitecto (Claude Code) le faltaba un minuto y medio para terminar seis documentos; el paso pasó a Codex,
      // que volvió a leer las skills, los requerimientos y la fuente. Solo si la herramienta retoma por id.
      if (res.timedOut && !res.idle && !res.consoleStorm && res.sessionId && canResume(tool) && !continued.has(tool)) {
        continued.add(tool);
        const minutes = Math.round(stepTimeoutMs(team, role) / 60000);
        // …y se le dice en qué se le fue el tiempo (ver `timeSpent`): si fue en algo alrededor del trabajo, que no lo repita
        nudge = timeCapNudge(minutes, stepActivity, Date.now());
        nudgeSession = res.sessionId;
        emit(state, { type: "run_status", status: "running", reason: `${role.id} (${tool}) llegó al tope de ${minutes} min mientras trabajaba: sigue en su misma conversación` });
        log(`↺ ${tool} llegó al tope de ${minutes} min trabajando → sigue en su conversación`);
        continue;
      }
      if (res.idle || res.timedOut) {
        // Para los pasos que siguen de este rol, esa herramienta va al final de su cadena
        state.slowTools = { ...(state.slowTools ?? {}), [role.id]: [...new Set([...(state.slowTools?.[role.id] ?? []), tool])] };
        // Colgada (sin ninguna actividad): se corta y el paso sigue en la siguiente de la cadena, si hay
        hung.add(tool);
        lastHung = res;
        const next = usable.find((t) => !hung.has(t) && !exhaustedTools()[keyOf(t)]) ?? rescue(`${tool} se colgó o tardó demasiado`);
        if (res.timedOut && !res.consoleStorm) {
          const minutes = Math.round(stepTimeoutMs(team, role) / 60000);
          emit(state, { type: "tool_slow", tool, model: modelFor(tool), role: role.id, task: taskId ?? null, minutes, next });
          log(`⚠ ${tool} tardó más de ${minutes} min sin terminar${next ? ` → sigue ${next}` : ""}`);
        } else if (res.consoleStorm) {
          // El guardián lo cortó porque abría ventanas de consola: sigue otra herramienta (esa no se reintenta acá)
          emit(state, { type: "console_storm", tool, role: role.id, task: taskId ?? null, count: res.consoleStorm.count, programs: res.consoleStorm.programs.slice(0, 30), next });
          log(`⚠ ${tool} abría ventanas de consola (${res.consoleStorm.count}) → se cortó${next ? `; sigue ${next}` : ""}`);
        } else {
          emit(state, { type: "tool_idle", tool, model: modelFor(tool), role: role.id, task: taskId ?? null, minutes: Math.round((team.limits.idleMinutes ?? 10)), next });
          log(`⚠ ${tool} colgado (sin actividad)${next ? ` → sigue ${next}` : " → se reintenta"}`);
        }
        if (next) continue;
        return res;
      }
      const auth = detectAuthFailure(res);
      if (auth) {
        // Login vencido: reintentar no sirve; el paso sigue en la herramienta de respaldo
        state.noSession = { ...(state.noSession ?? {}), [tool]: auth.message };
        save(state);
        markAuthFailure(tool, auth.message);
        const next = usable.find((t) => t !== tool && !exhaustedTools()[keyOf(t)]) ?? null;
        emit(state, { type: "tool_no_session", tool, model: modelFor(tool), role: role.id, task: taskId ?? null, message: auth.message, hint: LOGIN_HINT[tool] ?? null, next });
        log(`⚠ ${tool} sin sesión (${LOGIN_HINT[tool] ?? "iniciá sesión"})${next ? ` → sigue ${next}` : ""}`);
        continue;
      }
      const lim = detectUsageLimit(res);
      if (res.ok) clearAuthFailure(tool);
      const bad = !lim ? detectConfigFailure(res) : null;
      if (bad) {
        // Reintentar con la misma da el mismo error: sigue la siguiente del rol, y en los próximos pasos va al final
        broken.add(tool);
        state.slowTools = { ...(state.slowTools ?? {}), [role.id]: [...new Set([...(state.slowTools?.[role.id] ?? []), tool])] };
        const next = usable.find((t) => t !== tool && !broken.has(t) && !exhaustedTools()[keyOf(t)]) ?? rescue(`${tool} no puede con este paso (${bad.message})`);
        emit(state, { type: "tool_failed", tool, model: modelFor(tool), role: role.id, task: taskId ?? null, message: bad.message, next });
        log(`⚠ ${tool} no puede con este paso (${bad.message})${next ? ` → sigue ${next}` : ""}`);
        if (next) continue;
        return { ...res, toolFailed: true };
      }
      if (!lim && res.ok) return res;
      if (!lim) {
        // Falla de la herramienta sin causa conocida (se cayó, error interno, "Unexpected server error"): una vez más con
        // la misma por si fue algo del momento; si se repite, sigue otra (las del rol y, si no quedan, el rescate)
        failures[tool] = (failures[tool] ?? 0) + 1;
        if (failures[tool] < 2) continue;
        broken.add(tool);
        state.slowTools = { ...(state.slowTools ?? {}), [role.id]: [...new Set([...(state.slowTools?.[role.id] ?? []), tool])] };
        const message = String(res.error ?? "falló sin decir por qué").slice(0, 300);
        const next = usable.find((t) => t !== tool && !broken.has(t) && !exhaustedTools()[keyOf(t)]) ?? rescue(`${tool} falló dos veces (${message})`);
        emit(state, { type: "tool_failed", tool, model: modelFor(tool), role: role.id, task: taskId ?? null, message, next });
        log(`⚠ ${tool} falló dos veces en este paso${next ? ` → sigue ${next}` : ""}`);
        if (next) continue;
        return { ...res, toolFailed: true };
      }
      // Límite del proveedor, también el momentáneo («rate-limited upstream», un 429): **la sesión no se queda
      // esperando** si hay otra herramienta que pueda trabajar ya. Esa herramienta (con ese modelo) queda sin uso solo
      // hasta que se renueve —un par de minutos si es momentáneo— y el paso sigue enseguida en la siguiente de la cadena
      // o, si no quedan, en una de rescate. Se espera únicamente si no hay ninguna; ahí se reintenta con la misma.
      // (Antes un límite momentáneo esperaba y reintentaba la misma dos veces: el equipo quedaba parado minutos.)
      markExhausted(keyOf(tool), lim.until, lim.message);
      const next = chain.find((t) => t !== tool && !broken.has(t) && !hung.has(t) && !exhaustedTools()[keyOf(t)]) ?? rescue(`${tool} se quedó sin uso`);
      emit(state, {
        type: "tool_limit",
        tool,
        model: modelFor(tool),
        role: role.id,
        task: taskId ?? null,
        until: new Date(lim.until).toISOString(),
        message: lim.message,
        next,
      });
      log(`⚠ ${tool} sin uso hasta ${new Date(lim.until).toLocaleTimeString("es-AR", { hourCycle: "h23", hour: "2-digit", minute: "2-digit" })}${next ? ` → sigue ${next}` : " → se espera"}`);
    }

    async function runOn(tool, note = "", resumeSession = null) {
      // De respaldo, cada herramienta con su modelo automático (el elegido es de la herramienta principal)
      const model = modelFor(tool);
      // Contador propio: con tareas en paralelo, steps.length no identifica el paso de forma única
      state.stepSeq = (state.stepSeq ?? state.steps.length) + 1;
      const n = state.stepSeq;
      const stepDir = join(runsDir(projectRoot), state.id, "steps", `${String(n).padStart(3, "0")}-${label}`);
      log(`▶ ${label} (${tool}${tool !== role.tool ? `, respaldo de ${role.tool}` : ""})`);
      emit(state, { type: "step_started", step: n, role: role.id, tool, model, task: taskId ?? null, label, fallback: tool !== role.tool });
      // Rutas relativas al worktree; el prompt del paso se muestra como "prompt del paso"
      const shorten = (text) =>
        text
          .split(join(stepDir, "prompt.md")).join("(prompt del paso)")
          .split(`${cwd}\\`).join("")
          .split(`${cwd}/`).join("")
          .split(`${projectRoot}\\`).join("")
          .split(`${projectRoot}/`).join("");
      stepActivity = [];
      const res = await runStep({
        onActivity: (a) => {
          stepActivity.push({ at: Date.now(), kind: a.kind, text: String(a.text ?? "") });
          // Cómo lee el agente las instrucciones del paso es mecánica interna: no va al registro
          if (!isInternalActivity(a.text, join(stepDir, "prompt.md"))) emit(state, { type: "activity", step: n, role: role.id, task: taskId ?? null, kind: a.kind, text: shorten(a.text) });
        },
        tool,
        agent: role.virtual ? null : agentName(role),
        roleId: role.id,
        // Las claves de las integraciones de los otros roles no le llegan a este agente
        dropEnv: secretsOutOfScope(team, role, tool),
        // Retomando su conversación ya tiene el encargo: alcanza con el pedido de seguir
        prompt: !note
          ? prompt
          : resumeSession
            ? `${note}\n\nSeguís en la misma conversación: el encargo de este paso es el que ya leíste y vale entero, con su cierre obligatorio (la línea \`RESULTADO:\`). No vuelvas a leer lo que ya leíste completo.`
            : `${prompt}\n\n${note}`,
        ...(resumeSession ? { resumeSession } : {}),
        promptFile: join(stepDir, "prompt.md"),
        cwd,
        boardRoot: projectRoot,
        model,
        access: access ?? role.access,
        // Rol de entrega (publicar la rama, abrir el PR, enviar): necesita git y red completos (ver runners → codex)
        delivery: !role.virtual && planTeam(team).publish.includes(role.id),
        // Trabaja con contenedores (Docker, Podman, Kubernetes): una herramienta con sandbox (Codex) no los alcanza
        // …o ya se vio que la necesita (ver DOCKER_SANDBOX_TEXT)
        hostAccess: needsHostAccess(team, role) || Boolean(state.hostAccess?.[role.id]),
        mcp: role.mcp?.length ? team.mcp.filter((m) => role.mcp.includes(m.name)) : [],
        budgetUsd: null,
        timeoutMs: stepTimeoutMs(team, role),
        idleMs: Number(process.env.OPENSOMA_IDLE_MS) || (team.limits.idleMinutes ?? 10) * 60_000,
        logFile: join(stepDir, "output.log"),
        // Una persona puede tomar el control del paso desde el panel o opensoma (handoff.mjs)
        stepDir,
        onHandoff: (h) => {
          emit(state, { type: h.status === "persona" ? "step_handoff" : "step_returned", step: n, role: role.id, task: taskId ?? null, tool, sessionId: h.sessionId });
          log(h.status === "persona" ? `✋ ${label}: en manos de una persona` : `↩ ${label}: devuelto al equipo`);
        },
      });
      const result = res.ok ? parseResult(res.text, outcomesFor(team, role.id)) ?? RESULT_OK : null;
      state.costUsd += res.costUsd ?? 0;
      // Los tokens del paso, de su salida: la medida que sirve para todas las herramientas
      const tokens = tokensOfLog(tool, join(stepDir, "output.log"));
      state.tokens = (state.tokens ?? 0) + tokens;
      state.steps.push({
        n,
        role: role.id,
        tool,
        tokens,
        // Con qué modelo: el rescate reusa el que anduvo bien en la sesión
        model: model ?? null,
        credits: res.credits ?? null,
        task: taskId ?? null,
        ok: res.ok,
        result,
        skills: Array.isArray(res.skillsRead) ? res.skillsRead : undefined,
        costUsd: res.costUsd,
        durationMs: res.durationMs,
        error: res.error ?? null,
        at: new Date().toISOString(),
      });
      save(state);
      emit(state, {
        type: "step_finished",
        step: n,
        role: role.id,
        task: taskId ?? null,
        ok: res.ok,
        result,
        costUsd: res.costUsd ?? null,
        totalCostUsd: state.costUsd,
        credits: res.credits ?? null,
        durationMs: res.durationMs,
        error: res.error ?? null,
        summary: summary(res.text),
        skillsRead: Array.isArray(res.skillsRead) ? res.skillsRead : null,
      });
      log(`${res.ok ? "✓" : "✗"} ${label} → ${result ?? res.error}`);
      consumptionAlerts(state, { step: n, role: role.id, task: taskId ?? null, tool, logFile: join(stepDir, "output.log") });
      return { ...res, result, logFile: join(stepDir, "output.log") };
    }
  }

  /** Corre un paso con reintentos ante fallas del proceso (no ante resultados). */
  async function stepWithRetries(state, args, attempts) {
    let last;
    for (let i = 1; i <= attempts; i++) {
      last = await step(state, { ...args, label: i > 1 ? `${args.label}-reintento${i}` : args.label });
      if (last.ok || last.budget || last.noSession) return last;
      // Colgada, demorada o abriendo consolas: ya se probó el resto de la cadena; repetir lo mismo solo hace esperar
      // (o con un error que no se arregla reintentando)
      if (last.idle || last.timedOut || last.consoleStorm || last.toolFailed) return last;
    }
    return last;
  }

  /**
   * Un paso de un rol que puede consultar a otros: si responde `pregunta`, el orquestador
   * le lleva la pregunta al rol indicado, trae la respuesta y vuelve a correr el paso con ella.
   */
  async function roleTurn(state, team, plan, { role, cwd, taskId, label, feedback, buildPrompt }) {
    // Le puede preguntar a cualquiera: para que elija bien, cada uno con lo que hace, su etapa y si ya trabajó (en esta
    // tarea o en la sesión). El agente decide a quién; quien todavía no empezó suele no saber lo que se pregunta
    const stageOf = (id) => (plan.runLevel.includes(id) ? "planificación" : plan.close.includes(id) ? "cierre" : plan.publish.includes(id) ? "entrega" : "por cada tarea");
    const worked = (id) => {
      const mine = state.steps.filter((s) => s.role === id && s.ok);
      if (taskId && mine.some((s) => s.task === taskId)) return "ya trabajó en esta tarea";
      return mine.length ? "ya trabajó en esta sesión" : "todavía no trabajó en esta sesión";
    };
    const askable = plan.askable(role.id).map((id) => {
      const what = plan.byId.get(id)?.description ?? "";
      return { id, description: `${what ? `${what} ` : ""}(${stageOf(id)}; ${worked(id)})` };
    });
    if (team.limits.askPerson) {
      askable.push({ id: PERSON, description: "la persona que dio la orden. Solo para decisiones que nadie del equipo puede tomar (una preferencia, un dato que no está en ningún lado, un permiso); puede tardar en responder" });
    }
    let extra = [];
    // Consultas a otros roles desde la última vez que intervino la persona (el tope es por tramo, no por paso)
    let asked = 0;
    // Pedidos de esperar algo que no se puede esperar (una tarea que no existe, un paso que no es de una tarea)
    let badWaits = 0;
    // Lo que contestó la persona cuando los agentes no podían seguir: vuelve al paso como indicación
    const help = (got) => ({ from: "persona (lo que resolviste)", text: `Lo que te frenaba:\n${got.question}\n\nLo que respondió la persona:\n${got.answer}` });
    for (let q = 0; ; q++) {
      const res = await stepWithRetries(
        state,
        { role, cwd, taskId, label: q ? `${label}-sigue${q}` : label, prompt: buildPrompt([...(feedback ?? []), ...extra], askable) },
        team.limits.maxAttemptsPerTask,
      );
      // **Nada frena la sesión si la persona lo puede resolver.** Ninguna herramienta pudo hacer el paso (sin sesión,
      // sin cupo, no está instalada): se le dice a la persona qué pasó y se reintenta cuando responde. El tope de
      // gasto sí frena: lo puso la persona a propósito.
      if (!res.ok) {
        if (res.budget || state.status !== "running") return res;
        const got = await personUnblocks(state, team, {
          role,
          taskId,
          label,
          why: `${role.id} no pudo hacer su paso: ninguna de sus herramientas anduvo.`,
          detail:
            `${res.error}\n\nRevisá que la herramienta tenga la sesión iniciada y cupo, o que esté instalada (Configuración → Herramientas), ` +
            "o cambiá la herramienta del rol en Equipo. Cuando esté, respondé acá (por ejemplo «listo») y el paso se vuelve a hacer.",
        });
        if (!got) return res;
        // La persona lo arregló (inició sesión, instaló la herramienta): se vuelven a probar todas, como al retomar
        state.noSession = {};
        save(state);
        extra = [...extra, help(got)];
        continue;
      }
      // **Espera a otra tarea de la sesión** (lo que le falta lo está haciendo otra): es interno del equipo, nunca se le
      // pregunta a la persona. La tarea se pausa y se retoma con ese trabajo ya junto en su carpeta.
      if (res.result === RESULT_WAIT || (res.result === RESULT_BLOCKED && parseWait(res.text).length)) {
        const w = waitTargets(state, taskId, parseWait(res.text));
        if (w.wait.length) return { ...res, result: RESULT_WAIT, waitFor: w.wait };
        extra = [...extra, { from: "opensoma", text: w.note }];
        // (si insiste en esperar algo que no se puede esperar, lo decide quien coordina, como un bloqueo)
        if (res.result === RESULT_WAIT && ++badWaits < 3) continue;
      }
      // Se dio por bloqueado (después de que otra herramienta del rol también lo intentara). **Antes de la persona,
      // decide el equipo**: quien coordina mira qué falta; si lo resuelve el equipo (una decisión técnica, esperar a
      // otra tarea) el paso sigue sin molestar a nadie. Solo lo que ningún agente puede hacer (instalar un programa, un
      // permiso, iniciar sesión, una clave, un dato del negocio) llega a la persona, con el pedido ya claro.
      if (res.result === RESULT_BLOCKED || res.result === RESULT_WAIT) {
        const t = await teamTriage(state, team, plan, { role, taskId, cwd, blocker: cleanText(res.text).slice(-6000) });
        if (t?.kind === "wait") return { ...res, result: RESULT_WAIT, waitFor: t.wait };
        if (t?.kind === "continue") {
          extra = [...extra, t.help];
          continue;
        }
        const got = await personUnblocks(state, team, {
          role,
          taskId,
          label,
          why: `${role.id} no puede seguir solo: necesita que lo resuelvas vos.`,
          detail:
            `${t?.detail ? `${t.detail}\n\nLo que dijo ${role.id}:\n${tail(res.text)}` : tail(res.text)}\n\nSi hace falta instalar algo, darle permisos a una carpeta o ` +
            "decidir algo, hacelo y respondé acá qué hiciste (o la respuesta que necesita). El paso se vuelve a hacer con tu respuesta.",
        });
        if (!got) return { ...res, result: RESULT_BLOCKED };
        extra = [...extra, help(got)];
        continue;
      }
      if (res.result !== RESULT_QUESTION) return res;

      const { to, question } = parseQuestion(res.text);
      // Un rol que trabaja la tarea después del dev le pregunta al dev: en una consulta solo se responde con texto
      // (no se escribe código), así que va como devolución: el dev aplica lo que haga falta y la tarea sigue.
      const owner = taskId ? (state.tasks[taskId]?.role ?? plan.taskRole) : null;
      if (owner && to === owner && role.id !== owner && (plan.pipeline.has(role.id) || state.tasks[taskId]?.route?.includes(role.id))) {
        emit(state, { type: "question_to_return", from: role.id, to, task: taskId });
        return { ...res, result: RETURN_TO_OWNER, text: question };
      }
      // Muchas consultas y todavía no avanza: primero decide quien coordina el equipo (casi siempre es algo del equipo:
      // una decisión técnica, esperar a otra tarea); solo si hace falta alguien de afuera, la persona
      if (asked >= MAX_QUESTIONS_PER_STEP) {
        const t = await teamTriage(state, team, plan, { role, taskId, cwd, blocker: `${role.id} hizo ${asked + 1} consultas y todavía no puede avanzar. La última:\n\n${question}` });
        if (t?.kind === "wait") return { ...res, result: RESULT_WAIT, waitFor: t.wait };
        if (t?.kind === "continue") {
          extra = [...extra, t.help];
          asked = 0;
          continue;
        }
        const got = await personUnblocks(state, team, {
          role,
          taskId,
          label,
          why: `${role.id} hizo ${asked + 1} consultas y todavía no puede avanzar. Esta es la última:`,
          detail: `${t?.detail ? `${t.detail}\n\nLa consulta de ${role.id}:\n${question}` : question}\n\nRespondé vos (o decidí cómo sigue): el paso se vuelve a hacer con tu respuesta.`,
        });
        if (!got) return { ...res, result: RESULT_BLOCKED, text: `Hizo ${asked + 1} consultas sin poder avanzar.\n\n${res.text}` };
        extra = [...extra, help(got)];
        asked = 0;
        continue;
      }
      if (!to || !askable.some((a) => a.id === to)) {
        extra = [
          ...extra,
          {
            from: "opensoma",
            text: to
              ? `No podés consultar a "${to}". Podés consultar a: ${askable.map((a) => a.id).join(", ") || "nadie (decidí vos)"}.`
              : "Faltó la línea `PARA: <rol>` en tu consulta.",
          },
        ];
        continue;
      }

      if (to === PERSON) {
        const got = await askThePerson(state, { role, taskId, label, question });
        if (!got) return { ...res, result: RESULT_BLOCKED, text: "La corrida se detuvo mientras esperaba la respuesta de la persona." };
        extra = [...extra, { from: "persona (respuesta a tu consulta)", text: `Tu pregunta:
${got.question}

Respuesta:
${got.answer}` }];
        continue;
      }

      const target = plan.byId.get(to);
      asked += 1;
      state.questions = (state.questions ?? 0) + 1;
      emit(state, { type: "question", from: role.id, to, task: taskId ?? null, text: question.slice(0, 2000) });
      const answer = await stepWithRetries(
        state,
        {
          role: target,
          cwd,
          taskId,
          access: "read-only",
          label: `${label}-consulta-${to}`,
          // Quien responde ve lo que lleva hecho el que pregunta (ej. el reviewer opina sobre el enfoque del dev)
          prompt: answerPrompt({ run: state, target, asker: role.id, question, taskId, cwd, changes: taskChanges(state, taskId) }),
        },
        team.limits.maxAttemptsPerTask,
      );
      if (!answer.ok) {
        // El rol consultado no pudo contestar (su herramienta no anduvo): contesta la persona en su lugar
        const got = await personUnblocks(state, team, {
          role,
          taskId,
          label,
          why: `${role.id} le preguntó algo a ${to}, y ${to} no pudo contestar (${firstLine(answer.error)}). ¿Lo contestás vos?`,
          detail: question,
        });
        if (!got) return { ...res, result: RESULT_BLOCKED, text: `No se pudo obtener la respuesta de ${to}: ${answer.error}` };
        extra = [...extra, help(got)];
        continue;
      }
      const answerText = String(answer.text).replace(/RESULTADO:.*$/im, "").trim();
      emit(state, { type: "answer", from: to, to: role.id, task: taskId ?? null, text: answerText.slice(0, 2000) });
      if (taskId) note(taskId, `Consulta de ${role.id} a ${to}: ${question.slice(0, 300)}\nRespuesta: ${answerText.slice(0, 600)}`);
      extra = [...extra, { from: `${to} (respuesta a tu consulta)`, text: `Tu pregunta:\n${question}\n\nRespuesta:\n${answerText}` }];
    }
  }

  /**
   * **Lo que los agentes no pueden resolver lo resuelve la persona.** En vez de frenar la sesión, se le pregunta qué
   * pasó y qué hace falta (instalar algo, dar un permiso, un dato, una decisión), y se espera: llega como cualquier
   * consulta, al panel y al celular. Mientras espera, las otras tareas siguen. Devuelve null solo si la sesión se
   * detuvo mientras esperaba.
   */
  /** ¿La detuvieron desde la pantalla mientras esperaba? (lo anota en su estado en disco) */
  function stoppedOnDisk(state) {
    try {
      return loadRun(projectRoot, state.id).status === "stopped";
    } catch {
      return false;
    }
  }

  async function personUnblocks(state, team, { role, taskId, label, why, detail }) {
    // Un equipo armado para correr sin nadie (`limits.ask_person: false`) no pregunta: ahí sí se frena, como antes
    if (!team.limits.askPerson) return null;
    emit(state, { type: "run_status", status: "running", reason: `${why} Se le pregunta a la persona.` });
    log(`🙋 ${role.id}: ${firstLine(why)} → se le pregunta a la persona`);
    return askThePerson(state, { role, taskId, label: `${label}-ayuda`, question: `${why}\n\n${detail}`.slice(0, 6000) });
  }

  /**
   * Pregunta a la persona y espera su respuesta (solo esta parte de la corrida: las otras tareas siguen).
   * Si la corrida se había cortado esperando, se reusa la consulta de ese paso en vez de preguntar de nuevo.
   */
  async function askThePerson(state, { role, taskId, label, question }) {
    let q = openQuestionFor(projectRoot, state.id, { from: role.id, label });
    if (!q) {
      q = askPerson(projectRoot, state.id, { from: role.id, task: taskId ?? null, label, question });
      state.questions = (state.questions ?? 0) + 1;
      save(state);
    }
    if (q.answer == null) {
      emit(state, { type: "person_question", id: q.id, from: role.id, task: taskId ?? null, text: q.question.slice(0, 2000) });
      log(`❓ ${role.id} le pregunta a la persona (${q.id}): ${firstLine(q.question)}`);
    }
    // Mientras espera: si la persona se lo pidió a otra oficina, la respuesta llega por el tablero del proyecto
    // (`board/requests.mjs`). Se carga recién acá: ese módulo importa este.
    const { watchRequests } = await import("../board/requests.mjs");
    // (deja de esperar si la sesión se detuvo: acá mismo, o desde la pantalla, que lo anota en su estado)
    askingPerson.set(state.id, (askingPerson.get(state.id) ?? 0) + 1);
    let got;
    try {
      got = await waitAnswer(projectRoot, state.id, q.id, { cancelled: () => state.status !== "running" || stoppedOnDisk(state), tick: watchRequests(projectRoot, state.id) });
    } finally {
      askingPerson.set(state.id, (askingPerson.get(state.id) ?? 1) - 1);
    }
    if (!got) return null;
    markUsed(projectRoot, state.id, q.id);
    emit(state, { type: "person_answer", id: q.id, to: role.id, task: taskId ?? null, via: got.via, text: got.answer.slice(0, 2000) });
    if (taskId) note(taskId, `Consulta de ${role.id} a la persona: ${got.question.slice(0, 300)}
Respuesta: ${got.answer.slice(0, 600)}`);
    return got;
  }

  async function advance(state) {
    const team = loadRunTeam(projectRoot, state);
    const plan = planTeam(team);
    if (state.status !== "running") return state;

    prepareWorktree(state, state.integrationDir, state.branch, state.baseBranch);

    // ── 1. Planificación
    while (state.runLevel.index < plan.runLevel.length) {
      const roleId = plan.runLevel[state.runLevel.index];
      const role = plan.byId.get(roleId);
      const res = await roleTurn(state, team, plan, {
        role,
        cwd: state.integrationDir,
        label: roleId,
        feedback: state.feedback[roleId],
        buildPrompt: (feedback, askable) =>
          runLevelPrompt({
            run: state,
            previous: state.continuesFrom ?? null,
            cwd: state.integrationDir,
            role,
            taskRole: plan.taskRole,
            taskRoles: plan.taskRoles.map((id) => ({
              id,
              description: plan.byId.get(id).description,
              replicas: plan.byId.get(id).replicas,
              whenNeeded: plan.byId.get(id).whenNeeded === true,
              // (de quién recibe el trabajo en el recorrido, si recibe)
              after: plan.chained.has(id) ? team.flow.filter((e) => !e.when && e.to === id && plan.pipeline.has(e.from)).map((e) => e.from) : [],
            })),
            closeRoles: [...plan.close, ...plan.publish].map((id) => ({ id, description: plan.byId.get(id).description, stage: plan.close.includes(id) ? "close" : "publish" })),
            producesTasks: roleId === plan.taskProducer,
            returnTargets: planReturnTargets(team, roleId),
            earlier: plan.runLevel
              .slice(0, state.runLevel.index)
              .filter((id) => state.planNotes?.[id])
              .map((id) => ({ role: id, text: state.planNotes[id] })),
            changed: state.runLevel.index ? sessionChanges(W(state), state) : [],
            feedback,
            outcomes: roleId === plan.taskProducer ? [...outcomesFor(team, roleId), RESULT_NOTHING] : outcomesFor(team, roleId),
            askable,
          }),
      });
      if (!res.ok) return stop(state, res.budget ? "stopped" : "failed", `${roleId}: ${res.error}`);
      // Revisó y no hay nada que hacer (ej. lo hizo una sesión anterior): termina bien, sin tareas ni entrega
      if (roleId === plan.taskProducer && res.result === RESULT_NOTHING && board.listRunTasks(state.id).length === 0) {
        // Con la especificación en Notion, "nada pendiente" solo vale si la leyó: un modelo flojo puede mirar solo el
        // tablero y las specs locales viejas y cortar ahí. Se le devuelve una vez; si insiste sin leerla, falla.
        const notionMcp = state.spec?.kind === "notion" ? role.mcp?.find((m) => m.startsWith("notion")) : null;
        if (notionMcp && !usedMcp(res.logFile, notionMcp)) {
          state.nothingUnchecked = { ...(state.nothingUnchecked ?? {}), [roleId]: (state.nothingUnchecked?.[roleId] ?? 0) + 1 };
          if (state.nothingUnchecked[roleId] > 1) {
            // Insiste sin leerla (no puede entrar a Notion, o su herramienta no da): lo resuelve la persona
            const got = await personUnblocks(state, team, {
              role,
              taskId: null,
              label: `${roleId}-notion`,
              why: `${roleId} dice que no hay nada pendiente, pero no leyó la especificación en Notion (${state.spec.value}).`,
              detail:
                "Revisá que la integración de Notion esté conectada y asignada a ese rol (Equipo → Armar equipo), o cambiale la herramienta. " +
                "Respondé acá cuando esté, o pegá lo que dice la especificación.",
            });
            if (!got) return stop(state, "failed", `${roleId} dijo que no hay nada pendiente sin leer la especificación en Notion.`);
            state.nothingUnchecked[roleId] = 0;
            state.feedback[roleId] = [{ from: "persona (lo que resolviste)", text: got.answer }];
            save(state);
            continue;
          }
          state.feedback[roleId] = [
            {
              from: "opensoma",
              text:
                `Respondiste nada_pendiente sin leer la especificación en Notion (${state.spec.value}). Leela completa con las ` +
                `herramientas del MCP ${notionMcp}, comparala con lo que ya está hecho y creá las tareas de lo que falte.`,
            },
          ];
          save(state);
          emit(state, { type: "run_status", status: "running", reason: `${roleId} dijo «nada pendiente» sin leer la especificación en Notion: se le pide que la lea` });
          log(`↺ ${roleId}: nada pendiente sin leer Notion → se le pide que la lea`);
          continue;
        }
        if (role.access === "write") W(state).save(state.integrationDir, `${roleId}: ${firstLine(state.order)}`);
        // "Ya está hecho" pero lo hizo esta misma sesión (un rol de planificación escribió el trabajo): nadie lo probó ni
        // lo revisó, y sin tareas tampoco se entrega. Pasó en wa-banking-channel: el arquitecto escribió el
        // docker-compose y los scripts, el tech-lead los encontró "hechos" y la sesión terminó sin probarlos ni abrir el PR.
        const madeHere = W(state).changedSince(state.integrationDir, state.startSha).filter((f) => !/^(specs|\.opensoma)\//.test(f));
        if (madeHere.length && !state.nothingMadeHere) {
          state.nothingMadeHere = true;
          state.feedback[roleId] = [
            {
              from: "opensoma",
              text:
                `Lo que encontraste hecho lo escribieron los roles anteriores **en esta misma sesión** (${madeHere.length} archivo(s): ` +
                `${madeHere.slice(0, 12).join(", ")}${madeHere.length > 12 ? "…" : ""}). No es trabajo previo: nadie lo probó ni lo revisó, ` +
                "y sin tareas no se entrega. Creá las tareas para comprobar que funcione de verdad (no solo que exista), completar lo " +
                "que falte y que pase por el equipo.",
            },
          ];
          save(state);
          emit(state, { type: "run_status", status: "running", reason: `${roleId} dijo «nada pendiente», pero el trabajo lo hizo esta sesión sin probarlo: se le piden las tareas` });
          log(`↺ ${roleId}: nada pendiente, pero ${madeHere.length} archivo(s) son de esta sesión → se le piden tareas`);
          continue;
        }
        delete state.feedback[roleId];
        state.nothingPending = true;
        return stop(state, "done", `${roleId} revisó y no hay nada pendiente: todo lo que pide la orden ya está hecho.\n${tail(res.text)}`);
      }
      if (res.result === RESULT_BLOCKED) return stop(state, "blocked", `${roleId} quedó bloqueado:\n${tail(res.text)}`);
      // Un backlog que no se puede leer no sigue de largo: lo arregla quien lo acaba de escribir (hasta dos veces),
      // así a la persona nunca le llega una propuesta que después no se puede sumar
      if (role.access === "write" && res.result === RESULT_OK) {
        // (import al usarlo: board/plan.mjs → shared.mjs vuelve a pasar por el motor)
        const { backlogProblems } = await import("../board/plan.mjs");
        const broken = backlogProblems(state.integrationDir, state.createdAt);
        const tries = state.backlogFixes?.[roleId] ?? 0;
        if (broken.length && tries < 2) {
          state.backlogFixes = { ...(state.backlogFixes ?? {}), [roleId]: tries + 1 };
          const list = broken.map((x) => `- ${x}`).join("\n");
          state.feedback[roleId] = [{ from: "opensoma", text: `El backlog que quedó en specs/scrum/backlog.json no se puede sumar así. Si te toca escribirlo, corregilo (y el .md, para que digan lo mismo); si no, devolvéselo a quien lo escribió con changes_requested:\n\n${list}` }];
          save(state);
          emit(state, { type: "run_status", status: "running", reason: `el backlog que dejó ${roleId} no cierra (${broken.length}): se le pide que lo corrija` });
          log(`↺ ${roleId}: el backlog no cierra (${broken[0]}) → lo corrige`);
          continue;
        }
      }
      if (role.access === "write") W(state).save(state.integrationDir, `${roleId}: ${firstLine(state.order)}`);
      delete state.feedback[roleId];
      // Para el rol siguiente (ver earlierBlock en prompts.mjs)
      state.planNotes = { ...(state.planNotes ?? {}), [roleId]: handoff(res.text) };
      // **Quien devolvió el plan vuelve con su propio pedido y lo comprueba punto por punto**, como en las tareas. Antes
      // volvía sin nada: en Aurora el analista pidió cinco cambios, al product owner no le llegaron, contestó «todo
      // aplicado» sobre los de la vuelta anterior, y el analista le creyó y aprobó sin que se hubiera tocado ninguno.
      for (const [asker, a] of Object.entries(state.planAsked ?? {})) {
        if (a.to !== roleId) continue;
        state.feedback[asker] = [
          {
            from: `tu devolución anterior (vuelta ${a.round}) y la respuesta de ${roleId}`,
            text:
              `En la vuelta ${a.round} pediste:\n\n${a.request}\n\n` +
              `Respuesta de ${roleId}:\n\n${said(cleanText(res.text))}\n\n` +
              `Comprobá **en los archivos**, punto por punto, que cada pedido esté resuelto: que ${roleId} diga que lo aplicó no alcanza. ` +
              "Lo que siga sin resolver, devolvelo de nuevo nombrando cada punto. No agregues pedidos nuevos, salvo un error " +
              "que impida seguir: las mejoras opcionales van como sugerencias y no bloquean.",
          },
        ];
        delete state.planAsked[asker];
      }

      // Le devuelve el trabajo a un rol anterior de la planificación (`scrum-master -> product-owner: { when:
      // changes_requested }`): ese rol lo corrige y la planificación sigue de ahí, pasando de nuevo por los que vienen
      // después. Antes la condición se ofrecía pero no se seguía (la planificación seguía de largo), y el revisor, para
      // que alguien corrigiera, terminaba haciendo consultas: quien responde una consulta no puede modificar archivos,
      // así que preguntaba y preguntaba hasta bloquearse (pasó en wa-banking-channel con el equipo scrum).
      const backIndex = (e) => plan.runLevel.indexOf(e.to);
      const backs = res.result && res.result !== RESULT_OK ? team.flow.filter((e) => e.from === roleId && e.when === res.result && backIndex(e) >= 0 && backIndex(e) < state.runLevel.index) : [];
      // Con más de un camino de vuelta, el que nombra en `PARA:`; si no nombra ninguno, el primero
      let back = backs.find((e) => e.to === parseQuestion(res.text).to) ?? backs[0] ?? null;
      // Sin camino escrito: a quien nombre en `PARA:` entre los que trabajaron antes, o al anterior
      if (!back && res.result === RETURN_TO_OWNER) {
        const earlierIds = implicitPlanBack(team, roleId).filter((id) => plan.runLevel.indexOf(id) < state.runLevel.index);
        const want = parseQuestion(res.text).to;
        if (earlierIds.length) back = { from: roleId, to: earlierIds.includes(want) ? want : earlierIds.at(-1), when: RETURN_TO_OWNER };
      }
      if (back) {
        const key = `${roleId}>${back.to}`;
        state.planReturns = { ...(state.planReturns ?? {}), [key]: (state.planReturns?.[key] ?? 0) + 1 };
        let decided = null;
        // Pasadas las vueltas no se le pregunta a la persona por correcciones que el equipo puede hacer: hay **una
        // última vuelta** (quien lo hizo lo corrige una vez más, sabiendo que es la última) y después la planificación
        // sigue, con lo pendiente anotado para el rol siguiente. Quien hizo algo es quien lo corrige: el que revisa no
        // arregla el trabajo de otro. Pasó en Aurora: el analista le devolvió el backlog al Product Owner tres veces,
        // cada vez con dependencias nuevas, y a la cuarta la sesión le pidió a la persona que decidiera.
        if (state.planReturns[key] > MAX_PLAN_RETURNS && role.access === "write") {
          if (!state.planLast?.[key]) {
            state.planLast = { ...(state.planLast ?? {}), [key]: true };
            state.planLastNow = true;
            emit(state, { type: "run_status", status: "running", reason: `${roleId} y ${back.to} dieron ${MAX_PLAN_RETURNS} vueltas: ${back.to} tiene una última para corregir` });
            log(`↺ ${roleId}: ${MAX_PLAN_RETURNS} devoluciones a ${back.to} → última vuelta`);
          } else {
            // Ya tuvo su última vuelta: la planificación sigue; lo pendiente le llega al rol siguiente (planNotes)
            emit(state, { type: "run_status", status: "running", reason: `${roleId} sigue pidiendo cambios después de la última vuelta: la planificación sigue con lo pendiente anotado` });
            log(`→ ${roleId}: sigue pidiendo cambios después de la última vuelta; se sigue adelante`);
            back = null;
          }
        } else if (state.planReturns[key] > MAX_PLAN_RETURNS) {
          // No se ponen de acuerdo: decide la persona, y su decisión manda en la vuelta que sigue
          decided = await personUnblocks(state, team, {
            role,
            taskId: null,
            label: `${roleId}-devolucion`,
            why: `${roleId} le devolvió el trabajo a ${back.to} ${MAX_PLAN_RETURNS} veces y todavía no se ponen de acuerdo. Decidí vos cómo sigue:`,
            detail: `Lo que pide ${roleId}:\n${said(returnRequest(res.text), 6000)}`,
          });
          if (!decided) return stop(state, "blocked", `${roleId} le devolvió el trabajo a ${back.to} ${MAX_PLAN_RETURNS} veces y todavía no cierra:\n${tail(res.text)}`);
          state.planDecided = decided;
          state.planReturns[key] = 0;
        }
      }
      if (back) {
        const key = `${roleId}>${back.to}`;
        const decided = state.planDecided ?? null;
        delete state.planDecided;
        const last = Boolean(state.planLastNow);
        delete state.planLastNow;
        state.planAsked = { ...(state.planAsked ?? {}), [roleId]: { to: back.to, round: state.planReturns[key], request: returnRequest(res.text) } };
        state.feedback[back.to] = [
          // El pedido entero, no sus últimas líneas: en Aurora el product owner recibía solo el final de la devolución
          // (los dos últimos puntos de seis, o ninguno), corregía eso y el mismo pedido volvía una y otra vez
          { from: roleId, text: returnRequest(res.text) },
          ...(last
            ? [
                {
                  from: "opensoma",
                  text:
                    `Es la **última vuelta**: ${roleId} ya te devolvió esto ${MAX_PLAN_RETURNS} veces. Corregí todo lo que pide y ` +
                    "revisá el resto con la misma pregunta (no solo los casos que nombra), porque después de esta no se " +
                    "devuelve de nuevo y la planificación sigue con lo que haya quedado.",
                },
              ]
            : []),
          ...(decided ? [{ from: "persona (decisión: manda sobre lo anterior)", text: decided.answer }] : []),
        ];
        emit(state, { type: "handoff", task: null, from: roleId, to: back.to, when: res.result, attempt: state.planReturns[key], text: tail(res.text) });
        log(`↺ ${roleId} → ${back.to} (${res.result}, vuelta ${state.planReturns[key]})`);
        state.runLevel.index = backIndex(back);
        save(state);
        continue;
      }

      if (roleId === plan.taskProducer && board.listRunTasks(state.id).length === 0) {
        state.feedback[roleId] = [
          {
            from: "opensoma",
            text:
              `No encontré tareas con la etiqueta run:${state.id}. Si hay trabajo, creálas con la herramienta task_create del MCP opensoma. ` +
              `Si todo lo que pide la orden ya está hecho, terminá con RESULTADO: ${RESULT_NOTHING}.`,
          },
        ];
        // No dejó tareas: se le pide una vez más con la indicación; si tampoco, la persona dice cómo sigue
        state.noTasks = { ...(state.noTasks ?? {}), [roleId]: (state.noTasks?.[roleId] ?? 0) + 1 };
        if (state.noTasks[roleId] > 1) {
          const got = await personUnblocks(state, team, {
            role,
            taskId: null,
            label: `${roleId}-sin-tareas`,
            why: `${roleId} terminó su paso sin crear las tareas del trabajo.`,
            detail: "Decí qué hay que hacer (las tareas, o qué le falta para armarlas) y se lo vuelvo a pedir con tu respuesta.",
          });
          if (!got) return stop(state, "failed", `${roleId} no creó tareas en el tablero (etiqueta run:${state.id})`);
          state.noTasks[roleId] = 0;
          state.feedback[roleId] = [...state.feedback[roleId], { from: "persona (lo que resolviste)", text: got.answer }];
        }
        save(state);
        emit(state, { type: "run_status", status: "running", reason: `${roleId} no creó las tareas: se le vuelve a pedir` });
        continue;
      }

      // Cada agente que no planifica trabaja con sus tareas del tablero: el que no tiene (y no recibe el trabajo de otro
      // en el recorrido) se las pide a quien planifica, una vez. Si sigue sin, Cierre y Entrega igual trabajan con una
      // tarea de su paso (`ensureCloseTask`) y los demás esperan a que alguien les pase algo.
      if (roleId === plan.taskProducer && !(state.askedTasks?.[roleId] > 0)) {
        const labels = boardTry(() => board.listRunTasks(state.id), []).flatMap((t) => t.labels ?? []);
        const missing = plan.assignable.filter((id) => !plan.chained.has(id) && !labels.includes(`role:${id}`));
        if (missing.length) {
          state.askedTasks = { ...(state.askedTasks ?? {}), [roleId]: 1 };
          state.feedback[roleId] = [{ from: "opensoma", text: missingTasksText(state, plan, missing) }];
          for (const id of missing) emit(state, { type: "tasks_requested", role: id, to: roleId });
          emit(state, { type: "run_status", status: "running", reason: `${missing.join(", ")} no tienen tareas: se las piden a ${roleId}` });
          log(`↺ ${missing.join(", ")} piden tareas a ${roleId}`);
          save(state);
          continue;
        }
      }

      state.runLevel.index += 1;
      save(state);
      if (needsGate(team, state, roleId)) return waitGate(state, roleId, gateMessage(roleId));
    }

    // ── 2. Tareas
    if (plan.taskRole) {
      const pool = new Set();
      // Total a la vez: réplicas de los devs (tope max_parallel). Cada dev no toma más tareas que sus réplicas.
      const parallel = state.parallel ?? 1;
      const busy = new Map();
      for (;;) {
        syncTasks(state, plan, team);
        registerCloseTasks(state, [...plan.close, ...plan.publish]);
        let ready = readyTasks(state);
        if (!ready.length && !pool.size && releaseDeadlock(state)) ready = readyTasks(state);
        const started = new Set();
        for (const t of ready) {
          if (pool.size >= parallel || state.status !== "running") break;
          const role = t.role ?? plan.taskRole;
          if ((busy.get(role) ?? 0) >= (plan.byId.get(role)?.replicas ?? 1)) continue;
          busy.set(role, (busy.get(role) ?? 0) + 1);
          started.add(t.id);
          const p = runTaskPipeline(state, team, plan, t).finally(() => {
            pool.delete(p);
            busy.set(role, busy.get(role) - 1);
          });
          pool.add(p);
        }
        // La ayuda entre oficinas: prestar lo que no entra ahora y juntar lo que volvió de otra PC
        if (state.status === "running") {
          // (si volvió alguna para hacer acá, se arranca en la vuelta que sigue)
          if (await helpRound(state, plan, team, { waiting: ready.filter((t) => !started.has(t.id) && t.status === "pending"), free: parallel - pool.size, force: !pool.size && !ready.length })) continue;
        }
        if (!pool.size) {
          // Lo que volvió de otra oficina y ya se juntó: que quede anotado en el tablero del proyecto antes de seguir
          if (Object.values(state.tasks).some((t) => t.helped && t.status === "done" && !t.helped.merged)) await helpRound(state, plan, team, { waiting: [], free: 0, force: true });
          // Solo quedan tareas que hace otra oficina: se espera a que vuelvan (deja de esperar si se detiene la sesión)
          if (helpPending(state) && state.status === "running" && !stoppedOnDisk(state)) {
            await sleepMs(Math.min(HELP_EVERY_MS, 60_000));
            continue;
          }
          break;
        }
        await Promise.race(helpPending(state) ? [...pool, sleepMs(HELP_EVERY_MS)] : pool);
      }
      // Copias temporales de las tareas ya integradas: no quedan carpetas sueltas
      if (state.mode !== "worktrees" && state.worktrees && Object.values(state.tasks).every((t) => t.status === "done")) {
        rmSync(state.worktrees, { recursive: true, force: true });
        W(state).pruneCopies();
      }
      if (state.status !== "running") return state;

      // Nunca se cierra ni se entrega con trabajo sin terminar: bloqueadas o esperando a una bloqueada
      const unfinished = Object.values(state.tasks).filter((t) => t.status !== "done");
      if (unfinished.length) {
        const lines = unfinished.map((t) =>
          t.status === "blocked"
            ? `  · ${t.id} ${t.title} — bloqueada: ${firstLine(t.reason)}`
            : `  · ${t.id} ${t.title} — sin empezar: espera a ${t.waitingFor?.length ? t.waitingFor.join(", ") : "una tarea"}, que no terminó`,
        );
        return stop(
          state,
          "blocked",
          `Quedaron ${unfinished.length} tarea(s) sin terminar; no se pasa al cierre ni a la entrega:\n${lines.join("\n")}\n` +
            `Revisá el motivo y retomá la corrida (en la sesión → Retomar); se reintentan esas tareas.`,
        );
      }

      // Aprobación de las tareas antes del cierre (si no hay cierre, se pide una sola vez en la entrega)
      const gateRole = team.gates.map((g) => g.after).find((r) => plan.pipeline.has(r));
      if (gateRole && plan.close.length && !state.help && !state.approvedGates.includes(`tasks:${gateRole}`)) {
        const tasks = Object.values(state.tasks);
        const blocked = tasks.filter((t) => t.status === "blocked").length;
        return waitGate(
          state,
          `tasks:${gateRole}`,
          `Terminaron las tareas (${tasks.length - blocked} integradas, ${blocked} bloqueadas). ` +
            (plan.close.length ? `Si aprobás, sigue el cierre (${plan.close.join(", ")}).` : "Si aprobás, se prepara la entrega."),
        );
      }
    }

    // Una sesión que ayuda a otra oficina hace solo su tarea: el cierre y la entrega los hace la sesión dueña, cuando
    // junta lo que hizo (el ejecutor sube la rama y le avisa al tablero del proyecto: run/help.mjs)
    if (state.help) {
      writeReport(state, team);
      return stop(state, "done", `Listo: ${state.help.task} de ${state.help.item} (para ${state.help.owner ?? "la otra oficina"}) quedó en la rama ${state.branch}. La junta y la revisa esa oficina.`);
    }

    // ── 3. Cierre
    if (plan.close.length) {
      prepareWorktree(state, state.integrationDir, state.branch, state.baseBranch);
      registerCloseTasks(state, [...plan.close, ...plan.publish]);
    }
    while ((state.closeIndex ?? 0) < plan.close.length) {
      const roleId = plan.close[state.closeIndex ?? 0];
      const role = plan.byId.get(roleId);
      const closeTask = ensureCloseTask(state, role);
      const res = await roleTurn(state, team, plan, {
        role,
        cwd: state.integrationDir,
        label: `cierre-${roleId}`,
        feedback: state.feedback[roleId],
        buildPrompt: (feedback, askable) =>
          closePrompt({
            run: state,
            role,
            cwd: state.integrationDir,
            feedback,
            outcomes: outcomesFor(team, roleId),
            askable,
            tasks: Object.values(state.tasks),
            verify: team.verify?.command ?? null,
            task: closeTask ? { id: closeTask, text: stageTaskText(state, roleId, closeTask) } : null,
            changed: sessionChanges(W(state), state),
            returnTo: closeReturnTargets(team, roleId).map((id) => ({ id, description: plan.byId.get(id).description })),
          }),
      });
      if (!res.ok) {
        if (closeTask) markStageTask(state, closeTask, "blocked", res.error);
        return stop(state, res.budget ? "stopped" : "failed", `${roleId}: ${res.error}`);
      }
      if (res.result === RESULT_BLOCKED) {
        if (closeTask) markStageTask(state, closeTask, "blocked", firstLine(tail(res.text)));
        return stop(state, "blocked", `${roleId} quedó bloqueado:\n${tail(res.text)}`);
      }
      if (role.access === "write") W(state).save(state.integrationDir, `${roleId}: cierre`);
      // Pidió cambios: algo de lo integrado no cierra. Vuelve a quien lo hizo, que lo corrige sobre todo lo integrado,
      // y este rol hace su parte de nuevo con lo corregido. La verificación final corre después del cierre, como siempre.
      const backTo = closeBack(team, plan, roleId, res);
      if (backTo) {
        const key = `${roleId}>${backTo}`;
        const round = (state.closeReturns?.[key] ?? 0) + 1;
        state.closeReturns = { ...(state.closeReturns ?? {}), [key]: round };
        state.closeHistory = [...(state.closeHistory ?? []), { round, from: roleId, to: backTo, request: said(cleanText(res.text)) }];
        const history = state.closeHistory.filter((h) => h.from === roleId && h.to === backTo);
        const max = team.limits.maxAttemptsPerTask;
        let accepted = null;
        if (round > max) {
          // Como en la entrega: una vuelta más con la herramienta más capaz de quien corrige y, si igual sigue pidiendo
          // cambios, decide quien armó las tareas si lo pendiente es imprescindible o queda como mejora
          if (!state.closeEscalated?.[key]) {
            state.closeEscalated = { ...(state.closeEscalated ?? {}), [key]: true };
            const strong = strongerRole(state, team, plan.byId.get(backTo));
            if (strong) emit(state, { type: "escalated", role: backTo, task: null, from: plan.byId.get(backTo).tool, to: strong.tool, reason: `${roleId} siguió pidiendo cambios ${max} veces` });
          } else {
            const decision = await deliveryDecision(state, team, plan, roleId, backTo, { history, returns: round, where: "el cierre", label: `cierre-decision` });
            if (!decision?.accept) {
              if (closeTask) markStageTask(state, closeTask, "blocked", `${roleId} sigue pidiendo cambios`);
              return stop(
                state,
                "blocked",
                `${roleId} sigue pidiendo cambios en el cierre después de ${round - 1} corrección(es) de ${backTo}` +
                  (decision ? ` y ${decision.by} decidió que lo pendiente es imprescindible:\n${decision.text.slice(0, 1500)}` : `:\n${tail(res.text)}`),
              );
            }
            accepted = decision;
            if (closeTask) boardTry(() => board.appendNotes(closeTask, `Decisión de ${decision.by}: se sigue así; lo pendiente queda como mejora.\n${decision.text.slice(0, 1500)}`));
          }
        }
        if (!accepted) {
          const base = plan.byId.get(backTo);
          const fixer = state.closeEscalated?.[key] ? (strongerRole(state, team, base) ?? base) : base;
          emit(state, { type: "handoff", task: null, from: roleId, to: fixer.id, when: res.result, attempt: round, text: tail(res.text) });
          const fix = await roleTurn(state, team, plan, {
            role: fixer,
            cwd: state.integrationDir,
            label: `cierre-correccion-${fixer.id}`,
            feedback: [],
            buildPrompt: (feedback, askable) =>
              deliveryFixPrompt({ run: state, role: fixer, cwd: state.integrationDir, from: roleId, text: res.text, attempt: round, feedback, outcomes: [], askable, close: true }),
          });
          if (!fix.ok) return stop(state, fix.budget ? "stopped" : "failed", `${fixer.id}: ${fix.error}`);
          if (fix.result === RESULT_BLOCKED) return stop(state, "blocked", `${fixer.id} no pudo aplicar los cambios que pidió ${roleId}:\n${tail(fix.text)}`);
          W(state).save(state.integrationDir, `${fixer.id}: cambios pedidos por ${roleId}`);
          state.closeHistory.at(-1).reply = said(cleanText(fix.text));
          // Vuelve a quien lo pidió, con lo que respondió quien corrigió: lo comprueba y termina su parte
          state.feedback[roleId] = [
            {
              from: fixer.id,
              text:
                `Le devolviste el trabajo a ${fixer.id} (vuelta ${round}) y ya lo corrigió sobre lo integrado. Comprobá en la carpeta, punto por punto, que quedó resuelto, ` +
                `y terminá tu parte con lo corregido. No vuelvas a pedir lo que ya está hecho.\n\nLo que pediste:\n\n${said(cleanText(res.text))}\n\nLo que respondió ${fixer.id}:\n\n${said(cleanText(fix.text))}`,
            },
          ];
          if (state.verify) state.verify = null;
          save(state);
          continue;
        }
      }
      if (closeTask) {
        boardTry(() => board.appendNotes(closeTask, `Hecho por ${roleId} (opensoma run ${state.id}).`));
        boardTry(() => board.setStatus(closeTask, "done"));
        setCloseInfo(state, closeTask, { status: "done", reason: undefined });
        emit(state, { type: "close_task_done", role: roleId, task: closeTask });
        finishOtherStageTasks(state, roleId, closeTask);
      }
      delete state.feedback[roleId];
      state.closeIndex = (state.closeIndex ?? 0) + 1;
      save(state);
      if (needsGate(team, state, roleId)) return waitGate(state, roleId, gateMessage(roleId));
    }

    // ── 4. Entrega: verificación final + informe; 5. roles de entrega. Si uno pide cambios, se corrige y se repite.
    delivery: for (;;) {
      const halted = await syncWithBase(state, team, plan);
      if (halted) return halted;
      if (team.verify && !state.verify?.final) {
        for (;;) {
          const { v } = await verifyWithRetry(state, team, null);
          state.verify = { final: true, ok: v.ok, output: v.output, durationMs: v.durationMs, at: new Date().toISOString() };
          save(state);
          if (v.ok) break;
          state.verify.final = false;
          // Como en las tareas: el equipo lo corrige solo (un dev, sobre todo lo integrado) antes de frenar
          const fixer = plan.taskRole ? plan.byId.get(plan.taskRole) : null;
          state.finalFixes = (state.finalFixes ?? 0) + 1;
          if (!fixer || state.finalFixes > team.limits.maxAttemptsPerTask) {
            writeReport(state, team);
            const tries = state.finalFixes - 1;
            return stop(
              state,
              "blocked",
              `La verificación final (\`${team.verify.command}\`) falla sobre la rama integrada${tries ? ` después de ${tries} corrección(es)` : ""}:\n${verifySummary(v.output)}`,
            );
          }
          save(state);
          emit(state, { type: "handoff", task: null, from: "verificación final", to: fixer.id, when: "tests_fallan", attempt: state.finalFixes, text: verifySummary(v.output) });
          const res = await roleTurn(state, team, plan, {
            role: fixer,
            cwd: state.integrationDir,
            label: `verificacion-final-${fixer.id}`,
            feedback: [],
            buildPrompt: (feedback, askable) =>
              finalFixPrompt({ run: state, role: fixer, cwd: state.integrationDir, command: team.verify.command, output: v.output, attempt: state.finalFixes, feedback, outcomes: [], askable }),
          });
          if (!res.ok) return stop(state, res.budget ? "stopped" : "failed", `${fixer.id}: ${res.error}`);
          if (res.result === RESULT_BLOCKED) return stop(state, "blocked", `${fixer.id} no pudo corregir la verificación final:\n${tail(res.text)}`);
          W(state).save(state.integrationDir, `${fixer.id}: corrige la verificación final`);
        }
      }
      writeReport(state, team);

      const finalGate = !plan.close.length && team.gates.some((g) => plan.pipeline.has(g.after));
      if (finalGate && !state.approvedGates.includes("final")) {
        // Con roles de entrega (publicar, enviar), la aprobación es antes de que salga: que se entienda qué falta
        const gated = team.gates.filter((g) => plan.pipeline.has(g.after)).map((g) => g.after);
        const why = `Tu equipo pide tu aprobación después de ${gated.join(", ")} (aprobaciones del equipo).`;
        return waitGate(
          state,
          "final",
          plan.publish.length
            ? `El equipo terminó el trabajo y falta la entrega: ${plan.publish.join(", ")}. ${why} Revisá lo que hizo (pestaña Cambios) y aprobá para que lo entregue.`
            : `El equipo terminó. ${why} Revisá lo que entregó (pestaña Cambios) y aprobá para cerrar la corrida.`,
        );
      }

      // ── 5. Entrega: roles que publican el resultado (un pull request, un envío…), con todo terminado y verificado
      while ((state.publishIndex ?? 0) < plan.publish.length) {
        const roleId = plan.publish[state.publishIndex ?? 0];
        const role = plan.byId.get(roleId);
        const publishTask = ensureCloseTask(state, role, "publish");
        // Una entrega por git (publicar la rama, abrir o revisar el pull request) sin repositorio o sin remoto no tiene
        // adónde ir: no se lanza al agente para que se bloquee. Las demás entregas (un envío, una publicación) siguen.
        const missing = needsGit(role) ? (gitDeliveryMissing(state) ?? (itemDelivery(state) ? ITEM_DELIVERY : null)) : null;
        if (missing) {
          if (publishTask) markStageTask(state, publishTask, "skipped", missing);
          emit(state, { type: "delivery_skipped", role: roleId, reason: missing });
          state.publishIndex = (state.publishIndex ?? 0) + 1;
          save(state);
          continue;
        }
        const res = await roleTurn(state, team, plan, {
          role,
          cwd: state.integrationDir,
          label: `entrega-${roleId}`,
          feedback: state.feedback[roleId],
          buildPrompt: (feedback, askable) =>
            publishPrompt({
              run: state,
              role,
              cwd: state.integrationDir,
              feedback,
              outcomes: outcomesFor(team, roleId),
              askable,
              tasks: Object.values(state.tasks),
              verify: team.verify ? { command: team.verify.command, ok: state.verify?.ok ?? null } : null,
              report: state.report ?? null,
              deliverables: state.deliverables ?? [],
              task: publishTask ? { id: publishTask, text: stageTaskText(state, roleId, publishTask) } : null,
              // La pausa antes de este rol ya la aprobó la persona: que no vuelva a preguntar (el lanzador de una release
              // pedía "aprobación explícita" para mergear después de que la persona había aprobado en la app)
              approvedAfter: plan.publish.slice(0, state.publishIndex ?? 0).filter((r) => team.gates.some((g) => g.after === r) && state.approvedGates.includes(r)).at(-1) ?? null,
            }),
        });
        if (!res.ok) {
          if (publishTask) markStageTask(state, publishTask, "blocked", res.error);
          return stop(state, res.budget ? "stopped" : "failed", `${roleId}: ${res.error}`);
        }
        if (res.result === RESULT_BLOCKED) {
          if (publishTask) markStageTask(state, publishTask, "blocked", firstLine(tail(res.text)));
          return stop(state, "blocked", `${roleId} quedó bloqueado:\n${tail(res.text)}`);
        }
        for (const value of parseDeliverables(res.text)) {
          state.deliverables ??= [];
          if (!state.deliverables.some((d) => d.value === value)) {
            state.deliverables.push({ role: roleId, value, at: new Date().toISOString() });
            emit(state, { type: "deliverable", role: roleId, value });
          }
        }
        // Pidió cambios (ej. la revisión del pull request): el trabajo vuelve a quien corresponde, se verifica de
        // nuevo y la entrega se repite desde el principio (se actualiza lo publicado y se vuelve a revisar)
        const back = res.result && res.result !== RESULT_OK ? team.flow.find((e) => e.from === roleId && e.when === res.result && e.to !== roleId) : null;
        if (back && plan.byId.has(back.to)) {
          state.deliveryReturns = (state.deliveryReturns ?? 0) + 1;
          state.deliveryHistory = [...(state.deliveryHistory ?? []), { round: state.deliveryReturns, from: roleId, request: said(cleanText(res.text)) }];
          const max = team.limits.maxAttemptsPerTask;
          if (state.deliveryReturns > max) {
            // Antes de trabar la entrega: una vuelta más con la herramienta más capaz del que corrige y, si igual
            // sigue pidiendo cambios, decide el líder técnico si lo pendiente es imprescindible o queda como mejora
            if (!state.deliveryEscalated) {
              state.deliveryEscalated = true;
              const strong = strongerRole(state, team, plan.byId.get(back.to));
              if (strong) emit(state, { type: "escalated", role: back.to, task: null, from: plan.byId.get(back.to).tool, to: strong.tool, reason: `${roleId} siguió pidiendo cambios ${max} veces` });
            } else {
              const decision = await deliveryDecision(state, team, plan, roleId, back.to);
              if (decision?.accept) {
                if (publishTask) {
                  boardTry(() => board.appendNotes(publishTask, `Decisión de ${decision.by}: se entrega así; lo pendiente queda como mejora.\n${decision.text.slice(0, 1500)}`));
                  markStageTask(state, publishTask, "done");
                }
                delete state.feedback[roleId];
                state.publishIndex = (state.publishIndex ?? 0) + 1;
                save(state);
                writeReport(state, team);
                continue;
              }
              writeReport(state, team);
              return stop(
                state,
                "blocked",
                `${roleId} sigue pidiendo cambios después de ${state.deliveryReturns - 1} corrección(es)` +
                  (decision ? ` y ${decision.by} decidió que lo pendiente es imprescindible:\n${decision.text.slice(0, 1500)}` : `:\n${tail(res.text)}`),
              );
            }
          }
          const fixer = state.deliveryEscalated ? (strongerRole(state, team, plan.byId.get(back.to)) ?? plan.byId.get(back.to)) : plan.byId.get(back.to);
          emit(state, { type: "handoff", task: null, from: roleId, to: fixer.id, when: res.result, attempt: state.deliveryReturns, text: tail(res.text) });
          const fix = await roleTurn(state, team, plan, {
            role: fixer,
            cwd: state.integrationDir,
            label: `entrega-correccion-${fixer.id}`,
            feedback: [],
            buildPrompt: (feedback, askable) =>
              deliveryFixPrompt({ run: state, role: fixer, cwd: state.integrationDir, from: roleId, text: res.text, attempt: state.deliveryReturns, feedback, outcomes: [], askable }),
          });
          if (!fix.ok) return stop(state, fix.budget ? "stopped" : "failed", `${fixer.id}: ${fix.error}`);
          if (fix.result === RESULT_BLOCKED) return stop(state, "blocked", `${fixer.id} no pudo aplicar los cambios que pidió ${roleId}:\n${tail(fix.text)}`);
          W(state).save(state.integrationDir, `${fixer.id}: cambios pedidos por ${roleId}`);
          // Lo que respondió quien corrigió: al volver a entregar se contesta en cada hilo de la revisión
          state.deliveryHistory.at(-1).reply = said(cleanText(fix.text));
          state.deliveryHistory.at(-1).by = fixer.id;
          delete state.feedback[roleId];
          if (state.verify) state.verify.final = false;
          state.publishIndex = 0;
          // Lo publicado cambió: las aprobaciones de la entrega se vuelven a pedir
          state.approvedGates = state.approvedGates.filter((g) => !plan.publish.includes(g));
          save(state);
          continue delivery;
        }
        if (publishTask) {
          markStageTask(state, publishTask, "done");
          emit(state, { type: "close_task_done", role: roleId, task: publishTask });
          finishOtherStageTasks(state, roleId, publishTask);
        }
        delete state.feedback[roleId];
        state.publishIndex = (state.publishIndex ?? 0) + 1;
        save(state);
        writeReport(state, team);
        // Pausa entre roles de entrega (gates: after: <rol>), ej. antes de mergear y etiquetar una release: la persona
        // revisa lo publicado y aprueba el paso que no se deshace fácil
        if (state.publishIndex < plan.publish.length && needsGate(team, state, roleId)) {
          return waitGate(state, roleId, `${roleId} terminó. Revisá lo que publicó y aprobá para seguir con ${plan.publish[state.publishIndex]}.`);
        }
      }
      break;
    }
    if (plan.taskRole && newBoardTasks(state, plan, team).length) {
      redoAfterTasks(state);
      emit(state, { type: "run_status", status: "running", reason: "hay tareas nuevas (correcciones de una revisión): se hacen y se vuelve a cerrar y entregar" });
      return advance(state);
    }
    return stop(state, "done", state.deliverables?.length ? `Listo. Entregado: ${state.deliverables.map((d) => d.value).join(" · ")}` : "Listo. Revisá lo que entregó el equipo (pestaña Cambios).");
  }

  /**
   * Corre la verificación; si falla, la repite una vez: si pasa, hay tests inestables (dependen del tiempo, del orden…).
   * Se anotan para el informe y se sigue: el código no tiene un error, el test sí.
   */
  async function verifyWithRetry(state, team, taskId) {
    const res = await verifyOnce(state, team, taskId);
    if (res.v.ok) saveRegenerated(state, team, res.before);
    return res;
  }

  /**
   * La verificación puede regenerar archivos que están en el repositorio (un openapi.json, un lockfile, código
   * generado). Si quedan sin guardar, el próximo merge falla ("would be overwritten"). Se guardan los que cambió ella
   * (no los que ya estaban cambiados antes).
   */
  function saveRegenerated(state, team, before) {
    try {
      const prev = new Set(before ?? []);
      const changed = W(state).dirty(state.integrationDir).filter((f) => !prev.has(f));
      if (changed.length) state.regenerated = [...new Set([...(state.regenerated ?? []), ...changed])];
      if (changed.length && W(state).saveFiles(state.integrationDir, changed, `Archivos que regeneró la verificación (${team.verify.command})`)) {
        log(`✓ se guardaron ${changed.length} archivo(s) que regeneró la verificación: ${changed.join(", ")}`);
        emit(state, { type: "regenerated_saved", files: changed, command: team.verify.command });
      }
    } catch (err) {
      log(`! no se pudieron guardar los archivos que regeneró la verificación: ${err.message}`);
    }
  }

  /**
   * **La verificación del proyecto corre apenas quien hizo la tarea la entrega**, antes de pasársela a quien prueba o
   * revisa: se junta el trabajo con lo ya integrado, se verifica y se deshace (la integración de verdad es al final,
   * con todo aprobado). Si falla, la tarea vuelve a quien la hizo con el error, sin que nadie más gaste un paso. Antes
   * corría recién al final: en Aurora el dev y el tester usaban una herramienta que en esa PC no podía arrancar las
   * pruebas, el dev entregaba sin haberlas corrido y el tester lo devolvía (22 de sus 26 devoluciones lo decían).
   * Devuelve null si no se pudo probar (no se pudo juntar: eso se resuelve al integrar) o el resultado, con `clean` si
   * la verificación no regeneró archivos.
   */
  async function trialVerify(state, team, task) {
    return withIntegrationLock(async () => {
      const sha = W(state).head(task.dir);
      const base = W(state).head(state.integrationDir);
      // Hecha directo en la carpeta del proyecto: ya está ahí, se verifica tal cual
      if (task.dir === state.integrationDir) {
        const { v } = await verifyWithRetry(state, team, task.id);
        return { v, sha, base, clean: false };
      }
      const merged = W(state).merge(state.integrationDir, task.branch, `Prueba de ${task.id} ${task.title}`, { regenerable: state.regenerated ?? [] });
      if (!merged.ok) return null;
      const joined = W(state).head(state.integrationDir);
      let v;
      try {
        ({ v } = await verifyWithRetry(state, team, task.id));
      } finally {
        const clean = W(state).head(state.integrationDir) === joined;
        W(state).resetTo(state.integrationDir, base, { keepLocal: state.integrationDir === projectRoot });
        prepareWorktree(state, state.integrationDir, state.branch, state.baseBranch);
        if (v) v.clean = clean;
      }
      return { v, sha, base, clean: v.clean === true };
    });
  }

  async function verifyOnce(state, team, taskId) {
    let before = [];
    try {
      before = W(state).dirty(state.integrationDir);
    } catch {
      /* sin git */
    }
    const once = async () => {
      emit(state, { type: "verify_started", task: taskId, command: team.verify.command });
      const v = await runVerify(state.integrationDir, team.verify.command, { timeoutMin: team.verify.timeoutMin });
      emit(state, { type: "verify", task: taskId, ok: v.ok, command: team.verify.command, output: v.output, durationMs: v.durationMs });
      return v;
    };
    const first = await once();
    if (first.ok || first.timedOut) return { v: first, before };
    const again = await once();
    if (!again.ok) return { v: again, before };
    const flaky = failingTests(first.output);
    state.flakyTests = [...new Set([...(state.flakyTests ?? []), ...(flaky.length ? flaky : ["(sin identificar)"])])];
    save(state);
    log(`⚠ la verificación falló y pasó al repetirla: tests inestables ${flaky.join(", ") || "(sin identificar)"}`);
    return { v: again, flaky, before };
  }

  /** Especificaciones en borrador escritas durante la corrida → aprobadas (al aprobar un paso de planificación). */
  function approveRunSpecs(state) {
    const key = state.gate?.key ?? "";
    if (key === "final" || key.startsWith("tasks:")) return [];
    try {
      const ids = listSpecs(state.integrationDir)
        .filter((sp) => sp.status === "borrador" && sp.updatedAt && sp.updatedAt >= state.createdAt)
        .map((sp) => sp.id);
      for (const id of ids) setSpecStatus(state.integrationDir, id, "aprobada");
      return ids;
    } catch {
      return [];
    }
  }

  /** Operación del tablero que no debe frenar el cierre (el trabajo del rol vale igual). */
  function boardTry(fn, fallback = null) {
    try {
      return fn();
    } catch {
      return fallback;
    }
  }

  /**
   * Tarea del tablero de un rol de cierre (DevOps, documentador…): la que creó el tech lead con `role:<rol>`;
   * si no la creó, la crea el orquestador, para que todo el trabajo se vea en el tablero. La pasa a In Progress.
   */
  /**
   * Tarea del tablero de un rol de cierre o de entrega: la que creó el tech lead (role:<rol>) o, si no la creó, una
   * nueva. Así cada paso de cierre y de entrega queda en el tablero, y si se traba, la tarea queda bloqueada.
   */
  function ensureCloseTask(state, role, stage = "close") {
    state.closeTasks ??= {};
    let id = state.closeTasks[role.id];
    if (!id) {
      const label = `role:${role.id}`;
      const found = boardTry(() => board.listRunTasks(state.id), []).find((t) => t.labels?.includes(label) && !state.tasks[t.id]);
      const title = found?.title ?? `${stage === "publish" ? "Entrega" : "Cierre"}: ${role.description || role.id}`;
      id =
        found?.id ??
        boardTry(() =>
          board.createTask({
            title,
            description:
              stage === "publish"
                ? `Paso de entrega de ${role.id} de la corrida ${state.id}, con todo terminado y verificado ` +
                  "(publicar o enviar el resultado, según el equipo). Alcance: lo que piden sus skills y reglas."
                : `Paso de cierre de ${role.id} sobre el resultado integrado de la corrida ${state.id}. ` +
                  "Alcance: lo que piden sus skills y reglas para la entrega.",
            labels: [runLabel(state.id), label],
            acceptance:
              stage === "publish"
                ? ["Entregables del rol publicados (link o ruta en la respuesta)", "Sin modificar archivos del proyecto"]
                : ["Entregables del rol completos según sus skills y reglas", "La verificación del proyecto sigue pasando"],
            dependsOn: Object.keys(state.tasks),
          }),
        );
      if (!id) return null;
      state.closeTasks[role.id] = id;
      setCloseInfo(state, id, { role: role.id, title });
      emit(state, { type: "close_task", role: role.id, task: id, created: !found });
      save(state);
    }
    // Corridas anteriores a esto (o retomadas): el título sale del tablero
    if (!state.closeTaskInfo?.[id] || state.closeTaskInfo[id].title === id) {
      const t = boardTry(() => board.listRunTasks(state.id), []).find((x) => x.id === id);
      setCloseInfo(state, id, { role: role.id, title: t?.title ?? id });
    }
    boardTry(() => board.setStatus(id, "doing"));
    setCloseInfo(state, id, { role: role.id, status: "running", reason: undefined });
    save(state);
    return id;
  }

  /** Tarea de cierre o entrega terminada o trabada: en el tablero (nota) y en el panel. */
  function markStageTask(state, id, status, reason = null) {
    if (status === "skipped") {
      boardTry(() => board.appendNotes(id, `No aplica: ${firstLine(String(reason ?? ""))}`));
      boardTry(() => board.setStatus(id, "done"));
      setCloseInfo(state, id, { status: "done", reason: `no aplica: ${firstLine(String(reason ?? ""))}` });
    } else if (status === "blocked") {
      boardTry(() => board.appendNotes(id, `BLOQUEADO: ${firstLine(String(reason ?? "sin detalle"))}`));
      setCloseInfo(state, id, { status: "blocked", reason: firstLine(String(reason ?? "sin detalle")) });
    } else {
      boardTry(() => board.appendNotes(id, `Hecho (opensoma run ${state.id}).`));
      boardTry(() => board.setStatus(id, "done"));
      setCloseInfo(state, id, { status: "done", reason: undefined });
    }
    save(state);
  }

  /** Tareas de cierre para el panel: { [id]: { id, role, title, status } } (status como el de las tareas). */
  function setCloseInfo(state, id, patch) {
    state.closeTaskInfo ??= {};
    const prev = state.closeTaskInfo[id] ?? { id, role: patch.role, title: id, status: "pending", attempts: {} };
    state.closeTaskInfo[id] = { ...prev, ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) };
    if (patch.reason === undefined && "reason" in patch) delete state.closeTaskInfo[id].reason;
  }

  /** Las tareas que el tech lead creó para los roles de cierre (role:<rol>): pendientes hasta que llegue su paso. */
  /** Las otras tareas que la planificación le dejó a un agente de Cierre o Entrega (además de la de su paso), sin terminar. */
  function otherStageTasks(state, roleId, main) {
    return boardTry(() => board.listRunTasks(state.id), []).filter((t) => t.id !== main && !state.tasks[t.id] && t.status !== "done" && t.labels?.includes(`role:${roleId}`));
  }

  /** Lo que lee un agente de Cierre o Entrega en su paso: su tarea y, si la planificación le dejó más, todas. */
  function stageTaskText(state, roleId, main) {
    const text = boardTry(() => board.viewTask(main), "");
    const more = otherStageTasks(state, roleId, main);
    if (!more.length) return text;
    return [text, ...more.map((t) => `---\n\nTambién es tuya: ${boardTry(() => board.viewTask(t.id), `${t.id} — ${t.title}`)}`)].join("\n\n");
  }

  /** Con el paso hecho, sus otras tareas también quedan hechas. */
  function finishOtherStageTasks(state, roleId, main) {
    for (const t of otherStageTasks(state, roleId, main)) {
      boardTry(() => board.appendNotes(t.id, `Hecha por ${roleId} junto con ${main} (opensoma run ${state.id}).`));
      boardTry(() => board.setStatus(t.id, "done"));
    }
  }

  function registerCloseTasks(state, closeRoles) {
    if (!closeRoles.length) return;
    state.closeTasks ??= {};
    for (const t of boardTry(() => board.listRunTasks(state.id), [])) {
      const role = closeRoles.find((r) => t.labels?.includes(`role:${r}`));
      if (!role || state.tasks[t.id] || state.closeTasks[role]) continue;
      state.closeTasks[role] = t.id;
      setCloseInfo(state, t.id, { role, title: t.title });
    }
  }

  /** Ruta propia de una tarea de revisión (`ruta:a>b`), validada contra el equipo; null si no tiene o no sirve. */
  function routeOf(t, team) {
    return t.labels?.includes("revision") ? validateRoute(routeFromLabels(t.labels), team) : null;
  }

  function syncTasks(state, plan, team) {
    const deps = new Map();
    const known = new Map();
    // Solo tareas etiquetadas para un rol por tarea del equipo: si un agente crea otras por error, no se cuelan.
    for (const t of board.listRunTasks(state.id)) {
      known.set(t.id, t.status);
      // Pedido de la persona con su ruta (decidida por el despachador o elegida por ella): cualquier rol del equipo
      const route = state.tasks[t.id]?.route ?? routeOf(t, team);
      let role = route ? route[0] : plan.taskRoles.find((r) => t.labels?.includes(`role:${r}`));
      // Corrección de la revisión de una persona para uno del medio de la fila (quien escribió ese archivo): la tarea es
      // de quien arranca la fila (a quien se le devuelve), pero empieza en ese rol. Una tarea común para uno del medio
      // es suya: la hace y sigue la fila desde ahí.
      const startAt = !route && role && plan.chained.has(role) && t.labels?.includes("revision") ? role : null;
      if (startAt) role = plan.taskRole;
      if (!role) continue;
      if (!state.tasks[t.id]) {
        const own = Boolean(state.worktrees);
        state.tasks[t.id] = {
          id: t.id,
          title: t.title,
          role,
          status: "pending",
          branch: own ? `${state.mode === "worktrees" ? state.branch : `${RUN_BRANCH_PREFIX}${state.id}`}-${t.id.toLowerCase()}` : state.branch,
          dir: own ? W(state).cwdIn(join(state.worktrees, t.id.toLowerCase())) : projectRoot,
          attempts: {},
          feedback: {},
          verified: null,
          ...(startAt ? { startAt } : {}),
          ...(route ? { route, ...(t.labels?.includes("ruta-control") ? { routeCheck: true } : {}) } : {}),
          // Pedido de la persona sin ruta todavía: el despachador decide antes de empezar
          ...(!route && t.labels?.includes(DISPATCH_LABEL) ? { dispatch: true } : {}),
          // Tarea que integra una rama (etiqueta integrar:<rama>, ej. el equipo de release juntando PRs)
          ...(integrateRef(t.labels) ? { integrate: integrateRef(t.labels) } : {}),
          // Qué revisores «solo cuando hace falta» la tienen que ver (ver reviewMarks)
          ...(reviewMarks(t.labels) ? { reviewBy: reviewMarks(t.labels) } : {}),
        };
        emit(state, { type: "task", task: t.id, title: t.title, status: "pending", role: startAt ?? role });
      }
      state.tasks[t.id].boardReady = t.isReady !== false;
      state.tasks[t.id].boardStatus = t.status;
      if (Array.isArray(t.dependsOn)) deps.set(t.id, t.dependsOn);
      known.set(t.id, t.status);
    }
    // De qué depende cada tarea **de verdad**: solo de las tareas que esta etapa va a correr. Quien arma el tablero a
    // veces hace depender una tarea de otra que acá no se va a terminar nunca —la de un rol de cierre (DevOps, el
    // documentador), una sin rol, una de otra sesión, un número que no existe—: el tablero la da por «no lista» para
    // siempre y la sesión quedaba frenada con «depende de una tarea que no terminó», sin decir cuál y sin salida
    // (retomar volvía al mismo lugar). Esas dependencias no se esperan; queda avisado una vez.
    for (const [id, list] of deps) {
      const task = state.tasks[id];
      const waiting = list.filter((d) => state.tasks[d] && state.tasks[d].status !== "done");
      const ignored = list.filter((d) => !state.tasks[d] && known.get(d) !== "done");
      task.waitingFor = waiting;
      task.boardReady = waiting.length === 0;
      if (ignored.length && task.ignoredDeps?.join() !== ignored.join()) {
        task.ignoredDeps = ignored;
        emit(state, { type: "task_deps_ignored", task: id, deps: ignored, reason: "no son tareas de esta etapa" });
      }
    }
    // Las que un agente pidió esperar mientras trabajaba (ver pauseTask): no están en el tablero, pero se esperan igual
    for (const task of Object.values(state.tasks)) {
      if (task.status !== "pending" || !task.waitsOn?.length) continue;
      const waiting = task.waitsOn.filter((d) => state.tasks[d] && state.tasks[d].status !== "done");
      if (!waiting.length) continue;
      task.waitingFor = [...new Set([...(task.waitingFor ?? []), ...waiting])];
      task.boardReady = false;
    }
    save(state);
  }

  function resumeAfterWait(state, plan, task) {
    task.syncPending = false;
    const roleId = task.resumeAt ?? task.role ?? plan.taskRole;
    const owner = task.role ?? plan.taskRole;
    const waited = task.waitsOn ?? [];
    const pending = waited.filter((id) => state.tasks[id] && state.tasks[id].status !== "done");
    const sync = syncTask(state, task);
    const parts = [
      pending.length
        ? `Pausé tu tarea esperando a ${waited.join(", ")}, pero ${pending.join(", ")} no pudo terminar. Seguí con lo que hay: hacé lo que se puede y dejá lo demás anotado como pendiente (no se lo preguntes a la persona).`
        : `Pausé tu tarea hasta que terminara ${waited.join(", ")}. Ya terminó y junté su trabajo en tu carpeta.`,
    ];
    if (!sync.ok) parts.push(`No pude juntar lo integrado en tu carpeta (${firstLine(sync.detail)}): seguí con lo que hay.`);
    else if (sync.files.length) {
      if (roleId === owner) task.mergeConflict = sync.files;
      parts.push(`Quedaron conflictos marcados (<<<<<<< ======= >>>>>>>) en:\n${sync.files.map((f) => `- ${f}`).join("\n")}\n\nResolvelos combinando las dos versiones, sin perder lo de ninguna.`);
    }
    if (task.pausedNote) parts.push(`Lo que habías dicho al pausar:\n\n${task.pausedNote}`);
    parts.push("Seguí desde donde la dejaste.");
    task.feedback[roleId] = [...(task.feedback[roleId] ?? []), { from: "opensoma (la tarea que esperabas)", text: parts.join("\n\n") }];
    task.waitsOn = [];
    delete task.pausedNote;
    save(state);
    emit(state, { type: "task_resumed", task: task.id, title: task.title, role: roleId, waited, conflicts: sync.files ?? [] });
    note(task.id, `Se retoma: ${waited.join(", ")} ${pending.length ? "no terminó" : "terminó"}${sync.files?.length ? `; conflictos en ${sync.files.join(", ")}` : ""}.`);
  }

  /**
   * **Una tarea espera a otra de la sesión** (el agente dijo `ESPERA: TASK-…`, o lo decidió quien coordina): lo que le
   * falta lo hace esa. Lo hecho ya quedó guardado en su rama; se pausa, se retoma cuando esa termina —con su trabajo ya
   * junto en la carpeta— y sigue el mismo rol desde donde estaba. Nunca se le pregunta a la persona.
   */
  function pauseTask(state, task, roleId, ids, text) {
    task.status = "pending";
    task.waitsOn = [...new Set([...(task.waitsOn ?? []), ...ids])];
    task.waitedOn = [...new Set([...(task.waitedOn ?? []), ...ids])];
    task.waitingFor = ids.filter((id) => state.tasks[id]?.status !== "done");
    task.boardReady = task.waitingFor.length === 0;
    task.resumeAt = roleId;
    task.syncPending = true;
    task.pausedNote = handoff(text);
    save(state);
    emit(state, { type: "task_waiting", task: task.id, title: task.title, role: roleId, waitFor: ids });
    note(task.id, `${roleId} espera a ${ids.join(", ")}: lo que le falta lo hace esa tarea. Se retoma cuando termine.`);
    log(`⏸ ${task.id} espera a ${ids.join(", ")}`);
    try {
      board.setStatus(task.id, "todo");
    } catch {
      /* el tablero es informativo */
    }
  }

  /**
   * Tareas que se esperan entre sí en ronda (A espera a B y B a A): ninguna está lista y no hay nada corriendo ni
   * bloqueado que las vaya a destrabar. Se suelta la primera (por número), que es la que el tablero pensó antes.
   * @returns {boolean}  si soltó alguna
   */
  function releaseDeadlock(state) {
    const all = Object.values(state.tasks);
    if (all.some((t) => t.status === "running" || t.status === "blocked")) return false; // (las prestadas cuentan como en curso)
    const stuck = all.filter((t) => t.status === "pending" && !t.boardReady);
    if (!stuck.length) return false;
    const first = stuck.sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))[0];
    first.boardReady = true;
    emit(state, { type: "task_deps_ignored", task: first.id, deps: first.waitingFor ?? [], reason: "las tareas se esperaban entre sí" });
    first.waitingFor = [];
    save(state);
    return true;
  }

  /** Tareas del tablero de esta corrida para un rol por tarea que el motor todavía no tomó (ej. correcciones de una revisión). */
  function newBoardTasks(state, plan, team) {
    return boardTry(() => board.listRunTasks(state.id), []).filter(
      (t) =>
        !state.tasks[t.id] &&
        t.status !== "done" &&
        (plan.taskRoles.some((r) => t.labels?.includes(`role:${r}`)) ||
          (t.labels?.includes("revision") && (Boolean(routeOf(t, team)) || [...plan.pipeline].some((r) => t.labels?.includes(`role:${r}`))))),
    );
  }

  /**
   * A quién le devuelve el trabajo un rol del cierre que pidió cambios: el camino escrito para ese resultado; con
   * varios posibles, el que nombra en `PARA:`; si no nombra ninguno, quien hace las tareas (o el primero que haya).
   * null si no pidió cambios o no hay a quién.
   */
  function closeBack(team, plan, roleId, res) {
    if (!res.result || res.result === RESULT_OK) return null;
    const targets = closeReturnTargets(team, roleId);
    const written = team.flow.filter((e) => e.from === roleId && e.when === res.result && targets.includes(e.to)).map((e) => e.to);
    const can = written.length ? written : res.result === RETURN_TO_OWNER && !team.flow.some((e) => e.from === roleId && e.when) ? targets : [];
    if (!can.length) return null;
    const want = parseQuestion(res.text).to;
    return can.includes(want) ? want : can.includes(plan.taskRole) ? plan.taskRole : can[0];
  }

  /** Con trabajo nuevo o rehecho: el cierre, la verificación final y la entrega se hacen de nuevo sobre todo. */
  function redoAfterTasks(state) {
    state.closeIndex = 0;
    state.publishIndex = 0;
    state.deliveryReturns = 0;
    state.closeReturns = {};
    state.closeEscalated = {};
    state.report = null;
    state.approvedGates = state.approvedGates.filter((g) => !g.startsWith("tasks:") && g !== "final");
    if (state.verify) state.verify = null;
    save(state);
  }

  function readyTasks(state) {
    return Object.values(state.tasks).filter((t) => t.status === "pending" && t.boardReady);
  }

  async function runTaskPipeline(state, team, plan, task) {
    try {
      await taskPipeline(state, team, plan, task);
    } catch (err) {
      // Un error en una tarea (git, tablero…) la bloquea; no tumba la corrida entera.
      blockTask(state, task, `error interno: ${err.message}`);
    }
  }

  async function taskPipeline(state, team, plan, task) {
    task.status = "running";
    save(state);
    emit(state, { type: "task", task: task.id, title: task.title, status: "running" });
    // Trabajo de opensoma sin agente (puede tardar): el panel lo muestra para que no parezca que nadie trabaja
    emit(state, { type: "task_phase", task: task.id, phase: "preparando" });
    prepareWorktree(state, task.dir, task.branch, state.branch);
    // Punto de partida de la tarea: sus cambios son los commits desde acá (para el reviewer y el panel)
    task.startSha = task.startSha ?? W(state).head(task.dir);
    save(state);
    // Vuelve de esperar a otra tarea: se trae lo integrado (su trabajo) y el rol que esperaba sigue desde donde estaba
    if (task.syncPending) resumeAfterWait(state, plan, task);
    // Tarea que integra una rama: el merge lo hace opensoma y al rol le quedan los conflictos marcados, si los hay. Así
    // ningún agente mergea ni commitea con git (los pasos lo tienen prohibido: opensoma guarda todo al terminar).
    if (task.integrate && !task.integrated) {
      const owner = task.role ?? plan.taskRole;
      W(state).fetch(task.dir);
      const ref = task.integrate;
      const sync = W(state).mergeForResolution(task.dir, ref, `Merge ${ref} (${task.id})`, { regenerable: state.regenerated ?? [] });
      task.integrated = true;
      if (!sync.ok && !sync.conflicts?.length) return blockTask(state, task, `no se pudo integrar ${ref}:\n${tail(sync.detail)}`);
      const files = sync.ok ? [] : sync.conflicts;
      // Sin conflictos lo integrado ya está commiteado: los cambios de la tarea empiezan después (el diff de la rama
      // entera, que puede ser enorme, no le sirve a quien revisa)
      if (!files.length) task.startSha = W(state).head(task.dir);
      task.mergeConflict = files.length ? files : null;
      task.feedback[owner] = [
        {
          from: task.helped ? `la ayuda de ${task.helped.floor ?? "otra oficina"} (${task.helped.id})` : `integración de \`${ref}\``,
          text: task.helped
            ? `Esta tarea la hizo ${task.helped.floor ?? "otra oficina"} del proyecto, partiendo de la rama de esta sesión, y la junté en tu carpeta` +
              (files.length ? ` con conflictos marcados (<<<<<<< ======= >>>>>>>) en:\n${files.map((f) => `- ${f}`).join("\n")}\n\nResolvelos combinando las dos versiones, sin perder lo de ninguna.` : " sin conflictos.") +
              `${task.helped.note ? `\n\nLo que dejó dicho: ${task.helped.note}` : ""}\n\nComprobá que cumpla la tarea y que la verificación del proyecto pase; completá lo que falte. No uses git: opensoma guarda al terminar.`
            : files.length
            ? `Integré \`${ref}\` en la rama de la sesión y quedaron conflictos marcados (<<<<<<< ======= >>>>>>>) en:\n` +
              `${files.map((f) => `- ${f}`).join("\n")}\n\nResolvelos combinando las dos versiones, sin perder lo de ninguna. Que no quede ` +
              "ningún marcador y que la verificación del proyecto pase. No uses git para terminar el merge: opensoma lo cierra al guardar."
            : `Integré \`${ref}\` en la rama de la sesión sin conflictos. Comprobá que todo siga funcionando junto (la verificación del proyecto).`,
        },
      ];
      save(state);
      emit(state, { type: "branch_integrated", task: task.id, ref, conflicts: files });
      note(task.id, `Se integró ${ref}${files.length ? ` con conflictos en ${files.join(", ")}` : " sin conflictos"}.`);
    }
    try {
      board.setStatus(task.id, "doing");
    } catch (err) {
      log(`! no se pudo actualizar ${task.id} en el tablero: ${err.message}`);
    }
    // Pedido de la persona: el despachador decide qué roles intervienen (si no puede, recorrido completo)
    if (task.dispatch && !task.route) await dispatchTask(state, team, task);
    if (state.status !== "running") return;

    for (;;) {
      // Recorrido de la tarea por los roles: el del equipo o, en un pedido de la persona, su ruta
      const route = task.route ?? null;
      const inPath = (id) => (route ? route.includes(id) : plan.pipeline.has(id));
      const owner = task.role ?? plan.taskRole;
      const visited = new Set();
      // Una tarea para un rol del medio de la fila empieza ahí (y sigue el flujo desde ese rol)
      let current = route ? route[0] : task.startAt && plan.pipeline.has(task.startAt) ? task.startAt : owner;
      // Volvió de esperar a otra tarea: sigue el rol que esperaba (no se rehace lo anterior de la fila)
      if (task.resumeAt) {
        if (inPath(task.resumeAt) || task.resumeAt === owner) current = task.resumeAt;
        delete task.resumeAt;
      }
      // **Una devolución no repite todo el recorrido.** Por qué un rol no revisa (de nuevo) esta tarea, o null si le
      // toca. (1) Ya la había aprobado y lo que cambió después es chico: lo mira quien lo pidió, no todos de cero. En
      // Aurora el 59 % del consumo de una sesión fue después de una devolución: el revisor de código devolvía TASK-12,
      // el dev la corregía y el tester —que ya la había aprobado— la probaba entera otra vez (9 millones de tokens) y
      // abría otra vuelta. La verificación del proyecto corre igual al integrar. (2) Es un revisor «solo cuando hace
      // falta» y quien planificó no marcó esta tarea para él (en Aurora, seguridad revisó las 26 tareas y devolvió 3).
      const skips = (id) => {
        if (!route && plan.byId.get(id)?.whenNeeded && task.reviewBy && !task.reviewBy.includes(id)) {
          return `${id} no revisa esta tarea: quien planificó no la marcó para él`;
        }
        const sha = id !== owner ? task.approved?.[id] : null;
        if (!sha) return null;
        // Lo que cambió desde que la aprobó, sin los archivos que escribe un programa (los que regenera la
        // verificación y los de versiones exactas de las dependencias): esos no los revisa nadie a mano
        const regenerated = new Set(state.regenerated ?? []);
        const touched = [...changedByFile(W(state).diffSince(task.dir, sha))].filter(([f]) => !regenerated.has(f) && !writtenByAProgram(f));
        const n = touched.reduce((a, [, lines]) => a + lines, 0);
        if (n <= SMALL_FIX_LINES) return `${id} ya la había aprobado y lo que cambió después es chico (${n} línea(s)): no la revisa de nuevo`;
        // Más grande, pero **todo en los archivos que nombró quien la devolvió**: lo mira quien lo pidió, que es quien
        // sabe qué pidió. Si el arreglo tocó algo que nadie pidió, ahí sí lo ven de nuevo los que ya habían aprobado.
        const asked = (task.reviews ?? []).filter((h) => h.to === owner && h.from !== id).at(-1);
        if (asked && n <= ASKED_FIX_LINES && touched.every(([f]) => f && namesFile(asked.request, f))) {
          return `${id} ya la había aprobado y lo que cambió después (${n} línea(s)) está todo en los archivos que pidió corregir ${asked.from}: no la revisa de nuevo`;
        }
        // La vuelve a ver, pero **solo lo que cambió desde que la aprobó** (el resto ya lo dio por bueno)
        task.recheck = { ...(task.recheck ?? {}), [id]: sha };
        delete task.approved[id];
        return null;
      };
      // El siguiente del recorrido (revisar, probar…), nunca de vuelta a quien la hizo, salteando a los que no les toca
      const advance = (from) => {
        const seen = new Set([from]);
        let next = from;
        for (;;) {
          const at = next;
          next = route ? (route[route.indexOf(at) + 1] ?? null) : (team.flow.find((e) => e.from === at && inPath(e.to) && !e.when && e.to !== owner)?.to ?? null);
          if (!next || seen.has(next)) return null;
          seen.add(next);
          const why = skips(next);
          if (!why) return next;
          note(task.id, `${why}.`);
          log(`↷ ${task.id}: ${why}`);
        }
      };
      // La verificación falló apenas la entregó quien la hizo (ver trialVerify): vuelve a él sin integrar nada
      let earlyFail = null;
      while (current) {
        visited.add(current);
        const role = escalatedRole(state, team, plan, task, current);
        const res = await roleTurn(state, team, plan, {
          role,
          cwd: task.dir,
          taskId: task.id,
          label: `${task.id.toLowerCase()}-${current}`,
          feedback: task.feedback[current],
          buildPrompt: (feedback, askable) => {
            const changes = W(state).diffSince(task.dir, task.dir === projectRoot ? task.startSha : state.branch);
            // Quien devolvió la tarea y la vuelve a ver recibe **solo lo que cambió desde su devolución** (también si
            // escribe, como el tester): el resto ya lo vio
            const returned = task.verifySince?.[current];
            // …y quien ya la había aprobado y la vuelve a ver, solo lo que cambió desde su aprobación
            const since = returned ?? task.recheck?.[current];
            const fix = since ? W(state).diffSince(task.dir, since) : "";
            return taskPrompt({
              run: state,
              cwd: task.dir,
              role,
              task,
              taskText: safeView(task.id),
              diff: fix.trim() ? fix : role.access === "read-only" ? changes : "",
              diffSinceReturn: Boolean(fix.trim()) && Boolean(returned),
              diffSinceApproval: Boolean(fix.trim()) && !returned,
              // Quien prueba o revisa sabe que la verificación del proyecto ya pasó sobre este mismo trabajo
              verified: current !== owner && task.trial?.ok === true && task.trial.sha === W(state).head(task.dir),
              // Qué toca lo que ya cambió la tarea (quién lo usa, qué pruebas): para no explorar el proyecto buscándolo
              impact: impactOf(task.dir, changes),
              feedback,
              outcomes: taskOutcomes(team, task, current),
              askable,
              verify: team.verify?.command ?? null,
            });
          },
        });
        if (!res.ok) {
          if (res.budget) return stop(state, "stopped", res.error);
          // (roleTurn ya le preguntó a la persona; llega acá solo si la sesión se detuvo mientras esperaba)
          return blockTask(state, task, `${current} falló: ${res.error}`);
        }
        delete task.feedback[current];
        if (task.verifySince) delete task.verifySince[current];
        if (task.recheck) delete task.recheck[current];
        // Conflicto al integrar que el dev resolvió juntando las dos versiones, sin tocar nada más: lo de cada lado ya
        // pasó por el tester y el revisor, así que no se repite el recorrido (la verificación del proyecto igual corre
        // al integrar). Sin verificación, solo con archivos de texto; con cualquier duda, recorrido completo.
        let combined = null;
        if (task.mergeConflict && current === owner) {
          const files = task.mergeConflict;
          delete task.mergeConflict;
          if (res.result === RESULT_OK && (team.verify || files.every((f) => TEXT_DOC.test(f))) && W(state).onlyCombined(task.dir, files)) combined = files;
        }
        if (role.access === "write") W(state).save(task.dir, `${current}: ${task.id} ${task.title}`);
        // Quien había devuelto la tarea la vuelve a ver con su pedido y la respuesta de este rol:
        // verifica eso en vez de revisar todo de cero (evita vueltas por pedidos nuevos)
        for (const [rev, pv] of Object.entries(task.pendingVerify ?? {})) {
          if (pv.to !== current) continue;
          const last = (task.reviews ?? []).filter((h) => h.from === rev && h.to === current).at(-1);
          if (last) last.reply = said(cleanText(res.text));
          task.feedback[rev] = [
            {
              from: `tu devolución anterior (ronda ${pv.round}) y la respuesta de ${current}`,
              text:
                `En la ronda ${pv.round} pediste:\n\n${last?.request ?? "(sin detalle)"}\n\n` +
                `Respuesta de ${current}:\n\n${cleanText(res.text)}\n\n` +
                (pv.decision ? `Decisión ${pv.decider ?? "del líder técnico"} (manda sobre lo anterior):\n\n${pv.decision}\n\n` : "") +
                "Verificá que esos puntos estén resueltos, o que la explicación sea razonable. No agregues pedidos nuevos, " +
                "salvo un bug grave o un criterio de aceptación sin cumplir: las mejoras opcionales van como sugerencias y no bloquean.",
            },
          ];
          if (pv.sha) task.verifySince = { ...(task.verifySince ?? {}), [rev]: pv.sha };
          delete task.pendingVerify[rev];
        }
        note(task.id, `${current}: ${res.result}. ${summary(res.text)}`);

        if (res.result === RESULT_WAIT && res.waitFor?.length) return pauseTask(state, task, current, res.waitFor, res.text);
        if (res.result === RESULT_BLOCKED) return blockTask(state, task, `${current}: ${tail(res.text)}`);

        const out = team.flow.filter((e) => e.from === current && inPath(e.to));
        // Una devolución vuelve a quien hizo la tarea (con varios devs, el reviewer tiene un camino a cada uno)
        const loops = out.filter((e) => e.when && e.when === res.result);
        // Sin camino explícito, una devolución va al dev que hizo la tarea (ver outcomesFor)
        if (!loops.length && res.result === RETURN_TO_OWNER && current !== owner) loops.push({ from: current, to: owner, when: RETURN_TO_OWNER });
        let loop = loops.find((e) => e.to === owner) ?? loops.find((e) => visited.has(e.to)) ?? loops[0];
        // **A la persona se le pregunta una sola vez por lo mismo.** Si ya decidieron el líder técnico y la persona,
        // hubo una vuelta con cada decisión y el que revisa sigue devolviendo, la tarea sigue su recorrido con lo
        // pendiente anotado (ni la persona ni el que revisa arreglan el trabajo de otro). Pasó en Aurora: el revisor
        // de código le devolvía la tarea al dev, se le preguntaba a la persona, contestaba, y a la vuelta siguiente
        // se le preguntaba lo mismo, sin fin.
        if (loop && task.personDecided?.[`${current}>${loop.to}`]) {
          const pending = said(cleanText(res.text));
          task.reviews = task.reviews ?? [];
          task.reviews.push({ round: (task.returns?.[`${current}>${loop.to}`] ?? 0) + 1, from: current, to: loop.to, request: pending, pending: true });
          note(task.id, `${current} sigue sin aprobar después de la decisión del líder técnico y de la persona: la tarea sigue, con esto pendiente.

${pending}`);
          emit(state, { type: "run_status", status: "running", reason: `${task.id}: ${current} y ${loop.to} siguen sin acuerdo después de tu decisión: la tarea sigue con lo pendiente anotado` });
          log(`↷ ${task.id}: ${current} → ${loop.to} sin acuerdo después de la decisión de la persona → sigue, con lo pendiente anotado`);
          delete task.pendingVerify?.[current];
          save(state);
          res.result = RESULT_OK;
          loop = null;
        }
        if (loop) {
          const max = team.limits.maxAttemptsPerTask;
          // Las vueltas se cuentan **por cada par** (quién devuelve → a quién): en una cadena tester → revisor →
          // seguridad, cada uno tiene las suyas. Antes se contaban todas juntas contra quien hizo la tarea: en
          // Aurora el tester devolvió tres veces, decidió el líder técnico, y la **primera** devolución del revisor
          // de código ya fue a la persona («le devolvió la tarea 3 veces y no se ponen de acuerdo»).
          const pair = `${current}>${loop.to}`;
          task.returns = { ...(task.returns ?? {}), [pair]: (task.returns?.[pair] ?? 0) + 1 };
          task.attempts[loop.to] = (task.attempts[loop.to] ?? 0) + 1;
          task.reviews = task.reviews ?? [];
          task.reviews.push({ round: task.returns[pair], from: current, to: loop.to, request: said(cleanText(res.text)) });
          let decision = null;
          let decider = "del líder técnico";
          if (task.returns[pair] >= max) {
            // Sin acuerdo después de todas las vueltas: decide el líder técnico, y queda una última vuelta con esa decisión
            decision = task.arbitratedBy?.[pair] ? null : await arbitrate(state, team, plan, task, current, loop.to);
            // Sin líder técnico (o ya decidió una vez): decide la persona, en vez de trabar la tarea
            if (!decision) {
              const got = await personUnblocks(state, team, {
                role: plan.byId.get(current),
                taskId: task.id,
                label: `${task.id.toLowerCase()}-${current}-vueltas`,
                why: `${task.id}: ${current} le devolvió la tarea a ${loop.to} ${max} veces y no se ponen de acuerdo. Decidí vos cómo sigue:`,
                detail: `Lo que pide ${current}:\n${said(cleanText(res.text), 6000)}`,
              });
              if (!got) return blockTask(state, task, `se alcanzó el máximo de ${max} vueltas ${current} → ${loop.to}`);
              decision = got.answer;
              decider = "de la persona";
              task.personDecided = { ...(task.personDecided ?? {}), [pair]: true };
            }
            task.arbitrated = true;
            task.arbitratedBy = { ...(task.arbitratedBy ?? {}), [pair]: true };
            task.returns[pair] = max - 1;
          }
          const round = task.returns[pair];
          if (round >= max - 1) escalate(state, team, plan, task, loop.to, `${current} le devolvió la tarea ${round} veces`);
          const earlier = task.reviews.filter((h) => h.from === current && h.to === loop.to).slice(0, -1);
          task.feedback[loop.to] = [
            {
              from: current,
              text:
                (decision
                  ? `Decisión ${decider} después de ${max} vueltas (manda sobre lo que pida ${current}):\n\n${decision}\n\n---\n\n`
                  : `Devolución ${round} de ${max - 1}${round >= max - 1 ? " — es la última: si quedan diferencias, decide el líder técnico" : ""}.\n\n`) +
                (earlier.length
                  ? `Lo que ya te había pedido antes:\n${earlier.map((h) => `- Ronda ${h.round}: ${returnGist(h.request, 600).replace(/\n+/g, " ")}`).join("\n")}\n\n`
                  : "") +
                `Pedido de ahora:\n\n${cleanText(res.text)}\n\n` +
                "Resolvé cada punto. Si no estás de acuerdo con alguno, explicá por qué al final, en una sección " +
                "\"Puntos que no cambié y por qué\": el revisor la va a ver.",
            },
          ];
          // (sha: cómo estaba la tarea cuando la devolvió, para mostrarle después solo lo que cambió)
          task.pendingVerify = { ...(task.pendingVerify ?? {}), [current]: { round, to: loop.to, decision, decider, sha: W(state).head(task.dir) } };
          if (task.approved) delete task.approved[current];
          save(state);
          emit(state, {
            type: "handoff",
            task: task.id,
            from: current,
            to: loop.to,
            when: loop.when,
            attempt: task.attempts[loop.to],
            text: String(res.text).replace(/RESULTADO:.*$/im, "").trim().slice(0, 1500),
          });
          current = loop.to;
          continue;
        }
        if (res.result !== RESULT_OK) {
          // Respuesta que no está entre las posibles: se le pregunta una vez más antes de trabar la tarea
          const key = `formato:${current}`;
          task.attempts[key] = (task.attempts[key] ?? 0) + 1;
          if (task.attempts[key] > 1) {
            return blockTask(state, task, `${current} respondió "${res.result}" y no hay un camino para ese resultado`);
          }
          const valid = [RESULT_OK, ...taskOutcomes(team, task, current), RESULT_BLOCKED];
          task.feedback[current] = [
            {
              from: "opensoma",
              text:
                `Tu paso terminó con "RESULTADO: ${res.result}", que no es una respuesta válida. ` +
                `Revisá lo que hiciste y terminá con una línea sola, sin nada después: ${valid.map((v) => `\`RESULTADO: ${v}\``).join(", ")}.`,
            },
          ];
          save(state);
          continue;
        }
        if (combined) {
          emit(state, { type: "merge_combined", task: task.id, role: current, files: combined });
          note(task.id, `${current} resolvió el conflicto en ${combined.join(", ")} juntando las dos versiones: va directo a integrarse, sin repetir el recorrido.`);
          save(state);
          break;
        }
        // Quien hizo la tarea la entregó: la verificación del proyecto corre ahora, antes de que la vea nadie más
        if (current === owner && team.verify && role.access === "write" && task.trial?.sha !== W(state).head(task.dir)) {
          const trial = await trialVerify(state, team, task);
          if (state.status !== "running") return;
          if (trial) {
            task.trial = { sha: trial.sha, base: trial.base, ok: trial.v.ok, clean: trial.clean };
            save(state);
            if (!trial.v.ok) {
              earlyFail = trial.v;
              break;
            }
            note(task.id, `La verificación del proyecto pasó sobre lo que entregó ${current}: sigue el recorrido.`);
          }
        }
        // Quien recibió el trabajo de otro y lo dio por bueno: queda anotado cómo estaba la tarea cuando la aprobó
        if (current !== owner) {
          task.approved = { ...(task.approved ?? {}), [current]: W(state).head(task.dir) };
          save(state);
        }
        current = advance(current);
        if (!route) continue;
        // Ruta decidida por la IA: con el trabajo hecho, se comprueba (una vez) si hace falta sumar a alguien
        if (!current && task.routeCheck) {
          task.routeCheck = false;
          save(state);
          const extra = await checkRoute(state, team, task);
          if (state.status !== "running") return;
          if (extra.length) {
            route.push(...extra);
            current = extra[0];
          }
        }
      }

      // Integración + verificación (de a una tarea por vez)
      const integ = earlyFail ? { verifyFailed: earlyFail } : await withIntegrationLock(async () => {
        const before = W(state).head(state.integrationDir);
        // Si la tarea se hizo directo en el proyecto no hay nada que mergear
        if (task.dir !== state.integrationDir) {
          emit(state, { type: "task_phase", task: task.id, phase: "integrando" });
          const regenerable = { regenerable: state.regenerated ?? [] };
          let merged = W(state).merge(state.integrationDir, task.branch, `Merge ${task.id} ${task.title}`, regenerable);
          // No es un conflicto entre tareas: la carpeta donde se integra tiene cambios sin guardar que el merge pisaría
          // (por ejemplo, archivos que regeneró la verificación). Se guardan (nada se pierde) y se vuelve a intentar.
          if (!merged.ok && merged.blockers?.length) {
            // Solo finales de línea (mismo contenido): se restauran; lo que tiene cambios de verdad se guarda
            const restored = W(state).restoreUnchanged(state.integrationDir, merged.blockers);
            const rest = merged.blockers.filter((f) => !restored.includes(f));
            const saved = rest.length ? W(state).saveFiles(state.integrationDir, rest, `Guardar cambios sin commitear antes de integrar ${task.id}`) : false;
            const fixed = restored.length > 0 || saved;
            emit(state, { type: "integration_unblocked", task: task.id, files: merged.blockers, saved, restored });
            note(task.id, `Antes de integrar había cambios sin guardar en ${merged.blockers.join(", ")}: ${fixed ? "se resolvió y se reintentó" : "no se pudo resolver"}.`);
            log(`⚠ ${task.id}: cambios sin guardar en la integración (${merged.blockers.join(", ")})${fixed ? " → resuelto, se reintenta" : ""}`);
            if (fixed) merged = W(state).merge(state.integrationDir, task.branch, `Merge ${task.id} ${task.title}`, regenerable);
          }
          if (merged.autoResolved?.length) {
            emit(state, { type: "integration_autoresolved", task: task.id, files: merged.autoResolved });
            note(task.id, `Conflicto solo en archivos que regenera la verificación (${merged.autoResolved.join(", ")}): se resolvió solo y la verificación los vuelve a generar.`);
          }
          if (!merged.ok && merged.blockers?.length) return { stuck: merged };
          if (!merged.ok) return { conflict: merged.detail };
        }
        if (!team.verify) return { ok: true };
        // Ya se verificó este mismo trabajo sobre esto mismo (nadie tocó la tarea ni integró nada desde entonces): no
        // se corre dos veces
        if (task.trial?.ok && task.trial.sha === W(state).head(task.dir) && (task.dir === state.integrationDir || (task.trial.clean && task.trial.base === before))) {
          log(`✓ ${task.id}: la verificación ya había pasado sobre este mismo trabajo`);
          return { ok: true, verified: true };
        }
        const { v } = await verifyWithRetry(state, team, task.id);
        if (v.ok) return { ok: true, verified: true };
        // Si vino de una copia aparte se deshace la integración; si se hizo en el proyecto, el dev lo corrige ahí
        if (task.dir !== state.integrationDir) {
          W(state).resetTo(state.integrationDir, before, { keepLocal: state.integrationDir === projectRoot });
          prepareWorktree(state, state.integrationDir, state.branch, state.baseBranch);
        }
        return { verifyFailed: v };
      });

      if (integ.stuck) {
        // El dev no lo puede resolver (no está en su copia): se explica qué hay que hacer
        const files = integ.stuck.blockers.map((f) => `  ${f}`).join("\n");
        return blockTask(
          state,
          task,
          `no se pudo integrar: en la carpeta del proyecto hay cambios sin guardar que el merge pisaría:\n${files}\n` +
            "No es un problema de la tarea. Guardá o descartá esos cambios (git commit / git restore) y retomá la sesión.",
        );
      }
      if (integ.conflict) {
        // Como en un equipo humano: el dev trae lo que ya integraron los demás y resuelve el conflicto
        const key = `merge:${owner}`;
        task.attempts[key] = (task.attempts[key] ?? 0) + 1;
        if (task.attempts[key] >= team.limits.maxAttemptsPerTask) {
          if (!escalate(state, team, plan, task, owner, "no pudo resolver los conflictos al integrar")) {
            return blockTask(state, task, `sigue habiendo conflictos al integrar después de ${task.attempts[key]} intentos:\n${tail(integ.conflict)}`);
          }
          task.attempts[key] = team.limits.maxAttemptsPerTask - 1;
        }
        const sync = W(state).mergeForResolution(task.dir, state.branch, `Merge de lo integrado en ${task.id}`, { regenerable: state.regenerated ?? [] });
        if (!sync.ok && !sync.conflicts.length) {
          return blockTask(state, task, `no se pudo traer lo integrado a la tarea:\n${tail(sync.detail)}`);
        }
        const files = sync.ok ? [] : sync.conflicts;
        task.mergeConflict = files.length ? files : null;
        task.feedback[owner] = [
          {
            from: "integración (conflicto con lo que ya integró el equipo)",
            text: files.length
              ? `Otra tarea ya integró cambios en los mismos archivos que tocaste. Traje lo integrado a tu copia y quedaron ` +
                `conflictos marcados (<<<<<<< ======= >>>>>>>) en:\n${files.map((f) => `- ${f}`).join("\n")}\n\n` +
                "Resolvelos combinando las dos versiones: conservá lo que hicieron los demás y lo tuyo, sin perder funcionalidad de ninguno. " +
                "Que no quede ningún marcador, que compile y que pasen los tests."
              : "Traje a tu copia lo que ya integró el equipo. Revisá que tu tarea siga funcionando con eso, que compile y que pasen los tests.",
          },
        ];
        save(state);
        emit(state, { type: "handoff", task: task.id, from: "integración", to: owner, when: "conflicto", attempt: task.attempts[key], text: files.join(", ") });
        note(task.id, `Conflicto al integrar (intento ${task.attempts[key]}): ${files.join(", ") || "sin archivos en conflicto"}. Vuelve a ${owner}.`);
        continue;
      }
      if (integ.verifyFailed) {
        const key = `verify:${owner}`;
        task.attempts[key] = (task.attempts[key] ?? 0) + 1;
        if (task.attempts[key] >= team.limits.maxAttemptsPerTask) {
          if (!escalate(state, team, plan, task, owner, "no logró que pase la verificación del proyecto")) {
            return blockTask(state, task, `los tests del proyecto siguen fallando después de ${task.attempts[key]} intentos`);
          }
          task.attempts[key] = team.limits.maxAttemptsPerTask - 1;
        }
        if (task.dir !== state.integrationDir) {
          // Traer lo que otros ya integraron, para reproducir el fallo en el worktree de la tarea
          const sync = W(state).mergeForResolution(task.dir, state.branch, `Actualizar ${task.id} con lo integrado`, { regenerable: state.regenerated ?? [] });
          if (!sync.ok && !sync.conflicts.length) {
            return blockTask(state, task, `no se pudo actualizar la tarea con lo integrado:\n${tail(sync.detail)}`);
          }
          if (!sync.ok) {
            integ.verifyFailed.output += `\n\nAdemás, al traer lo integrado quedaron conflictos marcados en: ${sync.conflicts.join(", ")}. Resolvelos.`;
          }
        }
        task.feedback[owner] = [
          {
            from: "verificación del proyecto",
            text:
              `Después de tu tarea, \`${team.verify.command}\` falla. Corregilo (te dejo las líneas con errores y el final):\n\n` +
              "```\n" + testExcerpt(integ.verifyFailed.output) + "\n```",
          },
        ];
        save(state);
        emit(state, { type: "handoff", task: task.id, from: "verificación", to: owner, when: "tests_fallan", attempt: task.attempts[key], text: tail(integ.verifyFailed.output) });
        note(task.id, `Los tests del proyecto fallaron al integrar (intento ${task.attempts[key]}). Vuelve a ${owner}.`);
        continue;
      }

      task.status = "done";
      task.verified = integ.verified ?? null;
      task.endSha = W(state).head(task.dir);
      // Copia temporal de un dev en paralelo: ya está integrada en el proyecto, se borra
      if (state.mode !== "worktrees" && task.dir !== projectRoot) {
        W(state).removeCopy(W(state).rootOf(task.dir), task.branch);
      }
      save(state);
      emit(state, { type: "task", task: task.id, title: task.title, status: "done" });
      try {
        board.setStatus(task.id, "done");
      } catch {
        /* el tablero es informativo */
      }
      log(`✓ ${task.id} integrada${integ.verified ? " y verificada" : ""}`);
      return;
    }
  }

  /**
   * Arbitraje: el rol que planificó las tareas (tech lead) decide qué falta para cerrar una tarea en la que
   * dev y revisor no se ponen de acuerdo. Devuelve la decisión (texto) o null si no hay quién decida.
   */
  /**
   * El mismo rol con la herramienta más capaz de su cadena (Claude Code > Codex > Cursor > Copilot > OpenCode > Kiro),
   * entre las instaladas y con sesión. null si ya usa la más capaz. Solo de su cadena: sus agentes ya están generados.
   */
  function strongerRole(state, team, role) {
    if (!role) return null;
    const avail = toolsAvailable();
    const noSession = state.noSession ?? {};
    const chain = toolChain(team, role).filter((t) => (avail === null || avail[t]) && !noSession[t] && !isLocalModel(t));
    const rank = (t) => (STRENGTH.includes(t) ? STRENGTH.indexOf(t) : STRENGTH.length);
    const best = [...chain].sort((a, b) => rank(a) - rank(b))[0];
    if (!best || best === role.tool || rank(best) >= rank(role.tool)) return null;
    // strengthened: el paso no lo vuelve a la herramienta del equipo (ver step)
    return { ...role, tool: best, model: null, fallback: toolChain(team, role).filter((t) => t !== best), strengthened: true };
  }

  /** Marca que, en esta tarea, ese rol sigue con su herramienta más capaz. Devuelve false si no hay a cuál escalar. */
  function escalate(state, team, plan, task, roleId, reason) {
    task.escalated ??= {};
    if (task.escalated[roleId]) return false;
    const base = plan.byId.get(roleId) ?? null;
    const strong = strongerRole(state, team, base);
    if (!strong) return false;
    task.escalated[roleId] = strong.tool;
    emit(state, { type: "escalated", role: roleId, task: task.id, from: base.tool, to: strong.tool, reason });
    note(task.id, `${roleId} ${reason}: sigue con ${strong.tool} (más capaz) en vez de ${base.tool}.`);
    log(`↑ ${task.id}: ${roleId} ${reason} → sigue con ${strong.tool}`);
    save(state);
    return true;
  }

  function escalatedRole(state, team, plan, task, roleId) {
    const base = plan.byId.get(roleId);
    if (!task.escalated?.[roleId]) return base;
    return strongerRole(state, team, base) ?? base;
  }

  /**
   * El revisor de la entrega siguió pidiendo cambios aunque se corrigió varias veces (y una con la herramienta más
   * capaz): decide el líder técnico si lo pendiente es imprescindible o se entrega así.
   * @returns {Promise<{ accept: boolean, by: string, text: string }|null>}
   */
  async function deliveryDecision(state, team, plan, reviewer, fixer, { history = state.deliveryHistory ?? [], returns = state.deliveryReturns, where = "la entrega", label = "entrega-decision" } = {}) {
    const arbiterId = plan.taskProducer ?? plan.runLevel.at(-1) ?? null;
    const arbiter = arbiterId ? plan.byId.get(arbiterId) : null;
    if (!arbiter) return null;
    emit(state, { type: "question", from: "opensoma", to: arbiterId, task: null, text: `${reviewer} sigue pidiendo cambios en ${where} después de ${returns - 1} correcciones de ${fixer}: ¿se entrega así o falta algo imprescindible?` });
    const res = await stepWithRetries(
      state,
      {
        role: arbiter,
        cwd: state.integrationDir,
        access: "read-only",
        label: `${label}-${arbiterId}`,
        prompt: deliveryArbitrationPrompt({ run: state, arbiter, reviewer, fixer, history, cwd: state.integrationDir, where }),
      },
      team.limits.maxAttemptsPerTask,
    );
    if (!res.ok) return null;
    const text = cleanText(res.text);
    const accept = parseResult(res.text, ["ok", "changes_requested"]) !== "changes_requested";
    emit(state, { type: "answer", from: arbiterId, to: fixer, task: null, text: text.slice(0, 2000) });
    return { accept, by: arbiterId, text };
  }

  /**
   * A qué tareas puede esperar un paso: las de la sesión que no terminaron (y que no esperó ya). Si lo que pidió ya
   * terminó, su trabajo se junta en la carpeta de la tarea ahora mismo y el paso sigue.
   * @returns {{ wait: string[], note: string }}
   */
  function waitTargets(state, taskId, ids) {
    const task = taskId ? state.tasks[taskId] : null;
    if (!task) return { wait: [], note: "Este paso no es de una tarea: no hay a quién esperar. Resolvelo con el equipo o decidilo vos." };
    const waited = new Set(task.waitedOn ?? []);
    const known = ids.filter((id) => id !== taskId && state.tasks[id]);
    // **No se puede esperar a una tarea que espera a esta** (directo o a través de otras): ninguna de las dos
    // arrancaría nunca. En Aurora la tarea del esqueleto del proyecto terminó lo suyo y pidió esperar a la del
    // catálogo, que dependía de ella: quedó en pausa con todas las demás atrás, hasta que no quedó nada corriendo.
    const needsMe = (id, seen = new Set()) => {
      if (seen.has(id)) return false;
      seen.add(id);
      const t = state.tasks[id];
      const deps = [...(t?.waitingFor ?? []), ...(t?.waitsOn ?? [])];
      return deps.includes(taskId) || deps.some((d) => needsMe(d, seen));
    };
    const circular = known.filter((id) => state.tasks[id].status !== "done" && needsMe(id));
    if (circular.length) {
      return {
        wait: [],
        note:
          `No podés esperar a ${circular.join(", ")}: ${circular.length > 1 ? "esas tareas esperan" : "esa tarea espera"} a que termine la tuya (${taskId}), ` +
          "así que ninguna arrancaría. Tu tarea va primero: terminá lo que le toca con lo que hay y entregala. Lo que le toca " +
          `a ${circular.join(", ")} lo hace ${circular.length > 1 ? "cada una" : "esa tarea"} después, sobre tu trabajo: no lo hagas vos ni lo esperes; ` +
          "si algo de lo tuyo recién se va a poder comprobar entonces, dejalo anotado.",
      };
    }
    const wait = known.filter((id) => state.tasks[id].status !== "done" && !waited.has(id));
    if (wait.length) return { wait, note: "" };
    if (!known.length) {
      return { wait: [], note: `No hay ${ids.length ? ids.join(", ") : "ninguna tarea indicada"} en esta sesión (las que hay: ${Object.keys(state.tasks).filter((id) => id !== taskId).join(", ") || "ninguna más"}). Si lo que falta no lo hace ninguna, decidilo vos o hacé lo que se puede y dejá lo demás anotado.` };
    }
    // Lo que esperaba ya terminó: se trae lo integrado a su carpeta y sigue
    const sync = syncTask(state, task);
    return {
      wait: [],
      note:
        `${known.join(", ")} ya ${known.length > 1 ? "terminaron" : "terminó"}` +
        (sync.ok
          ? `: junté lo integrado en tu carpeta${sync.files.length ? `, con conflictos marcados (<<<<<<< ======= >>>>>>>) en ${sync.files.join(", ")}: resolvelos combinando las dos versiones` : ""}. Seguí con eso.`
          : `, pero no pude juntar su trabajo en tu carpeta (${firstLine(sync.detail)}). Hacé lo que se puede y dejá lo demás anotado.`),
    };
  }

  /** Trae a la carpeta de una tarea lo que ya integró la sesión (lo de las tareas terminadas). */
  function syncTask(state, task) {
    if (!task.dir || task.dir === state.integrationDir) return { ok: true, files: [] };
    const sync = W(state).mergeForResolution(task.dir, state.branch, `Traer lo integrado a ${task.id}`, { regenerable: state.regenerated ?? [] });
    if (!sync.ok && !sync.conflicts?.length) return { ok: false, files: [], detail: sync.detail };
    return { ok: true, files: sync.ok ? [] : sync.conflicts };
  }

  /**
   * **Antes de la persona, decide el equipo.** Un agente se trabó: quien coordina (el que arma las tareas o el último
   * de planificación) decide si sigue (una decisión técnica, hacer lo que se puede), si espera a otra tarea o si de
   * verdad hace falta la persona (y qué tiene que hacer, en palabras simples). Sin coordinador, si el trabado es él o
   * si ya decidió varias veces en este paso, null: le toca a la persona como antes.
   * @returns {Promise<null | { kind: "wait", wait: string[] } | { kind: "continue", help: { from: string, text: string } } | { kind: "person", detail: string }>}
   */
  async function teamTriage(state, team, plan, { role, taskId, cwd, blocker }) {
    const leadId = plan.taskProducer ?? plan.runLevel.at(-1) ?? null;
    const lead = leadId ? plan.byId.get(leadId) : null;
    if (!lead || leadId === role.id) return null;
    const key = `${taskId ?? "sesion"}:${role.id}`;
    state.triages = state.triages ?? {};
    if ((state.triages[key] ?? 0) >= MAX_TRIAGES) return null;
    state.triages[key] = (state.triages[key] ?? 0) + 1;
    save(state);
    const task = taskId ? state.tasks[taskId] : null;
    emit(state, { type: "question", from: role.id, to: leadId, task: taskId ?? null, text: `No puedo avanzar: ¿cómo sigo?\n\n${String(blocker).slice(0, 1800)}` });
    const res = await stepWithRetries(
      state,
      {
        role: lead,
        cwd,
        taskId,
        access: "read-only",
        label: `${(taskId ?? "sesion").toLowerCase()}-${role.id}-coordina-${leadId}`,
        prompt: triagePrompt({ run: state, lead, role, task, taskText: task ? safeView(task.id) : null, blocker, cwd }),
      },
      team.limits.maxAttemptsPerTask,
    );
    if (!res.ok) return null;
    const d = parseTriage(res.text);
    emit(state, { type: "answer", from: leadId, to: role.id, task: taskId ?? null, text: cleanText(res.text).slice(0, 2000) });
    if (taskId) note(taskId, `${role.id} se trabó; decidió ${leadId}: ${d.kind ?? "sin decisión"}. ${d.detail.slice(0, 400)}`);
    if (d.kind === "wait" && taskId) {
      const w = waitTargets(state, taskId, d.wait);
      if (w.wait.length) return { kind: "wait", wait: w.wait };
      return { kind: "continue", help: { from: `${leadId} (coordina el equipo)`, text: `${d.detail}\n\n${w.note}`.trim() } };
    }
    if (d.kind === "continue" || d.kind === "wait") {
      return { kind: "continue", help: { from: `${leadId} (coordina el equipo)`, text: `Lo que te frenaba:\n${blocker}\n\nCómo seguís (lo decidió ${leadId}):\n${d.detail || "Decidilo vos con lo que sabés y seguí."}` } };
    }
    if (d.kind === "person") return { kind: "person", detail: d.detail };
    return null;
  }

  async function arbitrate(state, team, plan, task, reviewer, owner) {
    const arbiterId = plan.taskProducer ?? plan.runLevel.at(-1) ?? null;
    const arbiter = arbiterId ? plan.byId.get(arbiterId) : null;
    if (!arbiter) return null;
    emit(state, { type: "question", from: "opensoma", to: arbiterId, task: task.id, text: `${reviewer} y ${owner} no se ponen de acuerdo en ${task.id}: ¿qué hace falta para cerrarla?` });
    const res = await stepWithRetries(
      state,
      {
        role: arbiter,
        cwd: task.dir,
        taskId: task.id,
        access: "read-only",
        label: `${task.id.toLowerCase()}-decision-${arbiterId}`,
        prompt: arbitrationPrompt({
          run: state,
          arbiter,
          task,
          taskText: safeView(task.id),
          reviewer,
          owner,
          history: (task.reviews ?? []).filter((h) => h.from === reviewer && h.to === owner),
          changes: taskChanges(state, task.id),
          cwd: task.dir,
        }),
      },
      team.limits.maxAttemptsPerTask,
    );
    if (!res.ok) return null;
    const decision = cleanText(res.text);
    emit(state, { type: "answer", from: arbiterId, to: owner, task: task.id, text: decision.slice(0, 2000) });
    note(task.id, `Decisión de ${arbiterId} (dev y revisor sin acuerdo): ${decision.slice(0, 600)}`);
    return decision || null;
  }

  /** Resultados posibles de un rol dentro de una tarea (en un pedido con ruta: devolver a quien la hizo). */
  function taskOutcomes(team, task, roleId) {
    if (!task.route) {
      // Devolver es para quien recibió el trabajo de otro: el dueño de la tarea no se la devuelve a sí mismo
      const plan = planTeam(team);
      const out = new Set(outcomesFor(team, roleId));
      if (roleId === (task.role ?? plan.taskRole)) out.delete(RETURN_TO_OWNER);
      else if (plan.pipeline.has(roleId)) out.add(RETURN_TO_OWNER);
      return [...out];
    }
    const owner = task.role ?? task.route[0];
    const out = new Set(team.flow.filter((e) => e.from === roleId && e.when && task.route.includes(e.to)).map((e) => e.when));
    if (roleId !== owner) out.add(RETURN_TO_OWNER);
    return [...out];
  }

  /** El despachador como "rol" del paso: la IA por defecto sola (sin agente del equipo), solo lectura. */
  function dispatcherRole(team) {
    const agent = dispatcherAgent(team, preferences());
    if (!agent) return null;
    return { id: "despachador", virtual: true, tool: agent.tool, model: agent.model, fallback: null, mcp: [], access: "read-only", description: "reparte los pedidos de la persona" };
  }

  /**
   * Pedido de la persona: la IA por defecto decide la ruta (qué roles intervienen y en qué orden). Si no responde o
   * la respuesta no sirve, la tarea sigue con el recorrido completo del equipo (nunca queda peor que antes).
   */
  async function dispatchTask(state, team, task) {
    task.dispatch = false;
    const role = dispatcherRole(team);
    let decided = null;
    if (role) {
      emit(state, { type: "dispatch_started", task: task.id });
      const res = await step(state, {
        role,
        cwd: task.dir,
        taskId: task.id,
        access: "read-only",
        label: `${task.id.toLowerCase()}-despacho`,
        prompt: dispatchPrompt({ team, request: safeView(task.id), current: task.startAt ?? task.role, runId: state.id, taskId: task.id }),
      });
      if (res.budget) return stop(state, "stopped", res.error);
      if (res.ok) decided = readDispatch(res.text, team);
    }
    if (!decided) {
      save(state);
      emit(state, { type: "dispatch", task: task.id, route: null, reason: "no se pudo decidir: sigue el recorrido completo del equipo" });
      note(task.id, "Despacho: no se pudo decidir quién lo hace; sigue el recorrido completo del equipo.");
      return;
    }
    task.route = decided.roles;
    task.role = decided.roles[0];
    task.routeReason = decided.reason || null;
    task.routeCheck = true;
    delete task.startAt;
    save(state);
    boardTry(() => {
      board.addLabel(task.id, routeLabel(decided.roles));
      board.removeLabel(task.id, DISPATCH_LABEL);
    });
    emit(state, { type: "dispatch", task: task.id, route: decided.roles, reason: decided.reason });
    note(task.id, `Despacho: ${decided.roles.join(" → ")}${decided.reason ? `. ${decided.reason}` : ""}`);
    log(`↪ ${task.id}: ${decided.roles.join(" → ")}`);
  }

  /** Con el trabajo hecho: ¿alcanzó la ruta corta o hay que sumar roles? (se pregunta a la misma IA). */
  async function checkRoute(state, team, task) {
    const role = dispatcherRole(team);
    if (!role) return [];
    const res = await step(state, {
      role,
      cwd: task.dir,
      taskId: task.id,
      access: "read-only",
      label: `${task.id.toLowerCase()}-despacho-control`,
      prompt: routeCheckPrompt({ team, request: safeView(task.id), route: task.route, changes: taskChanges(state, task.id), runId: state.id, taskId: task.id }),
    });
    if (res.budget) {
      stop(state, "stopped", res.error);
      return [];
    }
    const r = res.ok ? readRouteCheck(res.text, team, task.route) : null;
    if (!r?.add.length) return [];
    const before = routeLabel(task.route);
    boardTry(() => {
      board.removeLabel(task.id, before);
      board.addLabel(task.id, routeLabel([...task.route, ...r.add]));
    });
    emit(state, { type: "dispatch", task: task.id, route: [...task.route, ...r.add], added: r.add, reason: r.reason });
    note(task.id, `Despacho (control): se suma ${r.add.join(", ")}${r.reason ? `. ${r.reason}` : ""}`);
    return r.add;
  }

  /** Cambios que lleva una tarea (para que quien responde una consulta tenga contexto). */
  function taskChanges(state, taskId) {
    const t = taskId ? state.tasks[taskId] : null;
    if (!t?.dir || !existsSync(t.dir)) return "";
    try {
      // Lo commiteado de la tarea + lo que está escribiendo ahora (cambios y archivos nuevos sin commitear):
      // una consulta llega a mitad del paso, antes del commit
      const committed = W(state).diffSince(t.dir, t.dir === projectRoot ? (t.startSha ?? "HEAD") : state.branch);
      const { working, untracked: newFiles } = W(state).pending(t.dir);
      const untracked = newFiles
        .slice(0, 20)
        .map((f) => {
          let body = "";
          try {
            body = readFileSync(join(t.dir, f), "utf8").slice(0, 3000);
          } catch {
            /* binario o borrado */
          }
          return `+++ ${f} (nuevo, sin commitear)\n${body}`;
        })
        .join("\n");
      return [committed, working, untracked].filter((x) => x?.trim()).join("\n");
    } catch {
      return "";
    }
  }

  function blockTask(state, task, reason) {
    task.status = "blocked";
    task.reason = reason;
    save(state);
    emit(state, { type: "task", task: task.id, title: task.title, status: "blocked", reason });
    note(task.id, `BLOQUEADO (opensoma): ${reason}`);
    log(`✗ ${task.id} bloqueada: ${firstLine(reason)}`);
  }

  function note(id, text) {
    try {
      board.appendNotes(id, text);
    } catch {
      /* informativo */
    }
  }

  function safeView(id) {
    try {
      return board.viewTask(id);
    } catch (err) {
      return `${id} (no se pudo leer del tablero: ${err.message})`;
    }
  }

  /** Qué toca el cambio de una tarea (map/impact.mjs). Es una ayuda: si no se puede calcular, el paso sigue sin ella. */
  function impactOf(dir, changes) {
    if (!changes?.trim()) return [];
    try {
      return formatImpact(changeImpact(dir, changes));
    } catch {
      return [];
    }
  }

  function needsGate(team, state, roleId) {
    return team.gates.some((g) => g.after === roleId) && !state.approvedGates.includes(roleId);
  }

  function waitGate(state, key, message) {
    state.status = "waiting_approval";
    state.gate = { key, message, at: new Date().toISOString() };
    save(state);
    emit(state, { type: "gate", key, message });
    log(`⏸ esperando aprobación: ${message}`);
    return state;
  }

  function stop(state, status, reason) {
    // La detuvo la persona (desde la pantalla) mientras esperaba una respuesta: queda detenida, con su motivo
    let disk = null;
    try {
      disk = loadRun(projectRoot, state.id);
    } catch {
      /* sin estado guardado todavía */
    }
    if (disk?.status === "stopped" && status !== "done") {
      state.status = "stopped";
      state.reason = disk.reason;
      state.gate = null;
      save(state);
      return state;
    }
    state.status = status;
    state.reason = reason;
    save(state);
    emit(state, { type: "run_status", status, reason, totalCostUsd: state.costUsd });
    log(`${status === "done" ? "■" : "✗"} ${status}: ${firstLine(reason)}`);
    return state;
  }

  /** Informe de entrega: qué se pidió, qué se hizo, cómo se verificó y cómo seguir. */
  function writeReport(state, team) {
    const tasks = Object.values(state.tasks);
    const done = tasks.filter((t) => t.status === "done");
    const blocked = tasks.filter((t) => t.status === "blocked");
    const loops = tasks.reduce((n, t) => n + Object.entries(t.attempts ?? {}).filter(([k]) => !k.startsWith("verify:")).reduce((a, [, v]) => a + v, 0), 0);
    const verifyFails = tasks.reduce((n, t) => n + Object.entries(t.attempts ?? {}).filter(([k]) => k.startsWith("verify:")).reduce((a, [, v]) => a + v, 0), 0);
    const minutes = Math.round((Date.now() - Date.parse(state.createdAt)) / 60000);
    const lines = [
      `# Entrega — ${state.team}`,
      "",
      state.branch
        ? `**Corrida:** ${state.id} · **Rama:** \`${state.branch}\` (desde \`${state.baseBranch}\`)`
        : `**Corrida:** ${state.id} · **Carpeta:** con versiones de opensoma (en la sesión → Revisión)`,
      `**Duración:** ${minutes} min · **Pasos de agentes:** ${state.steps.length}`,
      "",
      "## Pedido",
      "",
      state.order.trim(),
      "",
      ...(state.spec?.value ? [`Especificación: ${specInline(state.spec)}`, ""] : []),
      "## Resultado",
      "",
      `- Tareas integradas: **${done.length} de ${tasks.length}**${blocked.length ? ` · bloqueadas: **${blocked.length}**` : ""}`,
      `- Devoluciones del equipo (revisión → corrección): ${loops}`,
      `- Consultas entre agentes: ${state.questions ?? 0}`,
      ...(state.flakyTests?.length
        ? [`- ⚠ Tests inestables (fallaron y pasaron al repetir la verificación; conviene hacerlos determinísticos): ${state.flakyTests.join(", ")}`]
        : []),
      ...(state.finalFixes && state.verify?.ok ? [`- La verificación final falló y el equipo la corrigió (${state.finalFixes} corrección(es))`] : []),
      team.verify
        ? `- Verificación \`${team.verify.command}\`: ${state.verify?.ok ? "**pasa** ✅" : state.verify ? "**falla** ❌" : "sin correr"}${verifyFails ? ` (se corrigieron ${verifyFails} integraciones que rompían los tests)` : ""}`
        : "- Verificación: no configurada (agregá `verify:` en team.yaml para que el equipo pruebe cada integración)",
      "",
      "## Tareas",
      "",
      "| Tarea | Estado | Notas |",
      "|---|---|---|",
      ...tasks.map((t) => {
        const n = Object.entries(t.attempts ?? {}).map(([k, v]) => `${k}: ${v}`).join(", ");
        return `| ${t.id} — ${t.title.replace(/\|/g, "/")} | ${t.skipped ? "salteada" : t.status === "done" ? "integrada" : t.status} | ${(t.reason ?? n ?? "").replace(/\|/g, "/").replace(/\n/g, " ").slice(0, 200)} |`;
      }),
      "",
      ...(state.verify && !state.verify.ok ? ["## Salida de la verificación", "", "```", state.verify.output, "```", ""] : []),
      ...(state.deliverables?.length ? ["## Entregables", "", ...state.deliverables.map((d) => `- ${d.value} (${d.role})`), ""] : []),
      ...skillUsageMarkdown(skillUsage(state.steps, assignedSkills(projectRoot, team))),
      "## Cómo seguir",
      "",
      ...W(state).nextSteps(state),
      "",
    ];
    const p = join(runsDir(projectRoot), state.id, "ENTREGA.md");
    writeFileSync(p, lines.join("\n"));
    state.report = p;
    save(state);
    emit(state, { type: "report", path: p });
  }

  /**
   * Un error inesperado (git, tablero, disco…) nunca deja la corrida colgada como "trabajando":
   * queda "failed" con el motivo y se puede retomar.
   */
  async function guarded(state) {
    // Qué proceso trabaja la corrida: si muere, se sabe que está colgada y se puede retomar
    state.pid = process.pid;
    save(state);
    const stopBeat = helpHeartbeat(state);
    try {
      return await advance(state);
    } catch (err) {
      log(`✗ error interno: ${err.message}`);
      for (const t of Object.values(state.tasks)) if (t.status === "running" && !t.lent) t.status = "pending";
      return stop(state, "failed", `Error interno del orquestador: ${firstLine(err.message)}
Retomá la corrida (panel → Retomar) cuando esté resuelto.`);
    } finally {
      stopBeat();
    }
  }

  /** Antes de seguir una corrida en modo proyecto: volver a su rama si el usuario se cambió de rama. */
  function onRunBranch(state) {
    if (state.mode !== "project" || !state.branch || state.branch === state.baseBranch) return;
    W(state).ensureOn(state.branch);
  }

  return {
    async start(order, opts) {
      return guarded(newRun(order, opts));
    },
    async resume(id) {
      assertNoOtherActiveRun(projectRoot, id, "retomar esta");
      const state = loadRun(projectRoot, id);
      // Corridas guardadas con otra forma de la misma ruta (ej. C:/x en vez de C:\x)
      const same = (d) => (d && resolve(d) === projectRoot ? projectRoot : d);
      state.integrationDir = same(state.integrationDir);
      for (const t of Object.values(state.tasks ?? {})) t.dir = same(t.dir);
      onRunBranch(state);
      if (state.status === "running" && isAlive(state.pid)) {
        throw new Error(`La corrida ${id} ya está trabajando (proceso ${state.pid}). No hace falta retomarla.`);
      }
      const unfinished = Object.values(state.tasks).filter((t) => t.status !== "done");
      const team = loadRunTeam(projectRoot, state);
      const plan = planTeam(team);
      const added = plan.taskRole ? newBoardTasks(state, plan, team).length : 0;
      // Una corrida vieja pudo terminar "done" con tareas sin hacer, o le pidieron cambios después: también se retoma
      const resumable =
        ["failed", "stopped", "blocked"].includes(state.status) ||
        (state.status === "done" && (unfinished.length || added)) ||
        (state.status === "running" && !isAlive(state.pid));
      if (resumable) {
        const redoClose = unfinished.length > 0 || added > 0;
        state.status = "running";
        state.reason = null;
        // Al retomar se vuelven a probar las herramientas que habían perdido la sesión (ya se habrá iniciado)
        state.noSession = {};
        for (const t of unfinished) {
          const owner = t.role ?? plan.taskRole;
          if (t.status === "blocked") {
            // Se reintenta con intentos nuevos; el dev sabe por qué se trabó y sigue desde su trabajo anterior
            t.feedback = t.feedback ?? {};
            t.feedback[owner] = [
              ...(t.feedback[owner] ?? []),
              {
                from: "opensoma (corrida retomada)",
                text: `Esta tarea quedó bloqueada antes por:\n${t.reason}\n\nTu trabajo anterior sigue en tu carpeta: continuá desde ahí y resolvé eso.`,
              },
            ];
            t.attempts = {};
            t.reason = null;
          }
          t.status = "pending";
        }
        // El cierre y la entrega se hacen de nuevo sobre el trabajo completo
        if (redoClose) redoAfterTasks(state);
        if (state.verify && !state.verify.ok) state.verify = null;
        save(state);
        emit(state, { type: "run_status", status: "running", reason: "retomada" });
      }
      return guarded(state);
    },
    async approve(id) {
      assertNoOtherActiveRun(projectRoot, id, "aprobar esta");
      const state = loadRun(projectRoot, id);
      onRunBranch(state);
      if (state.status !== "waiting_approval") throw new Error(`La corrida ${id} no está esperando aprobación (${state.status})`);
      state.approvedGates.push(state.gate.key);
      // Aprobar un paso de planificación aprueba las especificaciones que el equipo escribió en esta corrida
      const approvedSpecs = approveRunSpecs(state);
      emit(state, { type: "gate_resolved", key: state.gate.key, decision: "approved", ...(approvedSpecs.length ? { specs: approvedSpecs } : {}) });
      state.gate = null;
      state.status = "running";
      save(state);
      return guarded(state);
    },
    async reject(id, feedback) {
      assertNoOtherActiveRun(projectRoot, id, "rechazar esta");
      const state = loadRun(projectRoot, id);
      onRunBranch(state);
      if (state.status !== "waiting_approval") throw new Error(`La corrida ${id} no está esperando aprobación (${state.status})`);
      const key = state.gate.key;
      if (key === "final" || key.startsWith("tasks:")) {
        throw new Error("En esta aprobación pedí los cambios con una nueva orden (opensoma run) sobre la rama, o corregilos a mano.");
      }
      const plan = planTeam(loadRunTeam(projectRoot, state));
      if (plan.close.includes(key)) state.closeIndex = plan.close.indexOf(key);
      else state.runLevel.index = plan.runLevel.indexOf(key);
      state.approvedGates = state.approvedGates.filter((g) => g !== key);
      state.feedback[key] = [{ from: "humano (tu aprobación)", text: feedback }];
      emit(state, { type: "gate_resolved", key, decision: "rejected", feedback });
      state.gate = null;
      state.status = "running";
      save(state);
      return guarded(state);
    },
  };
}

/** ¿Sigue vivo el proceso que trabajaba la corrida? (sin pid: corrida de antes de este control → no) */
export function isAlive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === "EPERM";
  }
}

function gateMessage(roleId) {
  return `${roleId} terminó su parte. Revisá lo que dejó (pestaña Cambios) y aprobá para que el equipo siga.`;
}

function rewriteJson(path, fn) {
  if (!existsSync(path)) return;
  try {
    const cfg = JSON.parse(readFileSync(path, "utf8"));
    fn(cfg);
    writeFileSync(path, `${JSON.stringify(cfg, null, 2)}\n`);
  } catch {
    /* JSON inválido del usuario: se deja como está */
  }
}

/** Texto de un agente sin la línea de resultado (para pasárselo a otro). */
function cleanText(text) {
  return String(text ?? "").replace(/RESULTADO:.*$/gim, "").trim();
}

function firstLine(text) {
  return String(text ?? "").split(/\r?\n/)[0].slice(0, 120);
}

function tail(text) {
  return String(text ?? "").trim().split(/\r?\n/).slice(-8).join("\n");
}

/**
 * Lo que pide quien devuelve un trabajo, para pasárselo entero a quien lo corrige (sin RESULTADO/PARA). Si es
 * larguísimo, ver `said` en prompts.mjs.
 */
export function returnRequest(text) {
  const out = String(text ?? "")
    .trim()
    .split(/\r?\n/)
    .filter((l) => !/^\s*\**(RESULTADO|PARA):/i.test(l))
    .join("\n")
    .trim();
  return said(out);
}

/** La respuesta final de un rol, para pasársela al siguiente (sin RESULTADO/PARA, con tope). */
function handoff(text) {
  const lines = String(text ?? "")
    .trim()
    .split(/\r?\n/)
    .filter((l) => !/^\s*(RESULTADO|PARA):/i.test(l));
  const out = lines.join("\n").trim();
  return said(out, 6000);
}

/** Archivos creados o cambiados desde que arrancó la sesión, sin lo de opensoma. */
function sessionChanges(ws, state) {
  return ws
    .changedSince(state.integrationDir, state.startSha)
    .filter((f) => !/^\.opensoma\//.test(f));
}

function summary(text) {
  const lines = String(text ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !/^(RESULTADO|PARA):/i.test(l));
  return lines.slice(-3).join(" ").slice(0, 400);
}

/**
 * Eliminar una corrida (sesión): borra su carpeta (.opensoma/runs/<id>: eventos, consultas, chats, informe), sus
 * tareas del tablero y las copias de trabajo aparte (worktrees). La rama con los cambios queda en git, salvo
 * `deleteBranch` (solo ramas de sesiones: feature/<id> u opensoma/<id> las viejas, y las de sus tareas).
 * @returns {{ id: string, tasks: number, branches: string[] }}
 */
export function deleteRun(projectRoot, id, { deleteBranch = false } = {}) {
  const state = loadRun(projectRoot, id);
  if (state.pid && state.pid !== process.pid && isAlive(state.pid) && ["running", "waiting_approval"].includes(state.status)) {
    throw new Error("La sesión está trabajando: detenela antes de eliminarla");
  }
  const kind = chooseKind(projectRoot, state.versioning);
  const branches = [];
  if (deleteBranch && kind === "git" && RUN_BRANCH.test(state.branch ?? "")) {
    if (currentBranch(projectRoot) === state.branch) {
      throw new Error(`Tu proyecto está en la rama ${state.branch}: cambiá a otra rama antes de borrarla`);
    }
  }

  // Copias de trabajo aparte (integración y tareas en paralelo)
  if (state.worktrees && existsSync(state.worktrees)) {
    const ws = createWorkspace(projectRoot, kind);
    for (const d of readdirSync(state.worktrees)) ws.removeCopy(join(state.worktrees, d), null);
    rmSync(state.worktrees, { recursive: true, force: true });
    ws.pruneCopies?.();
  }

  // Tareas del tablero de esta corrida
  const label = runLabel(id);
  const tasks = listBoardTasks(projectRoot).filter((t) => t.labels?.includes(label));
  for (const t of tasks) deleteTask(projectRoot, t.id);

  if (deleteBranch && kind === "git" && RUN_BRANCH.test(state.branch ?? "")) {
    const refs = runGit(projectRoot, ["for-each-ref", "--format=%(refname:short)", `refs/heads/${state.branch}`, `refs/heads/${state.branch}-*`], { allowFail: true });
    for (const b of refs.out.split("\n").filter(Boolean)) {
      if (runGit(projectRoot, ["branch", "-D", b], { allowFail: true }).ok) branches.push(b);
    }
  }

  rmSync(join(runsDir(projectRoot), id), { recursive: true, force: true });
  return { id, tasks: tasks.length, branches };
}

/**
 * Detener una corrida ya: corta el orquestador y los agentes que estén trabajando (todo el árbol de
 * procesos) y la deja "stopped". Lo terminado queda guardado (un commit por paso); el paso en curso se
 * corta y se rehace al retomar. Sirve también para cancelar una corrida que espera aprobación.
 * @returns {Promise<{ id: string, status: string, reason: string }>} el estado final
 */
/** Evento de la sesión desde fuera del orquestador (mismo formato que su emit). */
function appendEvent(state, event) {
  try {
    appendFileSync(join(runsDir(state.projectRoot), state.id, "events.jsonl"), `${JSON.stringify({ at: new Date().toISOString(), ...event })}\n`);
  } catch {
    /* informativo */
  }
}

const PERSON_ACTIONS = ["start", "approve", "reject", "resume", "stop", "guide", "skip", "role", "changes", "answer", "takeover", "return", "delete", "publish", "bring"];
// Un texto chico que viene de un encabezado: sin caracteres de control y con tope
const shortText = (v, max) => {
  const s = String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
  return s || null;
};

/**
 * Quién pide algo, tal como lo arma el panel desde el pedido (`panel/src/lib/who.ts`): por dónde llegó, desde qué
 * celular, con qué cuenta de opensoma y en qué PC. Se guarda lo justo y saneado: viene de encabezados.
 * @param {unknown} by
 * @returns {{ via: "panel"|"celular"|"pc", device: string|null, deviceName: string|null, account: string|null, floor: string|null, fromFloor?: string }}
 *   `via: "pc"`: lo pidió otra PC (de la cuenta o de la organización); `fromFloor`: cuál
 */
export function personBy(by) {
  const b = by && typeof by === "object" ? by : {};
  const fromFloor = b.via === "pc" ? shortText(b.fromFloor, 80) : null;
  return {
    via: b.via === "celular" ? "celular" : b.via === "pc" ? "pc" : "panel",
    ...(fromFloor ? { fromFloor } : {}),
    device: shortText(b.device, 80),
    deviceName: shortText(b.deviceName, 80),
    account: shortText(b.account, 200),
    floor: shortText(b.floor, 80),
  };
}

/**
 * La tarea del tablero del proyecto que trabaja una sesión, tal como la manda el panel al lanzarla: su id, su título y
 * quién la tomó (la PC y la cuenta: con ese nombre se la da por terminada). Saneada: llega por una variable de entorno.
 * @param {unknown} v
 * @returns {{ id: string, title: string|null, by: { account: string|null, floor: string|null }, doneAt: string|null, error: string|null }|null}
 */
/** La ayuda que hace una sesión (la pasa el panel por entorno: OPENSOMA_RUN_HELP), saneada; null si no es una. */
export function cleanHelp(v) {
  if (!v || typeof v !== "object" || !/^A-\d{1,6}$/.test(String(v.id)) || !/^P-\d{1,6}$/.test(String(v.item))) return null;
  const base = String(v.base ?? "");
  if (!/^[\w./-]{1,200}$/.test(base) || base.includes("..") || !/^[0-9a-f]{7,64}$/.test(String(v.sha ?? ""))) return null;
  return {
    id: String(v.id),
    item: String(v.item),
    task: shortText(v.task, 40) ?? "tarea",
    title: shortText(v.title, 200) ?? "",
    text: typeof v.text === "string" ? v.text.slice(0, 8000) : null,
    role: shortText(v.role, 60),
    owner: shortText(v.owner, 80),
    base,
    sha: String(v.sha),
  };
}

export function cleanProjectTask(v) {
  if (!v || typeof v !== "object" || !/^P-\d{1,6}$/.test(String(v.id))) return null;
  // `budgetUsd` y `budgetTokens`: lo que le queda para gastar a esta sesión (el tope del frente o de su PC, menos lo
  // ya gastado), en dólares y en tokens
  const budget = Number(v.budgetUsd);
  const tokens = Number(v.budgetTokens);
  return {
    id: String(v.id),
    title: shortText(v.title, 200),
    by: { account: shortText(v.by?.account, 200), floor: shortText(v.by?.floor, 80) },
    budgetUsd: Number.isFinite(budget) && budget > 0 ? Math.round(budget * 100) / 100 : null,
    budgetTokens: Number.isFinite(tokens) && tokens > 0 ? Math.round(tokens) : null,
    doneAt: null,
    error: null,
  };
}

/**
 * Anota en la sesión cómo salió dar por terminada su tarea del proyecto (lo hace `run/project-task.mjs` al cerrar).
 * @param {{ ok: boolean, error?: string|null }} result
 */
export function noteProjectTask(projectRoot, id, { ok, error = null }) {
  const state = loadRun(projectRoot, id);
  if (!state.projectTask) return;
  state.projectTask.doneAt = ok ? new Date().toISOString() : null;
  state.projectTask.error = ok ? null : shortText(error, 400);
  save(state);
  appendEvent(state, { type: "project_task", task: state.projectTask.id, title: state.projectTask.title, ok, ...(ok ? {} : { error: state.projectTask.error }) });
}

/**
 * Deja en la sesión **quién** hizo algo (aprobó, rechazó, la detuvo, dio una indicación…). Las acciones de la persona
 * llegan por caminos distintos (unas lanzan el ejecutor, otras escriben un archivo): en vez de pasar el autor por todos,
 * el panel lo anota acá al recibir el pedido. Es el primer paso de «un proyecto, varias oficinas»: sin esto, con varias
 * personas y PCs no se sabe quién decidió qué.
 * @param {string} projectRoot
 * @param {string} id  la sesión
 * @param {string} action  una de PERSON_ACTIONS
 * @param {unknown} by  ver `personBy`
 * @param {Record<string, unknown>} [detail]  datos chicos de la acción (la tarea, el rol, la aprobación)
 */
export function recordPersonAction(projectRoot, id, action, by, detail = {}) {
  if (!PERSON_ACTIONS.includes(action)) throw new Error(`Acción desconocida: ${action}`);
  const extra = {};
  for (const k of ["gate", "task", "role", "tool", "step"]) if (detail[k] !== undefined && detail[k] !== null) extra[k] = typeof detail[k] === "number" ? detail[k] : shortText(detail[k], 120);
  appendEvent({ projectRoot, id }, { type: "person_action", action, by: personBy(by), ...extra });
}

/**
 * Deja en una sesión un evento de un **pedido entre oficinas** (`board/requests.mjs`): que se pidió algo a otra
 * oficina, que quedó en espera de un frente, o que llegó la respuesta. La Oficina lo muestra.
 */
export function recordOfficeEvent(projectRoot, id, event) {
  if (!["office_request", "office_waiting", "office_answer"].includes(event?.type)) throw new Error(`Evento desconocido: ${event?.type}`);
  const clean = { type: event.type };
  for (const k of ["request", "from", "to", "front", "role", "task"]) if (event[k] !== undefined && event[k] !== null) clean[k] = shortText(event[k], 200);
  if (event.text) clean.text = String(event.text).slice(0, 600);
  if (event.auto !== undefined) clean.auto = Boolean(event.auto);
  appendEvent({ projectRoot, id }, clean);
}

/** ¿Ese rol tiene un paso en curso? (por los eventos: arrancó y todavía no terminó) */
export function roleWorkingNow(projectRoot, id, roleId) {
  const open = new Set();
  try {
    for (const line of readFileSync(join(runsDir(projectRoot), id, "events.jsonl"), "utf8").split("\n")) {
      if (!line) continue;
      const e = JSON.parse(line);
      if (e.type === "step_started" && e.role === roleId) open.add(e.step);
      else if (e.type === "step_finished" && e.role === roleId) open.delete(e.step);
    }
  } catch {
    /* sin eventos: no está trabajando */
  }
  return open.size > 0;
}

/** Una sesión que no está trabajando ahora (para cambiarle el equipo o volver a correrla). */
function idleRun(projectRoot, id) {
  const state = loadRun(projectRoot, id);
  if ((state.status === "running" && isAlive(state.pid)) || state.status === "waiting_approval") {
    throw new Error("La sesión está trabajando o esperando tu aprobación: detenela antes de cambiarle el equipo");
  }
  return state;
}

/**
 * Cambia la herramienta y el modelo de un rol solo para esta sesión (el team.yaml no se toca). Se usa al retomarla.
 * `tool: null` vuelve a lo que dice el equipo.
 * @param {string} projectRoot
 * @param {string} id
 * @param {string} roleId
 * @param {{ tool: string|null, model?: string|null }} change
 */
export function setRunRoleOverride(projectRoot, id, roleId, { tool, model = null }) {
  const state = loadRun(projectRoot, id);
  // Con la sesión andando se puede, salvo el rol que está trabajando ahora (su paso ya arrancó con la otra)
  if (state.status === "running" && isAlive(state.pid) && roleWorkingNow(projectRoot, id, roleId)) {
    throw new Error(`${roleId} está trabajando ahora: cambialo cuando termine su paso`);
  }
  const team = loadTeam(projectRoot, state.team ?? null);
  const role = team.roles.find((r) => r.id === roleId);
  if (!role) throw new Error(`El equipo de la sesión no tiene el rol ${roleId}`);
  const overrides = { ...(runRoleOverrides(projectRoot, state) ?? {}) };
  if (!tool) delete overrides[roleId];
  else {
    if (!TOOLS.includes(tool) || tool === "ollama") throw new Error(`Herramienta desconocida: ${tool}`);
    const m = String(model ?? "").trim() || null;
    if (m && (m.length > 200 || !/^[\w.:/@+-]+$/.test(m))) throw new Error(`Modelo inválido: ${m}`);
    overrides[roleId] = { tool, model: m };
  }
  // En su propio archivo: el orquestador, si está andando, reescribe el state.json y lo pisaría
  writeFileSync(join(runsDir(projectRoot), id, "roles.json"), `${JSON.stringify(overrides, null, 2)}\n`);
  const now = loadRunTeam(projectRoot, state).roles.find((r) => r.id === roleId);
  // Evento propio, no run_status: el panel toma un run_status como "la sesión cambió de estado" y daría por cortado el
  // paso que está trabajando otro rol
  appendEvent(state, { type: "role_changed", role: roleId, tool: now.tool, model: now.model ?? null, reset: !tool });
  return state;
}

/**
 * Deja la sesión lista para volver a correr desde un rol de planificación (ej. el tech-lead respondió que no había
 * nada pendiente y se le cambió la herramienta). Después se retoma como siempre.
 */
export function prepareRerunFrom(projectRoot, id, roleId) {
  const state = idleRun(projectRoot, id);
  const plan = planTeam(loadRunTeam(projectRoot, state));
  const index = plan.runLevel.indexOf(roleId);
  if (index === -1) throw new Error(`${roleId} no es un rol de planificación: para los demás, retomá la sesión`);
  state.runLevel = { ...(state.runLevel ?? {}), index: Math.min(index, state.runLevel?.index ?? index) };
  // Desde ese rol en adelante se vuelve a hacer todo: sin lo que se le había dicho ni sus aprobaciones
  for (const r of plan.runLevel.slice(index)) delete state.feedback?.[r];
  state.approvedGates = (state.approvedGates ?? []).filter((g) => !plan.runLevel.slice(index).includes(g));
  delete state.nothingPending;
  delete state.nothingUnchecked;
  state.status = "stopped";
  state.reason = `Se vuelve a correr desde ${roleId}`;
  save(state);
  appendEvent(state, { type: "run_status", status: "stopped", reason: state.reason });
  return state;
}

export async function stopRun(projectRoot, id, { by = "vos" } = {}) {
  const state = loadRun(projectRoot, id);
  if (!["running", "waiting_approval"].includes(state.status)) {
    throw new Error(`La corrida ${id} no está trabajando (${state.status})`);
  }
  if (state.pid && state.pid !== process.pid && isAlive(state.pid)) {
    killTree(state.pid);
    for (let i = 0; i < 50 && isAlive(state.pid); i++) await new Promise((r) => setTimeout(r, 100));
  }
  // Se relee: el orquestador pudo guardar algo justo antes de cortarse
  // (si lo último que guardó quedó cortado, vale lo que se leyó antes de cortarlo: detener no puede fallar por eso)
  let fresh = state;
  try {
    fresh = loadRun(projectRoot, id);
  } catch {
    /* queda el estado de antes */
  }
  for (const t of Object.values(fresh.tasks)) if (t.status === "running" && !t.lent) t.status = "pending";
  const when = new Date().toLocaleString("es-AR", { hourCycle: "h23" });
  fresh.status = "stopped";
  fresh.gate = null;
  fresh.reason =
    `La detuviste ${by === "vos" ? "vos" : by} (${when}). Lo terminado quedó guardado; ` +
    "el paso que estaba en curso se cortó y se rehace si retomás.";
  save(fresh);
  try {
    appendFileSync(
      join(runsDir(projectRoot), id, "events.jsonl"),
      `${JSON.stringify({ at: new Date().toISOString(), type: "run_status", status: "stopped", reason: fresh.reason, totalCostUsd: fresh.costUsd })}\n`,
    );
  } catch {
    /* informativo */
  }
  return fresh;
}

/** Corta un proceso y todos sus hijos (los agentes que lanzó). */
/** Tope de tiempo de un paso de ese rol (ver STEP_MINUTES). OPENSOMA_STEP_MS lo pisa (pruebas). */
function stepTimeoutMs(team, role) {
  if (Number(process.env.OPENSOMA_STEP_MS)) return Number(process.env.OPENSOMA_STEP_MS);
  // Trabaja las tareas: su etapa es task o está en el recorrido de las tareas (la etapa se puede deducir del flujo)
  const plan = planTeam(team);
  const works = role.stage === "task" || plan.pipeline.has(role.id) || plan.taskRoles.includes(role.id);
  const minutes = team.limits.stepMinutes ?? (works ? STEP_MINUTES.task : STEP_MINUTES.other);
  return minutes * 60_000;
}

/** De la más capaz a la menos, para escalar un rol que no logra resolver algo (ver strongerRole). */
const STRENGTH = ["claude-code", "codex", "cursor", "copilot", "opencode", "kiro"];

/**
 * ¿La entrega de este rol es por git? (publicar la rama, abrir o revisar un pull request). Se decide por lo que produce
 * y por su descripción, así sirve para cualquier pack sin que tenga que declararlo.
 */
export function needsGit(role) {
  const produces = (role.produces ?? []).join(" ");
  const text = `${produces} ${role.description ?? ""} ${role.base ?? ""}`;
  return /\b(pr|prs|pull[ -]?request|merge[ -]?request|rama|branch|repositorio|github|gitlab|git)\b/i.test(text);
}

/**
 * Por qué no se puede entregar por git (o null si se puede): el proyecto no usa git. (Un repositorio sin remoto sí
 * se lanza: el rol lo explica y la persona decide si agrega uno.)
 */
/**
 * ¿Es la sesión de un ítem del backlog (el tablero que comparten las PCs)? Esa no abre su propio pull request: entrega
 * su rama (la publica opensoma al terminar) y el PR sale uno solo, con todo el sprint, al cerrarlo (`board/sprint.mjs`).
 * Antes cada ítem abría el suyo contra main y chocaban entre ellos al mergearlos de a uno.
 */
function itemDelivery(state) {
  return Boolean(state.projectTask?.id) && (state.versioning ?? "git") === "git";
}
const ITEM_DELIVERY = "se entrega con el sprint: opensoma publica la rama de este ítem y el pull request sale uno solo, con todo el sprint, al cerrarlo";

function gitDeliveryMissing(state) {
  if ((state.versioning ?? "git") !== "git") return "el proyecto no usa git (sin repositorio no hay rama ni pull request que publicar; el trabajo quedó en la carpeta del proyecto)";
  return null;
}

function killTree(pid) {
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/F", "/T", "/PID", String(pid)], { windowsHide: true });
    return;
  }
  try {
    process.kill(-pid, "SIGTERM"); // grupo: el orquestador se lanza separado (detached)
  } catch {
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      /* ya terminó */
    }
  }
}
