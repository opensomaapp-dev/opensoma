import { loadRun } from "../run/engine.mjs";
import { loadRunTeam, projectContext } from "./build.mjs";
import { resolveRole } from "./adapters.mjs";
import { toolChain } from "./spec.mjs";
import { roleDescription } from "./render.mjs";
import { MCP_CATALOG } from "../lib/mcp-probe.mjs";

/**
 * Las cartas de cada agente de una sesión, para la Oficina (su «hoja de personaje»): con qué trabaja (su herramienta,
 * su modelo y las de respaldo), sus poderes (las skills que le tocan: las propias y las que hereda de su agente base) y
 * sus objetos (las integraciones que puede usar). Solo lee: sale del equipo con el que corre la sesión, con los cambios
 * hechos para esa sesión.
 *
 * Lee el SKILL.md de cada skill (para su nombre y para qué sirve): el panel lo llama en un proceso aparte.
 *
 * @param {string} projectRoot
 * @param {string} runId
 * @param {string|null} [frameworkPackRoot]
 * @returns {{ team: string, roles: Record<string, RoleCards> }}
 *
 * @typedef {object} RoleCards
 * @property {string} description   para qué está el rol
 * @property {string|null} base     el agente base del que sale
 * @property {"read-only"|"write"} access
 * @property {string} tool
 * @property {string|null} model
 * @property {string[]} fallback    las herramientas de respaldo, en orden
 * @property {{ id: string, name: string, description: string }[]} skills
 * @property {{ id: string, title: string, description: string, remote: boolean }[]} mcp   `remote`: es un servicio en internet
 */
export function roleCards(projectRoot, runId, frameworkPackRoot = null) {
  const state = loadRun(projectRoot, runId);
  const team = loadRunTeam(projectRoot, state);
  const ctx = projectContext(projectRoot, frameworkPackRoot, { packs: team.packs ?? null });
  const servers = new Map(team.mcp.map((m) => [m.name, m]));
  // Las del catálogo de opensoma traen su nombre y para qué sirven; las hechas a mano, solo su id
  const known = new Map(MCP_CATALOG.map((m) => [m.name, m]));
  /** @type {Record<string, RoleCards>} */
  const roles = {};
  for (const role of team.roles) {
    const { skills } = resolveRole(role, ctx);
    roles[role.id] = {
      description: roleDescription(team, role),
      base: role.base ?? null,
      access: role.access,
      tool: role.tool,
      model: role.model ?? null,
      fallback: toolChain(team, role).slice(1),
      skills: skills.map((id) => ({ id, ...skillCard(id, ctx.skillContent(id)) })),
      mcp: role.mcp.map((id) => ({ id, title: known.get(id)?.title ?? id, description: known.get(id)?.description ?? "", remote: Boolean(servers.get(id)?.url) })),
    };
  }
  return { team: team.name, roles };
}

/**
 * El nombre y para qué sirve una skill, de la cabecera de su SKILL.md (`name:` y `description:`, que puede venir en
 * varias líneas). Sin cabecera, el primer párrafo.
 * @param {string} id
 * @param {string|null} md
 */
export function skillCard(id, md) {
  const text = String(md ?? "").replace(/\r\n/g, "\n");
  const head = text.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? "";
  const field = (key) => {
    const m = head.match(new RegExp(`^${key}:[ \\t]*(?:[>|][+-]?[ \\t]*)?(.*(?:\\n[ \\t]+.*)*)`, "m"));
    return m ? m[1].replace(/\s+/g, " ").trim().replace(/^["']|["']$/g, "") : "";
  };
  const body = text
    .replace(/^---\n[\s\S]*?\n---/, "")
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .find((p) => p && !p.startsWith("#") && !p.startsWith("<!--"));
  const description = field("description") || body || "";
  return { name: field("name") || id, description: description.length > 240 ? `${description.slice(0, 237).trimEnd()}…` : description };
}
