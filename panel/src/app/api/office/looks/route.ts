import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api/route-errors";
import { getProjectRoot } from "@/lib/fs/packs-fs";
import { readOfficeLooks, writeOfficeLook } from "@opensoma/lib/office-looks.mjs";
import { tr } from "@/i18n/text";

export const dynamic = "force-dynamic";

/** GET → cómo vistió la persona a cada agente en la oficina clara: `{ roles: { rol: aspecto } }`. */
export async function GET() {
  try {
    return NextResponse.json({ roles: readOfficeLooks(getProjectRoot()) });
  } catch (err) {
    return errorResponse(err);
  }
}

const schema = z.object({
  role: z.string().regex(/^[\w.-]{1,64}$/, tr("Rol inválido")),
  // El aspecto, o null para olvidarlo (vuelve al que le toca). Su forma la valida el motor (`cleanLook`)
  look: z.record(z.string(), z.union([z.string().max(24), z.null()])).nullable(),
});

/** POST { role, look } → guarda el aspecto de ese rol; devuelve todos. */
export async function POST(req: Request) {
  try {
    const b = schema.parse(await req.json());
    return NextResponse.json({ roles: writeOfficeLook(getProjectRoot(), b.role, b.look) });
  } catch (err) {
    return errorResponse(err);
  }
}
