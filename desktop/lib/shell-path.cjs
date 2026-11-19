const { execFile } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

/**
 * macOS y Linux: una app abierta desde el menú del escritorio **no trae el PATH de la terminal**. Lo que el perfil
 * agrega solo en terminales interactivas (nvm y, con él, Node y todo lo instalado con `npm install -g`: Codex,
 * OpenCode, Kilo Code…; a veces `~/.local/bin`) no está, y esas herramientas figuran como «no instalada».
 *
 * Acá se le pregunta el PATH a la terminal del usuario (`$SHELL -ilc`) **sin frenar la ventana**, y se suman al
 * proceso las carpetas que falten: lo heredan el panel, las sesiones y las consultas de herramientas. Es lo mismo que
 * hace el motor (`engine/src/lib/system-path.mjs`), pero ahí es de a un proceso y esperando; hecho acá, una vez, los
 * procesos que lanza opensoma ya arrancan con el PATH completo (la marca `OPENSOMA_SHELL_PATH` les avisa).
 * En Windows no hace nada: el PATH guardado lo relee el motor.
 */
const MARK = "__OPENSOMA_PATH__";

/** Lo que imprimió la terminal → las carpetas del PATH (el perfil puede imprimir cosas propias antes o después). */
function parseShellPath(out) {
  const m = String(out).match(new RegExp(`${MARK}([\\s\\S]*?)${MARK}`));
  return m ? m[1].split(path.delimiter).map((p) => p.trim()).filter(Boolean) : [];
}

/** Carpetas donde las herramientas se instalan en la carpeta del usuario, por si la terminal no contestó. */
function userBinDirs(home = os.homedir()) {
  const dirs = [path.join(home, ".local", "bin"), path.join(home, "bin"), path.join(home, ".npm-global", "bin"), path.join(home, ".volta", "bin"), path.join(home, ".bun", "bin"), path.join(home, ".local", "share", "pnpm"), "/usr/local/bin", "/snap/bin"];
  try {
    const versions = path.join(home, ".nvm", "versions", "node");
    const newest = fs.readdirSync(versions).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))[0];
    if (newest) dirs.unshift(path.join(versions, newest, "bin"));
  } catch {
    /* sin nvm */
  }
  return dirs;
}

/** Suma al PATH lo que falta (solo carpetas que existen), adelante: como en la terminal, el Node del usuario gana. */
function addToPath(candidates, env = process.env) {
  const current = (env.PATH ?? "").split(path.delimiter).filter(Boolean);
  const have = new Set(current.map((p) => p.replace(/\/+$/, "")));
  const added = [];
  for (const p of candidates) {
    const k = p.replace(/\/+$/, "");
    if (!k || have.has(k) || !fs.existsSync(p)) continue;
    have.add(k);
    added.push(p);
  }
  if (added.length) env.PATH = [...added, ...current].join(path.delimiter);
  return added;
}

/**
 * @param {{ platform?: string, env?: NodeJS.ProcessEnv, execFileImpl?: typeof execFile, home?: string, timeoutMs?: number }} [deps]
 * @returns {Promise<string[]>} las carpetas que sumó
 */
function loadShellPath({ platform = process.platform, env = process.env, execFileImpl = execFile, home = os.homedir(), timeoutMs = 5000 } = {}) {
  if (platform === "win32" || env.OPENSOMA_SHELL_PATH === "1") return Promise.resolve([]);
  return new Promise((resolve) => {
    const done = (fromShell) => {
      env.OPENSOMA_SHELL_PATH = "1";
      resolve(addToPath([...fromShell, ...userBinDirs(home)], env));
    };
    try {
      execFileImpl(env.SHELL || "/bin/bash", ["-ilc", `printf '${MARK}%s${MARK}' "$PATH"`], { timeout: timeoutMs, windowsHide: true, env }, (_err, stdout) => done(parseShellPath(stdout ?? "")));
    } catch {
      done([]);
    }
  });
}

module.exports = { loadShellPath, parseShellPath, userBinDirs, addToPath };
