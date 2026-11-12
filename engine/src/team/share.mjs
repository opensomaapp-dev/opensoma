import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { LIBRARY, libraryDir, migrateLegacyLibrary } from "../lib/library.mjs";
import { dirname, join, normalize, sep } from "node:path";
import { parseDocument, parse as parseYaml } from "yaml";
import { TEAM_FILE, projectContext } from "./build.mjs";
import { resolveRole } from "./adapters.mjs";
import { parseTeamYaml } from "./spec.mjs";

import { needsToolLogin } from "../lib/mcp-login-hosts.mjs";
/**
 * Compartir equipos entre PCs: un solo archivo `.soma-team.json` con el team.yaml y, si se pide,
 * las skills, rules y agentes base que usa cada rol. En la otra PC se importa y queda listo.
 *
 * Nunca viaja un secreto: los valores de MCP que no son referencias (${VAR}) se reemplazan por una.
 */

export const TEAM_BUNDLE_FORMAT = "opensoma-team";
export const TEAM_BUNDLE_EXT = ".soma-team.json";
const MAX_FILE = 1_000_000;
const TEXT_FILE = /\.(md|txt|ya?ml|json|xml|py|sh|ps1|js|mjs|ts|java|kt|properties|toml|ini|cfg|sql|gradle)$|^Dockerfile/i;
const SAFE_NAME = /^[a-z0-9][a-z0-9._-]*$/i;

/**
 * @param {string} projectRoot
 * @param {{ withAssets?: boolean, frameworkPackRoot?: string|null }} [opts]
 *   withAssets: incluye skills, rules y agentes base. Las heredadas de un training pack quedan
 *   asignadas directo al rol, así el equipo funciona igual sin ese pack instalado.
 */
export function exportTeam(projectRoot, { withAssets = true, frameworkPackRoot = null } = {}) {
  const path = join(projectRoot, TEAM_FILE);
  if (!existsSync(path)) throw new Error(`No hay ${TEAM_FILE} en ${projectRoot}: armá y guardá el equipo primero.`);
  const text = readFileSync(path, "utf8");
  const team = parseTeamYaml(text); // valida
  const doc = parseDocument(text);
  const warnings = [];

  // Secretos: solo viajan referencias ${VAR}
  for (const [name, server] of Object.entries(doc.toJS().mcp ?? {})) {
    for (const field of ["env", "headers"]) {
      for (const [k, v] of Object.entries(server?.[field] ?? {})) {
        if (typeof v === "string" && !/^\$\{[A-Z_][A-Z0-9_]*\}$/i.test(v.trim()) && !/\$\{[A-Z_][A-Z0-9_]*\}/i.test(v)) {
          const ref = /^[A-Z_][A-Z0-9_]*$/i.test(k) ? k.toUpperCase() : `${name.toUpperCase().replace(/[^A-Z0-9]/g, "_")}_TOKEN`;
          doc.setIn(["mcp", name, field, k], `\${${ref}}`);
          warnings.push(`El valor de ${name}.${field}.${k} no se exporta (podría ser un secreto): en la otra PC se carga como ${ref}.`);
        }
      }
    }
  }

  const bundle = {
    format: TEAM_BUNDLE_FORMAT,
    version: 1,
    name: team.name,
    exportedAt: new Date().toISOString(),
    withAssets,
    team: "",
    skills: {},
    rules: {},
    agents: {},
    templates: {},
    summary: {
      roles: team.roles.map((r) => ({ id: r.id, tool: r.tool, description: r.description || "", replicas: r.replicas, skills: [], rules: [] })),
    },
  };

  if (withAssets) {
    const ctx = projectContext(projectRoot, frameworkPackRoot, { packs: team.packs ?? null });
    for (const role of team.roles) {
      const b = role.inherit !== false && role.base ? ctx.binding(role.base, role.area ?? null) : null;
      const skills = [...new Set([...(b?.skills ?? []), ...role.skills])];
      const rules = [...new Set([...(b?.rules ?? []), ...(role.rules ?? [])].map((r) => (r.endsWith(".md") ? r : `${r}.md`)))];
      if (b) {
        // Lo heredado del pack pasa a ser del rol: en la otra PC no hace falta el pack
        if (skills.length) doc.setIn(["roles", role.id, "skills"], skills);
        if (rules.length) doc.setIn(["roles", role.id, "rules"], rules);
        doc.setIn(["roles", role.id, "inherit"], false);
      }
      const sum = bundle.summary.roles.find((r) => r.id === role.id);
      sum.skills = skills;
      sum.rules = rules;

      for (const s of skills) {
        if (bundle.skills[s]) continue;
        const files = readDirTexts(join(libraryDir(projectRoot), "skills", s), warnings, `skill ${s}`);
        if (Object.keys(files).length) bundle.skills[s] = files;
        else warnings.push(`La skill ${s} (rol ${role.id}) no está instalada en este proyecto: no se incluye.`);
      }
      for (const r of rules) {
        if (bundle.rules[r] !== undefined) continue;
        const p = join(libraryDir(projectRoot), "rules", r);
        if (existsSync(p)) bundle.rules[r] = readFileSync(p, "utf8");
        else warnings.push(`La rule ${r} (rol ${role.id}) no está en este proyecto: no se incluye.`);
      }
      // Plantillas que recibe el rol (las de su base pasan a ser explícitas: en la otra PC no hace falta el pack)
      const eff = resolveRole(role, ctx);
      if (b && eff.templates.length) doc.setIn(["roles", role.id, "templates"], eff.templates.map((t) => t.id));
      sum.templates = eff.templates.map((t) => t.id);
      for (const t of eff.templates) {
        const p = join(libraryDir(projectRoot), "templates", `${t.id}.md`);
        if (!bundle.templates[t.id] && existsSync(p)) bundle.templates[t.id] = readFileSync(p, "utf8");
      }
      // Agente base propio del proyecto (los del framework ya vienen con opensoma)
      if (role.base && !bundle.agents[role.base]) {
        const own = join(libraryDir(projectRoot), "agents", `${role.base}.md`);
        const inFramework = frameworkPackRoot && existsSync(join(frameworkPackRoot, ".opencode", "agents", `${role.base}.md`));
        if (existsSync(own) && !inFramework) bundle.agents[role.base] = readFileSync(own, "utf8");
      }
    }
  }

  bundle.team = String(doc);
  return { bundle, warnings };
}

