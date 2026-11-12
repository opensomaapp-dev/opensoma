import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/api/route-errors";
import { runCards } from "@/lib/fs/cards-fs";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** GET → las cartas de cada agente de la sesión (poderes, objetos y con qué trabaja), para su ficha en la Oficina. */
export async function GET(_req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    return NextResponse.json(await runCards(id));
  } catch (err) {
    return errorResponse(err);
  }
}
