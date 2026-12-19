/**
 * **Con qué cuenta entra opensoma a cada repositorio de opensoma**, cuando la persona la cargó en la app (un usuario y
 * una clave de acceso del servidor) en vez de depender de la cuenta de git que ya tenga la PC.
 *
 * - **Dónde se guarda:** en `~/.opensoma/repositorios-claves.json`, con la clave cifrada por el almacén del sistema
 *   (`sealItems` de `lib/secrets.mjs`, igual que los accesos de las integraciones). No va con las demás claves a
 *   propósito: esas se les pasan a las herramientas de IA en cada sesión, y esta es solo para git.
 * - **Cómo le llega a git:** por el entorno del proceso de git y nada más. No se escribe en ningún archivo, no va en
 *   la línea de comandos y **no se toca la configuración de git de la PC**: se le dice a git, con variables de
 *   entorno (`GIT_CONFIG_COUNT`…), que para esa dirección y solo para esa use un ayudante que contesta con el usuario
 *   y la clave que están en otras dos variables. El administrador de credenciales de la PC no se entera ni la guarda.
 * - **Solo por https.** Por ssh se entra con una llave, no con una clave.
 * - **Una sesión iniciada con el navegador** (`repos/sign-in.mjs`) se guarda acá mismo: el acceso que dio el
 *   proveedor es la clave, y además van con qué renovarlo y cuándo vence. Si está por vencer se renueva antes de
 *   dárselo a git (en un proceso aparte: renovar es ir a la red y esto no puede esperar de otra forma).
 *
 * No corre programas, salvo descifrar (en Windows, una vez por proceso) y renovar una sesión por vencer.
 */
import { spawnSync } from "node:child_process";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { sealItems, unsealItems } from "../lib/secrets.mjs";

// En los tests (node --test) nunca se toca la carpeta real de la persona
const home = () => process.env.OPENSOMA_HOME || (process.env.NODE_TEST_CONTEXT ? join(tmpdir(), `opensoma-test-${process.pid}`) : join(homedir(), ".opensoma"));
const file = () => join(home(), "repositorios-claves.json");
const ID = /^[a-f0-9]{12}$/;

/**
 * La parte de una dirección https a la que vale una cuenta: protocolo, servidor y ruta, sin usuario. `null` si no es
 * https (o http): ahí no se entra con usuario y clave.
 */
