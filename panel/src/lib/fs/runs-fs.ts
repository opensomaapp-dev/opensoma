import { spawn, spawnSync } from "node:child_process";
import { engineCall } from "@/lib/engine-worker";
import { projectIdentityProblem } from "@opensoma/lib/project-identity.mjs";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { ApiError } from "@/lib/api/client";
import { getProjectRoot } from "@/lib/fs/packs-fs";
import { frameworkPackRoot } from "@/lib/fs/team-fs";
import type { RunEvent, RunState, RunSummary } from "@/types/run";
import { getTask as getBoardTask, listTasks as listBoardTasks, statusLabels } from "@opensoma/board/store.mjs";
import { assertNoOtherActiveRun, deleteRun, isAlive, prepareRerunFrom, recordPersonAction, setRunRoleOverride, stopRun } from "@opensoma/run/engine.mjs";
import type { Who } from "@/lib/who";
import { commandLine, readHandoff, stepDirOf, writeControl } from "@opensoma/run/handoff.mjs";
import { addGuidance, diagnoseRun, skipTask } from "@opensoma/run/recovery.mjs";
import { requestChanges } from "@opensoma/run/review.mjs";
import { listQuestions } from "@opensoma/run/questions.mjs";
import * as versions from "@opensoma/run/workspace/versions.mjs";
import { listTeams, loadTeam, runRoleOverrides } from "@opensoma/team/build.mjs";
import { buildTeamAsync } from "@/lib/fs/team-build";
import { tr } from "@/i18n/text";

/**
 * Las sesiones (las corre el ejecutor interno del motor) vistas desde el panel.
 * Lee lo que escribe el orquestador (.opensoma/runs/<id>/state.json + events.jsonl)
 * y lanza el CLI para arrancar, aprobar o rechazar (el orquestador corre fuera de Next).
 */

const RUN_ID = /^[\w-]{4,64}$/;

function runsDir(): string {
  return path.join(getProjectRoot(), ".opensoma", "runs");
}

function runDir(id: string): string {
  if (!RUN_ID.test(id)) throw new ApiError(tr("Id de corrida inválido"), 400);
  return path.join(runsDir(), id);
}

/** El ejecutor del motor: el panel (panel/) y el motor (engine/) están uno al lado del otro. */
function opensomaBin(): string {
  const candidates = [
    path.resolve(process.cwd(), "..", "engine", "bin", "opensoma.mjs"),
    path.resolve(process.cwd(), "bin", "opensoma.mjs"),
  ];
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) throw new ApiError(tr("No se encontró el CLI de opensoma (bin/opensoma.mjs)"), 500);
  return found;
}

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return null;
  }
}

/**
 * Título real de la página de Notion de la sesión («📈 H8 — Catálogo APIs públicas (Dashboard Meridian)»): el enlace
 * pierde los acentos («H8-Cat-logo-APIs-p-blicas»), así que se toma de lo que leyó el agente con notion-fetch en sus
 * primeros pasos (`"title":"…","url":"…<id de la página>"`). Se guarda en spec-title.json para no releer los registros.
 */
function specTitleOf(id: string, spec: RunState["spec"]): string | null {
  if (spec?.kind !== "notion") return null;
  const dir = runDir(id);
  const cache = path.join(dir, "spec-title.json");
  const cached = readJson<{ title: string }>(cache);
  if (cached?.title) return cached.title;
  const page = spec.value.split("?")[0].match(/([0-9a-f]{32})\/?$/i)?.[1];
  const steps = path.join(dir, "steps");
  if (!page || !fs.existsSync(steps)) return null;
  const re = new RegExp(String.raw`\\*"title\\*"\s*:\s*\\*"((?:[^"\\]|\\u[0-9a-fA-F]{4})+?)\\*"\s*,\s*\\*"url\\*"\s*:\s*\\*"https://[^"\\]*?${page}`, "i");
  for (const d of fs.readdirSync(steps).sort().slice(0, 12)) {
    const log = path.join(steps, d, "output.log");
    if (!fs.existsSync(log)) continue;
    const m = fs.readFileSync(log, "utf8").match(re);
    if (!m) continue;
    let title = m[1];
    try {
      title = JSON.parse(`"${title}"`); // á → á si vino escapado
    } catch {
      /* ya venía legible */
    }
    try {
      fs.writeFileSync(cache, JSON.stringify({ title }));
    } catch {
      /* es una ayuda */
    }
    return title;
  }
  return null;
}

