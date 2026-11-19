import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError } from "@/lib/api/client";
import { notePerson, publishRunNow, approveRun, confirmLaunched, runSnapshot, changeRunRole, guideRun, retryStart, runRecovery, skipRunTask, deleteRunNow, openRunFolder, stopRunNow, readRun, rejectRun, resumeRun, runCode, runDiff, runTaskDetail, openStepTerminal, requestRunChanges, stepControl, stepHandoff } from "@/lib/fs/runs-fs";
import { tr } from "@/i18n/text";
import { whoFrom } from "@/lib/who";

type Ctx = { params: Promise<{ id: string }> };

function errorResponse(err: unknown) {
  if (err instanceof ApiError) return NextResponse.json({ message: err.message }, { status: err.status });
  if (err instanceof z.ZodError) {
    return NextResponse.json({ message: err.issues[0]?.message ?? tr("Datos inválidos") }, { status: 400 });
  }
  console.error(err);
  return NextResponse.json({ message: tr("No se pudo completar la operación. Reintentar") }, { status: 500 });
}

/** GET ?since=N → estado + eventos nuevos.  GET ?view=diff → cambios de la rama. */
export async function GET(req: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const url = new URL(req.url);
    if (url.searchParams.get("view") === "diff") return NextResponse.json(runDiff(id));
    if (url.searchParams.get("view") === "recovery") return NextResponse.json({ recovery: runRecovery(id) });
    if (url.searchParams.get("view") === "handoff") return NextResponse.json({ handoff: stepHandoff(id, Number(url.searchParams.get("step"))) });
    if (url.searchParams.get("view") === "task") {
      return NextResponse.json(runTaskDetail(id, url.searchParams.get("task") ?? ""));
    }
    if (url.searchParams.get("view") === "code") {
      return NextResponse.json(runCode(id, url.searchParams.get("task")));
    }
    const since = Math.max(0, Number(url.searchParams.get("since") ?? 0) || 0);
    return NextResponse.json(readRun(id, since));
  } catch (err) {
    return errorResponse(err);
  }
}

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve") }),
  z.object({ action: z.literal("reject"), feedback: z.string() }),
  z.object({ action: z.literal("resume") }),
  // Destrabar una sesión frenada: indicación para quien se frenó (y retomar o volver a correr), o saltear una tarea
  z.object({
    action: z.literal("guide"),
    text: z.string().trim().min(3, tr("Escribí la indicación")).max(8000),
    task: z.string().max(80).nullable().optional(),
    role: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/).nullable().optional(),
    resume: z.boolean().default(true),
    rerun: z.boolean().default(false),
  }),
  z.object({ action: z.literal("retry_start") }),
  z.object({ action: z.literal("skip"), task: z.string().min(1).max(80), reason: z.string().trim().max(500).default("") }),
  // Herramienta/modelo de un rol solo para esta sesión; rerun: volver a correr (desde ese rol si es de planificación)
  z.object({
    action: z.literal("role"),
    role: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
    tool: z.string().max(40).nullable(),
    model: z.string().trim().max(200).nullable().optional(),
    rerun: z.boolean().default(false),
  }),
  z.object({ action: z.literal("stop") }),
  // Publicarla para que otra PC pueda partir de ella (sube su rama y su relevo al repositorio remoto)
  z.object({ action: z.literal("publish") }),
  z.object({ action: z.literal("open"), task: z.string().nullable().optional() }),
  // Tomar el control de un paso / devolverlo / abrir la terminal del sistema con la sesión
  z.object({ action: z.enum(["takeover", "return", "terminal"]), step: z.number().int().positive() }),
  // Revisión del código: comentarios sobre líneas del diff → tarea de correcciones
  z.object({
    action: z.literal("changes"),
    task: z.string().nullable(),
    comments: z
      .array(
        z.object({
          file: z.string().min(1),
          line: z.number().int().positive().nullable(),
          side: z.enum(["new", "old"]).optional(),
          code: z.string().max(4000).optional(),
          text: z.string().trim().min(1, tr("Un comentario está vacío")),
        }),
      )
      .min(1, tr("Escribí al menos un comentario")),
  }),
]);

/** POST { action: approve | reject | resume } */
export async function POST(req: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const body = actionSchema.parse(await req.json());
    // Aprobar, pedir cambios y retomar lanzan el CLI: se espera a que arranque, y si se frena se devuelve su error
    const before = runSnapshot(id);
    const who = whoFrom(req);
    if (body.action === "approve") (approveRun(id), await confirmLaunched(id, before));
    else if (body.action === "reject") (rejectRun(id, body.feedback), await confirmLaunched(id, before));
    else if (body.action === "open") return NextResponse.json(openRunFolder(id, body.task ?? null));
    else if (body.action === "publish") {
      const published = await publishRunNow(id, who);
      notePerson(id, "publish", who);
      return NextResponse.json(published);
    }
    else if (body.action === "stop") {
      const stopped = await stopRunNow(id);
      notePerson(id, "stop", who);
      return NextResponse.json(stopped);
    }
    else if (body.action === "terminal") return NextResponse.json(openStepTerminal(id, body.step));
    else if (body.action === "changes") {
      const changes = requestRunChanges(id, body.task, body.comments);
      notePerson(id, "changes", who, { task: body.task });
      return NextResponse.json(changes, { status: 201 });
    }
    else if (body.action === "takeover" || body.action === "return") stepControl(id, body.step, body.action);
    else if (body.action === "role") await changeRunRole(id, body.role, body.tool, body.model ?? null, body.rerun);
    else if (body.action === "guide") guideRun(id, body.text, { task: body.task ?? null, role: body.role ?? null, resume: body.resume, rerun: body.rerun });
    else if (body.action === "skip") skipRunTask(id, body.task, body.reason);
    else if (body.action === "retry_start") retryStart(id);
    else (resumeRun(id), await confirmLaunched(id, before));
    // Quién lo hizo (solo si la acción pasó: las que fallan salen antes por el catch)
    if (body.action === "approve") notePerson(id, "approve", who, { gate: before.gate });
    else if (body.action === "reject") notePerson(id, "reject", who, { gate: before.gate });
    else if (body.action === "takeover" || body.action === "return") notePerson(id, body.action, who, { step: body.step });
    else if (body.action === "role") notePerson(id, "role", who, { role: body.role, tool: body.tool });
    else if (body.action === "guide") notePerson(id, "guide", who, { task: body.task ?? null, role: body.role ?? null });
    else if (body.action === "skip") notePerson(id, "skip", who, { task: body.task });
    else notePerson(id, "resume", who);
    return NextResponse.json({ ok: true }, { status: 202 });
  } catch (err) {
    return errorResponse(err);
  }
}

/** DELETE ?rama=1 → elimina la sesión (y, si se pide, la rama de git con sus cambios). */
export async function DELETE(req: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const deleteBranch = new URL(req.url).searchParams.get("rama") === "1";
    return NextResponse.json(deleteRunNow(id, deleteBranch));
  } catch (err) {
    return errorResponse(err);
  }
}
