import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError } from "@/lib/api/client";
import { flowsState, saveFlowsList, testFlow } from "@/lib/fs/flows-fs";
import { tr } from "@/i18n/text";

/** Un flujo lento puede tardar en contestar (se espera hasta lo que diga el flujo, como mucho 10 minutos). */
export const maxDuration = 620;

function errorResponse(err: unknown) {
  if (err instanceof ApiError) return NextResponse.json({ message: err.message }, { status: err.status });
  if (err instanceof z.ZodError) return NextResponse.json({ message: err.issues[0]?.message ?? tr("Datos inválidos") }, { status: 400 });
  console.error(err);
  return NextResponse.json({ message: tr("No se pudo completar la operación. Reintentar") }, { status: 500 });
}

/** Los flujos del proyecto y si cada uno tiene su clave cargada. */
export async function GET() {
  try {
    return NextResponse.json(flowsState());
  } catch (err) {
    return errorResponse(err);
  }
}

/** PUT { flujos } → guarda la lista completa (validada). */
export async function PUT(req: Request) {
  try {
    const { flujos } = z.object({ flujos: z.array(z.unknown()).max(100) }).parse(await req.json());
    return NextResponse.json({ flujos: saveFlowsList(flujos) });
  } catch (err) {
    return errorResponse(err);
  }
}

/** POST { action: "probar", flujo, datos } → llama al flujo con datos de prueba. */
export async function POST(req: Request) {
  try {
    const body = z.object({ action: z.literal("probar"), flujo: z.unknown(), datos: z.unknown() }).parse(await req.json());
    return NextResponse.json(await testFlow(body.flujo, body.datos));
  } catch (err) {
    return errorResponse(err);
  }
}
