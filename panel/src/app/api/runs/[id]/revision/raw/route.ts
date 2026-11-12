import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/api/route-errors";
import { reviewRaw } from "@/lib/fs/revision-fs";
import { tr } from "@/i18n/text";

export const dynamic = "force-dynamic";

const TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
  svg: "image/svg+xml",
  pdf: "application/pdf",
};

/** GET ?file=ruta&side=after|before → el archivo tal cual (imágenes y PDF para verlos en el Revisor). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const q = new URL(req.url).searchParams;
    const file = q.get("file") ?? "";
    const buf = reviewRaw(id, file, q.get("side") === "before" ? "before" : "after");
    if (!buf) return NextResponse.json({ message: tr("No existe") }, { status: 404 });
    const ext = file.split(".").pop()?.toLowerCase() ?? "";
    const headers: Record<string, string> = {
      "Content-Type": TYPES[ext] ?? "application/octet-stream",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      // Un SVG se muestra como imagen, sin scripts
      "Content-Security-Policy": "script-src 'none'",
    };
    return new NextResponse(new Uint8Array(buf), { headers });
  } catch (err) {
    return errorResponse(err);
  }
}
