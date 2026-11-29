import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError } from "@/lib/api/client";
import { getSprint, sprintOp } from "@/lib/fs/shared-board-fs";
import { whoFrom } from "@/lib/who";
import { tr } from "@/i18n/text";

/**
 * Los **sprints** del proyecto (`board/sprint.mjs` del motor): qué entra si se cierra el sprint ahora, cerrarlo, su
 * objetivo y la retro (decidir una acción, sumar o descartar lo que propone el equipo Scrum). Como el resto del
 * tablero compartido, no está en la lista de lo que puede pedir el celular ni otra PC.
 */
function errorResponse(err: unknown) {
  if (err instanceof ApiError) return NextResponse.json({ message: err.message }, { status: err.status });
  if (err instanceof z.ZodError) return NextResponse.json({ message: err.issues[0]?.message ?? tr("Datos inválidos") }, { status: 400 });
  console.error(err);
  return NextResponse.json({ message: tr("No se pudo completar la operación. Reintentar") }, { status: 500 });
}

export async function GET() {
  try {
    return NextResponse.json(await getSprint());
  } catch (err) {
    return errorResponse(err);
  }
}

const sprintNumber = z.number().int().min(1).max(100_000);
const schema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("close"), onto: z.string().regex(/^[\w-]{4,64}$/).nullable().optional() }),
  z.object({ op: z.literal("goal"), n: sprintNumber, text: z.string().max(300).nullable() }),
  z.object({ op: z.literal("decide"), n: sprintNumber, id: z.string().min(1).max(120), status: z.enum(["open", "accepted", "discarded"]) }),
  z.object({ op: z.literal("proposal"), action: z.enum(["apply", "discard"]) }),
  z.object({ op: z.literal("brief"), n: sprintNumber }),
]);

export async function POST(req: Request) {
  try {
    return NextResponse.json(await sprintOp(schema.parse(await req.json()), whoFrom(req)));
  } catch (err) {
    return errorResponse(err);
  }
}
