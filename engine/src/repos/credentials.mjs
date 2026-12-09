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
 *
 * No corre programas, salvo descifrar (en Windows, una vez por proceso).
 */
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

/** Guarda la cuenta de un repositorio (la clave, cifrada). */
export function saveAccount(id, url, user, secret) {
  if (!ID.test(String(id))) throw new Error("Repositorio inválido");
  const a = checkAccount(url, user, secret);
  write({ ...read(), [id]: { scope: a.scope, user: a.user, sealed: sealItems({ secret: a.secret }), at: new Date().toISOString() } });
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

function stored() {
  const f = file();
  if (!existsSync(f)) return [];
  const stamp = statSync(f).mtimeMs;
  if (cache?.stamp === stamp) return cache.list;
  const list = [];
  for (const a of Object.values(read())) {
    try {
      const secret = unsealItems(a.sealed).secret;
      if (typeof a.scope === "string" && scopeOf(a.scope) === a.scope && typeof a.user === "string" && secret) list.push({ scope: a.scope, user: a.user, secret });
    } catch {
      /* no se pudo descifrar (otra PC, otro usuario): se entra con la cuenta de git de la PC, como sin cuenta */
    }
  }
  cache = { stamp, list };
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
