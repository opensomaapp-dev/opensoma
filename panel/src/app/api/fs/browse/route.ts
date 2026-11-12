import { NextResponse } from "next/server";
import { ApiError } from "@/lib/api/client";
import { browseDirectory } from "@/lib/fs/browse-fs";
import { assertCan } from "@/lib/permissions";
import { tr } from "@/i18n/text";

export async function GET(req: Request) {
  try {
    assertCan("pack:create");
    const url = new URL(req.url);
    const dir = url.searchParams.get("path");
    const result = await browseDirectory(dir);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof ApiError) {
      return NextResponse.json({ message: err.message }, { status: err.status });
    }
    console.error(err);
    return NextResponse.json(
      { message: tr("No se pudo listar la carpeta. Reintentar") },
      { status: 500 },
    );
  }
}