export function listRuns(): RunSummary[] {
  const dir = runsDir();
  if (!fs.existsSync(dir)) return [];
  const out: RunSummary[] = [];
  for (const id of fs.readdirSync(dir)) {
    if (!RUN_ID.test(id)) continue;
    const s = readJson<RunState>(path.join(dir, id, "state.json"));
    if (s) {
      const tasks = Object.values(s.tasks ?? {});
      out.push({
        id: s.id,
        order: s.order,
        status: s.status,
        costUsd: s.costUsd,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt ?? s.createdAt,
        // Una sesión traída de otra PC no tiene sus tareas acá: se muestra lo que informó al publicarse
        tasksDone: s.imported ? s.imported.tasks.done : tasks.filter((t) => t.status === "done").length,
        tasksTotal: s.imported ? s.imported.tasks.total : tasks.length,
        importedFrom: s.imported ? (s.imported.from.floor ?? s.imported.from.account ?? "otra PC") : null,
        pendingQuestions: listQuestions(getProjectRoot(), s.id).filter((q: { answer: string | null }) => q.answer === null).length,
        branch: s.branch ?? null,
        team: (s as { team?: string }).team ?? null,
        spec: s.spec ?? null,
        specTitle: specTitleOf(s.id, s.spec),
        nothingPending: Boolean(s.nothingPending),
        working: ["running", "waiting_approval"].includes(s.status) && Boolean(s.pid) && isAlive(s.pid as number),
      });
    } else if (fs.existsSync(path.join(dir, id, "cli.log"))) {
      // Arrancó desde el panel pero el CLI falló antes de crear el estado
      const stat = fs.statSync(path.join(dir, id, "cli.log"));
      const launch = readJson<{ args: string[] }>(path.join(dir, id, "launch.json"));
      // Si el CLI ya se frenó (ej. una integración sin acceso), no queda "Arrancando" para siempre
      const failed = stateDamaged(path.join(dir, id)) ? damagedText(id) : startFailure(id);
      out.push({
        id,
        order: launch?.args?.[1] ?? "",
        status: failed ? "failed" : "starting",
        startFailed: failed ?? undefined,
        costUsd: 0,
        createdAt: stat.birthtime.toISOString(),
        updatedAt: stat.mtime.toISOString(),
        tasksDone: 0,
        tasksTotal: 0,
      });
    }
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Estado + eventos nuevos desde la línea `since` (el panel pide solo lo que le falta). */
export function readRun(id: string, since = 0): {
  state: RunState | null;
  events: RunEvent[];
  next: number;
  cliLog: string | null;
  report: string | null;
  /** Figura "trabajando" pero el proceso que la corría ya no existe (se cortó): hay que retomarla. */
  stale: boolean;
  /** No llegó a arrancar: el error del CLI (null si arrancó o todavía está arrancando). */
  startFailed: string | null;
  canRetryStart: boolean;
} {
  const dir = runDir(id);
  const state = readJson<RunState>(path.join(dir, "state.json"));
  const eventsFile = path.join(dir, "events.jsonl");
  let events: RunEvent[] = [];
  let next = since;
  if (fs.existsSync(eventsFile)) {
    const lines = fs.readFileSync(eventsFile, "utf8").split("\n");
    // la última línea puede estar a medio escribir: se toman solo las completas
    const complete = lines.slice(0, -1);
    events = complete
      .slice(since)
      .map((l) => {
        try {
          return JSON.parse(l) as RunEvent;
        } catch {
          return null;
        }
      })
      .filter((e): e is RunEvent => e !== null);
    next = complete.length;
  }
  const cliLogPath = path.join(dir, "cli.log");
  const cliLog = fs.existsSync(cliLogPath) ? fs.readFileSync(cliLogPath, "utf8").slice(-4000) : null;
  if (!state && !cliLog && !fs.existsSync(dir)) throw new ApiError(tr("No existe la sesión {id}", { id }), 404);
  const reportPath = path.join(dir, "ENTREGA.md");
  const report = fs.existsSync(reportPath) ? fs.readFileSync(reportPath, "utf8") : null;
  const stale = state ? isStale(state, eventsFile) : false;
  const damaged = !state && stateDamaged(dir);
  // Los cambios de herramienta de la sesión viven en su roles.json (se pueden hacer con la sesión andando)
  if (state) state.roleOverrides = runRoleOverrides(getProjectRoot(), state) ?? undefined;
  if (state) state.specTitle = specTitleOf(id, state.spec);
  // Cuántas consultas a la persona siguen sin respuesta. Sale de las consultas guardadas, no de los eventos: una que se
  // contesta con la sesión detenida no deja su evento de respuesta hasta que el agente la usa, y la Oficina seguía
  // mostrando «Un agente tiene una consulta para vos» con la consulta ya contestada.
  if (state) {
    try {
      state.pendingQuestions = listQuestions(getProjectRoot(), id).filter((q: { answer: string | null }) => q.answer === null).length;
    } catch {
      /* sin consultas legibles: la pantalla sigue con lo que cuentan los eventos */
    }
  }
  return {
    state,
    events,
    next,
    cliLog: state && !stale ? null : cliLog,
    report,
    stale,
    startFailed: state ? null : damaged ? damagedText(id) : startFailure(id),
    // Reintentar necesita saber cómo se lanzó (las sesiones de antes no lo guardaban). Con el estado dañado no se
    // ofrece: lanzaría la sesión de cero con el mismo id, encima de lo que ya hizo
    canRetryStart: !state && !damaged && fs.existsSync(path.join(dir, "launch.json")),
  };
}

/**
 * ¿El estado de la sesión quedó dañado? Existe pero no se puede leer, y hace rato que nadie lo escribe (no es el
 * orquestador guardándolo justo ahora). Pasaba cuando la sesión se cortaba a medio guardar: la pantalla decía
 * «arrancando» para siempre.
 */
function stateDamaged(dir: string): boolean {
  const file = path.join(dir, "state.json");
  try {
    if (Date.now() - fs.statSync(file).mtimeMs < 15_000) return false;
    JSON.parse(fs.readFileSync(file, "utf8"));
    return false;
  } catch {
    return fs.existsSync(file);
  }
}

function damagedText(id: string): string {
  return tr(
    "El estado de esta sesión se dañó (se cortó mientras se guardaba) y no se puede retomar. Su trabajo quedó en la rama feature/{id}. Si era de un ítem del backlog, lanzá de nuevo ese ítem: la sesión nueva sigue desde ahí, con lo que ya estaba hecho. Después podés eliminar esta (la rama queda).",
    { id },
  );
}

/** Corrida "running" cuyo proceso murió. Sin pid (corridas viejas): sin novedades hace más de 2 minutos. */
function isStale(state: RunState & { pid?: number }, eventsFile: string) {
  if (state.status !== "running") return false;
  if (state.pid) return !isAlive(state.pid);
  try {
    return Date.now() - fs.statSync(eventsFile).mtimeMs > 2 * 60_000;
  } catch {
    return false;
  }
}

/** Cambios de la rama de la corrida respecto de la rama base (para revisar antes de aprobar). */
export function runDiff(id: string): { stat: string; patch: string } {
  const state = readJson<RunState>(path.join(runDir(id), "state.json"));
  if (!state) throw new ApiError(tr("La sesión todavía no tiene estado"), 404);
  if (!fs.existsSync(state.integrationDir)) throw new ApiError(tr("La carpeta de la sesión ya no existe"), 404);
  if (state.versioning === "carpeta") {
    const { files, patch } = folderCode(state, null);
    return { stat: files.map((f) => `${f.path} | +${f.added} -${f.removed}`).join("\n"), patch };
  }
  const git = (args: string[]) =>
    spawnSync("git", args, { cwd: state.integrationDir, encoding: "utf8", windowsHide: true, maxBuffer: 20 * 1024 * 1024 });
  // Modo proyecto: lo que hizo el equipo son los commits desde que arrancó la corrida
  const range = state.mode === "worktrees" || !state.startSha ? `${state.baseBranch}...HEAD` : `${state.startSha}..HEAD`;
  const exclude = ["--", ".", ":(exclude).claude", ":(exclude).cursor", ":(exclude).opencode", ":(exclude).opensoma"];
  const stat = git(["diff", "--stat", "--no-color", range, ...exclude]).stdout ?? "";
  const patch = git(["diff", "--no-color", range, ...exclude]).stdout ?? "";
  const max = 300_000;
  return {
    stat,
    patch: patch.length > max ? `${patch.slice(0, max)}\n${tr("… (diff recortado)")}` : patch,
  };
}

const HIDDEN = [
  ":(exclude).claude",
  ":(exclude).cursor",
  ":(exclude).opencode",
  ":(exclude).opensoma",
  ":(exclude).mcp.json",
  ":(exclude)opencode.json",
  ":(exclude)AGENTS.md",
  ":(exclude)backlog",
  ":(exclude,glob)**/target/**",
  ":(exclude,glob)**/build/**",
  ":(exclude,glob)**/node_modules/**",
  ":(exclude,glob)**/.npm-cache/**",
  ":(exclude,glob)**/npm-cache/**",
  ":(exclude,glob)**/.npm/**",
  ":(exclude,glob)**/_cacache/**",
  ":(exclude,glob)**/.yarn/**",
  ":(exclude,glob)**/.pnpm-store/**",
  ":(exclude,glob)**/.cache/**",
  ":(exclude,glob)**/.venv/**",
  ":(exclude,glob)**/venv/**",
  ":(exclude,glob)**/.pip-cache/**",
  ":(exclude,glob)**/*.class",
  ":(exclude,glob)**/*.jar",
];

export type CodeFile = { path: string; added: number; removed: number; state: "committed" | "working" };

/**
 * Código de una tarea (sus commits en el proyecto) o de toda la corrida
 * (desde que arrancó). Incluye lo que el agente está escribiendo ahora
 * y todavía no se commiteó.
 */
export function runCode(id: string, taskId: string | null) {
  const state = readJson<RunState>(path.join(runDir(id), "state.json"));
  if (!state) throw new ApiError(tr("La sesión todavía no tiene estado"), 404);
  const task = taskId ? state.tasks[taskId] : null;
  if (taskId && !task) throw new ApiError(tr("No existe la tarea {taskId} en esta sesión", { taskId }), 404);
  if (state.versioning === "carpeta") return folderCode(state, task);
  const project = state.mode !== "worktrees" && Boolean(state.startSha);
  // Con varios devs a la vez, la tarea en curso está en su copia temporal hasta que se integra
  const inOwnCopy = Boolean(project && task && !task.endSha && task.dir && task.dir !== state.integrationDir && fs.existsSync(task.dir));
  const dir = inOwnCopy ? task!.dir! : project || !task ? state.integrationDir : (task.dir ?? state.integrationDir);
  // Modo proyecto: los commits del equipo desde que arrancó la corrida (o la tarea)
  let range: string;
  let base: string;
  if (inOwnCopy) {
    base = state.branch;
    range = `${state.branch}...HEAD`;
  } else if (project) {
    const from = task ? (task.startSha ?? state.startSha!) : state.startSha!;
    range = `${from}..${task?.endSha ?? "HEAD"}`;
    base = from.slice(0, 7);
  } else {
    base = task ? state.branch : state.baseBranch;
    range = `${base}...HEAD`;
  }
  // Lo que se está escribiendo ahora (sin commitear) solo es de la tarea en curso o de la vista general
  const showWorking = !project || !task || !task.endSha;
  if (task && project && !task.startSha) return { dir, base, files: [] as CodeFile[], patch: "", exists: true };
  if (!fs.existsSync(dir)) return { dir, base, files: [] as CodeFile[], patch: "", exists: false };

  const git = (args: string[]) =>
    spawnSync("git", args, { cwd: dir, encoding: "utf8", windowsHide: true, maxBuffer: 30 * 1024 * 1024 }).stdout ?? "";

  const files = new Map<string, CodeFile>();
  for (const line of git(["diff", "--numstat", range, "--", ".", ...HIDDEN]).split("\n")) {
    const [a, r, p] = line.split("\t");
    if (p) files.set(p, { path: p, added: Number(a) || 0, removed: Number(r) || 0, state: "committed" });
  }
  // Lo que el agente está escribiendo ahora (sin commitear todavía)
  if (showWorking) for (const line of git(["diff", "--numstat", "HEAD", "--", ".", ...HIDDEN]).split("\n")) {
    const [a, r, p] = line.split("\t");
    if (p) files.set(p, { path: p, added: Number(a) || 0, removed: Number(r) || 0, state: "working" });
  }
  if (showWorking) for (const p of git(["ls-files", "--others", "--exclude-standard", "--", ".", ...HIDDEN]).split("\n").filter(Boolean)) {
    let lines = 0;
    try {
      lines = fs.readFileSync(path.join(dir, p), "utf8").split("\n").length;
    } catch {
      /* binario o borrado */
    }
    files.set(p, { path: p, added: lines, removed: 0, state: "working" });
  }

  let patch = git(["diff", "--no-color", range, "--", ".", ...HIDDEN]) + (showWorking ? git(["diff", "--no-color", "HEAD", "--", ".", ...HIDDEN]) : "");
  const max = 400_000;
  if (patch.length > max) patch = `${patch.slice(0, max)}\n${tr("… (recortado)")}`;
  return { dir, base, files: [...files.values()].sort((x, y) => x.path.localeCompare(y.path)), patch, exists: true };
}

/**
 * Proyecto sin git (versiones propias de opensoma): lo de una tarea es de su versión inicial a la final;
 * lo de la corrida, desde que arrancó hasta la carpeta tal cual está (incluye lo que se está escribiendo).
 */
function folderCode(state: RunState, task: RunState["tasks"][string] | null) {
  const dir = state.integrationDir;
  const from = task ? (task.startSha ?? null) : (state.startSha ?? null);
  const to = task?.endSha ?? null;
  const base = task ? tr("el inicio de la tarea") : tr("el inicio de la sesión");
  if (!fs.existsSync(dir)) return { dir, base, files: [] as CodeFile[], patch: "", exists: false };
  if (!from) return { dir, base, files: [] as CodeFile[], patch: "", exists: true };
  // Lo cambiado después de la última versión guardada es lo que un agente está escribiendo ahora
  const head = versions.head(dir);
  const unsaved = new Set(!to && head ? versions.changes(dir, head).map((c: { path: string }) => c.path) : []);
  const files: CodeFile[] = versions
    .numstat(dir, from, { to })
    .map((f: { path: string; added: number; removed: number }) => ({ path: f.path, added: f.added, removed: f.removed, state: unsaved.has(f.path) ? "working" : "committed" }));
  return { dir, base, files, patch: versions.diff(dir, from, { to, maxChars: 400_000 }), exists: true };
}

/** Abre la carpeta de la tarea (o de lo integrado) en el explorador de archivos. */
export function openRunFolder(id: string, taskId: string | null) {
  const { dir, exists } = runCode(id, taskId);
  if (!exists) throw new ApiError(tr("La carpeta todavía no existe"), 404);
  const [cmd, args] =
    process.platform === "win32" ? ["explorer.exe", [dir]] : process.platform === "darwin" ? ["open", [dir]] : ["xdg-open", [dir]];
  spawn(cmd, args, { detached: true, stdio: "ignore", windowsHide: false }).unref();
  return { dir };
}

/**
 * Windows: la corrida queda fuera del árbol de procesos del panel (cerrar opensoma no la corta) y con una consola
 * OCULTA. Sin consola (lanzada "detached"), cada programa de consola que lancen las herramientas de IA (node,
 * git…) abriría su propia ventana; con una consola oculta la heredan y no aparece nada. El lanzador deja al
 * "cuidador" separado (detached: así no muere con el panel) y termina; el cuidador lanza la corrida con su consola
 * oculta, guarda la salida en el registro y termina con ella.
 */
const SITTER =
  'const{spawn}=require("node:child_process");const fs=require("node:fs");' +
  "const[log,cwd,...a]=process.argv.slice(1);const out=fs.createWriteStream(log,{flags:'a'});" +
  "const c=spawn(process.execPath,a,{cwd,env:process.env,stdio:['ignore','pipe','pipe'],windowsHide:true});" +
  "c.stdout.pipe(out,{end:false});c.stderr.pipe(out,{end:false});" +
  "c.on('error',(e)=>out.end(String(e)+'\\n',()=>process.exit(1)));" +
  "c.on('close',(code)=>out.end(()=>process.exit(code??0)));";
const ORPHAN_LAUNCHER =
  'const{spawn}=require("node:child_process");' +
  `spawn(process.execPath,["-e",${JSON.stringify(SITTER)},...process.argv.slice(1)],{env:process.env,detached:true,stdio:"ignore",windowsHide:true}).unref();`;

/** Lanza el CLI en segundo plano en el proyecto; la salida queda en .opensoma/runs/<id>/cli.log */
/** Cuándo se mandó a retomar cada sesión (ver `launchCli`). */
const resuming = new Map<string, number>();
/** Lo que tarda una sesión retomada en figurar trabajando: en ese rato no se la retoma otra vez. */
const RESUMING_MS = 20_000;

function launchCli(id: string, args: string[], env: Record<string, string> = {}) {
  // Retomar dos veces seguidas (dos toques, la PC y el celular a la vez): el estado sigue «detenida» hasta que el
  // ejecutor arranca, así que el segundo pedido pasaba el control y lanzaba otro ejecutor sobre la misma sesión
  if (args[0] === "run" && args[1] === "resume") {
    if (Date.now() - (resuming.get(id) ?? 0) < RESUMING_MS) throw new ApiError(tr("Esta sesión ya se está retomando: esperá unos segundos."), 409);
    resuming.set(id, Date.now());
  }
  const dir = runDir(id);
  fs.mkdirSync(dir, { recursive: true });
  launchDetached(path.join(dir, "cli.log"), args, env);
}

/**
 * Lanza `opensoma <args>` en segundo plano en el proyecto, separado del panel (sigue aunque se cierre opensoma);
 * la salida se agrega a logFile.
 */
export function launchDetached(logFile: string, args: string[], env: Record<string, string> = {}) {
  const log = fs.openSync(logFile, "a");
  fs.writeSync(log, `\n$ opensoma ${args.join(" ")}  (${new Date().toISOString()})\n`);
  if (process.platform === "win32") {
    // Cerrar opensoma corta el árbol de procesos del panel (taskkill /T): la corrida se lanza a través de un
    // proceso intermedio que termina enseguida, así queda huérfana, fuera de ese árbol, y sigue trabajando.
    fs.closeSync(log);
    spawn(process.execPath, ["-e", ORPHAN_LAUNCHER, logFile, getProjectRoot(), opensomaBin(), ...args], {
      env: { ...process.env, NO_COLOR: "1", ...env },
      stdio: "ignore",
      windowsHide: true,
    }).unref();
    return;
  }
  const child = spawn(process.execPath, [opensomaBin(), ...args], {
    cwd: getProjectRoot(),
    env: { ...process.env, NO_COLOR: "1", ...env },
    detached: true,
    stdio: ["ignore", log, log],
    windowsHide: true,
  });
  child.unref();
  fs.closeSync(log);
}

export type SpecInput = { kind: "notion" | "url" | "file" | "text"; value: string } | null;

/** Una sesión a la vez por proyecto (empezar, retomar o aprobar con otra trabajando mezclaría su trabajo). */
function assertProjectFree(exceptId: string | null, what: string) {
  try {
    assertNoOtherActiveRun(getProjectRoot(), exceptId, what);
  } catch (err) {
    throw new ApiError(err instanceof Error ? err.message : String(err), 409);
  }
}

/** Rama en la que está ahora la carpeta del proyecto y, si es la de una sesión, cuál (para "Parte de"). */
export function currentStart(): { branch: string | null; runId: string | null } {
  const r = spawnSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: getProjectRoot(), encoding: "utf8", windowsHide: true });
  const branch = r.status === 0 ? r.stdout.trim() : null;
  // feature/<sesión> (o opensoma/<sesión>, las de antes)
  const m = branch?.match(/^(?:feature|opensoma)\/([\w-]+)$/);
  const runId = m && fs.existsSync(path.join(runDir(m[1]), "state.json")) ? m[1] : null;
  return { branch, runId };
}

