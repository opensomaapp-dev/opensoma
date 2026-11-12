import { loadRunTeam } from "../team/build.mjs";
import { createBoard as defaultCreateBoard, runLabel } from "./board.mjs";
import { isAlive, loadRun, planTeam } from "./engine.mjs";
import { DISPATCH_LABEL, routeLabel, validateRoute } from "./dispatch.mjs";

/**
 * Revisión de una persona: comentarios sobre lo que entregó una corrida (líneas, párrafos o archivos enteros).
 * Se convierten en una tarea nueva del tablero (con un criterio por comentario) para el rol que hizo ese trabajo;
 * el motor la toma como cualquier otra tarea: la hace, la revisa el revisor del equipo, se verifica y se entrega de nuevo.
 *
 * Quiénes intervienen: con `route` (la eligió la persona, o aceptó la sugerencia del despachador) va esa ruta; si no,
 * la tarea queda para despachar y el motor le pregunta a la IA por defecto antes de empezarla (ver dispatch.mjs).
 */

/**
 * @typedef {{ file: string, line: number|null, anchor?: string|null, side?: "new"|"old", code?: string, text: string }} ReviewComment
 */

const where = (c) => (c.anchor ? `${c.file} (${c.anchor})` : c.line ? `${c.file}:${c.line}${c.side === "old" ? " (línea borrada)" : ""}` : c.file);

/** Descripción de la tarea de correcciones (Markdown). */
export function reviewText(comments, { task = null, intro = null } = {}) {
  const lines = [
    `Una persona revisó el trabajo${task ? ` de ${task}` : " de la corrida"} y pidió estos cambios. Hacé cada uno en el archivo y el lugar que indica`,
    "(si el texto se movió, buscalo). Si alguno no se puede o no corresponde, explicalo en una nota de la tarea.",
    "",
  ];
  if (intro) lines.push(intro, "");
  comments.forEach((c, i) => {
    lines.push(`### ${i + 1}. ${where(c)}`);
    if (c.code?.trim()) lines.push("", "```", c.code.replace(/\s+$/, ""), "```");
    lines.push("", c.text.trim(), "");
  });
  return lines.join("\n").trimEnd();
}

/**
 * Pide cambios sobre el código de una corrida.
 * @param {string} projectRoot
 * @param {string} runId
 * @param {{ task?: string|null, comments: ReviewComment[], route?: string[]|null, routeBy?: "ia"|"persona", dispatch?: boolean }} req
 *   route: roles en orden; routeBy "ia": la sugirió el despachador (se comprueba al final si alcanzó);
 *   dispatch: false = sin despachar (recorrido completo del rol)
 * @returns {{ taskId: string, role: string, alive: boolean }}  alive: la corrida sigue trabajando (la toma sola)
 */
export function requestChanges(
  projectRoot,
  runId,
  { task = null, comments, role: forcedRole = null, title = null, intro = null, route: wanted = null, routeBy = "persona", dispatch = true },
  { createBoard = defaultCreateBoard } = {},
) {
  const valid = (comments ?? []).filter((c) => c && String(c.file ?? "").trim() && String(c.text ?? "").trim());
  if (!valid.length) throw new Error("Escribí al menos un comentario");
  const state = loadRun(projectRoot, runId);
  const team = loadRunTeam(projectRoot, state);
  const plan = planTeam(team);
  if (!plan.taskRole) throw new Error("El equipo no tiene roles que trabajen por tarea: no hay a quién pedirle los cambios");
  const original = task ? state.tasks?.[task] : null;
  if (task && !original) throw new Error(`La corrida no tiene la tarea ${task}`);
  if (original?.status === "running") throw new Error(`${task} se está haciendo ahora: esperá a que termine (o tomá el control del paso)`);
  const route = wanted ? validateRoute(wanted, team) : null;
  if (wanted && !route) throw new Error("La ruta elegida no sirve: tiene que empezar por un rol del equipo que pueda modificar el trabajo");
  const role = route?.[0] ?? forcedRole ?? original?.role ?? plan.taskRole;
  const routing = route ? [routeLabel(route), ...(routeBy === "ia" ? ["ruta-control"] : [])] : dispatch ? [DISPATCH_LABEL] : [];
  const taskId = createBoard(projectRoot).createTask({
    title: title ?? (task ? `Correcciones de la revisión de ${task}` : "Correcciones de la revisión"),
    description: reviewText(valid, { task, intro }),
    labels: [runLabel(runId), `role:${role}`, "revision", ...routing],
    acceptance: valid.map((c) => `${where(c)}: ${firstLine(c.text)}`),
  });
  const alive = state.status === "running" && isAlive(state.pid);
  return { taskId, role, route, alive };
}

function firstLine(s) {
  const l = String(s).trim().split(/\r?\n/)[0];
  return l.length > 120 ? `${l.slice(0, 117)}…` : l;
}
