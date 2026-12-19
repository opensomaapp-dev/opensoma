/**
 * **Relevo entre PCs**: que una sesión en una PC pueda partir de una que terminó en otra (etapa 2 de «un proyecto,
 * varias oficinas», docs/es/arquitectura/18-propuesta-varias-oficinas.md).
 *
 * El punto de encuentro es el repositorio remoto del proyecto, y para lo que es de opensoma, su repositorio de
 * opensoma si tiene uno:
 *
 * - **Publicar** (`publishRun`): sube la rama de la sesión (es trabajo: va al remoto del proyecto) y **el relevo**, lo
 *   mínimo para retomarla en otro lado: su informe (`ENTREGA.md`) y un resumen (`relevo.json`). El relevo es de
 *   opensoma: si el proyecto está conectado a un repositorio de opensoma va ahí
 *   (`opensoma/<proyecto>/sesiones/<id>`) y en el del trabajo no queda nada; si no, va al remoto del proyecto en una
 *   referencia propia (`refs/opensoma/sesiones/<id>`), que no es una rama ni aparece en la historia.
 * - **Listar** (`listPublished`): las sesiones publicadas del proyecto.
 * - **Traer** (`bringRun`): baja la rama y deja en esta PC una sesión «traída» (su estado mínimo y su informe). Desde
 *   ahí, «partir de» esa sesión funciona como con cualquier otra de esta PC: el motor no cambia.
 *
 * Publicar es un `push`: lo decide una persona (el panel lo ofrece como una acción; ningún rol lo hace solo).
 * Corre `git` contra la red: llamarlo siempre desde un proceso aparte (`engineCall` en el panel).
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadRun, runsDir, RUN_BRANCH_PREFIX } from "./engine.mjs";
import { identityArgs } from "./git.mjs";
import { sharedProject } from "../lib/shared-project.mjs";
import { gitAuthEnv } from "../repos/credentials.mjs";
import { projectLink } from "../repos/link.mjs";
import { assertPrivate, repoUrl } from "../repos/opensoma-repos.mjs";

export const RELAY_REFS = "refs/opensoma/sesiones/";
const RUN_ID = /^[\w-]{4,64}$/;
// Solo ramas de sesión: nunca se publica (ni se pisa) main u otra rama de la persona por este camino
const RELAY_BRANCH = /^feature\/[\w.-]{1,80}$/;
export const NETWORK_MS = 120_000;
const g = (...a) => gitRemote(...a);

/** `git` para hablar con el repositorio remoto: sin terminal (no se queda esperando una clave) y con tope de tiempo. */
export function gitRemote(cwd, args, { input, allowFail = false, timeoutMs = 60_000 } = {}) {
  const r = spawnSync("git", args, {
    cwd,
    input,
    encoding: "utf8",
    windowsHide: true,
    timeout: timeoutMs,
    maxBuffer: 64 * 1024 * 1024,
    // Sin terminal: si el remoto pide usuario y clave, que falle con su mensaje en vez de quedarse esperando
    // Y con las cuentas que la persona cargó en opensoma para sus repositorios (solo en el entorno de este git)
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0", ...gitAuthEnv() },
  });
  if (r.error) throw new Error(r.error.code === "ETIMEDOUT" ? "El repositorio remoto no respondió a tiempo" : `git no disponible: ${r.error.message}`);
  const out = (r.stdout || "").trim();
  const err = (r.stderr || "").trim();
  if (r.status !== 0 && !allowFail) throw new Error(err || out || `git ${args[0]} falló`);
  return { ok: r.status === 0, out, err };
}

const text = (v, max) => {
  const s = String(v ?? "").trim().slice(0, max);
  return s || null;
};

/**
 * El remoto del proyecto (`origin`, o el primero por nombre). Sin remoto no hay relevo. Alcanza con cualquier remoto
 * al que lleguen las dos PCs (también una carpeta de red); que además se reconozca como el mismo proyecto en «Pisos»
 * pide uno en un servidor (`sharedProject`).
 */
export function remoteOf(projectRoot) {
  const listed = g(projectRoot, ["remote"], { allowFail: true });
  const names = listed.ok ? listed.out.split(/\r?\n/).filter(Boolean) : [];
  if (!names.length) throw new Error("Este proyecto no tiene un repositorio remoto (por ejemplo, en GitHub): sin eso no se puede compartir una sesión con otra PC");
  return names.includes("origin") ? "origin" : names.sort()[0];
}

const refOf = (id) => `${RELAY_REFS}${id}`;

/**
 * Dónde están los relevos de este proyecto, el primero es donde se publica: su repositorio de opensoma si está
 * conectado (y después su remoto, por los que se publicaron antes de conectarlo), o su remoto.
 * @returns {{ target: string, prefix: string, guard: (() => void)|null }[]}  `target`: el remoto o la dirección ·
 *   `prefix`: cómo se llaman ahí las referencias · `guard`: lo que se comprueba antes de subir
 */
