import type { FloorRow } from "./floors-project.ts";

/**
 * El **edificio** de la pantalla Pisos: el proyecto como un edificio en corte, un piso por PC de la cuenta que lo tiene.
 * Acá se arma qué muestra cada piso (su sesión, sus robots y cuáles trabajan, la tarea del proyecto que tiene tomada)
 * a partir de lo mismo que ya lee la pantalla; el dibujo está en `components/floors/Building.tsx`. Sin React ni nada
 * del navegador: se prueba suelto.
 */
export type BuildingRobot = { role: string; tool: string | null; active: boolean; task: string | null };

export type BuildingLevel = {
  key: string;
  /** El id de la PC en la cuenta; null para esta PC. */
  pc: string | null;
  /** El id del proyecto dentro de esa PC (para abrir su Oficina). */
  project: string | null;
  name: string;
  /** Su equipo por defecto en este proyecto (null: no tiene, o un opensoma anterior) */
  team: string | null;
  mine: boolean;
  /** 1 = el de más abajo (esta PC). */
  number: number;
  /** offline: no contesta · waiting: espera a una persona · working: hay una sesión trabajando · idle: nada en curso */
  state: "offline" | "waiting" | "working" | "idle";
  session: { id: string; title: string; team: string | null; status: string; tasksDone: number; tasksTotal: number } | null;
  /** Cuántas sesiones más tiene en curso (se muestra una). */
  moreSessions: number;
  robots: BuildingRobot[];
  /** Robots que no entran en el dibujo. */
  moreRobots: number;
  /** La tarea del tablero del proyecto que tiene tomada este piso. */
  projectTask: { id: string; title: string | null } | null;
  /** Cosas que esperan a una persona en este piso. */
  attention: number;
  lastAt: string | null;
};

type BoardTask = { id: string; title: string; status: string; claim: { floor: string | null } | null };

const MAX_ROBOTS = 10;

/** Quién trabaja ahora: el motor manda `{ role, tool, task }`; una PC con un opensoma anterior, solo el nombre del rol. */
const workerOf = (w: unknown): { role: string; tool: string | null; task: string | null } => {
  if (typeof w === "string") return { role: w, tool: null, task: null };
  const o = (w ?? {}) as { role?: unknown; tool?: unknown; task?: unknown };
  return { role: String(o.role ?? ""), tool: typeof o.tool === "string" ? o.tool : null, task: typeof o.task === "string" ? o.task : null };
};

/**
 * Los pisos del edificio, de abajo hacia arriba (esta PC es la planta 1).
 * @param rows  los pisos que tienen este proyecto (`floorsOfProject().withProject`)
 * @param tasks  el tablero del proyecto (para saber qué tarea tiene tomada cada piso)
 * @param myFloor  con qué nombre figura esta PC en el tablero
 */
export function buildingLevels(rows: FloorRow[], tasks: BoardTask[] = [], myFloor: string | null = null): BuildingLevel[] {
  return rows
    .filter((r) => r.project)
    .map((r, i) => {
      const p = r.project!;
      const mine = r.pc === null;
      // Si hay varias en curso, primero la que espera a la persona (es la que hay que mirar)
      const current = [...p.current].sort((a, b) => Number(b.status === "waiting_approval") - Number(a.status === "waiting_approval"));
      const s = current[0] ?? null;
      const working = (s?.working ?? []).map(workerOf).filter((w) => w.role);
      // El equipo: el de la sesión en curso; sin sesión, el de la última (descansando). Una PC con un opensoma
      // anterior no lo informa: se muestran al menos los que trabajan
      const last = (p.sessions as { last?: { roles?: { id: string; tool?: string | null }[] } | null }).last;
      const team = s ? (s.roles?.length ? s.roles : working.map((w) => ({ id: w.role, tool: w.tool }))) : (last?.roles ?? []);
      const seen = new Set<string>();
      const all: BuildingRobot[] = [];
      for (const t of team) {
        if (!t?.id || seen.has(t.id)) continue;
        seen.add(t.id);
        const w = working.find((x) => x.role === t.id);
        all.push({ role: t.id, tool: w?.tool ?? t.tool ?? null, active: Boolean(w), task: w?.task ?? null });
      }
      // Los que trabajan, adelante: si no entran todos, que se vean esos
      all.sort((a, b) => Number(b.active) - Number(a.active));
      const floorName = mine ? myFloor : r.name;
      const taken = floorName ? tasks.find((t) => t.status === "doing" && t.claim?.floor === floorName) : undefined;
      const state: BuildingLevel["state"] = !r.online ? "offline" : s?.status === "waiting_approval" || (s && p.attention.some((a) => a.run === s.id)) ? "waiting" : s ? "working" : "idle";
      return {
        key: r.pc ?? "esta",
        pc: r.pc,
        project: p.id ?? null,
        name: r.name,
        team: r.team ?? null,
        mine,
        number: i + 1,
        state,
        session: s ? { id: s.id, title: s.title, team: s.team, status: s.status, tasksDone: s.tasksDone, tasksTotal: s.tasksTotal } : null,
        moreSessions: Math.max(0, current.length - 1),
        robots: all.slice(0, MAX_ROBOTS),
        moreRobots: Math.max(0, all.length - MAX_ROBOTS),
        projectTask: s?.projectTask?.id ? s.projectTask : taken ? { id: taken.id, title: taken.title } : null,
        attention: p.attention.length,
        lastAt: p.lastAt,
      };
    });
}
