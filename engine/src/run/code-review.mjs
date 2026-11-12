import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";
import { loadRunTeam } from "../team/build.mjs";
import { loadRun, planTeam } from "./engine.mjs";
import { requestChanges as defaultRequestChanges, reviewText } from "./review.mjs";
import { routeOptions, suggestRoute as defaultSuggestRoute } from "./dispatch-suggest.mjs";
import { ownerRoles } from "./revision.mjs";

/**
 * Comentarios del editor de código (pantalla Código): la persona marca líneas o archivos con lo que quiere cambiar.
 * Quedan como borradores hasta que los envía al equipo: una tarea por archivo para el rol que lo hizo (o el que
 * trabaja por tarea), en una sesión del equipo que se retoma para hacerlas. Igual que el Revisor, pero sobre el
 * proyecto entero y sin depender de una entrega.
 */

const file = (projectRoot) => join(projectRoot, ".opensoma", "codigo", "comentarios.json");

/**
 * @typedef {{ id: string, file: string, line: number|null, endLine: number|null, excerpt: string, text: string,
 *   status: "borrador"|"enviado", createdAt: string, task?: string, run?: string, role?: string, sentAt?: string }} CodeComment
 */

/** @returns {{ comments: CodeComment[] }} */
export function readCodeComments(projectRoot) {
  try {
    const doc = JSON.parse(readFileSync(file(projectRoot), "utf8"));
    return { comments: Array.isArray(doc.comments) ? doc.comments : [] };
  } catch {
    return { comments: [] };
  }
}

function write(projectRoot, doc) {
  mkdirSync(dirname(file(projectRoot)), { recursive: true });
  writeFileSync(file(projectRoot), JSON.stringify(doc, null, 2));
}

const cleanPath = (p) => {
  const r = String(p ?? "").replace(/\\/g, "/").replace(/^\/+/, "").trim();
  if (!r || r.split("/").includes("..")) throw new Error(`Archivo inválido: ${p}`);
  return r;
};

/**
 * Agrega un comentario (borrador). Sin línea = sobre todo el archivo.
 * @param {string} projectRoot
 * @param {{ file: string, line?: number|null, endLine?: number|null, excerpt?: string, text: string }} c
 * @returns {CodeComment}
 */
export function addCodeComment(projectRoot, c) {
  const text = String(c.text ?? "").trim();
  if (!text) throw new Error("Escribí el comentario");
  const line = Number.isInteger(c.line) && c.line > 0 ? c.line : null;
  const endLine = line && Number.isInteger(c.endLine) && c.endLine > line ? c.endLine : null;
  const comment = {
    id: randomUUID().replace(/-/g, "").slice(0, 10),
    file: cleanPath(c.file),
    line,
    endLine,
    excerpt: String(c.excerpt ?? "").slice(0, 4000),
    text: text.slice(0, 8000),
    status: "borrador",
    createdAt: new Date().toISOString(),
  };
  const doc = readCodeComments(projectRoot);
  doc.comments.push(comment);
  write(projectRoot, doc);
  return comment;
}

/** Cambia el texto de un borrador, o quita un comentario (`remove`). */
export function updateCodeComment(projectRoot, id, { text, remove = false } = {}) {
  const doc = readCodeComments(projectRoot);
  const c = doc.comments.find((x) => x.id === id);
  if (!c) throw new Error("No existe ese comentario");
  if (remove) doc.comments = doc.comments.filter((x) => x.id !== id);
  else {
    if (c.status !== "borrador") throw new Error("Ya se envió al equipo: no se puede cambiar");
    const t = String(text ?? "").trim();
    if (!t) throw new Error("Escribí el comentario");
    c.text = t.slice(0, 8000);
  }
  write(projectRoot, doc);
  return readCodeComments(projectRoot);
}

/** Borradores agrupados por archivo (una tarea por archivo). */
function draftsByFile(projectRoot) {
  const drafts = readCodeComments(projectRoot).comments.filter((c) => c.status === "borrador");
  if (!drafts.length) throw new Error("No hay comentarios para enviar");
  const byFile = new Map();
  for (const c of drafts) byFile.set(c.file, [...(byFile.get(c.file) ?? []), c]);
  return byFile;
}

