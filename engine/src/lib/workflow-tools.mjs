import { existsSync } from "node:fs";
import { delimiter, join } from "node:path";
import { spawnSafeSync } from "./spawn-safe.mjs";
import { spawnSync } from "node:child_process";
import { c } from "./ui.mjs";
import { ensureBoard } from "../board/store.mjs";
import { ensureSpecs } from "../specs/store.mjs";

/**
 * Herramientas de trabajo del proyecto. El tablero y las especificaciones son nativos de opensoma: no hay CLIs de
 * terceros que instalar (antes eran Backlog.md y OpenSpec).
 */
export const WORKFLOW_CLI_TOOLS = [];

/** Prepara en el proyecto el tablero (.opensoma/board) y las especificaciones (specs/). */
export function initWorkflowTools(targetDir) {
  ensureBoard(targetDir);
  console.log(c.green("  ✓") + " tablero  " + c.dim(join(targetDir, ".opensoma", "board")));
  ensureSpecs(targetDir);
  console.log(c.green("  ✓") + " especificaciones  " + c.dim(join(targetDir, "specs")));
}

/** Instala CLIs globales (hoy ninguna: queda para herramientas que sume un pack). */
export function installGlobalCliTools(tools = WORKFLOW_CLI_TOOLS) {
  for (const t of tools) {
    refreshPathAfterGlobalInstall();
    if (cliWorks(t)) continue;
    console.log(c.dim(`    npm install -g ${t.package}`));
    const r = runCli("npm", ["install", "-g", t.package], process.cwd());
    if (r.missing) throw new Error("npm no encontrado en PATH — instalá Node.js LTS (https://nodejs.org) y reiniciá la terminal");
    if (r.code !== 0) throw new Error(`npm install -g ${t.package} falló (exit ${r.code})`);
    console.log(c.green("  ✓") + ` ${t.label}`);
  }
}

function cliWorks(tool) {
  const r = runCli(resolveExecutable(tool.bin), ["--version"], process.cwd());
  return r.code === 0 && !r.missing;
}

/** npm prefix -g — on Windows bins live directly in that folder (*.cmd). */
let cachedNpmBinDir;
function npmGlobalBinDir() {
  // `npm prefix -g` tarda ~0,5 s y no cambia durante la ejecución.
  if (cachedNpmBinDir !== undefined) return cachedNpmBinDir;
  const r = spawnSafeSync("npm", ["prefix", "-g"], { encoding: "utf8", windowsHide: true });
  if (r.status !== 0 || !r.stdout?.trim()) {
    cachedNpmBinDir = null;
  } else {
    const prefix = r.stdout.trim();
    cachedNpmBinDir = process.platform === "win32" ? prefix : join(prefix, "bin");
  }
  return cachedNpmBinDir;
}

/** Windows: npm install -g does not refresh PATH in the same shell — prepend it. */
export function refreshPathAfterGlobalInstall() {
  const binDir = npmGlobalBinDir();
  if (!binDir || !existsSync(binDir)) return;
  const cur = process.env.PATH || "";
  if (!cur.split(delimiter).some((p) => p.toLowerCase() === binDir.toLowerCase())) {
    process.env.PATH = `${binDir}${delimiter}${cur}`;
  }
}

export function resolveExecutable(bin) {
  const globalBin = npmGlobalBinDir();
  if (globalBin) {
    const candidates = process.platform === "win32" ? [join(globalBin, `${bin}.cmd`), join(globalBin, `${bin}.exe`)] : [join(globalBin, bin)];
    for (const p of candidates) {
      if (existsSync(p)) return p;
    }
  }

  const isWin = process.platform === "win32";
  const r = spawnSync(isWin ? "where.exe" : "which", [bin], { encoding: "utf8", windowsHide: true });
  if (r.status === 0 && r.stdout?.trim()) {
    const found = r.stdout.trim().split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    // En Windows `where` lista también el script sh sin extensión, que no se puede ejecutar.
    const runnable = isWin ? found.filter((p) => /\.(cmd|bat|exe)$/i.test(p)) : found;
    const first = runnable.find((p) => existsSync(p));
    if (first) return first;
  }

  return bin;
}

/**
 * Versiones anteriores de opensoma escribían `mcp.servers.<nombre>` con `disabled`,
 * formato que OpenCode no reconoce. Se sube cada server un nivel y se pasa a `enabled`.
 */
export function migrateLegacyMcpServers(mcp) {
  const legacy = mcp.servers;
  if (!legacy || typeof legacy !== "object" || Array.isArray(legacy)) return;
  if (typeof legacy.type === "string") return; // un server llamado "servers", no el formato viejo
  for (const [name, server] of Object.entries(legacy)) {
    if (!server || typeof server !== "object" || mcp[name]) continue;
    const { disabled, cwd, ...rest } = server;
    mcp[name] = {
      ...rest,
      ...(cwd && cwd !== "." ? { cwd } : {}),
      enabled: disabled === undefined ? true : !disabled,
    };
  }
  delete mcp.servers;
}

export function runCli(cmd, args, cwd) {
  const result = spawnSafeSync(cmd, args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: process.env,
    windowsHide: true,
  });
  if (result.error && (result.error.code === "ENOENT" || /not found|ENOENT/i.test(String(result.error)))) {
    return { missing: true, code: 127, stdout: "", stderr: String(result.error) };
  }
  const stderr = result.stderr || "";
  const stdout = result.stdout || "";
  if (result.status === 1 && /no se reconoció|not recognized|command not found|ENOENT/i.test(stderr + stdout)) {
    return { missing: true, code: 127, stdout, stderr };
  }
  return { missing: false, code: result.status ?? 1, stdout, stderr };
}
