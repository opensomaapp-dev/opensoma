/**
 * **Iniciar sesión con el navegador** para entrar a un repositorio de opensoma en GitHub o en GitLab (también en un
 * servidor propio de cualquiera de los dos). Igual en Windows, macOS y Linux: no depende de lo que tenga git en la PC.
 *
 * Es el «flujo de dispositivo» de OAuth (RFC 8628): opensoma le pide un código al servidor, la persona lo confirma en
 * el navegador con su cuenta, y el servidor le da a **esta PC** un acceso. No hay ningún servidor de opensoma en el
 * medio ni clave secreta de la aplicación: solo su identificador, que es público.
 *
 * - **La aplicación** (`appFor`): opensoma tiene que estar registrado en el servidor. Para github.com y gitlab.com
 *   viene con opensoma (`BUILT_IN`); para un servidor propio —o si la empresa prefiere usar su propio registro— se
 *   carga el identificador en la app y queda en `~/.opensoma/repositorios-apps.json` (no es una clave).
 *   En GitHub es una **GitHub App**: el acceso de la persona vale solo en los repositorios donde el administrador la
 *   instaló, vence a las 8 horas y se renueva. En GitLab vale para los proyectos de la persona (no deja acotarlo).
 * - **El acceso** se guarda como la cuenta del repositorio (`credentials.mjs`): cifrado, con qué renovarlo y cuándo
 *   vence. A git le llega igual que una clave de acceso.
 * - **Renovar** (`refreshAccount`): cuando falta poco para que venza. El proveedor cambia también lo que sirve para
 *   renovar, así que dos procesos no pueden hacerlo a la vez (un candado en la carpeta de opensoma).
 *
 * Va a la red: llamarlo desde un proceso aparte.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { sealItems, unsealItems } from "../lib/secrets.mjs";
import { accountsInfo, markInvalid, readAccount, removeAccount, saveAccount, scopeOf } from "./credentials.mjs";
import { repoIdOf } from "./opensoma-repos.mjs";

const home = () => process.env.OPENSOMA_HOME || (process.env.NODE_TEST_CONTEXT ? join(tmpdir(), `opensoma-test-${process.pid}`) : join(homedir(), ".opensoma"));
const appsFile = () => join(home(), "repositorios-apps.json");
const pendingFile = () => join(home(), "repositorios-sesion.json");
const lockDir = () => join(home(), "repositorios-claves.lock");

/**
 * Cómo habla cada tipo de servidor. `base`: protocolo y servidor (https://github.com).
 * `gitUser`: el usuario que espera git por https cuando la clave es un acceso de sesión.
 */
export const PROVIDERS = {
  github: {
    name: "GitHub",
    gitUser: "x-access-token",
    // Una GitHub App no usa alcances: lo que puede lo define su instalación
    scope: null,
    device: (base) => `${base}/login/device/code`,
    token: (base) => `${base}/login/oauth/access_token`,
    me: (base) => (base === "https://github.com" ? "https://api.github.com/user" : `${base}/api/v3/user`),
    login: (u) => u?.login,
  },
  gitlab: {
    name: "GitLab",
    gitUser: "oauth2",
    // Leer y escribir por git, y saber quién es (para mostrar con qué cuenta entró)
    scope: "read_user write_repository",
    device: (base) => `${base}/oauth/authorize_device`,
    token: (base) => `${base}/oauth/token`,
    me: (base) => `${base}/api/v4/user`,
    login: (u) => u?.username,
  },
};

/**
 * Las aplicaciones de opensoma registradas en los servicios públicos. El identificador es público (no es una clave).
 * Vacío: todavía no está registrada ahí, y se pide cargar uno propio.
 */
export const BUILT_IN = {
  "github.com": { provider: "github", clientId: "" },
  "gitlab.com": { provider: "gitlab", clientId: "" },
};

const CLIENT_ID = /^[\w.-]{8,200}$/;

// GitLab muestra el identificador y, al lado, la clave secreta de la aplicación (empieza con «gloas-»): es fácil copiar
// la que no es. La clave secreta no se guarda ni se manda a ningún lado: se avisa y listo
const LOOKS_SECRET = /^gloas-/i;
const NOT_THE_ID = "Eso es la clave secreta de la aplicación (el «Secret»), no el identificador: opensoma no la usa. Copiá el «Application ID», que está arriba del Secret. Y como la clave quedó a la vista, conviene renovarla en el servidor";

