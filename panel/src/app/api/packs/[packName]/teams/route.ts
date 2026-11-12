import { NextResponse } from "next/server";
import { ApiError } from "@/lib/api/client";
import { assertCan } from "@/lib/permissions";
import { listPackTeams, resolvePackName } from "@/lib/fs/packs-fs";
import { tr } from "@/i18n/text";

type Ctx = { params: Promise<{ packName: string }> };

/** Equipos listos que trae el pack. */
export async function GET(_req: Request, ctx: Ctx) {
  try {
    assertCan("pack:view");
    const { packName: raw } = await ctx.params;
    return NextResponse.json({ items: await listPackTeams(await resolvePackName(raw)) });
  } catch (err) {
    if (err instanceof ApiError) return NextResponse.json({ message: err.message }, { status: err.status });
    console.error(err);
    return NextResponse.json({ message: tr("No se pudo completar la operación. Reintentar") }, { status: 500 });
  }
}
