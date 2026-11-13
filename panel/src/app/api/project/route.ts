import { NextResponse } from "next/server";
import { getProjectRoot } from "@/lib/fs/packs-fs";
import { sharedProject } from "@opensoma/lib/shared-project.mjs";

/**
 * Proyecto sobre el que corre esta instancia (`SKILLFORGE_PROJECT_ROOT`).
 * opensoma lo consulta para no reutilizar un panel levantado para otro proyecto.
 * `shared`: su identidad compartida (la misma en todas las PCs que tienen ese repositorio), o null si no se comparte.
 */
export async function GET() {
  const projectRoot = getProjectRoot();
  return NextResponse.json({ app: "opensoma-panel", projectRoot, shared: sharedProject(projectRoot) });
}
