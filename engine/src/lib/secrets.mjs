import { spawnSync } from "node:child_process";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";

/**
 * Claves y secretos de opensoma (tokens de MCP, claves de proveedores…). Se cargan desde la aplicación:
 * el usuario nunca edita archivos. Se guardan en la carpeta del usuario (no en el proyecto, así no viajan con él
 * ni terminan en git), cifradas con el almacén del sistema:
 *   - Windows: DPAPI (CurrentUser): solo tu usuario de Windows puede descifrarlas.
 *   - macOS: el Llavero (Keychain), con el programa `security` del sistema.
 *   - Linux: el Secret Service del escritorio (GNOME Keyring, KWallet), con `secret-tool` (paquete `libsecret-tools`).
 *     En macOS y Linux lo que se guarda en el almacén del sistema es una **clave maestra** al azar; las claves van
 *     en el archivo, cifradas con ella (AES-256-GCM). Copiado a otra PC o a otra cuenta, el archivo no sirve.
 *   - Si no hay almacén (un Linux sin escritorio, o sin `secret-tool`): archivo con permisos 600, como las claves de
 *     ssh, y la app lo avisa. Apenas hay uno disponible, lo guardado sin cifrar se cifra solo.
 * Los valores viajan a esos programas por la entrada estándar, nunca por la línea de comandos.
 * Compatibilidad: lo que ya esté en `.opensoma/.env` del proyecto se sigue leyendo (lo guardado acá manda).
 */

export const SECRET_NAME = /^[A-Z_][A-Z0-9_]*$/;

/** Proveedores de modelos que se usan con una clave propia: prefijo del modelo → clave. */
export const MODEL_KEYS = { "openrouter/": { name: "OPENROUTER_API_KEY", provider: "OpenRouter" } };

/** Clave que necesita un modelo (ej. openrouter/… → OPENROUTER_API_KEY), o null. */
export function keyForModel(model) {
  const hit = Object.entries(MODEL_KEYS).find(([prefix]) => String(model ?? "").startsWith(prefix));
  return hit ? hit[1] : null;
}

// En los tests (node --test) nunca se toca el almacén real del usuario
const home = () =>
  process.env.OPENSOMA_HOME || (process.env.NODE_TEST_CONTEXT ? join(tmpdir(), `opensoma-test-${process.pid}`) : join(homedir(), ".opensoma"));
const FILE = () => join(home(), "secrets.json");
const isWin = process.platform === "win32";

// ── El almacén de claves del sistema fuera de Windows ────────────────────────────────────────────────────────────

const KS_SERVICE = "opensoma";
const KS_ACCOUNT = "clave-maestra";
const ksRun = (exe, args, input) => spawnSync(exe, args, { input, encoding: "utf8", windowsHide: true, timeout: 15_000 });

/**
 * Dónde se guarda la clave maestra en cada sistema: `get` la devuelve (o `null` si no está o el almacén no
 * responde) y `set` la guarda. El valor nunca va por la línea de comandos: `secret-tool` lo lee de la entrada
 * estándar, y `security` se usa en su modo interactivo (`-i`), que lee el comando entero de ahí.
 */
const KEYSTORES = {
  darwin: {
    name: "keychain",
    get() {
      const r = ksRun("security", ["find-generic-password", "-a", KS_ACCOUNT, "-s", KS_SERVICE, "-w"]);
      return r.status === 0 && r.stdout.trim() ? r.stdout.trim() : null;
    },
    set(value) {
      return ksRun("security", ["-i"], `add-generic-password -a ${KS_ACCOUNT} -s ${KS_SERVICE} -U -w ${value}\n`).status === 0;
    },
  },
  linux: {
    name: "secret-service",
    get() {
      const r = ksRun("secret-tool", ["lookup", "service", KS_SERVICE, "account", KS_ACCOUNT]);
      return r.status === 0 && r.stdout.trim() ? r.stdout.trim() : null;
    },
    set(value) {
      return ksRun("secret-tool", ["store", "--label", "opensoma", "service", KS_SERVICE, "account", KS_ACCOUNT], value).status === 0;
    },
  },
};

