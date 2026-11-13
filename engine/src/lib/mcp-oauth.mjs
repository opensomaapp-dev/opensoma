import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { loadSecrets, sealItems, unsealItems } from "./secrets.mjs";

/**
 * Conexión por login (OAuth) a servidores MCP remotos: Notion, Linear, Atlassian, Sentry…
 *
 * Flujo estándar de MCP (2025-06-18):
 *   1. descubrir el servidor de autorización (401 + resource_metadata, o /.well-known del origen)
 *   2. registrar opensoma como cliente público (Dynamic Client Registration)
 *   3. login del usuario en el navegador con PKCE (S256)
 *   4. canjear el código por access + refresh token
 *
 * Servidores que no dejan registrar clientes solos (Google): se usa un cliente OAuth propio del usuario (su id y
 * secreto en Claves) y una vuelta fija en la PC, que hay que anotar una vez en la consola de Google (ver OWN_CLIENTS).
 *
 * Los tokens quedan en <proyecto>/.opensoma/oauth/<nombre>.json (fuera de git), **cifrados con el almacén del
 * sistema** como las claves (`SEALED`: el acceso, el de renovación y el secreto del cliente; lo demás —hasta cuándo
 * vale, de qué servidor es— va a la vista, así saber si está conectada no tiene que descifrar nada), y se renuevan
 * solos antes de cada paso de una corrida. Antes iban en texto plano: cualquiera que abriera la carpeta del proyecto
 * (o una copia, o un zip) se los llevaba. Un archivo de antes se sigue leyendo y queda cifrado la primera vez que se usa. A los agentes les llega como encabezado
 * `Authorization: Bearer ${OPENSOMA_OAUTH_<NOMBRE>}`: la variable se completa al lanzar
 * cada agente, el valor nunca se escribe en la configuración de Claude Code, OpenCode ni Cursor.
 */

const CLIENT_NAME = "opensoma";

const GOOGLE = "https://www.googleapis.com/auth/";

/**
 * Proveedores con cliente OAuth propio. `redirectUri` es fija (127.0.0.1 y un puerto fijo): el usuario la anota en
 * su cliente de Google; opensoma escucha ahí solo mientras dura el login.
 */
export const OWN_CLIENTS = {
  google: {
    title: "Google",
    hosts: /\.googleapis\.com$/,
    authorizationEndpoint: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenEndpoint: "https://oauth2.googleapis.com/token",
    clientIdVar: "GOOGLE_OAUTH_CLIENT_ID",
    clientSecretVar: "GOOGLE_OAUTH_CLIENT_SECRET",
    redirectUri: "http://127.0.0.1:47821/callback",
    // Sin esto Google no entrega el refresh token y habría que volver a conectarse cada hora
    extraParams: { access_type: "offline", prompt: "consent" },
    // Permisos por servidor (los de la guía de Google, con escritura donde un agente la necesita)
    scopes: {
      gmailmcp: [`${GOOGLE}gmail.readonly`, `${GOOGLE}gmail.compose`],
      drivemcp: [`${GOOGLE}drive.readonly`, `${GOOGLE}drive.file`],
      docsmcp: [`${GOOGLE}drive.readonly`, `${GOOGLE}drive.file`, `${GOOGLE}documents.readonly`, `${GOOGLE}documents`],
      sheetsmcp: [`${GOOGLE}drive.readonly`, `${GOOGLE}drive.file`, `${GOOGLE}spreadsheets.readonly`, `${GOOGLE}spreadsheets`],
      slidesmcp: [`${GOOGLE}drive.readonly`, `${GOOGLE}drive.file`, `${GOOGLE}presentations.readonly`, `${GOOGLE}presentations`],
      calendarmcp: [`${GOOGLE}calendar.calendarlist.readonly`, `${GOOGLE}calendar.events.freebusy`, `${GOOGLE}calendar.events`],
      chatmcp: [`${GOOGLE}chat.spaces.readonly`, `${GOOGLE}chat.memberships.readonly`, `${GOOGLE}chat.messages.readonly`, `${GOOGLE}chat.messages.create`],
      people: [`${GOOGLE}directory.readonly`, `${GOOGLE}userinfo.profile`, `${GOOGLE}contacts.readonly`],
    },
  },
};