/** Protocolo y servidor de una dirección https, y el servidor solo. `null` si no es https. */
function serverOf(url) {
  const scope = scopeOf(url);
  const m = scope ? /^(https?:\/\/([^/]+))/.exec(scope) : null;
  return m ? { base: m[1], host: m[2] } : null;
}

/** ¿Esa página es del mismo servidor (mismo protocolo, nombre y puerto)? */
function sameServer(page, base) {
  try {
    return typeof page === "string" && new URL(page).origin === new URL(base).origin;
  } catch {
    return false;
  }
}

function readApps() {
  try {
    const d = JSON.parse(readFileSync(appsFile(), "utf8"));
    return d?.apps && typeof d.apps === "object" ? d.apps : {};
  } catch {
    return {};
  }
}

/**
 * La aplicación con la que se inicia sesión en el servidor de esa dirección: la que cargó la empresa, o la que viene
 * con opensoma. `null` si no hay ninguna.
 * @returns {{ provider: string, clientId: string, base: string, host: string, own: boolean } | null}
 */
export function appFor(url) {
  const server = serverOf(url);
  if (!server) return null;
  const own = readApps()[server.host];
  if (own && PROVIDERS[own.provider] && CLIENT_ID.test(String(own.clientId))) return { provider: own.provider, clientId: own.clientId, ...server, own: true };
  const built = BUILT_IN[server.host];
  return built?.clientId ? { ...built, ...server, own: false } : null;
}

/** Guarda el registro propio de un servidor: qué tipo de servidor es y el identificador de la aplicación. */
export function saveApp(url, provider, clientId) {
  const server = serverOf(url);
  if (!server) throw new Error("Con el navegador se entra solo a direcciones https://");
  if (!PROVIDERS[provider]) throw new Error("Elegí si el servidor es GitHub o GitLab");
  const id = String(clientId ?? "").trim();
  if (LOOKS_SECRET.test(id)) throw new Error(NOT_THE_ID);
  if (!CLIENT_ID.test(id)) throw new Error("Ese identificador de la aplicación no parece válido: es el «Client ID» (en GitLab, «Application ID») que da el servidor al registrarla");
  mkdirSync(home(), { recursive: true });
  const f = appsFile();
  writeFileSync(`${f}.tmp`, `${JSON.stringify({ apps: { ...readApps(), [server.host]: { provider, clientId: id } } }, null, 2)}\n`);
  renameSync(`${f}.tmp`, f);
  return appFor(url);
}

// ─── Hablar con el servidor ─────────────────────────────────────────────────────────────────────────────────────

