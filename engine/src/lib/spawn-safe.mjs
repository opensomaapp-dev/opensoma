import { spawn, spawnSync } from "node:child_process";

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

/** true si en Windows hay que pasar por cmd.exe (todo lo que no sea un .exe explícito). */
function needsCmd(command) {
  return isWin && !/\.exe$/i.test(command);
}

/** Línea para cmd.exe con cada argumento escapado (sirve también como línea de un .cmd). Un .exe se lee una sola vez. */
export function cmdLine(command, args) {
  return [escapeCmdCommand(command), ...args.map((a) => escapeCmdArgument(a, !/\.exe$/i.test(command)))].join(" ");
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
