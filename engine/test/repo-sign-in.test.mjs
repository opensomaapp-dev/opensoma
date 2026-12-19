// Iniciar sesión con el navegador para entrar a un repositorio de opensoma (`repos/sign-in.mjs`), contra un servidor
// de mentira que contesta como GitHub y como GitLab: pedir el código, esperar la confirmación, guardar la sesión,
// renovarla y darla por vencida cuando el servidor ya no la renueva.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { accountsInfo, gitAuthEnv, readAccount, saveAccount } from "../src/repos/credentials.mjs";
import { NeedsAppError, appFor, cancelSignIn, hasPendingSignIn, refreshAccount, registerApp, saveApp, signInStatus, signOut, startSignIn, waitSignIn } from "../src/repos/sign-in.mjs";
import { repoIdOf } from "../src/repos/opensoma-repos.mjs";
import { isInvite, makeInvite, openInvite } from "../src/repos/invite.mjs";
import { mkdirSync, writeFileSync } from "node:fs";

const HOME = process.env.OPENSOMA_HOME || join(tmpdir(), `opensoma-test-${process.pid}`);
const clean = () => rmSync(HOME, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
const noWait = async () => {};

/**
 * Un servidor que contesta como GitHub (`/login/…`, `/api/v3/user`) y como GitLab (`/oauth/…`, `/api/v4/user`).
 * `answers`: lo que va contestando a cada pregunta por el acceso, en orden.
 */
async function fakeServer(answers) {
  const seen = [];
  let n = 0;
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      const params = Object.fromEntries(new URLSearchParams(body));
      seen.push({ path: req.url, params, auth: req.headers.authorization ?? null });
      const json = (data, status = 200) => (res.writeHead(status, { "Content-Type": "application/json" }), res.end(JSON.stringify(data)));
      const origin = `http://${req.headers.host}`;
      if (req.url === "/login/device/code") return json({ device_code: "dispositivo-github", user_code: "WDJB-MJHT", verification_uri: `${origin}/login/device`, expires_in: 900, interval: 5 });
      if (req.url === "/oauth/authorize_device") return json({ device_code: "dispositivo-gitlab", user_code: "0A44L90H", verification_uri: `${origin}/oauth/device`, verification_uri_complete: `${origin}/oauth/device?user_code=0A44L90H`, expires_in: 300, interval: 5 });
      if (req.url === "/login/oauth/access_token" || req.url === "/oauth/token") return json(answers[Math.min(n++, answers.length - 1)]);
      if (req.url === "/api/v3/user") return json({ login: "ana-github" });
      if (req.url === "/api/v4/user") return json({ username: "ana-gitlab" });
      json({ error: "no existe" }, 404);
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { base, url: `${base}/empresa/opensoma.git`, seen, close: () => new Promise((r) => server.close(r)) };
}

test("sin la aplicación registrada en ese servidor no se puede empezar: se pide su identificador", async () => {
  try {
    assert.equal(appFor("https://git.empresa.test/equipo/opensoma.git"), null);
    await assert.rejects(startSignIn("https://git.empresa.test/equipo/opensoma.git"), NeedsAppError);
    assert.equal(signInStatus("https://git.empresa.test/equipo/opensoma.git").needsApp, true);
    assert.equal(signInStatus("git@git.empresa.test:equipo/opensoma.git").https, false);
    await assert.rejects(startSignIn("git@git.empresa.test:equipo/opensoma.git"), /solo a direcciones https/);
    assert.throws(() => saveApp("https://git.empresa.test/x.git", "bitbucket", "Iv23liABCDEFGH"), /GitHub o GitLab/);
    assert.throws(() => saveApp("https://git.empresa.test/x.git", "github", "con espacios"), /no parece válido/);
    // Cargado el registro propio, ya se puede
    saveApp("https://git.empresa.test/equipo/opensoma.git", "gitlab", "0123456789abcdef0123");
    assert.deepEqual([signInStatus("https://git.empresa.test/otro/repo.git").needsApp, signInStatus("https://git.empresa.test/otro/repo.git").providerName], [false, "GitLab"]);
  } finally {
    clean();
  }
});

/** Un servidor que contesta solo como uno de los dos (el otro camino no existe, como en uno de verdad). */
async function onlyServer(path, answer) {
  const server = createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      if (req.url !== path) return res.writeHead(404, { "Content-Type": "text/html" }), res.end("<html>Not Found</html>");
      res.writeHead(answer.error ? 401 : 200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(answer));
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { url: `${base}/empresa/opensoma.git`, close: () => new Promise((r) => server.close(r)) };
}

test("el registro de un servidor propio: opensoma averigua solo si es GitHub o GitLab, y comprueba el identificador", async () => {
  const code = { device_code: "d", user_code: "ABCD-1234", verification_uri: "http://x/", expires_in: 300, interval: 5 };
  const gitlab = await onlyServer("/oauth/authorize_device", code);
  const github = await onlyServer("/login/device/code", code);
  const refuses = await onlyServer("/oauth/authorize_device", { error: "invalid_client", error_description: "Client authentication failed" });
  const other = await onlyServer("/nada", code);
  const unticked = await onlyServer("/oauth/authorize_device", { error: "access_denied", error_description: "The resource owner or authorization server denied the request." });
  try {
    assert.equal((await registerApp(gitlab.url, "0123456789abcdef0123456789abcdef")).provider, "gitlab");
    assert.equal((await registerApp(github.url, "Iv23liClienteDePrueba")).provider, "github");
    assert.equal(signInStatus(gitlab.url).providerName, "GitLab");
    // El servidor es GitLab pero no reconoce el identificador: se dice eso, y no queda guardado
    await assert.rejects(registerApp(refuses.url, "0123456789abcdef0123456789abcdef"), /no reconoce ese identificador/);
    assert.equal(appFor(refuses.url), null);
    await assert.rejects(registerApp(other.url, "0123456789abcdef0123456789abcdef"), /no contestó como un GitHub ni como un GitLab/);
    await assert.rejects(registerApp("http://127.0.0.1:1/empresa/opensoma.git", "0123456789abcdef0123456789abcdef"), /No se pudo llegar/);
    await assert.rejects(registerApp(gitlab.url, "con espacios"), /no parece válido/);
    // Pegaron la clave secreta de la aplicación en vez del identificador: se dice eso, y no sale de la PC
    await assert.rejects(registerApp(gitlab.url, "gloas-0123456789abcdef0123456789abcdef"), /clave secreta de la aplicación/);
    // Un GitLab que reconoce la aplicación pero no la tiene habilitada para esto (lo que contesta uno de verdad): queda
    // registrado como GitLab, y al iniciar sesión se dice qué casilla falta
    assert.equal((await registerApp(unticked.url, "0123456789abcdef0123456789abcdef")).provider, "gitlab");
    await assert.rejects(startSignIn(unticked.url), /Device authorization grant/);
    // Un registro que quedó con el tipo equivocado (un GitLab anotado como GitHub) se arregla solo al iniciar sesión
    saveApp(gitlab.url, "github", "0123456789abcdef0123456789abcdef");
    const started = await startSignIn(gitlab.url).catch((err) => err);
    assert.match(String(started.message), /no es suya/, "llegó a pedirle el código como GitLab (la página de mentira es de otro servidor)");
    assert.equal(appFor(gitlab.url).provider, "gitlab");
    cancelSignIn();
  } finally {
    await Promise.all([gitlab, github, refuses, other, unticked].map((s) => s.close()));
    clean();
  }
});

test("GitHub: pide el código, espera a que la persona confirme y guarda la sesión cifrada, lista para git", async () => {
  const s = await fakeServer([
    { error: "authorization_pending" },
    { error: "slow_down", interval: 10 },
    { access_token: "ghu_acceso-uno", expires_in: 28800, refresh_token: "ghr_renovar-uno", refresh_token_expires_in: 15897600, token_type: "bearer", scope: "" },
  ]);
  try {
    saveApp(s.url, "github", "Iv23liClienteDePrueba");
    const started = await startSignIn(s.url);
    assert.deepEqual([started.providerName, started.userCode, started.verificationUri], ["GitHub", "WDJB-MJHT", `${s.base}/login/device`]);
    assert.equal(s.seen[0].params.client_id, "Iv23liClienteDePrueba");
    assert.ok(!readFileSync(join(HOME, "repositorios-sesion.json"), "utf8").includes("dispositivo-github"), "el código de espera no queda a la vista");

    const waits = [];
    const done = await waitSignIn(s.url, { sleep: async (ms) => void waits.push(ms) });
    assert.deepEqual(done, { ok: true, user: "ana-github" });
    assert.deepEqual(waits, [5000, 5000, 10000], "respeta el ritmo que pide el servidor");
    const poll = s.seen.find((r) => r.path === "/login/oauth/access_token");
    assert.deepEqual(poll.params, { client_id: "Iv23liClienteDePrueba", device_code: "dispositivo-github", grant_type: "urn:ietf:params:oauth:grant-type:device_code" });
    assert.equal(s.seen.find((r) => r.path === "/api/v3/user").auth, "Bearer ghu_acceso-uno");
    assert.equal(hasPendingSignIn(), false);

    // Quedó como la cuenta de ese repositorio: nada a la vista, y a git le llega con el usuario que pide GitHub
    const id = repoIdOf(s.url);
    const file = readFileSync(join(HOME, "repositorios-claves.json"), "utf8");
    assert.ok(!file.includes("ghu_") && !file.includes("ghr_"));
    assert.deepEqual([accountsInfo()[id].user, accountsInfo()[id].provider, accountsInfo()[id].invalid], ["ana-github", "github", false]);
    const env = gitAuthEnv({});
    assert.deepEqual([env.OPENSOMA_GIT_U0, env.OPENSOMA_GIT_P0], ["x-access-token", "ghu_acceso-uno"]);
    assert.equal(signInStatus(s.url).account.user, "ana-github");

    // Cerrar sesión borra el acceso de esta PC
    assert.equal(signOut(s.url), true);
    assert.deepEqual(gitAuthEnv({}), {});
  } finally {
    await s.close();
    clean();
  }
});

test("GitLab: lo mismo con sus direcciones, sus permisos y su usuario para git", async () => {
  const s = await fakeServer([{ access_token: "acceso-gitlab", token_type: "Bearer", expires_in: 7200, refresh_token: "renovar-gitlab", scope: "read_user write_repository", created_at: 1 }]);
  try {
    saveApp(s.url, "gitlab", "0123456789abcdef0123456789abcdef");
    const started = await startSignIn(s.url);
    assert.deepEqual([started.providerName, started.verificationUri], ["GitLab", `${s.base}/oauth/device?user_code=0A44L90H`]);
    assert.equal(s.seen[0].params.scope, "read_user write_repository");
    assert.deepEqual(await waitSignIn(s.url, { sleep: noWait }), { ok: true, user: "ana-gitlab" });
    const env = gitAuthEnv({});
    assert.deepEqual([env.OPENSOMA_GIT_U0, env.OPENSOMA_GIT_P0], ["oauth2", "acceso-gitlab"]);
  } finally {
    await s.close();
    clean();
  }
});

test("si la persona lo rechaza, se vence el código o cancela, no queda ninguna sesión", async () => {
  for (const [answer, reason] of [[{ error: "access_denied" }, "rechazado"], [{ error: "expired_token" }, "vencio"]]) {
    const s = await fakeServer([answer]);
    try {
      saveApp(s.url, "github", "Iv23liClienteDePrueba");
      await startSignIn(s.url);
      assert.deepEqual(await waitSignIn(s.url, { sleep: noWait }), { ok: false, reason });
      assert.deepEqual(accountsInfo(), {});
      assert.equal(hasPendingSignIn(), false);
    } finally {
      await s.close();
      clean();
    }
  }
  const s = await fakeServer([{ error: "authorization_pending" }]);
  try {
    saveApp(s.url, "github", "Iv23liClienteDePrueba");
    await startSignIn(s.url);
    // Cancela mientras se espera
    assert.deepEqual(await waitSignIn(s.url, { sleep: async () => void cancelSignIn() }), { ok: false, reason: "cancelado" });
    // Y un problema de la aplicación se explica
    await startSignIn(s.url);
  } finally {
    await s.close();
    clean();
  }
  const bad = await fakeServer([{ error: "device_flow_disabled" }]);
  try {
    saveApp(bad.url, "github", "Iv23liClienteDePrueba");
    await startSignIn(bad.url);
    await assert.rejects(waitSignIn(bad.url, { sleep: noWait }), /Enable Device Flow/);
  } finally {
    await bad.close();
    clean();
  }
});

test("la sesión se renueva cuando está por vencer (también lo que sirve para renovar), y si el servidor ya no la renueva queda vencida", async () => {
  const s = await fakeServer([
    { access_token: "ghu_acceso-uno", expires_in: 28800, refresh_token: "ghr_renovar-uno" },
    { access_token: "ghu_acceso-dos", expires_in: 28800, refresh_token: "ghr_renovar-dos" },
    { error: "bad_refresh_token", error_description: "The refresh token passed is incorrect or expired." },
  ]);
  try {
    saveApp(s.url, "github", "Iv23liClienteDePrueba");
    await startSignIn(s.url);
    await waitSignIn(s.url, { sleep: noWait });
    const id = repoIdOf(s.url);
    const hours = (h) => Date.now() + h * 3600_000;

    assert.equal(await refreshAccount(id), "vigente", "con horas por delante no se toca");
    assert.equal(await refreshAccount(id, { now: hours(7.99) }), "renovada");
    const sent = s.seen.at(-1).params;
    assert.deepEqual(sent, { client_id: "Iv23liClienteDePrueba", grant_type: "refresh_token", refresh_token: "ghr_renovar-uno" });
    assert.deepEqual([readAccount(id).secret, readAccount(id).refresh, readAccount(id).user], ["ghu_acceso-dos", "ghr_renovar-dos", "ana-github"]);

    // La revocaron (o pasaron los meses): el servidor dice que no
    assert.equal(await refreshAccount(id, { now: hours(16) }), "vencida");
    assert.equal(s.seen.at(-1).params.refresh_token, "ghr_renovar-dos");
    assert.equal(accountsInfo()[id].invalid, true);
    assert.deepEqual(gitAuthEnv({}), {}, "un acceso vencido no se le pasa a git");
    assert.equal(signInStatus(s.url).account.invalid, true);
    assert.equal(await refreshAccount(id, { now: hours(17) }), "vencida", "no vuelve a preguntar");

    // Al iniciar sesión de nuevo vuelve a valer
    await s.close();
    const again = await fakeServer([{ access_token: "ghu_acceso-tres", expires_in: 28800, refresh_token: "ghr_renovar-tres" }]);
    try {
      saveApp(again.url, "github", "Iv23liClienteDePrueba");
      await startSignIn(again.url);
      await waitSignIn(again.url, { sleep: noWait });
      assert.equal(accountsInfo()[repoIdOf(again.url)].invalid, false);
    } finally {
      await again.close();
    }
  } finally {
    await s.close().catch(() => {});
    clean();
  }
});

test("sin red al renovar, la sesión no se da por perdida", async () => {
  const s = await fakeServer([{ access_token: "ghu_acceso-uno", expires_in: 28800, refresh_token: "ghr_renovar-uno" }]);
  let id;
  try {
    saveApp(s.url, "github", "Iv23liClienteDePrueba");
    await startSignIn(s.url);
    await waitSignIn(s.url, { sleep: noWait });
    id = repoIdOf(s.url);
  } finally {
    await s.close();
  }
  try {
    // El servidor ya no está
    assert.equal(await refreshAccount(id, { now: Date.now() + 8 * 3600_000 }), "sin-red");
    assert.equal(accountsInfo()[id].invalid, false);
    assert.equal(existsSync(join(HOME, "repositorios-claves.lock")), false, "el candado no queda puesto");
  } finally {
    clean();
  }
});

test("al usarla git, una sesión por vencer se renueva sola antes de dársela", async () => {
  // El servidor va en otro proceso: armar el entorno de git no espera a nadie de este
  const code = `
    const { createServer } = require("node:http");
    const server = createServer((req, res) => {
      req.resume().on("end", () => (res.writeHead(200, { "Content-Type": "application/json" }), res.end(JSON.stringify({ access_token: "ghu_acceso-nuevo", expires_in: 28800, refresh_token: "ghr_renovar-nuevo" }))));
    });
    server.listen(0, "127.0.0.1", () => console.log(server.address().port));
  `;
  const server = spawn(process.execPath, ["-e", code], { stdio: ["ignore", "pipe", "inherit"], windowsHide: true });
  const before = process.env.OPENSOMA_HOME;
  // El proceso que renueva tiene que mirar la misma carpeta de pruebas que este
  process.env.OPENSOMA_HOME = HOME;
  try {
    const port = await new Promise((done) => server.stdout.once("data", (d) => done(String(d).trim())));
    const url = `http://127.0.0.1:${port}/empresa/opensoma.git`;
    const id = repoIdOf(url);
    const oauth = { provider: "github", base: `http://127.0.0.1:${port}`, clientId: "Iv23liClienteDePrueba", gitUser: "x-access-token" };
    // Le quedan dos minutos
    saveAccount(id, url, "ana-github", "ghu_acceso-viejo", { refresh: "ghr_renovar-viejo", expiresAt: new Date(Date.now() + 120_000).toISOString(), oauth });
    assert.equal(gitAuthEnv({}).OPENSOMA_GIT_P0, "ghu_acceso-nuevo");
    assert.deepEqual([readAccount(id).refresh, readAccount(id).user], ["ghr_renovar-nuevo", "ana-github"]);
  } finally {
    server.kill();
    if (before === undefined) delete process.env.OPENSOMA_HOME;
    else process.env.OPENSOMA_HOME = before;
    clean();
  }
});

test("la invitación lleva la dirección, el nombre y el registro del servidor, sin ninguna clave; la otra PC la abre y queda lista", async () => {
  const url = "https://git.empresa.test/equipo/opensoma.git";
  try {
    // La PC que invita: tiene el repositorio conectado, el registro de su servidor y una sesión iniciada
    saveApp(url, "gitlab", "0123456789abcdef0123");
    const id = repoIdOf(url);
    mkdirSync(HOME, { recursive: true });
    writeFileSync(join(HOME, "repositorios.json"), JSON.stringify({ repos: [{ id, name: "Área de pagos", url, where: "git.empresa.test/equipo/opensoma", visibility: "private" }] }));
    saveAccount(id, url, "ana", "acceso-secreto", { refresh: "renovar-secreto", expiresAt: new Date(Date.now() + 3600_000).toISOString(), oauth: { provider: "gitlab", base: "https://git.empresa.test", clientId: "0123456789abcdef0123", gitUser: "oauth2" } });
    const code = makeInvite(id);
    assert.ok(isInvite(code) && !isInvite(url));
    const inside = Buffer.from(code.slice("opensoma:".length), "base64url").toString("utf8");
    assert.deepEqual(JSON.parse(inside), { v: 1, url, name: "Área de pagos", provider: "gitlab", clientId: "0123456789abcdef0123" });
    assert.ok(!inside.includes("secreto") && !inside.includes("ana"), "ni la sesión ni el usuario viajan");
    assert.throws(() => makeInvite("000000000000"), /no está conectado/);

    // La PC que la recibe: no tiene nada
    clean();
    assert.equal(signInStatus(url).needsApp, true);
    assert.deepEqual(openInvite(`  ${code}\n`), { url, name: "Área de pagos" });
    assert.deepEqual([signInStatus(url).needsApp, signInStatus(url).providerName, signInStatus(url).account], [false, "GitLab", null]);
    // Pegada sin el «opensoma:» del principio (pasa al copiarla de un chat) se lee igual; una dirección no se confunde
    const bare = code.slice("opensoma:".length);
    assert.deepEqual([isInvite(bare), isInvite(url), isInvite("git@git.empresa.test:equipo/opensoma.git")], [true, false, false]);
    assert.deepEqual(openInvite(bare), { url, name: "Área de pagos" });

    // Lo que no es una invitación entera, o trae algo que no va, se rechaza
    assert.throws(() => openInvite(code.slice(0, 30)), /no se pudo leer/);
    assert.throws(() => openInvite("opensoma:" + Buffer.from(JSON.stringify({ v: 1, url: "https://ana:clave@git.empresa.test/x.git" })).toString("base64url")), /trae una clave/);
    assert.throws(() => openInvite("opensoma:" + Buffer.from(JSON.stringify({ v: 1, url, provider: "otro", clientId: "0123456789abcdef" })).toString("base64url")), /GitHub o GitLab/);
  } finally {
    clean();
  }
});
