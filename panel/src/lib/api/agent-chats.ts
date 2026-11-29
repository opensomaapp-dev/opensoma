import { ApiError } from "./client";
import type { Adjunto } from "@/components/compose/attachments";
import { tr } from "@/i18n/text";

/** Chat directo con una herramienta instalada en la PC (Claude Code, Codex…): el mismo que usa la app del celular. */

export type ChatTool = { id: string; name: string; installed: boolean; ready: boolean };
export type AgentChatSummary = {
  id: string;
  tool: string;
  access: "read-only" | "write";
  model?: string | null;
  status: "lista" | "pendiente" | "trabajando" | "fallo";
  createdAt: string;
  updatedAt: string;
  title: string;
  last: { from: "persona" | "agente"; text: string } | null;
  count: number;
};
export type AgentChatMessage = { from: "persona" | "agente"; text: string; at: string; tool?: string; model?: string; costUsd?: number | null; durationMs?: number | null; adjuntos?: Adjunto[] };
export type AgentChatDetail = {
  id: string;
  tool: string;
  access: "read-only" | "write";
  model?: string | null;
  status: AgentChatSummary["status"];
  error?: string | null;
  messages: AgentChatMessage[];
  activity: { at: string; turn: number; type: string; kind?: string; text: string }[];
  stale: boolean;
};

async function parse<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(typeof data?.message === "string" ? data.message : tr("Error {status}", { status: res.status }), res.status);
  return data as T;
}

export async function listAgentChats(): Promise<{ tools: ChatTool[]; items: AgentChatSummary[] }> {
  return parse(await fetch("/api/agent-chats"));
}

export async function startAgentChat(body: { tool: string; text: string; access: "read-only" | "write"; adjuntos: string[]; model?: string | null }): Promise<{ id: string }> {
  return parse(await fetch("/api/agent-chats", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
}

export async function getAgentChat(id: string): Promise<AgentChatDetail> {
  return parse(await fetch(`/api/agent-chats/${encodeURIComponent(id)}`));
}

export async function sendAgentChat(id: string, text: string, adjuntos: string[], model?: string | null): Promise<void> {
  await parse(
    await fetch(`/api/agent-chats/${encodeURIComponent(id)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(model === undefined ? { text, adjuntos } : { text, adjuntos, model }),
    }),
  );
}

export async function deleteAgentChat(id: string): Promise<void> {
  await parse(await fetch(`/api/agent-chats/${encodeURIComponent(id)}`, { method: "DELETE" }));
}
