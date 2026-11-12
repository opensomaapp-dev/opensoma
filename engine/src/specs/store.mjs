import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml, stringify as toYaml } from "yaml";

/**
 * Especificaciones nativas de opensoma: lo que el equipo tiene que construir o resolver, escrito por quien
 * analiza el pedido y leído por todos. Viven en `specs/<área>/<nombre>.md` del proyecto (a la vista y guardadas
 * con el trabajo). El encabezado lo maneja opensoma (título, estado, fuente); el contenido lo define el pack
 * (requisitos y escenarios para software, hechos y pretensiones para un caso legal…).
 *
 * Estados: `borrador` (lo escribe el equipo) y `aprobada` (la aprobó una persona).
 */

export const SPEC_STATES = ["borrador", "aprobada"];
const SLUG = /^[a-z0-9][a-z0-9-]{0,60}$/;

export function specsDir(root) {
  return join(root, "specs");
}

/** "area/nombre" → { area, name }; valida que sean nombres de carpeta y archivo seguros. */
export function parseSpecId(id) {
  const [area, name = "spec", extra] = String(id ?? "").replace(/\.md$/, "").split("/");
  if (extra !== undefined || !SLUG.test(area) || !SLUG.test(name)) {
    throw new Error(`Especificación inválida "${id}": usá área/nombre en minúsculas con guiones (ej. usuarios/alta)`);
  }
  return { area, name, id: `${area}/${name}` };
}

const fileOf = (root, id) => {
  const { area, name } = parseSpecId(id);
  return join(specsDir(root), area, `${name}.md`);
};

function parseSpec(id, text) {
  const t = text.replace(/\r\n/g, "\n");
  const m = t.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  const meta = m ? (parseYaml(m[1]) ?? {}) : {};
  const content = (m ? m[2] : t).trim();
  const { area, name } = parseSpecId(id);
  return {
    id: `${area}/${name}`,
    area,
    name,
    title: String(meta.title ?? content.match(/^#\s+(.+)$/m)?.[1] ?? `${area}/${name}`),
    status: SPEC_STATES.includes(meta.status) ? meta.status : "borrador",
    source: meta.source ?? null,
    updatedAt: meta.updated ?? null,
    content,
  };
}

/** Especificaciones del proyecto (opcional: de un área), ordenadas por id. */
export function listSpecs(root, { area = null } = {}) {
  const dir = specsDir(root);
  if (!existsSync(dir)) return [];
  const out = [];
  for (const a of readdirSync(dir)) {
    if (!SLUG.test(a) || (area && a !== area)) continue;
    let st;
    try {
      st = statSync(join(dir, a));
    } catch {
      continue;
    }
    if (!st.isDirectory()) continue;
    for (const f of readdirSync(join(dir, a))) {
      const name = f.replace(/\.md$/, "");
      if (!f.endsWith(".md") || !SLUG.test(name)) continue;
      try {
        out.push(parseSpec(`${a}/${name}`, readFileSync(join(dir, a, f), "utf8")));
      } catch {
        /* archivo raro: no se lista */
      }
    }
  }
  return out.sort((x, y) => x.id.localeCompare(y.id));
}

export function readSpec(root, id) {
  const p = fileOf(root, id);
  if (!existsSync(p)) throw new Error(`No existe la especificación ${parseSpecId(id).id}`);
  return parseSpec(id, readFileSync(p, "utf8"));
}

/**
 * Escribe (crea o reemplaza) una especificación. Al cambiar el contenido vuelve a borrador.
 * @returns {ReturnType<typeof readSpec>}
 */
export function writeSpec(root, { id, title, content, source = undefined, status = undefined }) {
  const { area, name } = parseSpecId(id);
  const body = String(content ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/^---\n[\s\S]*?\n---\n?/, "") // si el agente mandó su propio encabezado, manda el de opensoma
    .trim();
  if (!body) throw new Error("La especificación necesita contenido");
  const p = fileOf(root, id);
  const prev = existsSync(p) ? parseSpec(id, readFileSync(p, "utf8")) : null;
  const meta = {
    title: String(title ?? prev?.title ?? body.match(/^#\s+(.+)$/m)?.[1] ?? `${area}/${name}`).trim(),
    status: status ?? (prev && prev.content === body ? prev.status : "borrador"),
    source: source === undefined ? (prev?.source ?? null) : source,
    updated: new Date().toISOString(),
  };
  if (!SPEC_STATES.includes(meta.status)) throw new Error(`Estado de especificación inválido: ${meta.status}`);
  mkdirSync(join(specsDir(root), area), { recursive: true });
  const tmp = `${p}.${process.pid}.tmp`;
  writeFileSync(tmp, `---\n${toYaml(meta).trimEnd()}\n---\n\n${body}\n`);
  renameSync(tmp, p);
  return readSpec(root, id);
}

/** Cambia el estado (aprobar una especificación es de una persona, no de un agente). */
export function setSpecStatus(root, id, status) {
  const s = readSpec(root, id);
  return writeSpec(root, { id: s.id, title: s.title, content: s.content, source: s.source, status });
}

/** Crea `specs/` con un README que explica qué va ahí. */
export function ensureSpecs(root) {
  const dir = specsDir(root);
  mkdirSync(dir, { recursive: true });
  const readme = join(dir, "README.md");
  if (!existsSync(readme)) {
    writeFileSync(
      readme,
      "# Especificaciones\n\n" +
        "Lo que el equipo tiene que construir o resolver, escrito a partir del pedido y de la fuente (Notion, un documento…).\n" +
        "Una carpeta por área (`specs/<área>/<nombre>.md`). Los agentes las escriben y leen con las herramientas\n" +
        "`spec_write`, `spec_list` y `spec_read` del MCP de opensoma; el formato del contenido lo define el pack del equipo.\n",
    );
  }
}

/** Texto de una especificación para leer (agentes). */
export function formatSpec(s) {
  return `${s.id} — ${s.title} (${s.status})${s.source ? `\nFuente: ${s.source}` : ""}\n\n${s.content}`;
}
