/**
 * **El Vos que contesta solo.** A esta oficina le llegó un pedido de otra (`board/shared.mjs`, `requests`) y nadie lo
 * respondió todavía: antes de esperar a que una persona se siente, la IA por defecto de esta PC **mira lo que su
 * equipo ya hizo** (los frentes de esta oficina y los archivos del proyecto) y decide una de tres cosas:
 *
 *  - **lo tiene** → responde el pedido, con los archivos del proyecto donde está;
 *  - **todavía no está, pero lo va a entregar un frente** de esta oficina → lo deja en espera de ese frente (y se
 *    responde solo cuando termine);
 *  - **es una pregunta sobre cómo viene esta oficina** (el avance, si llega con la fecha, en qué está cada frente) →
 *    la responde con el tablero, que es lo que sabe esta oficina de su marcha;
 *  - **no sabe** → no hace nada: queda para la persona.
 *
 * Sin una IA que pueda contestar (no hay herramienta, falló o no supo), una pregunta sobre la marcha se responde igual
 * con los números del tablero (`statusAnswer`): otra oficina no se queda esperando por algo que el tablero ya dice.
 *
 * Es un paso de **solo lectura** (no toca el proyecto ni ninguna sesión), se intenta **una sola vez** por pedido y se
 * puede apagar (`setAutoAnswer`). Los archivos que nombra se entregan solo si existen en el proyecto. La respuesta
 * queda marcada como automática: quien la recibe sabe que no la revisó una persona.
 *
 * Agnóstico: no sabe qué se pide ni de qué trata el proyecto; decide con el tablero y con lo que lee.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { loadTeam } from "../team/build.mjs";
import { readPreferences } from "../lib/preferences.mjs";
import { dispatcherAgent } from "../run/dispatch.mjs";
import { runStep as defaultRunStep } from "../run/runners.mjs";
import { once } from "./requests.mjs";
import { answerRequest, holdRequest, sharedBoard } from "./shared.mjs";

const TIMEOUT_MS = 8 * 60 * 1000;
const dir = (projectRoot) => join(projectRoot, ".opensoma", "tablero", "pedidos");
const configFile = (projectRoot) => join(dir(projectRoot), "config.json");

/** ¿Esta oficina contesta sola lo que ya tiene? (sí, salvo que se haya apagado en esta PC) */
export function autoAnswerEnabled(projectRoot) {
  try {
    return JSON.parse(readFileSync(configFile(projectRoot), "utf8"))?.auto !== false;
  } catch {
    return true;
  }
}

/** Prende o apaga que esta oficina conteste sola (vale para esta PC y este proyecto). */
export function setAutoAnswer(projectRoot, on) {
  mkdirSync(dir(projectRoot), { recursive: true });
  writeFileSync(configFile(projectRoot), `${JSON.stringify({ auto: Boolean(on) }, null, 2)}\n`);
  return { auto: Boolean(on) };
}

/** Cómo viene esta oficina, con los números del tablero (para la IA y para contestar sin ella). */
export function officeStatus(board, floor) {
  const p = board?.insight?.progress ?? null;
  const health = new Map((board?.insight?.fronts ?? []).map((f) => [f.id, f]));
  const mine = (board?.tasks ?? []).filter((t) => [t.claim?.floor, t.doneBy?.floor, t.assignedTo].includes(floor));
  return {
    fronts: mine.map((t) => ({ id: t.id, title: t.title, status: t.status, state: health.get(t.id)?.state ?? null })),
    project: p ? { total: p.total, done: p.done, doing: p.doing, todo: p.todo, deadline: p.deadline, daysLeft: p.daysLeft, late: p.late, etaAt: p.etaAt } : null,
  };
}

const STATE_ES = { done: "terminado", doing: "en curso", quota: "frenado por falta de cupo", person: "esperando a una persona", cap: "llegó a su tope de gasto", blocked: "esperando otro frente", ready: "listo para empezar" };
const STATE_EN = { done: "done", doing: "in progress", quota: "stopped for lack of quota", person: "waiting for a person", cap: "reached its spending cap", blocked: "waiting for another front", ready: "ready to start" };

