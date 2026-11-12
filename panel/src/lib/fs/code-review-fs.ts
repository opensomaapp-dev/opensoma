import { ApiError } from "@/lib/api/client";
import { getProjectRoot } from "@/lib/fs/packs-fs";
import { listRuns, resumeForChanges } from "@/lib/fs/runs-fs";
import { listTasks } from "@opensoma/board/store.mjs";
import { addCodeComment, readCodeComments, sendCodeComments, suggestCodeRoutes, updateCodeComment } from "@opensoma/run/code-review.mjs";
import { tr } from "@/i18n/text";

/** Comentarios del editor de código: los errores del motor llegan como mensajes para la persona. */
const guard = <T,>(fn: () => T): T => {
  try {
    return fn();
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(err instanceof Error ? err.message : String(err), 400);
  }
};

/** Los comentarios (con el estado de su tarea, si ya se enviaron) y las sesiones a las que se pueden mandar. */
export function codeComments() {
  const root = getProjectRoot();
  const tasks = new Map((listTasks(root) as { id: string; status: string }[]).map((t) => [t.id, t.status]));
  const comments = readCodeComments(root).comments.map((c: { task?: string }) => ({ ...c, taskStatus: c.task ? (tasks.get(c.task) ?? null) : null }));
  const runs = listRuns()
    .slice(0, 10)
    .map((r) => ({ id: r.id, order: r.order, status: r.status, createdAt: r.createdAt, working: r.working }));
  return { comments, runs };
}

export const addComment = (c: { file: string; line?: number | null; endLine?: number | null; excerpt?: string; text: string }) => guard(() => addCodeComment(getProjectRoot(), c));
export const editComment = (id: string, patch: { text?: string; remove?: boolean }) => guard(() => updateCodeComment(getProjectRoot(), id, patch));

const runOrLatest = (runId?: string | null) => {
  const id = runId || listRuns()[0]?.id;
  if (!id) throw new ApiError(tr("Todavía no hay una sesión del equipo en este proyecto: lanzá una desde Equipo (o Inicio) y después enviá los comentarios."), 409);
  return id;
};

export type RouteRole = { id: string; description: string; access: string; tool: string; stage: "plan" | "task" | "close" | "publish" };
export type RouteSuggestion = { file: string; comments: number; roles: string[] | null; reason: string | null };

/** Antes de enviar: a quién le tocaría cada archivo (la IA por defecto lo decide; la persona lo puede cambiar). */
export async function suggestRoutes(runId?: string | null): Promise<{ runId: string; roles: RouteRole[]; suggestions: RouteSuggestion[] }> {
  const id = runOrLatest(runId);
  try {
    return await suggestCodeRoutes(getProjectRoot(), id);
  } catch (err) {
    throw new ApiError(err instanceof Error ? err.message : String(err), 400);
  }
}

/**
 * Envía los borradores al equipo en una sesión (la última si no se elige) y la retoma para que haga las tareas.
 * `routes[archivo]`: quiénes intervienen (si falta, el motor lo despacha al empezar).
 */
export function sendComments(runId?: string | null, routes: Record<string, { roles: string[]; by: "ia" | "persona" }> = {}) {
  const id = runOrLatest(runId);
  const r = guard(() => sendCodeComments(getProjectRoot(), id, { routes }));
  return { ...r, ...resumeForChanges(id, r.alive) };
}
