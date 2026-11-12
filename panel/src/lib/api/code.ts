import type { CodeEntry, CodeFile, SearchHit } from "@/lib/fs/code-fs";
import { tr } from "@/i18n/text";

export type { CodeEntry, CodeFile, SearchHit };

async function parseJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data?.message === "string" ? data.message : tr("No se pudo completar la operación"));
  return data as T;
}

const BASE = "/api/code";

export const listCodeDir = async (dir: string) => (await parseJson<{ entries: CodeEntry[] }>(await fetch(`${BASE}?dir=${encodeURIComponent(dir)}`))).entries;
export const getCodeFile = async (file: string) => parseJson<CodeFile>(await fetch(`${BASE}?file=${encodeURIComponent(file)}`));
export const listCodeFiles = async () => (await parseJson<{ files: string[] }>(await fetch(`${BASE}?files`))).files;
export const searchCode = async (q: string) => parseJson<{ hits: SearchHit[]; truncated: boolean }>(await fetch(`${BASE}?buscar=${encodeURIComponent(q)}`));
export const getGitStatus = async () => parseJson<{ branch: string | null; files: Record<string, "M" | "A" | "D" | "U"> }>(await fetch(`${BASE}?git`));

export async function codeAction<T = unknown>(body: Record<string, unknown>): Promise<T> {
  return parseJson<T>(await fetch(BASE, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
}

export type CodeComment = {
  id: string;
  file: string;
  line: number | null;
  endLine: number | null;
  excerpt: string;
  text: string;
  status: "borrador" | "enviado";
  createdAt: string;
  task?: string;
  run?: string;
  role?: string;
  taskStatus: string | null;
};
export type CommentRun = { id: string; order: string; status: string; createdAt: string; working: boolean };

const COMMENTS = "/api/code/comments";
export const getCodeComments = async () => parseJson<{ comments: CodeComment[]; runs: CommentRun[] }>(await fetch(COMMENTS));
export async function commentAction<T = unknown>(body: Record<string, unknown>): Promise<T> {
  return parseJson<T>(await fetch(COMMENTS, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
}