/** Proveedor con cliente propio para esta URL de servidor MCP, o null. */
export function ownClientFor(mcpUrl) {
  let host;
  try {
    host = new URL(mcpUrl).hostname;
  } catch {
    return null;
  }
  for (const [id, c] of Object.entries(OWN_CLIENTS)) if (c.hosts.test(host)) return { id, ...c, scope: c.scopes[host.split(".")[0]] ?? [] };
  return null;
}

/** Valor de una clave (Claves de opensoma, el .env viejo del proyecto o el entorno). */
function secretValue(projectRoot, name) {
  return process.env[name] || loadSecrets(projectRoot)[name] || null;
}

/** Variable de entorno con el access token de una herramienta. */
export function oauthEnvVar(name) {
  return `OPENSOMA_OAUTH_${name.toUpperCase().replace(/[^A-Z0-9]/g, "_")}`;
}

/** El servidor tal como lo ven las herramientas: con el encabezado de autorización por variable. */
export function withOAuthHeader(server) {
  if (server.auth !== "oauth") return server;
  return { ...server, headers: { ...server.headers, Authorization: `Bearer \${${oauthEnvVar(server.name)}}` } };
}

function oauthDir(projectRoot) {
  return join(projectRoot, ".opensoma", "oauth");
}

function tokenFile(projectRoot, name) {
  if (!/^[a-z][a-z0-9_-]*$/.test(name)) throw new Error(`Nombre de herramienta inválido: ${name}`);
  return join(oauthDir(projectRoot), `${name}.json`);
}

/** Lo que nunca va a la vista en un archivo de esta carpeta: los tokens, el secreto del cliente y el verificador del login. */
const SEALED = ["accessToken", "refreshToken", "clientSecret", "verifier"];

/** Guarda `data` con sus campos sensibles cifrados (`sealed`); el resto, a la vista. */
function writePrivate(file, data) {
  const open = {};
  const secret = {};
  for (const [k, v] of Object.entries(data)) {
    if (k === "sealed") continue;
    if (SEALED.includes(k) && typeof v === "string" && v) secret[k] = v;
    else open[k] = v;
  }
  mkdirSync(join(file, ".."), { recursive: true });
  // Si hay con qué renovar se anota a la vista (solo el dato, no el token): lo usa `oauthStatus`
  const body = { ...open, ...(secret.refreshToken ? { renewable: true } : {}), sealed: sealItems(secret) };
  writeFileSync(file, `${JSON.stringify(body, null, 2)}\n`, { mode: 0o600 });
}

/**
 * Lee un archivo de esta carpeta con sus campos sensibles ya descifrados. Uno de antes (en texto plano) se devuelve
 * igual y `plain` lo avisa, para volver a guardarlo cifrado.
 */
function readPrivate(file) {
  const raw = JSON.parse(readFileSync(file, "utf8"));
  const { sealed, renewable: _renewable, ...open } = raw;
  const plain = !sealed && SEALED.some((k) => typeof raw[k] === "string" && raw[k]);
  return { data: sealed ? { ...open, ...unsealItems(sealed) } : open, plain };
}

const b64url = (buf) => buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function getJson(url) {
  const res = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) return null;
  try {
    return await res.json();
  } catch {
    return null;
  }
}