/** Cuánto se espera a que una sesión recién lanzada escriba su estado antes de dejar lanzar otra. */
const STARTING_MS = 30_000;

/**
 * Una sesión que se lanzó hace instantes y todavía no arrancó (tiene su `launch.json` y no su `state.json`, ni se
 * frenó antes de empezar): su id, o `null`.
 */
function startingRun(): string | null {
  const dir = runsDir();
  if (!fs.existsSync(dir)) return null;
  for (const id of fs.readdirSync(dir)) {
    if (!RUN_ID.test(id)) continue;
    const launch = path.join(dir, id, "launch.json");
    try {
      if (fs.existsSync(path.join(dir, id, "state.json")) || !fs.existsSync(launch)) continue;
      if (Date.now() - fs.statSync(launch).mtimeMs < STARTING_MS && !startFailure(id)) return id;
    } catch {
      /* se borró mientras se miraba */
    }
  }
  return null;
}

/**
 * Empieza una sesión. `from`: la sesión anterior cuyo trabajo es el punto de partida (ej. el equipo de front sobre lo
 * que construyó el de backend); sin elegir, parte de donde esté la carpeta del proyecto. `opts.projectTask`: la tarea del
 * tablero del proyecto que trabaja (ya tomada por esta PC): al terminar, la sesión la da por hecha.
 */