let keystoreForTests; // undefined: el del sistema
/** Solo para las pruebas: un almacén de mentira (`{ name, get, set }`), `null` para «no hay ninguno», o nada para volver al del sistema. */
export function useKeystoreForTests(ks) {
  keystoreForTests = ks;
  masterKeyCache = undefined;
}
/** El almacén de este sistema. En las pruebas nunca el de verdad (no se toca el Llavero de quien las corre). */
function keystore() {
  if (keystoreForTests !== undefined) return keystoreForTests;
  if (isWin || process.env.NODE_TEST_CONTEXT) return null;
  return KEYSTORES[process.platform] ?? null;
}

let masterKeyCache; // undefined: todavía no se buscó; null: no hay; Buffer: la clave
/**
 * La clave maestra (32 bytes) guardada en el almacén del sistema. Con `create`, si no hay, se genera y se guarda (y
 * se vuelve a leer: si el almacén no la devuelve igual, no se usa). `null` si no hay almacén o no responde.
 */
function masterKey({ create = false } = {}) {
  if (masterKeyCache) return masterKeyCache;
  const ks = keystore();
  if (!ks) return null;
  const parse = (hex) => (typeof hex === "string" && /^[0-9a-f]{64}$/.test(hex) ? Buffer.from(hex, "hex") : null);
  let key = null;
  try {
    key = parse(ks.get());
    if (!key && create) {
      const fresh = randomBytes(32).toString("hex");
      if (ks.set(fresh) && ks.get() === fresh) key = parse(fresh);
    }
  } catch {
    key = null; // el programa del almacén no está instalado
  }
  if (key) masterKeyCache = key;
  return key;
}

/** Cómo se llama el almacén del sistema que está en uso, para contarlo en la app: «dpapi», «keychain», «secret-service» o «file» (ninguno). */
export function secretsProtection() {
  if (keystore() && masterKey({ create: true })) return keystore().name;
  return isWin && keystoreForTests === undefined ? "dpapi" : "file";
}

/** La forma de proteger lo que se guarda desde ahora: «dpapi», «keystore» (clave maestra en el almacén del sistema) o «file». */
function bestProtection() {
  const p = secretsProtection();
  return p === "dpapi" || p === "file" ? p : "keystore";
}

const AES_PREFIX = "v1:";
function aesEncrypt(key, text) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([c.update(String(text), "utf8"), c.final()]);
  return AES_PREFIX + Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
}
function aesDecrypt(key, value) {
  const raw = Buffer.from(String(value).slice(AES_PREFIX.length), "base64");
  const d = createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8");
}
/** La clave maestra para abrir algo ya cifrado: si el almacén no la da, se dice claro (no se devuelve basura). */
function keyOrFail() {
  const key = masterKey();
  if (!key) throw new Error("No se pudo abrir el almacén de claves del sistema: desbloqueá tu sesión (o el llavero) y probá de nuevo");
  return key;
}

function readStore() {
  const fallback = isWin && keystoreForTests === undefined ? "dpapi" : "file";
  try {
    const s = JSON.parse(readFileSync(FILE(), "utf8"));
    return { version: 1, protection: s.protection ?? fallback, items: s.items ?? {} };
  } catch {
    return { version: 1, protection: fallback, items: {} };
  }
}

/**
 * Lo que estaba guardado sin cifrar (un macOS o un Linux de antes, o uno que no tenía almacén) pasa a estar cifrado
 * apenas hay un almacén disponible. Devuelve el almacén ya actualizado (y lo escribe si cambió).
 */
function upgraded(store) {
  if (store.protection !== "file" || bestProtection() !== "keystore") return store;
  const key = masterKey({ create: true });
  const items = Object.fromEntries(Object.entries(store.items).map(([k, it]) => [k, { ...it, value: aesEncrypt(key, it.value) }]));
  const next = { ...store, protection: "keystore", items };
  if (Object.keys(items).length) writeStore(next);
  return next;
}

