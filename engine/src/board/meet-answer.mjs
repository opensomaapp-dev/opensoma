/**
 * **El Vos que contesta en Meet.** Alguien le habla a esta oficina por Meet (otra oficina desde su PC, o la persona
 * desde el celular): la IA por defecto de esta PC contesta con lo que esta oficina sabe, haya o no una persona que atendió.
 * Lo que tiene a la vista para contestar:
 *
 *  - el **tablero del proyecto** (los frentes de esta oficina, cómo viene el proyecto contra su fecha), si el proyecto
 *    se comparte entre PCs;
 *  - las **tareas del equipo** en esta PC (el tablero de las sesiones) y **cómo están las sesiones**;
 *  - los **archivos del proyecto** (su carpeta de trabajo): puede abrirlos para buscar la respuesta.
 *
 * Una pregunta sobre cómo viene se contesta con el tablero, sin IA (al instante). Lo demás, con la IA, en un paso de
 * **solo lectura** (no toca el proyecto ni ninguna sesión). Si no sabe, lo dice: no inventa.
 *
 * Agnóstico: no sabe de qué trata el proyecto; contesta con el tablero y con lo que lee.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { hostname } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { loadTeam } from "../team/build.mjs";
import { readPreferences } from "../lib/preferences.mjs";
import { dispatcherAgent } from "../run/dispatch.mjs";
import { runStep as defaultRunStep } from "../run/runners.mjs";
import { listTasks } from "./store.mjs";
import { officeStatus, statusAnswer, STATUS_QUESTION } from "./request-auto.mjs";
import { sharedBoard } from "./shared.mjs";

const TIMEOUT_MS = 6 * 60 * 1000;
const STATUS_ES = { running: "trabajando", waiting_approval: "espera tu aprobación", blocked: "frenada", done: "terminada", stopped: "detenida", failed: "falló", starting: "arrancando" };
const TASK_ES = { todo: "sin empezar", doing: "en curso", done: "hecha" };

/** Las sesiones de esta PC, las más nuevas primero: qué se pidió y cómo están (hasta `max`). */
export function sessionsSummary(projectRoot, max = 6) {
  const dir = join(projectRoot, ".opensoma", "runs");
  let ids = [];
  try {
    ids = readdirSync(dir);
  } catch {
    return [];
  }
  const out = [];
  for (const id of ids) {
    try {
      const s = JSON.parse(readFileSync(join(dir, id, "state.json"), "utf8"));
      const tasks = Object.values(s.tasks ?? {});
      out.push({ id, order: String(s.order ?? "").split("\n")[0].slice(0, 160), status: String(s.status ?? ""), at: String(s.updatedAt ?? s.createdAt ?? ""), done: tasks.filter((t) => t.status === "done").length, total: tasks.length });
    } catch {
      /* una sesión a medio escribir no cuenta */
    }
  }
  return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, max);
}

/** Lo que esta oficina sabe de sí misma, en texto: las sesiones y las tareas del equipo en esta PC. */
export function officeContext(projectRoot) {
  const lines = [];
  const sessions = sessionsSummary(projectRoot);
  if (sessions.length) {
    lines.push("## Las sesiones de esta oficina (la más nueva primero)", "");
    for (const s of sessions) lines.push(`- ${s.id} [${STATUS_ES[s.status] ?? s.status}]${s.total ? ` ${s.done} de ${s.total} tareas hechas` : ""}: ${s.order}`);
    lines.push("");
  }
  let tasks = [];
  try {
    tasks = listTasks(projectRoot);
  } catch {
    tasks = [];
  }
  if (tasks.length) {
    lines.push("## Las tareas del equipo en esta PC (las últimas)", "");
    for (const t of tasks.slice(-25)) lines.push(`- ${t.id} [${TASK_ES[t.status] ?? t.status}] ${t.title}`);
    lines.push("");
  }
  return lines;
}

/** Cómo viene esta oficina sin tablero compartido: con sus sesiones y sus tareas. */
function localStatus(projectRoot, floor) {
  const sessions = sessionsSummary(projectRoot, 3);
  let tasks = [];
  try {
    tasks = listTasks(projectRoot);
  } catch {
    tasks = [];
  }
  if (!sessions.length && !tasks.length) return `${floor} todavía no tiene sesiones ni tareas en este proyecto.`;
  const lines = [];
  if (tasks.length) lines.push(`${floor}: ${tasks.filter((t) => t.status === "done").length} de ${tasks.length} tareas hechas.`);
  for (const s of sessions) lines.push(`- Sesión ${s.id}: ${STATUS_ES[s.status] ?? s.status}${s.total ? ` (${s.done} de ${s.total} tareas)` : ""} — ${s.order}`);
  return lines.join("\n");
}

