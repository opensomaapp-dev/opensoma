import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, rmdirSync, statSync, writeFileSync, readdirSync } from "node:fs";
import { dirname, isAbsolute, join } from "node:path";
import { compileTeam } from "./adapters.mjs";
import { stripFrontmatter } from "./render.mjs";
import { TOOLS, parseTeamYaml, toolChain } from "./spec.mjs";
import { CATALOG } from "../tools/catalog.mjs";
import { detectTools } from "../run/runners.mjs";
import { identityArgs } from "../run/git.mjs";
import { expandOpensomaServer } from "../run/board.mjs";
import { bindingFor } from "../lib/pack-merge.mjs";
import { libraryDir, libraryRel, migrateLegacyLibrary } from "../lib/library.mjs";
import { listTemplatesIn } from "../lib/templates.mjs";
import { frameworkFilesOf, installedPacks, migratePackLibraries, packLibraryDir, packLibraryRel } from "../lib/pack-library.mjs";
import { legacyPanelPacks, migratePanelPacks, packContentDir, panelPacksDir, resolvePackRoot } from "../lib/pack.mjs";

export const TEAM_FILE = "team.yaml";
/** Archivos de una skill que se copian a Claude Code (texto: guías, plantillas, scripts). */
const TEXT_FILE = /\.(md|txt|ya?ml|json|xml|py|sh|ps1|js|mjs|ts|java|kt|properties|toml|ini|cfg|sql|gradle)$|^Dockerfile/i;
export const LOCK_FILE = join(".opensoma", "team.lock.json");
/** Mientras un armado escribe, los demás esperan (el panel, la sesión y opensoma pueden armar a la vez). */
const BUILD_LOCK = join(".opensoma", "build.lock");
/** Copia de lo que un armado reemplazó sin haberlo generado (o que se editó a mano): nada se pierde. */
export const BACKUP_DIR = join(".opensoma", "respaldo");
/** Generados que la propia herramienta reescribe al correr (Kiro: agrega permissions/kiroUpgrade y guarda un .bak). */
const REWRITTEN_BY_TOOL = /^\.kiro[\\/]agents[\\/][^\\/]+\.json$/;

const sha = (text) => createHash("sha256").update(text).digest("hex");

/**
 * Varios equipos en un proyecto: el equipo por defecto está en `team.yaml` (el de siempre) y los demás en
 * `.opensoma/equipos/<nombre>.yaml`. Cada sesión elige con cuál trabaja. Los agentes de cada herramienta se generan
 * para todos: los del equipo por defecto se llaman team-<rol> y los de los demás team-<equipo>-<rol> (dos equipos
 * pueden tener un rol con el mismo nombre).
 */
export const TEAMS_DIR = join(".opensoma", "equipos");
const TEAM_NAME = /^[a-z0-9][a-z0-9-]*$/;

/** Nombre del equipo por defecto (o null si el proyecto no tiene). */
export function defaultTeamName(projectRoot) {
  const path = join(projectRoot, TEAM_FILE);
  if (!existsSync(path)) return null;
  try {
    return parseTeamYaml(readFileSync(path, "utf8")).name;
  } catch {
    return null;
  }
}

/** Archivo de un equipo: el por defecto (sin nombre o con el suyo) o uno de los demás. */
function teamPath(projectRoot, name) {
  if (!name) return join(projectRoot, TEAM_FILE);
  const extra = join(projectRoot, TEAMS_DIR, `${name}.yaml`);
  if (TEAM_NAME.test(name) && existsSync(extra)) return extra;
  return join(projectRoot, TEAM_FILE);
}

/**
 * Lee y valida un equipo: el por defecto (`team.yaml`) o, con `name`, otro de los instalados.
 * @param {string} projectRoot
 * @param {string|null} [name]
 */
export function loadTeam(projectRoot, name = null) {
  const path = teamPath(projectRoot, name);
  if (!existsSync(path)) {
    throw new Error(`No hay ${TEAM_FILE} en ${projectRoot}.\n  Armalo en Equipos (Armar equipo o Armar con IA).`);
  }
  const team = parseTeamYaml(readFileSync(path, "utf8"));
  const extra = path !== join(projectRoot, TEAM_FILE);
  // Servidores que trae opensoma (command: opensoma, ej. n8n): con el ejecutable real y la carpeta del proyecto
  return {
    ...team,
    isDefault: !extra,
    roles: extra ? team.roles.map((r) => ({ ...r, agentKey: `team-${team.name}-${r.id}` })) : team.roles,
    mcp: team.mcp.map((m) => expandOpensomaServer(m, projectRoot)),
  };
}

/**
 * Cambios de herramienta y modelo hechos para una sola sesión (desde su tablero), sin tocar el team.yaml.
 * La herramienta nueva deja de estar en el respaldo del rol (sería ella misma).
 * @param {object} team  equipo ya validado
 * @param {Record<string, { tool?: string, model?: string|null }>|null|undefined} overrides
 */
export function applyRoleOverrides(team, overrides) {
  if (!overrides || !Object.keys(overrides).length) return team;
  return {
    ...team,
    roles: team.roles.map((r) => {
      const o = overrides[r.id];
      if (!o) return r;
      const tool = o.tool && TOOLS.includes(o.tool) ? o.tool : r.tool;
      const model = o.model !== undefined ? o.model || null : tool === r.tool ? r.model : null;
      return { ...r, tool, model, fallback: Array.isArray(r.fallback) ? r.fallback.filter((t) => t !== tool) : r.fallback };
    }),
  };
}

/**
 * Cambios de herramienta de una sesión. Van en su propio archivo (.opensoma/runs/<id>/roles.json) y no en el
 * state.json: se pueden hacer con la sesión andando, y el orquestador reescribe su state.json todo el tiempo.
 * Sesiones de antes: en state.roleOverrides.
 */
export function runRoleOverrides(projectRoot, state) {
  if (!state?.id) return state?.roleOverrides ?? null;
  const file = join(projectRoot, ".opensoma", "runs", state.id, "roles.json");
  if (!existsSync(file)) return state.roleOverrides ?? null;
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return state.roleOverrides ?? null;
  }
}

/** El equipo con el que trabaja una sesión: el suyo, con los cambios hechos para esa sesión. */
export function loadRunTeam(projectRoot, state) {
  return applyRoleOverrides(loadTeam(projectRoot, state?.team ?? null), runRoleOverrides(projectRoot, state));
}

