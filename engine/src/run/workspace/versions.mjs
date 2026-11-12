import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { TOOL_CONFIG_PATHS } from "../git.mjs";

/**
 * Versiones propias de una carpeta, sin git: cada versión es una lista de archivos con el hash de su contenido, y
 * el contenido se guarda una sola vez (por hash). Sirve para guardar el trabajo de cada paso, ver qué cambió y
 * volver atrás. Vive en `.opensoma/versions/` del proyecto.
 */

/** Carpetas y archivos que no son parte del trabajo: config de opensoma y de las herramientas, compilados, git. */
const SKIP_DIRS = new Set([
  ".git",
  ".opensoma",
  ".claude",
  ".cursor",
  ".kiro",
  ".codex",
  ".agents",
  ".opencode",
  "backlog",
  "packs",
  "node_modules",
  // Cachés de herramientas (npm, yarn, pnpm, pip…): los agentes a veces las dejan en el proyecto
  ".npm-cache",
  "npm-cache",
  ".npm",
  "_cacache",
  ".yarn",
  ".pnpm-store",
  ".cache",
  "venv",
  ".pip-cache",
  "target",
  "build",
  "out",
  "dist",
  ".gradle",
  ".next",
  "__pycache__",
  ".venv",
  "obj",
]);
const SKIP_FILES = new Set([".mcp.json", "opencode.json", "AGENTS.md", "team.yaml", "project.yaml"]);
/** Rutas desde la raíz (no un nombre en cualquier lado): .github/agents y .github/skills son de Copilot, el resto de .github no. */
const SKIP_PATHS = new Set();
// La misma lista que queda fuera de los commits con git (TOOL_CONFIG_PATHS): carpetas, archivos y rutas
for (const p of TOOL_CONFIG_PATHS) {
  if (p.includes("/")) SKIP_PATHS.add(p);
  else if (/\.(json|md|ya?ml)$/i.test(p)) SKIP_FILES.add(p);
  else SKIP_DIRS.add(p);
}
const SKIP_EXT = /\.(log|class|jar|war)$/i;
const MAX_FILE_BYTES = 5 * 1024 * 1024;

const storeOf = (root) => join(root, ".opensoma", "versions");
const hashOf = (buf) => createHash("sha256").update(buf).digest("hex");

/** Archivos del trabajo (rutas relativas con /) → hash. */
export function scan(root) {
  const files = {};
  const walk = (dir, top) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const abs = join(dir, e.name);
      if (e.isDirectory()) {
        if (SKIP_DIRS.has(e.name) || SKIP_PATHS.has(relative(root, abs).split(sep).join("/"))) continue;
        walk(abs, false);
      } else if (e.isFile()) {
        if ((top && SKIP_FILES.has(e.name)) || SKIP_EXT.test(e.name)) continue;
        let st;
        try {
          st = statSync(abs);
        } catch {
          continue;
        }
        if (st.size > MAX_FILE_BYTES) continue;
        files[relative(root, abs).split(sep).join("/")] = hashOf(readFileSync(abs));
      }
    }
  };
  walk(root, true);
  return files;
}

function writeBlob(root, rel, hash) {
  const p = join(storeOf(root), "objects", hash.slice(0, 2), hash);
  if (!existsSync(p)) {
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, readFileSync(join(root, rel)));
  }
}

function readBlob(root, hash) {
  return readFileSync(join(storeOf(root), "objects", hash.slice(0, 2), hash));
}

function readVersion(root, id) {
  const p = join(storeOf(root), "list", `${id}.json`);
  if (!existsSync(p)) throw new Error(`No existe la versión ${id}`);
  return JSON.parse(readFileSync(p, "utf8"));
}

/** Versiones guardadas, de la más vieja a la más nueva. */
export function list(root) {
  const dir = join(storeOf(root), "list");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => {
      const v = JSON.parse(readFileSync(join(dir, f), "utf8"));
      return { id: v.id, message: v.message, at: v.at, parent: v.parent ?? null, files: Object.keys(v.files).length };
    })
    .sort((a, b) => a.at.localeCompare(b.at));
}

/** Versión actual (la última guardada o a la que se volvió), o null si nunca se guardó. */
export function head(root) {
  const p = join(storeOf(root), "HEAD");
  return existsSync(p) ? readFileSync(p, "utf8").trim() || null : null;
}

