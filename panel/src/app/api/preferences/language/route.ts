import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api/route-errors";
import { readLanguage, setLanguage } from "@opensoma/lib/preferences.mjs";

export const dynamic = "force-dynamic";

/**
 * El idioma de la interfaz: `es`, `en` o `sistema` (el de la PC). Se guarda en las preferencias de la persona
 * (`~/.opensoma/preferencias.json`), las mismas que lee opensoma: así el panel, el inicio y los avisos hablan igual.
 */
export async function GET() {
  try {
    return NextResponse.json({ idioma: readLanguage() });
  } catch (err) {
    return errorResponse(err);
  }
}

const Body = z.object({ idioma: z.enum(["es", "en", "sistema"]) });

export async function POST(req: Request) {
  try {
    const { idioma } = Body.parse(await req.json());
    return NextResponse.json({ idioma: setLanguage(idioma) });
  } catch (err) {
    return errorResponse(err);
  }
}