/**
 * Equipos instalados en el proyecto: el por defecto primero.
 * @returns {{ name: string, isDefault: boolean, roles: number, description: string, error?: string, core?: boolean }[]}
 *   `core`: viene con opensoma (scrum)
 */
export function listTeams(projectRoot) {
  const out = [];
  const versions = teamVersions(projectRoot);
  const describe = (text) => (text.split(/\r?\n/).find((l) => l.startsWith("#")) ?? "").replace(/^#\s*/, "").split(" — ")[0];
  const add = (path, isDefault, fallbackName) => {
    const text = readFileSync(path, "utf8");
    try {
      const t = parseTeamYaml(text);
      // `about`: de qué trabaja (sus roles y lo que hace cada uno), para sugerirlo según el oficio que pide un ítem
      const about = t.roles.map((r) => `${r.id} ${r.description ?? ""}`).join(" ").replace(/\s+/g, " ").slice(0, 2000);
      out.push({ name: t.name, isDefault, roles: t.roles.length, description: describe(text), about, manual: Boolean(manualPath(projectRoot, t)), core: isCoreTeam(t.name), version: versions.get(t.name) ?? (t.packs ?? []).map((p) => packVersion(projectRoot, p)).find(Boolean) ?? null });
    } catch (err) {
      out.push({ name: fallbackName, isDefault, roles: 0, description: "", error: err.message });
    }
  };
  if (existsSync(join(projectRoot, TEAM_FILE))) add(join(projectRoot, TEAM_FILE), true, "equipo");
  const dir = join(projectRoot, TEAMS_DIR);
  if (existsSync(dir)) {
    const names = readdirSync(dir).filter((x) => x.endsWith(".yaml")).map((f) => f.slice(0, -5));
    for (const n of names.sort((a, b) => a.localeCompare(b, "es"))) add(join(dir, `${n}.yaml`), false, n);
  }
  return out;
}

/**
 * La versión de un pack instalado (la de su `PACK.json`), o null. Sale de la copia del pack que guarda el proyecto
 * (`.opensoma/packs/<pack>/`), de lo que anotó la instalación (`.opensoma-pack` de la biblioteca) y, para los que trae
 * opensoma, de lo que se instaló la última vez (`.opensoma/core.json`).
 */
function packVersion(projectRoot, pack) {
  const read = (file) => {
    try {
      return JSON.parse(readFileSync(file, "utf8"));
    } catch {
      return null;
    }
  };
  const marked = (read(join(libraryDir(projectRoot), ".opensoma-pack"))?.trainingPacks ?? []).find((p) => p?.name === pack)?.version;
  const v = read(join(projectRoot, ".opensoma", "core.json"))?.[pack]?.version ?? marked ?? read(join(panelPacksDir(projectRoot), pack, "PACK.json"))?.version ?? read(join(resolvePackRoot(), "core", pack, "PACK.json"))?.version;
  return v === undefined || v === null || String(v).trim() === "" ? null : String(v).trim();
}

/** Qué versión tiene cada equipo instalado: la del pack que lo trajo. Un equipo armado a mano no tiene. */
function teamVersions(projectRoot) {
  const out = new Map();
  try {
    for (const t of listPackTeams(projectRoot)) {
      const v = t.pack ? packVersion(projectRoot, t.pack) : null;
      if (v && !out.has(t.name)) out.set(t.name, v);
    }
  } catch {
    /* sin biblioteca de packs: ninguno tiene versión */
  }
  return out;
}

/** El manual de uso de un equipo (`MANUAL.md` del pack que lo trajo: lo deja el arquitecto al armarlo). */
function manualPath(projectRoot, team) {
  for (const pack of team.packs ?? []) {
    const p = join(panelPacksDir(projectRoot), pack, "MANUAL.md");
    if (existsSync(p)) return p;
  }
  return null;
}

/**
 * El manual de uso de un equipo instalado, o null si no tiene (los armados a mano o importados sin manual).
 * @returns {string|null}
 */
export function teamManual(projectRoot, name) {
  const file = defaultTeamName(projectRoot) === name ? join(projectRoot, TEAM_FILE) : join(projectRoot, TEAMS_DIR, `${name}.yaml`);
  if (!existsSync(file)) return null;
  try {
    const p = manualPath(projectRoot, parseTeamYaml(readFileSync(file, "utf8")));
    return p ? readFileSync(p, "utf8") : null;
  } catch {
    return null;
  }
}

/**
 * Instala un equipo más (no reemplaza a ninguno). Si el proyecto no tenía equipo, queda como el por defecto. Si ya
 * hay uno con ese nombre, se le agrega un número (-2, -3…).
 * @returns {{ name: string, isDefault: boolean }}
 */
export function installTeam(projectRoot, yamlText, { asDefault = false } = {}) {
  const team = parseTeamYaml(yamlText);
  if (!existsSync(join(projectRoot, TEAM_FILE))) {
    writeFileSync(join(projectRoot, TEAM_FILE), yamlText);
    return { name: team.name, isDefault: true };
  }
  const installed = listTeams(projectRoot);
  // Con solo el equipo que trae opensoma (scrum) el proyecto todavía no tiene «su» equipo: el primero que se suma
  // (importado, armado a mano o con IA) queda por defecto, como si no hubiera ninguno; scrum sigue como uno más
  if (!asDefault && installed.length === 1 && isCoreTeam(defaultTeamName(projectRoot)) && !isCoreTeam(team.name)) asDefault = true;
  const taken = new Set(installed.map((t) => t.name));
  let name = team.name;
  for (let n = 2; taken.has(name); n++) name = `${team.name}-${n}`;
  const text = name === team.name ? yamlText : yamlText.replace(/^name:\s*.*$/m, `name: ${name}`);
  mkdirSync(join(projectRoot, TEAMS_DIR), { recursive: true });
  writeFileSync(join(projectRoot, TEAMS_DIR, `${name}.yaml`), text);
  if (asDefault) setDefaultTeam(projectRoot, name);
  return { name, isDefault: asDefault };
}

/** Pasa a ser el equipo por defecto (el que estaba queda instalado como uno más). */
export function setDefaultTeam(projectRoot, name) {
  if (!TEAM_NAME.test(String(name))) throw new Error(`Equipo inválido: ${name}`);
  const current = defaultTeamName(projectRoot);
  if (current === name) return;
  const extra = join(projectRoot, TEAMS_DIR, `${name}.yaml`);
  if (!existsSync(extra)) throw new Error(`No existe el equipo ${name}`);
  const main = join(projectRoot, TEAM_FILE);
  if (existsSync(main)) {
    const keep = current ?? "anterior";
    renameSync(main, join(projectRoot, TEAMS_DIR, `${keep}.yaml`));
  }
  renameSync(extra, main);
}

/**
 * Elimina un equipo instalado (su archivo; sus agentes se borran al regenerar). Si es el por defecto, pasa a serlo el
 * primero de los demás; si era el único, el proyecto queda sin equipo y se borran los agentes que generó opensoma
 * (los que editaste a mano quedan). Las skills, reglas y packs de la biblioteca no se tocan.
 * @returns {{ promoted: string|null, removedFiles: string[] }}
 */
export function removeTeam(projectRoot, name) {
  if (!TEAM_NAME.test(String(name))) throw new Error(`Equipo inválido: ${name}`);
  if (defaultTeamName(projectRoot) === name) {
    const next = listTeams(projectRoot).find((t) => !t.isDefault && !t.error);
    rmSync(join(projectRoot, TEAM_FILE));
    if (next) {
      renameSync(join(projectRoot, TEAMS_DIR, `${next.name}.yaml`), join(projectRoot, TEAM_FILE));
      return { promoted: next.name, removedFiles: [] };
    }
    return { promoted: null, removedFiles: removeGeneratedFiles(projectRoot) };
  }
  const extra = join(projectRoot, TEAMS_DIR, `${name}.yaml`);
  if (!existsSync(extra)) throw new Error(`No existe el equipo ${name}`);
  rmSync(extra);
  return { promoted: null, removedFiles: [] };
}

/** Sin equipo: borra los agentes y skills que generó opensoma (si no los editaste) y olvida lo generado. */
function removeGeneratedFiles(projectRoot) {
  const lockPath = join(projectRoot, LOCK_FILE);
  const previous = readJson(lockPath)?.files ?? {};
  const removed = [];
  for (const [rel, hash] of Object.entries(previous)) {
    const abs = join(projectRoot, rel);
    if (!existsSync(abs) || sha(readFileSync(abs, "utf8")) !== hash) continue;
    rmSync(abs);
    removeEmptyParents(projectRoot, dirname(abs));
    removed.push(rel);
  }
  rmSync(lockPath, { force: true });
  return removed;
}

/** Separador del nombre de una skill de pack que choca con otra: `java--code-review`. */
export const PACK_SKILL_SEP = "--";
const SKILL_NAME = /^[a-z0-9][a-z0-9._-]*$/i;

/**
 * Contexto de compilación de un equipo: agentes base, skills, reglas y plantillas que pueden recibir sus roles.
 *
 * Se busca primero en los packs del equipo (`packs:` en team.yaml; si no dice, todos los instalados), cada uno en su
 * carpeta (`.opensoma/library/packs/<pack>/`), después en lo común de la biblioteca (lo hecho a mano y lo de proyectos
 * de antes) y por último, para los agentes base, en el framework de opensoma. Así un equipo de backend no recibe lo
 * del pack de front aunque los dos estén instalados.
 *
 * Una skill que existe en más de un lugar (dos packs con una "code-review" distinta) se instala con el nombre de su
 * pack adelante (`java--code-review`), así cada equipo recibe la suya en las carpetas de las herramientas.
 * @param {string} projectRoot
 * @param {string|null} [frameworkPackRoot]
 * @param {{ packs?: string[]|null }} [opts]
 */
export function projectContext(projectRoot, frameworkPackRoot = null, { packs = null } = {}) {
  const read = (p) => (existsSync(p) ? readFileSync(p, "utf8") : null);
  const lib = libraryDir(projectRoot);
  const installed = installedPacks(projectRoot).filter((p) => existsSync(packLibraryDir(projectRoot, p)));
  const scope = (Array.isArray(packs) ? packs : installed).filter((p) => installed.includes(p));
  const sources = [...scope.map((pack) => ({ pack, dir: packLibraryDir(projectRoot, pack) })), { pack: null, dir: lib }];
  const find = (rel) => sources.find((s) => existsSync(join(s.dir, rel))) ?? null;

  // Dónde está cada skill en todo el proyecto (no solo en este equipo): si está en más de un lugar, se renombra
  const owners = new Map();
  for (const s of [...installed.map((pack) => ({ pack, dir: packLibraryDir(projectRoot, pack) })), { pack: null, dir: lib }]) {
    const dir = join(s.dir, "skills");
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir)) {
      if (existsSync(join(dir, name, "SKILL.md"))) owners.set(name, (owners.get(name) ?? 0) + 1);
    }
  }
  /** `pack--skill` → { pack, name }; un nombre común → { name }. */
  const parse = (id) => {
    const i = String(id).indexOf(PACK_SKILL_SEP);
    if (i > 0 && installed.includes(id.slice(0, i))) return { pack: id.slice(0, i), name: id.slice(i + PACK_SKILL_SEP.length) };
    return { pack: undefined, name: String(id) };
  };
  /** Carpeta real de una skill (por su nombre o su nombre de pack). */
  const locate = (id) => {
    const { pack, name } = parse(id);
    if (!SKILL_NAME.test(name)) return null;
    if (pack) {
      const dir = join(packLibraryDir(projectRoot, pack), "skills", name);
      return existsSync(join(dir, "SKILL.md")) ? { dir, pack, name } : null;
    }
    const src = find(join("skills", name, "SKILL.md"));
    return src ? { dir: join(src.dir, "skills", name), pack: src.pack, name } : null;
  };
  /**
   * Lo que viene de un pack nombra rutas de la biblioteca (`.opensoma/library/rules/core.md`, `…/skills/x/…`): ahora
   * esos archivos viven en la carpeta del pack, así que las rutas se ajustan (si no, el agente no los encuentra).
   */
  const relink = (text, pack) =>
    pack ? String(text).replace(/(\.opensoma\/library|\.opencode)\/(rules|skills|templates|agents|teams)\//g, (m, _lib, kind) => `${packLibraryRel(pack)}/${kind}/`) : text;
  /** Las herramientas piden que el `name:` de la skill coincida con su carpeta. */
  const renamed = (content, id, name) => (id === name ? content : content.replace(/^(---\r?\n[\s\S]*?^name:[ \t]*)(.+)$/m, `$1${id}`));

  return {
    /** Los packs que usa este equipo. */
    packs: scope,
    /** Nombre con el que se instala una skill para este equipo (con el pack adelante si choca con otra). */
    skillId: (skill) => {
      const loc = locate(skill);
      if (!loc) return skill;
      return loc.pack && (owners.get(loc.name) ?? 0) > 1 ? `${loc.pack}${PACK_SKILL_SEP}${loc.name}` : loc.name;
    },
    baseBody: (agent) => {
      if (!/^[a-z0-9-]+$/.test(agent)) return null;
      const src = find(join("agents", `${agent}.md`));
      const own = src ? read(join(src.dir, "agents", `${agent}.md`)) : null;
      const md = own !== null ? relink(own, src.pack) : frameworkPackRoot ? read(join(packContentDir(frameworkPackRoot), "agents", `${agent}.md`)) : null;
      return md === null ? null : stripFrontmatter(md);
    },
    skillContent: (skill) => {
      const loc = locate(skill);
      const md = loc ? read(join(loc.dir, "SKILL.md")) : null;
      return md === null ? null : relink(renamed(md, skill, loc.name), loc.pack);
    },
    /** Todos los archivos de texto de una skill (SKILL.md + references/, assets/, scripts/…). */
    skillFiles: (skill) => {
      const loc = locate(skill);
      if (!loc) return [];
      const root = loc.dir;
      const out = [];
      const walk = (dir, rel) => {
        for (const e of readdirSync(dir, { withFileTypes: true })) {
          const r = rel ? `${rel}/${e.name}` : e.name;
          if (e.isDirectory()) {
            if (e.name !== "node_modules" && !e.name.startsWith(".")) walk(join(dir, e.name), r);
          } else if (TEXT_FILE.test(e.name)) {
            const content = readFileSync(join(dir, e.name), "utf8");
            if (content.length <= 1_000_000) out.push({ rel: r, content });
          }
        }
      };
      walk(root, "");
      return out
        .map((f) => ({ ...f, content: relink(f.rel === "SKILL.md" ? renamed(f.content, skill, loc.name) : f.content, loc.pack) }))
        .sort((a, b) => a.rel.localeCompare(b.rel));
    },
    ruleContent: (rule) => {
      if (!/^[a-z0-9][a-z0-9._-]*\.md$/i.test(rule)) return null;
      const src = find(join("rules", rule));
      return src ? relink(read(join(src.dir, "rules", rule)), src.pack) : null;
    },
    /**
     * Skills/rules que los training packs asignaron a un agente del framework,
     * para un rol de cierta especialidad (un pack de backend no llega a un rol de frontend).
     */
    binding: (agent, area = null) => bindingFor(scopedBindings(readJson(join(lib, "training-bindings.json")), packs), agent, area),
    /** Especialidades de los packs de este equipo (backend, frontend…). */
    packAreas: () => {
      const doc = scopedBindings(readJson(join(lib, "training-bindings.json")), packs);
      return [...new Set(Object.values(doc?.packs ?? {}).map((p) => p?.area).filter(Boolean))];
    },
    /**
     * Rules para todos los roles: las del framework (pack base de opensoma) que el proyecto tiene activas.
     * Las rules de training packs (stack, architecture…) NO son globales: llegan solo al rol
     * cuyo agente base las tiene asignadas en training-bindings.json.
     */
    globalRules: () => {
      // Las del framework que están en la biblioteca del proyecto (core, board-coverage, clarifying-questions…)
      const framework = frameworkPackRoot ? join(packContentDir(frameworkPackRoot), "rules") : null;
      const lib = join(libraryDir(projectRoot), "rules");
      if (framework && existsSync(lib)) return readdirSync(lib).filter((r) => r.endsWith(".md") && existsSync(join(framework, r))).sort();
      return opencodeInstructionRules(projectRoot);
    },
    /** Plantillas de los packs del equipo y las comunes (archivos base con placeholders que usan skills y agentes). */
    templates: () => {
      const seen = new Set();
      const out = [];
      for (const s of sources) {
        const base = s.pack ? packLibraryRel(s.pack) : libraryRel(projectRoot);
        for (const t of listTemplatesIn(join(s.dir, "templates"), base)) if (!seen.has(t.id)) (seen.add(t.id), out.push(t));
      }
      return out.sort((a, b) => a.id.localeCompare(b.id));
    },
    /** Ruta relativa de la biblioteca (para referenciar archivos desde los agentes). */
    libraryRel: () => libraryRel(projectRoot),
    /** Rules que OpenCode ya carga para todos desde opencode.json (no se repiten en sus agentes). */
    opencodeInstructions: () => opencodeInstructionRules(projectRoot),
  };
}

