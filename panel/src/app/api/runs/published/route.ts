import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError } from "@/lib/api/client";
import { bringRunNow, notePerson, publishedRuns } from "@/lib/fs/runs-fs";
import { whoFrom } from "@/lib/who";
import { tr } from "@/i18n/text";

/**
 * Relevo entre PCs: las sesiones publicadas en el repositorio remoto del proyecto (`run/relay.mjs` del motor).
 * No está en la lista de lo que puede pedir el celular ni otra PC: publicar y traer se hacen en la PC.
 */
function errorResponse(err: unknown) {
  if (err instanceof ApiError) return NextResponse.json({ message: err.message }, { status: err.status });
  if (err instanceof z.ZodError) return NextResponse.json({ message: err.issues[0]?.message ?? tr("Datos inválidos") }, { status: 400 });
  console.error(err);
  return NextResponse.json({ message: tr("No se pudo completar la operación. Reintentar") }, { status: 500 });
}

/** GET → las sesiones publicadas (consulta el repositorio remoto: puede tardar unos segundos). */
export async function GET() {
  try {
    return NextResponse.json({ items: await publishedRuns() });
  } catch (err) {
    return errorResponse(err);
  }
}

const schema = z.object({ id: z.string().regex(/^[\w-]{4,64}$/) });

/** POST { id } → trae esa sesión a esta PC. */
export async function POST(req: Request) {
  try {
    const { id } = schema.parse(await req.json());
    const brought = await bringRunNow(id);
    if (!brought.already) notePerson(id, "bring", whoFrom(req));
    return NextResponse.json(brought, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}
