const fs = require("node:fs");
const path = require("node:path");

/**
 * Proyectos recientes de opensoma (un JSON en la carpeta de datos de la app). Sin Electron: se prueba con node.
 */

const MAX_RECENT = 8;

function readSettings(file) {
  try {
    const s = JSON.parse(fs.readFileSync(file, "utf8"));
    return { ...s, recent: Array.isArray(s.recent) ? s.recent.filter((r) => r && typeof r.path === "string") : [] };
  } catch {
    return { recent: [] };
  }
}

function writeSettings(file, settings) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(settings, null, 2) + "\n");
}

/** Recientes que todavía existen, con el estado de cada uno (si ya tiene opensoma). */
function listRecent(file) {
  return readSettings(file)
    .recent.filter((r) => fs.existsSync(r.path))
    .map((r) => ({ ...r, ...projectInfo(r.path) }));
}

/** Lo pone primero en la lista (sin repetir) y recorta a MAX_RECENT. */
function touchRecent(file, dir) {
  const abs = path.resolve(dir);
  const key = (p) => (process.platform === "win32" ? p.toLowerCase() : p);
  const s = readSettings(file);
  s.recent = [{ path: abs, name: path.basename(abs), openedAt: new Date().toISOString() }, ...s.recent.filter((r) => key(r.path) !== key(abs))].slice(0, MAX_RECENT);
  writeSettings(file, s);
  return s.recent;
}

function forgetRecent(file, dir) {
  const s = readSettings(file);
  s.recent = s.recent.filter((r) => path.resolve(r.path) !== path.resolve(dir));
  writeSettings(file, s);
  return s.recent;
}

/** ¿La carpeta ya tiene opensoma (init hecho)? ¿Tiene equipo armado? */
function projectInfo(dir) {
  const has = (p) => fs.existsSync(path.join(dir, p));
  return { initialized: has(".opensoma") || has(".opencode"), hasTeam: has("team.yaml") };
}

/** La primera vez que se abre un proyecto, opensoma muestra "Primeros pasos". Devuelve true solo esa vez. */
function firstTime(file) {
  const s = readSettings(file);
  if (s.welcomed) return false;
  writeSettings(file, { ...s, welcomed: new Date().toISOString() });
  return true;
}

module.exports = { MAX_RECENT, listRecent, touchRecent, forgetRecent, projectInfo, readSettings, firstTime };
