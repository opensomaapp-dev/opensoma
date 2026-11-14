import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError } from "@/lib/api/client";
import { getSharedBoard, sharedBoardOp } from "@/lib/fs/shared-board-fs";
import { whoFrom } from "@/lib/who";
import { tr } from "@/i18n/text";

/**
 * El tablero del proyecto, compartido entre las PCs (`board/shared.mjs` del motor). No está en la lista de lo que
 * puede pedir el celular ni otra PC: cada PC lo lee y lo cambia por su cuenta, contra el repositorio remoto.
 */
function errorResponse(err: unknown) {
  if (err instanceof ApiError) return NextResponse.json({ message: err.message }, { status: err.status });
  if (err instanceof z.ZodError) return NextResponse.json({ message: err.issues[0]?.message ?? tr("Datos inválidos") }, { status: 400 });
  console.error(err);
  return NextResponse.json({ message: tr("No se pudo completar la operación. Reintentar") }, { status: 500 });
}

export async function GET(req: Request) {
  try {
    return NextResponse.json(await getSharedBoard(whoFrom(req)));
  } catch (err) {
    return errorResponse(err);
  }
}

const id = z.string().regex(/^P-\d{1,6}$/, tr("Tarea inválida"));
// Lo del frente: de qué depende, a qué PC le toca y qué entrega
const front = { dependsOn: z.array(id).max(20).optional(), assignedTo: z.string().trim().max(80).nullable().optional(), deliverables: z.string().max(2000).nullable().optional() };
const schema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("create"), title: z.string().trim().min(3, tr("Escribí un título para la tarea")).max(200), description: z.string().max(8000).nullable().optional(), ...front }),
  z.object({ op: z.literal("edit"), id, title: z.string().trim().min(3, tr("Escribí un título para la tarea")).max(200).optional(), description: z.string().max(8000).nullable().optional(), ...front }),
  z.object({ op: z.literal("claim"), id, run: z.string().regex(/^[\w-]{4,64}$/).nullable().optional() }),
  z.object({ op: z.literal("release"), id, force: z.boolean().optional() }),
  z.object({ op: z.literal("finish"), id, note: z.string().max(2000).nullable().optional() }),
  z.object({ op: z.literal("reopen"), id }),
  z.object({ op: z.literal("remove"), id }),
]);

/** POST { op, … } → un cambio en el tablero del proyecto. Devuelve el tablero como quedó. */
export async function POST(req: Request) {
  try {
    const body = schema.parse(await req.json());
    const who = whoFrom(req);
    await sharedBoardOp(body.op, body, who);
    return NextResponse.json(await getSharedBoard(who));
  } catch (err) {
    return errorResponse(err);
  }
}