/** Metadatos del servidor de autorización de un servidor MCP remoto. */
export async function discover(mcpUrl) {
  const url = new URL(mcpUrl);
  let resourceMeta = null;
  let scope = null;

  // 1) El propio servidor MCP indica dónde están sus metadatos al responder 401
  try {
    const res = await fetch(mcpUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: CLIENT_NAME, version: "1" } } }),
      signal: AbortSignal.timeout(15_000),
    });
    const header = res.headers.get("www-authenticate") ?? "";
    const metaUrl = header.match(/resource_metadata="([^"]+)"/)?.[1];
    scope = header.match(/scope="([^"]+)"/)?.[1] ?? null;
    if (metaUrl) resourceMeta = await getJson(metaUrl);
  } catch {
    /* se sigue con los /.well-known */
  }
  // 2) /.well-known/oauth-protected-resource (con y sin la ruta)
  if (!resourceMeta) {
    resourceMeta =
      (await getJson(`${url.origin}/.well-known/oauth-protected-resource${url.pathname.replace(/\/$/, "")}`)) ??
      (await getJson(`${url.origin}/.well-known/oauth-protected-resource`));
  }
  const issuer = resourceMeta?.authorization_servers?.[0] ?? url.origin;
  const asUrl = new URL(issuer);
  const suffix = asUrl.pathname === "/" ? "" : asUrl.pathname.replace(/\/$/, "");
  const as =
    (await getJson(`${asUrl.origin}/.well-known/oauth-authorization-server${suffix}`)) ??
    (await getJson(`${asUrl.origin}/.well-known/oauth-authorization-server`)) ??
    (await getJson(`${asUrl.origin}/.well-known/openid-configuration${suffix}`));
  if (!as?.authorization_endpoint || !as?.token_endpoint) {
    throw new Error("Este servidor no publica cómo conectarse con login (OAuth). Usá un token en su lugar.");
  }
  if (!as.registration_endpoint) {
    throw new Error("Este servidor no permite registrar clientes automáticamente. Usá un token en su lugar.");
  }
  return {
    resource: resourceMeta?.resource ?? mcpUrl,
    authorizationEndpoint: as.authorization_endpoint,
    tokenEndpoint: as.token_endpoint,
    registrationEndpoint: as.registration_endpoint,
    scope: scope ?? ((resourceMeta?.scopes_supported ?? []).join(" ") || null),
  };
}

/**
 * Paso 1 del login: registra el cliente y arma la URL de autorización.
 * Guarda lo necesario para completar el canje en .opensoma/oauth/pending/<state>.json.
 */
export async function startAuthorization({ projectRoot, name, url, redirectUri, external = false }) {
  const own = ownClientFor(url);
  if (own) return startOwnClient({ projectRoot, name, url, own, external });
  const meta = await discover(url);
  const reg = await fetch(meta.registrationEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      client_name: CLIENT_NAME,
      redirect_uris: [redirectUri],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      ...(meta.scope ? { scope: meta.scope } : {}),
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!reg.ok) throw new Error(`No se pudo registrar opensoma en el servidor (HTTP ${reg.status})`);
  const client = await reg.json();

  const verifier = b64url(randomBytes(32));
  const challenge = b64url(createHash("sha256").update(verifier).digest());
  const state = b64url(randomBytes(16));
  const authUrl = new URL(meta.authorizationEndpoint);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("client_id", client.client_id);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("code_challenge", challenge);
  authUrl.searchParams.set("code_challenge_method", "S256");
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("resource", meta.resource);
  if (meta.scope) authUrl.searchParams.set("scope", meta.scope);

  writePrivate(join(oauthDir(projectRoot), "pending", `${state}.json`), {
    name,
    url,
    redirectUri,
    verifier,
    clientId: client.client_id,
    clientSecret: client.client_secret ?? null,
    tokenEndpoint: meta.tokenEndpoint,
    resource: meta.resource,
    // El login se abrió en el navegador del sistema (desde Studio): la vuelta no puede volver a la ventana de Studio
    external: Boolean(external),
    createdAt: Date.now(),
  });
  return { authorizeUrl: authUrl.toString(), state, redirectUri, loopback: false };
}