function readDirTexts(root, warnings, what) {
  const out = {};
  if (!existsSync(root)) return out;
  const walk = (dir, rel) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (e.name !== "node_modules" && !e.name.startsWith(".")) walk(join(dir, e.name), r);
      } else if (TEXT_FILE.test(e.name)) {
        const content = readFileSync(join(dir, e.name), "utf8");
        if (content.length <= MAX_FILE) out[r] = content;
        else warnings.push(`${what}: ${r} es muy grande y no se incluye.`);
      } else {
        warnings.push(`${what}: ${r} no es texto y no se incluye.`);
      }
    }
  };
  walk(root, "");
  return out;
}

/** Valida un archivo de equipo (lo que llega de afuera no se da por bueno). */
export function readBundle(input) {
  let b = input;
  if (typeof input === "string") {
    try {
      b = JSON.parse(input);
    } catch {
      throw new Error("El archivo no es un equipo de opensoma (JSON inválido).");
    }
  }
  if (!b || b.format !== TEAM_BUNDLE_FORMAT || typeof b.team !== "string") {
    throw new Error(`El archivo no es un equipo de opensoma (se esperaba un ${TEAM_BUNDLE_EXT}).`);
  }
  if (b.version !== 1) throw new Error(`Versión de equipo no soportada (${b.version}). Actualizá opensoma.`);
  const team = parseTeamYaml(b.team); // valida el equipo completo
  for (const [kind, map] of [["skills", b.skills], ["rules", b.rules], ["agents", b.agents]]) {
    if (map !== undefined && (typeof map !== "object" || Array.isArray(map))) throw new Error(`Sección ${kind} inválida.`);
  }
  return { bundle: b, team };
}

/**
 * Importa un equipo en el proyecto: team.yaml (se guarda copia del anterior), skills, rules y agentes base.
 * Skills/rules con el mismo nombre que ya existen y son distintas: se dejan las tuyas salvo `overwrite`.
 * @param {string} projectRoot
 * @param {object|string} input
 * @param {{ overwrite?: boolean }} [opts]
 */