/** Asignaciones de training-bindings solo de los packs de un equipo (sin `packs:`, todas). */
function scopedBindings(doc, packs) {
  if (!doc || !Array.isArray(packs) || !doc.packs) return doc;
  const keep = new Set(packs);
  return {
    ...doc,
    packs: Object.fromEntries(Object.entries(doc.packs).filter(([name]) => keep.has(name))),
    active: Object.fromEntries(Object.entries(doc.active ?? {}).filter(([, b]) => keep.has(b?.pack))),
  };
}

function opencodeInstructionRules(projectRoot) {
  const cfg = readJson(join(projectRoot, "opencode.json"));
  return (cfg?.instructions ?? [])
    .map((p) => String(p).replace(/\\/g, "/").match(/^\.opencode\/rules\/([^/]+\.md)$/)?.[1])
    .filter(Boolean);
}

/** Herramientas instaladas en esta PC (en los tests, todas: el resultado no depende de la máquina). */
function defaultInstalled() {
  if (process.env.NODE_TEST_CONTEXT) return null;
  const found = detectTools();
  return new Set(Object.entries(found).filter(([, path]) => path).map(([tool]) => tool));
}

/**
 * Los agentes de respaldo se generan solo para las herramientas instaladas en esta PC (si no, aparecen carpetas
 * de herramientas que no usás, ej. .opencode/). La herramienta principal de cada rol se genera siempre.
 * Solo afecta a los archivos generados: el orquestador sigue usando team.yaml tal cual.
 */
