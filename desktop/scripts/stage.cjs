// Prepara build/opensoma: lo que viaja dentro del instalador (resources/opensoma), con la misma forma que el repo
// para que el motor y el panel encuentren todo igual que en desarrollo:
//   engine/  bin/ src/ pack/ package.json node_modules/   ← el motor, solo dependencias de producción
//   panel/   server.js  .next-instalador/  node_modules/  public/ scripts/ messages/   ← el panel ya compilado
//
// El panel va en modo **«standalone»** de Next: `next build` deja, además del armado, la lista exacta de archivos de
// `node_modules` que el panel usa al correr y un `server.js` que lo arranca. Así el instalador lleva unos 5 mil
// archivos en vez de los 51 mil del `node_modules` entero (lucide, date-fns, el compilador de Next…), que era lo que
// hacía eterna la instalación en Windows: copiar miles de archivos chicos, con el antivirus mirando cada uno.
//
// Uso: node scripts/stage.cjs   (lo corre `npm run dist` / `npm run dist:linux`). **Compila el panel solo**, en
// `panel/.next-instalador` (o la carpeta de SKILLFORGE_DIST): no toca el `.next` que usa opensoma abierto desde el
// código, así que se puede armar el instalador con la app abierta. Al final **arranca el panel armado y le pide cada
// pantalla**: si falta un archivo, falla acá y no en la PC de quien instala.
//   OPENSOMA_SIN_COMPILAR=1   usa lo que ya está compilado en esa carpeta (para probar este script)
//   SKILLFORGE_SIN_TIPOS=1    compila sin la revisión de tipos
const { spawn, spawnSync } = require("node:child_process");
const { randomBytes } = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { freePort, waitReady, TOKEN_HEADER } = require("../lib/server.cjs");

const ROOT = path.resolve(__dirname, "..", "..");
const ENGINE = path.join(ROOT, "engine");
const PANEL = path.join(ROOT, "panel");
const OUT = path.join(__dirname, "..", "build", "opensoma");
const DIST = process.env.SKILLFORGE_DIST || ".next-instalador";
if ([".next", ".next-nuevo"].includes(DIST) || DIST.startsWith(".next-viejo-")) throw new Error(`El instalador no se arma sobre panel/${DIST}: esa carpeta es de opensoma abierto desde el código`);
const STANDALONE = path.join(PANEL, DIST, "standalone", "panel");
// Lo que Next suma al panel «standalone» porque el código lo nombra y la app instalada no usa
const SKIP = ["src", ".cursor", "AGENTS.md", "CLAUDE.md", "README.md", "components.json", "eslint.config.mjs", ".gitignore", "postcss.config.mjs", "package-lock.json"];
// Paquetes que alguien busca por su ruta en `panel/node_modules` sin que Next lo vea: opensoma, para el código QR
// (`main.cjs`), y el diálogo de archivos del sistema, que corre en un proceso aparte (`panel/scripts/native-pick-cli.cjs`).
// Van enteros, con lo que necesitan.
const EXTRA = ["qrcode", "@bindrs/rfd"];
// Archivos que el panel sirve leyéndolos de `node_modules` (el editor de código y el lector de PDF)
const SERVED = [path.join("monaco-editor", "min", "vs"), path.join("pdfjs-dist", "build", "pdf.worker.min.mjs")];

function copy(from, to, { skip = [], dereference = false } = {}) {
  fs.cpSync(from, to, {
    recursive: true,
    dereference,
    filter: (src) => !skip.some((s) => path.relative(from, src).split(path.sep)[0] === s),
  });
}

