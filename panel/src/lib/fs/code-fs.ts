import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { ApiError } from "@/lib/api/client";
import { getProjectRoot } from "@/lib/fs/packs-fs";
import { tr } from "@/i18n/text";

/**
 * Editor de código del panel: leer, guardar, crear, renombrar y borrar archivos del proyecto, la lista para abrir
 * rápido (Ctrl+P), buscar en todo el proyecto y el estado de git. Nada sale de la carpeta del proyecto.
 */

const MAX_EDIT = 5 * 1024 * 1024;
const SKIP = new Set([".git", "node_modules", ".next", "target", "dist", "build", ".gradle", ".venv", "__pycache__"]);

/** Ruta relativa segura dentro del proyecto (sin `..` ni rutas absolutas). */
export function safeRel(relIn: string): { rel: string; abs: string } {
  const root = path.resolve(getProjectRoot());
  const rel = String(relIn ?? "").replace(/\\/g, "/").replace(/^\/+/, "").replace(/\/+$/, "");
  if (path.isAbsolute(rel) || rel.split("/").includes("..")) throw new ApiError(tr("Ruta inválida: {relIn}", { relIn }), 400);
  const abs = rel ? path.resolve(root, rel) : root;
  if (abs !== root && !abs.startsWith(root + path.sep)) throw new ApiError(tr("Ruta inválida: {relIn}", { relIn }), 400);
  if (rel.split("/")[0] === ".git") throw new ApiError(tr("La carpeta .git no se edita desde acá"), 400);
  return { rel, abs };
}

const git = (args: string[]) => {
  const r = spawnSync("git", args, { cwd: getProjectRoot(), encoding: "utf8", windowsHide: true, timeout: 15000, maxBuffer: 64 * 1024 * 1024 });
  return r.status === 0 ? r.stdout : null;
};

export type CodeEntry = { name: string; path: string; type: "dir" | "file" };

export function listDir(dir: string): CodeEntry[] {
  const { rel, abs } = safeRel(dir);
  if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) throw new ApiError(tr("No existe la carpeta {v1}", { v1: rel || "del proyecto" }), 404);
  const out: CodeEntry[] = [];
  for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
    if (e.name === ".git") continue;
    const p = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push({ name: e.name, path: p, type: "dir" });
    else if (e.isFile()) out.push({ name: e.name, path: p, type: "file" });
  }
  return out.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name, "es", { sensitivity: "base" }) : a.type === "dir" ? -1 : 1));
}

const looksBinary = (buf: Buffer) => buf.subarray(0, 8000).includes(0);

export type CodeFile = { path: string; content: string | null; binary: boolean; tooLarge: boolean; size: number; mtime: number };

export function readFile(file: string): CodeFile {
  const { rel, abs } = safeRel(file);
  if (!rel || !fs.existsSync(abs) || !fs.statSync(abs).isFile()) throw new ApiError(tr("No existe el archivo {rel}", { rel }), 404);
  const st = fs.statSync(abs);
  if (st.size > MAX_EDIT) return { path: rel, content: null, binary: false, tooLarge: true, size: st.size, mtime: st.mtimeMs };
  const buf = fs.readFileSync(abs);
  if (looksBinary(buf)) return { path: rel, content: null, binary: true, tooLarge: false, size: st.size, mtime: st.mtimeMs };
  return { path: rel, content: buf.toString("utf8"), binary: false, tooLarge: false, size: st.size, mtime: st.mtimeMs };
}

export function writeFile(file: string, content: string) {
  const { rel, abs } = safeRel(file);
  if (!rel) throw new ApiError(tr("Falta el archivo"), 400);
  if (fs.existsSync(abs) && fs.statSync(abs).isDirectory()) throw new ApiError(tr("{rel} es una carpeta", { rel }), 400);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content);
  return { path: rel, mtime: fs.statSync(abs).mtimeMs };
}

export function createEntry(p: string, type: "file" | "dir") {
  const { rel, abs } = safeRel(p);
  if (!rel) throw new ApiError(tr("Falta el nombre"), 400);
  if (fs.existsSync(abs)) throw new ApiError(tr("Ya existe {rel}", { rel }), 409);
  if (type === "dir") fs.mkdirSync(abs, { recursive: true });
  else {
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, "");
  }
  return { path: rel, type };
}