/** El id de una sesión nueva (el panel lo elige para poder mostrarla apenas arranca). */
export function newRunId(): string {
  return `${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${randomBytes(2).toString("hex")}`;
}

/** La tarea del tablero del proyecto que va a trabajar una sesión, con quién la tomó (ver `run/project-task.mjs`). */
/** `budgetUsd` y `budgetTokens`: lo que le queda para gastar a la sesión (el tope del frente o de su PC), en dólares y en tokens; null: sin tope */
export type RunProjectTask = { id: string; title: string | null; by: { account: string | null; floor: string | null }; budgetUsd?: number | null; budgetTokens?: number | null };

export function startRun(order: string, spec: SpecInput = null, team: string | null = null, from: string | null = null, opts: { id?: string; projectTask?: RunProjectTask | null; by?: { account: string | null; floor: string | null } | null; help?: Record<string, unknown> | null } = {}): string {
  const text = order.trim();
  if (text.length < 10) throw new ApiError(tr("Escribí una orden un poco más detallada"), 400);
  if (text.length > 4000) throw new ApiError(tr("La orden es demasiado larga (máx. 4000 caracteres)"), 400);
  if (!fs.existsSync(path.join(getProjectRoot(), "team.yaml"))) {
    throw new ApiError(tr("Este proyecto todavía no tiene equipo. Armalo en Equipo → Armar equipo"), 400);
  }
  // Mismo chequeo que el CLI antes de arrancar: sin los datos que piden los packs del equipo los agentes se frenan
  let packs: string[] | null = null;
  try {
    packs = loadTeam(getProjectRoot(), team).packs ?? null;
  } catch {
    /* equipo inválido: lo avisa la validación de abajo */
  }
  const identity = projectIdentityProblem(getProjectRoot(), { packs });
  if (identity) throw new ApiError(identity, 400);
  if (spec) {
    if (spec.value.length > 100_000) throw new ApiError(tr("La especificación es demasiado larga (máx. 100.000 caracteres)"), 400);
    // Archivos: uno por línea (el pedido y el material); cada uno tiene que estar en el proyecto
    if (spec.kind === "file") {
      const files = spec.value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (!files.length) throw new ApiError(tr("Elegí al menos un archivo"), 400);
      const missing = files.filter((f) => !fs.existsSync(path.resolve(getProjectRoot(), f)));
      if (missing.length) throw new ApiError(tr("{n, plural, one {No existe en el proyecto: {list}} other {No existen en el proyecto: {list}}}", { n: missing.length, list: missing.join(", ") }), 400);
      spec = { kind: "file", value: files.join("\n") };
    }
  }
  // Con cuál de los equipos instalados (si no, el por defecto)
  if (team && !listTeams(getProjectRoot()).some((t: { name: string }) => t.name === team)) throw new ApiError(tr("No hay un equipo \"{team}\" instalado", { team }), 400);
  if (from && !fs.existsSync(path.join(runDir(from), "state.json"))) throw new ApiError(tr("No existe la sesión {from}", { from }), 400);
  assertProjectFree(null, tr("empezar otra"));
  // Otra que se lanzó recién y todavía no escribió su estado: `assertProjectFree` no la ve (mira las que ya
  // trabajan). Sin esto, dos pedidos casi juntos lanzaban dos: la segunda la frenaba el motor, pero su carpeta quedaba
  // como una sesión que «no pudo arrancar»
  if (startingRun()) throw new ApiError(tr("Ya se está arrancando una sesión: esperá un momento."), 409);
  const id = opts.id ?? newRunId();
  const env = {
    OPENSOMA_RUN_ID: id,
    ...(team ? { OPENSOMA_RUN_TEAM: team } : {}),
    ...(from ? { OPENSOMA_RUN_FROM: from } : {}),
    ...(opts.projectTask ? { OPENSOMA_RUN_PROJECT_TASK: JSON.stringify(opts.projectTask) } : {}),
    // La ayuda a otra oficina que hace esta sesión (la tomó esta PC sola: `run/help.mjs`)
    ...(opts.help ? { OPENSOMA_RUN_HELP: JSON.stringify(opts.help) } : {}),
    // Quién la lanza (cuenta y PC): con eso, lo que gaste una sesión sin ítem suma a esta PC en el consumo del proyecto
    ...(opts.by?.floor || opts.by?.account ? { OPENSOMA_RUN_BY: JSON.stringify({ account: opts.by.account ?? null, floor: opts.by.floor ?? null }) } : {}),
    ...(spec?.value.trim() ? { OPENSOMA_RUN_SPEC: JSON.stringify({ kind: spec.kind, value: spec.value.trim() }) } : {}),
  };
  // Cómo se lanzó: si el CLI falla antes de arrancar (ej. una integración sin acceso), se reintenta igual
  fs.mkdirSync(runDir(id), { recursive: true });
  fs.writeFileSync(path.join(runDir(id), "launch.json"), JSON.stringify({ args: ["run", text], env }, null, 2));
  launchCli(id, ["run", text], env);
  return id;
}

