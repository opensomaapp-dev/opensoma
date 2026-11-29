import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError } from "@/lib/api/client";
import { assertCan } from "@/lib/permissions";
import { packUpdateSchema } from "@/lib/schemas/pack";
import {
  deletePackOnDisk,
  pathExists,
  packDir,
  readPack,
  updatePackOnDisk,
} from "@/lib/fs/packs-fs";
import { tr } from "@/i18n/text";

type Ctx = { params: Promise<{ packName: string }> };

function errorResponse(err: unknown) {
  if (err instanceof ApiError) {
    return NextResponse.json({ message: err.message }, { status: err.status });
  }
  if (err instanceof z.ZodError) {
    return NextResponse.json(
      { message: err.issues[0]?.message ?? tr("Datos inválidos") },
      { status: 400 },
    );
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
    const { packName } = await ctx.params;
    return NextResponse.json(await readPack(packName));
  } catch (err) {
    return errorResponse(err);
  }
}

export async function PUT(req: Request, ctx: Ctx) {
  try {
    assertCan("pack:edit");
    const { packName } = await ctx.params;
    const raw = (await req.json()) as Record<string, unknown>;
    const parsed = packUpdateSchema.parse(raw);
    // Solo lo que vino en el pedido: el resto de los datos del pack queda como está (los valores por defecto del
    // esquema pisaban la versión, la especialidad y el dueño al guardar otra cosa)
    const patch = Object.fromEntries(Object.entries(parsed).filter(([k]) => raw && k in raw)) as typeof parsed;
    return NextResponse.json(await updatePackOnDisk(packName, patch));
  } catch (err) {
    return errorResponse(err);
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    assertCan("pack:delete");
    const { packName } = await ctx.params;
    if (!(await pathExists(packDir(packName)))) {
      throw new ApiError(tr("No se encontró el pack en disco"), 404);
    }
    await deletePackOnDisk(packName);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
