import { ApiError } from "./client";
import { tr } from "@/i18n/text";

async function parseJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(typeof data?.message === "string" ? data.message : tr("No se pudo completar la operación. Reintentar"), res.status);
  return data as T;
}

export type ChatRole = { id: string; tool: string; description: string; access: string };
export type ChatSummary = { id: string; role: string; status: string; createdAt: string; title: string };
export type ChatMessage = {
  from: "persona" | "agente";
  text: string;
  at: string;
  role?: string;
  tool?: string;
  costUsd?: number | null;
  adjuntos?: { id: string; nombre: string; tipo: string; bytes: number }[];
};
export type ChatDetail = {
  id: string;
  role: string;
  status: "lista" | "pendiente" | "trabajando" | "fallo";
  error?: string | null;
  stale: boolean;
  messages: ChatMessage[];
  activity: { at: string; turn: number; type: string; kind?: string; tool?: string; text: string }[];
};

const base = (runId: string) => `/api/runs/${encodeURIComponent(runId)}/chat`;

export async function listChats(runId: string): Promise<{ items: ChatSummary[]; roles: ChatRole[] }> {
  return parseJson(await fetch(base(runId)));
}

export async function startChat(runId: string, role: string, text: string, adjuntos: string[] = []): Promise<{ id: string }> {
  return parseJson(await fetch(base(runId), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role, text, adjuntos }) }));
}

export async function getChat(runId: string, chatId: string): Promise<ChatDetail> {
  return parseJson(await fetch(`${base(runId)}/${encodeURIComponent(chatId)}`));
}

async function act(runId: string, chatId: string, body: object) {
  return parseJson<{ ok: true }>(await fetch(`${base(runId)}/${encodeURIComponent(chatId)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
}

export const sendChatMessage = (runId: string, chatId: string, text: string, adjuntos: string[] = []) => act(runId, chatId, { action: "send", text, adjuntos });
export const retryChat = (runId: string, chatId: string) => act(runId, chatId, { action: "retry" });
