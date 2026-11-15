import type { CurrentRun, ProjectOverview } from './dashboard';

/**
 * **Pisos** en el celular: el mismo proyecto en todas las PCs que tiene vinculadas. Cada PC informa el resumen de sus
 * proyectos (`/api/mobile/summary`); acá se elige, de cada una, el que es el mismo proyecto (por su identidad
 * compartida, la del repositorio remoto) y se arma el edificio: un piso por PC, con lo que está haciendo.
 *
 * Es la versión del celular de `panel/src/lib/floors-project.ts` y `floors-building.ts`. Sin nada de React Native: se
 * prueba suelto.
 */
export type FloorSource = {
  pc: string;
  name: string;
  online: boolean;
  /** El resumen de sus proyectos; null si no se pudo leer */
  items: ProjectOverview[] | null;
  /** Su estado (un opensoma anterior no lo manda) */
  health?: { version?: string | null } | null;
  error?: string | null;
};

/** Una tarea del tablero del proyecto, con lo que el celular muestra. */
export type BoardTask = {
  id: string;
  title: string;
  status: 'todo' | 'doing' | 'done';
  assignedTo?: string | null;
  waitingFor?: string[];
  claim?: { floor: string | null; run: string | null } | null;
  spent?: { usd: number } | null;
  budgetUsd?: number | null;
  stalled?: { text: string | null } | null;
};
export type Board = { shared: boolean; offline: boolean; tasks: BoardTask[]; costs?: { usd: number } };

export type LevelState = 'offline' | 'waiting' | 'working' | 'idle' | 'none';
export type Level = {
  pc: string;
  name: string;
  /** El número de piso (1 = la PC que se está mirando) */
  number: number;
  online: boolean;
  /** offline: sin conexión · waiting: espera a una persona · working: trabajando · idle: sin sesiones · none: no tiene este proyecto */
  state: LevelState;
  project: ProjectOverview | null;
  sessions: CurrentRun[];
  /** Las tareas del tablero del proyecto que tiene tomadas esa PC */
  tasks: BoardTask[];
  version: string | null;
  error: string | null;
};

/** Qué proyecto de la PC que se mira es «este»: el elegido en el celular, o el que tiene trabajo, o el primero. */
export function pickProject(items: ProjectOverview[] | null, projectId: string | null): ProjectOverview | null {
  const list = items ?? [];
  return list.find((p) => p.id === projectId) ?? list.find((p) => (p.current?.length ?? 0) > 0) ?? list[0] ?? null;
}

/**
 * El edificio: un piso por PC vinculada. La PC que se mira va primero (piso 1); después las que trabajan.
 * @param activePc  la PC que el celular está mirando
 * @param sharedId  la identidad compartida del proyecto (null: no tiene repositorio remoto, solo se ve en su PC)
 */
export function buildLevels(activePc: string, mine: ProjectOverview | null, sources: FloorSource[], tasks: BoardTask[]): Level[] {
  const sharedId = mine?.shared?.id ?? null;
  const rows = sources.map((s) => {
    const project = s.pc === activePc ? mine : sharedId ? ((s.items ?? []).find((p) => p.shared?.id === sharedId) ?? null) : null;
    const sessions = project?.current ?? [];
    const waiting = sessions.some((c) => c.status === 'waiting_approval') || (project?.attention?.length ?? 0) > 0;
    const state: LevelState = !s.online ? 'offline' : !project ? 'none' : waiting ? 'waiting' : sessions.length ? 'working' : 'idle';
    return {
      pc: s.pc,
      name: s.name,
      number: 0,
      online: s.online,
      state,
      project,
      sessions,
      tasks: tasks.filter((t) => t.status === 'doing' && t.claim?.floor === s.name),
      version: s.health?.version ?? null,
      error: s.error ?? null,
    };
  });
  const rank = (l: (typeof rows)[number]) => (l.pc === activePc ? 0 : l.state === 'waiting' ? 1 : l.state === 'working' ? 2 : l.state === 'idle' ? 3 : l.state === 'none' ? 4 : 5);
  return rows.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)).map((l, i) => ({ ...l, number: i + 1 }));
}

/** La planta baja: cuántas tareas del proyecto hay en cada estado y cuáles se pueden empezar ya. */
export function boardSummary(board: Board | null) {
  const tasks = board?.shared ? board.tasks : [];
  const by = (s: BoardTask['status']) => tasks.filter((t) => t.status === s);
  return {
    todo: by('todo').length,
    doing: by('doing'),
    done: by('done').length,
    ready: by('todo').filter((t) => !(t.waitingFor ?? []).length),
    stalled: tasks.filter((t) => t.stalled),
    usd: board?.costs?.usd ?? 0,
  };
}

/** Las versiones de opensoma distintas entre las PCs que lo informan (si hay más de una, conviene actualizarlas). */
export function versionsOf(levels: Level[]): string[] {
  return [...new Set(levels.map((l) => l.version).filter((v): v is string => Boolean(v)))].sort();
}
