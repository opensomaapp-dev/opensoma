import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml, parseDocument } from "yaml";
import { libraryDir } from "./library.mjs";
import { installedPacks, packLibraryDir } from "./pack-library.mjs";
import { packContentDir, panelPacksDir } from "./pack.mjs";

/**
 * Datos de project.yaml que exigen los packs instalados. Cada pack los declara en
 * `.opensoma/requirements/<nombre>.json` (llega a `.opensoma/library/packs/<pack>/requirements/`) y valen solo
 * para los equipos que usan ese pack. `label` y `help` (opcionales) son lo que muestra el formulario del panel:
 *
 *   {
 *     "title": "Identidad Java del proyecto",
 *     "why": "los agentes no inventan paquetes",
 *     "fields": [
 *       { "path": "java.group_id", "example": "com.tuempresa", "pattern": "^[a-z]…$", "reject": "^com\\.example" },
 *       { "path": "java.base_package", "example": "com.tuempresa.servicio", "startsWith": "java.group_id" }
 *     ],
 *     "note": "base_package tiene que empezar con group_id"
 *   }
 *
 * Se revisa antes de arrancar, para no gastar pasos hasta que un agente se bloquee por un dato que falta.
 */

function readProject(projectRoot) {
  const file = join(projectRoot, "project.yaml");
  if (!existsSync(file)) return { file, doc: null, text: "" };
  const text = readFileSync(file, "utf8");
  try {
    return { file, doc: parseYaml(text) ?? {}, text };
  } catch {
    return { file, doc: null, text };
  }
}

const valueAt = (doc, path) => path.split(".").reduce((o, k) => (o && typeof o === "object" ? o[k] : undefined), doc);
const PATH = /^[a-z_][a-z0-9_-]*(\.[a-z_][a-z0-9_-]*)*$/i;

function readRequirements(dir, pack) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .flatMap((f) => {
      try {
        const r = JSON.parse(readFileSync(join(dir, f), "utf8"));
        const fields = Array.isArray(r.fields) ? r.fields.filter((x) => x && PATH.test(String(x.path ?? ""))) : [];
        return fields.length ? [{ ...r, fields, id: f.replace(/\.json$/, ""), pack }] : [];
      } catch {
        return [];
      }
    });
}

/**
 * Requisitos de los packs: cada pack los trae en su carpeta (`packs/<pack>/requirements/`) y valen solo para los
 * equipos que usan ese pack (un equipo de diseño no necesita los datos que pide un pack de backend). Los de la
 * biblioteca común valen para todos; si son copia de los de un pack instalado antes (proyectos viejos), son de ese pack.
 * @param {string} projectRoot
 * @param {{ packs?: string[]|null }} [opts]  packs del equipo (null = todos los instalados)
 */
export function projectRequirements(projectRoot, { packs = null } = {}) {
  const installed = installedPacks(projectRoot);
  const scope = packs ?? installed;
  const out = [];
  for (const pack of installed) {
    if (!scope.includes(pack)) continue;
    out.push(...readRequirements(join(packLibraryDir(projectRoot, pack), "requirements"), pack));
  }
  for (const r of readRequirements(join(libraryDir(projectRoot), "requirements"), null)) {
    if (out.some((x) => x.id === r.id)) continue;
    // Proyecto de antes: el requisito quedó en la biblioteca común, pero lo trajo un pack (su copia intacta lo dice)
    const owner = installed.find((p) =>
      [join(panelPacksDir(projectRoot), p), join(projectRoot, "packs", p)].some((d) => existsSync(join(packContentDir(d), "requirements", `${r.id}.json`))),
    );
    if (owner && !scope.includes(owner)) continue;
    out.push({ ...r, pack: owner ?? null });
  }
  return out;
}

/**
 * ¿Falta algún dato que pide un pack del equipo? Devuelve el problema explicado (con el bloque a completar), o null.
 * @param {string} projectRoot
 * @param {{ packs?: string[]|null }} [opts]
 * @returns {string|null}
 */
export function projectIdentityProblem(projectRoot, opts = {}) {
  const reqs = projectRequirements(projectRoot, opts);
  if (!reqs.length) return null;
  const { doc } = readProject(projectRoot);
  const problems = [];
  for (const r of reqs) {
    const bad = r.fields.filter((f) => fieldProblem(doc, f));
    if (!bad.length) continue;
    // Bloque YAML para copiar: los campos del requisito, con el valor actual si está bien o el ejemplo si no
    const yaml = [];
    const opened = new Set();
    for (const f of r.fields) {
      const parts = f.path.split(".");
      for (let i = 0; i < parts.length - 1; i++) {
        const key = parts.slice(0, i + 1).join(".");
        if (!opened.has(key)) {
          opened.add(key);
          yaml.push(`${"  ".repeat(i + 2)}${parts[i]}:`);
        }
      }
      const current = valueAt(doc, f.path);
      const show = fieldProblem(doc, f) ? (f.example ?? "<completar>") : current;
      yaml.push(`${"  ".repeat(parts.length + 1)}${parts.at(-1)}: ${show}`);
    }
    problems.push(
      `Faltan datos del proyecto: ${r.title ?? "datos que pide un pack"}${r.why ? ` (${r.why})` : ""}.\n` +
        "  Completalos en el panel (Revisar que esté todo listo → Completar) o en project.yaml:\n\n" +
        yaml.join("\n") +
        "\n" +
        bad
          .map((f) => fieldProblem(doc, f))
          .filter((m) => m && m !== "falta")
          .map((m) => `\n  ${m}`)
          .join("") +
        (r.note ? `\n  ${r.note}` : ""),
    );
  }
  return problems.length ? problems.join("\n\n") : null;
}

