import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/api/route-errors";
import { pickDocumentsNative } from "@/lib/fs/native-pick";
import { getProjectRoot } from "@/lib/fs/packs-fs";
import { tr } from "@/i18n/text";

/** La persona puede tardar eligiendo en el diálogo. */
export const maxDuration = 300;

const FUENTES = "specs/fuentes";

function isLocalhost(req: Request): boolean {
  const host = (req.headers.get("host") ?? "").split(":")[0].toLowerCase();
  return host === "127.0.0.1" || host === "localhost" || host === "[::1]";
}

/**
 * Lleva un archivo elegido al proyecto: el equipo lee la especificación por su ruta dentro del proyecto. Lo que ya
 * está adentro queda donde está; lo de afuera (otra carpeta, otro disco) se copia a `specs/fuentes/`, sin pisar
 * otro distinto con el mismo nombre.
 */
function intoProject(root: string, picked: string): { path: string; copied: boolean } {
  const abs = path.resolve(picked);
  const rel = path.relative(root, abs);
  if (rel && !rel.startsWith("..") && !path.isAbsolute(rel)) return { path: rel.split(path.sep).join("/"), copied: false };
  if (!fs.statSync(abs).isFile()) throw new Error(tr("{abs} no es un archivo", { abs }));
  const dir = path.join(root, FUENTES);
  fs.mkdirSync(dir, { recursive: true });
  const ext = path.extname(abs);
  const base = path.basename(abs, ext);
  const content = fs.readFileSync(abs);
  let name = `${base}${ext}`;
  for (let i = 2; fs.existsSync(path.join(dir, name)) && !fs.readFileSync(path.join(dir, name)).equals(content); i++) name = `${base}-${i}${ext}`;
  fs.writeFileSync(path.join(dir, name), content);
  return { path: `${FUENTES}/${name}`, copied: true };
}

/** Abre el diálogo de archivos del sistema para elegir uno o varios archivos de la especificación de una orden. */
export async function POST(req: Request) {
  try {
    // El diálogo se abre en la PC donde corre el panel: desde otra máquina no tendría sentido
    if (!isLocalhost(req)) return NextResponse.json({ message: tr("El selector de archivos solo funciona en esta PC") }, { status: 403 });
    const picked = await pickDocumentsNative();
    if (!picked.length) return NextResponse.json({ files: [], cancelled: true });
    const root = path.resolve(getProjectRoot());
    return NextResponse.json({ files: picked.map((p) => intoProject(root, p)) });
  } catch (err) {
    return errorResponse(err);
  }
}
