import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api/route-errors";
import { agentChat, removeAgentChat, sendAgentMessage } from "@/lib/fs/tool-chat-fs";
import { tr } from "@/i18n/text";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** GET → la conversación con su actividad (qué está haciendo la herramienta). */
export async function GET(_req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    return NextResponse.json(agentChat(id));
  } catch (err) {
    return errorResponse(err);
  }
}

/** POST { text, adjuntos?, model? } → otro mensaje en el chat; la herramienta responde. */
export async function POST(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const { text, adjuntos, model } = z
      .object({
        text: z.string().trim().max(20_000).default(""),
        adjuntos: z.array(z.string().regex(/^[a-z0-9]{16}$/)).max(5, tr("Hasta 5 archivos por mensaje")).default([]),
        model: z.string().trim().max(200).nullable().optional(),
      })
      .refine((b) => b.text || b.adjuntos.length, tr("Escribí el mensaje"))
      .parse(await req.json());
    sendAgentMessage(id, text, adjuntos, model);
    return NextResponse.json({ ok: true }, { status: 202 });
  } catch (err) {
    return errorResponse(err);
  }
}

/** DELETE → elimina el chat (conversación, actividad y sus adjuntos). */
export async function DELETE(_req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    return NextResponse.json(removeAgentChat(id));
  } catch (err) {
    return errorResponse(err);
  }
}
