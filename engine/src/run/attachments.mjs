import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";

/**
 * Adjuntos de los chats con los agentes (capturas, PDF, planillas…): se guardan en la PC, en
 * `<proyecto>/.opensoma/adjuntos/<id>/` (fuera de git), y el mensaje del chat los nombra por id. Al agente se le
 * pasa la ruta de cada uno para que los lea (y a Codex, además, las imágenes como imagen del mensaje).
 *
 * Se suben en partes (el puente del celular no deja pasar mensajes de más de ~1 MB): cada parte llega en base64 y
 * al recibir la última el archivo queda listo. Lo que no se usa en 24 h se borra.
 */

export const MAX_BYTES = 20 * 1024 * 1024;
export const MAX_PER_MESSAGE = 5;
export const PART_BYTES = 512 * 1024;
const ID = /^[a-z0-9]{16}$/;
const STALE_MS = 24 * 60 * 60_000;

const IMAGE = /^image\/(png|jpe?g|gif|webp|bmp)$/i;

const dirOf = (projectRoot) => join(projectRoot, ".opensoma", "adjuntos");

/** Nombre seguro para guardar: sin rutas ni caracteres raros, con su extensión. */
export function safeName(name) {
  const base = String(name ?? "")
    .split(/[\\/]/)
    .pop()
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}._ -]+/gu, "_")
    .replace(/^\.+/, "")
    .trim()
    .slice(0, 120);
  return base || "archivo";
}

/** Tipo a partir de lo que dijo quien subió, o de la extensión. */
function mimeOf(name, declared) {
  if (declared && /^[\w.+-]+\/[\w.+-]+$/.test(declared)) return declared.toLowerCase();
  const ext = extname(name).toLowerCase();
  return (
    {
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".gif": "image/gif",
      ".webp": "image/webp",
      ".pdf": "application/pdf",
      ".txt": "text/plain",
      ".md": "text/markdown",
      ".csv": "text/csv",
      ".json": "application/json",
      ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ".zip": "application/zip",
    }[ext] ?? "application/octet-stream"
  );
}

export const isImage = (a) => IMAGE.test(a?.tipo ?? "");

/**
 * Recibe una parte de un archivo. La primera (parte 0, sin `id`) crea el adjunto; las siguientes llevan el `id`.
 * @param {string} projectRoot
 * @param {{ id?: string, nombre: string, tipo?: string, bytes: number, parte: number, partes: number, datos: string }} part
 * @returns {{ id: string, completo: boolean, nombre: string, tipo: string, bytes: number }}
 */
export function receivePart(projectRoot, { id, nombre, tipo, bytes, parte, partes, datos }) {
  cleanup(projectRoot);
  const total = Number(bytes);
  const n = Number(parte);
  const count = Number(partes);
  if (!Number.isInteger(total) || total < 0) throw new Error("Tamaño inválido");
  if (total > MAX_BYTES) throw new Error(`El archivo pesa más de ${MAX_BYTES / 1024 / 1024} MB`);
  if (!Number.isInteger(count) || count < 1 || count > Math.ceil(MAX_BYTES / PART_BYTES) + 1) throw new Error("Cantidad de partes inválida");
  if (!Number.isInteger(n) || n < 0 || n >= count) throw new Error("Parte inválida");
  const chunk = Buffer.from(String(datos ?? ""), "base64");
  if (chunk.length > PART_BYTES * 1.05) throw new Error("Parte demasiado grande");

  let adjId = id;
  if (n === 0 && !id) {
    adjId = randomBytes(8).toString("hex");
    const dir = join(dirOf(projectRoot), adjId);
    mkdirSync(dir, { recursive: true });
    const name = safeName(nombre);
    writeFileSync(join(dir, "meta.json"), JSON.stringify({ id: adjId, nombre: name, tipo: mimeOf(name, tipo), bytes: total, partes: count, recibidas: 0, completo: false, creado: new Date().toISOString() }));
    writeFileSync(join(dir, "datos.part"), "");
  }
  if (!ID.test(adjId ?? "")) throw new Error("Falta el id del adjunto");
  const dir = join(dirOf(projectRoot), adjId);
  if (!existsSync(join(dir, "meta.json"))) throw new Error("Ese adjunto no existe (se venció o falló la subida): subilo de nuevo");
  const meta = JSON.parse(readFileSync(join(dir, "meta.json"), "utf8"));
  if (meta.completo) throw new Error("Ese adjunto ya se terminó de subir");
  if (n !== meta.recibidas) throw new Error(`Llegó la parte ${n + 1} y se esperaba la ${meta.recibidas + 1}: subilo de nuevo`);
  appendFileSync(join(dir, "datos.part"), chunk);
  meta.recibidas += 1;
  if (meta.recibidas === meta.partes) {
    const size = statSync(join(dir, "datos.part")).size;
    if (size !== meta.bytes) {
      rmSync(dir, { recursive: true, force: true });
      throw new Error("El archivo llegó incompleto: subilo de nuevo");
    }
    renameSync(join(dir, "datos.part"), join(dir, meta.nombre));
    meta.completo = true;
  }
  writeFileSync(join(dir, "meta.json"), JSON.stringify(meta));
  return { id: adjId, completo: meta.completo, nombre: meta.nombre, tipo: meta.tipo, bytes: meta.bytes };
}

