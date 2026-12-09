import { spawn, spawnSync } from "node:child_process";
import { statSync } from "node:fs";
import { delimiter, extname, join } from "node:path";

/**
 * Ejecutar comandos sin inyección por shell.
 *
 * POSIX: spawn directo (sin shell).
 * Windows: los bins de npm son `.cmd`, que Node solo puede lanzar vía `cmd.exe`.
 * Se arma la línea escapando cada argumento para cmd (mismo criterio que cross-spawn),
 * así un valor con `&`, `|`, `%` o comillas llega literal y no ejecuta nada.
 */

const isWin = process.platform === "win32";
const CMD_META = /([()\][%!^"`<>&|;, *?])/g;

function escapeCmdCommand(command) {
  return String(command).replace(CMD_META, "^$1");
}

/** Escapa un argumento para `cmd.exe /s /c`; `shim` = el destino es un .cmd/.bat (doble parseo). */
export function escapeCmdArgument(arg, shim = true) {
  let s = String(arg);
  // Reglas de CommandLineToArgvW: duplicar backslashes antes de comillas y al final.
  s = s.replace(/(\\*)"/g, '$1$1\\"');
  s = s.replace(/(\\*)$/, "$1$1");
  s = `"${s}"`;
  s = s.replace(CMD_META, "^$1");
  if (shim) s = s.replace(CMD_META, "^$1");
  return s;
}

const isFile = (p) => {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
};
const resolved = new Map();

/**
 * En Windows, el archivo que corre un comando escrito sin extensión (`docker`, `npx`): lo busca como cmd.exe, en la
 * carpeta actual y en el PATH con las extensiones de PATHEXT. null si no está. Hace falta para saber si es un .exe o
 * un .cmd: un `docker` (docker.exe) que se lanzaba como si fuera un .cmd recibía los argumentos escapados dos veces
 * («docker: unknown command: docker ^run^») y la integración de SonarQube no conectaba.
 */
export function resolveWinCommand(command, env = process.env) {
  const path = env.PATH ?? env.Path ?? "";
  const key = `${command}|${path}`;
  if (resolved.has(key)) return resolved.get(key);
  const exts = (env.PATHEXT || ".COM;.EXE;.BAT;.CMD").split(";").filter(Boolean);
  const candidates = extname(command) ? [command] : exts.map((e) => command + e.toLowerCase());
  const dirs = /[\\/]/.test(command) ? [""] : [process.cwd(), ...path.split(delimiter).filter(Boolean)];
  let found = null;
  for (const dir of dirs) {
    found = candidates.map((c) => (dir ? join(dir, c) : c)).find(isFile) ?? null;
    if (found) break;
  }
  resolved.set(key, found);
  return found;
}

/** true si el comando es un .exe (escrito así, o sin extensión y lo que hay en el PATH es un .exe). */
function isExe(command) {
  if (/\.exe$/i.test(command)) return true;
  if (!isWin || extname(command)) return false;
  return /\.exe$/i.test(resolveWinCommand(command) ?? "");
}

/** true si en Windows hay que pasar por cmd.exe (los .cmd y .bat de npm, y lo que no se encuentra). */
function needsCmd(command) {
  return isWin && !isExe(command);
}

/** Línea para cmd.exe con cada argumento escapado (sirve también como línea de un .cmd). Un .exe se lee una sola vez. */
export function cmdLine(command, args) {
  const exe = isExe(command);
  return [escapeCmdCommand(command), ...args.map((a) => escapeCmdArgument(a, !exe))].join(" ");
}

/** Cómo lanzar en Windows un comando que pasa por cmd.exe: archivo + línea literal (sin re-escapar). */
export function cmdInvocation(command, args) {
  return { file: process.env.ComSpec || "cmd.exe", line: `/d /s /c "${cmdLine(command, args)}"` };
}

function toCmdInvocation(command, args) {
  const line = cmdLine(command, args);
  return {
    file: process.env.ComSpec || "cmd.exe",
    args: ["/d", "/s", "/c", `"${line}"`],
    windowsVerbatimArguments: true,
  };
}

/** spawnSync sin shell. Devuelve el resultado de Node tal cual. */
export function spawnSafeSync(command, args = [], options = {}) {
  if (needsCmd(command)) {
    const inv = toCmdInvocation(command, args);
    return spawnSync(inv.file, inv.args, {
      ...options,
      shell: false,
      windowsVerbatimArguments: true,
    });
  }
  return spawnSync(command, args, { ...options, shell: false });
}

/** spawn sin shell (para procesos en background). */
export function spawnSafe(command, args = [], options = {}) {
  if (needsCmd(command)) {
    const inv = toCmdInvocation(command, args);
    return spawn(inv.file, inv.args, {
      ...options,
      shell: false,
      windowsVerbatimArguments: true,
    });
  }
  return spawn(command, args, { ...options, shell: false });
}
