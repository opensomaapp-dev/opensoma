import { cachedEngineCall, engineCall } from "@/lib/engine-worker";
import { getProjectRoot } from "@/lib/fs/packs-fs";

/**
 * El resumen de este proyecto en esta PC (el mismo que arma el inicio de opensoma y que las otras PCs leen por el puente:
 * `projectOverview` del motor). Lo usa la pantalla «Pisos» para poner esta PC al lado de las demás.
 *
 * Recorre los registros de todas las sesiones: va en un proceso aparte y se recuerda unos segundos.
 */
export type ProjectOverview = {
  /** El id del proyecto dentro de la PC que lo informa (lo pone opensoma en lo que manda por el puente). */
  id?: string;
  name: string;
  /** La identidad compartida: igual en todas las PCs con el mismo repositorio. null: no se comparte. */
  shared?: { id: string; repo: string } | null;
  /** Su equipo por defecto en esa PC (un opensoma anterior no lo manda) */
  defaultTeam?: string | null;
  consumption: { tokens: number; calls: number; failed: number; byTool: { tool: string; tokens: number; calls: number }[] };
  sessions: { total: number; active: number; done: number; withProblems: number; teams: string[]; last?: { roles?: { id: string; tool: string | null }[] } | null };
  tasks: { done: number; total: number };
  attention: { kind: string; run: string; title: string; text: string; at: string }[];
  current: { id: string; title: string; team: string | null; status: string; startedAt: string; tasksDone: number; tasksTotal: number;
    /** Quién trabaja ahora (un opensoma anterior manda solo el nombre del rol) */
    working: ({ role: string; tool: string; task: string | null; since: string } | string)[];
    /** El equipo de la sesión y la tarea del tablero del proyecto que trabaja (un opensoma anterior no los manda) */
    roles?: { id: string; tool: string | null }[];
    projectTask?: { id: string; title: string | null } | null;
  }[];
  lastAt: string | null;
};

const OVERVIEW_MS = 10_000;

export function projectOverviewNow(): Promise<ProjectOverview> {
  const root = getProjectRoot();
  return cachedEngineCall(`resumen-proyecto:${root}`, OVERVIEW_MS, () => engineCall<ProjectOverview>("run/projects-overview.mjs", "projectOverview", [root], { timeoutMs: 60_000 }));
}
