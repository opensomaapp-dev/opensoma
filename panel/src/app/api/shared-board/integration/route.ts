import { NextResponse } from "next/server";
import { ApiError } from "@/lib/api/client";
import { getIntegration, integrateNow } from "@/lib/fs/shared-board-fs";
import { whoFrom } from "@/lib/who";
import { tr } from "@/i18n/text";

/**
 * La integración entre oficinas (`run/integrate.mjs` del motor): qué frentes hay para juntar y juntarlos en una rama.
 * Como el resto del tablero compartido, no está en la lista de lo que puede pedir el celular ni otra PC.
 */
function errorResponse(err: unknown) {
  if (err instanceof ApiError) return NextResponse.json({ message: err.message }, { status: err.status });
  console.error(err);
  return NextResponse.json({ message: tr("No se pudo completar la operación. Reintentar") }, { status: 500 });
}

export async function GET() {
  try {
    return NextResponse.json(await getIntegration());
  } catch (err) {
    return errorResponse(err);
  }
}

/** POST { onto? } → integra ahora (`onto`: la sesión terminada de la que partir). Devuelve cómo salió (con el choque, si lo hubo). */
export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as { onto?: unknown } | null;
    const onto = typeof body?.onto === "string" && /^[\w-]{4,64}$/.test(body.onto) ? body.onto : null;
    return NextResponse.json(await integrateNow(whoFrom(req), onto));
  } catch (err) {
    return errorResponse(err);
  }
}
