import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError } from "@/lib/api/client";
import { assertCan } from "@/lib/permissions";
import {
  agentFile,
  deleteAgent,
  pathExists,
  readTextFile,
  resolvePackName,
  syncPackFileToLibrary,
  writeTextFile,
} from "@/lib/fs/packs-fs";
import { tr } from "@/i18n/text";

type Ctx = { params: Promise<{ packName: string; agentId: string }> };

function errorResponse(err: unknown) {
  if (err instanceof ApiError) {
    return NextResponse.json({ message: err.message }, { status: err.status });
  }
  if (err instanceof z.ZodError) {
    return NextResponse.json({ message: err.issues[0]?.message ?? tr("Datos inválidos") }, { status: 400 });
  }
  if (err instanceof Error && err.message.startsWith("Sin permiso")) {
    return NextResponse.json({ message: err.message }, { status: 403 });
  }
  console.error(err);
  return NextResponse.json(
    { message: tr("No se pudo completar la operación. Reintentar") },
    { status: 500 },
  );
}

export async function GET(_req: Request, ctx: Ctx) {
  try {
    assertCan("pack:view");
    const { packName: raw, agentId } = await ctx.params;
    const packName = await resolvePackName(raw);
    const content = await readTextFile(agentFile(packName, agentId));
    return NextResponse.json({
      id: agentId,
      content,
      path: `.opensoma/agents/${agentId}.md`,
    });
  } catch (err) {
    return errorResponse(err);
  }
}

const putSchema = z.object({
  content: z.string().min(1, tr("El contenido no puede quedar vacío")),
});

export async function PUT(req: Request, ctx: Ctx) {
  try {
    assertCan("pack:edit");
    const { packName: raw, agentId } = await ctx.params;
    const packName = await resolvePackName(raw);
    if (!(await pathExists(agentFile(packName, agentId)))) {
      throw new ApiError(tr("No se encontró el agente"), 404);
    }
    const body = putSchema.parse(await req.json());
    await writeTextFile(agentFile(packName, agentId), body.content);
    const library = await syncPackFileToLibrary(packName, "agent", agentId, body.content);
    return NextResponse.json({
      id: agentId,
      content: body.content,
      library,
      path: `.opensoma/agents/${agentId}.md`,
    });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    assertCan("pack:edit");
    const { packName: raw, agentId } = await ctx.params;
    const packName = await resolvePackName(raw);
    await deleteAgent(packName, agentId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