function npmCi(dir) {
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  const r = spawnSync(npm, ["ci", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund"], { cwd: dir, stdio: "inherit", shell: process.platform === "win32" });
  if (r.status !== 0) throw new Error(`npm ci falló en ${dir}`);
}

/** Compila el panel en `panel/<DIST>`, en modo «standalone». */
function buildPanel() {
  const nextCli = path.join(PANEL, "node_modules", "next", "dist", "bin", "next");
  if (!fs.existsSync(nextCli)) throw new Error("Faltan las dependencias del panel: corré `npm run install:all` en la raíz");
  console.log(`\nCompilando el panel en panel/${DIST} (unos minutos)…`);
  const r = spawnSync(process.execPath, [nextCli, "build"], { cwd: PANEL, stdio: "inherit", windowsHide: true, env: { ...process.env, SKILLFORGE_DIST: DIST, OPENSOMA_STANDALONE: "1", NEXT_TELEMETRY_DISABLED: "1" } });
  if (r.status !== 0) throw new Error("No se pudo compilar el panel (mirá el error de arriba)");
}

/** Un paquete de `panel/node_modules` con todo lo que necesita (sus `dependencies`, y las de esas). */
function withDeps(name, seen = new Set(), from = PANEL, done = new Set()) {
  // Como lo busca Node: primero en el `node_modules` del paquete que lo pide, después en el del panel
  const dir = [path.join(from, "node_modules", name), path.join(PANEL, "node_modules", name)].find((d) => fs.existsSync(path.join(d, "package.json")));
  if (!dir) {
    if (from === PANEL) throw new Error(`Falta ${name} en panel/node_modules`);
    return seen; // una dependencia opcional que no se instaló
  }
  if (done.has(dir)) return seen;
  done.add(dir);
  // Solo se anotan los de arriba: los anidados viajan adentro del paquete que los trae
  if (path.dirname(dir) === path.join(PANEL, "node_modules") || path.dirname(path.dirname(dir)) === path.join(PANEL, "node_modules")) seen.add(path.relative(path.join(PANEL, "node_modules"), dir));
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
  for (const dep of Object.keys({ ...pkg.dependencies, ...pkg.optionalDependencies })) withDeps(dep, seen, dir, done);
  return seen;
}

/** Los paquetes de una carpeta `node_modules` que traen un complemento nativo (`.node`): [nombre, carpeta]. */
function nativePackages(nm) {
  const out = new Map();
  const walk = (dir, pkg) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p, fs.existsSync(path.join(p, "package.json")) ? p : pkg);
      else if (pkg && e.name.endsWith(".node")) out.set(path.relative(nm, pkg), pkg);
    }
  };
  if (fs.existsSync(nm)) walk(nm, null);
  return [...out];
}

const count = (dir) => {
  let files = 0;
  let bytes = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      const sub = count(p);
      files += sub.files;
      bytes += sub.bytes;
    } else {
      files += 1;
      bytes += fs.statSync(p).size;
    }
  }
  return { files, bytes };
};

const get = (port, route, token) =>
  new Promise((resolve, reject) => {
    const req = http.get({ host: "127.0.0.1", port, path: route, timeout: 60_000, headers: { [TOKEN_HEADER]: token } }, (res) => {
      res.resume();
      res.on("end", () => resolve(res.statusCode));
    });
    req.on("error", reject);
    req.on("timeout", () => req.destroy(new Error("no respondió")));
  });

/**
 * La prueba: arranca el panel armado como lo arranca la app (`server.js`), sobre un proyecto vacío en una carpeta
 * temporal, y le pide cada pantalla y lo que sirve desde `node_modules`. Una dependencia que haya quedado afuera da
 * un error 500 (o el panel ni arranca) y el armado se corta.
 */
