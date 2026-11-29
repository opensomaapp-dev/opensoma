import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError } from "@/lib/api/client";
import { currentStart, listRuns, newRunId, notePerson, startRun } from "@/lib/fs/runs-fs";
import { getSharedBoard, launchBudget, sharedBoardOp, type SharedTask } from "@/lib/fs/shared-board-fs";
import { whoFrom } from "@/lib/who";
import { tr } from "@/i18n/text";

function errorResponse(err: unknown) {
  if (err instanceof ApiError) return NextResponse.json({ message: err.message }, { status: err.status });
  if (err instanceof z.ZodError) {
    return NextResponse.json({ message: err.issues[0]?.message ?? tr("Datos inválidos") }, { status: 400 });
  }
  console.error(err);
  return NextResponse.json({ message: tr("No se pudo completar la operación. Reintentar") }, { status: 500 });
}

export async function GET() {
  try {
    return NextResponse.json({ items: listRuns(), current: currentStart() });
  } catch (err) {
    return errorResponse(err);
  }
}

const startSchema = z.object({
  order: z.string().min(1, tr("Escribí la orden para el equipo")),
  team: z.string().regex(/^[a-z0-9][a-z0-9-]*$/).nullable().optional(),
  // Sesión anterior cuyo trabajo es el punto de partida
  from: z.string().regex(/^[\w-]{4,64}$/).nullable().optional(),
  // La tarea del tablero del proyecto (el compartido entre PCs) que va a trabajar esta sesión
  projectTask: z.string().regex(/^P-\d{1,6}$/, tr("Tarea inválida")).nullable().optional(),
  spec: z
    .object({ kind: z.enum(["notion", "url", "file", "text"]), value: z.string() })
    .nullable()
    .optional(),
});

export async function POST(req: Request) {
  try {
    const { order, spec, team, from, projectTask } = startSchema.parse(await req.json());
    const who = whoFrom(req);
    if (!projectTask) {
      const id = startRun(order, spec?.value.trim() ? spec : null, team ?? null, from ?? null, { by: { account: who.account, floor: who.floor } });
      notePerson(id, "start", who);
      return NextResponse.json({ id }, { status: 201 });
    }
    // Atada a una tarea del proyecto: primero se toma para esta PC (si otra PC la tomó antes, la sesión no arranca:
    // es justo lo que evita que dos oficinas hagan lo mismo) y recién después se lanza
    const board = await getSharedBoard(who, { fresh: true });
    // Tomar una tarea sin conexión se puede (queda en la cola), pero lanzar una sesión no: es trabajo caro, y si
    // mientras tanto otra PC la tomó se haría dos veces
    if (board.offline) throw new ApiError(tr("Para lanzar una sesión desde una tarea del proyecto hace falta conexión con el repositorio remoto."), 409);
    const before = board.tasks.find((t) => t.id === projectTask);
    const id = newRunId();
    const task = (await sharedBoardOp("claim", { id: projectTask, run: id }, who)) as SharedTask;
    try {
      if (task.pending) throw new ApiError(tr("Para lanzar una sesión desde una tarea del proyecto hace falta conexión con el repositorio remoto."), 409);
      // El tope de gasto del frente (o de esta PC): la sesión recibe lo que le queda, y con nada no arranca
      const left = await launchBudget(projectTask, who);
      if ((left.budgetUsd !== null && left.budgetUsd <= 0) || (left.budgetTokens !== null && left.budgetTokens !== undefined && left.budgetTokens <= 0)) throw new ApiError(tr("No se puede lanzar: ya se gastó {why}. Subilo en Pisos, o sacalo.", { why: left.why ?? "" }), 409);
      startRun(order, spec?.value.trim() ? spec : null, team ?? null, from ?? null, { id, projectTask: { id: task.id, title: task.title, by: { account: task.claim?.account ?? null, floor: task.claim?.floor ?? null }, budgetUsd: left.budgetUsd, budgetTokens: left.budgetTokens ?? null } });
    } catch (err) {
      // No arrancó: si la tarea se tomó recién para esto, vuelve a quedar libre (si ya era de esta PC, sigue siéndolo)
      if (before?.status !== "doing") await sharedBoardOp("release", { id: projectTask }, who).catch(() => {});
      throw err;
    }
    notePerson(id, "start", who);
    return NextResponse.json({ id }, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}
