import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError } from "@/lib/api/client";
import { getSharedBoard, officeRequestOp, sharedBoardOp } from "@/lib/fs/shared-board-fs";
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

/** GET → el tablero. Con `?fresco=1` no usa lo que recordaba (otra PC avisó que cambió). */
export async function GET(req: Request) {
  try {
    return NextResponse.json(await getSharedBoard(whoFrom(req), { fresh: new URL(req.url).searchParams.get("fresco") === "1" }));
  } catch (err) {
    return errorResponse(err);
  }
}

const id = z.string().regex(/^P-\d{1,6}$/, tr("Tarea inválida"));
const request = z.string().regex(/^R-\d{1,6}$/, tr("Pedido inválido"));
// Lo del frente: de qué depende, a qué PC le toca y qué entrega
const money = z.number().positive().max(1_000_000).nullable().optional();
// El tope en tokens: un entero (el que vale para todas las herramientas)
const tokens = z.number().int().positive().max(1_000_000_000_000).nullable().optional();
const front = { dependsOn: z.array(id).max(20).optional(), assignedTo: z.string().trim().max(80).nullable().optional(), deliverables: z.string().max(2000).nullable().optional(), craft: z.string().trim().max(60).nullable().optional(), budgetUsd: money, budgetTokens: tokens };
const schema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("create"), title: z.string().trim().min(3, tr("Escribí un título para la tarea")).max(200), description: z.string().max(8000).nullable().optional(), ...front }),
  z.object({ op: z.literal("edit"), id, title: z.string().trim().min(3, tr("Escribí un título para la tarea")).max(200).optional(), description: z.string().max(8000).nullable().optional(), ...front }),
  z.object({ op: z.literal("claim"), id, run: z.string().regex(/^[\w-]{4,64}$/).nullable().optional() }),
  z.object({ op: z.literal("release"), id, force: z.boolean().optional() }),
  z.object({ op: z.literal("finish"), id, note: z.string().max(2000).nullable().optional() }),
  z.object({ op: z.literal("reopen"), id }),
  z.object({ op: z.literal("remove"), id }),
  // Pasar un frente a otra PC, el tope de gasto de una PC, y dar por leídos los avisos de cambios que no entraron
  z.object({ op: z.literal("move"), id, to: z.string().trim().min(1).max(80) }),
  z.object({ op: z.literal("office"), floor: z.string().trim().min(1).max(80), budgetUsd: money, budgetTokens: tokens }),
  // La fecha objetivo del proyecto («AAAA-MM-DD»); null la saca
  z.object({ op: z.literal("deadline"), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, tr("Esa fecha no es válida")).nullable() }),
  z.object({ op: z.literal("notes") }),
  // Pedidos entre oficinas: pedirle algo a otra (atado o no a la consulta que frena a una sesión de esta PC), dejarlo
  // en espera de un frente, responderlo y retirarlo
  z.object({ op: z.literal("say"), request, text: z.string().trim().min(1, tr("Escribí el mensaje")).max(1000), busy: z.boolean().optional(), accepted: z.boolean().optional(), ended: z.boolean().optional() }),
  z.object({ op: z.literal("ask"), text: z.string().trim().min(3, tr("Escribí qué necesitás de la otra oficina")).max(2000), to: z.string().trim().max(80).nullable().optional(), run: z.string().regex(/^[\w-]{4,64}$/).nullable().optional(), question: z.string().regex(/^[a-z0-9]{10}$/).nullable().optional() }),
  z.object({ op: z.literal("hold"), request, front: id, text: z.string().max(600).nullable().optional() }),
  z.object({ op: z.literal("answer"), request, text: z.string().trim().min(1, tr("Escribí la respuesta")).max(4000), files: z.array(z.string().max(300)).max(20).optional() }),
  z.object({ op: z.literal("cancel"), request }),
  // Que esta PC conteste sola (o no) los pedidos que ya puede resolver
  z.object({ op: z.literal("auto"), on: z.boolean() }),
]);

/** POST { op, … } → un cambio en el tablero del proyecto. Devuelve el tablero como quedó. */
export async function POST(req: Request) {
  try {
    const body = schema.parse(await req.json());
    const who = whoFrom(req);
    if (body.op === "ask" || body.op === "hold" || body.op === "answer" || body.op === "cancel" || body.op === "say" || body.op === "auto") await officeRequestOp(body, who);
    else await sharedBoardOp(body.op, body, who);
    return NextResponse.json(await getSharedBoard(who));
  } catch (err) {
    return errorResponse(err);
  }
}