function relayPlaces(projectRoot) {
  const link = projectLink(projectRoot);
  if (!link) return [{ target: remoteOf(projectRoot), prefix: RELAY_REFS, guard: null }];
  const places = [{ target: repoUrl(link.repo), prefix: `refs/heads/opensoma/${link.project}/sesiones/`, guard: () => assertPrivate(link.repo) }];
  try {
    places.push({ target: remoteOf(projectRoot), prefix: RELAY_REFS, guard: null });
  } catch {
    /* sin remoto: no hay relevos viejos */
  }
  return places;
}
const stateFile = (projectRoot, id) => join(runsDir(projectRoot), id, "state.json");

/**
 * La foto del equipo que hizo la sesión, con la forma que esperan las pantallas (listas donde van listas). Viene de
 * otra PC, quizá con otra versión de opensoma: una foto a medias haría fallar la pantalla de la sesión.
 */
function cleanSnapshot(raw) {
  if (!raw || typeof raw !== "object") return null;
  const list = (v) => (Array.isArray(v) ? v : []);
  const names = (v) => list(v).filter((x) => typeof x === "string").slice(0, 100);
  const roles = list(raw.roles)
    .filter((r) => r && typeof r.id === "string" && typeof r.tool === "string")
    .slice(0, 100)
    .map((r) => ({ id: r.id.slice(0, 64), tool: r.tool.slice(0, 40), model: text(r.model, 200), replicas: Number(r.replicas) || 1, access: r.access === "read-only" ? "read-only" : "write", description: text(r.description, 400), mcp: names(r.mcp) }));
  if (!roles.length) return null;
  return {
    roles,
    flow: list(raw.flow).slice(0, 400),
    gates: list(raw.gates).slice(0, 100),
    limits: raw.limits && typeof raw.limits === "object" ? raw.limits : {},
    runLevel: names(raw.runLevel),
    taskRoles: names(raw.taskRoles),
    pipeline: names(raw.pipeline),
    close: names(raw.close),
    publish: names(raw.publish),
    verify: text(raw.verify, 400),
  };
}

/** Lo que viaja de una sesión, validado (lo escribe otra PC: no se confía en su forma). */
function cleanRelay(raw, id) {
  if (!raw || typeof raw !== "object" || raw.id !== id) throw new Error(`El relevo de ${id} no es válido`);
  const branch = String(raw.branch ?? "");
  if (!RELAY_BRANCH.test(branch)) throw new Error(`El relevo de ${id} trae una rama que no es de una sesión`);
  if (!/^[0-9a-f]{7,64}$/.test(String(raw.head ?? ""))) throw new Error(`El relevo de ${id} no dice en qué punto quedó`);
  const snapshot = raw.teamSnapshot && typeof raw.teamSnapshot === "object" ? raw.teamSnapshot : null;
  return {
    version: 1,
    id,
    order: text(raw.order, 4000) ?? id,
    team: text(raw.team, 80),
    branch,
    head: String(raw.head),
    createdAt: text(raw.createdAt, 40),
    finishedAt: text(raw.finishedAt, 40),
    tasks: { done: Number(raw.tasks?.done) || 0, total: Number(raw.tasks?.total) || 0 },
    publishedAt: text(raw.publishedAt, 40),
    publishedBy: { account: text(raw.publishedBy?.account, 200), floor: text(raw.publishedBy?.floor, 80) },
    project: text(raw.project, 64),
    teamSnapshot: cleanSnapshot(raw.teamSnapshot),
  };
}

/**
 * Publica una sesión terminada para que otra PC pueda partir de ella: sube su rama y su relevo al repositorio remoto.
 * @param {string} projectRoot
 * @param {string} id
 * @param {{ by?: { account?: string|null, floor?: string|null } }} [opts]  quién la publica (queda en el relevo)
 * @returns {{ id: string, branch: string, head: string, repo: string }}  `repo`: adónde se subió
 */
