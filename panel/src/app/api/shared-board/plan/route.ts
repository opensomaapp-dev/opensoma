import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError } from "@/lib/api/client";
import { getPlan, planAction } from "@/lib/fs/shared-board-fs";
import { whoFrom } from "@/lib/who";
import { tr } from "@/i18n/text";

/**
 * La propuesta de frentes de un director (`board/plan.mjs` del motor): verla, y sumarla al tablero del proyecto o
 * descartarla. Como el resto del tablero compartido, no está en la lista de lo que puede pedir el celular ni otra PC.
 */
function errorResponse(err: unknown) {
  if (err instanceof ApiError) return NextResponse.json({ message: err.message }, { status: err.status });
  if (err instanceof z.ZodError) return NextResponse.json({ message: err.issues[0]?.message ?? tr("Datos inválidos") }, { status: 400 });
  console.error(err);
  return NextResponse.json({ message: tr("No se pudo completar la operación. Reintentar") }, { status: 500 });
}

export async function GET() {
  try {
    return NextResponse.json({ plan: await getPlan() });
  } catch (err) {
    return errorResponse(err);
  }
}

const schema = z.object({ action: z.enum(["apply", "discard"]) });

export async function POST(req: Request) {
  try {
    const { action } = schema.parse(await req.json());
    return NextResponse.json(await planAction(action, whoFrom(req)));
  } catch (err) {
    return errorResponse(err);
  }
}