function writeStore(store) {
  mkdirSync(dirname(FILE()), { recursive: true });
  const tmp = `${FILE()}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(store, null, 2), { mode: 0o600 });
  renameSync(tmp, FILE());
}

/** DPAPI por PowerShell: { op: "protect"|"unprotect", items: { NOMBRE: texto } } por stdin → { NOMBRE: texto } */
function dpapi(op, items) {
  const script = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$in = [Console]::In.ReadToEnd() | ConvertFrom-Json
$out = @{}
foreach ($p in $in.items.PSObject.Properties) {
  if ($in.op -eq 'protect') {
    $b = [Text.Encoding]::UTF8.GetBytes($p.Value)
    $out[$p.Name] = [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect($b, $null, 'CurrentUser'))
  } else {
    $b = [Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($p.Value), $null, 'CurrentUser')
    $out[$p.Name] = [Text.Encoding]::UTF8.GetString($b)
  }
}
[Console]::Out.Write(($out | ConvertTo-Json -Compress))`;
  const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", script], {
    input: JSON.stringify({ op, items }),
    encoding: "utf8",
    windowsHide: true,
    timeout: 30_000,
  });
  if (r.status !== 0) throw new Error(`No se pudo usar el almacén de Windows: ${(r.stderr || "").trim().split(/\r?\n/)[0]}`);
  const text = (r.stdout || "").trim();
  return text ? JSON.parse(text) : {};
}

function protect(store, items) {
  if (store.protection === "dpapi") return dpapi("protect", items);
  if (store.protection !== "keystore") return items;
  const key = masterKey({ create: true }) ?? keyOrFail();
  return Object.fromEntries(Object.entries(items).map(([k, v]) => [k, aesEncrypt(key, v)]));
}
function unprotect(store, items) {
  if (!Object.keys(items).length) return items;
  if (store.protection === "dpapi") return dpapi("unprotect", items);
  if (store.protection !== "keystore") return items;
  const key = keyOrFail();
  return Object.fromEntries(Object.entries(items).map(([k, v]) => [k, aesDecrypt(key, v)]));
}

/**
 * Cifra unos textos con el almacén del sistema, para guardarlos en otro archivo que no es el de las claves (los
 * accesos OAuth de las integraciones). Devuelve cómo quedaron protegidos y los valores: cifrados con el almacén del
 * sistema, igual que las claves (DPAPI en Windows; la clave maestra del Llavero o del Secret Service en macOS y
 * Linux), o tal cual si no hay ninguno (el archivo va con permisos 600). Copiados a otra PC o a otra cuenta no
 * sirven. En Windows, una sola llamada para todos: cada una arranca PowerShell.
 * @param {Record<string, string>} items
 * @returns {{ protection: "dpapi" | "keystore" | "file", items: Record<string, string> }}
 */
export function sealItems(items) {
  const clean = Object.fromEntries(Object.entries(items).filter(([, v]) => typeof v === "string" && v !== ""));
  const protection = bestProtection();
  return { protection, items: Object.keys(clean).length ? protect({ protection }, clean) : clean };
}

/** Lo inverso de `sealItems`. */
export function unsealItems(sealed) {
  return { ...unprotect({ protection: sealed?.protection ?? "file" }, sealed?.items ?? {}) };
}

