import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api/route-errors";
import { createEntry, deleteEntry, gitStatus, listDir, listFiles, openExternal, readFile, renameEntry, searchText, writeFile } from "@/lib/fs/code-fs";
import { tr } from "@/i18n/text";

export const dynamic = "force-dynamic";

/**
 * Editor de código. GET ?dir=ruta → una carpeta; ?file=ruta → un archivo; ?files → todos (abrir rápido);
 * ?buscar=texto → buscar en el proyecto; ?git → estado de git.
 */
export async function GET(req: Request) {
  try {
    const q = new URL(req.url).searchParams;
    if (q.has("dir")) return NextResponse.json({ entries: listDir(q.get("dir") ?? "") });
    if (q.has("file")) return NextResponse.json(readFile(q.get("file") ?? ""));
    if (q.has("files")) return NextResponse.json({ files: listFiles() });
    if (q.has("buscar")) return NextResponse.json(searchText(q.get("buscar") ?? ""));
    if (q.has("git")) return NextResponse.json(gitStatus());
    return NextResponse.json({ message: tr("Pedido inválido") }, { status: 400 });
  } catch (err) {
    return errorResponse(err);
  }
}

const p = z.string().min(1, tr("Falta el nombre")).max(1000);
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("save"), path: p, content: z.string().max(5 * 1024 * 1024) }),
  z.object({ action: z.literal("create"), path: p, type: z.enum(["file", "dir"]) }),
  z.object({ action: z.literal("rename"), path: p, to: p }),
  z.object({ action: z.literal("delete"), path: p }),
  z.object({ action: z.literal("open"), path: p }),
]);

export async function POST(req: Request) {
  try {
    const b = schema.parse(await req.json());
    switch (b.action) {
      case "save":
        return NextResponse.json(writeFile(b.path, b.content));
      case "create":
        return NextResponse.json(createEntry(b.path, b.type));
      case "rename":
        return NextResponse.json(renameEntry(b.path, b.to));
      case "delete":
        return NextResponse.json(deleteEntry(b.path));
      case "open":
        return NextResponse.json(openExternal(b.path));
    }
  } catch (err) {
    return errorResponse(err);
  }
}
