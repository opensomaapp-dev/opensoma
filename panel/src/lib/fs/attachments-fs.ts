import fs from "node:fs";
import sharp from "sharp";
import { ApiError } from "@/lib/api/client";
import { getProjectRoot } from "@/lib/fs/packs-fs";
import { getAttachment, receivePart } from "@opensoma/run/attachments.mjs";
import { tr } from "@/i18n/text";

/** Adjuntos de los chats (src/run/attachments.mjs): subir en partes, bajar y ver achicados. */

export function uploadPart(part: { id?: string; nombre: string; tipo?: string; bytes: number; parte: number; partes: number; datos: string }) {
  try {
    return receivePart(getProjectRoot(), part);
  } catch (err) {
    throw new ApiError(err instanceof Error ? err.message : String(err), 400);
  }
}

function found(id: string) {
  const a = getAttachment(getProjectRoot(), id);
  if (!a) throw new ApiError(tr("No existe ese archivo"), 404);
  return a;
}

export function attachmentFile(id: string) {
  const a = found(id);
  return { data: fs.readFileSync(a.ruta), nombre: a.nombre, tipo: a.tipo };
}

/** Imagen achicada (JPEG, hasta `ancho` px) en base64: entra en un mensaje del puente del celular. */
export async function attachmentPreview(id: string, ancho: number) {
  const a = found(id);
  if (!/^image\//.test(a.tipo)) throw new ApiError(tr("Solo se pueden previsualizar imágenes"), 400);
  const w = Math.max(64, Math.min(1280, Math.round(ancho)));
  const buf = await sharp(a.ruta, { animated: false }).rotate().resize({ width: w, height: w, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 78 }).toBuffer();
  return { tipo: "image/jpeg", datos: buf.toString("base64") };
}
