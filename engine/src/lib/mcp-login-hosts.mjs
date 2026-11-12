/**
 * Servidores MCP remotos que no dejan conectarse a opensoma con su propio login: cada herramienta inicia sesión por su
 * cuenta (auth: tool). Sin dependencias: lo usa también la validación del team.yaml. Ver mcp-tool-login.mjs.
 */

/** Servidores conocidos que van con el login de cada herramienta y qué herramientas acepta el servicio. */
export const TOOL_LOGIN_SERVERS = [{ host: "mcp.figma.com", title: "Figma", tools: ["claude-code", "cursor", "codex"] }];

function hostOf(url) {
  try {
    return new URL(url).host.toLowerCase();
  } catch {
    return "";
  }
}

/** ¿Este servidor remoto va con el login de cada herramienta? (por su dirección, aunque el team.yaml diga oauth) */
export function needsToolLogin(url) {
  const host = hostOf(url);
  return TOOL_LOGIN_SERVERS.some((s) => s.host === host);
}

/** Herramientas que el servicio acepta (null = no se sabe: se prueba con todas las que tienen login). */
export function acceptedTools(url) {
  const host = hostOf(url);
  return TOOL_LOGIN_SERVERS.find((s) => s.host === host)?.tools ?? null;
}
