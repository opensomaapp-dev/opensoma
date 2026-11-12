import { NextResponse } from "next/server";
import { getProjectRoot } from "@/lib/fs/packs-fs";

/**
 * Proyecto sobre el que corre esta instancia (`SKILLFORGE_PROJECT_ROOT`).
 * opensoma Studio lo consulta para no reutilizar un panel levantado para otro proyecto.
 */
export async function GET() {
  return NextResponse.json({ app: "opensoma-panel", projectRoot: getProjectRoot() });
}