function onlyInstalledBackups(team, installed) {
  if (!installed) return team;
  return {
    ...team,
    roles: team.roles.map((r) => ({ ...r, fallback: toolChain(team, r).slice(1).filter((t) => installed.has(t)) })),
  };
}

/**
 * Genera los archivos de todas las herramientas del equipo.
 *
 * Seguridad sobre archivos del usuario:
 *  - un archivo que existe y opensoma no generó, o uno generado que se editó después → se guarda una copia en
 *    .opensoma/respaldo/<fecha>/ y se vuelve a generar (`backedUp`). Así ninguna sesión se frena por un agente
 *    desactualizado (por ejemplo, uno que escribió una versión anterior de opensoma sin anotarlo) y no se pierde nada.
 *  - con `backupConflicts: false` esos casos quedan como conflicto y no se tocan
 *  - `force` pisa sin copia
 *  - archivos generados antes que ya no corresponden → se borran (si se editaron, con copia)
 *
 * Dos armados a la vez se esperan (.opensoma/build.lock): si no, el segundo escribe el registro sin lo que anotó el
 * primero y la próxima sesión ve archivos "que no generó opensoma".
 *
 * @param {string} projectRoot
 * @param {{ frameworkPackRoot?: string|null, force?: boolean, dryRun?: boolean, installedTools?: Record<string, unknown>,
 *   backupConflicts?: boolean, runOverrides?: { team: string|null, roles: Record<string, { tool?: string, model?: string|null }>|null }|null }} [options]
 * @returns {{ written: string[], unchanged: string[], removed: string[], merged: string[], backedUp: string[],
 *            backupDir: string|null, conflicts: string[], warnings: string[], dryRun: boolean }}
 */
