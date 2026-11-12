import { ApiError } from "@/lib/api/client";
import { getProjectRoot } from "@/lib/fs/packs-fs";
import { projectRequirementsState, saveProjectValues } from "@opensoma/lib/project-identity.mjs";
import { listTeams, loadTeam } from "@opensoma/team/build.mjs";
import { tr } from "@/i18n/text";

/**
 * Datos del proyecto que piden los packs (project.yaml), para completarlos desde el panel en vez de editar el
 * archivo a mano. Con `team`, solo los de los packs de ese equipo.
 */
function packsOf(team: string | null): string[] | null {
  const root = getProjectRoot();
  if (team && !listTeams(root).some((t: { name: string }) => t.name === team)) throw new ApiError(tr("No hay un equipo \"{team}\" instalado", { team }), 400);
  try {
    return loadTeam(root, team).packs ?? null;
  } catch {
    return null;
  }
}

export function projectData(team: string | null) {
  return { requirements: projectRequirementsState(getProjectRoot(), { packs: packsOf(team) }) };
}

export function saveProjectData(team: string | null, values: Record<string, string>) {
  const packs = packsOf(team);
  try {
    const missing = saveProjectValues(getProjectRoot(), values, { packs });
    return { ok: !missing, requirements: projectRequirementsState(getProjectRoot(), { packs }) };
  } catch (err) {
    throw new ApiError(err instanceof Error ? err.message : String(err), 400);
  }
}
