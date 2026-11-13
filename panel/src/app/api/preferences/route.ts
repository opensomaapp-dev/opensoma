import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/api/route-errors";
import { readPreferences } from "@opensoma/lib/preferences.mjs";

export const dynamic = "force-dynamic";

/** GET → el agente por defecto de la persona (herramienta y modelo; se elige en la pantalla de inicio de opensoma). */
export async function GET() {
  try {
    return NextResponse.json(readPreferences());
  } catch (err) {
    return errorResponse(err);
  }
}
