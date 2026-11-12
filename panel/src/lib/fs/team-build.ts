import { engineCall } from "@/lib/engine-worker";

type BuildResult = {
  written: string[];
  removed: string[];
  conflicts: string[];
  warnings: string[];
  backedUp: string[];
  backupDir: string | null;
  error?: string | null;
};

/**
 * Armar el equipo (generar los agentes de todas las herramientas) desde el panel. Busca las herramientas instaladas
 * (where.exe por cada una), compila todos los equipos y, si una sesión está armando al mismo tiempo, espera su turno
 * (candado de build.mjs, hasta un minuto). Todo eso en el servidor del panel lo dejaba congelado: va en un proceso
 * aparte.
 */
export function buildTeamAsync(
  projectRoot: string,
  options: { frameworkPackRoot: string | null; force?: boolean; runOverrides?: { team: string | null; roles: unknown } | null },
): Promise<BuildResult> {
  return engineCall<BuildResult>("team/build.mjs", "buildTeam", [projectRoot, options]);
}

/** Como rebuildTeamIfPresent (después de instalar un pack o un equipo): null si el proyecto no tiene equipo. */
export function rebuildTeamIfPresentAsync(projectRoot: string, frameworkPackRoot: string | null): Promise<BuildResult | null> {
  return engineCall<BuildResult | null>("team/build.mjs", "rebuildTeamIfPresent", [projectRoot, frameworkPackRoot]);
}
