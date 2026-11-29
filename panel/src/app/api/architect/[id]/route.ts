import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api/route-errors";
import { answerProposal, changeProposal, installProposal, packProposal, proposal, retryProposal } from "@/lib/fs/architect-fs";
import { tr } from "@/i18n/text";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** GET → estado, archivos de la propuesta (equipo, skills, reglas, explicación) y la actividad del arquitecto. */
export async function GET(_req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    return NextResponse.json(proposal(id));
  } catch (err) {
    return errorResponse(err);
  }
}

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("changes"),
    text: z.string().trim().min(5, tr("Escribí qué querés cambiar")).max(8000),
    adjuntos: z.array(z.string().regex(/^[a-z0-9]{16}$/)).max(5, tr("Hasta 5 archivos")).default([]),
  }),
  // Las respuestas a lo que preguntó el arquitecto antes de diseñar (vacío: que siga con lo que suponga)
  z.object({ action: z.literal("answers"), answers: z.record(z.string().regex(/^p\d$/), z.string().max(1000)).default({}) }),
  z.object({ action: z.literal("retry") }),
  z.object({ action: z.literal("install"), asDefault: z.boolean().default(false) }),
  z.object({
    action: z.literal("pack"),
    name: z.string().trim().regex(/^[a-z0-9][a-z0-9-]{1,40}$/, tr("El nombre va en minúsculas, números y guiones")),
    version: z.string().trim().regex(/^\d+(\.\d+){0,2}$/, tr("La versión va como 1.0")).default("1.0"),
    // La carpeta que eligió la persona para el .zip (sin ella, al lado del pack). Desde el celular no se puede guardar.
    folder: z.string().trim().max(1000).optional(),
  }),
]);

/** POST { action: changes | answers | retry | install | pack } */
export async function POST(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const body = actionSchema.parse(await req.json());
    if (body.action === "changes") changeProposal(id, body.text, body.adjuntos);
    else if (body.action === "answers") answerProposal(id, body.answers);
    else if (body.action === "retry") retryProposal(id);
    else if (body.action === "pack") return NextResponse.json(await packProposal(id, body.name, body.version, body.folder));
    else return NextResponse.json(await installProposal(id, body.asDefault));
    return NextResponse.json({ ok: true });
  } catch (err) {
    const e = err as { problems?: string[] };
    if (e?.problems) {
      return NextResponse.json({ message: (err as Error).message, problems: e.problems }, { status: 400 });
    }
    return errorResponse(err);
  }
}
