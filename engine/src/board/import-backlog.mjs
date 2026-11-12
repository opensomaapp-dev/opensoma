import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { importTask, normalizeStatus } from "./store.mjs";

/**
 * Pasa un tablero de Backlog.md (`backlog/tasks/*.md`) al tablero nativo de opensoma, conservando los números
 * de tarea, estados, etiquetas, dependencias, criterios de aceptación y notas.
 * @returns {{ imported: string[], skipped: string[] }}
 */
export function importBacklog(projectRoot, backlogDir = join(projectRoot, "backlog")) {
  const dirs = ["tasks", "completed"].map((d) => join(backlogDir, d)).filter((d) => existsSync(d));
  if (!dirs.length) throw new Error(`No hay un tablero de Backlog.md en ${backlogDir} (falta la carpeta tasks/).`);
  const imported = [];
  const skipped = [];
  for (const dir of dirs) {
    for (const f of readdirSync(dir).filter((x) => x.endsWith(".md"))) {
      const t = parseBacklogTask(readFileSync(join(dir, f), "utf8"));
      if (!t) continue;
      (importTask(projectRoot, t) ? imported : skipped).push(t.id);
    }
  }
  return { imported, skipped };
}

/** Una tarea de Backlog.md → tarea de opensoma (o null si no se entiende). */
export function parseBacklogTask(text) {
  const src = text.replace(/\r\n/g, "\n");
  const m = src.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return null;
  let meta;
  try {
    meta = parseYaml(m[1]) ?? {};
  } catch {
    return null;
  }
  const id = String(meta.id ?? "").toUpperCase();
  if (!/^TASK-\d+$/.test(id)) return null;
  const body = m[2];
  const section = (name) => {
    const s = body.match(new RegExp(`^## ${name}\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, "m"))?.[1] ?? "";
    return s.replace(/<!--[\s\S]*?-->/g, "").trim();
  };
  let status = "todo";
  try {
    status = normalizeStatus(meta.status ?? "todo");
  } catch {
    /* estado propio de ese tablero: queda pendiente */
  }
  const acceptance = section("Acceptance Criteria")
    .split("\n")
    .map((l) => l.match(/^- \[([ xX])\]\s*(?:#\d+\s*)?(.+)$/))
    .filter(Boolean)
    .map((x) => ({ done: x[1].toLowerCase() === "x", text: x[2].trim() }));
  const notesText = [section("Implementation Notes"), section("Notes")].filter(Boolean).join("\n\n");
  return {
    id,
    title: String(meta.title ?? id),
    status,
    labels: Array.isArray(meta.labels) ? meta.labels : [],
    dependsOn: (Array.isArray(meta.dependencies) ? meta.dependencies : []).map((d) => String(d).toUpperCase()),
    acceptance,
    createdAt: meta.created_date ? new Date(String(meta.created_date).replace(" ", "T")).toISOString() : null,
    description: section("Description"),
    notes: notesText ? [{ at: new Date().toISOString(), text: `(de Backlog.md) ${notesText}` }] : [],
  };
}
