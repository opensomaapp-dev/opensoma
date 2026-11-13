import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { attachmentsPrompt, claimAttachments, imagePaths } from "./attachments.mjs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { loadRunTeam } from "../team/build.mjs";
import { toolChain } from "../team/spec.mjs";
import { agentName } from "../team/render.mjs";
import { isAlive, loadRun, roleWorkingNow, runsDir } from "./engine.mjs";
import { canResume, runStep as defaultRunStep, usableTools } from "./runners.mjs";
import { secretsOutOfScope } from "../lib/secret-scope.mjs";
import { detectAuthFailure, detectUsageLimit } from "./limits.mjs";
import * as versions from "./workspace/versions.mjs";
import { cleanAnswer, isInternalActivity } from "./activity-filter.mjs";

/**
 * Chat con un agente del equipo desde el Revisor (como el chat de un editor): la persona le pasa, por ejemplo, un
 * error de la terminal; el agente (el rol que eligió, en su herramienta) lo revisa y corrige en el proyecto, y responde.
 * Cada mensaje es un paso del agente con la conversación anterior como contexto. Vive en la corrida:
 * .opensoma/runs/<corrida>/chats/<chat>/ (conversacion.json y actividad.jsonl).
 */

const STEP_TIMEOUT_MS = 30 * 60_000;
const STEP_IDLE_MS = 20 * 60_000;
const ID = /^[a-z0-9]{8}$/;

const chatsDir = (projectRoot, runId) => join(runsDir(projectRoot), runId, "chats");
export const chatDir = (projectRoot, runId, id) => {
  if (!ID.test(String(id))) throw new Error(`Chat inválido: ${id}`);
  return join(chatsDir(projectRoot, runId), id);
};
const readJson = (p) => {
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return null;
  }
};

/** Crea un chat con un rol del equipo (todavía sin mensajes). */
export function createChat(projectRoot, runId, role) {
  const run = loadRun(projectRoot, runId);
  const team = loadRunTeam(projectRoot, run);
  if (!team.roles.some((r) => r.id === role)) throw new Error(`El equipo no tiene el rol ${role}`);
  const id = randomUUID().replace(/-/g, "").slice(0, 8);
  const dir = chatDir(projectRoot, runId, id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "conversacion.json"), JSON.stringify({ id, role, createdAt: new Date().toISOString(), status: "lista", messages: [] }, null, 2));
  return id;
}

export function readChat(projectRoot, runId, id) {
  const dir = chatDir(projectRoot, runId, id);
  const chat = readJson(join(dir, "conversacion.json"));
  if (!chat) return null;
  const activity = (existsSync(join(dir, "actividad.jsonl")) ? readFileSync(join(dir, "actividad.jsonl"), "utf8") : "")
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .slice(-200);
  return { ...chat, activity };
}

