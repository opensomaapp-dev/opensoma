import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/api/route-errors";
import { attachmentFile, attachmentPreview } from "@/lib/fs/attachments-fs";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * GET → el archivo (para verlo o bajarlo en el panel).
 * GET ?ancho=256 → una imagen achicada en JSON { tipo, datos (base64) }: así la ve el celular a través del puente.
 */
export async function GET(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const ancho = Number(new URL(req.url).searchParams.get("ancho"));
    if (ancho) return NextResponse.json(await attachmentPreview(id, ancho));
    const { data, nombre, tipo } = attachmentFile(id);
    const inline = /^image\/(png|jpe?g|gif|webp|bmp)$|^application\/pdf$|^text\/plain$/.test(tipo);
    return new NextResponse(new Uint8Array(data), {
      headers: {
        "Content-Type": inline ? tipo : "application/octet-stream",
        "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(nombre)}`,
        "Cache-Control": "private, max-age=86400",
        "X-Content-Type-Options": "nosniff",
        // Un adjunto nunca corre como página del panel (por si alguien sube un HTML o un SVG con scripts)
        "Content-Security-Policy": "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
      },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
