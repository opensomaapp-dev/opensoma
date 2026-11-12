import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api/route-errors";
import { getSpecItem, listSpecItems, saveSpecItem, setSpecItemStatus } from "@/lib/fs/board-fs";
import { tr } from "@/i18n/text";

export const dynamic = "force-dynamic";

/** GET /api/specs → todas; GET /api/specs?id=área/nombre → una (los ids llevan barra, por eso van en la query). */
export async function GET(req: Request) {
  try {
    const id = new URL(req.url).searchParams.get("id");
    return NextResponse.json(id ? getSpecItem(id) : { items: listSpecItems() });
  } catch (err) {
    return errorResponse(err);
  }
}

const saveSchema = z.object({
  id: z.string().min(3, tr("Poné un id área/nombre")),
  content: z.string().trim().min(1, tr("La especificación necesita contenido")),
  title: z.string().optional(),
  source: z.string().nullable().optional(),
});

/** Crea o reemplaza el contenido. */
export async function PUT(req: Request) {
  try {
    return NextResponse.json(saveSpecItem(saveSchema.parse(await req.json())));
  } catch (err) {
    return errorResponse(err);
  }
}

const statusSchema = z.object({ id: z.string(), status: z.enum(["borrador", "aprobada"]) });

/** Aprobar o volver a borrador (lo hace una persona desde acá). */
export async function PATCH(req: Request) {
  try {
    const { id, status } = statusSchema.parse(await req.json());
    return NextResponse.json(setSpecItemStatus(id, status));
  } catch (err) {
    return errorResponse(err);
  }
}