export function listChats(projectRoot, runId) {
  const root = chatsDir(projectRoot, runId);
  if (!existsSync(root)) return [];
  return readdirSync(root)
    .filter((d) => ID.test(d))
    .map((d) => readJson(join(root, d, "conversacion.json")))
    .filter(Boolean)
    .map((c) => ({ id: c.id, role: c.role, status: c.status, createdAt: c.createdAt, title: c.messages.find((m) => m.from === "persona")?.text.slice(0, 80) ?? "(nuevo)" }))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

function save(projectRoot, runId, id, patch) {
  const p = join(chatDir(projectRoot, runId, id), "conversacion.json");
  const next = { ...readJson(p), ...patch };
  writeFileSync(p, JSON.stringify(next, null, 2));
  return next;
}

/**
 * ¿Ese rol está con un paso de la sesión ahora? Mientras trabaja no se le puede escribir: el chat correría su
 * herramienta a la vez, sobre los mismos archivos, y se pisarían.
 */
export function roleBusy(projectRoot, runId, roleId) {
  try {
    const state = loadRun(projectRoot, runId);
    return state.status === "running" && isAlive(state.pid) && roleWorkingNow(projectRoot, runId, roleId);
  } catch {
    return false;
  }
}

/** La persona escribe (y puede adjuntar archivos ya subidos, por id): queda pendiente hasta que corre el agente. */
export function addMessage(projectRoot, runId, id, text, attachmentIds = []) {
  const t = String(text ?? "").trim();
  if (!t && !attachmentIds.length) throw new Error("Escribí el mensaje");
  const chat = readChat(projectRoot, runId, id);
  if (!chat) throw new Error("No existe ese chat");
  if (chat.status === "trabajando") throw new Error("El agente todavía está respondiendo el mensaje anterior");
  if (roleBusy(projectRoot, runId, chat.role)) throw new Error(`${chat.role} está trabajando en la sesión: escribile cuando termine su paso`);
  const adjuntos = claimAttachments(projectRoot, attachmentIds);
  const message = { from: "persona", text: t, at: new Date().toISOString(), ...(adjuntos.length ? { adjuntos } : {}) };
  return save(projectRoot, runId, id, { status: "pendiente", messages: [...chat.messages, message] });
}

function promptFor(state, chat, roleId, projectRoot) {
  const last = chat.messages.at(-1);
  const before = chat.messages.slice(0, -1);
  const L = [
    `# Chat con una persona (sos ${roleId} del equipo)`,
    "",
    "Una persona del equipo te escribe desde el Revisor de opensoma mientras revisa la entrega de una corrida.",
    `El proyecto es la carpeta actual (${state.integrationDir}). Si te pide revisar o corregir algo (por ejemplo un error de la`,
    "terminal), investigá la causa en el proyecto y corregilo en los archivos; si hace falta, corré los comandos para comprobarlo.",
    "No hagas cambios que no tengan que ver con lo que te pide. Contestá en el idioma de la persona, claro y corto:",
    "qué encontraste, qué cambiaste (archivos) y si queda algo que tenga que hacer ella (por ejemplo una clave o un dato).",
    "",
  ];
  if (state.order) L.push("## Para qué es este proyecto (la orden de la corrida)", "", String(state.order).slice(0, 3000), "");
  if (before.length) {
    L.push("## La conversación hasta ahora", "");
    for (const m of before) L.push(`**${m.from === "persona" ? "Persona" : `${m.role ?? roleId} (vos)`}:**`, "", m.text, ...(m.adjuntos?.length ? [`(adjuntó: ${m.adjuntos.map((a) => a.nombre).join(", ")})`] : []), "");
  }
  L.push("## El mensaje de ahora", "", last.text || "(sin texto: mirá los archivos que adjuntó)", attachmentsPrompt(projectRoot, last.adjuntos), "", "Cuando termines, cerrá con la línea:", "RESULTADO: ok");
  return L.join("\n");
}

/**
 * El mensaje de ahora, para una herramienta que **retoma** la sesión del chat: ya tiene la conversación y lo que leyó
 * del proyecto, así que alcanza con lo nuevo (mandarle todo de nuevo la hace releer y tarda más).
 */
function followUpFor(chat, projectRoot) {
  const last = chat.messages.at(-1);
  return [
    "# La persona te sigue escribiendo (el mismo chat)",
    "",
    "Seguí con las mismas reglas de antes: no hagas cambios que no tengan que ver con lo que te pide y contestá claro y corto.",
    "",
    "## El mensaje de ahora",
    "",
    last.text || "(sin texto: mirá los archivos que adjuntó)",
    attachmentsPrompt(projectRoot, last.adjuntos),
    "",
    "Cuando termines, cerrá con la línea:",
    "RESULTADO: ok",
  ].join("\n");
}

/**
 * Corre el agente para el último mensaje de la persona y guarda su respuesta.
 *
 * Desde el segundo mensaje **retoma la sesión de la herramienta** (`chat.session`: con cuál y su id) y le manda solo
 * lo nuevo. Si esa sesión ya no sirve (la herramienta la borró, o cambió la herramienta del rol), arranca de cero con
 * toda la conversación, como el primer mensaje.
 * @param {{ runStep?: Function, availableTools?: () => Record<string, unknown>, log?: (s: string) => void }} [deps]
 */
export async function runChat(projectRoot, runId, id, deps = {}) {
  const runStep = deps.runStep ?? defaultRunStep;
  const dir = chatDir(projectRoot, runId, id);
  let chat = readChat(projectRoot, runId, id);
  if (!chat) throw new Error("No existe ese chat");
  if (chat.messages.at(-1)?.from !== "persona") return chat;
  const state = loadRun(projectRoot, runId);
  const team = loadRunTeam(projectRoot, state);
  const role = team.roles.find((r) => r.id === chat.role);
  if (!role) return save(projectRoot, runId, id, { status: "fallo", error: `El equipo ya no tiene el rol ${chat.role}` });
  save(projectRoot, runId, id, { status: "trabajando", error: null, pid: process.pid });
  const events = join(dir, "actividad.jsonl");
  const turn = chat.messages.length;
  const emit = (e) => appendFileSync(events, `${JSON.stringify({ at: new Date().toISOString(), turn, ...e })}\n`);
  const shorten = (t) => String(t).split(`${state.integrationDir}\\`).join("").split(`${state.integrationDir}/`).join("");

  // ¿Se puede usar esa herramienta? Se mira de a una y recién cuando le toca (la del rol y, si falla, la de respaldo):
  // revisar todas las instaladas antes de cada respuesta demoraba varios segundos el arranque del agente
  const fixed = deps.availableTools ? deps.availableTools() : null;
  const usable = (t) => (fixed ? Boolean(fixed[t]) : deps.runStep ? true : Boolean(usableTools([t])[t]));
  let tools = toolChain(team, role);
  // La sesión de la herramienta de los mensajes anteriores (se descarta si falla al retomarla)
  let session = chat.session ?? null;
  for (;;) {
    const tool = tools[0];
    if (!tool) return save(projectRoot, runId, id, { status: "fallo", error: "Ninguna herramienta del rol pudo responder (sin uso o sin sesión)" });
    if (!usable(tool)) {
      tools = tools.slice(1);
      continue;
    }
    emit({ type: "paso", tool, text: `${role.id} está trabajando (${tool})` });
    const stepDir = join(dir, ".pasos", String(turn).padStart(3, "0"));
    mkdirSync(stepDir, { recursive: true });
    const resume = session && session.tool === tool && session.id && canResume(tool) ? String(session.id) : null;
    const res = await runStep({
      tool,
      agent: agentName(role),
      roleId: role.id,
      // Como en los pasos de la sesión: las claves de las integraciones de los otros roles no le llegan
      dropEnv: secretsOutOfScope(team, role, tool),
      prompt: resume ? followUpFor(chat, projectRoot) : promptFor(state, chat, role.id, projectRoot),
      resumeSession: resume,
      promptFile: join(stepDir, "prompt.md"),
      cwd: state.integrationDir,
      images: imagePaths(projectRoot, chat.messages.at(-1)?.adjuntos),
      boardRoot: projectRoot,
      model: tool === role.tool ? role.model : null,
      access: "write",
      budgetUsd: null,
      timeoutMs: STEP_TIMEOUT_MS,
      idleMs: STEP_IDLE_MS,
      logFile: join(stepDir, "output.log"),
      onActivity: (a) => {
        if (!isInternalActivity(a.text, join(stepDir, "prompt.md"))) emit({ type: "actividad", kind: a.kind, tool, text: shorten(a.text).slice(0, 400) });
      },
    });
    if (!res.ok) {
      const why = detectUsageLimit(res) ? "se quedó sin uso" : detectAuthFailure(res) ? "no tiene la sesión iniciada" : res.idle ? "se colgó" : null;
      // Falló al retomar y no es por el cupo ni por la cuenta: lo más probable es que esa sesión ya no exista.
      // Una vez más con la misma herramienta, de cero y con toda la conversación
      if (resume && !why) {
        session = null;
        emit({ type: "actividad", kind: "text", tool, text: "No pudo seguir la conversación anterior: arranca de nuevo con todo el chat" });
        continue;
      }
      emit({ type: "falla", tool, text: why ? `${tool} ${why}: sigue con la siguiente` : (res.error ?? "falló") });
      if (why) {
        tools = tools.slice(1);
        continue;
      }
      return save(projectRoot, runId, id, { status: "fallo", error: `${tool}: ${res.error ?? "no pudo responder"}` });
    }
    // Sin git, lo que cambió queda como una versión propia (se puede ver y deshacer)
    if (state.versioning === "carpeta") versions.save(state.integrationDir, `opensoma(${role.id}): chat ${id}`);
    const answer = cleanAnswer(String(res.text ?? "").replace(/RESULTADO:.*$/gim, "")) || "(listo, sin comentarios)";
    chat = readChat(projectRoot, runId, id);
    emit({ type: "listo", tool, text: "Respondió" });
    return save(projectRoot, runId, id, {
      status: "lista",
      // Para el próximo mensaje: con qué herramienta quedó la conversación y su sesión (si la informó)
      session: res.sessionId && canResume(tool) ? { tool, id: res.sessionId } : null,
      messages: [...chat.messages, { from: "agente", role: role.id, tool, text: answer, at: new Date().toISOString(), costUsd: res.costUsd ?? null }],
    });
  }
}
