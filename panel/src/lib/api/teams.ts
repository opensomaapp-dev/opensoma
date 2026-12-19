import { tr } from "@/i18n/text";
/** Equipos instalados en el proyecto: el por defecto primero. */
export type InstalledTeam = { name: string; isDefault: boolean; roles: number; description: string; /** De qué trabaja: sus roles y lo que hace cada uno */ about?: string; error?: string; /** Tiene manual de uso (lo armó el arquitecto) */ manual?: boolean; /** Viene con opensoma (scrum) */ core?: boolean; /** La versión del pack que lo trajo (un equipo armado a mano no tiene) */ version?: string | null };

async function parseJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data?.message === "string" ? data.message : tr("Error {status}", { status: res.status }));
  return data as T;
}

/** Equipo listo de un pack que todavía no está instalado. */
export type PackTeam = { id: string; name: string; pack: string | null; roles: number; error: string | null };

/** El manual de uso de un equipo instalado (null si no tiene). */
export const getTeamManual = async (name: string) => parseJson<{ content: string | null }>(await fetch(`/api/teams?manual=${encodeURIComponent(name)}`));

export const listInstalledTeams = async () => parseJson<{ items: InstalledTeam[]; fromPacks: PackTeam[]; working: boolean }>(await fetch("/api/teams"));
export const teamAction = async (action: "default" | "remove" | "install", name: string) =>
  parseJson<{ ok: true; conflicts: string[]; promoted?: string | null }>(await fetch("/api/teams", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, name }) }));

/** Un equipo nuevo (vacío o como copia de otro): queda como el equipo abierto. */
export const createTeam = async (input: { name: string; description: string; from?: string }) =>
  parseJson<{ ok: true; name: string; conflicts: string[] }>(await fetch("/api/teams", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "create", ...input }) }));
