import { NextResponse } from "next/server";
import { engineCall } from "@/lib/engine-worker";
import { getProjectRoot } from "@/lib/fs/packs-fs";
import { tr } from "@/i18n/text";

/** GET [?equipo=<nombre>] → chequeo completo antes de poner a trabajar a ese equipo (no gasta nada: solo consulta). */
export async function GET(req: Request) {
  try {
    const team = new URL(req.url).searchParams.get("equipo");
    if (team && !/^[a-z0-9][a-z0-9-]*$/.test(team)) return NextResponse.json({ message: tr("Equipo inválido") }, { status: 400 });
    // Prueba programas, sesiones y conexiones: en un proceso aparte para no frenar el panel
    return NextResponse.json(await engineCall("run/doctor.mjs", "runDoctor", [getProjectRoot(), { team: team || null }]));
  } catch (err) {
    return NextResponse.json({ message: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
