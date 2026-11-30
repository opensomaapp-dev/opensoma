import { spawnSync } from "node:child_process";
import { spawnSafe } from "./spawn-safe.mjs";

/** @typedef {{ name: string, arguments?: object, hint?: string }} VerifyCall */

/**
 * Probar un servidor MCP antes de dárselo a los agentes: arrancarlo, hacer `initialize`
 * y `tools/list`. Devuelve las herramientas que expone o el error en palabras simples.
 *
 * @param {import("../team/spec.mjs").McpServer} server
 * @param {Record<string,string>} env   variables disponibles (process.env + .opensoma/.env)
 * @param {{ timeoutMs?: number, verifyTool?: string|VerifyCall|null }} [options]  verifyTool: función "¿quién soy?" para validar la
 *   credencial, o { name, arguments, hint } para una prueba que necesita argumentos (ej. Penpot: que haya un archivo
 *   conectado); `hint` es lo que se le dice a la persona si esa prueba falla
 * @returns {Promise<{ ok: boolean, tools: string[], error: string|null, missing: string[] }>}
 */
export async function probeMcp(server, env, { timeoutMs = 90_000, verifyTool = null } = {}) {
  const verify = typeof verifyTool === "string" ? { name: verifyTool, arguments: {} } : verifyTool;
  const missing = new Set();
  const expand = (v) =>
    String(v).replace(/\$\{([A-Z0-9_]+)\}/gi, (_, name) => {
      if (!env[name]) missing.add(name);
      return env[name] ?? "";
    });
  const resolvedEnv = Object.fromEntries(Object.entries(server.env ?? {}).map(([k, v]) => [k, expand(v)]));
  const headers = Object.fromEntries(Object.entries(server.headers ?? {}).map(([k, v]) => [k, expand(v)]));
  const args = (server.args ?? []).map(expand);
  // Algunos servicios piden la clave en la dirección (ej. Penpot: ?userToken=${PENPOT_MCP_KEY})
  const url = server.url ? expand(server.url) : null;
  if (missing.size) {
    return { ok: false, tools: [], error: `Falta cargar: ${[...missing].join(", ")}`, missing: [...missing] };
  }
  try {
    const tools = server.url
      ? await probeHttp(url, headers, timeoutMs, verify)
      : await probeStdio(server.command, args, { ...env, ...resolvedEnv }, timeoutMs, verify);
    return { ok: true, tools, error: null, missing: [] };
  } catch (err) {
    // Si la dirección lleva una clave, que no aparezca en el error
    const error = url && url !== server.url ? String(err.message).split(url).join(server.url) : err.message;
    return { ok: false, tools: [], error, missing: [] };
  }
}

const INIT = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "opensoma", version: "1" } },
};

