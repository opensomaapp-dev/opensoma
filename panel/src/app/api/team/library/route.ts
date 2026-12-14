import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError } from "@/lib/api/client";
import { deleteLibraryItem, importSkills, readLibraryItem, saveLibraryItem } from "@/lib/fs/team-fs";
import { tr } from "@/i18n/text";

const kind = z.enum(["skill", "rule"]);

function errorResponse(err: unknown) {
  if (err instanceof ApiError) return NextResponse.json({ message: err.message }, { status: err.status });
  if (err instanceof z.ZodError) return NextResponse.json({ message: err.issues[0]?.message ?? tr("Datos inválidos") }, { status: 400 });
  console.error(err);
  return NextResponse.json({ message: tr("No se pudo completar la operación. Reintentar") }, { status: 500 });
}

/** GET ?kind=skill|rule&id= → una skill o una regla del equipo, con su contenido. */
export async function GET(req: Request) {
  try {
    const q = new URL(req.url).searchParams;
    return NextResponse.json(readLibraryItem(kind.parse(q.get("kind")), q.get("id") ?? ""));
  } catch (err) {
    return errorResponse(err);
  }
}

const file = z.object({ rel: z.string().min(1).max(300), content: z.string() });

/**
 * PUT { kind, id, content, create?, files? } → la guarda (o la crea) y vuelve a armar los agentes. `files`: los demás
 * archivos de una skill (references/, assets/, scripts/); si viene, la carpeta de la skill queda con esos.
 */
export async function PUT(req: Request) {
  try {
    const b = z.object({ kind, id: z.string().min(1), content: z.string(), create: z.boolean().optional(), files: z.array(file).optional() }).parse(await req.json());
    return NextResponse.json(await saveLibraryItem(b.kind, b.id, b.content, { create: b.create, files: b.files }));
  } catch (err) {
    return errorResponse(err);
  }
}

/**
 * POST { files: [{ path, content }], replace? } → importa las skills de una carpeta que eligió la persona (cada
 * SKILL.md con lo que cuelga de su carpeta). Si alguna ya existe y no viene `replace`, no toca nada y las devuelve.
 */
export async function POST(req: Request) {
  try {
    const b = z
      .object({ files: z.array(z.object({ path: z.string().min(1).max(600), content: z.string() })).min(1).max(2000), replace: z.boolean().optional() })
      .parse(await req.json());
    return NextResponse.json(await importSkills(b.files, { replace: b.replace }));
  } catch (err) {
    return errorResponse(err);
  }
}

/** DELETE ?kind=&id= → la borra y vuelve a armar los agentes. */
export async function DELETE(req: Request) {
  try {
    const q = new URL(req.url).searchParams;
    await deleteLibraryItem(kind.parse(q.get("kind")), q.get("id") ?? "");
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
