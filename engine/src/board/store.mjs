import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml, stringify as toYaml } from "yaml";

/**
 * Tablero nativo de opensoma: una tarea por archivo legible en `.opensoma/board/tasks/TASK-N.md`
 * (datos en el encabezado YAML, descripción y notas en el cuerpo). Lo usan el motor (directo) y los agentes
 * (con las herramientas del servidor MCP de opensoma). Varios agentes pueden escribir a la vez: los números se
 * reservan con un candado y cada archivo se reemplaza entero de una vez.
 *
 * Estados: `todo` (pendiente), `doing` (en curso), `done` (hecha). Los nombres que se muestran los define
 * `.opensoma/board/board.yaml` (por defecto en castellano), así cada equipo usa su vocabulario.
 */

export const STATES = ["todo", "doing", "done"];
const DEFAULT_LABELS = { todo: "Pendiente", doing: "En curso", done: "Hecha" };
/** Nombres de otros tableros (Backlog.md) → estado. */
const ALIASES = { "to do": "todo", todo: "todo", pendiente: "todo", "in progress": "doing", doing: "doing", "en curso": "doing", done: "done", hecha: "done", completed: "done" };

export function boardDir(root) {
  return join(root, ".opensoma", "board");
}
const tasksDir = (root) => join(boardDir(root), "tasks");

/** Estado normalizado (acepta los nombres de Backlog.md y los que muestra el tablero). */
export function normalizeStatus(s) {
  const v = ALIASES[String(s ?? "").trim().toLowerCase()];
  if (!v) throw new Error(`Estado desconocido "${s}": usá ${STATES.join(", ")}`);
  return v;
}

/** Nombres que se muestran para cada estado. */
export function statusLabels(root) {
  const p = join(boardDir(root), "board.yaml");
  if (!existsSync(p)) return { ...DEFAULT_LABELS };
  try {
    return { ...DEFAULT_LABELS, ...(parseYaml(readFileSync(p, "utf8"))?.statuses ?? {}) };
  } catch {
    return { ...DEFAULT_LABELS };
  }
}

/** Crea el tablero (carpetas y board.yaml) si no existe. */
export function ensureBoard(root) {
  mkdirSync(tasksDir(root), { recursive: true });
  const p = join(boardDir(root), "board.yaml");
  if (!existsSync(p)) {
    writeFileSync(
      p,
      "# Tablero de opensoma. Podés cambiar cómo se llama cada estado (no los estados en sí).\nstatuses:\n" +
        Object.entries(DEFAULT_LABELS)
          .map(([k, v]) => `  ${k}: ${v}`)
          .join("\n") +
        "\n",
    );
  }
}

// ─── lectura y escritura de una tarea ───────────────────────────────────────

function fileOf(root, id) {
  if (!/^TASK-\d+$/.test(id)) throw new Error(`Id de tarea inválido: ${id}`);
  return join(tasksDir(root), `${id}.md`);
}

/** @returns {Task} */
function parseTask(text) {
  const t = text.replace(/\r\n/g, "\n");
  const m = t.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) throw new Error("Tarea sin encabezado");
  const meta = parseYaml(m[1]) ?? {};
  const body = m[2];
  // La descripción va de "## Descripción" hasta la ÚLTIMA "## Notas" (opensoma siempre las escribe al final). Adentro
  // puede tener títulos propios (## Objetivo, ## Alcance…): cortarla en el primer "## " la dejaba vacía, el agente
  // recibía la tarea sin descripción y, al reescribirse la tarea, se perdía.
  const head = body.indexOf("## Descripción\n");
  const notesAt = body.lastIndexOf("## Notas\n");
  const rawDescription = head === -1 ? "" : body.slice(head + "## Descripción\n".length, notesAt > head ? notesAt : undefined).trim();
  const notesText = notesAt !== -1 && notesAt > head ? body.slice(notesAt + "## Notas\n".length) : "";
  const notes = notesText
    .split("\n")
    .filter((l) => l.startsWith("- "))
    .map((l) => {
      const n = l.slice(2).match(/^\[([^\]]+)\]\s*(.*)$/);
      return n ? { at: n[1], text: n[2].replace(/\\n/g, "\n") } : { at: "", text: l.slice(2) };
    });
  return {
    id: String(meta.id),
    title: String(meta.title ?? ""),
    status: STATES.includes(meta.status) ? meta.status : "todo",
    labels: Array.isArray(meta.labels) ? meta.labels.map(String) : [],
    dependsOn: Array.isArray(meta.depends_on) ? meta.depends_on.map(String) : [],
    acceptance: Array.isArray(meta.acceptance) ? meta.acceptance.map((a) => ({ text: String(a.text ?? a), done: a.done === true })) : [],
    createdAt: meta.created ?? null,
    updatedAt: meta.updated ?? null,
    description: rawDescription === "(sin descripción)" ? "" : rawDescription,
    notes,
  };
}

