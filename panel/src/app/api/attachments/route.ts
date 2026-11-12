import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api/route-errors";
import { uploadPart } from "@/lib/fs/attachments-fs";

export const dynamic = "force-dynamic";

const schema = z.object({
  id: z.string().regex(/^[a-z0-9]{16}$/).optional(),
  nombre: z.string().min(1).max(300),
  tipo: z.string().max(200).optional(),
  bytes: z.number().int().nonnegative(),
  parte: z.number().int().nonnegative(),
  partes: z.number().int().positive(),
  datos: z.string(),
});

/**
 * POST { id?, nombre, tipo, bytes, parte, partes, datos (base64) } → sube una parte de un adjunto de chat.
 * La primera parte (sin id) crea el adjunto y devuelve su id; con la última, `completo: true`.
 */
export async function POST(req: Request) {
  try {
    return NextResponse.json(uploadPart(schema.parse(await req.json())));
  } catch (err) {
    return errorResponse(err);
  }
}