/** Paso 1 con cliente propio (Google): sin registro; la vuelta es la fija del proveedor. */
function startOwnClient({ projectRoot, name, url, own, external }) {
  const missing = [own.clientIdVar, own.clientSecretVar].filter((v) => !secretValue(projectRoot, v));
  if (missing.length) throw new Error(`Para conectar ${own.title} primero cargá ${missing.join(" y ")} (los datos de tu cliente OAuth de ${own.title}).`);
  const clientId = secretValue(projectRoot, own.clientIdVar);
  const verifier = b64url(randomBytes(32));
  const challenge = b64url(createHash("sha256").update(verifier).digest());
  const state = b64url(randomBytes(16));
  const authUrl = new URL(own.authorizationEndpoint);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", own.redirectUri);
  authUrl.searchParams.set("code_challenge", challenge);
  authUrl.searchParams.set("code_challenge_method", "S256");
  authUrl.searchParams.set("state", state);
  if (own.scope.length) authUrl.searchParams.set("scope", own.scope.join(" "));
  for (const [k, v] of Object.entries(own.extraParams ?? {})) authUrl.searchParams.set(k, v);
  writePrivate(join(oauthDir(projectRoot), "pending", `${state}.json`), {
    name,
    url,
    redirectUri: own.redirectUri,
    verifier,
    clientId,
    // El secreto no se copia: se lee de Claves al canjear y al renovar
    clientSecretVar: own.clientSecretVar,
    tokenEndpoint: own.tokenEndpoint,
    resource: null,
    external: Boolean(external),
    createdAt: Date.now(),
  });
  return { authorizeUrl: authUrl.toString(), state, redirectUri: own.redirectUri, loopback: true };
}

/** Paso 2 del login: canjea el código (vuelve del navegador) y guarda los tokens. */
export async function completeAuthorization({ projectRoot, state, code }) {
  if (!/^[\w-]{10,}$/.test(state ?? "")) throw new Error("Respuesta de login inválida");
  const pendingFile = join(oauthDir(projectRoot), "pending", `${state}.json`);
  if (!existsSync(pendingFile)) throw new Error("El login expiró o ya se usó. Volvé a apretar Conectar.");
  const { data: p } = readPrivate(pendingFile);
  rmSync(pendingFile, { force: true });
  if (Date.now() - p.createdAt > 15 * 60_000) throw new Error("El login expiró. Volvé a apretar Conectar.");

  const clientSecret = p.clientSecret ?? (p.clientSecretVar ? secretValue(projectRoot, p.clientSecretVar) : null);
  const tokens = await tokenRequest(p.tokenEndpoint, {
    grant_type: "authorization_code",
    code,
    redirect_uri: p.redirectUri,
    code_verifier: p.verifier,
    client_id: p.clientId,
    resource: p.resource,
    ...(clientSecret ? { client_secret: clientSecret } : {}),
  });
  saveTokens(projectRoot, p.name, {
    url: p.url,
    clientId: p.clientId,
    clientSecret: p.clientSecret ?? null,
    clientSecretVar: p.clientSecretVar ?? null,
    tokenEndpoint: p.tokenEndpoint,
    resource: p.resource,
    ...tokens,
  });
  cleanupPending(projectRoot);
  return { name: p.name, external: Boolean(p.external) };
}

/** ¿El login de este `state` se abrió en el navegador del sistema (desde Studio)? Sin consumirlo. */
export function isExternalLogin(projectRoot, state) {
  if (!/^[\w-]{10,}$/.test(state ?? "")) return false;
  try {
    return Boolean(JSON.parse(readFileSync(join(oauthDir(projectRoot), "pending", `${state}.json`), "utf8")).external);
  } catch {
    return false;
  }
}

