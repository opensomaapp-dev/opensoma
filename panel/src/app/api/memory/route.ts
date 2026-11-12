import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/api/route-errors";
import { getProjectRoot } from "@/lib/fs/packs-fs";
import { forget, listMemory } from "@opensoma/memory/store.mjs";
import { tr } from "@/i18n/text";

export const dynamic = "force-dynamic";

/** GET ?buscar= → lo que el equipo anotó en la memoria del proyecto (lo más reciente primero). */
export async function GET(req: Request) {
  try {
    const buscar = new URL(req.url).searchParams.get("buscar") ?? "";
    return NextResponse.json({ items: listMemory(getProjectRoot(), { buscar }) });
  } catch (err) {
    return errorResponse(err);
  }
}

/** DELETE ?id= → saca una nota (vieja o equivocada). */
export async function DELETE(req: Request) {
  try {
    const id = new URL(req.url).searchParams.get("id") ?? "";
    if (!/^[a-z0-9]{4,20}$/.test(id)) return NextResponse.json({ message: tr("Nota inválida") }, { status: 400 });
    forget(getProjectRoot(), id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
