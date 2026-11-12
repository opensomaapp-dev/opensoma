import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError } from "@/lib/api/client";
import { assertCan } from "@/lib/permissions";
import {
  readPackReadme,
  resolvePackName,
  writePackReadme,
} from "@/lib/fs/packs-fs";
import { tr } from "@/i18n/text";

type Ctx = { params: Promise<{ packName: string }> };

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
    const { packName: raw } = await ctx.params;
    const packName = await resolvePackName(raw);
    const doc = await readPackReadme(packName);
    return NextResponse.json(doc);
  } catch (err) {
    return errorResponse(err);
  }
}

const putSchema = z.object({
  content: z.string(),
});

export async function PUT(req: Request, ctx: Ctx) {
  try {
    assertCan("pack:edit");
    const { packName: raw } = await ctx.params;
    const packName = await resolvePackName(raw);
    const body = putSchema.parse(await req.json());
    const doc = await writePackReadme(packName, body.content);
    return NextResponse.json(doc);
  } catch (err) {
    return errorResponse(err);
  }
}