export function buildTeam(projectRoot, options = {}) {
  if (options.dryRun) return buildTeamUnlocked(projectRoot, options);
  const release = acquireBuildLock(projectRoot);
  try {
    return buildTeamUnlocked(projectRoot, options);
  } finally {
    release();
  }
}

function buildTeamUnlocked(projectRoot, { frameworkPackRoot = null, force = false, dryRun = false, backupConflicts = true, installedTools = defaultInstalled(), runOverrides = null } = {}) {
  // runOverrides: { team, roles } — los cambios de una sesión que se retoma (su rol en otra herramienta necesita
  // el agente de esa herramienta compilado)
  // (la sesión puede guardar el equipo por defecto por su nombre)
  const runTeam = runOverrides?.team ?? null;
  const withRun = (t, name) =>
    runOverrides && (name === null ? runTeam === null || runTeam === t.name : runTeam === name) ? applyRoleOverrides(t, runOverrides.roles) : t;
  // Proyecto con la biblioteca vieja en .opencode/: se pasa a .opensoma/library
  if (!dryRun) migrateLegacyLibrary(projectRoot);
  // Las copias de los packs que guardaba el panel en packs/ (raíz del proyecto) van a .opensoma/packs/
  if (!dryRun) migratePanelPacks(projectRoot);
  // Proyectos de antes: cada pack pasa a su carpeta de la biblioteca (deja de mezclarse con los demás)
  if (!dryRun) migratePackLibraries(projectRoot, frameworkFilesOf(frameworkPackRoot));
  const team = onlyInstalledBackups(withRun(loadTeam(projectRoot), null), installedTools);
  const ctx = projectContext(projectRoot, frameworkPackRoot, { packs: team.packs });
  const { files, merges, warnings } = compileTeam(team, ctx);
  // Los demás equipos instalados: sus agentes también (con su nombre), sin repetir archivos compartidos (skills)
  const seen = new Set(files.map((f) => f.path));
  for (const other of listTeams(projectRoot).filter((t) => !t.isDefault && !t.error)) {
    const otherTeam = onlyInstalledBackups(withRun(loadTeam(projectRoot, other.name), other.name), installedTools);
    const c = compileTeam(otherTeam, projectContext(projectRoot, frameworkPackRoot, { packs: otherTeam.packs }));
    for (const f of c.files) if (!seen.has(f.path)) (seen.add(f.path), files.push(f));
    merges.push(...c.merges);
    warnings.push(...c.warnings.map((w) => `${other.name}: ${w}`));
  }

  const lockPath = join(projectRoot, LOCK_FILE);
  const lock = readJson(lockPath) ?? { files: {} };
  const previous = lock.files ?? {};

  const result = { written: [], unchanged: [], removed: [], merged: [], backedUp: [], backupDir: null, conflicts: [], warnings, dryRun };
  const nextLock = {};
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backup = (rel) => {
    result.backedUp.push(rel);
    result.backupDir ??= join(BACKUP_DIR, stamp);
    if (dryRun) return;
    const to = join(projectRoot, BACKUP_DIR, stamp, rel);
    mkdirSync(dirname(to), { recursive: true });
    writeFileSync(to, readFileSync(join(projectRoot, rel)));
  };

  for (const f of files) {
    const abs = join(projectRoot, f.path);
    const wanted = sha(f.content);
    if (existsSync(abs)) {
      const current = sha(readFileSync(abs, "utf8"));
      if (current === wanted) {
        result.unchanged.push(f.path);
        nextLock[f.path] = wanted;
        continue;
      }
      const ours = previous[f.path];
      // Archivos que la herramienta reescribe sola (ej. Kiro migra sus agentes a un formato nuevo al ejecutarse y deja
      // un .bak): no son ediciones de la persona, se vuelven a generar en vez de frenar la sesión
      const editedByUser = ours && ours !== current && !REWRITTEN_BY_TOOL.test(f.path);
      if ((!ours || editedByUser) && !force) {
        if (backupConflicts) backup(f.path);
        else {
          result.conflicts.push(
            ours ? `${f.path} (lo editaste después de generarlo)` : `${f.path} (ya existía y no lo generó opensoma)`,
          );
          if (ours) nextLock[f.path] = ours;
          continue;
        }
      }
    }
    if (!dryRun) {
      mkdirSync(dirname(abs), { recursive: true });
      writeFileSync(abs, f.content);
    }
    result.written.push(f.path);
    nextLock[f.path] = wanted;
  }

  // Lo que se generó antes y ya no está en el equipo (rol borrado, cambio de herramienta)
  for (const [rel, hash] of Object.entries(previous)) {
    if (nextLock[rel]) continue;
    const abs = join(projectRoot, rel);
    if (!existsSync(abs)) continue;
    if (sha(readFileSync(abs, "utf8")) !== hash && !force && !REWRITTEN_BY_TOOL.test(rel)) {
      if (!backupConflicts) {
        result.conflicts.push(`${rel} (ya no corresponde, pero lo editaste: no se borra)`);
        continue;
      }
      backup(rel);
    }
    if (!dryRun) {
      rmSync(abs);
      removeEmptyParents(projectRoot, dirname(abs));
    }
    result.removed.push(rel);
  }

  for (const m of merges) {
    const abs = join(projectRoot, m.path);
    const before = existsSync(abs) ? readFileSync(abs, "utf8") : null;
    let doc = null;
    if (before !== null) {
      try {
        doc = JSON.parse(before);
      } catch {
        // Roto, la herramienta tampoco lo puede leer: con copia, se arma de nuevo con lo de opensoma
        if (!backupConflicts) {
          result.conflicts.push(`${m.path} (no es JSON válido: no se modificó)`);
          continue;
        }
        backup(m.path);
      }
    }
    const next = m.apply(doc);
    // undefined: ese merge no aplica (ej. el archivo no existe y no hay que crearlo)
    if (next === undefined) continue;
    const after = `${JSON.stringify(next, null, 2)}\n`;
    if (after === before) continue;
    if (!dryRun) {
      mkdirSync(dirname(abs), { recursive: true });
      writeFileSync(abs, after);
    }
    result.merged.push(m.path);
  }

  if (!dryRun && ensureGitignore(projectRoot)) result.merged.push(".gitignore");

  if (!dryRun) {
    mkdirSync(dirname(lockPath), { recursive: true });
    // Primero a un temporal y después se renombra: un corte a mitad no deja el registro roto (sin registro, todo
    // parecería ajeno)
    const tmp = `${lockPath}.${process.pid}.tmp`;
    writeFileSync(tmp, `${JSON.stringify({ team: team.name, generatedAt: new Date().toISOString(), files: sortKeys(nextLock) }, null, 2)}\n`);
    renameSync(tmp, lockPath);
  }
  return result;
}