export function importTeam(projectRoot, input, { overwrite = false } = {}) {
  const { bundle, team } = readBundle(input);
  const result = { name: team.name, roles: team.roles.map((r) => r.id), written: [], kept: [], backup: null, warnings: [] };
  // Proyecto con la biblioteca vieja en .opencode/: se pasa a .opensoma/library antes de escribir
  migrateLegacyLibrary(projectRoot);

  // Primero se valida todo lo que viene en el archivo; recién después se escribe (nada a medias)
  const ops = [];
  for (const [skill, files] of Object.entries(bundle.skills ?? {})) {
    if (!SAFE_NAME.test(skill)) throw new Error(`Nombre de skill inválido: ${skill}`);
    for (const [rel, content] of Object.entries(files ?? {})) {
      if (typeof content === "string") ops.push({ rel: `${LIBRARY}/skills/${skill}/${rel}`, content });
    }
  }
  for (const [rule, content] of Object.entries(bundle.rules ?? {})) {
    if (!SAFE_NAME.test(rule) || !rule.endsWith(".md")) throw new Error(`Nombre de rule inválido: ${rule}`);
    if (typeof content === "string") ops.push({ rel: `${LIBRARY}/rules/${rule}`, content });
  }
  for (const [agent, content] of Object.entries(bundle.agents ?? {})) {
    if (!SAFE_NAME.test(agent)) throw new Error(`Nombre de agente inválido: ${agent}`);
    // Un agente base que ya existe en el proyecto nunca se pisa
    if (typeof content === "string") ops.push({ rel: `${LIBRARY}/agents/${agent}.md`, content, keepExisting: true });
  }
  for (const [id, content] of Object.entries(bundle.templates ?? {})) {
    if (!SAFE_NAME.test(id)) throw new Error(`Nombre de plantilla inválido: ${id}`);
    if (typeof content === "string") ops.push({ rel: `${LIBRARY}/templates/${id}.md`, content });
  }
  for (const op of ops) op.target = safeJoin(projectRoot, op.rel);

  for (const { rel, target, content, keepExisting } of ops) {
    if (existsSync(target)) {
      if (keepExisting || readFileSync(target, "utf8") === content) continue;
      if (!overwrite) {
        result.kept.push(rel);
        continue;
      }
    }
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
    result.written.push(rel);
  }

  const teamPath = join(projectRoot, TEAM_FILE);
  if (existsSync(teamPath)) {
    const prev = readFileSync(teamPath, "utf8");
    if (prev !== bundle.team) {
      const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
      const rel = `.opensoma/team.backup-${stamp}.yaml`;
      mkdirSync(join(projectRoot, ".opensoma"), { recursive: true });
      writeFileSync(join(projectRoot, rel), prev);
      result.backup = rel;
    }
  }
  writeFileSync(teamPath, bundle.team);
  result.written.push(TEAM_FILE);

  // Qué le falta a la otra PC para correr: secretos y logins
  const mcp = parseYaml(bundle.team)?.mcp ?? {};
  for (const [name, s] of Object.entries(mcp)) {
    if (s?.auth === "tool" || (s?.auth === "oauth" && needsToolLogin(s.url ?? ""))) result.warnings.push(`Conectá ${name} desde cada herramienta que la usa (Integraciones → ${name} → Conectar).`);
    else if (s?.auth === "oauth") result.warnings.push(`Conectá ${name} con tu cuenta (Integraciones → Conectar).`);
    for (const v of [...Object.values({ ...(s?.env ?? {}), ...(s?.headers ?? {}) }), ...(s?.url ? [s.url] : [])]) {
      for (const m of String(v).matchAll(/\$\{([A-Z_][A-Z0-9_]*)\}/gi)) result.warnings.push(`Cargá el secreto ${m[1]} (usado por ${name}).`);
    }
  }
  if (result.kept.length) {
    result.warnings.push(`${result.kept.length} archivo(s) de skills/rules ya existían con otro contenido y se dejaron los tuyos.`);
  }
  return result;
}

/** Ruta dentro del proyecto: rechaza `..` y rutas absolutas que vengan en el archivo. */
function safeJoin(root, rel) {
  const clean = normalize(String(rel)).replace(/^([/\\])+/, "");
  if (clean.split(/[\\/]/).includes("..") || /^[a-z]:/i.test(clean)) throw new Error(`Ruta inválida en el equipo: ${rel}`);
  const full = join(root, clean);
  if (!full.startsWith(join(root, sep)) && full !== root) throw new Error(`Ruta inválida en el equipo: ${rel}`);
  return full;
}

/** Nombre de archivo sugerido para exportar. */
export function bundleFileName(name) {
  return `${String(name || "equipo").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-|-$/g, "") || "equipo"}${TEAM_BUNDLE_EXT}`;
}

