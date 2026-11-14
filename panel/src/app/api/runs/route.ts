import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError } from "@/lib/api/client";
import { currentStart, listRuns, newRunId, notePerson, startRun } from "@/lib/fs/runs-fs";
import { getSharedBoard, sharedBoardOp, type SharedTask } from "@/lib/fs/shared-board-fs";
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
      const id = startRun(order, spec?.value.trim() ? spec : null, team ?? null, from ?? null);
      notePerson(id, "start", who);
      return NextResponse.json({ id }, { status: 201 });
    }
    // Atada a una tarea del proyecto: primero se toma para esta PC (si otra PC la tomó antes, la sesión no arranca:
    // es justo lo que evita que dos oficinas hagan lo mismo) y recién después se lanza
    const before = (await getSharedBoard(who)).tasks.find((t) => t.id === projectTask);
    const id = newRunId();
    const task = (await sharedBoardOp("claim", { id: projectTask, run: id }, who)) as SharedTask;
    try {
      startRun(order, spec?.value.trim() ? spec : null, team ?? null, from ?? null, { id, projectTask: { id: task.id, title: task.title, by: { account: task.claim?.account ?? null, floor: task.claim?.floor ?? null } } });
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
