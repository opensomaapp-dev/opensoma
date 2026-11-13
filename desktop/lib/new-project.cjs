const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

/**
 * Proyectos nuevos creados desde el celular. El celular solo manda el NOMBRE: la carpeta se crea adentro de la
 * "carpeta de proyectos" que se eligió en opensoma. Así desde el celular no se puede crear ni tocar nada fuera de ahí.
 */

// Nombres que Windows no deja usar como carpeta
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

/** ¿Sirve como nombre de carpeta? Devuelve el motivo si no. */
function invalidName(nombre) {
  const n = String(nombre ?? "").trim();
  if (n.length < 2) return "Escribí un nombre (al menos 2 letras)";
  if (n.length > 60) return "El nombre es muy largo (hasta 60 caracteres)";
  if (/[\\/:*?"<>|]/.test(n) || n.includes("..")) return 'El nombre no puede tener \\ / : * ? " < > | ni ".."';
  if (/^\.|\.$/.test(n)) return "El nombre no puede empezar ni terminar con un punto";
  if (RESERVED.test(n)) return "Ese nombre está reservado por Windows: elegí otro";
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f]/.test(n)) return "El nombre tiene caracteres inválidos";
  return null;
}

/**
 * Carpeta de proyectos por defecto: la que contiene al proyecto abierto más recientemente (ej. C:\Workspaces), o
 * Documentos\opensoma si no hay recientes o están en una carpeta del sistema.
 */
function defaultProjectsRoot(recent) {
  const parent = recent?.[0]?.path ? path.dirname(path.resolve(recent[0].path)) : null;
  const home = os.homedir();
  const system = [process.env.WINDIR, process.env.ProgramFiles, process.env["ProgramFiles(x86)"]].filter(Boolean).map((p) => path.resolve(p).toLowerCase());
  if (parent && parent !== path.parse(parent).root && !system.some((s) => parent.toLowerCase().startsWith(s))) return parent;
  return path.join(home, "Documents", "opensoma");
}

/**
 * Crea la carpeta del proyecto adentro de `root` y la prepara con `init` (el ejecutor interno del motor).
 * @param {{ root: string, nombre: string, init: (dir: string) => Promise<{ ok: boolean, output: string }> }} o
 * @returns {Promise<{ dir: string, nombre: string }>}
 */
async function createProject({ root, nombre, init }) {
  const why = invalidName(nombre);
  if (why) throw new Error(why);
  const name = String(nombre).trim();
  const base = path.resolve(root);
  const dir = path.resolve(base, name);
  // Por las dudas: la carpeta tiene que quedar adentro de la carpeta de proyectos
  if (path.dirname(dir).toLowerCase() !== base.toLowerCase()) throw new Error("Nombre inválido");
  if (fs.existsSync(dir) && fs.readdirSync(dir).length) throw new Error(`Ya existe una carpeta "${name}" con archivos en ${base}: elegí otro nombre`);
  fs.mkdirSync(dir, { recursive: true });
  const r = await init(dir);
  if (!r.ok) throw new Error(`No se pudo preparar el proyecto: ${r.output.split("\n").slice(-3).join(" ")}`);
  return { dir, nombre: name };
}

module.exports = { createProject, defaultProjectsRoot, invalidName };
