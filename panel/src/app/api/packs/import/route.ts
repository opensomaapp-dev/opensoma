import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError } from "@/lib/api/client";
import { assertCan } from "@/lib/permissions";
import {
  importPackBundle,
  importPackFromPath,
  importPackRar,
  importPackZip,
} from "@/lib/fs/packs-fs";
import { tr } from "@/i18n/text";

function errorResponse(err: unknown) {
  if (err instanceof ApiError) {
    return NextResponse.json({ message: err.message }, { status: err.status });
  }
  if (err instanceof z.ZodError) {
    return NextResponse.json(
      { message: err.issues[0]?.message ?? tr("Archivo de pack inválido") },
      { status: 400 },
    );
  }
  if (err instanceof SyntaxError) {
    return NextResponse.json({ message: tr("El pedido no es JSON válido") }, { status: 400 });
  }
  console.error(err);
  return NextResponse.json(
    { message: tr("No se pudo importar el pack. Reintentar") },
    { status: 500 },
  );
}

function looksLikeZip(contentType: string | null, bytes: Uint8Array): boolean {
  if (contentType?.includes("zip") || contentType?.includes("octet-stream")) {
    return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
  }
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
}

function looksLikeRar(contentType: string | null, bytes: Uint8Array): boolean {
  if (contentType?.includes("rar")) return true;
  // Rar! signature (RAR 1.5+)
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x61 &&
    bytes[2] === 0x72 &&
    bytes[3] === 0x21
  );
}

const pathImportSchema = z.object({
  path: z.string().min(1, tr("Ingresá la ruta de un .zip o .rar")),
});

export async function POST(req: Request) {
  try {
    assertCan("pack:create");
    const url = new URL(req.url);
    const force = url.searchParams.get("force") === "1";
    const contentType = req.headers.get("content-type");

    if (contentType?.includes("application/json")) {
      const body = await req.json();
      if (body && typeof body === "object" && "path" in body) {
        const { path: sourcePath } = pathImportSchema.parse(body);
        const pack = await importPackFromPath(sourcePath, { force });
        return NextResponse.json(pack, { status: 201 });
      }
      const pack = await importPackBundle(body, { force });
      return NextResponse.json(pack, { status: 201 });
    }

    const buf = Buffer.from(await req.arrayBuffer());
    if (looksLikeRar(contentType, buf)) {
      const pack = await importPackRar(buf, { force });
      return NextResponse.json(pack, { status: 201 });
    }
    if (looksLikeZip(contentType, buf)) {
      const pack = await importPackZip(buf, { force });
      return NextResponse.json(pack, { status: 201 });
    }

    try {
      const body = JSON.parse(buf.toString("utf8")) as unknown;
      if (body && typeof body === "object" && "path" in body) {
        const { path: sourcePath } = pathImportSchema.parse(body);
        const pack = await importPackFromPath(sourcePath, { force });
        return NextResponse.json(pack, { status: 201 });
      }
      const pack = await importPackBundle(body, { force });
      return NextResponse.json(pack, { status: 201 });
    } catch (err) {
      if (err instanceof ApiError || err instanceof z.ZodError) throw err;
      throw new ApiError(tr("Usá un archivo .zip o .rar de pack"), 400);
    }
  } catch (err) {
    return errorResponse(err);
  }
}
