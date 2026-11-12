import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api/route-errors";
import { projectData, saveProjectData } from "@/lib/fs/project-data-fs";
import { tr } from "@/i18n/text";

export const dynamic = "force-dynamic";

const TEAM = z.string().regex(/^[a-z0-9][a-z0-9-]*$/, tr("Equipo inválido")).nullable().optional();

/** GET ?equipo=<nombre> → los datos que piden los packs (del equipo, o de todos) con su valor y qué falta. */
export async function GET(req: Request) {
  try {
    const team = TEAM.parse(new URL(req.url).searchParams.get("equipo") || null) ?? null;
    return NextResponse.json(projectData(team));
  } catch (err) {
    return errorResponse(err);
  }
}

const body = z.object({ team: TEAM, values: z.record(z.string().max(200), z.string().max(500)) });

/** POST { team, values: { "ruta.del.dato": "valor" } } → los guarda en project.yaml (solo los que pide un pack). */
export async function POST(req: Request) {
  try {
    const b = body.parse(await req.json());
    return NextResponse.json(saveProjectData(b.team ?? null, b.values));
  } catch (err) {
    return errorResponse(err);
  }
}
