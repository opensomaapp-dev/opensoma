import { NextResponse } from "next/server";
import { ApiError } from "@/lib/api/client";
import { pickArchiveNative } from "@/lib/fs/native-pick";
import { assertCan } from "@/lib/permissions";
import { tr } from "@/i18n/text";

/** El usuario puede tardar eligiendo en el diálogo nativo. */
export const maxDuration = 300;

function isLocalhost(req: Request): boolean {
  const host = (req.headers.get("host") ?? "").split(":")[0].toLowerCase();
  return host === "127.0.0.1" || host === "localhost" || host === "[::1]";
}

export async function POST(req: Request) {
  try {
    assertCan("pack:create");
    if (!isLocalhost(req)) {
      return NextResponse.json(
        { message: tr("El selector nativo solo funciona en localhost") },
        { status: 403 },
      );
    }

    const url = new URL(req.url);
    const kind = url.searchParams.get("kind");
    if (kind === "folder") {
      return NextResponse.json(
        { message: tr("Solo se aceptan archivos .zip o .rar, no carpetas") },
        { status: 400 },
      );
    }

    const selected = await pickArchiveNative();

    if (!selected) {
      return NextResponse.json({ path: null, cancelled: true });
    }
    return NextResponse.json({ path: selected, cancelled: false });
  } catch (err) {
    if (err instanceof ApiError) {
      return NextResponse.json({ message: err.message }, { status: err.status });
    }
    console.error(err);
    return NextResponse.json(
      { message: tr("No se pudo abrir el selector. Reintentar") },
      { status: 500 },
    );
  }
}
