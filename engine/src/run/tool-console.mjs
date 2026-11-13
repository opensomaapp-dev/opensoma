import { BOARD_MCP, boardServer } from "./board.mjs";
import { detectTools, toToml } from "./runners.mjs";
import { listTeams, loadTeam } from "../team/build.mjs";
import { loginCommand, prepareLogin } from "../lib/mcp-tool-login.mjs";
import { GENERIC_TOOL_IDS, catalogTool } from "../tools/catalog.mjs";
import { GENERIC_AGENTS_DIR } from "../team/adapters.mjs";

/**
 * Consola nativa de una herramienta (interactiva, como si la abrieras en una terminal), en la carpeta del proyecto,
 * con el tablero de opensoma conectado y, si se puede, como el agente de un rol. Sirve para iniciar sesión
 * (ej. /login en Claude Code), probar algo o hablarle directo. opensoma la abre en una pestaña.
 * El comando lo arma opensoma con esta tabla: nunca sale de lo que mande una página.
 */

/** Las que saben iniciar sesión en una integración (auth: tool): las seis con adaptador propio. */
const LOGIN_TOOLS = ["claude-code", "codex", "cursor", "copilot", "opencode", "kiro"];
// Todas las del catálogo tienen consola: es la única forma de usar las que no corren sin intervención
export const CONSOLE_TOOLS = [...LOGIN_TOOLS, ...GENERIC_TOOL_IDS];

const NAMES = Object.fromEntries(CONSOLE_TOOLS.map((id) => [id, catalogTool(id).name]));
const ROLE_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

/**
 * @param {string} projectRoot
 * @param {string} tool
 * @param {string|null} [roleId]  el rol cuyo agente se carga (team-<rol>), si la herramienta lo permite
 * @returns {{ exe: string, args: string[], cwd: string, title: string, asRole: boolean, hint: string|null }}
 */
export function consoleCommand(projectRoot, tool, roleId = null) {
  if (!CONSOLE_TOOLS.includes(tool)) throw new Error(`No hay consola para ${tool}`);
  if (roleId !== null && !ROLE_ID.test(String(roleId))) throw new Error("Rol inválido");
  const exe = detectTools()[tool];
  if (!exe) throw new Error(`${NAMES[tool]} no está instalada en esta PC: instalala desde Primeros pasos`);
  const agent = roleId ? `team-${roleId}` : null;
  let args = [];
  let asRole = false;
  let hint = null;
  switch (tool) {
    case "claude-code":
      // El tablero llega por el .mcp.json del proyecto (lo escribe team build)
      if (agent) (args = ["--agent", agent]), (asRole = true);
      hint = "Para iniciar sesión: escribí /login";
      break;
    case "copilot":
      // Copilot lee el .mcp.json del proyecto y los agentes de .github/agents
      if (agent) (args = ["--agent", agent]), (asRole = true);
      hint = "Para iniciar sesión: escribí /login";
      break;
    case "opencode":
      if (agent) (args = ["--agent", agent]), (asRole = true);
      break;
    case "kiro":
      args = ["chat", ...(agent ? ["--agent", agent] : [])];
      asRole = Boolean(agent);
      break;
    case "codex":
      // Sin agentes por archivo: el tablero se le pasa; el rol, pidiéndole que lea sus instrucciones
      args = ["-c", `mcp_servers.${BOARD_MCP}=${toToml(boardServer(projectRoot))}`];
      if (agent) hint = `Para que trabaje como ${roleId}: pedile que lea .codex/agents/${agent}.md`;
      break;
    case "cursor":
      args = ["--workspace", projectRoot];
      if (agent) hint = `Para que trabaje como ${roleId}: pedile que lea .cursor/agents/${agent}.md`;
      break;
    default:
      // Catálogo: se abre tal cual; el tablero llega por su archivo de MCP del proyecto (si tiene) y el rol, pidiéndolo
      if (agent) hint = `Para que trabaje como ${roleId}: pedile que lea ${GENERIC_AGENTS_DIR}/${agent}.md`;
      break;
  }
  return { exe, args, cwd: projectRoot, title: roleId ? `${roleId} · ${NAMES[tool]}` : NAMES[tool], asRole, hint };
}

/**
 * Consola para que una herramienta inicie sesión en una integración que no acepta el login de opensoma (auth: tool,
 * ej. Figma). El servidor sale de los equipos del proyecto, nunca de lo que mande la página. Antes de abrirla se
 * prepara la herramienta para que conozca el servidor (ver mcp-tool-login.mjs).
 * @returns {Promise<{ exe: string, args: string[], cwd: string, title: string, asRole: false, hint: string|null }>}
 */
export async function loginConsoleCommand(projectRoot, tool, mcpName) {
  if (!LOGIN_TOOLS.includes(tool)) throw new Error(`No hay consola para ${tool}`);
  const server = toolLoginServer(projectRoot, mcpName);
  if (!server) throw new Error(`"${mcpName}" no es una integración que se conecte desde cada herramienta`);
  const c = loginCommand(projectRoot, tool, server);
  await prepareLogin(c);
  return { exe: c.exe, args: c.args, cwd: c.cwd, title: c.title, asRole: false, hint: c.hint };
}

/** La integración con ese nombre (auth: tool) en alguno de los equipos del proyecto. */
export function toolLoginServer(projectRoot, name) {
  for (const t of listTeams(projectRoot)) {
    if (t.error) continue;
    const team = loadTeam(projectRoot, t.isDefault ? null : t.name);
    const m = team.mcp.find((x) => x.name === name && x.auth === "tool" && x.url);
    if (m) return { name: m.name, url: m.url };
  }
  return null;
}