async function tokenRequest(endpoint, params) {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams(Object.entries(params).filter(([, v]) => v != null)).toString(),
    signal: AbortSignal.timeout(15_000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) {
    throw new Error(`El servidor no entregó el acceso (${body.error_description ?? body.error ?? `HTTP ${res.status}`})`);
  }
  return {
    accessToken: body.access_token,
    refreshToken: body.refresh_token ?? null,
    expiresAt: body.expires_in ? Date.now() + Number(body.expires_in) * 1000 : null,
  };
}

function saveTokens(projectRoot, name, data) {
  writePrivate(tokenFile(projectRoot, name), { ...data, updatedAt: new Date().toISOString() });
}

function cleanupPending(projectRoot) {
  const dir = join(oauthDir(projectRoot), "pending");
  if (!existsSync(dir)) return;
  for (const f of readdirSync(dir)) {
    try {
      const p = JSON.parse(readFileSync(join(dir, f), "utf8"));
      if (Date.now() - p.createdAt > 15 * 60_000) rmSync(join(dir, f), { force: true });
    } catch {
      rmSync(join(dir, f), { force: true });
    }
  }
}

/** ¿Está conectada? (sin renovar). */
export function oauthStatus(projectRoot, name) {
  const f = tokenFile(projectRoot, name);
  if (!existsSync(f)) return { connected: false };
  // Sin descifrar nada: lo que hace falta para mostrarla está a la vista (un archivo de antes trae el token mismo)
  const t = JSON.parse(readFileSync(f, "utf8"));
  return { connected: true, expiresAt: t.expiresAt, renewable: Boolean(t.renewable ?? t.refreshToken), updatedAt: t.updatedAt };
}

/**
 * Access token vigente; lo renueva si vence en menos de 5 minutos.
 * Lanza un error en castellano si no está conectada o si hay que volver a loguearse.
 */
export async function getAccessToken(projectRoot, name) {
  const f = tokenFile(projectRoot, name);
  if (!existsSync(f)) throw new Error(`${name} no está conectado. Conectalo en opensoma Studio → Configuración → Integraciones.`);
  const { data: t, plain } = readPrivate(f);
  // Un archivo de antes, en texto plano: queda cifrado ahora (sin cambiar cuándo se actualizó)
  if (plain) writePrivate(f, t);
  if (!t.expiresAt || t.expiresAt - Date.now() > 5 * 60_000) return t.accessToken;
  if (!t.refreshToken) throw new Error(`El acceso a ${name} venció. Volvé a conectarlo en Integraciones.`);
  try {
    const clientSecret = t.clientSecret ?? (t.clientSecretVar ? secretValue(projectRoot, t.clientSecretVar) : null);
    const fresh = await tokenRequest(t.tokenEndpoint, {
      grant_type: "refresh_token",
      refresh_token: t.refreshToken,
      client_id: t.clientId,
      resource: t.resource,
      ...(clientSecret ? { client_secret: clientSecret } : {}),
    });
    saveTokens(projectRoot, name, { ...t, ...fresh, refreshToken: fresh.refreshToken ?? t.refreshToken });
    return fresh.accessToken;
  } catch (err) {
    throw new Error(`No se pudo renovar el acceso a ${name}: ${err.message}. Volvé a conectarlo en Integraciones.`);
  }
}

export function disconnect(projectRoot, name) {
  rmSync(tokenFile(projectRoot, name), { force: true });
}

/**
 * Login con el navegador: levanta un callback local,
 * abre el navegador y espera a que el usuario autorice.
 */
