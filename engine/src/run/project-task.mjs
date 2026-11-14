/**
 * Una sesión **atada a una tarea del tablero del proyecto** (el compartido entre PCs, `board/shared.mjs`): se lanza
 * desde la tarea y, cuando termina, la da por hecha sola. Así las otras PCs ven que ese trabajo está listo sin que
 * nadie tenga que acordarse de marcarlo (etapa 3 de docs/es/arquitectura/18-propuesta-varias-oficinas.md).
 *
 * Va aparte del motor (`engine.mjs`) porque el tablero compartido usa el relevo, y el relevo usa el motor.
 */
import { cleanProjectTask, noteProjectTask } from "./engine.mjs";
import { finishSharedTask } from "../board/shared.mjs";

/** La tarea que eligió la persona al lanzar la sesión (el panel la pasa por entorno, como el equipo y la especificación). */
export function projectTaskFromEnv() {
  try {
    const raw = process.env.OPENSOMA_RUN_PROJECT_TASK;
    return raw ? cleanProjectTask(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

const firstLine = (s) => String(s ?? "").split("\n")[0].trim();

/**
 * Si la sesión terminó y trabajaba una tarea del proyecto, la da por terminada en el tablero compartido (una sola vez)
 * y deja en la sesión cómo salió. Si no se llega al remoto, la tarea queda «en curso»: se termina a mano desde Pisos, o
 * sola la próxima vez que la sesión se retome y termine.
 *
 * No se marca si quedaron tareas de la sesión sin hacer: «terminada» con pendientes no es el trabajo hecho.
 * @param {string} projectRoot
 * @param {object} state  la sesión como quedó
 * @param {{ finish?: typeof finishSharedTask }} [deps]  para las pruebas
 * @returns {{ task: string, ok: boolean, error: string|null }|null}  null: no había nada que marcar
 */
export function closeProjectTask(projectRoot, state, { finish = finishSharedTask } = {}) {
  const task = state?.projectTask;
  if (!task?.id || task.doneAt || state.status !== "done") return null;
  if (Object.values(state.tasks ?? {}).some((t) => t.status !== "done")) return null;
  const note = [`Sesión ${state.id}`, state.branch && state.branch !== state.baseBranch ? `rama ${state.branch}` : null, state.nothingPending ? "ya estaba hecho" : null].filter(Boolean).join(" · ");
  let result;
  try {
    finish(projectRoot, task.id, { by: task.by, note });
    result = { ok: true, error: null };
  } catch (err) {
    result = { ok: false, error: firstLine(err.message) || "no se pudo" };
  }
  try {
    noteProjectTask(projectRoot, state.id, result);
  } catch {
    /* informativo: el tablero ya quedó como quedó */
  }
  return { task: task.id, ...result };
}