/** Cuánto se espera a otro armado antes de seguir igual (uno normal tarda segundos). */
const BUILD_LOCK_WAIT_MS = 60_000;
/** Un candado más viejo que esto es de un proceso que se cortó. */
const BUILD_LOCK_STALE_MS = 3 * 60_000;

/**
 * Candado del armado entre procesos (panel, sesión, opensoma). Espera sin ocupar el procesador; si el dueño murió o
 * el candado quedó viejo, lo toma. Si igual no se libera a tiempo, sigue: un armado de más es mejor que una sesión
 * frenada. Devuelve la función que lo suelta.
 * @param {string} projectRoot
 */
export function acquireBuildLock(projectRoot, { waitMs = BUILD_LOCK_WAIT_MS } = {}) {
  const path = join(projectRoot, BUILD_LOCK);
  try {
    mkdirSync(dirname(path), { recursive: true });
  } catch {
    return () => {};
  }
  const sleep = new Int32Array(new SharedArrayBuffer(4));
  const until = Date.now() + waitMs;
  for (;;) {
    try {
      const fd = openSync(path, "wx");
      writeFileSync(fd, `${process.pid}\n`);
      closeSync(fd);
      return () => rmSync(path, { force: true });
    } catch (err) {
      if (err.code !== "EEXIST") return () => {};
    }
    if (staleBuildLock(path) || Date.now() > until) {
      rmSync(path, { force: true });
      continue;
    }
    Atomics.wait(sleep, 0, 0, 100);
  }
}

function staleBuildLock(path) {
  try {
    if (Date.now() - statSync(path).mtimeMs > BUILD_LOCK_STALE_MS) return true;
    const pid = Number(readFileSync(path, "utf8").trim());
    // Del propio proceso: un armado es sincrónico, así que quedó de uno que falló sin soltarlo
    if (!pid || pid === process.pid) return true;
    process.kill(pid, 0);
    return false;
  } catch (err) {
    // ESRCH: el proceso ya no existe; EPERM: existe pero es de otro usuario
    return err.code !== "EPERM";
  }
}

/**
 * Después de instalar un training pack: si el proyecto tiene equipo, regenera sus agentes
 * para que reciban las skills/rules nuevas. Devuelve null si no hay team.yaml.
 * @param {string} projectRoot
 * @param {string|null} frameworkPackRoot
 */
export function rebuildTeamIfPresent(projectRoot, frameworkPackRoot) {
  if (!existsSync(join(projectRoot, TEAM_FILE))) return null;
  try {
    return { ...buildTeam(projectRoot, { frameworkPackRoot }), error: null };
  } catch (err) {
    return { error: err.message, written: [], conflicts: [], warnings: [] };
  }
}

/**
 * Todo lo de soma y de los agentes queda fuera del repositorio: el repo es del producto (código, specs/, docs). Lo
 * ignorado igual llega a las copias de trabajo de los devs (engine). Las notas de trabajo de los roles (delivery/,
 * docs/evidence/) tampoco se suben.
 */
export const SOMA_GITIGNORE = [
  ".opensoma/",
  ".opencode/",
  // Copilot: sus agentes y skills los genera opensoma (como los de las demás herramientas)
  ".github/agents/",
  ".github/skills/",
  ".claude/agents/",
  ".claude/skills/",
  ".claude/settings.local.json",
  ".cursor/agents/",
  ".cursor/skills/",
  ".cursor/rules/team-*.mdc",
  ".cursor/mcp.json",
  ".kiro/agents/",
  ".kiro/skills/",
  ".codex/agents/",
  ".agents/skills/",
  ".agents/opensoma/",
  ".mcp.json",
  ".gemini/settings.json",
  ".qwen/settings.json",
  ".factory/mcp.json",
  "kilo.json",
  ".agents/mcp_config.json",
  "opencode.json",
  "AGENTS.md",
  "team.yaml",
  "project.yaml",
  "backlog/",
  // Notas de trabajo de los roles (devops, evidencias de pruebas): sirven en la PC, no en el repositorio
  "delivery/",
  "docs/evidence/",
];
// Los archivos de MCP de las herramientas del catálogo (Gemini, Qwen, Kilo…): una herramienta nueva no queda afuera
for (const f of CATALOG.map((t) => t.mcp?.file).filter(Boolean)) if (!SOMA_GITIGNORE.includes(f)) SOMA_GITIGNORE.push(f);
const BLOCK_START = "# >>> opensoma: agentes y configuración de soma (no van al repositorio) >>>";
const BLOCK_END = "# <<< opensoma <<<";
const LEGACY = "# opensoma: secretos y registros de corridas";

