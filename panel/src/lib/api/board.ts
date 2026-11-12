import type { BoardCard, BoardStatus, BoardTaskChanges, SpecItem } from "@/lib/fs/board-fs";
import { ApiError } from "./client";
import { tr } from "@/i18n/text";

export type { BoardCard, BoardStatus, BoardTaskChanges, SpecItem };

async function parseJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(typeof data?.message === "string" ? data.message : tr("No se pudo completar la operación. Reintentar"), res.status);
  }
  return data as T;
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export async function getBoard(): Promise<{ labels: Record<BoardStatus, string>; tasks: BoardCard[]; runs: string[] }> {
  return parseJson(await fetch("/api/board", { cache: "no-store" }));
}

export async function createBoardTask(input: { title: string; description?: string; labels?: string[]; acceptance?: string[] }): Promise<BoardCard> {
  return parseJson(await fetch("/api/board", json("POST", input)));
}

export async function editBoardTask(id: string, changes: BoardTaskChanges): Promise<BoardCard> {
  return parseJson(await fetch(`/api/board/${encodeURIComponent(id)}`, json("PATCH", changes)));
}

export async function listSpecs(): Promise<{ items: SpecItem[] }> {
  return parseJson(await fetch("/api/specs", { cache: "no-store" }));
}

export async function saveSpec(input: { id: string; content: string; title?: string; source?: string | null }): Promise<SpecItem> {
  return parseJson(await fetch("/api/specs", json("PUT", input)));
}

export async function setSpecStatus(id: string, status: "borrador" | "aprobada"): Promise<SpecItem> {
  return parseJson(await fetch("/api/specs", json("PATCH", { id, status })));
}