/** Un pedido con los datos como formulario; la respuesta, en JSON (también cuando es un error del flujo). */
async function post(url, params) {
  const res = await fetch(url, {
    method: "POST",
    // Cada pedido con su conexión: entre uno y otro pasan segundos o minutos, y una conexión que el servidor ya cerró
    // haría fallar el pedido (y renovar no se puede repetir a ciegas: cambia lo que sirve para renovar)
    headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded", Connection: "close" },
    body: new URLSearchParams(Object.entries(params).filter(([, v]) => v !== null && v !== undefined)).toString(),
    signal: AbortSignal.timeout(20_000),
    redirect: "error",
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* no contestó JSON: no es el servidor que se esperaba */
  }
  if (!data || typeof data !== "object") throw new Error(`El servidor no contestó como se esperaba (${res.status}): revisá que la dirección y el tipo de servidor estén bien`);
  return data;
}

/** Con qué usuario quedó la sesión. */
async function whoAmI(app, token) {
  const res = await fetch(PROVIDERS[app.provider].me(app.base), { headers: { Accept: "application/json", Authorization: `Bearer ${token}`, Connection: "close" }, signal: AbortSignal.timeout(20_000), redirect: "error" });
  const login = res.ok ? PROVIDERS[app.provider].login(await res.json()) : null;
  if (typeof login !== "string" || !login) throw new Error(`Se inició sesión, pero ${PROVIDERS[app.provider].name} no dijo con qué usuario (${res.status})`);
  return login;
}

// Lo que el servidor dice cuando algo de la aplicación está mal: se le explica a la persona qué revisar
const APP_PROBLEMS = {
  device_flow_disabled: "La aplicación de opensoma no tiene habilitado iniciar sesión con un código («Enable Device Flow»): lo activa quien la registró",
  incorrect_client_credentials: "El servidor no reconoce ese identificador de la aplicación: revisá que sea el «Client ID»",
  invalid_client: "El servidor no reconoce ese identificador de la aplicación, o la aplicación está registrada como confidencial: tiene que ser pública",
  unauthorized_client: "La aplicación no tiene permitido iniciar sesión con un código: lo habilita quien la registró",
  invalid_scope: "La aplicación no tiene los permisos que opensoma necesita (leer el usuario y escribir en los repositorios): los marca quien la registró",
};
// Al pedir el código, GitLab contesta «access_denied» cuando reconoce la aplicación pero no la tiene habilitada para
// iniciar sesión con un código (desde GitLab 18.x es una casilla de cada aplicación, apagada en las nuevas)
const DEVICE_DENIED = "El servidor reconoce la aplicación de opensoma, pero no la deja iniciar sesión con un código: quien la registró tiene que editarla y tildar «Device authorization grant»";
const deviceProblem = (data) => (data.error === "access_denied" ? new Error(DEVICE_DENIED) : problem(data));
const problem = (data) => new Error(APP_PROBLEMS[data.error] ?? `El servidor no dejó iniciar sesión: ${data.error_description ?? data.error}`);

/**
 * Registra opensoma en un servidor propio **sin preguntar qué tipo de servidor es**: prueba pedirle un código como
 * GitHub y como GitLab, y se queda con el que lo da. De paso comprueba que el identificador sirve antes de guardarlo.
 * (El código que se pidió para probar no se usa: vence solo.)
 * @returns {Promise<ReturnType<typeof appFor>>}
 */
export async function registerApp(url, clientId) {
  const server = serverOf(url);
  if (!server) throw new Error("Con el navegador se entra solo a direcciones https://");
  const id = String(clientId ?? "").trim();
  if (LOOKS_SECRET.test(id)) throw new Error(NOT_THE_ID);
  if (!CLIENT_ID.test(id)) throw new Error("Ese identificador de la aplicación no parece válido: es el «Client ID» (en GitLab, «Application ID») que da el servidor al registrarla");
  let refused = null;
  let reached = false;
  for (const [provider, p] of Object.entries(PROVIDERS)) {
    let data;
    try {
      data = await post(p.device(server.base), { client_id: id, scope: p.scope });
      reached = true;
    } catch (err) {
      // No contestó como ese tipo de servidor (o no se llegó): se prueba con el otro
      if (/no contestó como se esperaba/.test(err?.message ?? "")) reached = true;
      continue;
    }
    // «access_denied»: es ese tipo de servidor y reconoce la aplicación; lo que falta se dice al iniciar sesión
    if ((data.device_code && data.user_code) || data.error === "access_denied") return saveApp(url, provider, id);
    // Contestó como ese tipo de servidor, pero no aceptó la aplicación: es lo que hay que contarle a la persona
    if (APP_PROBLEMS[data.error]) refused ??= problem(data);
  }
  if (refused) throw refused;
  throw new Error(reached ? `${server.host} no contestó como un GitHub ni como un GitLab que deje iniciar sesión con un código: revisá la dirección y el identificador, o cargá un usuario y una clave de acceso` : `No se pudo llegar a ${server.host}: revisá la dirección y la conexión`);
}

// ─── La sesión a medio iniciar──────────────────────────────────────────────────────────────────────────────────

// El código con el que se pregunta si la persona ya confirmó vale como una llave mientras dura (minutos): cifrado
function writePending(p) {
  mkdirSync(home(), { recursive: true });
  const { deviceCode, ...open } = p;
  writeFileSync(pendingFile(), `${JSON.stringify({ ...open, sealed: sealItems({ deviceCode }) })}\n`, { mode: 0o600 });
}
function readPending(scope) {
  try {
    const d = JSON.parse(readFileSync(pendingFile(), "utf8"));
    if (d.scope !== scope) return null;
    return { ...d, deviceCode: unsealItems(d.sealed).deviceCode };
  } catch {
    return null;
  }
}
const clearPending = () => rmSync(pendingFile(), { force: true });

/** Error con el que se avisa que ese servidor no tiene la aplicación registrada (la pantalla pide cargarla). */
export class NeedsAppError extends Error {}

/**
 * Empieza a iniciar sesión: le pide el código al servidor.
 * @returns {Promise<{ provider: string, providerName: string, host: string, userCode: string, verificationUri: string, expiresIn: number }>}
 *   `userCode`: lo que la persona escribe en el navegador · `verificationUri`: la página donde lo escribe
 */
export async function startSignIn(url) {
  const scope = scopeOf(url);
  if (!scope) throw new Error("Con el navegador se entra solo a direcciones https://. Para una dirección ssh hace falta una llave en esta PC");
  let app = appFor(url);
  if (!app) throw new NeedsAppError(`opensoma todavía no está registrado como aplicación en ${serverOf(url).host}`);
  let p = PROVIDERS[app.provider];
  let data;
  try {
    data = await post(p.device(app.base), { client_id: app.clientId, scope: p.scope });
  } catch (err) {
    // Un registro propio guardado con el tipo de servidor equivocado (un GitLab anotado como GitHub): se arregla solo,
    // averiguando qué servidor es, en vez de pedirle a la persona que lo corrija
    if (!app.own || !/no contestó como se esperaba/.test(err?.message ?? "")) throw err;
    app = await registerApp(url, app.clientId);
    p = PROVIDERS[app.provider];
    data = await post(p.device(app.base), { client_id: app.clientId, scope: p.scope });
  }
  if (data.error || !data.device_code || !data.user_code) throw deviceProblem(data.error ? data : { error: "respuesta incompleta" });
  // La página tiene que ser del mismo servidor: no se abre en el navegador cualquier dirección que venga en la respuesta
  const page = [data.verification_uri_complete, data.verification_uri].find((u) => sameServer(u, app.base));
  if (!page) throw new Error("El servidor contestó una página para confirmar que no es suya: no se abre");
  const expiresIn = Number(data.expires_in) > 0 ? Number(data.expires_in) : 900;
  writePending({ scope, deviceCode: String(data.device_code), interval: Number(data.interval) > 0 ? Number(data.interval) : 5, until: Date.now() + expiresIn * 1000 });
  return { provider: app.provider, providerName: p.name, host: app.host, userCode: String(data.user_code), verificationUri: page, expiresIn };
}

/** Deja de esperar una sesión a medio iniciar. */
export function cancelSignIn() {
  clearPending();
  return true;
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Espera a que la persona confirme en el navegador, y guarda la sesión.
 * @param {{ sleep?: (ms: number) => Promise<void> }} [deps]
 * @returns {Promise<{ ok: boolean, user?: string, reason?: "vencio"|"rechazado"|"cancelado" }>}
 */
export async function waitSignIn(url, { sleep = pause } = {}) {
  const scope = scopeOf(url);
  const app = appFor(url);
  if (!scope || !app) throw new Error("No hay una sesión empezada para esa dirección");
  const p = PROVIDERS[app.provider];
  let interval = readPending(scope)?.interval ?? 5;
  for (;;) {
    // Se vuelve a leer en cada vuelta: si la persona canceló, el archivo ya no está
    const pending = readPending(scope);
    if (!pending) return { ok: false, reason: "cancelado" };
    if (Date.now() > pending.until) return clearPending(), { ok: false, reason: "vencio" };
    await sleep(interval * 1000);
    const data = await post(p.token(app.base), { client_id: app.clientId, device_code: pending.deviceCode, grant_type: "urn:ietf:params:oauth:grant-type:device_code" });
    if (data.access_token) {
      const user = await whoAmI(app, data.access_token);
      saveSession(repoIdOf(url), url, user, app, data);
      clearPending();
      return { ok: true, user };
    }
    if (data.error === "authorization_pending") continue;
    if (data.error === "slow_down") interval = Number(data.interval) > 0 ? Number(data.interval) : interval + 5;
    else if (data.error === "expired_token" || data.error === "token_expired") return clearPending(), { ok: false, reason: "vencio" };
    else if (data.error === "access_denied") return clearPending(), { ok: false, reason: "rechazado" };
    else throw (clearPending(), problem(data));
  }
}

function saveSession(id, url, user, app, data, keep = {}) {
  const lasts = Number(data.expires_in);
  saveAccount(id, url, user, data.access_token, {
    // Si el servidor no manda con qué renovar, queda el que había (o ninguno: al vencer se pide entrar de nuevo)
    refresh: data.refresh_token ?? keep.refresh ?? null,
    expiresAt: lasts > 0 ? new Date(Date.now() + lasts * 1000).toISOString() : null,
    oauth: { provider: app.provider, base: app.base, clientId: app.clientId, gitUser: PROVIDERS[app.provider].gitUser },
  });
}

// ─── Renovar ────────────────────────────────────────────────────────────────────────────────────────────────────

const RENEW_BEFORE_MS = 5 * 60_000;

/** Un candado entre procesos: renovar cambia lo que sirve para renovar, y dos a la vez se pisarían. */
async function locked(run) {
  mkdirSync(home(), { recursive: true });
  const dir = lockDir();
  for (let tries = 0; ; tries++) {
    try {
      mkdirSync(dir);
      break;
    } catch {
      // Uno que quedó de un proceso que se cayó: después de un minuto no es de nadie
      try {
        if (Date.now() - statSync(dir).mtimeMs > 60_000) rmSync(dir, { recursive: true, force: true });
      } catch {
        /* ya lo sacó otro */
      }
      if (tries > 150) throw new Error("Otra parte de opensoma está renovando la sesión hace rato");
      await pause(200);
    }
  }
  try {
    return await run();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * Renueva la sesión de un repositorio si está por vencer.
 * @returns {Promise<"vigente"|"renovada"|"vencida"|"sin-red"|"no-es-sesion">}  `vencida`: el proveedor no la renovó
 *   (venció del todo o la revocaron): queda anotada y hay que iniciar sesión de nuevo
 */
export function refreshAccount(id, { now = Date.now() } = {}) {
  return locked(async () => {
    // Adentro del candado se lee de nuevo: otro proceso pudo haberla renovado recién
    const a = readAccount(id);
    if (!a?.oauth || !PROVIDERS[a.oauth.provider]) return "no-es-sesion";
    if (a.invalid) return "vencida";
    if (!a.expiresAt || Date.parse(a.expiresAt) - now >= RENEW_BEFORE_MS) return "vigente";
    if (!a.refresh) return markInvalid(id, "venció y el servidor no dio con qué renovarla"), "vencida";
    let data;
    try {
      data = await post(PROVIDERS[a.oauth.provider].token(a.oauth.base), { client_id: a.oauth.clientId, grant_type: "refresh_token", refresh_token: a.refresh });
    } catch {
      // Sin red, o el servidor caído: la sesión no se da por perdida
      return "sin-red";
    }
    if (!data.access_token) return markInvalid(id, data.error_description ?? data.error ?? "el servidor no la renovó"), "vencida";
    saveSession(id, a.scope, a.user, a.oauth, data, { refresh: a.refresh });
    return "renovada";
  });
}

// ─── Para la pantalla ───────────────────────────────────────────────────────────────────────────────────────────

/** Cierra la sesión de esa dirección en esta PC (borra el acceso guardado). */
export function signOut(url) {
  return removeAccount(repoIdOf(url));
}

/**
 * Cómo se puede entrar a esa dirección y cómo se está entrando.
 * @returns {{ https: boolean, host: string|null, provider: string|null, providerName: string|null, needsApp: boolean, ownApp: boolean,
 *   account: { user: string, provider: string|null, expiresAt: string|null, invalid: boolean } | null }}
 *   `needsApp`: falta registrar opensoma en ese servidor (o cargar su identificador) para entrar con el navegador
 */
export function signInStatus(url) {
  const server = serverOf(url);
  if (!server) return { https: false, host: null, provider: null, providerName: null, needsApp: false, ownApp: false, account: null };
  const app = appFor(url);
  return { https: true, host: server.host, provider: app?.provider ?? null, providerName: app ? PROVIDERS[app.provider].name : null, needsApp: !app, ownApp: Boolean(app?.own), account: accountsInfo()[repoIdOf(url)] ?? null };
}

export const hasPendingSignIn = () => existsSync(pendingFile());
