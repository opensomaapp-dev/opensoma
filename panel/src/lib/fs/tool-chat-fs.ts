import path from "node:path";
import { ApiError } from "@/lib/api/client";
import { getProjectRoot } from "@/lib/fs/packs-fs";
import { launchDetached } from "@/lib/fs/runs-fs";
import { isAlive } from "@opensoma/run/engine.mjs";
import { addToolMessage, chatTools, createToolChat, deleteToolChat, listToolChats, readToolChat, toolChatDir } from "@opensoma/run/tool-chat.mjs";
import { tr } from "@/i18n/text";

/** Chat directo con una herramienta instalada (Claude Code, Codex…): lo usa la app del celular y el panel. */

const guard = <T,>(fn: () => T): T => {
  try {
    return fn();
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(err instanceof Error ? err.message : String(err), 400);
  }
};

// Ver qué herramientas tienen sesión corre sus comandos de login: se guarda un minuto
let toolsCache: { at: number; value: ReturnType<typeof chatTools> } | null = null;
function tools() {
  if (!toolsCache || Date.now() - toolsCache.at > 60_000) toolsCache = { at: Date.now(), value: chatTools() };
  return toolsCache.value;
}

const launch = (id: string) => launchDetached(path.join(toolChatDir(getProjectRoot(), id), "cli.log"), ["run", "tool-chat", id]);

export function agentChats() {
  return guard(() => ({ tools: tools(), items: listToolChats(getProjectRoot()) }));
}

export function startAgentChat(tool: string, text: string, access: "read-only" | "write", adjuntos: string[] = [], model: string | null = null) {
  if (!tools().find((t: { id: string; ready: boolean }) => t.id === tool)?.ready) {
    throw new ApiError(tr("Esa herramienta no está instalada o no tiene la sesión iniciada en la PC"), 409);
  }
  const id = guard(() => {
    const chatId = createToolChat(getProjectRoot(), tool, { access, model });
    addToolMessage(getProjectRoot(), chatId, text, adjuntos);
    return chatId;
  });
  launch(id);
  return id;
}

/** Detalle; si figura trabajando pero su proceso ya no existe, se avisa (se cortó). */
export function agentChat(id: string) {
  const chat = guard(() => readToolChat(getProjectRoot(), id));
  if (!chat) throw new ApiError(tr("No existe ese chat"), 404);
  const stale = chat.status === "trabajando" && Boolean(chat.pid) && !isAlive(chat.pid);
  return { ...chat, stale };
}

export function sendAgentMessage(id: string, text: string, adjuntos: string[] = [], model?: string | null) {
  guard(() => addToolMessage(getProjectRoot(), id, text, adjuntos, model === undefined ? {} : { model }));
  launch(id);
}

export function removeAgentChat(id: string) {
  const r = guard(() => deleteToolChat(getProjectRoot(), id));
  return r;
}
