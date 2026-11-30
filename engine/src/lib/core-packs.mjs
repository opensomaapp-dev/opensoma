import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { parse as parseYaml, stringify as toYaml } from "yaml";
import { readConnections } from "./connections.mjs";
import { LIBRARY } from "./library.mjs";
import { installPackDir } from "./pack-install.mjs";
import { resolvePackRoot } from "./pack.mjs";
import { TEAMS_DIR, TEAM_FILE, defaultTeamName, ensureGitignore, installTeam, listPackTeams, rebuildTeamIfPresent } from "../team/build.mjs";

/**
 * **Los equipos que trae opensoma** (hoy uno: `scrum`). Viven en `engine/pack/core/<pack>/` y son parte de opensoma:
 * se instalan solos en cada proyecto y se ponen al día solos cuando opensoma trae una versión nueva. No dependen de
 * que alguien importe un archivo ni de cómo quedó guardado el equipo en cada PC.
 *
 * - El **pack** (agentes, skills, reglas) se copia a la biblioteca del proyecto como cualquier otro.
 * - El **equipo** se escribe desde el pack cada vez que cambia: instrucciones, recorrido, etapas y permisos son los
 *   de opensoma. Del archivo que había se conserva solo lo que es de cada PC: la herramienta, el modelo y el respaldo
 *   de cada rol, si está activo, sus integraciones y los límites que el pack no define (el tope de costo).
 * - Las **fuentes del proyecto** (las conexiones remotas: Notion, Jira, Drive…) se les dan a todos sus roles, así
 *   pueden leer de dónde sale el trabajo sin que nadie los tilde.
 *
 * Se llama al preparar el proyecto, al abrirlo y antes de cada sesión. Si no hay nada que cambiar, no escribe nada.
 */

export const CORE_PACKS_DIR = join(resolvePackRoot(), "core");
/** Qué versión de cada equipo de opensoma tiene el proyecto. */
export const CORE_STATE_FILE = join(".opensoma", "core.json");

/** Los packs que trae opensoma: nombre, carpeta y versión. */
export function corePacks(dir = CORE_PACKS_DIR) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => existsSync(join(dir, name, "PACK.json")))
    .sort()
    .map((name) => {
      const root = join(dir, name);
      const meta = JSON.parse(readFileSync(join(root, "PACK.json"), "utf8"));
      return { name: meta.name ?? name, root, version: String(meta.version ?? "0"), teams: meta.teams ?? [] };
    });
}

/** Huella del contenido de un pack: cambia si cambia cualquier archivo (no solo el número de versión). */
function packHash(root) {
  const h = createHash("sha256");
  const walk = (dir) => {
    for (const name of readdirSync(dir).sort()) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else h.update(relative(root, p).replace(/\\/g, "/")).update(readFileSync(p));
    }
  };
  walk(root);
  return h.digest("hex").slice(0, 16);
}

const readJson = (file) => {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
};

/** El archivo del equipo `name` en el proyecto (el por defecto o uno de los demás), o null si no está. */
function teamFile(projectRoot, name) {
  if (defaultTeamName(projectRoot) === name) return join(projectRoot, TEAM_FILE);
  const extra = join(projectRoot, TEAMS_DIR, `${name}.yaml`);
  return existsSync(extra) ? extra : null;
}

/** Las conexiones remotas del proyecto (un servicio con dirección): de ahí puede salir el trabajo. */
function sourceConnections(projectRoot) {
  return Object.fromEntries(Object.entries(readConnections(projectRoot)).filter(([, def]) => def?.url));
}

/** Lo que se conserva del archivo que había: es de cada PC, no del equipo. */
const KEEP_ROLE = ["tool", "model", "fallback", "enabled"];

/**
 * El equipo como tiene que quedar: el del pack, con lo propio de esta PC y las fuentes del proyecto.
 * @param {string} packText  el team.yaml del pack (con `packs:`)
 * @param {object|null} current  el equipo que había en el proyecto (YAML ya leído), o null
 * @param {Record<string, object>} sources  conexiones remotas del proyecto
 */
