const path = require("node:path");
const { createHash } = require("node:crypto");

/**
 * Paneles en segundo plano para el celular: el celular puede mirar cualquier proyecto reciente de opensoma, no solo el
 * abierto en la ventana. Para un proyecto que no está abierto se arranca su panel (Next) sin mostrarlo, y se apaga
 * solo después de un rato sin pedidos. Hay un tope de paneles a la vez: si se pasa, se apaga el que se usó hace más.
 */

/** Id corto y estable de un proyecto (no se manda la ruta en cada pedido). */
function projectId(dir) {
  const abs = path.resolve(dir);
  return createHash("sha1")
    .update(process.platform === "win32" ? abs.toLowerCase() : abs)
    .digest("hex")
    .slice(0, 12);
}

/**
 * @param {{
 *   start: (projectRoot: string) => Promise<{ url: string, stop: () => void }>,
 *   recent: () => { path: string }[],
 *   openPanel: () => ({ url: string, projectRoot: string } | null),
 *   idleMs?: number, max?: number, now?: () => number, log?: (s: string) => void,
 * }} deps
 */
function createProjectPanels({ start, recent, openPanel, idleMs = 10 * 60_000, max = 2, now = () => Date.now(), log = () => {} }) {
  const pool = new Map(); // id → { projectRoot, ready: Promise, panel, last }
  let sweeper = null;

  function stopOne(id) {
    const e = pool.get(id);
    if (!e) return;
    pool.delete(id);
    e.ready.then((p) => p?.stop()).catch(() => {});
    log(`panel en segundo plano apagado: ${e.projectRoot}`);
  }

  function sweep() {
    for (const [id, e] of pool) if (now() - e.last > idleMs) stopOne(id);
  }

  return {
    /** El panel de un proyecto (por su id): el abierto en la ventana, o uno en segundo plano. */
    async panelFor(id) {
      const open = openPanel();
      if (open && projectId(open.projectRoot) === id) return open;
      const r = recent().find((x) => projectId(x.path) === id);
      if (!r) return null;
      let e = pool.get(id);
      if (!e) {
        // Tope: se apaga el que se usó hace más tiempo
        while (pool.size >= max) {
          const oldest = [...pool.entries()].sort((a, b) => a[1].last - b[1].last)[0][0];
          stopOne(oldest);
        }
        const projectRoot = path.resolve(r.path);
        log(`panel en segundo plano para el celular: ${projectRoot}`);
        const ready = start(projectRoot).then((p) => ({ ...p, projectRoot }));
        e = { projectRoot, ready, last: now() };
        pool.set(id, e);
        ready.catch(() => pool.delete(id));
        if (!sweeper) sweeper = setInterval(sweep, 60_000);
      }
      e.last = now();
      return e.ready;
    },
    /** Se abrió un proyecto en la ventana: si tenía un panel en segundo plano, ya no hace falta. */
    opened(projectRoot) {
      stopOne(projectId(projectRoot));
    },
    sweep,
    size: () => pool.size,
    stopAll() {
      clearInterval(sweeper);
      sweeper = null;
      for (const id of [...pool.keys()]) stopOne(id);
    },
  };
}

module.exports = { createProjectPanels, projectId };
