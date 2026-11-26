import fs from "node:fs";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import { ApiError } from "@/lib/api/client";
import { getProjectRoot } from "@/lib/fs/packs-fs";
import { hasSecret, loadSecrets } from "@opensoma/lib/secrets.mjs";
import { MCP_CATALOG, probeMcp } from "@opensoma/lib/mcp-probe.mjs";
import {
  completeAuthorization,
  disconnect,
  getAccessToken,
  isExternalLogin,
  listenLoopback,
  oauthEnvVar,
  oauthStatus,
  startAuthorization,
  withOAuthHeader,
} from "@opensoma/lib/mcp-oauth.mjs";
import { ensureGitignore } from "@opensoma/team/build.mjs";
import { readConnections, saveConnections } from "@opensoma/lib/connections.mjs";
import { acceptedTools, loginStatus, needsToolLogin } from "@opensoma/lib/mcp-tool-login.mjs";
import type { McpYaml, TeamYaml } from "@/types/team";
import { tr } from "@/i18n/text";

/**
 * Integraciones (MCP) del equipo: catálogo, conexión con login (OAuth) y prueba.
 * La prueba usa lo mismo que la corrida: .opensoma/.env, el entorno y los tokens OAuth del proyecto.
 */

export function readTeamMcp(): Record<string, McpYaml> {
  const file = path.join(getProjectRoot(), "team.yaml");
  if (!fs.existsSync(file)) return {};
  try {
    return (parseYaml(fs.readFileSync(file, "utf8")) as TeamYaml).mcp ?? {};
  } catch {
    return {};
  }
}

/**
 * Las conexiones del proyecto (`.opensoma/conexiones.yaml`, sin depender de ningún equipo) más las que el equipo por
 * defecto ya tenía escritas en su `mcp:` (los proyectos de antes las guardaban solo ahí). Con el mismo nombre, manda la del proyecto.
 */
export function readProjectMcp(): Record<string, McpYaml> {
  return { ...readTeamMcp(), ...(readConnections(getProjectRoot()) as Record<string, McpYaml>) };
}

/** Guarda las conexiones del proyecto (las que se ven en Configuración → Integraciones). */
export function saveProjectMcp(mcp: Record<string, McpYaml>) {
  try {
    saveConnections(getProjectRoot(), mcp);
  } catch (err) {
    throw new ApiError(err instanceof Error ? err.message : String(err), 400);
  }
  ensureGitignore(getProjectRoot());
  return readProjectMcp();
}

/** El ejecutor del motor: el panel (panel/) y el motor (engine/) están uno al lado del otro. */
function opensomaBin(): string {
  const candidates = [path.resolve(process.cwd(), "..", "engine", "bin", "opensoma.mjs"), path.resolve(process.cwd(), "bin", "opensoma.mjs")];
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) throw new ApiError(tr("No se encontró el CLI de opensoma (bin/opensoma.mjs)"), 500);
  return found;
}

function savedServer(name: string) {
  const s = readProjectMcp()[name];
  if (!s) throw new ApiError(tr("\"{name}\" no está guardada. Guardá los cambios y probá de nuevo.", { name }), 404);
  // command: opensoma (ej. n8n): el servidor lo trae opensoma; se corre con este mismo Node (o Electron como Node)
  const own = s.command === "opensoma";
  return {
    name,
    command: own ? process.execPath : (s.command ?? null),
    args: own ? [opensomaBin(), ...(s.args ?? []), "--root", getProjectRoot()] : (s.args ?? []),
    env: own && process.versions.electron ? { ...(s.env ?? {}), ELECTRON_RUN_AS_NODE: "1" } : (s.env ?? {}),
    url: s.url ?? null,
    headers: s.headers ?? {},
    auth:
      s.auth === "tool" || (s.auth === "oauth" && s.url && needsToolLogin(s.url))
        ? ("tool" as const)
        : s.auth === "oauth"
          ? ("oauth" as const)
          : null,
  };
}

/** Herramientas de los roles del equipo que usan esa integración. */
function toolsUsing(name: string): string[] {
  const file = path.join(getProjectRoot(), "team.yaml");
  try {
    const roles = (parseYaml(fs.readFileSync(file, "utf8")) as TeamYaml).roles ?? {};
    return [...new Set(Object.values(roles).filter((r) => (r.mcp ?? []).includes(name)).map((r) => r.tool))];
  } catch {
    return [];
  }
}

