/**
 * **El Vos que contesta solo.** A esta oficina le llegó un pedido de otra (`board/shared.mjs`, `requests`) y nadie lo
 * respondió todavía: antes de esperar a que una persona se siente, la IA por defecto de esta PC **mira lo que su
 * equipo ya hizo** (los frentes de esta oficina y los archivos del proyecto) y decide una de tres cosas:
 *
 *  - **lo tiene** → responde el pedido, con los archivos del proyecto donde está;
 *  - **todavía no está, pero lo va a entregar un frente** de esta oficina → lo deja en espera de ese frente (y se
 *    responde solo cuando termine);
 *  - **no sabe** → no hace nada: queda para la persona.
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

/** Lo que se le pide a la IA: el pedido, los frentes de esta oficina y cómo contestar. */
export function autoAnswerPrompt({ request, fronts, floor }) {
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
    "## Cómo contestar",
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
 * @returns {Promise<{ id: string, kind: "tiene"|"espera"|"no"|"error" }[]>}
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
  if (!agent) return [];
  // Los frentes de esta oficina: los que tiene, terminó o le tocan
  const fronts = (board.tasks ?? []).filter((t) => [t.claim?.floor, t.doneBy?.floor, t.assignedTo].includes(me.floor));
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
        prompt: autoAnswerPrompt({ request: r, fronts, floor: me.floor }),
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
      out.push({ id: r.id, kind: a.kind });
    } catch {
      // Otra oficina lo respondió antes, se cortó la red, la herramienta falló: queda para la persona
      out.push({ id: r.id, kind: "error" });
    }
  }
  return out;
}
