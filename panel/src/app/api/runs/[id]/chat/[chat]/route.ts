import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError } from "@/lib/api/client";
import { errorResponse } from "@/lib/api/route-errors";
import { chatDetail, retryChat, sendChat } from "@/lib/fs/chat-fs";
import { tr } from "@/i18n/text";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string; chat: string }> };

/** GET → la conversación y lo que está haciendo el agente. */
export async function GET(_req: Request, { params }: Ctx) {
  try {
    const { id, chat } = await params;
    return NextResponse.json(chatDetail(id, chat));
  } catch (err) {
    return errorResponse(err);
  }
}

const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("send"),
    text: z.string().trim().max(60_000).default(""),
    adjuntos: z.array(z.string().regex(/^[a-z0-9]{16}$/)).max(5, tr("Hasta 5 archivos por mensaje")).default([]),
  }),
  z.object({ action: z.literal("retry") }),
]);

/** POST { action: send, text } | { action: retry } */
export async function POST(req: Request, { params }: Ctx) {
  try {
    const { id, chat } = await params;
    const b = schema.parse(await req.json());
    if (b.action === "send") {
      if (!b.text && !b.adjuntos.length) throw new ApiError(tr("Escribí el mensaje"), 400);
      sendChat(id, chat, b.text, b.adjuntos);
    }
    else retryChat(id, chat);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
