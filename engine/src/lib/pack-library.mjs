import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { LIBRARY, libraryDir } from "./library.mjs";
import { hasPackContent, packContentDir, panelPacksDir } from "./pack.mjs";

/**
 * Biblioteca por pack: cada pack instalado guarda sus agentes base, skills, reglas, plantillas y equipos en su propia
 * carpeta (`.opensoma/library/packs/<pack>/`), así dos packs (el de backend y el de front, uno legal y uno de
 * marketing) nunca se pisan aunque traigan archivos con el mismo nombre. La raíz de la biblioteca queda para lo común:
 * el framework de opensoma y lo que la persona crea a mano.
 *
 * Cada equipo dice qué packs usa (`packs:` en team.yaml) y sus roles reciben solo lo de esos packs (+ lo común).
 */

export const PACKS_DIR = "packs";
/** Lo que trae un pack (carpetas de su `.opensoma/`). requirements: datos del proyecto que pide (project-identity). */
const KINDS = ["agents", "skills", "rules", "templates", "teams", "requirements"];
export const PACK_KINDS = KINDS;
export const PACK_NAME = /^[a-z0-9][a-z0-9._-]{0,63}$/i;

/** Carpeta de un pack en la biblioteca. */
export function packLibraryDir(projectRoot, pack) {
  if (!PACK_NAME.test(String(pack))) throw new Error(`Nombre de pack inválido: ${pack}`);
  return join(libraryDir(projectRoot), PACKS_DIR, pack);
}

/** Ruta relativa (para referenciar archivos del pack desde los agentes). */
export function packLibraryRel(pack) {
  return `${LIBRARY}/${PACKS_DIR}/${pack}`;
}

function readJson(p) {
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return null;
  }
}

/** Packs instalados en el proyecto, en el orden en que se instalaron (los registra training-bindings.json). */
export function installedPacks(projectRoot) {
  const doc = readJson(join(libraryDir(projectRoot), "training-bindings.json"));
  return Object.entries(doc?.packs ?? {})
    .sort((a, b) => String(a[1]?.installedAt ?? "").localeCompare(String(b[1]?.installedAt ?? "")))
    .map(([name]) => name)
    .filter((n) => PACK_NAME.test(n));
}

/** Todos los archivos de un árbol (rutas relativas con /). */
function filesUnder(root) {
  const out = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) {
        if (e.name !== "node_modules" && e.name !== ".git") walk(p);
      } else out.push(relative(root, p).replace(/\\/g, "/"));
    }
  };
  if (existsSync(root)) walk(root);
  return out;
}

function sameFile(a, b) {
  try {
    return statSync(a).size === statSync(b).size && readFileSync(a).equals(readFileSync(b));
  } catch {
    return false;
  }
}

/** Saca carpetas que quedaron vacías (hasta la raíz de la biblioteca, sin incluirla). */
function pruneEmpty(dir, stop) {
  let d = dir;
  while (d.length > stop.length && existsSync(d) && !readdirSync(d).length) {
    rmSync(d, { recursive: true, force: true });
    d = join(d, "..");
  }
}

/**
 * Lo que un pack instalado antes dejó mezclado en la raíz de la biblioteca: se borran las copias idénticas a las del
 * pack (son suyas). Lo que la persona cambió, lo que creó a mano y lo del framework de opensoma quedan.
 * @param {string[]} frameworkFiles rutas relativas que también trae el framework (nunca se tocan)
 */
export function dedupeCommon(projectRoot, pack, frameworkFiles = []) {
  const lib = libraryDir(projectRoot);
  const own = packLibraryDir(projectRoot, pack);
  const keep = new Set(frameworkFiles);
  const removed = [];
  for (const rel of filesUnder(own)) {
    if (!KINDS.includes(rel.split("/")[0]) || keep.has(rel)) continue;
    const common = join(lib, rel);
    if (existsSync(common) && sameFile(common, join(own, rel))) {
      rmSync(common, { force: true });
      pruneEmpty(join(common, ".."), lib);
      removed.push(rel);
    }
  }
  return removed;
}

/**
 * Instala (o reinstala) un pack en su carpeta de la biblioteca, desde su contenido (`.opensoma/`, o `.opencode/` en
 * los packs de antes: ver `packContentDir`), y limpia sus copias viejas de
 * la raíz.
 */
export function installPackLibrary(projectRoot, pack, sourceContent, frameworkFiles = []) {
  const dest = packLibraryDir(projectRoot, pack);
  rmSync(dest, { recursive: true, force: true });
  mkdirSync(dest, { recursive: true });
  for (const kind of KINDS) {
    const from = join(sourceContent, kind);
    if (existsSync(from)) {
      cpSync(from, join(dest, kind), { recursive: true, force: true, filter: (s) => !/[\\/](node_modules|\.git)$/.test(s) });
    }
  }
  return { dest, removedFromCommon: dedupeCommon(projectRoot, pack, frameworkFiles) };
}

/**
 * Proyectos de antes (los packs se mezclaban en la raíz de la biblioteca): cada pack instalado que todavía no tiene su
 * carpeta la toma de la copia intacta que guarda el panel (`.opensoma/packs/<pack>/`, o `packs/<pack>/` si todavía
 * no se mudó), y se limpia la raíz.
 * Sin esa copia (instalado por la terminal) queda como estaba: lo de la raíz sigue sirviendo a todos los equipos.
 * @returns {string[]} packs migrados
 */
export function migratePackLibraries(projectRoot, frameworkFiles = []) {
  const done = [];
  for (const pack of installedPacks(projectRoot)) {
    const copy = [join(panelPacksDir(projectRoot), pack), join(projectRoot, "packs", pack)].find((d) => hasPackContent(d));
    if (!copy) continue;
    const portable = packContentDir(copy);
    if (!existsSync(portable)) continue;
    const dest = packLibraryDir(projectRoot, pack);
    if (!existsSync(dest)) {
      installPackLibrary(projectRoot, pack, portable, frameworkFiles);
      done.push(pack);
      continue;
    }
    // Ya migrado, pero de antes de que el pack guardara alguna carpeta (ej. requirements): se completa esa sola
    const missing = KINDS.filter((k) => !existsSync(join(dest, k)) && existsSync(join(portable, k)));
    if (!missing.length) continue;
    for (const k of missing) cpSync(join(portable, k), join(dest, k), { recursive: true, force: true });
    dedupeCommon(projectRoot, pack, frameworkFiles);
    done.push(pack);
  }
  return done;
}

/** Rutas relativas que trae el framework de opensoma (para no tocarlas nunca al limpiar). */
export function frameworkFilesOf(frameworkPackRoot) {
  return frameworkPackRoot ? filesUnder(packContentDir(frameworkPackRoot)) : [];
}