async function smoke(panelOut) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "opensoma-armado-"));
  const project = path.join(tmp, "proyecto");
  fs.mkdirSync(project);
  const port = await freePort();
  const token = randomBytes(16).toString("hex");
  let log = "";
  const child = spawn(process.execPath, [path.join(panelOut, "server.js")], {
    cwd: panelOut,
    env: { ...process.env, PORT: String(port), HOSTNAME: "127.0.0.1", SKILLFORGE_PROJECT_ROOT: project, OPENSOMA_HOME: path.join(tmp, "home"), OPENSOMA_STUDIO: "1", OPENSOMA_PANEL_TOKEN: token, NEXT_TELEMETRY_DISABLED: "1" },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
    // En Linux y macOS, en su propia sesión, sin la terminal de quien arma: el panel averigua el PATH de la persona
    // con un `bash -i`, y un bash interactivo que toca la terminal desde un proceso de fondo **frena todo el armado**
    // (queda «Stopped», sin error, y en `dist` sigue el instalador anterior). La app instalada no tiene terminal.
    detached: process.platform !== "win32",
  });
  let alive = true;
  child.on("exit", () => (alive = false));
  for (const s of [child.stdout, child.stderr]) s.on("data", (d) => (log += d));
  const bad = [];
  try {
    await waitReady(port, project, { isAlive: () => alive, token, timeoutMs: 90_000 });
    const routes = Object.values(JSON.parse(fs.readFileSync(path.join(panelOut, DIST, "app-path-routes-manifest.json"), "utf8")));
    // Las pantallas (sin las que llevan un dato en la dirección), más lo que el panel lee de node_modules
    const pages = [...new Set(routes.filter((r) => !r.startsWith("/api/") && !r.includes("[") && !r.startsWith("/_")))];
    for (const route of [...pages, "/api/monaco/loader.js", "/api/pdf-worker", "/api/tools", "/api/shared-board"]) {
      const status = await get(port, route, token).catch((err) => err.message);
      // (una pantalla que el armado dice tener y contesta «no encontrada» también es un armado roto: pasó en Linux con
      // la de editar el equipo, y la prueba lo dejaba pasar porque solo miraba los errores 500)
      if (typeof status !== "number" || status >= 500 || (status === 404 && pages.includes(route))) bad.push(`${route} → ${status}`);
    }
    console.log(`Prueba del panel armado: ${pages.length} pantallas${bad.length ? `, ${bad.length} con error` : ", todas responden"}`);
    // Y cada paquete que el panel carga por fuera de su código (los que Next no empaqueta, con sus complementos
    // nativos) tiene que abrir desde donde quedó
    const externals = path.join(panelOut, DIST, "node_modules");
    const load = [...(fs.existsSync(externals) ? fs.readdirSync(externals).map((n) => path.join(externals, n)) : []), ...EXTRA.map((n) => path.join(panelOut, "node_modules", n))];
    const r = spawnSync(process.execPath, ["-e", "for (const p of JSON.parse(process.argv[1])) { try { require(p); } catch (e) { console.log(p + ' → ' + String(e.message).split('\\n').slice(0, 2).join(' ')); } }", JSON.stringify(load)], { encoding: "utf8", windowsHide: true, env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" } });
    bad.push(...String(r.stdout).split("\n").filter(Boolean));
    console.log(`Paquetes que el panel carga aparte: ${load.length}${r.stdout.trim() ? ", con error" : ", todos abren"}`);
  } catch (err) {
    bad.push(err.message);
  } finally {
    if (alive) {
      if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true });
      else {
        // A todo su grupo: el panel deja procesos hijos (los del motor)
        try {
          process.kill(-child.pid, "SIGTERM");
        } catch {
          child.kill("SIGTERM");
        }
      }
    }
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
  if (bad.length) throw new Error(`El panel armado no anda:\n  ${bad.join("\n  ")}\n${log.split("\n").slice(-25).join("\n")}`);
}

/**
 * Saca de `dist` los instaladores de esta plataforma de un armado anterior. Si este armado se corta, que no quede
 * uno viejo con cara de recién hecho (pasó: se instaló el `.deb` anterior creyendo que era el nuevo).
 */
function dropOldInstallers() {
  const dist = path.join(__dirname, "..", "dist");
  // También los del nombre anterior («opensoma Studio»): ya no se arman, y si quedan en `dist` se copian junto al
  // nuevo con fecha de hoy y parecen recién hechos
  const mine = process.platform === "win32" ? /^opensoma-(Studio-)?Setup-.*\.exe(\.blockmap)?$/i : /^opensoma[-_].*(\.deb|\.AppImage)$/i;
  let names = [];
  try {
    names = fs.readdirSync(dist);
  } catch {
    return; // todavía no se armó ninguno
  }
  for (const name of names) if (mine.test(name)) fs.rmSync(path.join(dist, name), { force: true });
}