function renderTask(t) {
  const meta = {
    id: t.id,
    title: t.title,
    status: t.status,
    labels: t.labels,
    depends_on: t.dependsOn,
    acceptance: t.acceptance.map((a) => ({ text: a.text, done: a.done })),
    created: t.createdAt,
    updated: t.updatedAt,
  };
  return (
    `---\n${toYaml(meta).trimEnd()}\n---\n\n## Descripción\n\n${t.description || "(sin descripción)"}\n\n## Notas\n\n` +
    (t.notes.length ? t.notes.map((n) => `- [${n.at}] ${n.text.replace(/\n/g, "\\n")}`).join("\n") : "") +
    "\n"
  );
}

function writeTask(root, t) {
  const p = fileOf(root, t.id);
  const tmp = `${p}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, renderTask(t));
  renameSync(tmp, p);
}

function readTask(root, id) {
  const p = fileOf(root, id);
  if (!existsSync(p)) throw new Error(`No existe la tarea ${id}`);
  return parseTask(readFileSync(p, "utf8"));
}

/** Reserva el próximo número de tarea (con candado: varios agentes pueden crear a la vez). */
function nextId(root) {
  ensureBoard(root);
  const lock = join(boardDir(root), "next.lock");
  const counter = join(boardDir(root), "next-id");
  for (let tries = 0; ; tries++) {
    let fd;
    try {
      fd = openSync(lock, "wx");
    } catch {
      // Candado de un proceso que murió: se libera a los 10 s
      try {
        if (Date.now() - statSync(lock).mtimeMs > 10_000) rmSync(lock, { force: true });
      } catch {
        /* lo liberó otro */
      }
      if (tries > 200) throw new Error("No se pudo reservar un número de tarea (tablero ocupado)");
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
      continue;
    }
    try {
      const fromFiles = readdirSync(tasksDir(root))
        .map((f) => Number(f.match(/^TASK-(\d+)\.md$/)?.[1] ?? 0))
        .reduce((a, b) => Math.max(a, b), 0);
      const saved = existsSync(counter) ? Number(readFileSync(counter, "utf8")) || 0 : 0;
      const n = Math.max(fromFiles, saved) + 1;
      writeFileSync(counter, String(n));
      return `TASK-${n}`;
    } finally {
      closeSync(fd);
      rmSync(lock, { force: true });
    }
  }
}

// ─── API del tablero ────────────────────────────────────────────────────────

/**
 * @typedef {{ id: string, title: string, status: "todo"|"doing"|"done", labels: string[], dependsOn: string[],
 *   acceptance: { text: string, done: boolean }[], createdAt: string|null, updatedAt: string|null,
 *   description: string, notes: { at: string, text: string }[] }} Task
 */

/** @returns {Task} */
export function createTask(root, { title, description = "", labels = [], acceptance = [], dependsOn = [] }) {
  if (!String(title ?? "").trim()) throw new Error("La tarea necesita un título");
  const now = new Date().toISOString();
  const t = {
    id: nextId(root),
    title: String(title).trim(),
    status: "todo",
    labels: [...new Set(labels.map(String))],
    dependsOn: [...new Set(dependsOn.map(String))],
    acceptance: acceptance.map((a) => ({ text: String(typeof a === "string" ? a : a.text), done: Boolean(a.done) })),
    createdAt: now,
    updatedAt: now,
    description: String(description ?? ""),
    notes: [],
  };
  writeTask(root, t);
  return t;
}

/**
 * Trae una tarea de otro tablero conservando su número (si ya existe una con ese número, no la pisa).
 * @returns {boolean} true si se importó
 */
export function importTask(root, t) {
  ensureBoard(root);
  if (existsSync(fileOf(root, t.id))) return false;
  const now = new Date().toISOString();
  writeTask(root, {
    id: t.id,
    title: String(t.title ?? t.id),
    status: STATES.includes(t.status) ? t.status : "todo",
    labels: [...new Set((t.labels ?? []).map(String))],
    dependsOn: [...new Set((t.dependsOn ?? []).map(String))],
    acceptance: (t.acceptance ?? []).map((a) => ({ text: String(a.text), done: Boolean(a.done) })),
    createdAt: t.createdAt ?? now,
    updatedAt: now,
    description: String(t.description ?? ""),
    notes: (t.notes ?? []).map((n) => ({ at: n.at ?? now, text: String(n.text) })),
  });
  return true;
}

/** @returns {Task} */
export function getTask(root, id) {
  return readTask(root, id);
}

/** Todas las tareas (opcional: con una etiqueta), ordenadas por número, con `ready` (dependencias hechas). */
export function listTasks(root, { label = null, status = null } = {}) {
  if (!existsSync(tasksDir(root))) return [];
  const all = readdirSync(tasksDir(root))
    .filter((f) => /^TASK-\d+\.md$/.test(f))
    .map((f) => {
      try {
        return parseTask(readFileSync(join(tasksDir(root), f), "utf8"));
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .sort((a, b) => Number(a.id.slice(5)) - Number(b.id.slice(5)));
  const byId = new Map(all.map((t) => [t.id, t]));
  return all
    .filter((t) => (!label || t.labels.includes(label)) && (!status || t.status === normalizeStatus(status)))
    .map((t) => ({ ...t, ready: t.dependsOn.every((d) => byId.get(d)?.status === "done") }));
}

/**
 * Cambios a una tarea. `status` solo lo usa el motor (los agentes no mueven tareas).
 * @returns {Task}
 */
export function editTask(root, id, changes) {
  const t = readTask(root, id);
  if (changes.title !== undefined) t.title = String(changes.title).trim() || t.title;
  if (changes.description !== undefined) t.description = String(changes.description);
  if (changes.status !== undefined) t.status = normalizeStatus(changes.status);
  for (const l of changes.addLabels ?? []) if (!t.labels.includes(l)) t.labels.push(String(l));
  if (changes.removeLabels?.length) t.labels = t.labels.filter((l) => !changes.removeLabels.includes(l));
  if (changes.dependsOn) t.dependsOn = [...new Set(changes.dependsOn.map(String))];
  for (const a of changes.addAcceptance ?? []) t.acceptance.push({ text: String(a), done: false });
  for (const n of changes.check ?? []) {
    if (!t.acceptance[n - 1]) throw new Error(`${id} no tiene el criterio ${n} (tiene ${t.acceptance.length})`);
    t.acceptance[n - 1].done = true;
  }
  for (const n of changes.uncheck ?? []) if (t.acceptance[n - 1]) t.acceptance[n - 1].done = false;
  if (changes.note) t.notes.push({ at: new Date().toISOString(), text: String(changes.note) });
  t.updatedAt = new Date().toISOString();
  writeTask(root, t);
  return t;
}

/** Borra una tarea del tablero (al eliminar la sesión que la creó). */
export function deleteTask(root, id) {
  rmSync(fileOf(root, id), { force: true });
}

/** Texto de una tarea para leer (agentes y prompts). */
export function formatTask(root, t) {
  const labels = statusLabels(root);
  const lines = [
    `${t.id} — ${t.title}`,
    `Estado: ${labels[t.status] ?? t.status}`,
    ...(t.labels.length ? [`Etiquetas: ${t.labels.join(", ")}`] : []),
    ...(t.dependsOn.length ? [`Depende de: ${t.dependsOn.join(", ")}`] : []),
    "",
    "Descripción:",
    t.description || "(sin descripción)",
  ];
  if (t.acceptance.length) {
    lines.push("", "Criterios de aceptación:", ...t.acceptance.map((a, i) => `- [${a.done ? "x" : " "}] #${i + 1} ${a.text}`));
  }
  if (t.notes.length) lines.push("", "Notas:", ...t.notes.map((n) => `- ${n.at.slice(0, 16).replace("T", " ")} ${n.text}`));
  return lines.join("\n");
}
