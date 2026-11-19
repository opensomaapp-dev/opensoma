import type { ProjectOverview } from "@/lib/fs/project-overview";

/**
 * Juntar **un mismo proyecto** en todas las PCs de la cuenta (la pantalla «Pisos»). Cada PC informa el resumen de sus
 * proyectos recientes; acá se elige, de cada una, el que es el mismo que el de esta PC (por su identidad compartida,
 * `engine/src/lib/shared-project.mjs`) y se suman. Sin React ni nada del navegador: se prueba suelto.
 */
export type FloorInput = {
  /** El id de la PC en la cuenta; null para esta PC. */
  pc: string | null;
  name: string;
  online: boolean;
  /** El proyecto que tiene abierto (su nombre), si lo informa. */
  openProject: string | null;
  /** El equipo por defecto de ese proyecto abierto, si lo informa (vale para la PC que no tiene este proyecto) */
  openTeam?: string | null;
  /** El resumen de sus proyectos recientes; null si no se pudo leer (sin conexión, o falló). */
  items: ProjectOverview[] | null;
  error?: string | null;
  /** De quién es, si es de otro miembro de la organización (su email). */
  owner?: string | null;
  /** Su estado: la versión de opensoma y el sistema (un opensoma anterior no lo manda). */
  health?: FloorHealth | null;
};
/** `sinCupo`: sus herramientas con el plan agotado ahora, `{ herramienta: hasta cuándo }` (un opensoma anterior no lo manda) */
export type FloorHealth = { version?: string | null; sistema?: string | null; sinCupo?: Record<string, number> | null };

export type FloorRow = {
  pc: string | null;
  name: string;
  /** El equipo por defecto de este proyecto en esa PC: dice qué hace («backend») mejor que su nombre de red */
  team: string | null;
  online: boolean;
  openProject: string | null;
  error: string | null;
  /** Su copia de este proyecto; null si no lo tiene entre sus recientes. */
  project: ProjectOverview | null;
  /** Contestó, pero ninguno de sus proyectos dice su identidad: tiene un opensoma anterior a esta función. */
  outdated: boolean;
  owner: string | null;
  health: FloorHealth | null;
};

export type FloorsSummary = {
  /** Los pisos que tienen este proyecto, esta PC primero y después los que trabajan ahora. */
  withProject: FloorRow[];
  /** Los demás pisos de la cuenta. */
  others: FloorRow[];
  totals: { floors: number; working: number; activeSessions: number; waitingApproval: number; attention: number; tokens: number; tasksDone: number; tasksTotal: number };
  byTool: { tool: string; tokens: number; calls: number }[];
};

const working = (r: FloorRow) => r.project?.current.length ?? 0;

export function floorsOfProject(sharedId: string | null, floors: FloorInput[]): FloorsSummary {
  const rows: FloorRow[] = floors.map((f) => {
    const items = f.items ?? [];
    // Esta PC informa un solo proyecto (el suyo): vale aunque no tenga identidad compartida
    const project = f.pc === null ? (items[0] ?? null) : sharedId ? (items.find((o) => o.shared?.id === sharedId) ?? null) : null;
    return {
      pc: f.pc,
      name: f.name,
      team: project?.defaultTeam ?? f.openTeam ?? null,
      online: f.online,
      openProject: f.openProject,
      error: f.error ?? null,
      project,
      outdated: f.pc !== null && f.items !== null && items.length > 0 && items.every((o) => o.shared === undefined),
      owner: f.owner ?? null,
      health: f.health ?? null,
    };
  });
  const withProject = rows
    .filter((r) => r.project)
    .sort((a, b) => Number(b.pc === null) - Number(a.pc === null) || working(b) - working(a) || a.name.localeCompare(b.name));
  const others = rows.filter((r) => !r.project).sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name));
  const tools = new Map<string, { tool: string; tokens: number; calls: number }>();
  const totals = { floors: withProject.length, working: 0, activeSessions: 0, waitingApproval: 0, attention: 0, tokens: 0, tasksDone: 0, tasksTotal: 0 };
  for (const r of withProject) {
    const p = r.project!;
    if (p.current.length) totals.working += 1;
    totals.activeSessions += p.current.length;
    totals.waitingApproval += p.current.filter((c) => c.status === "waiting_approval").length;
    totals.attention += p.attention.length;
    totals.tokens += p.consumption.tokens;
    totals.tasksDone += p.tasks.done;
    totals.tasksTotal += p.tasks.total;
    for (const t of p.consumption.byTool) {
      const acc = tools.get(t.tool) ?? { tool: t.tool, tokens: 0, calls: 0 };
      acc.tokens += t.tokens;
      acc.calls += t.calls;
      tools.set(t.tool, acc);
    }
  }
  return { withProject, others, totals, byTool: [...tools.values()].sort((a, b) => b.tokens - a.tokens || b.calls - a.calls) };
}
