const { spawn, spawnSync } = require("node:child_process");
const { randomBytes } = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");

/**
 * El panel de opensoma (Next, carpeta panel/) corriendo para un proyecto, en un puerto libre de 127.0.0.1.
 * Se lanza con el mismo ejecutable de la app como Node (ELECTRON_RUN_AS_NODE), así no hace falta Node instalado.
 */

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.unref();
    s.on("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

/**
 * El encabezado con la credencial de la API del panel. opensoma genera una al azar en cada arranque del panel
 * (`startPanel`) y el panel rechaza los pedidos a su API que no la traigan: así otro programa de la PC que encuentre
 * el puerto no puede usarla. La ventana la manda sola (`main.cjs` la agrega a cada pedido hacia un panel suyo).
 */
const TOKEN_HEADER = "x-opensoma-token";

/** Espera a que el panel responda /api/project con el proyecto pedido. */
function waitReady(port, projectRoot, { timeoutMs = 120_000, isAlive = () => true, token = null } = {}) {
  const deadline = Date.now() + timeoutMs;
  const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
  return new Promise((resolve, reject) => {
    const tick = () => {
      if (!isAlive()) return reject(new Error("El panel se cerró al arrancar (mirá el registro)."));
      if (Date.now() > deadline) return reject(new Error("El panel tardó demasiado en arrancar."));
      const req = http.get({ host: "127.0.0.1", port, path: "/api/project", timeout: 3000, headers: token ? { [TOKEN_HEADER]: token } : {} }, (res) => {
        let body = "";
        res.on("data", (d) => (body += d));
        res.on("end", () => {
          try {
            const j = JSON.parse(body);
            if (j.app === "opensoma-panel" && same(j.projectRoot, projectRoot)) return resolve();
          } catch {}
          setTimeout(tick, 400);
        });
      });
      req.on("error", () => setTimeout(tick, 400));
      req.on("timeout", () => req.destroy());
    };
    tick();
  });
}

/** Lo más nuevo que hay en estas carpetas o archivos (sin node_modules ni carpetas ocultas). */
function newestMtime(paths) {
  let newest = 0;
  const walk = (p) => {
    let st;
    try {
      st = fs.statSync(p);
    } catch {
      return;
    }
    if (st.isDirectory()) {
      for (const name of fs.readdirSync(p)) if (name !== "node_modules" && !name.startsWith(".")) walk(path.join(p, name));
    } else newest = Math.max(newest, st.mtimeMs);
  };
  paths.forEach(walk);
  return newest;
}

const NEW_DIR = ".next-nuevo";
const READY = "LISTO";

/**
 * ¿El panel armado (.next) es más viejo que su código? (opensoma se actualizó o se cambió el panel). Mira el panel y
 * el motor que importa (../src). Si ya hay una versión nueva armada y lista, no hace falta armar otra.
 */
function isPanelStale(panelRoot) {
  // La app instalada trae el panel ya armado y **sin su código** (`src`): no hay de dónde rearmarlo. Sin esto, la
  // instalada se creía desactualizada (el armado del instalador copia `public` y el motor después que `.next`, y
  // quedan con fecha más nueva) y en cada apertura lanzaba un `next build` condenado a fallar; en Linux, donde la
  // carpeta de la app es de solo lectura, ni siquiera podía crear la carpeta y el proyecto no abría.
  if (!fs.existsSync(path.join(panelRoot, "src"))) return false;
  const buildId = path.join(panelRoot, ".next", "BUILD_ID");
  // Sin build (nunca se armó o se cortó a la mitad): mientras tanto corre `next dev`, y se arma en segundo plano
  if (!fs.existsSync(buildId)) return !hasNewBuild(panelRoot);
  const sources = ["src", "public", "next.config.ts", "package.json", "postcss.config.mjs"].map((x) => path.join(panelRoot, x));
  const newest = newestMtime([...sources, path.join(panelRoot, "..", "engine", "src")]);
  const ready = path.join(panelRoot, NEW_DIR, READY);
  const built = Math.max(fs.statSync(buildId).mtimeMs, fs.existsSync(ready) ? fs.statSync(ready).mtimeMs : 0);
  return newest > built;
}

/**
 * Saca los accesos directos de una carpeta de compilación del panel, sin seguirlos. Next deja en
 * `<carpeta>/node_modules/` un acceso (en Windows, una unión) por cada paquete que no empaqueta (sharp, mammoth,
 * exceljs…), apuntando al paquete de verdad en `panel/node_modules`. Dentro de Electron, `fs.rm` recursivo **sigue**
 * esas uniones y vacía los paquetes: el panel en uso se queda sin ellos y el próximo armado falla («Can't resolve
 * 'sharp'»). Por eso van primero, de a uno.
 * @returns {boolean} `false` si quedó alguno sin sacar (entonces esa carpeta no se borra)
 */
function unlinkBuildLinks(dir) {
  const nm = path.join(dir, "node_modules");
  let names;
  try {
    names = fs.readdirSync(nm);
  } catch {
    return true; // sin esa carpeta no hay accesos
  }
  let clean = true;
  for (const name of names) {
    const p = path.join(nm, name);
    try {
      if (!fs.lstatSync(p).isSymbolicLink()) continue;
    } catch {
      continue;
    }
    try {
      fs.unlinkSync(p);
    } catch {
      try {
        fs.rmdirSync(p); // una unión es una carpeta: sin `recursive` solo saca el acceso
      } catch {
        clean = false;
      }
    }
  }
  return clean;
}

/**
 * Borra una carpeta de compilación del panel (`.next-nuevo` a medias, un `.next-viejo-*`): primero sus accesos
 * directos (`unlinkBuildLinks`) y después lo demás. Con `later`, lo pesado se borra sin esperar.
 */
function removeBuild(dir, { later = false } = {}) {
  if (!fs.existsSync(dir)) return;
  // Si un acceso no se pudo sacar, no se borra nada: mejor una carpeta de más que un paquete vacío
  if (!unlinkBuildLinks(dir)) return;
  if (later) fs.rm(dir, { recursive: true, force: true }, () => {});
  else fs.rmSync(dir, { recursive: true, force: true });
}

/** ¿Hay una versión nueva del panel armada, esperando para usarse? */
function hasNewBuild(panelRoot) {
  return fs.existsSync(path.join(panelRoot, NEW_DIR, READY)) && fs.existsSync(path.join(panelRoot, NEW_DIR, "BUILD_ID"));
}

/**
 * Arma la versión nueva del panel en `.next-nuevo`, sin tocar el `.next` que está usando el panel abierto (se puede
 * seguir trabajando mientras tanto). Reusa la caché de compilación del armado anterior (se mueve, no se copia) y se
 * saltea la revisión de tipos. Al terminar bien deja la marca LISTO: `useNewBuild` la pone en uso.
 * @returns {Promise<{ ok: boolean, error?: string }>}
 */
function buildPanel({ panelRoot, logFile, nodeExe = process.execPath, runAsNode = Boolean(process.versions.electron) }) {
  const nextCli = path.join(panelRoot, "node_modules", "next", "dist", "bin", "next");
  const target = path.join(panelRoot, NEW_DIR);
  const cache = path.join(panelRoot, ".next", "cache");
  // Si la carpeta del panel no se puede escribir (una instalación de solo lectura), no hay armado: se informa, sin
  // tirar un error que corte lo que esté haciendo quien llamó (abrir un proyecto)
  try {
    removeBuild(target);
    fs.mkdirSync(target, { recursive: true });
    fs.mkdirSync(path.dirname(logFile), { recursive: true });
  } catch (err) {
    return Promise.resolve({ ok: false, error: err.message });
  }
  // `next start` no usa la caché: se lleva al armado nuevo (renombrar es instantáneo)
  try {
    if (fs.existsSync(cache)) fs.renameSync(cache, path.join(target, "cache"));
  } catch {
    /* sin caché: arma de cero */
  }
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  const log = fs.openSync(logFile, "a");
  fs.writeSync(log, `\n[${new Date().toISOString()}] next build en ${NEW_DIR} (el panel estaba desactualizado)\n`);
  const started = Date.now();
  return new Promise((resolve) => {
    const child = spawn(nodeExe, [nextCli, "build"], {
      cwd: panelRoot,
      env: { ...process.env, ...(runAsNode ? { ELECTRON_RUN_AS_NODE: "1" } : {}), NEXT_TELEMETRY_DISABLED: "1", SKILLFORGE_DIST: NEW_DIR, SKILLFORGE_SIN_TIPOS: "1" },
      stdio: ["ignore", log, log],
      windowsHide: true,
    });
    fs.closeSync(log);
    const fail = (error) => {
      // Se devuelve la caché a su lugar y se descarta el armado a medias
      try {
        if (!fs.existsSync(cache) && fs.existsSync(path.join(target, "cache"))) fs.renameSync(path.join(target, "cache"), cache);
      } catch {}
      removeBuild(target);
      resolve({ ok: false, error });
    };
    child.on("error", (err) => fail(err.message));
    child.on("exit", (code) => {
      if (code !== 0) return fail(`next build terminó con ${code} (mirá el registro del panel)`);
      fs.writeFileSync(path.join(target, READY), new Date().toISOString());
      try {
        fs.appendFileSync(logFile, `[${new Date().toISOString()}] panel nuevo listo en ${Math.round((Date.now() - started) / 1000)} s\n`);
      } catch {}
      resolve({ ok: true });
    });
  });
}

/**
 * Pantalla con la que abre el panel: Inicio. Si el panel armado es anterior a esa pantalla (opensoma se actualizó y
 * la versión nueva se está armando todavía), abre en Equipo para no mostrar "no encontrada".
 */
function startRoute(panelRoot) {
  try {
    const routes = JSON.parse(fs.readFileSync(path.join(panelRoot, ".next", "app-path-routes-manifest.json"), "utf8"));
    return Object.values(routes).includes("/home") ? "/home" : "/sessions";
  } catch {
    return "/home"; // sin build: `next dev` arma cualquier pantalla
  }
}

/**
 * Pone en uso la versión nueva (con los paneles apagados: cambia la carpeta que usan). Es un cambio de nombre de
 * carpetas: instantáneo. La versión anterior se borra en segundo plano.
 */
function useNewBuild(panelRoot) {
  if (!hasNewBuild(panelRoot)) return false;
  const current = path.join(panelRoot, ".next");
  const old = path.join(panelRoot, `.next-viejo-${Date.now()}`);
  if (fs.existsSync(current)) fs.renameSync(current, old);
  fs.renameSync(path.join(panelRoot, NEW_DIR), current);
  fs.rmSync(path.join(current, READY), { force: true });
  removeBuild(old, { later: true });
  // Restos de cambios anteriores que no se pudieron borrar
  for (const name of fs.readdirSync(panelRoot)) {
    if (name.startsWith(".next-viejo-") && path.join(panelRoot, name) !== old) removeBuild(path.join(panelRoot, name), { later: true });
  }
  return true;
}

/**
 * Arranca el panel. En la app instalada, con su `server.js` (el panel viene armado en modo «standalone»: trae solo
 * los archivos de `node_modules` que usa al correr, sin el `next` de línea de comandos; ver `scripts/stage.cjs`).
 * Desde el código: `next start` si hay build (rápido); si no, `next dev`.
 * @returns {Promise<{url: string, port: number, stop: () => void, child: import("node:child_process").ChildProcess}>}
 */
async function startPanel({ panelRoot, projectRoot, logFile, nodeExe = process.execPath, runAsNode = Boolean(process.versions.electron) }) {
  const nextCli = path.join(panelRoot, "node_modules", "next", "dist", "bin", "next");
  const standalone = path.join(panelRoot, "server.js");
  const mode = fs.existsSync(standalone) ? "standalone" : fs.existsSync(path.join(panelRoot, ".next", "BUILD_ID")) ? "start" : "dev";
  if (mode !== "standalone" && !fs.existsSync(nextCli)) throw new Error(`Falta el panel (${nextCli}). Corré npm install en panel/.`);
  const port = await freePort();
  const token = randomBytes(32).toString("hex");
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  const log = fs.openSync(logFile, "a");
  fs.writeSync(log, `\n[${new Date().toISOString()}] next ${mode} :${port} — ${projectRoot}\n`);
  const child = spawn(nodeExe, mode === "standalone" ? [standalone] : [nextCli, mode, "-p", String(port), "-H", "127.0.0.1"], {
    cwd: panelRoot,
    env: {
      ...process.env,
      // `server.js` toma el puerto y la dirección de acá (en Linux HOSTNAME ya viene con el nombre de la PC: se pisa,
      // así el panel escucha solo en esta máquina)
      ...(mode === "standalone" ? { PORT: String(port), HOSTNAME: "127.0.0.1" } : {}),
      // El idioma de la PC con el mismo criterio que el menú de opensoma: el panel lo usa con «El de la PC»
      OPENSOMA_LOCALE: require("./i18n.cjs").locale(),
      ...(runAsNode ? { ELECTRON_RUN_AS_NODE: "1" } : {}),
      SKILLFORGE_PROJECT_ROOT: projectRoot,
      OPENSOMA_STUDIO: "1",
      // La credencial de la API para este arranque (el panel la saca de su entorno apenas la lee: ver `panel-token.ts`)
      OPENSOMA_PANEL_TOKEN: token,
      NEXT_TELEMETRY_DISABLED: "1",
    },
    stdio: ["ignore", log, log],
    windowsHide: true,
  });
  fs.closeSync(log);
  let alive = true;
  child.on("exit", () => (alive = false));
  const stop = () => {
    if (!alive) return;
    // next arranca procesos hijos: en Windows hay que cerrar el árbol entero
    if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true });
    else child.kill("SIGTERM");
    alive = false;
  };
  try {
    await waitReady(port, projectRoot, { isAlive: () => alive, token });
  } catch (err) {
    stop();
    throw err;
  }
  return { url: `http://127.0.0.1:${port}`, port, stop, child, token };
}

module.exports = { TOKEN_HEADER, freePort, waitReady, startPanel, isPanelStale, buildPanel, hasNewBuild, useNewBuild, startRoute, removeBuild, unlinkBuildLinks };