/** `.git/info/exclude` del repositorio (vale para todas sus copias de trabajo), o null si no es un repositorio git. */
function excludeFile(projectRoot) {
  const r = spawnSync("git", ["rev-parse", "--git-common-dir"], { cwd: projectRoot, encoding: "utf8", windowsHide: true });
  const dir = r.status === 0 ? r.stdout.trim() : "";
  if (!dir) return null;
  return join(isAbsolute(dir) ? dir : join(projectRoot, dir), "info", "exclude");
}

/** Saca el bloque (y las líneas sueltas de versiones viejas) de un texto de ignorados. */
function withoutBlock(text) {
  let rest = text;
  const s = rest.indexOf(BLOCK_START);
  const e = rest.indexOf(BLOCK_END);
  if (s !== -1 && e > s) rest = rest.slice(0, s) + rest.slice(e + BLOCK_END.length).replace(/^\n/, "");
  return rest
    .split("\n")
    .filter((l) => ![LEGACY, ".opensoma/.env", ".opensoma/runs/", ".opensoma/oauth/"].includes(l.trim()))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trimEnd();
}

/**
 * Lo de soma y de los agentes queda fuera del repositorio sin dejar rastro: va en `.git/info/exclude`, que es local y
 * nunca se sube (antes era un bloque del .gitignore del proyecto, que viajaba con el código). Si el .gitignore tenía
 * ese bloque, se saca. Devuelve true si cambió el .gitignore del proyecto.
 */
export function ensureGitignore(projectRoot) {
  const exclude = excludeFile(projectRoot);
  // Sin git no hay nada que subir: no hace falta ignorar nada
  if (!exclude) return false;
  // packs/ (las copias de los packs del panel de antes) solo mientras quede alguna sin mudar a .opensoma/packs/: una
  // carpeta packs/ propia del proyecto no se excluye
  const lines = legacyPanelPacks(projectRoot).length ? [...SOMA_GITIGNORE, "packs/"] : SOMA_GITIGNORE;
  const block = `${BLOCK_START}\n${lines.join("\n")}\n${BLOCK_END}\n`;
  try {
    const current = existsSync(exclude) ? readFileSync(exclude, "utf8").replace(/\r\n/g, "\n") : "";
    const rest = withoutBlock(current);
    const next = `${rest ? `${rest}\n\n` : ""}${block}`;
    if (next !== current) {
      mkdirSync(dirname(exclude), { recursive: true });
      writeFileSync(exclude, next);
    }
  } catch {
    /* sin permiso: queda el filtro de commitAll (TOOL_CONFIG_PATHS) */
  }
  const p = join(projectRoot, ".gitignore");
  if (!existsSync(p)) return false;
  const current = readFileSync(p, "utf8").replace(/\r\n/g, "\n");
  if (!current.includes(BLOCK_START) && !current.split("\n").some((l) => l.trim() === LEGACY)) return false;
  const rest = withoutBlock(current);
  writeFileSync(p, rest ? `${rest}\n` : "");
  return true;
}

/** Archivos de soma que ya estaban commiteados (el .gitignore no los saca solo). */
export function trackedSomaFiles(projectRoot) {
  const r = spawnSync("git", ["ls-files", "--", ...SOMA_GITIGNORE.map((x) => x.replace(/\/$/, ""))], {
    cwd: projectRoot,
    encoding: "utf8",
    windowsHide: true,
  });
  return r.status === 0 ? r.stdout.split("\n").filter(Boolean) : [];
}

/**
 * Saca del repositorio los archivos de soma y de las herramientas de IA que se commitearon antes de estar en el
 * .gitignore (ej. .github/agents y .github/skills de Copilot): `git rm --cached`, así siguen en la carpeta pero dejan
 * de viajar con el código. Queda en un commit propio de opensoma. Devuelve cuántos sacó (0 si no había o sin git).
 * @param {string} projectRoot
 * @param {string} [message]
 */
