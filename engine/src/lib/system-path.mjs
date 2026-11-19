import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

/**
 * Un programa abierto (opensoma, el panel) no se entera de los cambios de PATH hechos después de arrancar.
 * En Windows se relee el PATH guardado (de la máquina y del usuario) y se suman al proceso las carpetas que falten:
 * así una herramienta recién instalada, o una carpeta recién agregada al PATH, se ve sin reiniciar.
 * En macOS y Linux el problema es otro: una app abierta desde el menú del escritorio **no trae el PATH de la
 * terminal**. Lo que el perfil agrega solo en terminales interactivas (nvm y, con él, Node y todo lo instalado con
 * `npm install -g`: Codex, OpenCode, Kilo Code…; a veces también `~/.local/bin`) no está, y esas herramientas figuran
 * como no instaladas. Se le pregunta el PATH a la terminal del usuario una vez y se suman las carpetas que falten.
 */

const KEYS = [
  ["HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment", "Path"],
  ["HKCU\\Environment", "Path"],
];

/** Carpetas del PATH guardado en el registro (con %VARIABLES% expandidas). */
export function savedWindowsPath() {
  const out = [];
  for (const [key, name] of KEYS) {
    const r = spawnSync("reg", ["query", key, "/v", name], { encoding: "utf8", windowsHide: true, timeout: 5000 });
    const line = (r.stdout ?? "").split(/\r?\n/).find((l) => /\bREG_(EXPAND_)?SZ\b/.test(l));
    const value = line?.split(/REG_(?:EXPAND_)?SZ/)[1]?.trim();
    if (value) out.push(...value.split(";"));
  }
  return out.map((p) => p.trim().replace(/%([^%]+)%/g, (m, v) => process.env[v] ?? m)).filter(Boolean);
}

/** Suma al PATH del proceso las carpetas guardadas que todavía no tiene. Devuelve las que agregó. */
export function refreshPathFromSystem() {
  if (process.platform !== "win32") return refreshUnixPath();
  const current = (process.env.PATH ?? "").split(delimiter).filter(Boolean);
  const have = new Set(current.map((p) => p.toLowerCase().replace(/[\\/]+$/, "")));
  const added = savedWindowsPath().filter((p) => {
    const k = p.toLowerCase().replace(/[\\/]+$/, "");
    if (have.has(k)) return false;
    have.add(k);
    return true;
  });
  if (added.length) process.env.PATH = [...current, ...added].join(delimiter);
  return added;
}

/** Ya se sumó en este proceso o en el que lo lanzó (los hijos heredan el PATH y la marca): no se pregunta de nuevo. */
const DONE = "OPENSOMA_SHELL_PATH";
const MARK = "__OPENSOMA_PATH__";

/**
 * El PATH de una terminal interactiva del usuario (`$SHELL -ilc`): la única forma de ver lo que el perfil agrega solo
 * ahí (nvm). Con marcas, porque el perfil puede imprimir cosas propias. Si la terminal no contesta a tiempo, nada.
 * @param {{ shell?: string, timeoutMs?: number }} [opts]
 * @returns {string[]}
 */
export function shellPath({ shell = process.env.SHELL || "/bin/bash", timeoutMs = 5000 } = {}) {
  try {
    const r = spawnSync(shell, ["-ilc", `printf '${MARK}%s${MARK}' "$PATH"`], { encoding: "utf8", timeout: timeoutMs, stdio: ["ignore", "pipe", "ignore"], windowsHide: true });
    return parseShellPath(r.stdout ?? "");
  } catch {
    return [];
  }
}

/** Lo que imprimió la terminal → las carpetas del PATH (lo que haya antes o después de las marcas se descarta). */
export function parseShellPath(out) {
  const m = String(out).match(new RegExp(`${MARK}([\\s\\S]*?)${MARK}`));
  return m ? m[1].split(delimiter).map((p) => p.trim()).filter(Boolean) : [];
}

/**
 * Carpetas donde las herramientas se instalan en la carpeta del usuario, por si la terminal no contestó: la de cada
 * instalador (`~/.local/bin`: Claude Code, Cursor, Kiro, uv) y las de Node (nvm —la versión más nueva—, npm, pnpm,
 * volta, bun).
 * @param {string} [home]
 */
export function userBinDirs(home = homedir()) {
  const dirs = [join(home, ".local", "bin"), join(home, "bin"), join(home, ".npm-global", "bin"), join(home, ".volta", "bin"), join(home, ".bun", "bin"), join(home, ".local", "share", "pnpm"), "/usr/local/bin", "/snap/bin"];
  try {
    const versions = join(home, ".nvm", "versions", "node");
    const newest = readdirSync(versions).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))[0];
    if (newest) dirs.unshift(join(versions, newest, "bin"));
  } catch {
    /* sin nvm */
  }
  return dirs;
}

/**
 * Suma al PATH del proceso lo que le falta de `candidates` (solo carpetas que existen). Adelante: en la terminal del
 * usuario su Node (nvm) le gana al del sistema, y acá tiene que ser igual.
 * @param {string[]} candidates
 * @returns {string[]} las que agregó
 */
export function addToPath(candidates) {
  const current = (process.env.PATH ?? "").split(delimiter).filter(Boolean);
  const have = new Set(current.map((p) => p.replace(/\/+$/, "")));
  const added = [];
  for (const p of candidates) {
    const k = p.replace(/\/+$/, "");
    if (!k || have.has(k) || !existsSync(p)) continue;
    have.add(k);
    added.push(p);
  }
  if (added.length) process.env.PATH = [...added, ...current].join(delimiter);
  return added;
}

function refreshUnixPath() {
  if (process.env[DONE] === "1") return [];
  process.env[DONE] = "1";
  return addToPath([...shellPath(), ...userBinDirs()]);
}
