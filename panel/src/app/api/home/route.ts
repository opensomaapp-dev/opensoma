import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/api/route-errors";
import { inicio } from "@/lib/fs/home-fs";

export const dynamic = "force-dynamic";

/** GET → lo que muestra la pantalla Inicio (sesión activa, pendientes, gasto, tareas, integraciones y lo último). */
export async function GET() {
  try {
    return NextResponse.json(await inicio());
  } catch (err) {
    return errorResponse(err);
  }
}
