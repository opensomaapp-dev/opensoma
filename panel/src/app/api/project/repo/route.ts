import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError } from "@/lib/api/client";
import { getRepoStatus, repoOp } from "@/lib/fs/opensoma-repo-fs";
import { tr } from "@/i18n/text";

/**
 * El **repositorio de opensoma** de este proyecto (`repos/opensoma-repos.mjs` del motor): a cuál está conectado, los
 * y desconectarlo o volver a conectarlo. Conectarse, se conecta solo. No está en la lista de lo que puede pedir el celular ni
 * otra PC: dónde se guarda lo de opensoma lo decide quien está en esta PC.
 */
function errorResponse(err: unknown) {
  if (err instanceof ApiError) return NextResponse.json({ message: err.message }, { status: err.status });
  if (err instanceof z.ZodError) return NextResponse.json({ message: err.issues[0]?.message ?? tr("Datos inválidos") }, { status: 400 });
  console.error(err);
  return NextResponse.json({ message: tr("No se pudo completar la operación. Reintentar") }, { status: 500 });
}

export async function GET() {
  try {
    return NextResponse.json(await getRepoStatus());
  } catch (err) {
    return errorResponse(err);
  }
}

const schema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("unlink") }),
  z.object({ op: z.literal("again") }),
]);

export async function POST(req: Request) {
  try {
    return NextResponse.json(await repoOp(schema.parse(await req.json())));
  } catch (err) {
    return errorResponse(err);
  }
}
