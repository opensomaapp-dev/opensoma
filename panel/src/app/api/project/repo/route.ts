import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError } from "@/lib/api/client";
import { getRepoProjects, getRepoStatus, repoOp } from "@/lib/fs/opensoma-repo-fs";
import { whoFrom } from "@/lib/who";
import { tr } from "@/i18n/text";

/**
 * El **repositorio de opensoma** de este proyecto (`repos/opensoma-repos.mjs` del motor): a cuál está conectado, los
 * proyectos que ya hay en uno, y conectarlo o desconectarlo. No está en la lista de lo que puede pedir el celular ni
 * otra PC: dónde se guarda lo de opensoma lo decide quien está en esta PC.
 */
function errorResponse(err: unknown) {
  if (err instanceof ApiError) return NextResponse.json({ message: err.message }, { status: err.status });
  if (err instanceof z.ZodError) return NextResponse.json({ message: err.issues[0]?.message ?? tr("Datos inválidos") }, { status: 400 });
  console.error(err);
  return NextResponse.json({ message: tr("No se pudo completar la operación. Reintentar") }, { status: 500 });
}

const repoId = z.string().regex(/^[a-f0-9]{12}$/);

export async function GET(req: Request) {
  try {
    const repo = new URL(req.url).searchParams.get("projects");
    if (repo) return NextResponse.json({ projects: await getRepoProjects(repoId.parse(repo)) });
    return NextResponse.json(await getRepoStatus());
  } catch (err) {
    return errorResponse(err);
  }
}

const schema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("link"), repo: repoId, project: z.string().regex(/^[a-f0-9]{16}$/).nullable().optional(), name: z.string().trim().min(1).max(120).nullable().optional() }),
  z.object({ op: z.literal("unlink") }),
]);

export async function POST(req: Request) {
  try {
    return NextResponse.json(await repoOp(schema.parse(await req.json()), whoFrom(req)));
  } catch (err) {
    return errorResponse(err);
  }
}
