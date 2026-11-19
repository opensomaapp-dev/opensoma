import { NextResponse } from "next/server";
import { projectOverviewNow } from "@/lib/fs/project-overview";
import { tr } from "@/i18n/text";

/** GET → el resumen de este proyecto en esta PC (sesiones, tareas, lo que pide atención, consumo de 30 días). */
export async function GET() {
  try {
    return NextResponse.json(await projectOverviewNow());
  } catch (err) {
    console.error(err);
    return NextResponse.json({ message: tr("No se pudo leer el resumen del proyecto") }, { status: 500 });
  }
}
