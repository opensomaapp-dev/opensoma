import { ApiError } from "@/lib/api/client";
import { getProjectRoot } from "@/lib/fs/packs-fs";
import { listRuns } from "@/lib/fs/runs-fs";
import { frameworkPackRoot } from "@/lib/fs/team-fs";
import fs from "node:fs";
import path from "node:path";
import { TEAMS_DIR, TEAM_FILE, defaultTeamName, installPackTeam, installTeam, listPackTeams, listTeams, removeTeam, setDefaultTeam, teamManual } from "@opensoma/team/build.mjs";
import { installedToolsAsync } from "@/lib/fs/tools-overview";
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

/** El manual de uso de un equipo instalado (lo deja el arquitecto al armarlo), o null si no tiene. */
export function installedTeamManual(name: string): string | null {
  return teamManual(getProjectRoot(), name);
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

/** El archivo de un equipo instalado (el por defecto es `team.yaml`; los demás, `.opensoma/equipos/<nombre>.yaml`). */
function teamFile(root: string, name: string): string | null {
  if (defaultTeamName(root) === name) return path.join(root, TEAM_FILE);
  const extra = path.join(root, TEAMS_DIR, `${name}.yaml`);
  return fs.existsSync(extra) ? extra : null;
}

/** Un equipo recién creado, para que no arranque vacío: quien reparte el trabajo y quien lo hace. */
const starterTeam = (tool: string) =>
  [
    "roles:",
    "  planificador:",
    `    tool: ${tool}`,
    "    stage: plan",
    "    description: Parte el pedido en tareas y le deja a cada agente las suyas",
    "    access: read-only",
    "    produces: [tasks]",
    "    inherit: false",
    "  agente:",
    `    tool: ${tool}`,
    "    stage: task",
    "    description: Hace las tareas que le tocan",
    "    access: write",
    "    produces: [agente]",
    "    inherit: false",
    "flow:",
    "  - planificador -> agente",
    "",
  ].join("\n");

/**
 * Un equipo nuevo: vacío (arranca con dos agentes de ejemplo, para completar) o como copia de otro del proyecto (sus
 * agentes con todo lo que usan; desde ahí cambiar uno no toca al otro). Queda como el equipo abierto (el por defecto).
 */
export async function createTeam(input: { name: string; description: string; from?: string }) {
  if (listRuns().some((r) => r.working)) throw new ApiError(tr("Hay sesiones trabajando: esperá a que terminen (o detenelas) para crear un equipo."), 409);
  const root = getProjectRoot();
  if (listTeams(root).some((t: { name: string }) => t.name === input.name)) throw new ApiError(tr("Ya hay un equipo con ese nombre"), 409);
  let body: string;
  if (input.from) {
    const file = teamFile(root, input.from);
    if (!file) throw new ApiError(tr("No existe el equipo {name}", { name: input.from }), 404);
    // (sin los comentarios de arriba ni su nombre: los pone este equipo)
    body = fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n").replace(/^(#.*\n)+/, "").replace(/^version:.*\n/m, "").replace(/^name:.*\n/m, "");
  } else {
    const tools = await installedToolsAsync();
    body = starterTeam((Object.keys(tools) as string[]).find((t) => tools[t as keyof typeof tools] && t !== "ollama") ?? "claude-code");
  }
  const text = `# ${input.description.replace(/\s+/g, " ").trim() || input.name}\nversion: 1\nname: ${input.name}\n${body}`;
  const r = guard(() => installTeam(root, text, { asDefault: true })) as { name: string };
  const b = await rebuildTeamIfPresentAsync(root, frameworkPackRoot());
  return { ok: true, name: r.name, conflicts: b?.conflicts ?? [] };
}