export function scopeOf(url) {
  const m = /^(https?):\/\/(?:[^@/\s]*@)?([^/\s?#]+)(\/[^\s?#]*)?$/i.exec(String(url ?? "").trim());
  return m ? `${m[1].toLowerCase()}://${m[2].toLowerCase()}${(m[3] ?? "").replace(/\/+$/, "")}` : null;
}

function read() {
  try {
    const d = JSON.parse(readFileSync(file(), "utf8"));
    return d?.accounts && typeof d.accounts === "object" ? d.accounts : {};
  } catch {
    return {};
  }
}
function write(accounts) {
  mkdirSync(home(), { recursive: true });
  const f = file();
  writeFileSync(`${f}.tmp`, `${JSON.stringify({ accounts }, null, 2)}\n`, { mode: 0o600 });
  renameSync(`${f}.tmp`, f);
  cache = null;
}

const clean = (v, max) => {
  const s = String(v ?? "").trim();
  if (!s || s.length > max || /[\r\n\0]/.test(s)) return null;
  return s;
};

/** Comprueba un usuario y una clave antes de usarlos. Tira diciendo qué falta. */
export function checkAccount(url, user, secret) {
  const scope = scopeOf(url);
  if (!scope) throw new Error("Con usuario y clave de acceso se entra solo a direcciones https://. Para una dirección ssh hace falta una llave en esta PC");
  const u = clean(user, 200);
  const s = clean(secret, 4000);
  if (!u) throw new Error("Falta el usuario");
  if (!s) throw new Error("Falta la clave de acceso");
  return { scope, user: u, secret: s };
}

/**
 * Guarda la cuenta de un repositorio (la clave, cifrada).
 * @param {{ refresh?: string|null, expiresAt?: string|null, oauth?: { provider: string, base: string, clientId: string, gitUser: string }|null }} [session]
 *   de una sesión iniciada con el navegador: con qué se renueva (cifrado), cuándo vence el acceso y de qué aplicación es
 */
export function saveAccount(id, url, user, secret, session = {}) {
  if (!ID.test(String(id))) throw new Error("Repositorio inválido");
  const a = checkAccount(url, user, secret);
  const refresh = clean(session.refresh, 4000);
  write({
    ...read(),
    [id]: {
      scope: a.scope,
      user: a.user,
      sealed: sealItems({ secret: a.secret, ...(refresh ? { refresh } : {}) }),
      at: new Date().toISOString(),
      ...(session.oauth ? { oauth: session.oauth, expiresAt: session.expiresAt ?? null } : {}),
    },
  });
}

/** La cuenta de un repositorio con su clave ya descifrada, o null. Solo para renovarla: no sale del motor. */
export function readAccount(id) {
  const a = read()[id];
  if (!a) return null;
  try {
    const open = unsealItems(a.sealed);
    return { scope: a.scope, user: a.user, secret: open.secret ?? null, refresh: open.refresh ?? null, expiresAt: a.expiresAt ?? null, oauth: a.oauth ?? null, invalid: a.invalid ?? null };
  } catch {
    return null;
  }
}

/** La sesión ya no vale (el proveedor no la renovó: venció o la revocaron). Queda anotado para pedir que se inicie de nuevo. */
export function markInvalid(id, why) {
  const accounts = read();
  if (!accounts[id]) return;
  accounts[id] = { ...accounts[id], invalid: String(why ?? "vencida").slice(0, 200) };
  write(accounts);
}

/**
 * Cómo entra cada repositorio (sin las claves), para mostrar.
 * @returns {Record<string, { user: string, provider: string|null, expiresAt: string|null, invalid: boolean }>}
 *   `provider`: con qué se inició sesión (null: usuario y clave de acceso) · `invalid`: hay que iniciar sesión de nuevo
 */
export function accountsInfo() {
  return Object.fromEntries(
    Object.entries(read())
      .filter(([id, a]) => ID.test(id) && typeof a?.user === "string")
      .map(([id, a]) => [id, { user: a.user, provider: a.oauth?.provider ?? null, expiresAt: a.expiresAt ?? null, invalid: Boolean(a.invalid) }]),
  );
}

/** Saca la cuenta guardada de un repositorio (vuelve a entrar con la cuenta de git de la PC). */
export function removeAccount(id) {
  const accounts = read();
  if (!(id in accounts)) return false;
  delete accounts[id];
  write(accounts);
  return true;
}

/** Con qué usuario entra cada repositorio (sin las claves), para mostrar. @returns {Record<string, string>} */
export function accountUsers() {
  return Object.fromEntries(Object.entries(read()).filter(([id, a]) => ID.test(id) && typeof a?.user === "string").map(([id, a]) => [id, a.user]));
}

// ─── Lo que se le pasa a git ────────────────────────────────────────────────────────────────────────────────────

/** Una cuenta que todavía no se guardó: la que se está probando antes de conectar. */
let trying = null;
/** Las cuentas descifradas, recordadas mientras el archivo no cambie (descifrar en Windows arranca PowerShell). */
let cache = null;

/** Cuánto antes de vencer se renueva una sesión: que no venza en el medio de una subida. */
const RENEW_BEFORE_MS = 5 * 60_000;
const dueSoon = (a, now) => Boolean(a.oauth && a.expiresAt && Date.parse(a.expiresAt) - now < RENEW_BEFORE_MS);

/**
 * Renueva una sesión por vencer, en otro proceso (ir a la red no puede hacerse acá, que no espera). Lo hace
 * `repos/refresh-cli.mjs`, que deja la cuenta renovada en el archivo, o anotada como vencida si el proveedor dijo que no.
 */
function renew(id) {
  try {
    spawnSync(process.execPath, [join(dirname(fileURLToPath(import.meta.url)), "refresh-cli.mjs"), id], { env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" }, windowsHide: true, timeout: 45_000, stdio: "ignore" });
  } catch {
    /* no se pudo lanzar: se sigue con el acceso que hay; si venció, git lo va a decir */
  }
}

function stored(now = Date.now()) {
  const f = file();
  if (!existsSync(f)) return [];
  // Lo recordado vale mientras el archivo no cambie y ninguna sesión esté por vencer
  if (cache?.stamp === statSync(f).mtimeMs && now < cache.until) return cache.list;
  for (const [id, a] of Object.entries(read())) if (!a.invalid && dueSoon(a, now)) renew(id);
  const list = [];
  let until = Infinity;
  for (const a of Object.values(read())) {
    // Una sesión que el proveedor ya no renueva no se le pasa a git: falla diciendo que falta entrar, no con un acceso viejo
    if (a.invalid) continue;
    try {
      const secret = unsealItems(a.sealed).secret;
      if (typeof a.scope !== "string" || scopeOf(a.scope) !== a.scope || typeof a.user !== "string" || !secret) continue;
      // A git se le da el usuario que pide ese proveedor para un acceso de sesión (no el nombre de la persona)
      list.push({ scope: a.scope, user: a.oauth?.gitUser ?? a.user, secret });
      if (a.oauth && a.expiresAt) until = Math.min(until, Math.max(now + 30_000, Date.parse(a.expiresAt) - RENEW_BEFORE_MS));
    } catch {
      /* no se pudo descifrar (otra PC, otro usuario): se entra con la cuenta de git de la PC, como sin cuenta */
    }
  }
  cache = { stamp: statSync(f).mtimeMs, until, list };
  return list;
}

/**
 * Corre algo con una cuenta que todavía no está guardada (la prueba de conexión, antes de conectar).
 * @template T
 * @param {{ scope: string, user: string, secret: string } | null} account
 * @param {() => T} run
 * @returns {T}
 */
export function withAccount(account, run) {
  const before = trying;
  trying = account ?? before;
  try {
    return run();
  } finally {
    trying = before;
  }
}

// El ayudante de git: contesta el usuario y la clave que están en el entorno. `$1` es lo que pide git (get, store,
// erase): solo contesta a «get», así nada se guarda en ningún lado
const helper = (n) => `!f() { test "$1" = get && printf 'username=%s\\npassword=%s\\n' "$OPENSOMA_GIT_U${n}" "$OPENSOMA_GIT_P${n}"; }; f`;

/**
 * Lo que hay que sumarle al entorno de un `git` para que entre con las cuentas cargadas en opensoma. Vacío si no hay
 * ninguna. Las claves quedan solo en el entorno de ese proceso.
 * @param {NodeJS.ProcessEnv} [base]  el entorno al que se suma (por si ya trae configuración de git por entorno)
 * @returns {Record<string, string>}
 */
export function gitAuthEnv(base = process.env) {
  const accounts = [...stored()];
  // La que se está probando manda sobre la guardada para la misma dirección
  if (trying) accounts.splice(0, accounts.length, ...accounts.filter((a) => a.scope !== trying.scope), trying);
  if (!accounts.length) return {};
  const env = {};
  let n = Number.parseInt(base.GIT_CONFIG_COUNT ?? "0", 10) || 0;
  const set = (key, value) => {
    env[`GIT_CONFIG_KEY_${n}`] = key;
    env[`GIT_CONFIG_VALUE_${n}`] = value;
    n++;
  };
  accounts.forEach((a, i) => {
    env[`OPENSOMA_GIT_U${i}`] = a.user;
    env[`OPENSOMA_GIT_P${i}`] = a.secret;
    // Primero vacío: para esa dirección no se usa (ni se le avisa a) el administrador de credenciales de la PC
    set(`credential.${a.scope}.helper`, "");
    set(`credential.${a.scope}.helper`, helper(i));
    // La cuenta vale para esa ruta y no para todo el servidor
    set(`credential.${a.scope}.useHttpPath`, "true");
  });
  env.GIT_CONFIG_COUNT = String(n);
  return env;
}
