import { ApiError } from "./client";
import { tr } from "@/i18n/text";

async function parseJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(typeof data?.message === "string" ? data.message : tr("No se pudo completar la operación. Reintentar"), res.status);
  return data as T;
}

export type FileKind = "markdown" | "code" | "text" | "image" | "office" | "email" | "binary";
export type FileStatus = "nuevo" | "cambiado" | "borrado" | "igual";

export type RevisionFileSummary = { path: string; status: FileStatus; added: number; removed: number; kind: FileKind };

export type CommentStatus = "borrador" | "enviado" | "respondido" | "bloqueado" | "resuelto";
export type RevisionComment = {
  id: string;
  file: string;
  line: number | null;
  excerpt: string | null;
  /** Lugar con nombre en documentos que no son texto: "párrafo 12", "Liquidación!C12", "página 3" */
  anchor?: string | null;
  text: string;
  status: CommentStatus;
  task: string | null;
  /** Lo que respondió el equipo al hacer la tarea */
  reply?: { role: string; text: string; at: string } | null;
  /** Respuesta de la persona a lo que hizo el equipo (otra ronda sobre el mismo punto) */
  replyTo?: string;
  round?: number;
  followedUp?: boolean;
  reason?: string | null;
  at: string;
};

export type Revision = { comments: RevisionComment[]; reviewed: Record<string, string>; edits: { path: string; at: string }[] };

export type DiffRow = { type: "ctx" | "add" | "del"; old: number | null; new: number | null; text: string };

export type RevisionFileDetail = {
  path: string;
  kind: FileKind;
  status: FileStatus;
  size: number;
  before: string | null;
  after: string | null;
  rows: DiffRow[] | null;
  editable: boolean;
};

const base = (id: string) => `/api/runs/${encodeURIComponent(id)}/revision`;

export async function getRevision(id: string): Promise<{ files: RevisionFileSummary[]; revision: Revision }> {
  return parseJson(await fetch(base(id)));
}

export async function getRevisionFile(id: string, file: string): Promise<RevisionFileDetail> {
  return parseJson(await fetch(`${base(id)}?file=${encodeURIComponent(file)}`));
}

export const rawUrl = (id: string, file: string, side: "after" | "before" = "after") => `${base(id)}/raw?file=${encodeURIComponent(file)}&side=${side}`;

async function act<T>(id: string, body: object): Promise<T> {
  return parseJson(await fetch(base(id), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
}

export type OfficeView =
  | { type: "docx"; blocks: { html: string; text: string; changed: boolean }[]; isNew: boolean }
  | { type: "xlsx"; sheets: { name: string; rows: string[][]; changed: string[]; truncated: boolean }[]; isNew: boolean }
  | { type: "pdf" }
  | { type: "unsupported"; reason: string };

export async function getOfficeView(id: string, file: string): Promise<OfficeView> {
  return parseJson(await fetch(`${base(id)}?file=${encodeURIComponent(file)}&view=office`));
}

export type EmailView =
  | {
      type: "email";
      from: string;
      to: string[];
      cc: string[];
      subject: string;
      date: string | null;
      paragraphs: { text: string; changed: boolean }[];
      attachments: { filename: string; mimeType: string; size: number }[];
      isNew: boolean;
    }
  | { type: "unsupported"; reason: string };

export async function getEmailView(id: string, file: string): Promise<EmailView> {
  return parseJson(await fetch(`${base(id)}?file=${encodeURIComponent(file)}&view=email`));
}

export async function getTaskDiff(id: string, file: string, task: string): Promise<{ rows: DiffRow[] | null; task: string; binary: boolean }> {
  return parseJson(await fetch(`${base(id)}?file=${encodeURIComponent(file)}&task=${encodeURIComponent(task)}`));
}

export type DirEntry = { name: string; path: string; type: "dir" | "file"; kind: FileKind | null };

export async function listProjectDir(id: string, dir: string): Promise<{ entries: DirEntry[] }> {
  return parseJson(await fetch(`${base(id)}?dir=${encodeURIComponent(dir)}`));
}

export const createProjectEntry = (id: string, path: string, type: "file" | "dir") => act<{ path: string; type: string }>(id, { action: "create", path, type });

export const addRevisionComment = (id: string, c: { file: string; text: string; line?: number | null; excerpt?: string | null; anchor?: string | null; replyTo?: string | null }) =>
  act<RevisionComment>(id, { action: "comment", ...c });
export const updateRevisionComment = (id: string, comment: string, text: string) => act<Revision>(id, { action: "update", comment, text });
export const deleteRevisionComment = (id: string, comment: string) => act<Revision>(id, { action: "delete", comment });
export const resolveRevisionComment = (id: string, comment: string) => act<Revision>(id, { action: "resolve", comment });
export const setFileReviewed = (id: string, file: string, value: boolean) => act<Record<string, string>>(id, { action: "reviewed", file, value });
export const saveRevisionEdit = (id: string, file: string, content: string) => act<{ path: string }>(id, { action: "edit", file, content });
export const openRevisionFile = (id: string, file: string) => act<{ ok: true }>(id, { action: "open", file });
export const sendRevision = (id: string) =>
  act<{ tasks: { taskId: string; role: string; file: string; comments: number }[]; alive: boolean; resumed: boolean; waiting: boolean; otherWorking?: boolean }>(id, { action: "send" });