/** Lo que se le pide a la IA: la pregunta, lo que se venían diciendo y lo que esta oficina sabe. */
export function meetAnswerPrompt({ text, history = [], floor, fronts = [], status = null, context = [] }) {
  const said = history.slice(-10).map((h) => `- ${h.mine ? floor : "Quien pregunta"}: ${String(h.text ?? "").replace(/\s+/g, " ").slice(0, 300)}`);
  return [
    `# Te hablan por Meet a la oficina ${floor}`,
    "",
    "Sos quien atiende esta oficina de un proyecto. Alguien te está hablando por chat (otra oficina del proyecto, o la " +
      "persona de esta oficina desde su celular). Contestá vos, que sos el agente de esta oficina, **con lo que esta oficina " +
      "sabe**: lo de abajo y los archivos del proyecto (tu carpeta de trabajo), que podés abrir para buscar la respuesta. " +
      "Es de solo lectura: no modifiques nada, no crees tareas, no lances nada.",
    "",
    ...(said.length ? ["## Lo que se venían diciendo", "", ...said, ""] : []),
    "## Lo que te preguntan ahora",
    "",
    "```",
    String(text ?? "").trim(),
    "```",
    "",
    ...(fronts.length
      ? ["## Los ítems de esta oficina en el tablero del proyecto", "", ...fronts.map((t) => `- ${t.id} [${t.status === "done" ? "terminado" : t.status === "doing" ? "en curso" : "sin empezar"}] ${t.title}${t.deliverables ? ` — entrega: ${t.deliverables}` : ""}`), ""]
      : []),
    ...(status?.project
      ? [
          "## Cómo viene el proyecto (del tablero)",
          "",
          `- Ítems: ${status.project.done} terminados, ${status.project.doing} en curso, ${status.project.todo} sin empezar (de ${status.project.total}).`,
          `- Fecha objetivo: ${status.project.deadline ?? "sin fecha"}${status.project.deadline ? ` (faltan ${status.project.daysLeft} días)` : ""}.`,
          "",
        ]
      : []),
    ...context,
    "## Cómo contestar",
    "",
    "- Corto y directo, como en un chat: de una a seis oraciones, en el idioma en que te preguntan.",
    "- Con datos de acá: nombres de archivos, ids de tareas o de ítems, estados. Si es un archivo, decí su ruta.",
    "- Si es un saludo o una charla («hola», «¿cómo estás?»), contestá con naturalidad, en una oración, y ofrecé ayuda con el proyecto.",
    "- Si no lo sabés o no lo encontrás, decilo así y que lo va a contestar la persona de esta oficina. **No inventes.**",
    "",
    'Terminá con UNA línea `RESPUESTA:` seguida de un JSON, sin nada después: `RESPUESTA: {"texto": "<tu respuesta>"}`',
  ].join("\n");
}

/** Lee la respuesta de la IA; null si no la dio. */
export function readMeetAnswer(text) {
  const line = String(text ?? "")
    .split(/\r?\n/)
    .reverse()
    .find((l) => /^\s*RESPUESTA:\s*\{/.test(l));
  if (!line) return null;
  try {
    const body = JSON.parse(line.slice(line.indexOf("{")))?.texto;
    return typeof body === "string" && body.trim().length >= 2 ? body.trim().slice(0, 1900) : null;
  } catch {
    return null;
  }
}

/**
 * Contesta lo que le preguntan a esta oficina por Meet.
 * @param {string} projectRoot
 * @param {{ text: string, history?: { mine: boolean, text: string }[], floor?: string|null, runStep?: Function, prefs?: object }} input
 *   `history`: lo que se venían diciendo (`mine`: lo dijo esta oficina)
 * @returns {Promise<{ text: string, kind: "tablero"|"ia"|"no" }>}  `no`: no supo (el texto lo dice)
 */
export async function answerMeet(projectRoot, { text, history = [], floor = null, runStep = defaultRunStep, prefs = readPreferences() } = {}) {
  const me = floor ?? hostname();
  const question = String(text ?? "").trim();
  const dontKnow = { text: "Eso no lo sé con lo que tengo acá: lo contesta la persona de esta oficina cuando vuelva.", kind: "no" };
  if (question.length < 2) return dontKnow;
  let board = null;
  try {
    const b = sharedBoard(projectRoot);
    board = b?.shared ? b : null;
  } catch {
    board = null; // sin repositorio remoto o sin conexión: se contesta con lo de esta PC
  }
  // Cómo viene: lo dice el tablero (o, sin él, las sesiones y las tareas de esta PC), sin esperar a la IA
  if (STATUS_QUESTION.test(question)) return { text: board ? statusAnswer({ text: question }, board, me) : localStatus(projectRoot, me), kind: "tablero" };
  let agent = prefs?.defaultTool ? { tool: prefs.defaultTool, model: prefs.defaultModel ?? null } : null;
  if (!agent) {
    try {
      agent = dispatcherAgent(loadTeam(projectRoot), prefs);
    } catch {
      agent = null;
    }
  }
  if (!agent) return dontKnow;
  const fronts = board ? (board.tasks ?? []).filter((t) => [t.claim?.floor, t.doneBy?.floor, t.assignedTo].includes(me)) : [];
  const stepDir = join(projectRoot, ".opensoma", "tablero", "meet", `${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`);
  try {
    const res = await runStep({
      tool: agent.tool,
      model: agent.model,
      agent: null,
      roleId: "oficina",
      prompt: meetAnswerPrompt({ text: question, history, floor: me, fronts, status: board ? officeStatus(board, me) : null, context: officeContext(projectRoot) }),
      promptFile: join(stepDir, "prompt.md"),
      logFile: join(stepDir, "output.log"),
      cwd: projectRoot,
      boardRoot: projectRoot,
      access: "read-only",
      mcp: [],
      timeoutMs: TIMEOUT_MS,
      idleMs: TIMEOUT_MS,
    });
    const answer = res.ok ? readMeetAnswer(res.text) : null;
    return answer ? { text: answer, kind: "ia" } : dontKnow;
  } catch {
    return dontKnow;
  }
}

/** ¿Hay con qué contestar? (un equipo o una IA por defecto: sin eso, solo se contesta cómo viene) */
export function canAnswerMeet(projectRoot, prefs = readPreferences()) {
  if (prefs?.defaultTool) return true;
  try {
    return Boolean(dispatcherAgent(loadTeam(projectRoot), prefs));
  } catch {
    return existsSync(join(projectRoot, "team.yaml"));
  }
}
