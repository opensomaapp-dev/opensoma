import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError } from "@/lib/api/client";
import { tr } from "@/i18n/text";

/** Respuesta de error común de las rutas de la API. */
export function errorResponse(err: unknown) {
  if (err instanceof ApiError) return NextResponse.json({ message: err.message }, { status: err.status });
  if (err instanceof z.ZodError) {
    return NextResponse.json({ message: err.issues[0]?.message ?? tr("Datos inválidos") }, { status: 400 });
  }
  console.error(err);
  return NextResponse.json({ message: tr("No se pudo completar la operación. Reintentar") }, { status: 500 });
}
