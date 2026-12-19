const { execFile } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

/**
 * Corre una consulta de agents.mjs en otro proceso (Electron como Node), sin bloquear la ventana de opensoma.
 * @param {string} opensomaRoot
 * @param {string[]} args
 * @param {{ execFileImpl?: typeof execFile, timeoutMs?: number, input?: string }} [deps]  `input`: lo que no puede ir
 *   en la línea de comandos (una clave): le llega al proceso por su entrada
 * @returns {Promise<any>}
 */
function queryAgents(opensomaRoot, args, { execFileImpl = execFile, timeoutMs = 90_000, input } = {}) {
  return new Promise((resolve, reject) => {
    const child = execFileImpl(
      process.execPath,
      [path.join(__dirname, "agents.mjs"), ...args],
      { env: { ...process.env, ELECTRON_RUN_AS_NODE: "1", OPENSOMA_ROOT: opensomaRoot }, windowsHide: true, timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) {
          // El último renglón es el error… salvo cuando el proceso se cayó: ahí Node termina con su versión
          // («Node.js v24…») y el motivo está en el renglón «Error: …» de más arriba
          const lines = String(stderr || err.message).trim().split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
          const last = lines.at(-1) ?? "";
          return reject(new Error(/^Node\.js v\d/.test(last) ? (lines.find((l) => /^\w*Error: /.test(l)) ?? last) : last));
        }
        try {
          resolve(JSON.parse(stdout));
        } catch {
          reject(new Error("Respuesta inválida de la consulta de agentes"));
        }
      },
    );
    if (input !== undefined) child?.stdin?.end(input);
  });
}

/**
 * Una consulta lenta recordada (patrón *stale-while-revalidate*): si hay un resultado guardado, se devuelve al
 * instante —aunque sea viejo— y, si pasó `maxAgeMs`, se renueva por detrás para la próxima vez. También se guarda en
 * disco (`~/.opensoma/cache/studio/`), así al abrir opensoma el inicio no espera los ~20 s de revisar las herramientas.
 * Dos pedidos a la vez comparten la misma consulta. Con `fresh` no se devuelve lo guardado: se espera una consulta
 * nueva (o la que ya está en curso) y queda recordada; es para cuando la persona acaba de cambiar algo por fuera de
 * opensoma (iniciar sesión en una herramienta) y lo guardado ya no vale.
 * @param {string} key
 * @param {() => Promise<unknown>} run
 * @param {{ maxAgeMs?: number, dir?: string, now?: () => number, fresh?: boolean }} [opts]
 */
const remembered = new Map();
function cachedQuery(key, run, { maxAgeMs = 10 * 60_000, dir = cacheDir(), now = Date.now, fresh = false } = {}) {
  const file = path.join(dir, `${key.replace(/[^a-zA-Z0-9_-]+/g, "_")}.json`);
  let e = remembered.get(key);
  if (!e) {
    try {
      const d = JSON.parse(fs.readFileSync(file, "utf8"));
      if (typeof d?.at === "number" && d.value !== undefined) remembered.set(key, (e = { at: d.at, value: d.value }));
    } catch {}
  }
  const refresh = () => {
    const pending = run()
      .then((value) => {
        const at = now();
        remembered.set(key, { at, value });
        try {
          fs.mkdirSync(dir, { recursive: true });
          fs.writeFileSync(`${file}.tmp`, JSON.stringify({ at, value }));
          fs.renameSync(`${file}.tmp`, file);
        } catch {}
        return value;
      })
      .finally(() => {
        const cur = remembered.get(key);
        if (cur?.pending === pending) remembered.set(key, { at: cur.at, value: cur.value });
      });
    remembered.set(key, { ...(remembered.get(key) ?? { at: 0 }), pending });
    return pending;
  };
  if (fresh) return remembered.get(key)?.pending ?? refresh();
  if (e && e.value !== undefined) {
    if (now() - e.at > maxAgeMs && !e.pending) refresh().catch(() => {});
    return Promise.resolve(e.value);
  }
  return e?.pending ?? refresh();
}

/** Olvida lo recordado de `key` (también en disco): el próximo pedido espera la consulta nueva. */
function forgetQuery(key, { dir = cacheDir() } = {}) {
  remembered.delete(key);
  try {
    fs.rmSync(path.join(dir, `${key.replace(/[^a-zA-Z0-9_-]+/g, "_")}.json`), { force: true });
  } catch {}
}

function cacheDir() {
  return path.join(process.env.OPENSOMA_HOME || path.join(os.homedir(), ".opensoma"), "cache", "studio");
}

module.exports = { queryAgents, cachedQuery, forgetQuery };
