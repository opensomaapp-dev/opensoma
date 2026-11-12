import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError } from "@/lib/api/client";
import { exportTeamBundle, importTeamBundle } from "@/lib/fs/team-fs";
import { tr } from "@/i18n/text";

function errorResponse(err: unknown) {
  if (err instanceof ApiError) {
    const problems = (err as ApiError & { problems?: string[] }).problems;
    return NextResponse.json({ message: err.message, problems }, { status: err.status });
  }
  if (err instanceof z.ZodError) {
    return NextResponse.json({ message: err.issues[0]?.message ?? tr("Datos inválidos") }, { status: 400 });
  }
  console.error(err);
  return NextResponse.json({ message: tr("No se pudo completar la operación. Reintentar") }, { status: 500 });
}

/** GET ?assets=0|1 → descarga el equipo (.soma-team.json), con o sin skills y rules. */
export async function GET(req: Request) {
  try {
    const assets = new URL(req.url).searchParams.get("assets") !== "0";
    const { bundle, warnings, fileName } = exportTeamBundle(assets);
    return new NextResponse(`${JSON.stringify(bundle, null, 2)}\n`, {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        // Avisos (ej. valores que no se exportaron por ser posibles secretos)
        "X-Opensoma-Warnings": encodeURIComponent(JSON.stringify(warnings)),
      },
    });
  } catch (err) {
    return errorResponse(err);
  }
}

/** POST { bundle, overwrite } → importa el equipo y genera sus agentes. */
export async function POST(req: Request) {
  try {
    const body = z.object({ bundle: z.record(z.string(), z.unknown()), overwrite: z.boolean().default(false) }).parse(await req.json());
    return NextResponse.json(await importTeamBundle(body.bundle, body.overwrite));
  } catch (err) {
    return errorResponse(err);
  }
}