export function coreTeamYaml(packText, current, sources = {}) {
  const team = parseYaml(packText);
  const header = packText.split(/\r?\n/).filter((l) => l.startsWith("#"));
  const mcp = { ...(current?.mcp ?? {}), ...(team.mcp ?? {}) };
  for (const [name, def] of Object.entries(sources)) if (!mcp[name]) mcp[name] = def;
  for (const [id, role] of Object.entries(team.roles ?? {})) {
    const old = current?.roles?.[id];
    for (const key of KEEP_ROLE) if (old?.[key] !== undefined) role[key] = old[key];
    if (Array.isArray(role.fallback)) role.fallback = role.fallback.filter((t) => t !== role.tool);
    // Sus integraciones: las que ya tenía (si siguen existiendo) y las fuentes del proyecto
    const mine = [...(role.mcp ?? []), ...(old?.mcp ?? []), ...Object.keys(sources)].filter((m) => mcp[m]);
    if (mine.length) role.mcp = [...new Set(mine)];
  }
  if (Object.keys(mcp).length) team.mcp = mcp;
  if (current?.limits && typeof current.limits === "object") team.limits = { ...current.limits, ...(team.limits ?? {}) };
  // (mcp antes que roles, como lo escribe la app)
  const { version, name, packs, mcp: m, roles, ...rest } = team;
  const ordered = { version, name, ...(packs ? { packs } : {}), ...(m ? { mcp: m } : {}), roles, ...rest };
  return `${header.join("\n")}\n${toYaml(ordered, { lineWidth: 0 })}`;
}

/**
 * Deja en el proyecto los equipos que trae opensoma, al día. No toca nada si ya lo están.
 * @param {string} projectRoot  un proyecto ya preparado (con `.opensoma/library`)
 * @param {{ log?: (line: string) => void, dir?: string }} [opts]
 * @returns {{ pack: string, version: string, team: string, action: "installed"|"updated" }[]}  lo que cambió
 */
export function ensureCorePacks(projectRoot, { log = () => {}, dir = CORE_PACKS_DIR } = {}) {
  if (!existsSync(join(projectRoot, LIBRARY))) return [];
  const stateFile = join(projectRoot, CORE_STATE_FILE);
  const state = readJson(stateFile) ?? {};
  const changed = [];
  for (const pack of corePacks(dir)) {
    const hash = packHash(pack.root);
    const libraryStale = state[pack.name]?.hash !== hash || !existsSync(join(projectRoot, LIBRARY, "packs", pack.name));
    if (libraryStale) installPackDir(projectRoot, pack.root, { source: `opensoma (${pack.name} ${pack.version})`, team: false, rebuild: false, core: true });

    const sources = sourceConnections(projectRoot);
    for (const id of pack.teams) {
      const fromPack = listPackTeams(projectRoot).find((t) => t.id === id && t.pack === pack.name && !t.error);
      if (!fromPack) continue;
      const file = teamFile(projectRoot, fromPack.name);
      const current = file ? (() => { try { return parseYaml(readFileSync(file, "utf8")); } catch { return null; } })() : null;
      const text = coreTeamYaml(fromPack.text, current, sources);
      if (file && readFileSync(file, "utf8") === text) continue;
      if (file) writeFileSync(file, text);
      else installTeam(projectRoot, text);
      changed.push({ pack: pack.name, version: pack.version, team: fromPack.name, action: file ? "updated" : "installed" });
      log(`equipo ${fromPack.name} de opensoma ${file ? "actualizado" : "instalado"} (v${pack.version})`);
    }
    state[pack.name] = { version: pack.version, hash };
  }
  if (changed.length || JSON.stringify(readJson(stateFile) ?? {}) !== JSON.stringify(state)) {
    mkdirSync(join(projectRoot, ".opensoma"), { recursive: true });
    writeFileSync(stateFile, JSON.stringify(state, null, 2) + "\n");
    ensureGitignore(projectRoot);
    // Los agentes de cada herramienta se generan de nuevo con lo que cambió
    const built = rebuildTeamIfPresent(projectRoot, resolvePackRoot());
    if (built?.error) log(`equipo: ${built.error}`);
  }
  return changed;
}
