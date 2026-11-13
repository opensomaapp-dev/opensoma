import { NextResponse } from "next/server";
import { notePerson } from "@/lib/fs/runs-fs";
import { whoFrom } from "@/lib/who";
import { z } from "zod";
import { errorResponse } from "@/lib/api/route-errors";
import { answer, questions } from "@/lib/fs/questions-fs";
import { tr } from "@/i18n/text";

export const dynamic = "force-dynamic";

/** GET [?run=ID] → consultas de los agentes a la persona (sin corrida: las pendientes de todas). */
export async function GET(req: Request) {
  try {
    const run = new URL(req.url).searchParams.get("run");
    return NextResponse.json({ items: questions(run) });
  } catch (err) {
    return errorResponse(err);
  }
}

const schema = z.object({
  run: z.string().min(4),
  id: z.string().regex(/^[a-z0-9]{10}$/, tr("Consulta inválida")),
  answer: z.string().trim().min(1, tr("Escribí la respuesta")).max(8000),
});

/** POST { run, id, answer } → responde la consulta; el agente sigue con la respuesta. */
export async function POST(req: Request) {
  try {
    const b = schema.parse(await req.json());
    // opensoma marca los pedidos que llegan desde el celular (por el puente)
    const via = req.headers.get("x-opensoma-celular") ? "celular" : "panel";
    const answered = answer(b.run, b.id, b.answer, via);
    notePerson(b.run, "answer", whoFrom(req));
    return NextResponse.json(answered);
  } catch (err) {
    return errorResponse(err);
  }
}