/**
 * ¿Están todos los archivos del motor y del panel? Se le pregunta a git cuáles que están en el repositorio faltan en
 * la carpeta. Pasó en Linux: la copia del código a WSL se hacía con `rsync --exclude build`, que no saca solo la
 * carpeta del armado sino **cualquier** carpeta llamada `build`, y se llevaba la pantalla de armar y editar un equipo
 * (`panel/src/app/(app)/teams/build`). El instalador salía igual, y esa pantalla daba «no encontrada». Sin git (o
 * fuera de un repositorio) no se puede saber: sigue.
 * @returns {string[]}  los que faltan
 */
function missingSources() {
  const r = spawnSync("git", ["ls-files", "--deleted", "--", "engine", "panel"], { cwd: ROOT, encoding: "utf8", windowsHide: true });
  if (r.status !== 0) return [];
  return String(r.stdout).split("\n").map((l) => l.trim()).filter(Boolean);
}

async function main() {
  const missing = missingSources();
  if (missing.length) {
    throw new Error(
      `A esta copia del código le ${missing.length === 1 ? "falta un archivo que está" : `faltan ${missing.length} archivos que están`} en git:\n` +
        missing.slice(0, 15).map((f) => `  ${f}`).join("\n") +
        (missing.length > 15 ? `\n  … y ${missing.length - 15} más` : "") +
        "\nSi la copiaste (por ejemplo a WSL), volvé a copiarla con el comando de docs/es/escritorio/instalador-linux.md. Si borraste algo a propósito, hacé el commit.",
    );
  }
  dropOldInstallers();
  if (process.env.OPENSOMA_SIN_COMPILAR !== "1") buildPanel();
  if (!fs.existsSync(path.join(STANDALONE, "server.js"))) throw new Error(`Falta el panel compilado en panel/${DIST}/standalone: sacá OPENSOMA_SIN_COMPILAR`);

  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });

  // Motor (en engine/, como en el repositorio)
  const engineOut = path.join(OUT, "engine");
  for (const d of ["bin", "src", "pack"]) copy(path.join(ENGINE, d), path.join(engineOut, d));
  for (const f of ["package.json", "package-lock.json"]) {
    if (fs.existsSync(path.join(ENGINE, f))) fs.copyFileSync(path.join(ENGINE, f), path.join(engineOut, f));
  }
  npmCi(engineOut);

  // El panel: lo que Next marcó como necesario. Los accesos directos que deja (en Windows, uniones con la ruta de
  // esta PC) se copian como carpetas de verdad: adentro del instalador no puede haber un acceso a esta máquina.
  const panelOut = path.join(OUT, "panel");
  copy(STANDALONE, panelOut, { skip: SKIP, dereference: true });
  // Lo que «standalone» no trae: lo que baja el navegador y la carpeta pública
  copy(path.join(PANEL, DIST, "static"), path.join(panelOut, DIST, "static"));
  for (const d of ["public", "scripts"]) copy(path.join(PANEL, d), path.join(panelOut, d));
  for (const name of EXTRA.flatMap((p) => [...withDeps(p)])) {
    const to = path.join(panelOut, "node_modules", name);
    if (!fs.existsSync(to)) copy(path.join(PANEL, "node_modules", name), to, { dereference: true });
  }
  // Los complementos nativos van con su paquete entero: Next anota el `.node` pero no las librerías que ese archivo
  // carga al abrirse (las `.dll` de sharp), y sin ellas falla recién cuando alguien adjunta una imagen
  for (const [name, dir] of nativePackages(path.join(panelOut, "node_modules"))) {
    const from = path.join(PANEL, "node_modules", name);
    if (fs.existsSync(from) && !name.includes(`node_modules${path.sep}`)) copy(from, dir, { dereference: true });
  }
  for (const rel of SERVED) {
    const to = path.join(panelOut, "node_modules", rel);
    if (!fs.existsSync(to)) copy(path.join(PANEL, "node_modules", rel), to, { dereference: true });
  }

  await smoke(panelOut);
  const size = count(OUT);
  console.log(`\nListo: ${OUT} (${size.files} archivos, ${Math.round(size.bytes / 1e6)} MB)`);
}

main().catch((err) => {
  console.error(`\n${err.message}`);
  process.exit(1);
});
