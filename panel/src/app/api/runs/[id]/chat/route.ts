import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api/route-errors";
import { chats, startChat } from "@/lib/fs/chat-fs";
import { tr } from "@/i18n/text";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** GET → chats de la corrida y roles del equipo con los que se puede hablar. */
export async function GET(_req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    return NextResponse.json(chats(id));
  } catch (err) {
    return errorResponse(err);
  }
}

const schema = z.object({
  role: z.string().regex(/^[a-z][a-z0-9-]*$/, tr("Elegí el agente")),
  text: z.string().trim().max(60_000).default(""),
  adjuntos: z.array(z.string().regex(/^[a-z0-9]{16}$/)).max(5, tr("Hasta 5 archivos por mensaje")).default([]),
}).refine((b) => b.text || b.adjuntos.length, tr("Escribí el mensaje"));

/** POST { role, text, adjuntos? } → nuevo chat con ese rol; el agente se pone a trabajar. */
export async function POST(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const b = schema.parse(await req.json());
    return NextResponse.json({ id: startChat(id, b.role, b.text, b.adjuntos) }, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}
