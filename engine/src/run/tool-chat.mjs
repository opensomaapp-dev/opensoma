import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { attachmentsPrompt, claimAttachments, deleteAttachments, imagePaths } from "./attachments.mjs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { canResume, detectTools, runStep as defaultRunStep, usableTools } from "./runners.mjs";
import { detectAuthFailure, detectUsageLimit } from "./limits.mjs";
import * as versions from "./workspace/versions.mjs";
import { cleanAnswer, isInternalActivity } from "./activity-filter.mjs";
import { GENERIC_TOOL_IDS, canRunSteps, catalogTool } from "../tools/catalog.mjs";

/**
 * Chat directo con una herramienta instalada en la PC (Claude Code, Codex, Cursor, OpenCode, Kiro, Copilot), sin un
 * rol del equipo ni una corrida: la persona elige la herramienta desde la app del celular (o el panel) y conversa.
 * Cada mensaje es un paso de la herramienta en la carpeta del proyecto, con la conversación anterior como contexto.
 *
 * Por defecto la herramienta solo LEE el proyecto (puede explicar, buscar, revisar); con `access: "write"` además puede
 * modificar archivos y correr comandos. Vive en .opensoma/chats/<id>/ (conversacion.json y actividad.jsonl).
 */

const VERIFIED_CHAT_TOOLS = ["claude-code", "codex", "cursor", "opencode", "kiro", "copilot"];
// Más las experimentales del catálogo que corren sin intervención (las de solo consola no pueden contestar un paso)
const EXPERIMENTAL_CHAT_TOOLS = GENERIC_TOOL_IDS.filter(canRunSteps);
export const CHAT_TOOLS = [...VERIFIED_CHAT_TOOLS, ...EXPERIMENTAL_CHAT_TOOLS];
export const TOOL_NAMES = Object.fromEntries(CHAT_TOOLS.map((id) => [id, catalogTool(id).name]));

const STEP_TIMEOUT_MS = 30 * 60_000;
const STEP_IDLE_MS = 20 * 60_000;
const ID = /^[a-z0-9]{10}$/;

const chatsDir = (projectRoot) => join(projectRoot, ".opensoma", "chats");
export const toolChatDir = (projectRoot, id) => {
  if (!ID.test(String(id))) throw new Error(`Chat inválido: ${id}`);
  return join(chatsDir(projectRoot), id);
};
const readJson = (p) => {
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return null;
  }
};

/**
 * Herramientas para chatear: las instaladas, y si además tienen la sesión iniciada (`ready`). Las que no tienen sesión
 * se muestran igual, con el motivo, pero no se pueden elegir.
 */
export function chatTools(available = usableTools(), detected = detectTools()) {
  // Solo las instaladas: el catálogo completo (para instalar otras) está en la pantalla de inicio de opensoma
  const ids = CHAT_TOOLS.filter((id) => detected[id]);
  return ids.map((id) => ({ id, name: TOOL_NAMES[id], installed: Boolean(detected[id]), ready: Boolean(available[id]), experimental: catalogTool(id).status === "experimental" }));
}

/** Crea un chat con una herramienta (todavía sin mensajes). */
/** Modelo pedido para el chat: vacío = el que use la herramienta (o su modo auto). */
function cleanModel(model) {
  const m = String(model ?? "").trim();
  if (!m) return null;
  if (m.length > 200 || !/^[\w.:/@+-]+$/.test(m)) throw new Error(`Modelo inválido: ${m}`);
  return m;
}

/**
 * Chat nuevo con una herramienta.
 * @param {string} projectRoot
 * @param {string} tool
 * @param {{ access?: "read-only"|"write", model?: string|null }} [opts]  model: vacío = el de la herramienta (auto)
 */
export function createToolChat(projectRoot, tool, { access = "read-only", model = null } = {}) {
  if (!CHAT_TOOLS.includes(tool)) throw new Error(`Herramienta desconocida: ${tool}`);
  if (!["read-only", "write"].includes(access)) throw new Error("Permiso inválido");
  const id = randomUUID().replace(/-/g, "").slice(0, 10);
  mkdirSync(toolChatDir(projectRoot, id), { recursive: true });
  const chat = { id, tool, access, model: cleanModel(model), createdAt: new Date().toISOString(), status: "lista", messages: [] };
  writeFileSync(join(toolChatDir(projectRoot, id), "conversacion.json"), JSON.stringify(chat, null, 2));
  return id;
}