/** Lee `KEY=valor` por línea (el .env viejo de un proyecto). */
export function readEnvFile(p) {
  if (!existsSync(p)) return {};
  const out = {};
  for (const line of readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
  return out;
}

const legacyEnv = (projectRoot) => (projectRoot ? readEnvFile(join(projectRoot, ".opensoma", ".env")) : {});

/** Guarda (o reemplaza) una clave. */
export function setSecret(name, value) {
  if (!SECRET_NAME.test(String(name))) throw new Error("Nombre de clave inválido (MAYÚSCULAS, números y _)");
  const v = String(value ?? "").trim();
  if (!v || /[\r\n]/.test(v)) throw new Error("La clave no puede estar vacía ni tener saltos de línea");
  const store = upgraded(readStore());
  // Un almacén nuevo (todavía sin nada) arranca con la mejor protección que haya
  if (!Object.keys(store.items).length) store.protection = bestProtection();
  store.items[name] = { value: protect(store, { [name]: v })[name], last4: v.slice(-4), updatedAt: new Date().toISOString() };
  writeStore(store);
}

export function deleteSecret(name) {
  const store = readStore();
  if (!(name in store.items)) return false;
  delete store.items[name];
  writeStore(store);
  return true;
}

/**
 * Claves que hay, sin los valores: nombre, de dónde salen y los últimos 4 caracteres (para reconocerlas).
 * @param {string|null} [projectRoot]  proyecto (para leer su .env viejo)
 * @returns {{ name: string, source: "opensoma"|"proyecto"|"entorno", last4: string|null, updatedAt: string|null }[]}
 */
export function listSecrets(projectRoot = null) {
  const out = new Map();
  for (const [name, v] of Object.entries(legacyEnv(projectRoot))) out.set(name, { name, source: "proyecto", last4: String(v).slice(-4), updatedAt: null });
  for (const [name, it] of Object.entries(readStore().items)) out.set(name, { name, source: "opensoma", last4: it.last4 ?? null, updatedAt: it.updatedAt ?? null });
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * ¿Está disponible? (guardada en opensoma, en el .env viejo del proyecto o en el entorno del sistema)
 * @param {string} name
 * @param {string|null} [projectRoot]  proyecto (para leer su .env viejo)
 */
export function hasSecret(name, projectRoot = null) {
  return Boolean(process.env[name]) || name in readStore().items || name in legacyEnv(projectRoot);
}

/**
 * Todos los valores, para pasárselos a las herramientas en una corrida (lo guardado en opensoma manda sobre el .env).
 * @param {string|null} [projectRoot]  proyecto (para leer su .env viejo)
 * @returns {Record<string, string>}
 */
export function loadSecrets(projectRoot = null) {
  let store = readStore();
  try {
    store = upgraded(store);
  } catch {
    /* no se pudo cifrar ahora: se leen como están y se reintenta la próxima */
  }
  const enc = Object.fromEntries(Object.entries(store.items).map(([k, v]) => [k, v.value]));
  return { ...legacyEnv(projectRoot), ...unprotect(store, enc) };
}

/**
 * Las pone en el entorno del proceso sin pisar las que ya estén definidas (el entorno del sistema manda).
 * @param {string|null} [projectRoot]  proyecto (para leer su .env viejo)
 */
export function applySecrets(projectRoot = null) {
  const all = loadSecrets(projectRoot);
  for (const [k, v] of Object.entries(all)) if (process.env[k] === undefined) process.env[k] = v;
  return Object.keys(all);
}

/**
 * Pasa una clave del .env viejo del proyecto al almacén cifrado y la saca de ese archivo.
 * @param {string} projectRoot
 * @param {string} name
 */
export function migrateLegacySecret(projectRoot, name) {
  const p = join(projectRoot, ".opensoma", ".env");
  const legacy = readEnvFile(p);
  if (!(name in legacy)) throw new Error(`${name} no está en el archivo viejo del proyecto`);
  setSecret(name, legacy[name]);
  const rest = readFileSync(p, "utf8")
    .split(/\r?\n/)
    .filter((l) => !new RegExp(`^\s*${name}\s*=`).test(l));
  writeFileSync(p, rest.join("\n"), { mode: 0o600 });
}

/**
 * Claves que pide el equipo: las de sus herramientas (MCP) — `${NOMBRE}` en env o headers — y las de los modelos
 * que se usan con clave propia (ej. openrouter/…), con quién las usa.
 * (Las de conexiones OAuth las maneja opensoma solo y no se piden.)
 * @param {{ mcp: { name: string, env?: object, headers?: object }[], roles: { id: string, mcp: string[], model?: string|null }[] }} team
 */
export function secretsNeededBy(team) {
  const out = new Map();
  for (const r of team.roles ?? []) {
    const k = keyForModel(r.model);
    if (!k) continue;
    const e = out.get(k.name) ?? { name: k.name, tools: new Set(), roles: new Set() };
    e.tools.add(k.provider);
    e.roles.add(r.id);
    out.set(k.name, e);
  }
  for (const m of team.mcp ?? []) {
    for (const v of [...Object.values(m.env ?? {}), ...Object.values(m.headers ?? {}), ...(m.url ? [m.url] : [])]) {
      for (const [, name] of String(v).matchAll(/\$\{([A-Z0-9_]+)\}/gi)) {
        if (name.startsWith("OPENSOMA_OAUTH_")) continue;
        const e = out.get(name) ?? { name, tools: new Set(), roles: new Set() };
        e.tools.add(m.name);
        for (const r of team.roles ?? []) if (r.mcp?.includes(m.name)) e.roles.add(r.id);
        out.set(name, e);
      }
    }
  }
  return [...out.values()].map((e) => ({ name: e.name, tools: [...e.tools], roles: [...e.roles] }));
}
