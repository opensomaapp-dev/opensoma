import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError } from "@/lib/api/client";
import { readBaseAgent, saveBaseAgent } from "@/lib/fs/team-fs";
import { tr } from "@/i18n/text";

type Ctx = { params: Promise<{ agentId: string }> };

function errorResponse(err: unknown) {
  if (err instanceof ApiError) return NextResponse.json({ message: err.message }, { status: err.status });
  if (err instanceof z.ZodError) return NextResponse.json({ message: err.issues[0]?.message ?? tr("Datos inválidos") }, { status: 400 });
  console.error(err);
  return NextResponse.json({ message: tr("No se pudo completar la operación. Reintentar") }, { status: 500 });
}

/** GET → las instrucciones del agente base (sin su encabezado), de dónde vienen y si se pueden cambiar. */
export async function GET(_req: Request, ctx: Ctx) {
  try {
    const { agentId } = await ctx.params;
    return NextResponse.json(readBaseAgent(agentId));
  } catch (err) {
    return errorResponse(err);
  }
}

/** PUT { body } → guarda las instrucciones (en su pack, si viene de uno) y vuelve a armar el equipo. */
export async function PUT(req: Request, ctx: Ctx) {
  try {
    const { agentId } = await ctx.params;
    const { body } = z.object({ body: z.string().trim().min(1, tr("Las instrucciones no pueden quedar vacías")) }).parse(await req.json());
    return NextResponse.json(await saveBaseAgent(agentId, body));
  } catch (err) {
    return errorResponse(err);
  }
}