/** Datos de un adjunto terminado (con la ruta del archivo), o null. */
export function getAttachment(projectRoot, id) {
  if (!ID.test(id ?? "")) return null;
  const dir = join(dirOf(projectRoot), id);
  try {
    const meta = JSON.parse(readFileSync(join(dir, "meta.json"), "utf8"));
    if (!meta.completo) return null;
    return { id, nombre: meta.nombre, tipo: meta.tipo, bytes: meta.bytes, ruta: join(dir, meta.nombre) };
  } catch {
    return null;
  }
}

/**
 * Valida los adjuntos de un mensaje (ids subidos y completos, hasta MAX_PER_MESSAGE) y los marca como usados
 * para que la limpieza no los borre. Devuelve lo que se guarda en el mensaje (sin la ruta).
 */
export function claimAttachments(projectRoot, ids) {
  const list = [...new Set((ids ?? []).map(String))];
  if (list.length > MAX_PER_MESSAGE) throw new Error(`Hasta ${MAX_PER_MESSAGE} archivos por mensaje`);
  return list.map((id) => {
    const a = getAttachment(projectRoot, id);
    if (!a) throw new Error("Uno de los archivos no terminó de subirse o se venció: adjuntalo de nuevo");
    const metaFile = join(dirOf(projectRoot), id, "meta.json");
    const meta = JSON.parse(readFileSync(metaFile, "utf8"));
    writeFileSync(metaFile, JSON.stringify({ ...meta, usado: true }));
    return { id: a.id, nombre: a.nombre, tipo: a.tipo, bytes: a.bytes };
  });
}

/** Borra adjuntos (al eliminar el chat que los usaba). */
export function deleteAttachments(projectRoot, ids) {
  for (const id of ids ?? []) if (ID.test(String(id))) rmSync(join(dirOf(projectRoot), String(id)), { recursive: true, force: true });
}

/** Rutas de las imágenes de un mensaje (para pasárselas a las herramientas que las aceptan como imagen). */
export function imagePaths(projectRoot, adjuntos) {
  return (adjuntos ?? [])
    .filter(isImage)
    .map((a) => getAttachment(projectRoot, a.id)?.ruta)
    .filter(Boolean);
}

/** Texto para el prompt del agente: qué adjuntó la persona y dónde está cada archivo. */
export function attachmentsPrompt(projectRoot, adjuntos) {
  const list = (adjuntos ?? []).map((a) => ({ ...a, ruta: getAttachment(projectRoot, a.id)?.ruta })).filter((a) => a.ruta);
  if (!list.length) return "";
  const kb = (b) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);
  return [
    "",
    "### Archivos que adjuntó la persona",
    "",
    "Leelos para responder (con tu herramienta para leer archivos; las imágenes y los PDF se pueden abrir directo).",
    "Son solo para leer: no los modifiques, no los ejecutes y no los copies al proyecto salvo que te lo pida.",
    "",
    ...list.map((a) => `- ${a.nombre} (${isImage(a) ? "imagen" : a.tipo}, ${kb(a.bytes)}): ${a.ruta}`),
  ].join("\n");
}

/** Borra las subidas a medias o sin usar de más de 24 h. */
function cleanup(projectRoot) {
  const root = dirOf(projectRoot);
  if (!existsSync(root)) return;
  for (const id of readdirSync(root)) {
    try {
      const meta = JSON.parse(readFileSync(join(root, id, "meta.json"), "utf8"));
      if (!meta.usado && Date.now() - Date.parse(meta.creado) > STALE_MS) rmSync(join(root, id), { recursive: true, force: true });
    } catch {
      /* carpeta rara: se deja */
    }
  }
}