/**
 * Una sesión que no llegó a arrancar (el CLI se frenó antes de crear su estado): el error del CLI, o null si todavía
 * está arrancando. Se da por frenada si el CLI escribió un error (✗) o si pasó un rato sin estado.
 */
export function startFailure(id: string): string | null {
  const dir = runDir(id);
  if (fs.existsSync(path.join(dir, "state.json"))) return null;
  const log = path.join(dir, "cli.log");
  if (!fs.existsSync(log)) return null;
  const text = fs.readFileSync(log, "utf8");
  // Solo el último intento (cada lanzamiento empieza con "$ opensoma …")
  const last = text.slice(text.lastIndexOf("\n$ opensoma") + 1);
  const error = last
    .split(/\r?\n/)
    .filter((l) => /^\s*✗|^\s*Error:|^\s+Desde la terminal:/.test(l))
    .map((l) => l.trim())
    .join("\n");
  if (error) return error;
  const quiet = Date.now() - fs.statSync(log).mtimeMs;
  return quiet > 3 * 60_000 ? tr("La sesión no llegó a arrancar y el CLI no dejó un error (mirá el registro).") : null;
}

/** Vuelve a lanzar una sesión que no llegó a arrancar, igual que la primera vez. */
export function retryStart(id: string) {
  const dir = runDir(id);
  if (fs.existsSync(path.join(dir, "state.json"))) throw new ApiError(tr("La sesión ya arrancó: usá Retomar"), 409);
  const launch = readJson<{ args: string[]; env: Record<string, string> }>(path.join(dir, "launch.json"));
  if (!launch) throw new ApiError(tr("No sé cómo se lanzó esta sesión: lanzala de nuevo desde Sesiones"), 409);
  assertProjectFree(null, tr("empezar otra"));
  launchCli(id, launch.args, launch.env);
}

