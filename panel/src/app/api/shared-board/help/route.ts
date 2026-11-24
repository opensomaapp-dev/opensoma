import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError } from "@/lib/api/client";
import { getHelpConfig, setHelp } from "@/lib/fs/shared-board-fs";
import { tr } from "@/i18n/text";

/**
 * La **ayuda entre oficinas** de esta PC (`run/help.mjs` del motor): prenderla (es el permiso para subir al remoto las
 * ramas de la ayuda), automático o manual, y en manual con qué equipo. Como el resto del tablero compartido, no está
 * en la lista de lo que puede pedir el celular ni otra PC: lo decide la persona frente a esta PC.
 */
function errorResponse(err: unknown) {
  if (err instanceof ApiError) return NextResponse.json({ message: err.message }, { status: err.status });
  if (err instanceof z.ZodError) return NextResponse.json({ message: err.issues[0]?.message ?? tr("Datos inválidos") }, { status: 400 });
  if (err instanceof Error && /No hay un equipo/.test(err.message)) return NextResponse.json({ message: err.message }, { status: 400 });
  console.error(err);
  return NextResponse.json({ message: tr("No se pudo completar la operación. Reintentar") }, { status: 500 });
}

export async function GET() {
  try {
    return NextResponse.json(getHelpConfig());
  } catch (err) {
    return errorResponse(err);
  }
}

const schema = z.object({
  on: z.boolean().optional(),
  mode: z.enum(["auto", "manual"]).optional(),
  team: z.string().regex(/^[a-z0-9][a-z0-9-]*$/).max(80).nullable().optional(),
});

export async function POST(req: Request) {
  try {
    return NextResponse.json(await setHelp(schema.parse(await req.json())));
  } catch (err) {
    return errorResponse(err);
  }
}
