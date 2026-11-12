import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError } from "@/lib/api/client";
import { assertCan } from "@/lib/permissions";
import {
  deleteSkill,
  pathExists,
  readTextFile,
  resolvePackName,
  skillFile,
  syncPackFileToLibrary,
  writeTextFile,
} from "@/lib/fs/packs-fs";
import { tr } from "@/i18n/text";

type Ctx = { params: Promise<{ packName: string; skillId: string }> };

function errorResponse(err: unknown) {
  if (err instanceof ApiError) {
    return NextResponse.json({ message: err.message }, { status: err.status });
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
    const { packName: raw, skillId } = await ctx.params;
    const packName = await resolvePackName(raw);
    const content = await readTextFile(skillFile(packName, skillId));
    return NextResponse.json({
      id: skillId,
      content,
      path: `.opensoma/skills/${skillId}/SKILL.md`,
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
    const { packName: raw, skillId } = await ctx.params;
    const packName = await resolvePackName(raw);
    if (!(await pathExists(skillFile(packName, skillId)))) {
      throw new ApiError(tr("No se encontró la skill"), 404);
    }
    const body = putSchema.parse(await req.json());
    await writeTextFile(skillFile(packName, skillId), body.content);
    const library = await syncPackFileToLibrary(packName, "skill", skillId, body.content);
    return NextResponse.json({
      id: skillId,
      content: body.content,
      library,
      path: `.opensoma/skills/${skillId}/SKILL.md`,
    });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    assertCan("pack:edit");
    const { packName: raw, skillId } = await ctx.params;
    const packName = await resolvePackName(raw);
    await deleteSkill(packName, skillId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
