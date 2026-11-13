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
  consumption: { tokens: number; calls: number; failed: number; byTool: { tool: string; tokens: number; calls: number }[] };
  sessions: { total: number; active: number; done: number; withProblems: number; teams: string[] };
  tasks: { done: number; total: number };
  attention: { kind: string; run: string; title: string; text: string; at: string }[];
  current: { id: string; title: string; team: string | null; status: string; startedAt: string; tasksDone: number; tasksTotal: number; working: string[] }[];
  lastAt: string | null;
};

const OVERVIEW_MS = 10_000;

export function projectOverviewNow(): Promise<ProjectOverview> {
  const root = getProjectRoot();
  return cachedEngineCall(`resumen-proyecto:${root}`, OVERVIEW_MS, () => engineCall<ProjectOverview>("run/projects-overview.mjs", "projectOverview", [root], { timeoutMs: 60_000 }));
}
