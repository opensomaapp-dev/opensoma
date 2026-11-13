import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";

export const dynamic = "force-static";

/** El "worker" de pdf.js (dibuja los PDF del Revisor): se sirve desde el paquete instalado, igual en desarrollo y en opensoma. */
export async function GET() {
  const file = path.join(process.cwd(), "node_modules", "pdfjs-dist", "build", "pdf.worker.min.mjs");
  if (!fs.existsSync(file)) return NextResponse.json({ message: "Falta pdfjs-dist" }, { status: 404 });
  return new NextResponse(fs.readFileSync(file), {
    headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "public, max-age=86400" },
  });
}