export function publishRun(projectRoot, id, { by = {} } = {}) {
  if (!RUN_ID.test(String(id))) throw new Error("Sesión inválida");
  const state = loadRun(projectRoot, id);
  if (state.imported) throw new Error("Esta sesión vino de otra PC: ya está publicada");
  if ((state.versioning ?? "git") !== "git") throw new Error("Esta sesión trabajó sin git: para compartirla con otra PC el proyecto tiene que estar en un repositorio");
  if (state.status !== "done") throw new Error("Se publican las sesiones terminadas: esta todavía no terminó");
  const branch = String(state.branch ?? "");
  if (!branch.startsWith(RUN_BRANCH_PREFIX) || !RELAY_BRANCH.test(branch)) {
    throw new Error(`Esta sesión trabajó directo sobre «${branch || "la rama del proyecto"}», sin rama propia: no se publica por acá (subí esa rama como siempre)`);
  }
  const remote = remoteOf(projectRoot);
  const [place] = relayPlaces(projectRoot);
  const shared = sharedProject(projectRoot);
  const head = g(projectRoot, ["rev-parse", "--verify", `refs/heads/${branch}`]).out;
  const tasks = Object.values(state.tasks ?? {});
  let report = "";
  try {
    report = readFileSync(join(runsDir(projectRoot), id, "ENTREGA.md"), "utf8");
  } catch {
    /* sin informe: el relevo va igual, con el resumen */
  }
  const relay = cleanRelay(
    {
      id,
      order: state.order,
      team: state.team,
      branch,
      head,
      createdAt: state.createdAt,
      finishedAt: state.updatedAt,
      tasks: { done: tasks.filter((t) => t.status === "done").length, total: tasks.length },
      publishedAt: new Date().toISOString(),
      publishedBy: by,
      project: shared?.id ?? null,
      teamSnapshot: state.teamSnapshot ?? null,
    },
    id,
  );
  // El relevo, como un commit suelto (sin tocar la carpeta ni ninguna rama): dos archivos en una referencia propia
  const blob = (content) => g(projectRoot, ["hash-object", "-w", "--stdin"], { input: content }).out;
  const tree = g(projectRoot, ["mktree"], { input: `100644 blob ${blob(report)}\tENTREGA.md\n100644 blob ${blob(`${JSON.stringify(relay, null, 2)}\n`)}\trelevo.json\n` }).out;
  const commit = g(projectRoot, [...identityArgs(projectRoot), "commit-tree", tree, "-m", `Relevo de la sesión ${id}`]).out;
  g(projectRoot, ["update-ref", refOf(id), commit]);
  // Primero la rama (si el remoto la rechaza, no queda un relevo apuntando a algo que no está)
  const pushed = g(projectRoot, ["push", remote, `refs/heads/${branch}:refs/heads/${branch}`], { allowFail: true, timeoutMs: NETWORK_MS });
  if (!pushed.ok) throw new Error(`No se pudo subir la rama ${branch}:\n${pushed.err || pushed.out}`);
  // Lo de opensoma no se sube a un repositorio que quedó público
  place.guard?.();
  const ref = g(projectRoot, ["push", place.target, `+${refOf(id)}:${place.prefix}${id}`], { allowFail: true, timeoutMs: NETWORK_MS });
  if (!ref.ok) throw new Error(`La rama se subió, pero el repositorio remoto no aceptó el relevo de la sesión:\n${ref.err || ref.out}`);
  return { id, branch, head, repo: shared?.repo ?? remote };
}

function readRelay(projectRoot, id) {
  const raw = g(projectRoot, ["show", `${refOf(id)}:relevo.json`], { allowFail: true });
  if (!raw.ok) return null;
  try {
    return cleanRelay(JSON.parse(raw.out), id);
  } catch {
    return null;
  }
}

/**
 * Las sesiones publicadas del proyecto (por cualquier PC), las más nuevas primero.
 * @returns {{ id: string, order: string, team: string|null, branch: string, tasks: {done:number,total:number}, publishedAt: string|null,
 *   publishedBy: { account: string|null, floor: string|null }, here: boolean, own: boolean }[]}
 *   `here`: ya está en esta PC · `own`: es de esta PC (no una traída)
 */
export function listPublished(projectRoot) {
  const ids = [];
  // Del último lugar al primero: si una sesión está en los dos, queda la del repositorio de opensoma
  for (const [n, place] of [...relayPlaces(projectRoot).entries()].reverse()) {
    // Lo viejo del remoto del trabajo es un extra: si no se llega, la lista sale igual con lo del lugar principal
    const listed = g(projectRoot, ["ls-remote", place.target, `${place.prefix}*`], { timeoutMs: NETWORK_MS, allowFail: n > 0 });
    if (!listed.ok) continue;
    const found = listed.out
      .split(/\r?\n/)
      .map((l) => l.split(/\s+/)[1] ?? "")
      .filter((r) => r.startsWith(place.prefix))
      .map((r) => r.slice(place.prefix.length))
      .filter((id) => RUN_ID.test(id));
    if (!found.length) continue;
    g(projectRoot, ["fetch", "--no-tags", place.target, `+${place.prefix}*:${RELAY_REFS}*`], { timeoutMs: NETWORK_MS, allowFail: n > 0 });
    for (const id of found) if (!ids.includes(id)) ids.push(id);
  }
  if (!ids.length) return [];
  const out = [];
  for (const id of ids) {
    const relay = readRelay(projectRoot, id);
    if (!relay) continue;
    let local = null;
    try {
      local = existsSync(stateFile(projectRoot, id)) ? loadRun(projectRoot, id) : null;
    } catch {
      local = null;
    }
    out.push({ id, order: relay.order, team: relay.team, branch: relay.branch, tasks: relay.tasks, publishedAt: relay.publishedAt, publishedBy: relay.publishedBy, here: Boolean(local), own: Boolean(local && !local.imported) });
  }
  return out.sort((a, b) => String(b.publishedAt ?? "").localeCompare(String(a.publishedAt ?? "")));
}

