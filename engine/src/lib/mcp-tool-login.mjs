import { spawnSafe } from "./spawn-safe.mjs";
import { detectTools, toToml } from "../run/runners.mjs";

export { TOOL_LOGIN_SERVERS, acceptedTools, needsToolLogin } from "./mcp-login-hosts.mjs";

/**
 * Servidores MCP que no dejan conectarse a opensoma con su propio login (auth: tool): cada herramienta inicia sesión
 * por su cuenta. Figma, por ejemplo, solo registra clientes de su lista (Claude Code, Cursor, Codex, VS Code…) y a
 * cualquier otro le responde 403 al registrar el cliente OAuth. El acceso queda guardado en cada herramienta, no en
 * opensoma: los pasos solo le pasan la dirección del servidor.
 */

/** Herramientas que saben iniciar sesión en un servidor MCP desde su CLI (`<herramienta> mcp login <nombre>`). */
export const LOGIN_TOOLS = ["claude-code", "cursor", "codex"];

const NAMES = { "claude-code": "Claude Code", cursor: "Cursor", codex: "Codex", copilot: "GitHub Copilot", kiro: "Kiro", opencode: "OpenCode" };
const MCP_NAME = /^[a-z][a-z0-9_-]*$/;

function check(tool, server) {
  if (!LOGIN_TOOLS.includes(tool)) throw new Error(`${NAMES[tool] ?? tool} no puede iniciar sesión en servidores MCP desde su CLI`);
  if (!server?.url || !MCP_NAME.test(String(server.name ?? ""))) throw new Error("Servidor inválido");
  const exe = detectTools()[tool];
  if (!exe) throw new Error(`${NAMES[tool]} no está instalada en esta PC`);
  return exe;
}

/** Codex no lee el .codex del proyecto para esto: el servidor se le pasa en la línea (como en cada paso). */
const codexServerArg = (server) => ["-c", `mcp_servers.${server.name}=${toToml({ url: server.url })}`];

/**
 * Comando para iniciar sesión, que se abre en una terminal de verdad (Claude Code se niega sin una).
 * `prepare`: comandos que corren antes, sin terminal, para que la herramienta conozca el servidor.
 * @param {string} projectRoot
 * @param {string} tool
 * @param {{ name: string, url: string }} server
 */
export function loginCommand(projectRoot, tool, server) {
  const exe = check(tool, server);
  const title = `${server.name} · ${NAMES[tool]}`;
  switch (tool) {
    case "claude-code":
      // `claude mcp login` solo conoce los servidores ya configurados, y los del .mcp.json piden aprobación en una
      // sesión interactiva. Se agrega en el ámbito local (solo esta carpeta, ~/.claude.json) con la misma dirección
      // que usan los pasos: Claude guarda el acceso por nombre y configuración del servidor.
      return {
        exe,
        args: ["mcp", "login", server.name],
        cwd: projectRoot,
        title,
        hint: "Se abre el navegador: entrá con tu cuenta y aceptá. Después cerrá esta pestaña.",
        prepare: [
          { exe, args: ["mcp", "remove", server.name, "-s", "local"], ignoreErrors: true },
          { exe, args: ["mcp", "add", "--scope", "local", "--transport", "http", server.name, server.url] },
        ],
      };
    case "cursor":
      // Lee el servidor del .cursor/mcp.json del proyecto (lo escribe team build) y guarda el acceso por carpeta
      return {
        exe,
        args: ["mcp", "login", server.name],
        cwd: projectRoot,
        title,
        hint: "Se abre el navegador: entrá con tu cuenta y aceptá. Después cerrá esta pestaña.",
        prepare: [{ exe, args: ["mcp", "enable", server.name], ignoreErrors: true }],
      };
    case "codex":
      return {
        exe,
        args: ["mcp", "login", server.name, ...codexServerArg(server)],
        cwd: projectRoot,
        title,
        hint: "Se abre el navegador: entrá con tu cuenta y aceptá. Después cerrá esta pestaña.",
        prepare: [],
      };
  }
  throw new Error("Herramienta sin login");
}