export function readToolChat(projectRoot, id) {
  const dir = toolChatDir(projectRoot, id);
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

export function listToolChats(projectRoot) {
  const root = chatsDir(projectRoot);
  if (!existsSync(root)) return [];
  return readdirSync(root)
    .filter((d) => ID.test(d))
    .map((d) => readJson(join(root, d, "conversacion.json")))
    .filter(Boolean)
    .map((c) => {
      const last = c.messages.at(-1);
      return {
        id: c.id,
        tool: c.tool,
        model: c.model ?? null,
        access: c.access,
        status: c.status,
        createdAt: c.createdAt,
        updatedAt: last?.at ?? c.createdAt,
        title: c.messages.find((m) => m.from === "persona")?.text.slice(0, 80) ?? "(nuevo)",
        last: last ? { from: last.from, text: last.text.slice(0, 140) } : null,
        count: c.messages.length,
      };
    })
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

function save(projectRoot, id, patch) {
  const p = join(toolChatDir(projectRoot, id), "conversacion.json");
  const next = { ...readJson(p), ...patch };
  writeFileSync(p, JSON.stringify(next, null, 2));
  return next;
}

const alive = (pid) => {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === "EPERM";
  }
};

/**
 * Elimina un chat: su conversación, su actividad y los archivos que se adjuntaron en él. Si la herramienta está
 * respondiendo justo ahora, hay que esperar a que termine.
 */
export function deleteToolChat(projectRoot, id) {
  const chat = readToolChat(projectRoot, id);
  if (!chat) throw new Error("No existe ese chat");
  if (chat.status === "trabajando" && alive(chat.pid)) throw new Error("Está respondiendo: esperá a que termine para eliminarlo");
  deleteAttachments(projectRoot, chat.messages.flatMap((m) => (m.adjuntos ?? []).map((a) => a.id)));
  rmSync(toolChatDir(projectRoot, id), { recursive: true, force: true });
  return { id };
}

/**
 * La persona escribe (y puede adjuntar archivos ya subidos, por id): queda pendiente hasta que corre la herramienta.
 * @param {string} projectRoot
 * @param {string} id
 * @param {string} text
 * @param {string[]} [attachmentIds]
 * @param {{ model?: string|null }} [opts]  model: cambia el modelo desde este mensaje (vacío = el de la herramienta)
 */
export function addToolMessage(projectRoot, id, text, attachmentIds = [], opts = {}) {
  const t = String(text ?? "").trim();
  if (!t && !attachmentIds.length) throw new Error("Escribí el mensaje");
  const chat = readToolChat(projectRoot, id);
  if (!chat) throw new Error("No existe ese chat");
  if (chat.status === "trabajando") throw new Error("Todavía está respondiendo el mensaje anterior");
  const adjuntos = claimAttachments(projectRoot, attachmentIds);
  const message = { from: "persona", text: t.slice(0, 20_000), at: new Date().toISOString(), ...(adjuntos.length ? { adjuntos } : {}) };
  const model = "model" in opts ? { model: cleanModel(opts.model) } : {};
  return save(projectRoot, id, { status: "pendiente", error: null, ...model, messages: [...chat.messages, message] });
}

function promptFor(projectRoot, chat) {
  const name = TOOL_NAMES[chat.tool] ?? chat.tool;
  const last = chat.messages.at(-1);
  const before = chat.messages.slice(0, -1).slice(-30);
  const L = [
    `# Chat con una persona (sos ${name})`,
    "",
    "Una persona te escribe desde la app de opensoma (en el celular o en el panel), como en un chat.",
    `El proyecto es la carpeta actual (${projectRoot}).`,
    chat.access === "write"
      ? "Podés leer y modificar archivos del proyecto y correr comandos si hace falta para lo que te pide. No hagas cambios que no tengan que ver con su pedido."
      : "Solo podés LEER el proyecto: no modifiques archivos ni corras comandos que cambien algo. Si te pide un cambio, explicá qué habría que cambiar y dónde.",
    "Contestá en el idioma de la persona, claro y corto, como en un chat (se lee en un celular): sin relleno, con listas cortas si ayudan.",
    "",
  ];
  if (before.length) {
    L.push("## La conversación hasta ahora", "");
    for (const m of before) L.push(`**${m.from === "persona" ? "Persona" : `${name} (vos)`}:**`, "", m.text, ...(m.adjuntos?.length ? [`(adjuntó: ${m.adjuntos.map((a) => a.nombre).join(", ")})`] : []), "");
  }
  L.push("## El mensaje de ahora", "", last.text || "(sin texto: mirá los archivos que adjuntó)", attachmentsPrompt(projectRoot, last.adjuntos));
  return L.join("\n");
}

/** El mensaje de ahora, para cuando la herramienta **retoma** la sesión del chat (ya tiene la conversación: va solo lo nuevo). */
function followUpFor(projectRoot, chat) {
  const last = chat.messages.at(-1);
  return [
    "# La persona te sigue escribiendo (el mismo chat)",
    "",
    chat.access === "write"
      ? "Como antes: podés leer y modificar el proyecto para lo que te pide, y nada que no tenga que ver con su pedido."
      : "Como antes: solo podés LEER el proyecto; si te pide un cambio, explicá qué habría que cambiar y dónde.",
    "Contestá claro y corto, como en un chat.",
    "",
    "## El mensaje de ahora",
    "",
    last.text || "(sin texto: mirá los archivos que adjuntó)",
    attachmentsPrompt(projectRoot, last.adjuntos),
  ].join("\n");
}

/**
 * Corre la herramienta para el último mensaje de la persona y guarda su respuesta. Desde el segundo mensaje retoma la
 * sesión de la herramienta (`chat.session`) y le manda solo lo nuevo; si esa sesión ya no sirve, arranca de cero con
 * la conversación.
 * @param {{ runStep?: Function, availableTools?: () => Record<string, unknown> }} [deps]
 */
export async function runToolChat(projectRoot, id, deps = {}) {
  const runStep = deps.runStep ?? defaultRunStep;
  const dir = toolChatDir(projectRoot, id);
  let chat = readToolChat(projectRoot, id);
  if (!chat) throw new Error("No existe ese chat");
  if (chat.messages.at(-1)?.from !== "persona") return chat;
  // Solo la herramienta del chat: revisar la sesión de todas las instaladas demoraba varios segundos cada respuesta
  const avail = deps.availableTools ? deps.availableTools() : deps.runStep ? null : usableTools([chat.tool]);
  if (avail && !avail[chat.tool]) {
    return save(projectRoot, id, { status: "fallo", error: `${TOOL_NAMES[chat.tool]} no está instalado en la PC o no tiene la sesión iniciada` });
  }
  save(projectRoot, id, { status: "trabajando", error: null, pid: process.pid });
  const events = join(dir, "actividad.jsonl");
  const turn = chat.messages.length;
  const emit = (e) => appendFileSync(events, `${JSON.stringify({ at: new Date().toISOString(), turn, ...e })}\n`);
  const shorten = (t) => String(t).split(`${projectRoot}\\`).join("").split(`${projectRoot}/`).join("");

  emit({ type: "paso", tool: chat.tool, text: `${TOOL_NAMES[chat.tool]} está pensando` });
  const stepDir = join(dir, ".pasos", String(turn).padStart(3, "0"));
  mkdirSync(stepDir, { recursive: true });
  const promptFile = join(stepDir, "prompt.md");
  const session = chat.session?.id && canResume(chat.tool) ? String(chat.session.id) : null;
  /** @param {string|null} resume  la sesión a retomar (`null`: de cero, con toda la conversación) */
  const ask = (resume) => runStep({
    tool: chat.tool,
    agent: null,
    roleId: "chat",
    prompt: resume ? followUpFor(projectRoot, chat) : promptFor(projectRoot, chat),
    resumeSession: resume,
    promptFile,
    cwd: projectRoot,
    images: imagePaths(projectRoot, chat.messages.at(-1)?.adjuntos),
    boardRoot: projectRoot,
    model: chat.model ?? null,
    access: chat.access === "write" ? "write" : "read-only",
    budgetUsd: null,
    timeoutMs: STEP_TIMEOUT_MS,
    idleMs: STEP_IDLE_MS,
    logFile: join(stepDir, "output.log"),
    onActivity: (a) => {
      if (!isInternalActivity(a.text, promptFile)) emit({ type: "actividad", kind: a.kind, tool: chat.tool, text: shorten(a.text).slice(0, 400) });
    },
  });
  let res = await ask(session);
  // Falló al retomar y no es por el cupo ni por la cuenta: esa sesión ya no debe existir. Una vez más, de cero
  if (!res.ok && session && !detectUsageLimit(res) && !detectAuthFailure(res) && !res.idle) {
    emit({ type: "actividad", kind: "text", tool: chat.tool, text: "No pudo seguir la conversación anterior: arranca de nuevo con todo el chat" });
    res = await ask(null);
  }
  if (!res.ok) {
    const why = detectUsageLimit(res) ? "se quedó sin uso por ahora" : detectAuthFailure(res) ? "no tiene la sesión iniciada" : res.idle ? "se colgó" : null;
    const error = `${TOOL_NAMES[chat.tool]} ${why ?? `no pudo responder: ${res.error ?? "error"}`}`;
    emit({ type: "falla", tool: chat.tool, text: error });
    return save(projectRoot, id, { status: "fallo", error });
  }
  // Sin git, lo que cambió queda como una versión propia (se puede ver y deshacer)
  if (chat.access === "write" && !existsSync(join(projectRoot, ".git"))) {
    try {
      versions.save(projectRoot, `opensoma(chat ${TOOL_NAMES[chat.tool]}): ${id}`);
    } catch {
      /* sin versiones: no corta el chat */
    }
  }
  const answer = cleanAnswer(String(res.text ?? "").replace(/RESULTADO:.*$/gim, "")) || "(listo, sin comentarios)";
  chat = readToolChat(projectRoot, id);
  emit({ type: "listo", tool: chat.tool, text: "Respondió" });
  return save(projectRoot, id, {
    status: "lista",
    // Para el próximo mensaje: la sesión de la herramienta (si la informó)
    session: res.sessionId && canResume(chat.tool) ? { id: res.sessionId } : null,
    messages: [...chat.messages, { from: "agente", tool: chat.tool, ...(chat.model ? { model: chat.model } : {}), text: answer, at: new Date().toISOString(), costUsd: res.costUsd ?? null, durationMs: res.durationMs ?? null }],
  });
}
