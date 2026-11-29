import { readConnections } from "../lib/connections.mjs";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { TEAM_FILE, listPackTeams, listTeams, loadTeam } from "../team/build.mjs";
import { installedPacks } from "../lib/pack-library.mjs";
import { libraryDir } from "../lib/library.mjs";
import { buildMap, overview } from "../map/index.mjs";
import { listSpecs } from "../specs/store.mjs";

/**
 * Lo que el arquitecto necesita saber del proyecto para no diseñar a ciegas: sus integraciones (Notion, Jira…), el
 * mapa del código, las especificaciones, los packs y equipos instalados y cómo verifica cada equipo. Sin esto, armaba
 * equipos que no podían leer la especificación (sin `mcp:`) o que chocaban con lo que el proyecto ya hacía.
 */

/** Carpeta de los equipos que no son el predeterminado (igual que build.mjs). */
const TEAMS_DIR = join(".opensoma", "equipos");

/** Archivos de equipo del proyecto: team.yaml + .opensoma/equipos/*.yaml. */
function teamFiles(projectRoot) {
  const out = [];
  if (existsSync(join(projectRoot, TEAM_FILE))) out.push(join(projectRoot, TEAM_FILE));
  const dir = join(projectRoot, TEAMS_DIR);
  if (existsSync(dir)) for (const f of readdirSync(dir).filter((x) => x.endsWith(".yaml")).sort()) out.push(join(dir, f));
  return out;
}

/**
 * Integraciones (servidores MCP) del proyecto: sus conexiones y las que ya usan sus equipos, tal como están escritas en su `mcp:` (solo
 * referencias a secretos, nunca valores). Las mismas que el arquitecto puede usar para leer la fuente y que los
 * equipos que propone pueden pedir.
 * @returns {Record<string, object>}  nombre → definición
 */
export function projectIntegrations(projectRoot) {
  // Primero las conexiones del proyecto (Configuración → Integraciones): están aunque no haya ningún equipo
  const out = { ...readConnections(projectRoot) };
  for (const file of teamFiles(projectRoot)) {
    let doc;
    try {
      doc = parseYaml(readFileSync(file, "utf8"));
    } catch {
      continue;
    }
    const mcp = doc?.mcp;
    if (!mcp || typeof mcp !== "object" || Array.isArray(mcp)) continue;
    for (const [name, def] of Object.entries(mcp)) if (!(name in out) && def && typeof def === "object") out[name] = def;
  }
  return out;
}

/** Especialidad de cada pack instalado (training-bindings.json). */
function packAreas(projectRoot) {
  try {
    const doc = JSON.parse(readFileSync(join(libraryDir(projectRoot), "training-bindings.json"), "utf8"));
    return Object.fromEntries(Object.entries(doc?.packs ?? {}).map(([name, p]) => [name, p?.area ?? null]));
  } catch {
    return {};
  }
}

const clip = (text, max) => (text.length > max ? `${text.slice(0, max)}\n… (recortado: el resto con las herramientas del MCP opensoma)` : text);

/**
 * Bloque de contexto del proyecto para el prompt del arquitecto, con topes de tamaño.
 * @param {string} projectRoot
 * @param {{ map?: (root: string) => object }} [deps]
 * @returns {string[]}
 */
export function projectContextLines(projectRoot, deps = {}) {
  const L = [];
  try {
    const yaml = readFileSync(join(projectRoot, "project.yaml"), "utf8").trim();
    if (yaml) L.push("", "### project.yaml", "", "```yaml", clip(yaml, 3000), "```");
  } catch {
    /* sin project.yaml */
  }
  try {
    const map = (deps.map ?? buildMap)(projectRoot);
    const text = overview(map);
    if (text) L.push("", "### Cómo está armado (mapa del código)", "", "```", clip(String(text), 3500), "```");
  } catch {
    /* sin mapa: el arquitecto puede pedirlo con la herramienta mapa */
  }
  const specs = (() => {
    try {
      return listSpecs(projectRoot);
    } catch {
      return [];
    }
  })();
  if (specs.length) {
    L.push("", "### Especificaciones (leelas con spec_read si las necesitás)", "");
    for (const s of specs.slice(0, 40)) L.push(`- ${s.id}${s.title ? ` — ${s.title}` : ""}`);
    if (specs.length > 40) L.push(`- … y ${specs.length - 40} más (spec_list)`);
  }
  const areas = packAreas(projectRoot);
  const packs = installedPacks(projectRoot);
  if (packs.length) {
    L.push("", "### Packs instalados", "");
    for (const p of packs) L.push(`- ${p}${areas[p] ? ` (especialidad: ${areas[p]})` : ""}`);
  }
  const teams = listTeams(projectRoot);
  if (teams.length) {
    L.push("", "### Cómo trabaja cada equipo que ya existe", "");
    for (const t of teams) {
      let detail = "";
      try {
        const team = loadTeam(projectRoot, t.name);
        const verify = typeof team.verify === "string" ? team.verify : team.verify?.command;
        detail = [team.packs?.length ? `packs ${team.packs.join(", ")}` : null, verify ? `verifica con \`${verify}\`` : "sin verificación automática"].filter(Boolean).join(" · ");
      } catch {
        /* equipo con errores: se lista igual */
      }
      L.push(`- ${t.name}${t.isDefault ? " (el por defecto)" : ""}: ${t.roles} roles${detail ? ` · ${detail}` : ""}`);
    }
  }
  const ready = listPackTeams(projectRoot).filter((t) => !t.error && !teams.some((x) => x.name === t.name));
  if (ready.length) {
    L.push("", "### Equipos listos de los packs, todavía sin instalar (si alguno sirve, recomendalo en vez de rehacerlo)", "");
    for (const t of ready) {
      // La primera línea de comentario del archivo dice para qué es
      const about = (String(t.text).split(/\r?\n/).find((l) => l.startsWith("#")) ?? "").replace(/^#\s*/, "");
      L.push(`- ${t.id}${t.pack ? ` (pack ${t.pack})` : ""}${about ? ` — ${about}` : ""}`);
    }
  }
  return L.length ? ["", "## El proyecto por dentro", ...L] : [];
}
