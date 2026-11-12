import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  completeAuthorization,
  getAccessToken,
  isExternalLogin,
  listenLoopback,
  OWN_CLIENTS,
  oauthEnvVar,
  oauthStatus,
  startAuthorization,
  withOAuthHeader,
} from "../src/lib/mcp-oauth.mjs";

/** Servidor MCP + servidor de autorización simulados (como Notion/Linear). */
async function fakeProvider() {
  const state = { clients: new Map(), codes: new Map(), issued: 0 };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, base);
    const body = await new Promise((r) => {
      let b = "";
      req.on("data", (d) => (b += d));
      req.on("end", () => r(b));
    });
    const json = (code, obj, headers = {}) => res.writeHead(code, { "Content-Type": "application/json", ...headers }).end(JSON.stringify(obj));
    if (url.pathname === "/mcp") {
      return json(401, { error: "invalid_token" }, { "WWW-Authenticate": `Bearer realm="OAuth", resource_metadata="${base}/.well-known/oauth-protected-resource/mcp"` });
    }
    if (url.pathname === "/.well-known/oauth-protected-resource/mcp") {
      return json(200, { resource: `${base}/mcp`, authorization_servers: [base], scopes_supported: ["default"] });
    }
    if (url.pathname === "/.well-known/oauth-authorization-server") {
      return json(200, {
        issuer: base,
        authorization_endpoint: `${base}/authorize`,
        token_endpoint: `${base}/token`,
        registration_endpoint: `${base}/register`,
      });
    }
    if (url.pathname === "/register") {
      const reg = JSON.parse(body);
      const id = `cli_${state.clients.size + 1}`;
      state.clients.set(id, reg.redirect_uris);
      return json(201, { client_id: id });
    }
    if (url.pathname === "/authorize") {
      // El usuario "autoriza": se redirige al callback con un código atado al PKCE
      const code = `code_${Math.random().toString(36).slice(2)}`;
      state.codes.set(code, {
        challenge: url.searchParams.get("code_challenge"),
        clientId: url.searchParams.get("client_id"),
        resource: url.searchParams.get("resource"),
      });
      const back = new URL(url.searchParams.get("redirect_uri"));
      back.searchParams.set("code", code);
      back.searchParams.set("state", url.searchParams.get("state"));
      return res.writeHead(302, { Location: back.toString() }).end();
    }
    if (url.pathname === "/token") {
      const p = new URLSearchParams(body);
      if (p.get("grant_type") === "authorization_code") {
        const c = state.codes.get(p.get("code"));
        const challenge = createHash("sha256").update(p.get("code_verifier")).digest("base64url");
        if (!c || c.challenge !== challenge || c.clientId !== p.get("client_id")) return json(400, { error: "invalid_grant" });
        // Cliente propio (como Google): exige el secreto
        if (p.get("client_id") === "cliente-google" && p.get("client_secret") !== "secreto-google") return json(401, { error: "invalid_client" });
        state.issued += 1;
        return json(200, { access_token: `at_${state.issued}`, refresh_token: "rt_1", expires_in: 3600 });
      }
      if (p.get("grant_type") === "refresh_token" && p.get("refresh_token") === "rt_1") {
        if (p.get("client_id") === "cliente-google" && p.get("client_secret") !== "secreto-google") return json(401, { error: "invalid_client" });
        state.issued += 1;
        return json(200, { access_token: `at_${state.issued}`, expires_in: 3600 });
      }
      return json(400, { error: "invalid_grant" });
    }
    res.writeHead(404).end();
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { base, server, state };
}