/**
 * Trae a esta PC una sesión publicada por otra: baja su rama y deja la sesión como «traída» (terminada, con su
 * informe), lista para que una sesión nueva parta de ella.
 * @returns {{ id: string, branch: string, order: string, already: boolean }}  `already`: ya estaba en esta PC
 */
export function bringRun(projectRoot, id) {
  if (!RUN_ID.test(String(id))) throw new Error("Sesión inválida");
  const remote = remoteOf(projectRoot);
  const file = stateFile(projectRoot, id);
  if (existsSync(file) && !loadRun(projectRoot, id).imported) {
    const own = loadRun(projectRoot, id);
    return { id, branch: own.branch, order: own.order, already: true };
  }
  let fetched = null;
  for (const place of relayPlaces(projectRoot)) {
    fetched = g(projectRoot, ["fetch", "--no-tags", place.target, `+${place.prefix}${id}:${refOf(id)}`], { allowFail: true, timeoutMs: NETWORK_MS });
    if (fetched.ok) break;
  }
  if (!fetched.ok) throw new Error(`Esa sesión no está publicada en el repositorio remoto:\n${fetched.err || fetched.out}`);
  const relay = readRelay(projectRoot, id);
  if (!relay) throw new Error(`El relevo de la sesión ${id} no se puede leer`);
  // La rama, tal como está hoy en el remoto (pudo avanzar después de publicarse)
  const got = g(projectRoot, ["fetch", "--no-tags", remote, `refs/heads/${relay.branch}`], { allowFail: true, timeoutMs: NETWORK_MS });
  if (!got.ok) throw new Error(`No se pudo bajar la rama ${relay.branch}:\n${got.err || got.out}`);
  const tip = g(projectRoot, ["rev-parse", "--verify", "FETCH_HEAD"]).out;
  const local = g(projectRoot, ["rev-parse", "--verify", "--quiet", `refs/heads/${relay.branch}`], { allowFail: true });
  if (!local.ok) g(projectRoot, ["update-ref", `refs/heads/${relay.branch}`, tip]);
  else if (local.out !== tip) {
    // Ya había una rama con ese nombre: solo se adelanta, nunca se pisa trabajo de esta PC
    const behind = g(projectRoot, ["merge-base", "--is-ancestor", local.out, tip], { allowFail: true }).ok;
    if (!behind) throw new Error(`En esta PC ya hay una rama ${relay.branch} con cambios que no están en el repositorio remoto: no se pisa`);
    const current = g(projectRoot, ["symbolic-ref", "--quiet", "--short", "HEAD"], { allowFail: true }).out;
    if (current === relay.branch) g(projectRoot, ["merge", "--ff-only", tip]);
    else g(projectRoot, ["update-ref", `refs/heads/${relay.branch}`, tip, local.out]);
  }
  const report = g(projectRoot, ["show", `${refOf(id)}:ENTREGA.md`], { allowFail: true });
  const now = new Date().toISOString();
  const dir = join(runsDir(projectRoot), id);
  mkdirSync(dir, { recursive: true });
  const from = relay.publishedBy.floor ?? relay.publishedBy.account ?? "otra PC";
  // El estado mínimo de una sesión terminada: alcanza para verla en la lista y para que otra parta de ella
  const state = {
    id,
    order: relay.order,
    spec: null,
    projectRoot,
    mode: "project",
    versioning: "git",
    team: relay.team,
    baseBranch: relay.branch,
    branch: relay.branch,
    startSha: tip,
    status: "done",
    reason: `Traída de ${from}: el trabajo se hizo en otra PC`,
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
    continuesFrom: null,
    teamSnapshot: relay.teamSnapshot,
    // Vino de otra PC: no se retoma ni se vuelve a publicar desde acá
    imported: { from: relay.publishedBy, publishedAt: relay.publishedAt, head: tip, tasks: relay.tasks, at: now },
    createdAt: relay.createdAt ?? now,
    updatedAt: now,
  };
  writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`);
  if (report.ok && report.out) writeFileSync(join(dir, "ENTREGA.md"), `${report.out}\n`);
  writeFileSync(join(dir, "events.jsonl"), `${JSON.stringify({ at: now, type: "run_status", status: "done", reason: state.reason })}\n`);
  return { id, branch: relay.branch, order: relay.order, already: false };
}