function setHead(root, id) {
  mkdirSync(storeOf(root), { recursive: true });
  writeFileSync(join(storeOf(root), "HEAD"), `${id}\n`);
}

/**
 * Guarda el estado actual de la carpeta como versión nueva (si cambió algo respecto de la actual).
 * @returns {{ id: string, changed: boolean }}
 */
export function save(root, message, { force = false } = {}) {
  const files = scan(root);
  const current = head(root);
  if (current && !force) {
    const prev = readVersion(root, current).files;
    if (sameFiles(prev, files)) return { id: current, changed: false };
  }
  for (const [rel, hash] of Object.entries(files)) writeBlob(root, rel, hash);
  const id = `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  mkdirSync(join(storeOf(root), "list"), { recursive: true });
  writeFileSync(join(storeOf(root), "list", `${id}.json`), JSON.stringify({ id, message, at: new Date().toISOString(), parent: current, files }));
  setHead(root, id);
  return { id, changed: true };
}

function sameFiles(a, b) {
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every((k) => a[k] === b[k]);
}

/** Vuelve la carpeta a la versión `id`: restaura lo que cambió, borra lo que no estaba y la deja como actual. */
export function restore(root, id) {
  const target = readVersion(root, id).files;
  const now = scan(root);
  for (const rel of Object.keys(now)) {
    if (!(rel in target)) rmSync(join(root, rel), { force: true });
  }
  for (const [rel, hash] of Object.entries(target)) {
    if (now[rel] === hash) continue;
    const abs = join(root, rel);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, readBlob(root, hash));
  }
  setHead(root, id);
}

/** Contenido de un archivo en una versión guardada (null si en esa versión no existía). */
export function fileAt(root, id, rel) {
  const hash = id ? readVersion(root, id).files[rel] : null;
  return hash ? readBlob(root, hash) : null;
}

/** Archivos agregados, cambiados y borrados entre la versión `from` y la carpeta tal cual está ahora. */
export function changes(root, from) {
  const before = from ? readVersion(root, from).files : {};
  const now = scan(root);
  const out = [];
  for (const [rel, hash] of Object.entries(now)) {
    if (!(rel in before)) out.push({ path: rel, status: "nuevo" });
    else if (before[rel] !== hash) out.push({ path: rel, status: "cambiado" });
  }
  for (const rel of Object.keys(before)) if (!(rel in now)) out.push({ path: rel, status: "borrado" });
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

/** Archivos que cambian entre dos versiones guardadas. */
export function changesBetween(root, from, to) {
  const a = readVersion(root, from).files;
  const b = readVersion(root, to).files;
  const out = [];
  for (const [rel, hash] of Object.entries(b)) if (a[rel] !== hash) out.push(rel);
  for (const rel of Object.keys(a)) if (!(rel in b)) out.push(rel);
  return out;
}

/**
 * Archivos que cambian de la versión `from` a la versión `to` (o a la carpeta actual si `to` es null),
 * con el texto de antes y de después (null si es binario).
 */
function changedFiles(root, from, to) {
  const before = from ? readVersion(root, from).files : {};
  const list = to ? changesBetweenDetailed(root, before, readVersion(root, to).files) : changes(root, from);
  const after = to ? readVersion(root, to).files : null;
  return list.map((c) => {
    const oldText = c.status === "nuevo" ? "" : textOf(readBlob(root, before[c.path]));
    let newText = "";
    if (c.status !== "borrado") {
      try {
        newText = textOf(after ? readBlob(root, after[c.path]) : readFileSync(join(root, c.path)));
      } catch {
        newText = "";
      }
    }
    return { ...c, oldText, newText };
  });
}

function changesBetweenDetailed(root, a, b) {
  const out = [];
  for (const [rel, hash] of Object.entries(b)) {
    if (!(rel in a)) out.push({ path: rel, status: "nuevo" });
    else if (a[rel] !== hash) out.push({ path: rel, status: "cambiado" });
  }
  for (const rel of Object.keys(a)) if (!(rel in b)) out.push({ path: rel, status: "borrado" });
  return out.sort((x, y) => x.path.localeCompare(y.path));
}

/**
 * Diferencias en formato diff unificado (como git: encabezado por archivo y bloques con números de línea)
 * de la versión `from` a la versión `to` (o a la carpeta actual).
 * @param {string} root
 * @param {string|null} from
 * @param {{ to?: string|null, maxChars?: number }} [opts]
 */
export function diff(root, from, { to = null, maxChars = 60000 } = {}) {
  const parts = [];
  for (const c of changedFiles(root, from, to)) {
    const head = `diff --git a/${c.path} b/${c.path}\n${c.status === "nuevo" ? "nuevo archivo\n" : c.status === "borrado" ? "archivo borrado\n" : ""}`;
    if (c.oldText === null || c.newText === null) {
      parts.push(`${head}Archivo binario (${c.status})`);
      continue;
    }
    const a = c.status === "nuevo" ? "/dev/null" : `a/${c.path}`;
    const b = c.status === "borrado" ? "/dev/null" : `b/${c.path}`;
    parts.push(`${head}--- ${a}\n+++ ${b}\n${lineDiff(c.oldText, c.newText)}`);
    if (parts.join("\n").length > maxChars) {
      parts.push("… (diferencias recortadas)");
      break;
    }
  }
  return parts.length ? `${parts.join("\n")}\n` : "";
}

/**
 * Líneas agregadas y quitadas por archivo (de `from` a `to` o a la carpeta actual).
 * @param {string} root
 * @param {string|null} from
 * @param {{ to?: string|null }} [opts]
 */
export function numstat(root, from, { to = null } = {}) {
  return changedFiles(root, from, to).map((c) => {
    if (c.oldText === null || c.newText === null) return { path: c.path, status: c.status, added: 0, removed: 0 };
    let added = 0;
    let removed = 0;
    for (const l of lineDiff(c.oldText, c.newText).split("\n")) {
      if (l.startsWith("+")) added++;
      else if (l.startsWith("-")) removed++;
    }
    return { path: c.path, status: c.status, added, removed };
  });
}

function textOf(buf) {
  if (buf.includes(0)) return null;
  return buf.toString("utf8");
}

/**
 * Diff de líneas con 3 de contexto (LCS), en bloques con números de línea como git (`@@ -a,b +c,d @@`);
 * para archivos muy grandes, solo cuántas líneas cambian.
 */
export function lineDiff(a, b, context = 3) {
  // El salto de línea final no es una línea más (igual que git)
  const lines = (s) => {
    const t = (s ?? "").replace(/\r\n/g, "\n").replace(/\n$/, "");
    return t ? t.split("\n") : [];
  };
  const x = lines(a);
  const y = lines(b);
  const n = x.length;
  const m = y.length;
  if (n * m > 4_000_000) return `@@ ${n} → ${m} líneas (archivo grande: sin detalle)`;
  const lcs = new Int32Array((n + 1) * (m + 1));
  const at = (i, j) => i * (m + 1) + j;
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[at(i, j)] = x[i] === y[j] ? lcs[at(i + 1, j + 1)] + 1 : Math.max(lcs[at(i + 1, j)], lcs[at(i, j + 1)]);
    }
  }
  const ops = [];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && x[i] === y[j]) ops.push([" ", x[i++], j++]);
    else if (i < n && (j >= m || lcs[at(i + 1, j)] >= lcs[at(i, j + 1)])) ops.push(["-", x[i++]]);
    else ops.push(["+", y[j++]]);
  }
  const changed = ops.map((o) => o[0] !== " ");
  const keep = ops.map((_, k) => {
    for (let d = -context; d <= context; d++) if (changed[k + d]) return true;
    return false;
  });
  // Bloques: tramos seguidos de líneas a mostrar, con dónde empiezan en el archivo viejo y en el nuevo
  const out = [];
  let oldNo = 0;
  let newNo = 0;
  let k = 0;
  while (k < ops.length) {
    if (!keep[k]) {
      if (ops[k][0] !== "+") oldNo++;
      if (ops[k][0] !== "-") newNo++;
      k++;
      continue;
    }
    const startOld = oldNo;
    const startNew = newNo;
    const body = [];
    for (; k < ops.length && keep[k]; k++) {
      const [op, text] = ops[k];
      if (op !== "+") oldNo++;
      if (op !== "-") newNo++;
      body.push(`${op}${text}`);
    }
    const oc = oldNo - startOld;
    const nc = newNo - startNew;
    // Sin líneas de un lado, git cuenta desde la línea anterior
    out.push(`@@ -${oc ? startOld + 1 : startOld},${oc} +${nc ? startNew + 1 : startNew},${nc} @@`, ...body);
  }
  return out.join("\n");
}
