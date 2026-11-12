import path from "node:path";
import { ApiError } from "@/lib/api/client";
import { getProjectRoot } from "@/lib/fs/packs-fs";
import { launchDetached } from "@/lib/fs/runs-fs";
import { loadTeam } from "@opensoma/team/build.mjs";
import { isAlive, loadRun } from "@opensoma/run/engine.mjs";
import { addMessage, chatDir, createChat, listChats, readChat, roleBusy } from "@opensoma/run/chat.mjs";
import { tr } from "@/i18n/text";

/** Chat con un agente desde el Revisor: crea el chat y los mensajes, y lanza al agente en segundo plano (CLI). */

const guard = <T,>(fn: () => T): T => {
  try {
    return fn();
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(err instanceof Error ? err.message : String(err), 400);
  }
};

const launch = (runId: string, chatId: string) =>
  launchDetached(path.join(chatDir(getProjectRoot(), runId, chatId), "cli.log"), ["run", "chat", runId, chatId]);

/** Los chats de la corrida y los roles del equipo con los que se puede hablar. */
export function chats(runId: string) {
  return guard(() => {
    // Los roles del equipo con el que trabaja esa sesión (puede haber varios instalados)
    const team = loadTeam(getProjectRoot(), loadRun(getProjectRoot(), runId).team ?? null);
    return {
      items: listChats(getProjectRoot(), runId),
      roles: team.roles.map((r: { id: string; tool: string; description: string; access: string }) => ({ id: r.id, tool: r.tool, description: r.description, access: r.access })),
    };
  });
}

export function startChat(runId: string, role: string, text: string, adjuntos: string[] = []) {
  // Antes de crear nada: si el agente está con un paso de la sesión, no queda un chat vacío
  if (guard(() => roleBusy(getProjectRoot(), runId, role))) throw new ApiError(tr("{role} está trabajando en la sesión: escribile cuando termine su paso", { role }), 409);
  const id = guard(() => {
    const chatId = createChat(getProjectRoot(), runId, role);
    addMessage(getProjectRoot(), runId, chatId, text, adjuntos);
    return chatId;
  });
  launch(runId, id);
  return id;
}

export function chatDetail(runId: string, chatId: string) {
  const c = guard(() => readChat(getProjectRoot(), runId, chatId));
  if (!c) throw new ApiError(tr("No existe ese chat"), 404);
  return { ...c, stale: c.status === "trabajando" && Boolean(c.pid) && !isAlive(c.pid) };
}

export function sendChat(runId: string, chatId: string, text: string, adjuntos: string[] = []) {
  guard(() => addMessage(getProjectRoot(), runId, chatId, text, adjuntos));
  launch(runId, chatId);
}

/** Vuelve a lanzar al agente (se cortó o falló) con el último mensaje. */
export function retryChat(runId: string, chatId: string) {
  const c = chatDetail(runId, chatId);
  if (c.status === "trabajando" && !c.stale) throw new ApiError(tr("El agente ya está trabajando"), 409);
  if (c.messages.at(-1)?.from !== "persona") throw new ApiError(tr("No hay un mensaje sin responder"), 409);
  launch(runId, chatId);
}
