import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";

/**
 * Claves y secretos de opensoma (tokens de MCP, claves de proveedores…). Se cargan desde la aplicación:
 * el usuario nunca edita archivos. Se guardan en la carpeta del usuario (no en el proyecto, así no viajan con él
 * ni terminan en git), cifradas con el almacén del sistema:
 *   - Windows: DPAPI (CurrentUser): solo tu usuario de Windows puede descifrarlas.
 *   - macOS / Linux (por ahora): archivo con permisos 600 (como las claves de ssh).
 * Los valores viajan a PowerShell por la entrada estándar, nunca por la línea de comandos.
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

function readStore() {
  try {
    const s = JSON.parse(readFileSync(FILE(), "utf8"));
    return { version: 1, protection: s.protection ?? (isWin ? "dpapi" : "file"), items: s.items ?? {} };
  } catch {
    return { version: 1, protection: isWin ? "dpapi" : "file", items: {} };
  }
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

const protect = (store, items) => (store.protection === "dpapi" ? dpapi("protect", items) : items);
const unprotect = (store, items) => (store.protection === "dpapi" && Object.keys(items).length ? dpapi("unprotect", items) : items);

/**
 * Cifra unos textos con el almacén del sistema, para guardarlos en otro archivo que no es el de las claves (los
 * accesos OAuth de las integraciones). Devuelve cómo quedaron protegidos y los valores: en Windows, cifrados con DPAPI
 * (solo tu usuario de Windows los abre; copiados a otra PC o a otra cuenta no sirven); en macOS y Linux, por ahora, tal
 * cual (el archivo va con permisos 600, como las claves). Una sola llamada para todos: cada una arranca PowerShell.
 * @param {Record<string, string>} items
 * @returns {{ protection: "dpapi" | "file", items: Record<string, string> }}
 */
export function sealItems(items) {
  const clean = Object.fromEntries(Object.entries(items).filter(([, v]) => typeof v === "string" && v !== ""));
  if (!isWin || !Object.keys(clean).length) return { protection: isWin ? "dpapi" : "file", items: clean };
  return { protection: "dpapi", items: dpapi("protect", clean) };
}

/** Lo inverso de `sealItems`. */
export function unsealItems(sealed) {
  const items = sealed?.items ?? {};
  return sealed?.protection === "dpapi" && Object.keys(items).length ? dpapi("unprotect", items) : { ...items };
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
  const store = readStore();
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
  const store = readStore();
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