function probeStdio(command, args, env, timeoutMs, verify) {
  return new Promise((resolve, reject) => {
    const child = spawnSafe(command, args, { env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
    let buf = "";
    let stderr = "";
    let stage = "init";
    let listed = [];
    const finish = (fn) => {
      if (stage === "done") return;
      stage = "done";
      clearTimeout(timer);
      if (process.platform === "win32" && child.pid) spawnSync("taskkill", ["/F", "/T", "/PID", String(child.pid)], { windowsHide: true });
      else child.kill();
      fn();
    };
    const timer = setTimeout(
      () => finish(() => reject(new Error(`no respondió en ${Math.round(timeoutMs / 1000)} s${tail(stderr)}`))),
      timeoutMs,
    );
    const send = (msg) => child.stdin.write(`${JSON.stringify(msg)}\n`);
    child.stdout.on("data", (d) => {
      buf += d.toString();
      const lines = buf.split(/\r?\n/);
      buf = lines.pop();
      for (const line of lines) {
        let msg;
        try {
          msg = JSON.parse(line);
        } catch {
          continue;
        }
        if (msg.error) return finish(() => reject(new Error(msg.error.message ?? JSON.stringify(msg.error))));
        if (stage === "init" && msg.id === 1) {
          stage = "list";
          send({ jsonrpc: "2.0", method: "notifications/initialized" });
          send({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
        } else if (stage === "list" && msg.id === 2) {
          const names = (msg.result?.tools ?? []).map((t) => t.name);
          if (verify && names.includes(verify.name)) {
            stage = "verify";
            listed = names;
            send({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: verify.name, arguments: verify.arguments ?? {} } });
          } else {
            return finish(() => resolve(names));
          }
        } else if (stage === "verify" && msg.id === 3) {
          const denied = credentialError(msg);
          if (denied) return finish(() => reject(new Error(verifyFailure(verify, denied))));
          return finish(() => resolve(listed));
        }
      }
    });
    child.stderr.on("data", (d) => (stderr += d.toString()));
    child.on("error", (err) => finish(() => reject(new Error(`no se pudo ejecutar "${command}": ${err.message}`))));
    child.on("close", (code) => {
      if (stage !== "done") finish(() => reject(new Error(`el servidor terminó (código ${code})${tail(stderr)}`)));
    });
    send(INIT);
  });
}

async function probeHttp(url, headers, timeoutMs, verify) {
  const signal = AbortSignal.timeout(timeoutMs);
  const base = { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...headers };
  const post = async (body, session) => {
    const res = await fetch(url, {
      method: "POST",
      headers: { ...base, ...(session ? { "Mcp-Session-Id": session } : {}) },
      body: JSON.stringify(body),
      signal,
    });
    if (res.status === 401 || res.status === 403) throw new Error("el servidor rechazó la credencial (401/403)");
    if (!res.ok && res.status !== 202) throw new Error(`respuesta HTTP ${res.status}`);
    const text = await res.text();
    return { session: res.headers.get("mcp-session-id") ?? session, msg: parseRpc(text) };
  };
  const init = await post(INIT);
  if (init.msg?.error) throw new Error(init.msg.error.message ?? "error en initialize");
  await post({ jsonrpc: "2.0", method: "notifications/initialized" }, init.session);
  const list = await post({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }, init.session);
  if (list.msg?.error) throw new Error(list.msg.error.message ?? "error en tools/list");
  const names = (list.msg?.result?.tools ?? []).map((t) => t.name);
  if (verify && names.includes(verify.name)) {
    const call = await post({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: verify.name, arguments: verify.arguments ?? {} } }, init.session);
    const denied = credentialError(call.msg);
    if (denied) throw new Error(verifyFailure(verify, denied));
  }
  return names;
}

/** Qué decir cuando la prueba falla: lo que el catálogo sabe de ese servicio, o que la credencial no sirve. */
function verifyFailure(verify, denied) {
  return verify?.hint ? `${verify.hint} (${denied})` : `arranca, pero la credencial no sirve: ${denied}`;
}

/**
 * ¿La llamada de verificación falló por credencial? Algunos servidores lo marcan con isError;
 * otros (ej. Notion) devuelven la respuesta 401 de su API como texto dentro del resultado.
 */
export function credentialError(msg) {
  if (!msg) return "sin respuesta";
  if (msg.error) return msg.error.message ?? "error";
  const text = (msg.result?.content ?? []).map((c) => c.text ?? "").join(" ");
  // "Tool execution failed": así avisan algunos servidores que la función falló (ej. Penpot sin archivo conectado)
  const apiError = /"status"\s*:\s*(401|403)|"object"\s*:\s*"error"|unauthorized|invalid (api )?token|bad credentials|^tool execution failed/i.test(text.trim());
  if (msg.result?.isError || apiError) {
    const message = text.match(/"message"\s*:\s*"([^"]+)"/)?.[1];
    return (message ?? text).slice(0, 300) || "acceso denegado";
  }
  return null;
}

/** Respuesta JSON directa o en formato SSE (`data: {...}`). */
function parseRpc(text) {
  const t = text.trim();
  if (!t) return null;
  if (t.startsWith("{")) return JSON.parse(t);
  const data = t
    .split(/\r?\n/)
    .filter((l) => l.startsWith("data:"))
    .map((l) => l.slice(5).trim())
    .pop();
  return data ? JSON.parse(data) : null;
}

function tail(text) {
  const t = String(text).trim().split(/\r?\n/).slice(-3).join(" | ");
  return t ? `: ${t.slice(0, 400)}` : "";
}

/**
 * Catálogo de herramientas frecuentes.
 *  - login: true  → se conecta con "Conectar" (OAuth), sin tokens a mano
 *  - login: "tool" → el servicio no acepta el login de opensoma: cada herramienta inicia sesión por su cuenta
 *                    (loginTools: las que acepta). Ver mcp-tool-login.mjs
 *  - secrets      → variables que hay que cargar (herramientas con token)
 * Se agregan al team.yaml tal cual; el usuario puede editarlas después.
 */
/** Los datos del cliente OAuth de Google (uno solo para todas las herramientas de Google). */
const GOOGLE_CLIENT_SECRETS = [
  {
    name: "GOOGLE_OAUTH_CLIENT_ID",
    label: "ID de cliente",
    help: "console.cloud.google.com → Google Auth Platform → Clientes → tu cliente web → ID de cliente. Paso a paso en docs/es/integraciones/google-cliente-oauth.md.",
  },
  {
    name: "GOOGLE_OAUTH_CLIENT_SECRET",
    label: "Secreto del cliente",
    help: "El secreto del mismo cliente. Al crearlo, anotá como URI de redireccionamiento autorizado: http://127.0.0.1:47821/callback",
  },
];

export const MCP_CATALOG = [
  {
    name: "notion",
    title: "Notion",
    description: "Leer especificaciones, requisitos y documentación de Notion. Se conecta con tu cuenta.",
    server: { url: "https://mcp.notion.com/mcp", auth: "oauth" },
    login: true,
    secrets: [],
    suggestedRoles: ["functional-analyst", "tech-lead"],
  },
  {
    name: "figma",
    title: "Figma",
    description:
      "Diseños de Figma: el equipo de UX crea y edita pantallas en el canvas, y el de front lee frames, tokens y componentes para construirlos. Se conecta con tu cuenta.",
    // Figma solo registra clientes de su lista (a opensoma le responde 403): inicia sesión cada herramienta
    server: { url: "https://mcp.figma.com/mcp", auth: "tool" },
    login: "tool",
    loginTools: ["claude-code", "cursor", "codex"],
    secrets: [],
    // whoami: confirma que el acceso sirve (sin tocar ningún archivo)
    verifyTool: "whoami",
    suggestedRoles: ["ux-designer", "ui-designer", "frontend-developer", "mobile-developer", "ux-reviewer"],
  },
  {
    name: "penpot",
    title: "Penpot",
    description:
      "Diseño gratis y de código abierto (alternativa a Figma): el equipo de UX crea pantallas, componentes y tokens, y el de front los lee para construirlos. Necesita el archivo abierto en Penpot con el MCP conectado mientras trabaja el equipo.",
    // La clave va en la dirección (así la pide Penpot); cada herramienta la completa desde el entorno al arrancar
    server: { url: "https://design.penpot.app/mcp/stream?userToken=${PENPOT_MCP_KEY}" },
    secrets: [
      {
        name: "PENPOT_MCP_KEY",
        label: "Clave MCP",
        help: "design.penpot.app → tu cuenta → Integraciones → MCP Server → generar clave (se muestra una sola vez). Después, en el archivo: Archivo → MCP Server → Conectar, y dejá esa pestaña abierta.",
      },
    ],
    // high_level_overview responde aunque no haya archivo: se prueba con código que lee el archivo conectado (no cambia nada)
    verifyTool: {
      name: "execute_code",
      arguments: { code: "return penpot.currentFile ? penpot.currentFile.name : null;" },
      hint: "La clave sirve, pero Penpot no tiene ningún archivo conectado: abrí el archivo del proyecto en Penpot → Archivo → MCP Server → Conectar, y dejá esa pestaña abierta",
    },
    suggestedRoles: ["ux-designer", "ui-designer", "frontend-developer", "mobile-developer", "ux-reviewer", "ux-documenter", "front-architect", "front-reviewer", "web-developer"],
  },
  {
    name: "grydex",
    title: "GRYDEX",
    description:
      "Diseño en GRYDEX: el equipo de UX crea proyectos, páginas, estilo y componentes, y el de front lee el diseño, sus variables y obtiene código React + Tailwind para construirlo. Se conecta con tu cuenta.",
    // GRYDEX corre en un servidor propio publicado con ngrok (dominio fijo); el login es el estándar de MCP (registra a
    // opensoma solo). Su OAuth tiene que anunciar esta misma dirección pública, no la local (localhost:3333), o el
    // login no encuentra el servidor desde otra PC.
    server: { url: "https://margarita-cusp-resident.ngrok-free.dev/mcp", auth: "oauth" },
    login: true,
    secrets: [],
    // list_projects: confirma que el acceso sirve sin tocar ningún diseño
    verifyTool: "list_projects",
    suggestedRoles: ["ux-designer", "ui-designer", "frontend-developer", "mobile-developer", "ux-reviewer", "ux-documenter", "front-architect", "front-reviewer", "web-developer"],
  },
  {
    name: "linear",
    title: "Linear",
    description: "Issues, proyectos y ciclos de Linear. Se conecta con tu cuenta.",
    server: { url: "https://mcp.linear.app/mcp", auth: "oauth" },
    login: true,
    secrets: [],
    suggestedRoles: ["functional-analyst", "tech-lead"],
  },
  {
    name: "atlassian",
    title: "Jira y Confluence",
    description: "Tickets de Jira y páginas de Confluence (Atlassian). Se conecta con tu cuenta.",
    server: { url: "https://mcp.atlassian.com/v1/mcp", auth: "oauth" },
    login: true,
    secrets: [],
    suggestedRoles: ["functional-analyst", "tech-lead"],
  },
  {
    name: "sentry",
    title: "Sentry",
    description: "Errores y rendimiento en producción, para corregir con datos reales. Se conecta con tu cuenta.",
    server: { url: "https://mcp.sentry.dev/mcp", auth: "oauth" },
    login: true,
    secrets: [],
    suggestedRoles: ["feature-executor", "code-reviewer"],
  },
  // ─── Google (servidores oficiales de Google Workspace, en vista previa: cliente OAuth propio, ver docs/es/integraciones/google-cliente-oauth.md) ───
  ...[
    ["gmail", "Gmail", "gmailmcp", "Buscar y leer mails, y escribir borradores y respuestas."],
    ["google-drive", "Google Drive", "drivemcp", "Buscar, leer y subir archivos de Drive (Docs, Sheets, PDF…)."],
    ["google-calendar", "Google Calendar", "calendarmcp", "Ver la agenda, buscar horarios libres y crear o mover eventos."],
    ["google-docs", "Google Docs", "docsmcp", "Leer, crear y editar documentos de Google Docs."],
    ["google-sheets", "Google Sheets", "sheetsmcp", "Leer, crear y editar planillas de Google Sheets."],
    ["google-slides", "Google Slides", "slidesmcp", "Leer, crear y editar presentaciones de Google Slides."],
  ].map(([name, title, host, what]) => ({
    name,
    title,
    category: "google",
    description: `${what} Se conecta con tu cuenta de Google (oficial de Google, en vista previa).`,
    server: { url: `https://${host}.googleapis.com/mcp/v1`, auth: "oauth" },
    login: true,
    secrets: GOOGLE_CLIENT_SECRETS,
    suggestedRoles: [],
  })),
  // ─── Automatizaciones: cada flujo de n8n (o cualquier webhook) es una acción para los agentes ───
  {
    name: "n8n",
    title: "n8n (flujos y webhooks)",
    category: "automatizacion",
    description:
      "Conectá tus flujos de n8n (o cualquier webhook: Make, Zapier, tu API) y armá visualmente qué datos se les mandan y qué devuelven. Cada flujo es una acción que el agente puede usar.",
    server: { command: "opensoma", args: ["flujos-mcp"], env: {} },
    flows: true,
    secrets: [],
    suggestedRoles: [],
  },
  // ─── Redes sociales (servicios que publican por vos; cada uno con su cuenta y su plan) ───
  {
    name: "buffer",
    title: "Buffer (redes sociales)",
    category: "social",
    description: "Programar y publicar en Instagram, Facebook, LinkedIn, X, TikTok, Threads, YouTube y más, con las cuentas que conectes en Buffer. Se conecta con tu cuenta de Buffer.",
    server: { url: "https://mcp.buffer.com/mcp", auth: "oauth" },
    login: true,
    secrets: [],
    suggestedRoles: [],
  },
  {
    name: "typefully",
    title: "Typefully (X, LinkedIn, Threads)",
    category: "social",
    description: "Escribir, programar y publicar posts e hilos en X, LinkedIn, Threads, Bluesky y Mastodon. Se conecta con tu cuenta de Typefully.",
    server: { url: "https://mcp.typefully.com/mcp", auth: "oauth" },
    login: true,
    secrets: [],
    suggestedRoles: [],
  },
  {
    name: "zapier",
    title: "Zapier (miles de apps)",
    category: "social",
    description: "Acciones en miles de apps: Facebook, Instagram, LinkedIn, X, YouTube, WhatsApp, Gmail, Sheets, Slack… Elegís las acciones en Zapier. Se conecta con tu cuenta de Zapier.",
    server: { url: "https://mcp.zapier.com/api/v1/connect", auth: "oauth" },
    login: true,
    secrets: [],
    suggestedRoles: [],
  },
  {
    name: "github",
    title: "GitHub",
    description: "Issues, pull requests y código de repositorios de GitHub.",
    server: { url: "https://api.githubcopilot.com/mcp/", headers: { Authorization: "Bearer ${GITHUB_TOKEN}" } },
    secrets: [
      { name: "GITHUB_TOKEN", help: "github.com/settings/tokens → token con acceso a los repositorios que va a usar el equipo." },
    ],
    suggestedRoles: ["tech-lead", "code-reviewer", "devops-engineer"],
  },
  {
    name: "playwright",
    title: "Playwright (navegador)",
    description: "Abrir y probar la aplicación en un navegador real, sin ventana (pruebas end-to-end y revisión de pantallas).",
    // Sin ventana y con perfil limpio: no aparecen ventanas de Chrome mientras trabaja el equipo ni usa las sesiones
    // de la persona. Codex lo recibe ya instalado (mcp-npx.mjs): desde su sandbox npx no llega a bajarlo.
    server: { command: "npx", args: ["-y", "@playwright/mcp@latest", "--headless", "--isolated"], env: {} },
    secrets: [],
    suggestedRoles: ["test-generator"],
  },
  {
    name: "context7",
    title: "Context7 (documentación)",
    description: "Documentación actualizada de librerías y frameworks (Spring, JUnit, etc.).",
    server: { command: "npx", args: ["-y", "@upstash/context7-mcp"], env: {} },
    secrets: [],
    suggestedRoles: ["feature-executor", "test-generator", "planner"],
  },
  {
    name: "notion-integracion",
    // No se ofrece para sumar: con dos tarjetas de Notion se elegía esta por error en vez de la de login. Los
    // proyectos que ya la tienen la siguen viendo y usando (título, ayuda de la clave, prueba)
    hidden: true,
    title: "Notion (integración con token)",
    description: "Alternativa a Notion con login: usa el token de una integración interna del workspace.",
    server: { command: "npx", args: ["-y", "@notionhq/notion-mcp-server"], env: { NOTION_TOKEN: "${NOTION_TOKEN}" } },
    secrets: [
      {
        name: "NOTION_TOKEN",
        help: "notion.so/profile/integrations → nueva integración interna → copiar el secreto. Después, en cada página: … → Conexiones → agregar la integración.",
      },
    ],
    suggestedRoles: ["functional-analyst", "tech-lead"],
    verifyTool: "API-get-self",
  },
];