function requireStatus(id: string, allowed: string[]) {
  const state = readJson<RunState>(path.join(runDir(id), "state.json"));
  if (!state) throw new ApiError(tr("La sesión no existe"), 404);
  if (!allowed.includes(state.status)) {
    throw new ApiError(tr("La sesión está en estado \"{status}\"", { status: state.status }), 409);
  }
}

/**
 * Después de lanzar el CLI sobre una sesión que ya existe (aprobar, pedir cambios, retomar): espera unos segundos a
 * que arranque. Si el CLI se frena antes (ej. conflictos al armar el equipo), su error vuelve a la pantalla en vez de
 * quedar solo en cli.log, con los botones como si nada hubiera pasado.
 */
export async function confirmLaunched(id: string, before: { status: string; pid?: number | null }, waitMs = 8000) {
  const dir = runDir(id);
  const log = path.join(dir, "cli.log");
  const sizeBefore = fs.existsSync(log) ? fs.statSync(log).size : 0;
  const until = Date.now() + waitMs;
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, 400));
    const state = readJson<RunState>(path.join(dir, "state.json"));
    // Arrancó: cambió el estado o hay un orquestador nuevo trabajando
    if (state && (state.status !== before.status || (state.pid && state.pid !== before.pid))) return;
    // Lo que escribió este intento (desde que se lanzó)
    const text = fs.existsSync(log) ? fs.readFileSync(log, "utf8").slice(sizeBefore) : "";
    const error = text
      .split(/\r?\n/)
      .filter((l) => /^\s*✗|^\s*Error:/.test(l) || (/^\s*·/.test(l) && text.includes("✗")))
      .map((l) => l.trim())
      .join("\n");
    if (error) throw new ApiError(error.replace(/^✗\s*/, ""), 409);
  }
}

/** Estado y orquestador de una sesión antes de lanzar una acción (para saber después si arrancó). */
export function runSnapshot(id: string) {
  const state = readJson<RunState>(path.join(runDir(id), "state.json"));
  return { status: state?.status ?? "", pid: state?.pid ?? null, gate: (state as { gate?: { key?: string } | null } | null)?.gate?.key ?? null };
}

/**
 * Deja en la sesión quién hizo la acción (ver `lib/who.ts`). Es informativo: si no se puede anotar, la acción vale igual.
 */
export function notePerson(id: string, action: string, by: Who, detail: Record<string, string | number | null | undefined> = {}) {
  try {
    recordPersonAction(getProjectRoot(), id, action, by, detail);
  } catch {
    /* sin registro: no frena nada */
  }
}

/** Pull request de la entrega: lo pide el usuario (publicar en GitHub es su decisión). */
export function approveRun(id: string) {
  requireStatus(id, ["waiting_approval"]);
  assertProjectFree(id, tr("aprobar esta"));
  launchCli(id, ["run", "approve", id]);
}

export function rejectRun(id: string, feedback: string) {
  requireStatus(id, ["waiting_approval"]);
  assertProjectFree(id, tr("rechazar esta"));
  if (feedback.trim().length < 5) throw new ApiError(tr("Contá qué hay que cambiar"), 400);
  launchCli(id, ["run", "reject", id, feedback.trim()]);
}

export function resumeRun(id: string) {
  const state = readJson<RunState>(path.join(runDir(id), "state.json"));
  // Una corrida que terminó con tareas sin hacer (versión anterior) también se retoma
  const unfinished = state ? Object.values(state.tasks).some((t) => t.status !== "done") : false;
  const stale = state ? isStale(state, path.join(runDir(id), "events.jsonl")) : false;
  if (!(state?.status === "done" && unfinished) && !stale) requireStatus(id, ["failed", "stopped", "blocked"]);
  assertProjectFree(id, tr("retomar esta"));
  launchCli(id, ["run", "resume", id]);
}

/**
 * Cambia la herramienta/modelo de un rol solo para esta sesión (tool null = lo que dice el equipo) y, si se pide,
 * la vuelve a correr desde ese rol (de planificación) o la retoma.
 */
export async function changeRunRole(id: string, role: string, tool: string | null, model: string | null, rerun: boolean) {
  const root = getProjectRoot();
  try {
    setRunRoleOverride(root, id, role, { tool, model });
    // Sesión andando: el próximo paso del rol ya va con la herramienta nueva, así que su agente se compila ahora
    // (al retomar lo hace el CLI)
    const state = readJson<RunState>(path.join(runDir(id), "state.json"));
    if (state?.status === "running" && isAlive(state.pid)) {
      await buildTeamAsync(root, { frameworkPackRoot: frameworkPackRoot(), runOverrides: { team: state.team ?? null, roles: runRoleOverrides(root, state) } });
    }
    if (!rerun) return;
    if (prepareRerunFromIfPlanning(root, id, role)) {
      assertProjectFree(id, tr("volver a correr esta"));
      launchCli(id, ["run", "resume", id]);
    } else resumeRun(id);
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(err instanceof Error ? err.message : String(err), 400);
  }
}

/** Por qué se frenó la sesión y qué acciones la destraban (null si no está frenada). */
export function runRecovery(id: string) {
  return diagnoseRun(getProjectRoot(), id);
}

/**
 * Indicación de la persona para quien se frenó (un rol o una tarea) y, si se pide, retomar. Con `rerun`, la sesión
 * vuelve a correr desde ese rol de planificación (ej. dijo que no había nada pendiente).
 */
export function guideRun(id: string, text: string, opts: { task?: string | null; role?: string | null; resume: boolean; rerun: boolean }) {
  const root = getProjectRoot();
  try {
    addGuidance(root, id, text, { task: opts.task ?? null, role: opts.role ?? null });
    if (opts.rerun && opts.role) {
      prepareRerunFrom(root, id, opts.role);
      assertProjectFree(id, tr("volver a correr esta"));
      launchCli(id, ["run", "resume", id]);
    } else if (opts.resume) resumeRun(id);
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(err instanceof Error ? err.message : String(err), 400);
  }
}