export function untrackSomaFiles(projectRoot, message = "Saca del repositorio archivos de trabajo locales") {
  const files = trackedSomaFiles(projectRoot);
  if (!files.length) return 0;
  const run = (args) => spawnSync("git", args, { cwd: projectRoot, encoding: "utf8", windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  // De a tandas: pueden ser cientos y la línea de comandos de Windows tiene un límite
  for (let i = 0; i < files.length; i += 200) run(["rm", "-r", "-q", "--cached", "--ignore-unmatch", "--", ...files.slice(i, i + 200)]);
  // Lo preparado son solo esas bajas: se llama con el índice limpio (en el motor, después de guardar el punto de
  // partida). No se usa `commit -- <archivos>`: eso toma los archivos del disco y los volvería a agregar.
  const r = run([...identityArgs(projectRoot), "commit", "-q", "--no-verify", "-m", message]);
  return r.status === 0 ? files.length : 0;
}

function readJson(path) {
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

function sortKeys(obj) {
  return Object.fromEntries(Object.entries(obj).sort(([a], [b]) => a.localeCompare(b)));
}

function removeEmptyParents(root, dir) {
  let d = dir;
  while (d.startsWith(root) && d !== root) {
    try {
      if (readdirSync(d).length) return;
      rmdirSync(d);
    } catch {
      return;
    }
    d = dirname(d);
  }
}

/** Equipos listos que traen los packs: `<biblioteca>/teams/<nombre>.yaml` en el proyecto. */
/**
 * Un equipo que viene de un pack usa ese pack (`packs: [pack]`), salvo que ya diga cuáles: así sus roles no reciben
 * lo de otros packs instalados en el proyecto.
 */
export function withPacks(text, packs) {
  if (!packs?.length || /^packs\s*:/m.test(text)) return text;
  const line = `packs: [${packs.join(", ")}]`;
  return /^name\s*:.*$/m.test(text) ? text.replace(/^(name\s*:.*)$/m, `$1\n${line}`) : `${line}\n${text}`;
}

/**
 * Antes de instalar un pack nuevo: los equipos que no dicen qué packs usan (reciben los de todos) quedan atados a los
 * que ya estaban, así no empiezan a recibir lo del pack nuevo sin que nadie lo decida (ej. el equipo de backend no
 * pasa a recibir las reglas del pack de front). Devuelve los equipos que cambió.
 * @param {string[]} previous  packs instalados antes del nuevo
 */
export function pinTeamsToPacks(projectRoot, previous) {
  if (!previous?.length) return [];
  const files = [join(projectRoot, TEAM_FILE)];
  const dir = join(projectRoot, TEAMS_DIR);
  if (existsSync(dir)) files.push(...readdirSync(dir).filter((x) => x.endsWith(".yaml")).map((f) => join(dir, f)));
  const changed = [];
  for (const f of files.filter((x) => existsSync(x))) {
    const text = readFileSync(f, "utf8");
    const next = withPacks(text, previous);
    if (next !== text) (writeFileSync(f, next), changed.push(f));
  }
  return changed;
}

/**
 * Equipos listos que traen los packs instalados (cada uno en su carpeta) y los de la biblioteca común.
 * @returns {{ id: string, pack: string|null, name: string, roles: number, text: string, error: string|null }[]}
 */
export function listPackTeams(projectRoot) {
  const sources = [
    ...installedPacks(projectRoot).map((pack) => ({ pack, dir: join(packLibraryDir(projectRoot, pack), "teams") })),
    { pack: null, dir: join(libraryDir(projectRoot), "teams") },
  ];
  const out = [];
  const bare = (x) => x.replace(/\.ya?ml$/i, "");
  for (const { pack, dir } of sources) {
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir).filter((x) => /\.ya?ml$/i.test(x)).sort((x, y) => (bare(x) < bare(y) ? -1 : 1))) {
      const id = bare(f);
      if (out.some((t) => t.id === id)) continue;
      const text = withPacks(readFileSync(join(dir, f), "utf8"), pack ? [pack] : null);
      try {
        const team = parseTeamYaml(text);
        out.push({ id, pack, name: team.name, roles: team.roles.length, text, error: null });
      } catch (err) {
        out.push({ id, pack, name: f, roles: 0, text, error: err.message });
      }
    }
  }
  return out;
}

/**
 * Suma un equipo listo de un pack como un equipo más del proyecto (para elegirlo en cada sesión), sin tocar el
 * por defecto. Si el proyecto no tenía equipo, queda como el por defecto.
 * @param {string} projectRoot
 * @param {string} id  el equipo del pack (nombre de archivo sin .yaml)
 * @returns {{ name: string, isDefault: boolean, pack: string|null }}
 */
export function installPackTeam(projectRoot, id) {
  const teams = listPackTeams(projectRoot);
  const t = teams.find((x) => x.id === id);
  if (!t) throw new Error(`No hay un equipo "${id}" en los packs instalados.${teams.length ? ` Disponibles: ${teams.map((x) => x.id).join(", ")}` : ""}`);
  if (t.error) throw new Error(`El equipo ${id} del pack tiene errores: ${t.error}`);
  if (listTeams(projectRoot).some((x) => x.name === t.name)) throw new Error(`El equipo ${t.name} ya está instalado`);
  const r = installTeam(projectRoot, t.text);
  ensureGitignore(projectRoot);
  return { ...r, pack: t.pack };
}

/**
 * Si el proyecto todavía no tiene equipo y un pack trae uno, lo instala como team.yaml.
 * Devuelve el nombre del equipo instalado (o null si no hizo nada).
 * @param {string} projectRoot
 * @param {string[]} teamIds  equipos que trae el pack recién instalado (nombres de archivo sin .yaml)
 * @param {string|null} [pack]  el pack que los trae (el equipo queda atado a él: `packs: [pack]`)
 */
export function installPackTeamIfMissing(projectRoot, teamIds, pack = null) {
  if (!teamIds.length) return null;
  const hasDefault = existsSync(join(projectRoot, TEAM_FILE));
  // Con solo el equipo que trae opensoma (scrum) el proyecto todavía no tiene «su» equipo: el del primer pack que se
  // importa queda por defecto, como siempre, y el de opensoma sigue instalado como uno más
  const onlyCore = hasDefault && isCoreTeam(defaultTeamName(projectRoot)) && listTeams(projectRoot).length === 1;
  if (hasDefault && !onlyCore) return null;
  const team = listPackTeams(projectRoot).find((t) => t.id === teamIds[0] && !t.error && (!pack || t.pack === pack));
  if (!team) return null;
  if (onlyCore) {
    if (isCoreTeam(team.name)) return null;
    installTeam(projectRoot, team.text);
  } else writeFileSync(join(projectRoot, TEAM_FILE), team.text);
  ensureGitignore(projectRoot);
  return team.name;
}

/** Nombres de los equipos que trae opensoma (los de `engine/pack/core/<pack>/.opensoma/teams/`). */
export function coreTeamNames() {
  const dir = join(resolvePackRoot(), "core");
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((pack) => packTeamIds(join(dir, pack, ".opensoma")));
}

/** ¿Es un equipo de los que trae opensoma? */
export function isCoreTeam(name) {
  return Boolean(name) && coreTeamNames().includes(name);
}

/**
 * Nombres de los equipos que trae un pack (la carpeta teams/ de su contenido, `packContentDir`). El primero es el que se instala si el
 * proyecto no tiene equipo: el orden de `teams` en el PACK.json manda; si no, alfabético por nombre.
 */
export function packTeamIds(packContent) {
  const dir = join(packContent, "teams");
  if (!existsSync(dir)) return [];
  // Sin la extensión antes de ordenar: "backend-java" va antes que "backend-java-local"
  const ids = readdirSync(dir)
    .filter((x) => /\.ya?ml$/i.test(x))
    .map((x) => x.replace(/\.ya?ml$/i, ""))
    .sort();
  let declared = null;
  try {
    declared = JSON.parse(readFileSync(join(packContent, "..", "PACK.json"), "utf8")).teams;
  } catch {
    /* pack sin PACK.json legible: orden alfabético */
  }
  if (!Array.isArray(declared)) return ids;
  return [...declared.filter((t) => ids.includes(t)), ...ids.filter((t) => !declared.includes(t))];
}
