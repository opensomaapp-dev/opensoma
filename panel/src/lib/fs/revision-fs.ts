import { spawn } from "node:child_process";
import { ApiError } from "@/lib/api/client";
import { getProjectRoot } from "@/lib/fs/packs-fs";
import { resumeForChanges } from "@/lib/fs/runs-fs";
import {
  addComment,
  createEntry,
  listDir,
  readRevision,
  revisionFile,
  revisionFiles,
  revisionPath,
  revisionRaw,
  saveEdit,
  sendRevision,
  setReviewed,
  taskFileDiff,
  updateComment,
} from "@opensoma/run/revision.mjs";

/** Revisor de la entrega desde el panel: los errores del motor llegan como mensajes para la persona. */
const guard = <T,>(fn: () => T): T => {
  try {
    return fn();
  } catch (err) {
    if (err instanceof ApiError) throw err;
    const msg = err instanceof Error ? err.message : String(err);
    throw new ApiError(msg, /No existe la corrida/.test(msg) ? 404 : 400);
  }
};

export const reviewFiles = (id: string) => guard(() => ({ files: revisionFiles(getProjectRoot(), id), revision: readRevision(getProjectRoot(), id) }));
export const reviewFile = (id: string, file: string) => guard(() => revisionFile(getProjectRoot(), id, file));
export const reviewRaw = (id: string, file: string, side: "after" | "before") => guard(() => revisionRaw(getProjectRoot(), id, file, side));

export const reviewListDir = (id: string, dir: string) => guard(() => listDir(getProjectRoot(), id, dir));
export const reviewCreate = (id: string, path: string, type: "file" | "dir") => guard(() => createEntry(getProjectRoot(), id, path, type));
export const reviewTaskDiff = (id: string, file: string, task: string) => guard(() => taskFileDiff(getProjectRoot(), id, file, task));
export const reviewAddComment = (id: string, c: { file: string; text: string; line?: number | null; excerpt?: string | null; anchor?: string | null; replyTo?: string | null }) =>
  guard(() => addComment(getProjectRoot(), id, c));
export const reviewUpdateComment = (id: string, commentId: string, patch: { text?: string; remove?: boolean; resolved?: boolean }) =>
  guard(() => updateComment(getProjectRoot(), id, commentId, patch));
export const reviewSetReviewed = (id: string, file: string, value: boolean) => guard(() => setReviewed(getProjectRoot(), id, file, value));
export const reviewSaveEdit = (id: string, file: string, content: string) => guard(() => saveEdit(getProjectRoot(), id, file, content));

/** Envía los borradores: una tarea por archivo; si la corrida no está trabajando, se retoma para hacerlas. */
export function reviewSend(id: string) {
  const r = guard(() => sendRevision(getProjectRoot(), id));
  return { ...r, ...resumeForChanges(id, r.alive) };
}

/** Abre el archivo con la aplicación del sistema (Word, Excel, el visor de PDF…). */
export function reviewOpen(id: string, file: string) {
  const abs = guard(() => revisionPath(getProjectRoot(), id, file));
  if (process.platform === "win32") {
    spawn("cmd.exe", ["/c", "start", '""', `"${abs}"`], { detached: true, stdio: "ignore", windowsHide: true, windowsVerbatimArguments: true }).unref();
  } else {
    spawn(process.platform === "darwin" ? "open" : "xdg-open", [abs], { detached: true, stdio: "ignore" }).unref();
  }
  return { ok: true };
}
