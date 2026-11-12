import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api/route-errors";
import { addComment, codeComments, editComment, sendComments, suggestRoutes } from "@/lib/fs/code-review-fs";
import { tr } from "@/i18n/text";

export const dynamic = "force-dynamic";

/** GET → comentarios del editor (con el estado de su tarea) y las sesiones a las que se pueden enviar. */
export async function GET() {
  try {
    return NextResponse.json(codeComments());
  } catch (err) {
    return errorResponse(err);
  }
}

const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("add"),
    file: z.string().min(1).max(1000),
    line: z.number().int().positive().nullable().optional(),
    endLine: z.number().int().positive().nullable().optional(),
    excerpt: z.string().max(4000).optional(),
    text: z.string().trim().min(1, tr("Escribí el comentario")).max(8000),
  }),
  z.object({ action: z.literal("edit"), id: z.string().min(1).max(40), text: z.string().trim().min(1, tr("Escribí el comentario")).max(8000) }),
  z.object({ action: z.literal("delete"), id: z.string().min(1).max(40) }),
  z.object({ action: z.literal("suggest"), run: z.string().max(80).nullable().optional() }),
  z.object({
    action: z.literal("send"),
    run: z.string().max(80).nullable().optional(),
    // Por archivo: quiénes intervienen y si es la sugerencia de la IA tal cual o la cambió la persona
    routes: z
      .record(z.string().max(1000), z.object({ roles: z.array(z.string().regex(/^[a-z][a-z0-9-]*$/)).min(1).max(20), by: z.enum(["ia", "persona"]) }))
      .optional(),
  }),
]);

/** POST { action: add | edit | delete | suggest | send } */
export async function POST(req: Request) {
  try {
    const b = schema.parse(await req.json());
    switch (b.action) {
      case "add":
        return NextResponse.json(addComment(b));
      case "edit":
        return NextResponse.json(editComment(b.id, { text: b.text }));
      case "delete":
        return NextResponse.json(editComment(b.id, { remove: true }));
      case "suggest":
        return NextResponse.json(await suggestRoutes(b.run));
      case "send":
        return NextResponse.json(sendComments(b.run, b.routes ?? {}));
    }
  } catch (err) {
    return errorResponse(err);
  }
}
