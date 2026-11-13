import { oauthEnvVar } from "./mcp-oauth.mjs";

/**
 * Qué claves de integraciones NO le tienen que llegar a un agente.
 *
 * Las claves y los accesos de las integraciones (los `${VARIABLE}` de cada servidor MCP y el token de las que se
 * conectan con login) viajan al agente por su entorno: la herramienta los necesita para conectarse. Pero el motor los
 * cargaba **todos** en cada paso, así que el agente de un rol veía también las claves de las integraciones de los
 * demás: si ese agente lee algo con instrucciones maliciosas, o alguien le pide por el chat que las muestre, se las
 * lleva todas. Con esto recibe solo las de **sus** integraciones (`role.mcp`).
 *
 * Solo se recorta en las herramientas que cargan los MCP por agente o por paso (`PER_AGENT_MCP`). OpenCode y Cursor
 * leen un archivo del proyecto con los servidores de todo el equipo y los arrancan todos (después se apagan por rol):
 * sin la clave de uno ajeno, ese servidor fallaría al conectar. Las del catálogo, lo mismo. En esas no se recorta.
 *
 * No se tocan las claves que no son de una integración: las de los proveedores de modelos y las de las propias
 * herramientas (`ANTHROPIC_API_KEY`, `OPENROUTER_API_KEY`…), que el agente necesita para funcionar.
 */

/** Las herramientas que reciben los MCP de cada rol por separado (en su agente o en cada paso). */
export const PER_AGENT_MCP = new Set(["claude-code", "codex", "kiro"]);

/** Las variables que nombra un servidor MCP (en su entorno, sus encabezados y su dirección) y la de su login. */
export function serverSecrets(server) {
  const out = new Set();
  const texts = [...Object.values(server?.env ?? {}), ...Object.values(server?.headers ?? {}), ...(server?.url ? [server.url] : [])];
  for (const t of texts) for (const [, name] of String(t).matchAll(/\$\{([A-Z0-9_]+)\}/gi)) out.add(name);
  if (server?.auth === "oauth" && server.name) out.add(oauthEnvVar(server.name));
  return out;
}

/**
 * Las variables que hay que sacar del entorno de un agente: las de las integraciones del equipo que su rol no tiene.
 * Una que comparten una integración suya y una ajena se queda. Con una herramienta que carga todos los MCP, ninguna.
 * @param {{ mcp?: object[] }} team
 * @param {{ mcp?: string[] }} role
 * @param {string} tool  la herramienta con la que corre este paso (puede ser la de respaldo)
 * @returns {string[]}
 */
export function secretsOutOfScope(team, role, tool) {
  if (!PER_AGENT_MCP.has(tool)) return [];
  const mine = new Set();
  const others = new Set();
  for (const m of team?.mcp ?? []) {
    const target = role?.mcp?.includes(m.name) ? mine : others;
    for (const n of serverSecrets(m)) target.add(n);
  }
  return [...others].filter((n) => !mine.has(n)).sort();
}

/** Una copia del entorno sin esas variables (en Windows los nombres no distinguen mayúsculas). */
export function withoutSecrets(env, drop) {
  if (!drop?.length) return env;
  const gone = new Set(drop.map((n) => n.toUpperCase()));
  return Object.fromEntries(Object.entries(env).filter(([k]) => !gone.has(k.toUpperCase())));
}