/**
 * Para el formulario del panel: cada requisito con sus campos, el valor actual y qué tiene mal.
 * @returns {{ id: string, pack: string|null, title: string, why: string|null, note: string|null,
 *   fields: { path: string, label: string, help: string|null, example: string|null, value: string, problem: string|null }[] }[]}
 */
export function projectRequirementsState(projectRoot, opts = {}) {
  const { doc } = readProject(projectRoot);
  return projectRequirements(projectRoot, opts).map((r) => ({
    id: r.id,
    pack: r.pack,
    title: r.title ?? "Datos del proyecto",
    why: r.why ?? null,
    note: r.note ?? null,
    fields: r.fields.map((f) => {
      const v = valueAt(doc ?? {}, f.path);
      return {
        path: f.path,
        label: f.label ?? f.path,
        help: f.help ?? null,
        example: f.example != null ? String(f.example) : null,
        value: typeof v === "string" || typeof v === "number" ? String(v) : "",
        problem: fieldProblem(doc, f),
      };
    }),
  }));
}

/**
 * Guarda en project.yaml los datos del formulario, sin tocar el resto del archivo (ni sus comentarios).
 * Solo acepta campos que pide algún pack instalado: el panel no puede escribir cualquier cosa.
 * @param {string} projectRoot
 * @param {Record<string, string>} values  ruta → valor (ej. { "java.group_id": "com.banco" })
 * @param {{ packs?: string[]|null }} [opts]  para decir qué falta todavía (los del equipo)
 * @returns {string|null} lo que todavía falta (null = completo)
 */
export function saveProjectValues(projectRoot, values, opts = {}) {
  const allowed = new Set(projectRequirements(projectRoot).flatMap((r) => r.fields.map((f) => f.path)));
  const file = join(projectRoot, "project.yaml");
  const text = existsSync(file) ? readFileSync(file, "utf8") : "";
  const docu = parseDocument(text);
  if (docu.errors.length) throw new Error(`project.yaml tiene un error de formato: ${docu.errors[0].message.split("\n")[0]}`);
  if (!docu.contents) docu.contents = docu.createNode({});
  for (const [path, raw] of Object.entries(values ?? {})) {
    if (!allowed.has(path)) throw new Error(`Ningún pack pide el dato ${path}`);
    const value = String(raw ?? "").trim();
    if (value.length > 500) throw new Error(`${path}: demasiado largo`);
    if (value) docu.setIn(path.split("."), value);
    else if (docu.hasIn(path.split("."))) docu.deleteIn(path.split("."));
  }
  writeFileSync(file, docu.toString());
  return projectIdentityProblem(projectRoot, opts);
}

/** Qué tiene mal un campo ("falta", el motivo) o null si está bien. */
function fieldProblem(doc, f) {
  const v = valueAt(doc, f.path);
  if (typeof v !== "string" && typeof v !== "number") return "falta";
  const text = String(v);
  if (f.pattern && !new RegExp(f.pattern).test(text)) return `${f.path} no tiene el formato esperado (ej. ${f.example ?? "ver el pack"})`;
  if (f.reject && new RegExp(f.reject).test(text)) return "falta";
  if (f.startsWith) {
    const prefix = valueAt(doc, f.startsWith);
    if (typeof prefix === "string" && !text.startsWith(prefix)) return `${f.path} tiene que empezar con ${f.startsWith}`;
  }
  return null;
}

/**
 * Al instalar un pack: agrega a project.yaml las secciones de su plantilla que falten (ej. `java:`),
 * con sus valores de ejemplo para completar. No toca lo que ya existe.
 * @returns {string[]} secciones agregadas
 */
export function addPackProjectSections(projectRoot, packRoot) {
  const example = join(packRoot, "templates", "project.yaml.example");
  const { file, doc, text } = readProject(projectRoot);
  if (!existsSync(example) || !doc) return [];
  const exText = readFileSync(example, "utf8").replace(/\r\n/g, "\n");
  let exDoc;
  try {
    exDoc = parseYaml(exText) ?? {};
  } catch {
    return [];
  }
  const added = [];
  let out = text.replace(/\s*$/, "\n");
  for (const key of Object.keys(exDoc)) {
    if (key in doc) continue;
    // El bloque tal cual está en la plantilla (desde "key:" hasta la próxima clave de primer nivel)
    const m = exText.match(new RegExp(`^${key}:[^\\n]*\\n(?:(?:[ \\t]+[^\\n]*|)\\n)*`, "m"));
    if (!m) continue;
    out += `\n# Agregado por el pack: completalo con los datos reales del proyecto\n${m[0].replace(/\n+$/, "\n")}`;
    added.push(key);
  }
  if (added.length) writeFileSync(file, out);
  return added;
}
