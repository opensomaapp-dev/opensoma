import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError } from "@/lib/api/client";
import { currentStart, listRuns, notePerson, startRun } from "@/lib/fs/runs-fs";
import { whoFrom } from "@/lib/who";
import { tr } from "@/i18n/text";

function errorResponse(err: unknown) {
  if (err instanceof ApiError) return NextResponse.json({ message: err.message }, { status: err.status });
  if (err instanceof z.ZodError) {
    return NextResponse.json({ message: err.issues[0]?.message ?? tr("Datos inválidos") }, { status: 400 });
  }
  console.error(err);
  return NextResponse.json({ message: tr("No se pudo completar la operación. Reintentar") }, { status: 500 });
}

export async function GET() {
  try {
    return NextResponse.json({ items: listRuns(), current: currentStart() });
  } catch (err) {
    return errorResponse(err);
  }
}

const startSchema = z.object({
  order: z.string().min(1, tr("Escribí la orden para el equipo")),
  team: z.string().regex(/^[a-z0-9][a-z0-9-]*$/).nullable().optional(),
  // Sesión anterior cuyo trabajo es el punto de partida
  from: z.string().regex(/^[\w-]{4,64}$/).nullable().optional(),
  spec: z
    .object({ kind: z.enum(["notion", "url", "file", "text"]), value: z.string() })
    .nullable()
    .optional(),
});

export async function POST(req: Request) {
  try {
    const { order, spec, team, from } = startSchema.parse(await req.json());
    const id = startRun(order, spec?.value.trim() ? spec : null, team ?? null, from ?? null);
    notePerson(id, "start", whoFrom(req));
    return NextResponse.json({ id }, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}