export async function connectInteractive({ projectRoot, name, url, openUrl, timeoutMs = 5 * 60_000 }) {
  const server = createServer();
  const own = ownClientFor(url);
  await listen(server, own ? Number(new URL(own.redirectUri).port) : 0);
  const port = server.address().port;
  const redirectUri = `http://127.0.0.1:${port}/callback`;
  try {
    const { authorizeUrl } = await startAuthorization({ projectRoot, name, url, redirectUri });
    const done = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("No se completó el login a tiempo (5 min)")), timeoutMs);
      server.on("request", async (req, res) => {
        const u = new URL(req.url, redirectUri);
        if (u.pathname !== "/callback") return res.writeHead(404).end();
        const error = u.searchParams.get("error");
        try {
          if (error) throw new Error(u.searchParams.get("error_description") ?? error);
          await completeAuthorization({ projectRoot, state: u.searchParams.get("state"), code: u.searchParams.get("code") });
          res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(page(`${name} conectado. Ya podés cerrar esta pestaña.`));
          clearTimeout(timer);
          resolve();
        } catch (err) {
          res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" }).end(page(`No se pudo conectar: ${escapeHtml(err.message)}`));
          clearTimeout(timer);
          reject(err);
        }
      });
    });
    openUrl(authorizeUrl);
    await done;
  } finally {
    server.close();
  }
}

function listen(server, port) {
  return new Promise((resolve, reject) => {
    server.once("error", (err) =>
      reject(err.code === "EADDRINUSE" ? new Error(`El puerto ${port} de la PC está ocupado (otro login a medias o un programa). Cerralo y probá de nuevo.`) : err),
    );
    server.listen(port, "127.0.0.1", resolve);
  });
}

let loopback = null;

/**
 * Vuelta fija en la PC para los clientes propios (Google): escucha en la dirección del proveedor mientras dura el
 * login (15 min), canjea el código y muestra "volvé a opensoma". El panel se entera solo (consulta el estado).
 */
export async function listenLoopback({ projectRoot, redirectUri, timeoutMs = 15 * 60_000 }) {
  if (loopback) {
    const old = loopback;
    loopback = null;
    clearTimeout(old.timer);
    await new Promise((r) => old.server.close(() => r()));
  }
  const server = createServer(async (req, res) => {
    const u = new URL(req.url, redirectUri);
    if (u.pathname !== new URL(redirectUri).pathname) return res.writeHead(404).end();
    const error = u.searchParams.get("error");
    try {
      if (error) throw new Error(u.searchParams.get("error_description") ?? error);
      const { name } = await completeAuthorization({ projectRoot, state: u.searchParams.get("state"), code: u.searchParams.get("code") });
      res
        .writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
        .end(resultPage(true, `${name} quedó conectado`, "Ya podés cerrar esta pestaña y volver a <b>opensoma</b>: la herramienta aparece conectada sola."));
    } catch (err) {
      res
        .writeHead(400, { "Content-Type": "text/html; charset=utf-8" })
        .end(resultPage(false, "No se pudo conectar", `${escapeHtml(err.message)}<br><br>Volvé a <b>opensoma</b> y apretá <b>Conectar</b> de nuevo.`));
    }
    // Un login, una vuelta: se deja de escuchar
    if (loopback?.server === server) {
      clearTimeout(loopback.timer);
      loopback = null;
    }
    setTimeout(() => server.close(), 500);
  });
  await listen(server, Number(new URL(redirectUri).port));
  const timer = setTimeout(() => {
    server.close();
    if (loopback?.server === server) loopback = null;
  }, timeoutMs);
  timer.unref?.();
  loopback = { server, timer };
}

function resultPage(ok, title, html) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>opensoma · ${escapeHtml(title)}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#000;color:#e8eaed;font:16px/1.5 system-ui,sans-serif}main{max-width:440px;padding:32px;text-align:center}.i{font-size:44px;color:${ok ? "#3d9a68" : "#d16560"}}h1{font-size:22px;margin:8px 0}p{color:#a0a8b0}</style>
</head><body><main><div class="i">${ok ? "&#10003;" : "&#10007;"}</div><h1>${escapeHtml(title)}</h1><p>${html}</p></main>${ok ? "<script>setTimeout(function(){window.close()},4000)</script>" : ""}</body></html>`;
}

function page(text) {
  return `<!doctype html><meta charset="utf-8"><title>opensoma</title><body style="font:16px system-ui;padding:40px;background:#14181c;color:#e8eaed"><p>${text}</p></body>`;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
}