/**
 * Integración con el login de cada herramienta (ej. Figma): se mira si cada herramienta que la usa ya inició sesión.
 * No se arranca el servidor: el acceso lo tiene la herramienta, no opensoma.
 */
async function testToolLogins(name: string, url: string) {
  const accepted = acceptedTools(url);
  const logins = await Promise.all(
    toolsUsing(name).map(async (tool) =>
      accepted && !accepted.includes(tool)
        ? { tool, status: "unsupported" as const, detail: tr("el servicio no acepta esta herramienta") }
        : loginStatus(getProjectRoot(), tool, { name, url }),
    ),
  );
  const pending = logins.filter((l) => l.status !== "connected");
  return {
    ok: logins.length > 0 && !pending.length,
    tools: [],
    error: !logins.length ? tr("Ningún agente la usa todavía") : pending.length ? tr("falta iniciar sesión en {length} herramienta(s)", { length: pending.length }) : null,
    missing: [],
    logins,
  };
}

export function toolsState() {
  const root = getProjectRoot();
  const oauth: Record<string, { connected: boolean; expiresAt?: number | null; renewable?: boolean }> = {};
  for (const [name, s] of Object.entries(readProjectMcp())) {
    if (s.auth === "oauth") oauth[name] = oauthStatus(root, name);
  }
  // Claves que piden las herramientas del catálogo (ej. el cliente OAuth de Google): ¿ya están cargadas?
  const secretsSet: Record<string, boolean> = {};
  for (const c of MCP_CATALOG) for (const s of c.secrets) secretsSet[s.name] = hasSecret(s.name, root);
  return { catalog: MCP_CATALOG, oauth, secretsSet, connections: readProjectMcp() };
}

export async function testTool(name: string) {
  const server = savedServer(name);
  if (server.auth === "tool" && server.url) return testToolLogins(name, server.url);
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (typeof v === "string") env[k] = v;
  Object.assign(env, loadSecrets(getProjectRoot()));
  if (server.auth === "oauth") {
    try {
      env[oauthEnvVar(name)] = await getAccessToken(getProjectRoot(), name);
    } catch (err) {
      return { ok: false, tools: [], error: err instanceof Error ? err.message : String(err), missing: [] };
    }
  }
  const verifyTool =
    (MCP_CATALOG.find((c) => c.name === name) as { verifyTool?: string | { name: string; arguments?: object; hint?: string } } | undefined)?.verifyTool ?? null;
  return probeMcp(withOAuthHeader(server), env, { verifyTool, timeoutMs: 120_000 });
}

/** Inicia el login: devuelve la URL de autorización del servicio (Notion, Linear…). */
export async function startOAuth(name: string, origin: string, external = false) {
  const server = savedServer(name);
  if (server.auth !== "oauth" || !server.url) throw new ApiError(tr("\"{name}\" no se conecta con login", { name }), 400);
  const redirectUri = `${origin}/api/tools/oauth/callback`;
  try {
    const r = await startAuthorization({ projectRoot: getProjectRoot(), name, url: server.url, redirectUri, external });
    // Cliente propio (Google): la vuelta es fija en la PC; se escucha ahí mientras dura el login y el panel espera
    if (r.loopback) {
      await listenLoopback({ projectRoot: getProjectRoot(), redirectUri: r.redirectUri });
      return { authorizeUrl: r.authorizeUrl, waits: true };
    }
    return { authorizeUrl: r.authorizeUrl, waits: false };
  } catch (err) {
    throw new ApiError(err instanceof Error ? err.message : String(err), 502);
  }
}

/** Vuelta del login: canjea el código y guarda el acceso en .opensoma/oauth/ (fuera de git). */
export async function finishOAuth(state: string, code: string) {
  const root = getProjectRoot();
  const r = await completeAuthorization({ projectRoot: root, state, code });
  ensureGitignore(root);
  return r;
}

/** ¿El login se abrió en el navegador del sistema (desde opensoma)? */
export function loginIsExternal(state: string) {
  return isExternalLogin(getProjectRoot(), state);
}

export function disconnectOAuth(name: string) {
  savedServer(name);
  disconnect(getProjectRoot(), name);
}
