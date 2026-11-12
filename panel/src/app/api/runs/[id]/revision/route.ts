import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api/route-errors";
import { emailView } from "@/lib/fs/email-fs";
import { officeView } from "@/lib/fs/office-fs";
import {
  reviewAddComment,
  reviewCreate,
  reviewListDir,
  reviewFile,
  reviewFiles,
  reviewOpen,
  reviewSaveEdit,
  reviewSend,
  reviewSetReviewed,
  reviewTaskDiff,
  reviewUpdateComment,
} from "@/lib/fs/revision-fs";
import { tr } from "@/i18n/text";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * GET → archivos de la entrega y la revisión; ?file=ruta → un archivo (antes, ahora y sus cambios);
 * ?file=ruta&view=office → un Word o Excel como documento o planilla, con lo que cambió;
 * ?file=ruta&view=email → un mail (.eml); ?file=ruta&task=TASK-n → lo que cambió esa tarea en el archivo.
 */
export async function GET(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const q = new URL(req.url).searchParams;
    const file = q.get("file");
    if (q.has("dir")) return NextResponse.json({ entries: reviewListDir(id, q.get("dir") ?? "") });
    if (file && q.get("view") === "office") return NextResponse.json(await officeView(id, file));
    if (file && q.get("view") === "email") return NextResponse.json(await emailView(id, file));
    if (file && q.get("task")) return NextResponse.json(reviewTaskDiff(id, file, q.get("task")!));
    return NextResponse.json(file ? reviewFile(id, file) : reviewFiles(id));
  } catch (err) {
    return errorResponse(err);
  }
}

const file = z.string().min(1).max(1000);
const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("comment"),
    file: z.string().max(1000).optional().default(""),
    replyTo: z.string().max(40).nullable().optional(),
    text: z.string().trim().min(1, tr("Escribí el comentario")).max(8000),
    line: z.number().int().positive().nullable().optional(),
    excerpt: z.string().max(4000).nullable().optional(),
    anchor: z.string().max(120).nullable().optional(),
  }),
  z.object({ action: z.literal("update"), comment: z.string().min(1), text: z.string().trim().min(1, tr("Escribí el comentario")).max(8000) }),
  z.object({ action: z.literal("delete"), comment: z.string().min(1) }),
  z.object({ action: z.literal("resolve"), comment: z.string().min(1) }),
  z.object({ action: z.literal("reviewed"), file, value: z.boolean() }),
  z.object({ action: z.literal("edit"), file, content: z.string().max(2 * 1024 * 1024) }),
  z.object({ action: z.literal("open"), file }),
  z.object({ action: z.literal("send") }),
  z.object({ action: z.literal("create"), path: z.string().trim().min(1, tr("Escribí el nombre")).max(1000), type: z.enum(["file", "dir"]) }),
]);

/** POST { action: comment | update | delete | resolve | reviewed | edit | open | send } */
export async function POST(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const b = schema.parse(await req.json());
    switch (b.action) {
      case "comment":
        return NextResponse.json(reviewAddComment(id, { file: b.file, text: b.text, line: b.line ?? null, excerpt: b.excerpt ?? null, anchor: b.anchor ?? null, replyTo: b.replyTo ?? null }), { status: 201 });
      case "update":
        return NextResponse.json(reviewUpdateComment(id, b.comment, { text: b.text }));
      case "delete":
        return NextResponse.json(reviewUpdateComment(id, b.comment, { remove: true }));
      case "resolve":
        return NextResponse.json(reviewUpdateComment(id, b.comment, { resolved: true }));
      case "reviewed":
        return NextResponse.json(reviewSetReviewed(id, b.file, b.value));
      case "edit":
        return NextResponse.json(reviewSaveEdit(id, b.file, b.content));
      case "open":
        return NextResponse.json(reviewOpen(id, b.file));
      case "send":
        return NextResponse.json(reviewSend(id));
      case "create":
        return NextResponse.json(reviewCreate(id, b.path, b.type), { status: 201 });
    }
  } catch (err) {
    return errorResponse(err);
  }
}
