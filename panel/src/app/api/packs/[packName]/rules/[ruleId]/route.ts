import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError } from "@/lib/api/client";
import { assertCan } from "@/lib/permissions";
import {
  deleteRule,
  pathExists,
  readTextFile,
  resolvePackName,
  ruleFile,
  syncPackFileToLibrary,
  writeTextFile,
} from "@/lib/fs/packs-fs";
import { tr } from "@/i18n/text";

type Ctx = { params: Promise<{ packName: string; ruleId: string }> };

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
    const { packName: raw, ruleId } = await ctx.params;
    const packName = await resolvePackName(raw);
    const decoded = decodeURIComponent(ruleId);
    const content = await readTextFile(ruleFile(packName, decoded));
    const id = decoded.endsWith(".md") ? decoded : `${decoded}.md`;
    return NextResponse.json({
      id,
      content,
      path: `.opensoma/rules/${id}`,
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
    const { packName: raw, ruleId } = await ctx.params;
    const packName = await resolvePackName(raw);
    const decoded = decodeURIComponent(ruleId);
    const file = ruleFile(packName, decoded);
    if (!(await pathExists(file))) {
      throw new ApiError(tr("No se encontró la rule"), 404);
    }
    const body = putSchema.parse(await req.json());
    await writeTextFile(file, body.content);
    const id = decoded.endsWith(".md") ? decoded : `${decoded}.md`;
    const library = await syncPackFileToLibrary(packName, "rule", id, body.content);
    return NextResponse.json({
      id,
      content: body.content,
      library,
      path: `.opensoma/rules/${id}`,
    });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    assertCan("pack:edit");
    const { packName: raw, ruleId } = await ctx.params;
    const packName = await resolvePackName(raw);
    await deleteRule(packName, decodeURIComponent(ruleId));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
