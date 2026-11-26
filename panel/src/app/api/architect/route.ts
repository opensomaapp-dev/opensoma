import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api/route-errors";
import { proposals, startProposal } from "@/lib/fs/architect-fs";
import { tr } from "@/i18n/text";

export const dynamic = "force-dynamic";

/** GET → propuestas de equipo del proyecto (la más nueva primero). */
export async function GET() {
  try {
    return NextResponse.json({ items: proposals() });
  } catch (err) {
    return errorResponse(err);
  }
}

const startSchema = z.object({
  company: z.string().trim().min(10, tr("Contá un poco más de la empresa (qué hace, para quién)")).max(6000),
  process: z.string().trim().min(10, tr("Contá un poco más del proceso que querés automatizar")).max(8000),
  context: z.string().max(20000).optional(),
  tool: z.string().regex(/^[a-z-]+$/).nullable().optional(),
  model: z.string().trim().max(200).nullable().optional(),
  adjuntos: z.array(z.string().regex(/^[a-z0-9]{16}$/)).max(5, tr("Hasta 5 archivos")).default([]),
  // De dónde sale el trabajo: un servicio conectado y el link (la página de Notion, el tablero de Jira…)
  source: z.object({ service: z.string().regex(/^[a-z][a-z0-9_-]{0,40}$/).nullable().optional(), link: z.string().trim().max(2000).nullable().optional() }).optional(),
});

/** POST { company, process, context?, tool?, model?, adjuntos?, source? } → crea la propuesta y pone a trabajar al arquitecto. */
export async function POST(req: Request) {
  try {
    const body = startSchema.parse(await req.json());
    return NextResponse.json({ id: startProposal(body) }, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}
