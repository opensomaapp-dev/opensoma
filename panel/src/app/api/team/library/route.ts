import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError } from "@/lib/api/client";
import { deleteLibraryItem, readLibraryItem, saveLibraryItem } from "@/lib/fs/team-fs";
import { tr } from "@/i18n/text";

const kind = z.enum(["skill", "rule"]);

function errorResponse(err: unknown) {
  if (err instanceof ApiError) return NextResponse.json({ message: err.message }, { status: err.status });
  if (err instanceof z.ZodError) return NextResponse.json({ message: err.issues[0]?.message ?? tr("Datos inválidos") }, { status: 400 });
  console.error(err);
  return NextResponse.json({ message: tr("No se pudo completar la operación. Reintentar") }, { status: 500 });
}

/** GET ?kind=skill|rule&id= → una skill o una regla del equipo, con su contenido. */
export async function GET(req: Request) {
  try {
    const q = new URL(req.url).searchParams;
    return NextResponse.json(readLibraryItem(kind.parse(q.get("kind")), q.get("id") ?? ""));
  } catch (err) {
    return errorResponse(err);
  }
}

/** PUT { kind, id, content, create? } → la guarda (o la crea) y vuelve a armar los agentes. */
export async function PUT(req: Request) {
  try {
    const b = z.object({ kind, id: z.string().min(1), content: z.string(), create: z.boolean().optional() }).parse(await req.json());
    return NextResponse.json(await saveLibraryItem(b.kind, b.id, b.content, { create: b.create }));
  } catch (err) {
    return errorResponse(err);
  }
}

/** DELETE ?kind=&id= → la borra y vuelve a armar los agentes. */
export async function DELETE(req: Request) {
  try {
    const q = new URL(req.url).searchParams;
    await deleteLibraryItem(kind.parse(q.get("kind")), q.get("id") ?? "");
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
