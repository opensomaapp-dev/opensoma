import { ApiError } from "@/lib/api/client";
import { getProjectRoot } from "@/lib/fs/packs-fs";
import { listRuns } from "@/lib/fs/runs-fs";
import { frameworkPackRoot } from "@/lib/fs/team-fs";
import { installPackTeam, listPackTeams, listTeams, removeTeam, setDefaultTeam } from "@opensoma/team/build.mjs";
import { rebuildTeamIfPresentAsync } from "@/lib/fs/team-build";
import { tr } from "@/i18n/text";

/**
 * Equipos instalados en el proyecto (el por defecto primero), si hay sesiones trabajando y los equipos listos de los
 * packs que todavía no están instalados (para sumarlos).
 */
export function installedTeams() {
  const root = getProjectRoot();
  const items = listTeams(root);
  const names = new Set(items.map((t) => t.name));
  const fromPacks = listPackTeams(root)
    .filter((t) => !names.has(t.name))
    .map((t) => ({ id: t.id, name: t.name, pack: t.pack, roles: t.roles, error: t.error }));
  return { items, fromPacks, working: listRuns().some((r) => r.working) };
}

/** Suma un equipo de un pack como un equipo más (no cambia el por defecto) y genera sus agentes. */
export async function addPackTeam(id: string) {
  const r = guard(() => installPackTeam(getProjectRoot(), id));
  const b = await rebuildTeamIfPresentAsync(getProjectRoot(), frameworkPackRoot());
  return { ok: true, name: r.name, isDefault: r.isDefault, conflicts: b?.conflicts ?? [] };
}

const guard = <T,>(fn: () => T): T => {
  try {
    return fn();
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(err instanceof Error ? err.message : String(err), 400);
  }
};

/**
 * Elige el equipo por defecto. No con sesiones trabajando: los agentes de los equipos cambian de nombre al cambiar
 * el por defecto (team-<rol> ↔ team-<equipo>-<rol>).
 */
export async function chooseDefaultTeam(name: string) {
  if (listRuns().some((r) => r.working)) throw new ApiError(tr("Hay sesiones trabajando: esperá a que terminen (o detenelas) para cambiar el equipo por defecto."), 409);
  guard(() => setDefaultTeam(getProjectRoot(), name));
  const r = await rebuildTeamIfPresentAsync(getProjectRoot(), frameworkPackRoot());
  return { ok: true, conflicts: r?.conflicts ?? [] };
}

/** Elimina un equipo (también el por defecto: pasa a serlo otro). No con sesiones trabajando. */
export async function uninstallTeam(name: string) {
  if (listRuns().some((r) => r.working)) throw new ApiError(tr("Hay sesiones trabajando: esperá a que terminen (o detenelas) para eliminar un equipo."), 409);
  const res = guard(() => removeTeam(getProjectRoot(), name)) as { promoted: string | null };
  const r = await rebuildTeamIfPresentAsync(getProjectRoot(), frameworkPackRoot());
  return { ok: true, promoted: res.promoted, conflicts: r?.conflicts ?? [] };
}
