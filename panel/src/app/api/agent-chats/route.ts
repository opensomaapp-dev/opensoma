import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api/route-errors";
import { agentChats, startAgentChat } from "@/lib/fs/tool-chat-fs";
import { CHAT_TOOLS } from "@opensoma/run/tool-chat.mjs";
import { tr } from "@/i18n/text";

export const dynamic = "force-dynamic";

/** GET → herramientas para chatear (instaladas / con sesión) y los chats del proyecto. */
export async function GET() {
  try {
    return NextResponse.json(agentChats());
  } catch (err) {
    return errorResponse(err);
  }
}

const schema = z.object({
  tool: z.enum(CHAT_TOOLS as [string, ...string[]]),
  text: z.string().trim().max(20_000).default(""),
  access: z.enum(["read-only", "write"]).default("read-only"),
  model: z.string().trim().max(200).nullable().optional(),
  adjuntos: z.array(z.string().regex(/^[a-z0-9]{16}$/)).max(5, tr("Hasta 5 archivos por mensaje")).default([]),
}).refine((b) => b.text || b.adjuntos.length, tr("Escribí el mensaje"));

/** POST { tool, text, access?, adjuntos?, model? } → nuevo chat con esa herramienta; se pone a responder. */
export async function POST(req: Request) {
  try {
    const b = schema.parse(await req.json());
    return NextResponse.json({ id: startAgentChat(b.tool, b.text, b.access, b.adjuntos, b.model || null) }, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}