test("login OAuth completo: registro, PKCE, canje y renovación automática", async () => {
  const provider = await fakeProvider();
  const root = mkdtempSync(join(tmpdir(), "osm-oauth-"));
  try {
    const redirectUri = "http://127.0.0.1:3456/api/tools/oauth/callback";
    const { authorizeUrl } = await startAuthorization({ projectRoot: root, name: "notion", url: `${provider.base}/mcp`, redirectUri });
    const au = new URL(authorizeUrl);
    assert.equal(au.searchParams.get("code_challenge_method"), "S256");
    assert.equal(au.searchParams.get("resource"), `${provider.base}/mcp`);

    // "Navegador": seguir la autorización y leer el código del callback
    const res = await fetch(authorizeUrl, { redirect: "manual" });
    const back = new URL(res.headers.get("location"));
    assert.equal(`${back.origin}${back.pathname}`, redirectUri);
    await completeAuthorization({ projectRoot: root, state: back.searchParams.get("state"), code: back.searchParams.get("code") });

    assert.equal(oauthStatus(root, "notion").connected, true);
    assert.equal(await getAccessToken(root, "notion"), "at_1");

    // Vence en 1 minuto → se renueva solo con el refresh token
    const f = join(root, ".opensoma", "oauth", "notion.json");
    const t = JSON.parse(readFileSync(f, "utf8"));
    writeFileSync(f, JSON.stringify({ ...t, expiresAt: Date.now() + 60_000 }));
    assert.equal(await getAccessToken(root, "notion"), "at_2");
    assert.equal(JSON.parse(readFileSync(f, "utf8")).refreshToken, "rt_1", "conserva el refresh token");

    // Un código no se puede reusar
    await assert.rejects(
      completeAuthorization({ projectRoot: root, state: back.searchParams.get("state"), code: back.searchParams.get("code") }),
      /expiró o ya se usó/,
    );
  } finally {
    provider.server.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test("login abierto desde Studio (navegador del sistema): la vuelta lo sabe", async () => {
  const provider = await fakeProvider();
  const root = mkdtempSync(join(tmpdir(), "osm-oauth-"));
  try {
    const redirectUri = "http://127.0.0.1:3456/api/tools/oauth/callback";
    const { state } = await startAuthorization({ projectRoot: root, name: "notion", url: `${provider.base}/mcp`, redirectUri, external: true });
    assert.equal(isExternalLogin(root, state), true);
    const other = await startAuthorization({ projectRoot: root, name: "notion", url: `${provider.base}/mcp`, redirectUri });
    assert.equal(isExternalLogin(root, other.state), false);
    assert.equal(isExternalLogin(root, "../../etc"), false);
  } finally {
    provider.server.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test("Google (cliente propio): sin registro, vuelta fija en la PC, el secreto se lee de Claves", async () => {
  const provider = await fakeProvider();
  const root = mkdtempSync(join(tmpdir(), "osm-oauth-"));
  const google = { ...OWN_CLIENTS.google };
  const free = createServer();
  await new Promise((r) => free.listen(0, "127.0.0.1", r));
  const port = free.address().port;
  await new Promise((r) => free.close(r));
  Object.assign(OWN_CLIENTS.google, {
    authorizationEndpoint: `${provider.base}/authorize`,
    tokenEndpoint: `${provider.base}/token`,
    redirectUri: `http://127.0.0.1:${port}/callback`,
  });
  try {
    const url = "https://gmailmcp.googleapis.com/mcp/v1";
    delete process.env.GOOGLE_OAUTH_CLIENT_ID;
    delete process.env.GOOGLE_OAUTH_CLIENT_SECRET;
    await assert.rejects(startAuthorization({ projectRoot: root, name: "gmail", url, redirectUri: "x" }), /GOOGLE_OAUTH_CLIENT_ID/);

    process.env.GOOGLE_OAUTH_CLIENT_ID = "cliente-google";
    process.env.GOOGLE_OAUTH_CLIENT_SECRET = "secreto-google";
    const r = await startAuthorization({ projectRoot: root, name: "gmail", url, redirectUri: "ignorada" });
    assert.equal(r.loopback, true);
    const au = new URL(r.authorizeUrl);
    assert.equal(au.searchParams.get("redirect_uri"), `http://127.0.0.1:${port}/callback`);
    assert.equal(au.searchParams.get("access_type"), "offline", "pide refresh token");
    assert.match(au.searchParams.get("scope"), /gmail\.readonly.*gmail\.compose/);
    assert.equal(au.searchParams.get("resource"), null);

    await listenLoopback({ projectRoot: root, redirectUri: r.redirectUri });
    const res = await fetch(r.authorizeUrl, { redirect: "manual" });
    const page = await fetch(res.headers.get("location"));
    assert.equal(page.status, 200);
    assert.match(await page.text(), /gmail quedó conectado/);

    const saved = readFileSync(join(root, ".opensoma", "oauth", "gmail.json"), "utf8");
    assert.doesNotMatch(saved, /secreto-google/, "el secreto no se copia al archivo del token");
    assert.equal(await getAccessToken(root, "gmail"), "at_1");
    const f = join(root, ".opensoma", "oauth", "gmail.json");
    writeFileSync(f, JSON.stringify({ ...JSON.parse(saved), expiresAt: Date.now() + 60_000 }));
    assert.equal(await getAccessToken(root, "gmail"), "at_2", "renueva con el secreto de Claves");
  } finally {
    Object.assign(OWN_CLIENTS.google, google);
    delete process.env.GOOGLE_OAUTH_CLIENT_ID;
    delete process.env.GOOGLE_OAUTH_CLIENT_SECRET;
    provider.server.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test("sin conectar, el error explica cómo conectarlo", async () => {
  const root = mkdtempSync(join(tmpdir(), "osm-oauth-"));
  try {
    await assert.rejects(getAccessToken(root, "linear"), /linear no está conectado.*Integraciones/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("el encabezado de autorización va por variable, nunca con el valor", () => {
  const s = withOAuthHeader({ name: "notion", auth: "oauth", url: "https://mcp.notion.com/mcp", headers: {} });
  assert.deepEqual(s.headers, { Authorization: "Bearer ${OPENSOMA_OAUTH_NOTION}" });
  assert.equal(oauthEnvVar("jira-cloud"), "OPENSOMA_OAUTH_JIRA_CLOUD");
});
