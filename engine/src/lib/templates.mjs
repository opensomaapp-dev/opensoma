import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml, stringify as toYaml } from "yaml";
import { libraryDir } from "./library.mjs";

/**
 * Plantillas de la biblioteca de opensoma (`.opensoma/library/templates/<id>.md`): archivos base con
 * placeholders `{{NOMBRE}}` (un pom.xml, un Dockerfile, una clase…) que usan las skills y los agentes.
 *
 * Formato: frontmatter YAML + el contenido (normalmente en un bloque de código):
 *
 *   ---
 *   id: Dockerfile.native
 *   name: Dockerfile Native
 *   type: docker
 *   description: Dockerfile GraalVM native image
 *   placeholders: [PROJECT_NAME, JAVA_VERSION, PORT, ARTIFACT_ID]
 *   skills: [backend-java-scaffold]     # las skills que la usan (un rol con esa skill la recibe)
 *   agents: [devops-engineer]           # agentes base que la reciben siempre
 *   ---
 *   ```dockerfile
 *   FROM ...
 *   ```
 *
 * Los packs las traen en `.opencode/templates/` y al instalarlos se suman a la biblioteca.
 */

export const TEMPLATE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;

const dirOf = (projectRoot) => join(libraryDir(projectRoot), "templates");

/** Ruta relativa al proyecto, para referenciarla desde los agentes. */
export function templateRel(id, libRel = ".opensoma/library") {
  return `${libRel}/templates/${id}.md`;
}

function parseTemplate(id, text) {
  const m = String(text).replace(/\r\n/g, "\n").match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  let meta = {};
  if (m) {
    try {
      meta = parseYaml(m[1]) ?? {};
    } catch {
      meta = {};
    }
  }
  const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim()).map((x) => x.trim()) : []);
  return {
    id: typeof meta.id === "string" && meta.id.trim() ? meta.id.trim() : id,
    name: typeof meta.name === "string" ? meta.name : id,
    type: typeof meta.type === "string" ? meta.type : "",
    step: typeof meta.step === "string" ? meta.step : "",
    description: typeof meta.description === "string" ? meta.description : "",
    placeholders: list(meta.placeholders),
    skills: list(meta.skills),
    agents: list(meta.agents),
    content: (m ? m[2] : String(text)).replace(/^\n+/, ""),
  };
}

/**
 * Plantillas de una carpeta (la común o la de un pack), con la ruta relativa al proyecto para referenciarlas.
 * @param {string} dir
 * @param {string} relBase  ej. ".opensoma/library" o ".opensoma/library/packs/java"
 */
export function listTemplatesIn(dir, relBase) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .map((f) => ({ ...parseTemplate(f.slice(0, -3), readFileSync(join(dir, f), "utf8")), path: `${relBase}/templates/${f}` }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

/** @returns {ReturnType<typeof parseTemplate>[]} */
export function listTemplates(projectRoot) {
  const dir = dirOf(projectRoot);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .map((f) => parseTemplate(f.slice(0, -3), readFileSync(join(dir, f), "utf8")))
    .sort((a, b) => a.id.localeCompare(b.id));
}

export function readTemplate(projectRoot, id) {
  if (!TEMPLATE_ID.test(id)) return null;
  const f = join(dirOf(projectRoot), `${id}.md`);
  return existsSync(f) ? parseTemplate(id, readFileSync(f, "utf8")) : null;
}

/**
 * Crea o reemplaza una plantilla.
 * @param {{ id: string, name?: string, type?: string, step?: string, description?: string,
 *           placeholders?: string[], skills?: string[], agents?: string[], content: string }} t
 */
export function saveTemplate(projectRoot, t) {
  if (!TEMPLATE_ID.test(t.id ?? "")) throw new Error(`Id de plantilla inválido: "${t.id}" (letras, números, punto, guion o guion bajo)`);
  const meta = {
    id: t.id,
    name: t.name?.trim() || t.id,
    ...(t.type?.trim() ? { type: t.type.trim() } : {}),
    ...(t.step?.trim() ? { step: t.step.trim() } : {}),
    ...(t.description?.trim() ? { description: t.description.trim() } : {}),
    placeholders: [...new Set((t.placeholders ?? []).map((p) => p.trim()).filter(Boolean))],
    ...(t.skills?.length ? { skills: [...new Set(t.skills)] } : {}),
    ...(t.agents?.length ? { agents: [...new Set(t.agents)] } : {}),
  };
  const dir = dirOf(projectRoot);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${t.id}.md`), `---\n${toYaml(meta, { lineWidth: 0, flowCollectionPadding: false }).trimEnd()}\n---\n\n${String(t.content ?? "").trim()}\n`);
  return readTemplate(projectRoot, t.id);
}

export function deleteTemplate(projectRoot, id) {
  if (!TEMPLATE_ID.test(id)) throw new Error(`Id de plantilla inválido: "${id}"`);
  rmSync(join(dirOf(projectRoot), `${id}.md`), { force: true });
}

/** Placeholders `{{NOMBRE}}` que aparecen en el contenido (para sugerirlos al crear una plantilla). */
export function detectPlaceholders(content) {
  return [...new Set([...String(content).matchAll(/\{\{\s*([A-Z][A-Z0-9_]*)\s*\}\}/g)].map((m) => m[1]))];
}

/**
 * Plantillas que recibe un rol: las que pide el rol (team.yaml `templates:`), las de su agente base (bindings
 * del pack o `agents:` de la plantilla) y las que usan sus skills (`skills:` de la plantilla).
 * @param {ReturnType<typeof parseTemplate>[]} all
 */
export function templatesForRole(all, { base = null, skills = [], own = [], fromBinding = [] }) {
  const want = new Set([...own, ...fromBinding]);
  return all.filter((t) => want.has(t.id) || (base && t.agents.includes(base)) || t.skills.some((s) => skills.includes(s)));
}
