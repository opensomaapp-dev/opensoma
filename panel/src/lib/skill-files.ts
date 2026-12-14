/**
 * Los archivos de una skill, para las pantallas y para el servidor del panel.
 *
 * Una skill sigue el estándar de las skills de agentes: una carpeta con su `SKILL.md` y, si hacen falta, más archivos
 * al lado (`references/`, `assets/`, `scripts/`). Acá está lo que no depende de nada: qué nombre de archivo vale y
 * cómo se reconocen las skills dentro de una carpeta que la persona elige para importar.
 *
 * Sin dependencias (ni textos): lo usan las pantallas, el servidor y sus pruebas.
 */

export type SkillFile = { rel: string; content: string };

/** La misma lista que el motor (`engine/src/team/skill-files.mjs`): una prueba avisa si dejan de coincidir. */
export const SKILL_TEXT_FILE = /\.(md|txt|ya?ml|json|xml|py|sh|ps1|js|mjs|ts|java|kt|properties|toml|ini|cfg|sql|gradle)$|^Dockerfile/i;
export const SKILL_FILE_MAX = 1_000_000;
/** Cuántos archivos además del SKILL.md puede tener una skill. */
export const SKILL_FILES_MAX = 200;

export type SkillFileProblem = "empty" | "skill-md" | "name" | "hidden" | "deep" | "type" | "big";

/** `references\guia.md` → `references/guia.md`, sin barras de más. */
export function cleanRel(rel: string): string {
  return String(rel ?? "")
    .replace(/\\/g, "/")
    .split("/")
    .map((s) => s.trim())
    .filter(Boolean)
    .join("/");
}

/** Por qué ese archivo no puede ir en una skill, o null si puede. */
export function skillFileProblem(rel: string, content = ""): SkillFileProblem | null {
  const clean = cleanRel(rel);
  if (!clean) return "empty";
  const parts = clean.split("/");
  if (clean.toLowerCase() === "skill.md") return "skill-md";
  if (parts.length > 5) return "deep";
  for (const s of parts) {
    if (s.startsWith(".") || s === "node_modules") return "hidden";
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]*$/.test(s)) return "name";
  }
  if (!SKILL_TEXT_FILE.test(parts[parts.length - 1])) return "type";
  if (content.length > SKILL_FILE_MAX) return "big";
  return null;
}

/** El nombre con el que se guarda una skill: minúsculas, sin acentos y con guiones. */
function slug(text: string): string {
  return String(text ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** El `name:` del encabezado de un SKILL.md ("" si no tiene). */
export function skillNameOf(content: string): string {
  const head = String(content ?? "").replace(/\r\n/g, "\n").match(/^---\n([\s\S]*?)\n---/);
  const m = head?.[1].match(/^name:\s*(.+)$/m);
  return m ? m[1].trim().replace(/^['"]|['"]$/g, "") : "";
}

export type FoundSkill = { id: string; content: string; files: SkillFile[] };

/**
 * Las skills que hay en una carpeta elegida para importar. `files` trae cada archivo con su ruta desde la carpeta
 * elegida (`mi-skill/SKILL.md`, `mi-skill/references/guia.md`): puede ser una sola skill o una carpeta con varias.
 * Cada `SKILL.md` es una skill, con todo lo que cuelga de su carpeta. Se saltean las carpetas ocultas (las copias que
 * dejan las herramientas: `.claude/`, `.cursor/`…), así una skill bajada con esas copias entra una sola vez.
 * `skipped`: lo que no se trae (no es de texto, es muy grande o tiene un nombre que no vale).
 */
export function skillsInFolder(files: { path: string; content: string }[]): { skills: FoundSkill[]; skipped: string[] } {
  const all = files
    .map((f) => ({ path: cleanRel(f.path), content: f.content }))
    .filter((f) => f.path && !f.path.split("/").some((s) => s.startsWith(".") || s === "node_modules"));
  const roots = all
    .filter((f) => /(^|\/)SKILL\.md$/i.test(f.path))
    .map((f) => ({ dir: f.path.split("/").slice(0, -1).join("/"), content: f.content }))
    // Primero las menos anidadas: la copia de trabajo antes que una copia dentro de otra carpeta
    .sort((a, b) => a.dir.split("/").length - b.dir.split("/").length || a.dir.localeCompare(b.dir));
  const skills: FoundSkill[] = [];
  const skipped: string[] = [];
  for (const root of roots) {
    const id = slug(skillNameOf(root.content)) || slug(root.dir.split("/").pop() ?? "");
    if (!id || skills.some((s) => s.id === id)) continue;
    const prefix = root.dir ? `${root.dir}/` : "";
    const own: SkillFile[] = [];
    for (const f of all) {
      if (!f.path.startsWith(prefix)) continue;
      const rel = f.path.slice(prefix.length);
      if (rel.toLowerCase() === "skill.md") continue;
      // Lo que cuelga de otra skill más adentro es de esa
      if (roots.some((r) => r.dir !== root.dir && r.dir.startsWith(prefix) && f.path.startsWith(`${r.dir}/`))) continue;
      if (skillFileProblem(rel, f.content)) skipped.push(f.path);
      else if (own.length < SKILL_FILES_MAX) own.push({ rel, content: f.content });
      else skipped.push(f.path);
    }
    skills.push({ id, content: root.content, files: own.sort((a, b) => a.rel.localeCompare(b.rel)) });
  }
  return { skills, skipped };
}