/** Saltear una tarea que ya no hace falta (cuenta como terminada; queda anotado). */
export function skipRunTask(id: string, task: string, reason: string) {
  try {
    skipTask(getProjectRoot(), id, task, reason);
  } catch (err) {
    throw new ApiError(err instanceof Error ? err.message : String(err), 400);
  }
}

/** Los de planificación se vuelven a correr desde ellos; para los demás alcanza con retomar. */
function prepareRerunFromIfPlanning(root: string, id: string, role: string) {
  try {
    prepareRerunFrom(root, id, role);
    return true;
  } catch (err) {
    if (err instanceof Error && /no es un rol de planificación/.test(err.message)) return false;
    throw err;
  }
}

// ─── Detalle de una tarea (tablero + lo que hizo el equipo) ─────────────────

export type BoardTask = {
  id: string;
  title: string;
  status: string;
  type: string | null;
  priority: string | null;
  labels: string[];
  assignees: string[];
  createdAt: string | null;
  updatedAt: string | null;
  description: string | null;
  acceptanceCriteria: { index: number; text: string; checked: boolean }[];
  definitionOfDone: { index: number; text: string; checked: boolean }[];
  implementationPlan: string | null;
  implementationNotes: string | null;
  finalSummary: string | null;
  comments: { author?: string; text?: string; body?: string; createdAt?: string }[];
  references: string[];
  documentation: string[];
  modifiedFiles: string[];
  dependencies: { id: string; title: string; status: string }[];
  path: string | null;
};

export type TaskHistoryItem = {
  at: string;
  kind: "step" | "handoff" | "question" | "answer" | "verify" | "status";
  role?: string;
  text: string;
  ok?: boolean;
  result?: string | null;
  costUsd?: number | null;
  durationMs?: number | null;
};

/** Lo que muestra el tablero de Backlog.md (`backlog task view --json`) más el historial del equipo en esa tarea. */
export function runTaskDetail(id: string, taskId: string) {
  if (!/^TASK-\d+(\.\d+)?$/i.test(taskId)) throw new ApiError(tr("Id de tarea inválido"), 400);
  const dir = runDir(id);
  const state = readJson<RunState>(path.join(dir, "state.json"));
  const runTask = state?.tasks[taskId] ?? null;

  // Tablero nativo de opensoma (solo lectura)
  let board: BoardTask | null = null;
  let boardError: string | null = null;
  try {
    const root = getProjectRoot();
    const t = getBoardTask(root, taskId);
    const labels = statusLabels(root) as Record<string, string>;
    const all = new Map(listBoardTasks(root).map((x) => [String(x.id), x]));
    board = {
      id: t.id,
      title: t.title,
      status: labels[t.status] ?? t.status,
      type: null,
      priority: null,
      labels: t.labels,
      assignees: [],
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
      description: t.description || null,
      acceptanceCriteria: t.acceptance.map((a: { text: string; done: boolean }, i: number) => ({ index: i + 1, text: a.text, checked: a.done })),
      definitionOfDone: [],
      implementationPlan: null,
      implementationNotes: t.notes.length ? t.notes.map((n: { at: string; text: string }) => `${n.at.slice(0, 16).replace("T", " ")} — ${n.text}`).join("\n\n") : null,
      finalSummary: null,
      comments: [],
      references: [],
      documentation: [],
      modifiedFiles: [],
      dependencies: t.dependsOn.map((d: string) => {
        const n = all.get(d) as { title: string; status: string } | undefined;
        return { id: d, title: n?.title ?? "", status: n ? (labels[n.status] ?? n.status) : "" };
      }),
      path: path.join(root, ".opensoma", "board", "tasks", `${t.id}.md`),
    };
  } catch (err) {
    boardError = err instanceof Error ? err.message : tr("No se pudo leer la tarea del tablero");
  }

  // Historial del equipo en esta tarea (de los eventos de la corrida)
  const history: TaskHistoryItem[] = [];
  const eventsFile = path.join(dir, "events.jsonl");
  if (fs.existsSync(eventsFile)) {
    for (const line of fs.readFileSync(eventsFile, "utf8").split("\n")) {
      let e: RunEvent & Record<string, unknown>;
      try {
        e = JSON.parse(line);
      } catch {
        continue;
      }
      if (e.task !== taskId) continue;
      const at = String(e.at ?? "");
      if (e.type === "step_finished") {
        history.push({
          at,
          kind: "step",
          role: String(e.role ?? ""),
          ok: Boolean(e.ok),
          result: (e.result as string) ?? null,
          costUsd: (e.costUsd as number) ?? null,
          durationMs: (e.durationMs as number) ?? null,
          text: String(e.error ?? e.summary ?? ""),
        });
      } else if (e.type === "handoff") {
        history.push({ at, kind: "handoff", role: `${e.from} → ${e.to}`, text: String(e.text ?? ""), result: String(e.when ?? "") });
      } else if (e.type === "question" || e.type === "answer") {
        history.push({ at, kind: e.type, role: `${e.from} → ${e.to}`, text: String(e.text ?? "") });
      } else if (e.type === "verify") {
        history.push({ at, kind: "verify", ok: Boolean(e.ok), text: String(e.command ?? ""), durationMs: (e.durationMs as number) ?? null });
      } else if (e.type === "task" && (e.status === "blocked" || e.status === "done")) {
        history.push({ at, kind: "status", result: String(e.status), text: String(e.reason ?? "") });
      }
    }
  }
  const costUsd = history.reduce((n, h) => n + (h.kind === "step" ? (h.costUsd ?? 0) : 0), 0);
  return { board, boardError, run: runTask, history, costUsd };
}

/** Detener ya: corta el orquestador y los agentes; lo terminado queda guardado y se puede retomar. */
/** Elimina la sesión: su carpeta, sus tareas del tablero y sus copias. La rama queda salvo `deleteBranch`. */
export function deleteRunNow(id: string, deleteBranch = false) {
  const dir = runDir(id);
  // Sesión que no llegó a arrancar (solo quedó el registro del CLI): alcanza con borrar su carpeta
  if (!fs.existsSync(path.join(dir, "state.json")) || stateDamaged(dir)) {
    if (!fs.existsSync(dir)) throw new ApiError(tr("No existe la sesión {id}", { id }), 404);
    fs.rmSync(dir, { recursive: true, force: true });
    return { id, tasks: 0, branches: [] as string[] };
  }
  try {
    return deleteRun(getProjectRoot(), id, { deleteBranch });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new ApiError(msg, /No existe/.test(msg) ? 404 : 409);
  }
}