/** ¿El pedido pregunta cómo viene la oficina (el avance, los tiempos, en qué está)? */
export const STATUS_QUESTION = /c[oó]mo (va|van|iban|viene|vienen|ven[ií]an|est[aá]n|anda|andan)\b|avance|progreso|llega(n|mos|ban)? (con el tiempo|a tiempo|a la fecha|en fecha)|a tiempo|plazo|fecha (de entrega|objetivo|l[ií]mite)|atrasad|en qu[eé] (est[aá]n|anda)|novedades|how('s| is| are) (it|the|you|things)|progress|on time|deadline|behind schedule/i;

/** La respuesta a «¿cómo vienen?» con los números del tablero, sin IA. En inglés si el pedido parece en inglés. */
export function statusAnswer(request, board, floor) {
  const said = String(request?.text ?? "");
  const en = /\b(how|are|you|the|on time|progress|status|deadline)\b/i.test(said) && !/[áéíóúñ¿]|\b(c[oó]mo|van|vienen|est[aá]n|fecha|avance)\b/i.test(said);
  const { fronts, project } = officeStatus(board, floor);
  const lines = [];
  const names = en ? STATE_EN : STATE_ES;
  if (fronts.length) {
    const done = fronts.filter((f) => f.status === "done").length;
    lines.push(en ? `${floor}: ${done} of ${fronts.length} fronts done.` : `${floor}: ${done} de ${fronts.length} frentes terminados.`);
    for (const f of fronts.slice(0, 8)) lines.push(`- ${f.id} ${f.title}: ${names[f.state ?? ""] ?? f.status}`);
  } else lines.push(en ? `${floor} has no fronts on the project board yet.` : `${floor} todavía no tiene frentes en el tablero del proyecto.`);
  if (project?.total) {
    lines.push(en ? `Whole project: ${project.done} of ${project.total} fronts done, ${project.doing} in progress.` : `Todo el proyecto: ${project.done} de ${project.total} frentes terminados, ${project.doing} en curso.`);
    if (project.deadline) {
      const when = project.late === true ? (en ? "at this pace it does not make the date" : "a este ritmo no llega a la fecha") : project.late === false ? (en ? "at this pace it makes the date" : "a este ritmo llega a la fecha") : en ? "there is no pace to measure yet" : "todavía no hay ritmo para medir si llega";
      lines.push(en ? `Target date ${project.deadline} (${project.daysLeft} days left): ${when}.` : `Fecha objetivo ${project.deadline} (faltan ${project.daysLeft} días): ${when}.`);
    } else lines.push(en ? "The project has no target date." : "El proyecto no tiene fecha objetivo.");
  }
  return lines.join("\n");
}

/** Lo que se le pide a la IA: el pedido, los frentes de esta oficina, cómo viene y cómo contestar. */
export function autoAnswerPrompt({ request, fronts, floor, status = null }) {
  const list = fronts.length
    ? fronts.map((t) => `- ${t.id} [${t.status === "done" ? "terminado" : t.status === "doing" ? "en curso" : "sin empezar"}] ${t.title}${t.deliverables ? ` — entrega: ${t.deliverables}` : ""}${t.note ? ` — nota: ${t.note}` : ""}`)
    : ["- (esta oficina no tiene frentes en el tablero del proyecto)"];
  return [
    `# Pedido ${request.id} de ${request.from?.floor ?? "otra oficina"} a ${floor}`,
    "",
    "Sos quien atiende esta oficina de un proyecto que se trabaja entre varias. Otra oficina necesita algo de esta para poder seguir. " +
      "Fijate si **ya está hecho acá**: mirá los frentes de esta oficina y los archivos del proyecto (tu carpeta de trabajo). " +
      "Es de solo lectura: no modifiques nada ni crees tareas.",
    "",
    "## Lo que piden",
    "",
    "```",
    String(request.text ?? "").trim(),
    "```",
    "",
    "## Los frentes de esta oficina",
    "",
    ...list,
    "",
    ...(status?.project
      ? [
          "## Cómo viene el proyecto (del tablero)",
          "",
          `- Frentes: ${status.project.done} terminados, ${status.project.doing} en curso, ${status.project.todo} sin empezar (de ${status.project.total}).`,
          `- Fecha objetivo: ${status.project.deadline ?? "sin fecha"}${status.project.deadline ? ` (faltan ${status.project.daysLeft} días)` : ""}.`,
          `- A este ritmo: ${status.project.late === true ? "no llega a la fecha" : status.project.late === false ? "llega a la fecha" : "todavía no hay ritmo para medirlo"}${status.project.etaAt ? ` (terminaría el ${status.project.etaAt.slice(0, 10)})` : ""}.`,
          ...(status.fronts.length ? ["- Los de esta oficina:", ...status.fronts.map((f) => `  - ${f.id} ${f.title}: ${STATE_ES[f.state ?? ""] ?? f.status}`)] : []),
          "",
        ]
      : []),
    "## Cómo contestar",
    "",
    "Si lo que preguntan es **cómo viene esta oficina** (el avance, si llegan con el tiempo, en qué está cada frente), contestalo con los datos de arriba como `tiene`, con `archivos` vacío.",
    "",
    "Terminá con UNA línea `RESPUESTA:` seguida de un JSON, sin nada después:",
    "",
    '- Si ya está hecho y lo encontraste: `RESPUESTA: {"estado": "tiene", "texto": "<lo que pidieron, o dónde está y cómo usarlo>", "archivos": ["ruta/del/proyecto.ext"]}` ' +
      "(en `archivos`, solo rutas que existan en el proyecto, relativas a su carpeta; puede ir vacío si la respuesta es un dato).",
    '- Si todavía no está pero lo va a entregar un frente de la lista que no terminó: `RESPUESTA: {"estado": "espera", "frente": "P-<n>", "texto": "<qué falta>"}`.',
    '- Si no lo encontrás o no estás seguro: `RESPUESTA: {"estado": "no"}`. No inventes: una respuesta equivocada frena a la otra oficina.',
  ].join("\n");
}

/**
 * Lee la respuesta de la IA. Solo acepta lo que cierra con el tablero: un frente de esta oficina sin terminar para
 * «espera», y un texto para «tiene».
 * @returns {{ kind: "tiene", text: string, files: string[] } | { kind: "espera", front: string, text: string|null } | { kind: "no" }}
 */
export function readAutoAnswer(text, fronts) {
  const line = String(text ?? "")
    .split(/\r?\n/)
    .reverse()
    .find((l) => /^\s*RESPUESTA:\s*\{/.test(l));
  if (!line) return { kind: "no" };
  let v;
  try {
    v = JSON.parse(line.slice(line.indexOf("{")));
  } catch {
    return { kind: "no" };
  }
  const body = typeof v?.texto === "string" ? v.texto.trim() : "";
  if (v?.estado === "tiene" && body.length >= 3) return { kind: "tiene", text: body.slice(0, 3600), files: (Array.isArray(v.archivos) ? v.archivos : []).map(String).slice(0, 20) };
  if (v?.estado === "espera" && fronts.some((t) => t.id === v.frente && t.status !== "done")) return { kind: "espera", front: String(v.frente), text: body ? body.slice(0, 500) : null };
  return { kind: "no" };
}

/**
 * Intenta contestar sola los pedidos sin responder que le llegaron a esta oficina (una vez cada uno).
 * @param {string} projectRoot
 * @param {{ by?: { account?: string|null, floor?: string|null }, runStep?: Function, prefs?: object }} [opts]
 * @returns {Promise<{ id: string, kind: "tiene"|"espera"|"tablero"|"no"|"error" }[]>}
 */
export async function autoAnswerRequests(projectRoot, { by = {}, runStep = defaultRunStep, prefs = readPreferences() } = {}) {
  if (!autoAnswerEnabled(projectRoot)) return [];
  const me = { account: by.account ?? null, floor: by.floor ?? hostname() };
  const board = sharedBoard(projectRoot);
  const open = (board.requests ?? []).filter((r) => r.status === "open" && r.from?.floor !== me.floor && (!r.to || r.to === me.floor));
  if (!open.length) return [];
  let agent = prefs?.defaultTool ? { tool: prefs.defaultTool, model: prefs.defaultModel ?? null } : null;
  if (!agent) {
    try {
      agent = dispatcherAgent(loadTeam(projectRoot), prefs);
    } catch {
      agent = null; // sin equipo ni IA por defecto: queda para la persona
    }
  }
  /** Una pregunta sobre cómo viene la oficina: se responde con el tablero (sin IA). */
  const byBoard = (r) => {
    if (!STATUS_QUESTION.test(r.text ?? "")) return false;
    answerRequest(projectRoot, r.id, { text: statusAnswer(r, board, me.floor), files: [], by: me, auto: true });
    return true;
  };
  if (!agent) {
    const out = [];
    for (const r of open) if (once(projectRoot, `${r.id}.intento`)) out.push({ id: r.id, kind: byBoard(r) ? "tablero" : "no" });
    return out;
  }
  // Los frentes de esta oficina: los que tiene, terminó o le tocan
  const fronts = (board.tasks ?? []).filter((t) => [t.claim?.floor, t.doneBy?.floor, t.assignedTo].includes(me.floor));
  const status = officeStatus(board, me.floor);
  const out = [];
  for (const r of open) {
    if (!once(projectRoot, `${r.id}.intento`)) continue;
    const stepDir = join(dir(projectRoot), `${r.id}-${randomBytes(3).toString("hex")}`);
    try {
      const res = await runStep({
        tool: agent.tool,
        model: agent.model,
        agent: null,
        roleId: "oficina",
        prompt: autoAnswerPrompt({ request: r, fronts, floor: me.floor, status }),
        promptFile: join(stepDir, "prompt.md"),
        logFile: join(stepDir, "output.log"),
        cwd: projectRoot,
        boardRoot: projectRoot,
        access: "read-only",
        mcp: [],
        timeoutMs: TIMEOUT_MS,
        idleMs: TIMEOUT_MS,
      });
      const a = res.ok ? readAutoAnswer(res.text, fronts) : { kind: "no" };
      if (a.kind === "tiene") {
        const files = a.files.filter((f) => !f.includes("..") && existsSync(join(projectRoot, f)));
        answerRequest(projectRoot, r.id, { text: a.text, files, by: me, auto: true });
      } else if (a.kind === "espera") holdRequest(projectRoot, r.id, { front: a.front, text: a.text, by: me });
      else if (byBoard(r)) {
        out.push({ id: r.id, kind: "tablero" });
        continue;
      }
      out.push({ id: r.id, kind: a.kind });
    } catch {
      // Otra oficina lo respondió antes, se cortó la red, la herramienta falló: si pregunta cómo viene, lo dice el
      // tablero; si no, queda para la persona
      let answered = false;
      try {
        answered = byBoard(r);
      } catch {
        answered = false;
      }
      out.push({ id: r.id, kind: answered ? "tablero" : "error" });
    }
  }
  return out;
}
