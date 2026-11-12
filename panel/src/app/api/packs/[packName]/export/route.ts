import { NextResponse } from "next/server";
import { ApiError } from "@/lib/api/client";
import { assertCan } from "@/lib/permissions";
import { exportPackZip, resolvePackName } from "@/lib/fs/packs-fs";
import { tr } from "@/i18n/text";

type Ctx = { params: Promise<{ packName: string }> };

function errorResponse(err: unknown) {
  if (err instanceof ApiError) {
    return NextResponse.json({ message: err.message }, { status: err.status });
  }
  console.error(err);
  return NextResponse.json(
    { message: tr("No se pudo exportar el pack. Reintentar") },
    { status: 500 },
  );
}

export async function GET(_req: Request, ctx: Ctx) {
  try {
    assertCan("pack:view");
    const { packName } = await ctx.params;
    const resolved = await resolvePackName(packName);
    const buf = await exportPackZip(resolved);
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${resolved}.zip"`,
      },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