/** Corre un comando sin terminal y devuelve su salida (sin colores). */
export function runQuiet(exe, args, cwd, timeoutMs = 60_000) {
  return new Promise((resolve) => {
    let out = "";
    let done = false;
    const finish = (code) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ code, out: out.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "") });
    };
    let p;
    try {
      p = spawnSafe(exe, args, { cwd, windowsHide: true, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, NO_COLOR: "1" } });
    } catch (err) {
      out = err instanceof Error ? err.message : String(err);
      finish(-1);
      return;
    }
    const timer = setTimeout(() => {
      p.kill();
      finish(-1);
    }, timeoutMs);
    p.stdout?.on("data", (d) => (out += d));
    p.stderr?.on("data", (d) => (out += d));
    p.on("error", (err) => {
      out += String(err?.message ?? err);
      finish(-1);
    });
    p.on("close", (code) => finish(code));
  });
}

/** Corre los pasos previos del login (en orden). */
export async function prepareLogin(command) {
  for (const p of command.prepare ?? []) {
    const r = await runQuiet(p.exe, p.args, command.cwd);
    if (r.code !== 0 && !p.ignoreErrors) throw new Error(r.out.trim().split(/\r?\n/).pop() || "No se pudo preparar el login");
  }
}

/**
 * Lee la salida de `mcp get/list` de cada herramienta.
 * @returns {"connected"|"login"|"unknown"}
 */
export function parseLoginStatus(tool, name, out) {
  const text = String(out);
  if (tool === "claude-code") {
    if (/No MCP server named/i.test(text)) return "login";
    const status = text.match(/Status:\s*(.+)/i)?.[1] ?? "";
    if (/needs authentication|failed|pending/i.test(status)) return "login";
    if (/connected/i.test(status)) return "connected";
    return "unknown";
  }
  if (tool === "cursor") {
    const line = text.split(/\r?\n/).find((l) => l.trim().startsWith(`${name}:`));
    if (!line) return "login";
    if (/requires_authentication|needs approval|not loaded|error|failed|disabled/i.test(line)) return "login";
    if (/ready|connected|loaded|ok/i.test(line)) return "connected";
    return "unknown";
  }
  if (tool === "codex") {
    const line = text.split(/\r?\n/).find((l) => l.trim().split(/\s+/)[0] === name);
    if (!line) return "login";
    if (/not logged in/i.test(line)) return "login";
    if (/oauth|logged in|bearer/i.test(line)) return "connected";
    return "unknown";
  }
  return "unknown";
}

/**
 * ¿La herramienta ya inició sesión en el servidor? Sin abrir el navegador ni cambiar nada.
 * @returns {Promise<{ tool: string, status: "connected"|"login"|"unknown"|"missing", detail: string }>}
 */
export async function loginStatus(projectRoot, tool, server) {
  let exe;
  try {
    exe = check(tool, server);
  } catch (err) {
    return { tool, status: "missing", detail: err instanceof Error ? err.message : String(err) };
  }
  const args =
    tool === "claude-code" ? ["mcp", "get", server.name] : tool === "cursor" ? ["mcp", "list"] : ["mcp", "list", ...codexServerArg(server)];
  const r = await runQuiet(exe, args, projectRoot, 90_000);
  const status = parseLoginStatus(tool, server.name, r.out);
  const detail = status === "connected" ? "Conectada" : status === "login" ? "Falta iniciar sesión" : r.out.trim().split(/\r?\n/).slice(-2).join(" ").slice(0, 200);
  return { tool, status, detail };
}

/** Texto para la persona cuando no hay opensoma: los comandos para correr en una terminal, en la carpeta del proyecto. */
export function manualLoginText(tool, server) {
  if (tool === "claude-code") return `claude mcp add --scope local --transport http ${server.name} ${server.url}  y después  claude mcp login ${server.name}`;
  if (tool === "cursor") return `cursor-agent mcp enable ${server.name}  y después  cursor-agent mcp login ${server.name}`;
  if (tool === "codex") return `codex mcp login ${server.name} -c 'mcp_servers.${server.name}={ url = "${server.url}" }'`;
  return "";
}
