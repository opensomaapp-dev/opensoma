import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
/** opensoma/ package root (CLI + framework only) */
export const OPENSOMA_ROOT = resolve(__dirname, "..", "..");

/**
 * Framework pack — the ONLY pack that lives inside opensoma.
 */
export function resolvePackRoot() {
  if (process.env.OPENSOMA_PACK) {
    const override = resolve(process.env.OPENSOMA_PACK);
    assertFrameworkLayout(override, "OPENSOMA_PACK");
    return override;
  }

  const embedded = join(OPENSOMA_ROOT, "pack");
  assertFrameworkLayout(embedded, "opensoma/pack");
  return embedded;
}

/**
 * Resolve a training pack from a filesystem directory (relative or absolute).
 * Used internally after extracting a .zip/.rar — packs are no longer
 * accepts directories as input.
 *
 * Path must contain PACK.json + .opensoma/ (or .opencode/, packs de antes)
 */
export function resolveTrainingPackPath(packPath) {
  if (!packPath) {
    throw new Error(
      "Falta la ruta del pack (un .zip o .rar: se importa en Equipos)",
    );
  }

  // resolve() handles relative (vs cwd) and absolute paths on Windows/Unix
  const root = resolve(packPath);

  if (!existsSync(root) || !statSync(root).isDirectory()) {
    throw new Error(`Pack path not found or not a directory: ${root}`);
  }

  if (!existsSync(join(root, "PACK.json"))) {
    throw new Error(
      `Not a training pack (missing PACK.json): ${root}\n` +
        `Expected: <pack>/{PACK.json,.opensoma/,templates?/}`,
    );
  }

  if (!hasPackContent(root)) {
    throw new Error(`Pack incomplete (missing ${PACK_CONTENT}/): ${root}`);
  }

  return root;
}

export function packDisplayName(packRoot) {
  try {
    const meta = readPackMeta(packRoot);
    if (meta.name) return String(meta.name);
  } catch {
    /* fall through */
  }
  return basename(packRoot);
}

/** Optional helper: list packs under a directory (for /packs). */
export function listPacksUnder(dir) {
  const root = resolve(dir || join(process.cwd(), "packs"));
  if (!existsSync(root) || !statSync(root).isDirectory()) return [];
  return readdirSync(root)
    .filter((name) => {
      const p = join(root, name);
      return statSync(p).isDirectory() && existsSync(join(p, "PACK.json"));
    })
    .map((name) => ({ name, path: join(root, name) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function readPackMeta(packRoot) {
  const metaPath = join(packRoot, "PACK.json");
  if (!existsSync(metaPath)) return {};
  return JSON.parse(readFileSync(metaPath, "utf8"));
}

function assertFrameworkLayout(root, label) {
  if (!hasPackContent(root) || !existsSync(join(root, "templates"))) {
    throw new Error(
      `Framework incomplete (${label}): expected ${root}/${PACK_CONTENT} and ${root}/templates.`,
    );
  }
}

// ─── Dónde está cada cosa de un pack ─────────────────────────────────────────────────────────────────────────

/**
 * Carpeta del contenido de un pack (agentes base, skills, reglas, plantillas, equipos y requisitos), al lado de su
 * PACK.json: `.opensoma/`. Los packs de antes la traen como `.opencode/` (opensoma nació sobre OpenCode; no tiene nada
 * que ver con esa herramienta): se siguen aceptando tal cual, sin rehacerlos.
 */
/** Nombres de los packs que trae opensoma (`pack/core/<pack>/`): no se importan, se mantienen solos (core-packs.mjs). */
export function corePackNames() {
  const dir = join(resolvePackRoot(), "core");
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((name) => existsSync(join(dir, name, "PACK.json")));
}

export const PACK_CONTENT = ".opensoma";
export const LEGACY_PACK_CONTENT = ".opencode";

/** La carpeta del contenido de un pack: `.opensoma/` o, en un pack de antes, `.opencode/` (la nueva si no hay ninguna). */
export function packContentDir(packRoot) {
  const now = join(packRoot, PACK_CONTENT);
  if (existsSync(now)) return now;
  const old = join(packRoot, LEGACY_PACK_CONTENT);
  return existsSync(old) ? old : now;
}

/** ¿Tiene la carpeta del contenido de un pack (nueva o de antes)? */
export function hasPackContent(packRoot) {
  return existsSync(join(packRoot, PACK_CONTENT)) || existsSync(join(packRoot, LEGACY_PACK_CONTENT));
}

/**
 * Donde el panel guarda la copia de cada pack importado (para verlo, editarlo y exportarlo): `.opensoma/packs/<pack>/`,
 * con lo demás de opensoma. Antes iba en `packs/` en la raíz del proyecto (`migratePanelPacks` la muda).
 */
export function panelPacksDir(projectRoot) {
  return join(projectRoot, ".opensoma", "packs");
}

/** Las copias de packs que quedaron en `packs/` de la raíz (de antes): solo las carpetas que son packs de opensoma. */
export function legacyPanelPacks(projectRoot) {
  const old = join(projectRoot, "packs");
  let names = [];
  try {
    names = readdirSync(old);
  } catch {
    return [];
  }
  return names.filter((n) => {
    const dir = join(old, n);
    try {
      return statSync(dir).isDirectory() && existsSync(join(dir, "PACK.json")) && hasPackContent(dir);
    } catch {
      return false;
    }
  });
}

/**
 * Proyectos de antes: muda las copias del panel de `packs/<pack>/` a `.opensoma/packs/<pack>/` y les pone el
 * contenido en `.opensoma/` (en vez de `.opencode/`). Solo toca carpetas que son packs de opensoma (PACK.json + su
 * contenido): una carpeta `packs/` propia del proyecto queda como está. Si ya hay una copia nueva de ese pack, la
 * vieja no se toca (no se pisa nada). `packs/` se borra solo si quedó vacía.
 * @returns {string[]} los packs mudados
 */
export function migratePanelPacks(projectRoot) {
  const moved = [];
  const old = join(projectRoot, "packs");
  for (const name of legacyPanelPacks(projectRoot)) {
    const src = join(old, name);
    const dest = join(panelPacksDir(projectRoot), name);
    if (existsSync(dest)) continue;
    try {
      mkdirSync(panelPacksDir(projectRoot), { recursive: true });
      try {
        renameSync(src, dest);
      } catch {
        // Windows: otro programa con un archivo abierto adentro impide renombrar; copiar y borrar sí anda
        cpSync(src, dest, { recursive: true });
        rmSync(src, { recursive: true, force: true });
      }
      upgradePackContent(dest);
      moved.push(name);
    } catch {
      // Si no se pudo, queda donde estaba (sigue excluido de git) y se reintenta la próxima vez
    }
  }
  try {
    if (existsSync(old) && !readdirSync(old).length) rmSync(old, { recursive: true, force: true });
  } catch {
    /* sin permiso: queda vacía */
  }
  return moved;
}

/** Un pack con su contenido en `.opencode/` (de antes) pasa a `.opensoma/`. */
export function upgradePackContent(packRoot) {
  const old = join(packRoot, LEGACY_PACK_CONTENT);
  const now = join(packRoot, PACK_CONTENT);
  if (!existsSync(old) || existsSync(now)) return false;
  try {
    renameSync(old, now);
  } catch {
    cpSync(old, now, { recursive: true });
    rmSync(old, { recursive: true, force: true });
  }
  return true;
}