export function renameEntry(from: string, to: string) {
  const a = safeRel(from);
  const b = safeRel(to);
  if (!a.rel || !b.rel) throw new ApiError(tr("Falta el nombre"), 400);
  if (!fs.existsSync(a.abs)) throw new ApiError(tr("No existe {rel}", { rel: a.rel }), 404);
  if (fs.existsSync(b.abs)) throw new ApiError(tr("Ya existe {rel}", { rel: b.rel }), 409);
  fs.mkdirSync(path.dirname(b.abs), { recursive: true });
  fs.renameSync(a.abs, b.abs);
  return { path: b.rel };
}

export function deleteEntry(p: string) {
  const { rel, abs } = safeRel(p);
  if (!rel) throw new ApiError(tr("No se puede borrar la carpeta del proyecto"), 400);
  if (!fs.existsSync(abs)) throw new ApiError(tr("No existe {rel}", { rel }), 404);
  fs.rmSync(abs, { recursive: true, force: true });
  return { ok: true };
}

/** Todos los archivos del proyecto para abrir rápido: los de git (respeta .gitignore) o, sin git, recorriendo. */
export function listFiles(): string[] {
  const out = git(["ls-files", "-co", "--exclude-standard", "-z"]);
  if (out !== null) return out.split("\0").filter(Boolean).slice(0, 50000);
  const files: string[] = [];
  const walk = (dir: string, rel: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (files.length >= 50000) return;
      if (SKIP.has(e.name)) continue;
      const p = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(dir, e.name), p);
      else if (e.isFile()) files.push(p);
    }
  };
  walk(getProjectRoot(), "");
  return files;
}

export type SearchHit = { path: string; line: number; text: string };

/** Busca un texto en todo el proyecto (sin distinguir mayúsculas). */
export function searchText(query: string, limit = 500): { hits: SearchHit[]; truncated: boolean } {
  const q = query.trim();
  if (q.length < 2) return { hits: [], truncated: false };
  const hits: SearchHit[] = [];
  const out = git(["grep", "-n", "-I", "-i", "-F", "--untracked", "--exclude-standard", "-e", q]);
  if (out !== null || git(["rev-parse", "--is-inside-work-tree"]) !== null) {
    for (const l of (out ?? "").split("\n")) {
      const m = /^(.*?):(\d+):(.*)$/.exec(l);
      if (!m) continue;
      if (hits.length >= limit) return { hits, truncated: true };
      hits.push({ path: m[1], line: Number(m[2]), text: m[3].slice(0, 300) });
    }
    return { hits, truncated: false };
  }
  const needle = q.toLowerCase();
  for (const f of listFiles()) {
    const abs = path.join(getProjectRoot(), f);
    let buf: Buffer;
    try {
      if (fs.statSync(abs).size > 1024 * 1024) continue;
      buf = fs.readFileSync(abs);
    } catch {
      continue;
    }
    if (looksBinary(buf)) continue;
    const lines = buf.toString("utf8").split("\n");
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].toLowerCase().includes(needle)) continue;
      if (hits.length >= limit) return { hits, truncated: true };
      hits.push({ path: f, line: i + 1, text: lines[i].slice(0, 300) });
    }
  }
  return { hits, truncated: false };
}

/** Estado de git de cada archivo cambiado: M (modificado), A/U (nuevo), D (borrado). */
export function gitStatus(): { branch: string | null; files: Record<string, "M" | "A" | "D" | "U"> } {
  const out = git(["status", "--porcelain=v1", "-z", "-uall"]);
  const files: Record<string, "M" | "A" | "D" | "U"> = {};
  if (out === null) return { branch: null, files };
  const parts = out.split("\0");
  for (let i = 0; i < parts.length; i++) {
    const e = parts[i];
    if (e.length < 4) continue;
    const x = e[0];
    const y = e[1];
    const p = e.slice(3);
    if (x === "R" || x === "C") i++; // el nombre viejo viene después
    files[p] = x === "?" ? "U" : x === "A" ? "A" : x === "D" || y === "D" ? "D" : "M";
  }
  return { branch: git(["rev-parse", "--abbrev-ref", "HEAD"])?.trim() || null, files };
}

/** Abre el archivo con la aplicación del sistema. */
export function openExternal(p: string) {
  const { abs } = safeRel(p);
  if (process.platform === "win32") {
    spawnSync("cmd.exe", ["/c", "start", '""', `"${abs}"`], { windowsHide: true, windowsVerbatimArguments: true });
  } else {
    spawnSync(process.platform === "darwin" ? "open" : "xdg-open", [abs]);
  }
  return { ok: true };
}