/** Los comentarios de un archivo, como los va a leer el equipo. */
const asReview = (f, list) => list.map((c) => ({ file: f, line: c.endLine ? null : c.line, anchor: c.endLine ? `líneas ${c.line}-${c.endLine}` : null, code: c.excerpt, text: c.text }));

/**
 * Antes de enviar: a quién le tocaría cada archivo (lo decide la IA por defecto, en paralelo). La persona lo ve y lo
 * puede cambiar. Un archivo sin sugerencia (la IA no respondió) lo despacha el motor al empezar la tarea.
 * @returns {Promise<{ runId: string, roles: { id: string, description: string, access: string, tool: string, stage: "plan"|"task"|"close"|"publish" }[], suggestions: { file: string, comments: number, roles: string[]|null, reason: string|null }[] }>}
 */
export async function suggestCodeRoutes(projectRoot, runId, { suggestRoute = defaultSuggestRoute } = {}) {
  const byFile = draftsByFile(projectRoot);
  const roles = routeOptions(projectRoot, runId);
  const suggestions = await Promise.all(
    [...byFile].map(async ([f, list]) => {
      let s = null;
      try {
        s = await suggestRoute(projectRoot, runId, reviewText(asReview(f, list)));
      } catch {
        /* sin sugerencia: decide el motor */
      }
      return { file: f, comments: list.length, roles: s?.roles ?? null, reason: s?.reason ?? null };
    }),
  );
  return { runId, roles, suggestions };
}

/**
 * Envía los borradores al equipo, en la sesión indicada: una tarea por archivo. Con `routes[archivo]` va esa ruta
 * (by "ia": la persona aceptó la sugerencia tal cual, se controla al final; "persona": la cambió); si no, el motor
 * la despacha al empezar.
 * @param {{ requestChanges?: Function, routes?: Record<string, { roles: string[], by?: "ia"|"persona" }> }} [opts]
 * @returns {{ runId: string, tasks: { taskId: string, role: string, file: string, comments: number, route: string[]|null }[], alive: boolean }}
 */
export function sendCodeComments(projectRoot, runId, { requestChanges = defaultRequestChanges, routes = {} } = {}) {
  const doc = readCodeComments(projectRoot);
  const byFile = draftsByFile(projectRoot);
  const state = loadRun(projectRoot, runId);
  const plan = planTeam(loadRunTeam(projectRoot, state));
  if (!plan.taskRole) throw new Error("El equipo no tiene roles que trabajen por tarea: no hay a quién pedirle los cambios");
  let owners = {};
  try {
    owners = ownerRoles(state, [...byFile.keys()], plan.taskRole);
  } catch {
    /* sin historia de la sesión: el que trabaja por tarea */
  }
  const tasks = [];
  let alive = false;
  for (const [f, list] of byFile) {
    const role = plan.pipeline.has(owners[f]) ? owners[f] : plan.taskRole;
    const chosen = routes[f]?.roles?.length ? routes[f] : null;
    const r = requestChanges(projectRoot, runId, {
      role,
      title: `Cambios pedidos en el editor: ${f}`,
      intro: existsSync(join(state.integrationDir ?? projectRoot, f)) ? null : `${f} no existe todavía: crealo si el comentario lo pide.`,
      comments: asReview(f, list),
      ...(chosen ? { route: chosen.roles, routeBy: chosen.by === "ia" ? "ia" : "persona" } : {}),
    });
    alive ||= r.alive;
    tasks.push({ taskId: r.taskId, role: r.role, file: f, comments: list.length, route: r.route ?? null });
    const ids = new Set(list.map((c) => c.id));
    for (const c of doc.comments.filter((x) => ids.has(x.id))) Object.assign(c, { status: "enviado", task: r.taskId, run: runId, role: r.role, sentAt: new Date().toISOString() });
  }
  write(projectRoot, doc);
  return { runId, tasks, alive };
}
