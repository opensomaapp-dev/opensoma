import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError } from "@/lib/api/client";
import { readTeamEditor, saveSecret, saveTeam } from "@/lib/fs/team-fs";
import type { TeamYaml } from "@/types/team";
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

export async function GET() {
  try {
    return NextResponse.json(await readTeamEditor());
  } catch (err) {
    return errorResponse(err);
  }
}

/** PUT { team } → guarda team.yaml y genera los agentes. */
export async function PUT(req: Request) {
  try {
    const body = z.object({ team: z.record(z.string(), z.unknown()) }).parse(await req.json());
    return NextResponse.json(await saveTeam(body.team as unknown as TeamYaml));
  } catch (err) {
    return errorResponse(err);
  }
}

/** POST { secret: { name, value } } → guarda un secreto en .opensoma/.env */
export async function POST(req: Request) {
  try {
    const body = z.object({ secret: z.object({ name: z.string(), value: z.string() }) }).parse(await req.json());
    saveSecret(body.secret.name, body.secret.value);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