export async function stopRunNow(id: string) {
  runDir(id);
  try {
    const state = await stopRun(getProjectRoot(), id);
    return { status: state.status, reason: state.reason };
  } catch (err) {
    throw new ApiError(err instanceof Error ? err.message : String(err), 409);
  }
}

// ─── Tomar el control de un paso (handoff.mjs del motor) ────────────────────

export type StepHandoff = {
  status: "persona" | "devuelto";
  tool: string;
  sessionId: string;
  cwd: string;
  command: { exe: string; args: string[] } | null;
  commandLine: string | null;
  at: string;
};

function stepDirFor(id: string, step: number): string {
  if (!Number.isInteger(step) || step < 1) throw new ApiError(tr("Paso inválido"), 400);
  const dir = stepDirOf(runDir(id), step);
  if (!dir) throw new ApiError(tr("No existe el paso {step} de la sesión", { step }), 404);
  return dir;
}

/** La persona pide el control del paso, o lo devuelve al equipo. */
export function stepControl(id: string, step: number, action: "takeover" | "return") {
  writeControl(stepDirFor(id, step), action);
}

/** Cómo retomar la sesión del paso (null si todavía no se pasó a la persona). */
export function stepHandoff(id: string, step: number): StepHandoff | null {
  const h = readHandoff(stepDirFor(id, step));
  return h ? { ...h, commandLine: h.command ? commandLine(h.command) : null } : null;
}

/**
 * Sin opensoma: abre una ventana de terminal del sistema con la sesión retomada.
 * El comando sale de handoff.json (lo escribió el motor), nunca de lo que mande el navegador.
 */
export function openStepTerminal(id: string, step: number) {
  const dir = stepDirFor(id, step);
  const h = readHandoff(dir);
  if (!h?.command || h.status !== "persona") throw new ApiError(tr("El paso no está en tus manos"), 409);
  const isWin = process.platform === "win32";
  const script = path.join(dir, isWin ? "terminal.cmd" : "terminal.command");
  const line = commandLine(h.command);
  if (isWin) {
    fs.writeFileSync(script, `@echo off\r\ntitle opensoma - paso ${step}\r\ncd /d "${h.cwd}"\r\n${line}\r\n`);
    spawn("cmd.exe", ["/c", "start", '""', `"${script}"`], { detached: true, stdio: "ignore", windowsVerbatimArguments: true }).unref();
  } else {
    fs.writeFileSync(script, `#!/bin/sh\ncd "${h.cwd}"\n${line}\n`, { mode: 0o755 });
    const [cmd, args] = process.platform === "darwin" ? ["open", ["-a", "Terminal", script]] : ["x-terminal-emulator", ["-e", script]];
    spawn(cmd, args, { detached: true, stdio: "ignore" }).unref();
  }
  return { commandLine: line };
}

// ─── Revisión del código por una persona (review.mjs del motor) ─────────────

export type ReviewComment = { file: string; line: number | null; side?: "new" | "old"; code?: string; text: string };

/**
 * Comentarios sobre el diff → tarea de correcciones en el tablero para el rol que hizo ese trabajo.
 * Si la corrida ya no está trabajando, se retoma sola; si está trabajando, el motor la toma antes de terminar;
 * si espera una aprobación, se hace cuando sigue.
 */
export function requestRunChanges(id: string, task: string | null, comments: ReviewComment[]) {
  let r: { taskId: string; role: string; alive: boolean };
  try {
    r = requestChanges(getProjectRoot(), id, { task, comments });
  } catch (err) {
    throw new ApiError(err instanceof Error ? err.message : String(err), 400);
  }
  return { ...r, ...resumeForChanges(id, r.alive) };
}

/**
 * Después de pedir cambios (tareas nuevas en el tablero): si la corrida no está trabajando, se retoma para que el
 * equipo las haga; si espera una aprobación, se hacen cuando la persona apruebe.
 */
export function resumeForChanges(id: string, alive: boolean) {
  const state = readJson<RunState>(path.join(runDir(id), "state.json"));
  // Con otra sesión trabajando, los pedidos quedan en su tablero y se hacen al retomarla (una sesión a la vez)
  let otherWorking = false;
  try {
    assertNoOtherActiveRun(getProjectRoot(), id, tr("retomar esta"));
  } catch {
    otherWorking = true;
  }
  const resumes = !alive && !otherWorking && state !== null && ["done", "failed", "stopped", "blocked", "running"].includes(state.status);
  if (resumes) launchCli(id, ["run", "resume", id]);
  return { resumed: resumes, waiting: state?.status === "waiting_approval", otherWorking };
}

// ─── Relevo entre PCs (run/relay.mjs del motor) ─────────────────────────────

/** Una sesión publicada en el repositorio remoto del proyecto (por esta PC o por otra). */
export type PublishedRun = {
  id: string;
  order: string;
  team: string | null;
  branch: string;
  tasks: { done: number; total: number };
  publishedAt: string | null;
  publishedBy: { account: string | null; floor: string | null };
  /** Ya está en esta PC */
  here: boolean;
  /** Es de esta PC (no una traída) */
  own: boolean;
};

// Hablan con el repositorio remoto (suben o bajan): en un proceso aparte, con tiempo de sobra para una red lenta
const RELAY_MS = 5 * 60_000;
async function relay<T>(fn: string, args: unknown[]): Promise<T> {
  try {
    return await engineCall<T>("run/relay.mjs", fn, [getProjectRoot(), ...args], { timeoutMs: RELAY_MS });
  } catch (err) {
    throw new ApiError(err instanceof Error ? err.message : String(err), 409);
  }
}

/** Publica una sesión terminada (sube su rama y su relevo): lo pide la persona, es un push. */
export function publishRunNow(id: string, by: Who) {
  runDir(id);
  return relay<{ id: string; branch: string; head: string; repo: string }>("publishRun", [id, { by: { account: by.account, floor: by.floor } }]);
}

export function publishedRuns() {
  return relay<PublishedRun[]>("listPublished", []);
}

/** Trae una sesión publicada por otra PC: queda en la lista como terminada, lista para partir de ella. */
export function bringRunNow(id: string) {
  if (!RUN_ID.test(id)) throw new ApiError(tr("Id de corrida inválido"), 400);
  return relay<{ id: string; branch: string; order: string; already: boolean }>("bringRun", [id]);
}
