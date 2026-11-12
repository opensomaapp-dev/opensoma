import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, join } from "node:path";
import { spawnSafeSync } from "./spawn-safe.mjs";

/**
 * Servidores MCP que se bajan con npx (`command: npx`, `args: [-y, paquete@versión, …]`) para las herramientas que no
 * los pueden arrancar así.
 *
 * Codex arranca los servidores dentro de su sandbox y ahí npx no llega a bajar el paquete: el rol se queda sin esas
 * herramientas sin ningún error (probado con @playwright/mcp en Windows, con `npx`, `cmd /c npx` y `node npx-cli.js`;
 * con el paquete ya instalado, anda). opensoma lo instala una vez en ~/.opensoma/mcp-npx (fuera del sandbox) y le pasa
 * `node <ejecutable del paquete>`. Claude Code y Cursor lo arrancan bien con npx: a esas no se les cambia nada.
 */

const home = () =>
  process.env.OPENSOMA_HOME || (process.env.NODE_TEST_CONTEXT ? join(tmpdir(), `opensoma-test-${process.pid}`) : join(homedir(), ".opensoma"));

/** Sin versión fija (o @latest) se vuelve a instalar cada tanto, para no quedar con una vieja para siempre. */
const REFRESH_MS = 7 * 24 * 60 * 60 * 1000;
/** Flags de npx que no cambian qué se ejecuta. */
const NPX_FLAGS = new Set(["-y", "--yes", "-q", "--quiet"]);

/**
 * El paquete de un servidor `npx -y <paquete> …`: nombre, versión pedida y los argumentos del servidor.
 * null si no es npx o usa algo que no se sabe reproducir (--package, -c…).
 * @param {{ command: string|null, args?: string[] }} m
 */
export function npxPackage(m) {
  if (!m.command || !/^npx(\.cmd)?$/i.test(basename(m.command))) return null;
  const args = m.args ?? [];
  let i = 0;
  while (i < args.length && NPX_FLAGS.has(args[i])) i++;
  const spec = args[i];
  if (!spec || spec.startsWith("-")) return null;
  // @scope/nombre@1.2.3 | nombre@1.2.3 | nombre
  const at = spec.indexOf("@", spec.startsWith("@") ? 1 : 0);
  const name = at > 0 ? spec.slice(0, at) : spec;
  const version = at > 0 ? spec.slice(at + 1) : null;
  return { spec, name, version, rest: args.slice(i + 1) };
}

/** Instala el paquete con npm en esa carpeta. true si quedó instalado. */
function npmInstall(dir, spec) {
  mkdirSync(dir, { recursive: true });
  const r = spawnSafeSync("npm", ["install", "--prefix", dir, "--no-audit", "--no-fund", "--silent", spec], {
    encoding: "utf8",
    windowsHide: true,
    timeout: 5 * 60_000,
  });
  return r.status === 0;
}

/**
 * El mismo servidor, pero con el paquete instalado por opensoma (`node <bin> …`). Si no es un servidor de npx o no se
 * pudo instalar, vuelve tal cual (la herramienta lo intenta con npx, como antes).
 * @template {{ command: string|null, args: string[], env: Record<string, string> }} T
 * @param {T} m
 * @param {{ install?: (dir: string, spec: string) => boolean, now?: number }} [opts]
 * @returns {T}
 */
export function preinstalledNpx(m, { install = npmInstall, now = Date.now() } = {}) {
  const p = npxPackage(m);
  if (!p) return m;
  const dir = join(home(), "mcp-npx", p.spec.replace(/[\\/:*?"<>|@]+/g, "_"));
  const pkgJson = join(dir, "node_modules", ...p.name.split("/"), "package.json");
  const pinned = p.version && p.version !== "latest";
  const stamp = join(dir, ".instalado");
  const stale = !existsSync(pkgJson) || (!pinned && (!existsSync(stamp) || now - statSync(stamp).mtimeMs > REFRESH_MS));
  if (stale) {
    if (!install(dir, p.spec) && !existsSync(pkgJson)) return m;
    writeFileSync(stamp, new Date(now).toISOString());
  }
  try {
    const pkg = JSON.parse(readFileSync(pkgJson, "utf8"));
    const short = p.name.split("/").pop();
    const rel = typeof pkg.bin === "string" ? pkg.bin : (pkg.bin?.[short] ?? Object.values(pkg.bin ?? {})[0]);
    if (!rel) return m;
    return {
      ...m,
      command: process.execPath,
      args: [join(dir, "node_modules", ...p.name.split("/"), rel), ...p.rest],
      // Dentro de opensoma Studio el ejecutable es el de Electron: así corre como Node y no abre otra ventana
      env: { ...m.env, ...(process.versions.electron ? { ELECTRON_RUN_AS_NODE: "1" } : {}) },
    };
  } catch {
    return m;
  }
}
