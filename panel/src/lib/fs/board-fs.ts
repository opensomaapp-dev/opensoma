import { createTask, editTask, getTask, listTasks, statusLabels } from "@opensoma/board/store.mjs";
import { listSpecs, readSpec, setSpecStatus, writeSpec } from "@opensoma/specs/store.mjs";
import { ApiError } from "@/lib/api/client";
import { getProjectRoot } from "@/lib/fs/packs-fs";

/**
 * Tablero y especificaciones nativos de opensoma vistos desde el panel. Acá decide una persona: puede mover
 * tareas de columna y aprobar especificaciones (los agentes no).
 */

export type BoardStatus = "todo" | "doing" | "done";

export type BoardCard = {
  id: string;
  title: string;
  status: BoardStatus;
  labels: string[];
  dependsOn: string[];
  ready: boolean;
  acceptance: { text: string; done: boolean }[];
  description: string;
  notes: { at: string; text: string }[];
  createdAt: string | null;
  updatedAt: string | null;
};

export type SpecItem = {
  id: string;
  area: string;
  name: string;
  title: string;
  status: "borrador" | "aprobada";
  source: string | null;
  updatedAt: string | null;
  content: string;
};

/** Pasa los errores del store (texto en castellano) como 400 / 404. */
function guard<T>(fn: () => T): T {
  try {
    return fn();
  } catch (err) {
    if (err instanceof ApiError) throw err;
    const msg = err instanceof Error ? err.message : String(err);
    throw new ApiError(msg, /^No existe/.test(msg) ? 404 : 400);
  }
}

export function listBoard(): { labels: Record<BoardStatus, string>; tasks: BoardCard[]; runs: string[] } {
  const root = getProjectRoot();
  const tasks = listTasks(root) as BoardCard[];
  const runs = [...new Set(tasks.flatMap((t) => t.labels.filter((l) => l.startsWith("run:")).map((l) => l.slice(4))))].sort().reverse();
  return { labels: statusLabels(root) as Record<BoardStatus, string>, tasks, runs };
}

export function getBoardTask(id: string): BoardCard {
  return guard(() => getTask(getProjectRoot(), id) as BoardCard);
}

export function createBoardTask(input: { title: string; description?: string; labels?: string[]; acceptance?: string[] }): BoardCard {
  return guard(() => createTask(getProjectRoot(), { ...input } as Parameters<typeof createTask>[1]) as BoardCard);
}

export type BoardTaskChanges = {
  status?: BoardStatus;
  title?: string;
  description?: string;
  check?: number[];
  uncheck?: number[];
  note?: string;
  addAcceptance?: string[];
};

export function editBoardTask(id: string, changes: BoardTaskChanges): BoardCard {
  return guard(() => editTask(getProjectRoot(), id, changes) as BoardCard);
}

export function listSpecItems(): SpecItem[] {
  return listSpecs(getProjectRoot()) as unknown as SpecItem[];
}

export function getSpecItem(id: string): SpecItem {
  return guard(() => readSpec(getProjectRoot(), id) as unknown as SpecItem);
}

/** Guardar desde el panel: si cambia el contenido vuelve a borrador (igual que cuando la escribe un agente). */
export function saveSpecItem(input: { id: string; content: string; title?: string; source?: string | null }): SpecItem {
  return guard(() => writeSpec(getProjectRoot(), { id: input.id, content: input.content, title: input.title, source: (input.source ?? undefined) as undefined }) as unknown as SpecItem);
}

export function setSpecItemStatus(id: string, status: "borrador" | "aprobada"): SpecItem {
  return guard(() => setSpecStatus(getProjectRoot(), id, status) as unknown as SpecItem);
}
