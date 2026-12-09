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
  /** Su estado (un opensoma anterior no lo manda). `sinCupo`: sus herramientas con el plan agotado, `{ herramienta: hasta cuándo }` */
  health?: { version?: string | null; sinCupo?: Record<string, number> | null } | null;
  error?: string | null;
};

/** Una tarea del tablero del proyecto, con lo que el celular muestra. */
export type BoardTask = {
  id: string;
  title: string;
  status: 'todo' | 'doing' | 'done';
  assignedTo?: string | null;
  /** Qué oficio pide (el tipo de trabajo): con eso se sabe qué equipo lo hace (un opensoma anterior no lo manda) */
  craft?: string | null;
  waitingFor?: string[];
  /** De las que depende, las que terminaron pero falta cerrar su sprint (un opensoma anterior no lo manda) */
  waitingClose?: string[];
  claim?: { floor: string | null; run: string | null } | null;
  /** Lo que usaron sus sesiones: en tokens (lo que informa casi toda herramienta) y en dólares (lo que informan pocas) */
  spent?: { usd: number; tokens?: number } | null;
  budgetUsd?: number | null;
  budgetTokens?: number | null;
  stalled?: { text: string | null } | null;
};
/** La salud de un frente y el avance del proyecto, como los calcula la PC (`board/insight.mjs` del motor). */
export type FrontHealth = { id: string; title: string; floor: string | null; state: 'done' | 'quota' | 'person' | 'cap' | 'doing' | 'blocked' | 'ready'; ageMs: number; detail: string | null; attention: boolean };
export type BoardInsight = {
  progress: { total: number; done: number; doing: number; todo: number; perDay: number; etaAt: string | null; deadline: string | null; daysLeft: number | null; late: boolean | null };
  fronts: FrontHealth[];
  attention: number;
  /** Frentes que todavía no se juntaron y tocaron lo mismo, y cuánto del consumo se fue en repetir (un opensoma anterior no los manda) */
  clashes?: { a: string; b: string; sameCount: number; usesCount: number }[];
  efficiency?: { tokens: number; redoTokens: number; redoShare: number; perDone: number | null };
  /** El cierre del proyecto: cuánto duró, cuánto se trabajó y cuánto se usó entre todas las PCs */
  summary?: { finished: boolean; startedAt: string | null; elapsedMs: number; workedMs: number; sessions: number; tokens: number; offices: { floor: string; sessions: number }[] };
};
/** Un pedido entre oficinas, como lo guarda el tablero del proyecto (`board/shared.mjs` del motor). */
export type OfficeRequest = {
  id: string;
  text: string;
  from: { account: string | null; floor: string | null };
  to: string | null;
  run: string | null;
  question: string | null;
  /** Cómo vistió la persona a su Vos en la oficina que pide (para su visita); un opensoma anterior no lo manda */
  look?: Record<string, string | null> | null;
  /** El rol que preguntó (si salió de una consulta de un agente) */
  role?: string | null;
  /** La charla de la videollamada entre las dos oficinas (un opensoma anterior no la manda) */
  messages?: { text: string; by: { floor: string | null }; at?: string | null }[];
  status: 'open' | 'waiting' | 'answered';
  waitingFor: string | null;
  hold: { text: string | null; by: { floor: string | null } } | null;
  answer: { text: string; files: string[]; by: { floor: string | null }; at?: string | null; front: string | null; auto: boolean } | null;
};
export type Board = {
  shared: boolean;
  offline: boolean;
  tasks: BoardTask[];
  costs?: { usd: number; tokens?: number };
  insight?: BoardInsight;
  /** El nombre de la PC que se está mirando en el tablero, y los pedidos entre oficinas (un opensoma anterior no los manda) */
  floor?: string;
  requests?: OfficeRequest[];
  /** ¿Esa PC contesta sola los pedidos que ya puede resolver? */
  autoAnswer?: boolean;
  /** Los sprints: el que está en curso, su objetivo y cuánto hay terminado para cerrar (un opensoma anterior no los manda) */
  sprints?: { current: number; goal: string | null; closable: number };
};

/** Una duración, corta: «45 min», «3 h», «2 d 4 h». */
export function durationText(ms: number): string {
  const min = Math.round(ms / 60_000);
  if (min < 1) return 'menos de 1 min';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h`;
  return h % 24 ? `${Math.floor(h / 24)} d ${h % 24} h` : `${Math.floor(h / 24)} d`;
}

const dayText = (iso: string) => new Date(iso).toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short' });

/**
 * La marcha del proyecto en frases, para el celular: en qué sprint está, cuánto va, cuándo termina a este ritmo, si
 * llega a la fecha objetivo y qué ítems del backlog conviene mirar. null: la PC tiene un opensoma anterior (no la
 * manda) o el backlog está vacío.
 */
export function pulseSummary(board: Board | null): { sprint: string | null; progress: string; eta: string; deadline: string | null; late: boolean | null; attention: { id: string; title: string; floor: string | null; text: string }[]; clashes: string[]; efficiency: string | null; closing: string | null } | null {
  const i = board?.shared ? board.insight : undefined;
  if (!i || !i.progress.total) return null;
  const p = i.progress;
  const why = (f: FrontHealth) =>
    f.state === 'quota'
      ? `sin cupo hace ${durationText(f.ageMs)}`
      : f.state === 'person'
        ? `espera a una persona hace ${durationText(f.ageMs)}`
        : f.state === 'cap'
          ? 'llegó a su tope de consumo'
          : f.state === 'doing'
            ? `lleva ${durationText(f.ageMs)} en curso`
            : `listo hace ${durationText(f.ageMs)} y nadie lo tomó`;
  const left = p.daysLeft ?? 0;
  const s = board?.sprints;
  return {
    // El sprint en curso, con su objetivo; y si ya hay algo terminado, que se puede cerrar (se cierra desde la PC)
    sprint: s ? `Sprint ${s.current}${s.goal ? `: ${s.goal}` : ''}${s.closable ? ` · ${s.closable === 1 ? '1 ítem terminado' : `${s.closable} ítems terminados`} para cerrar` : ''}` : null,
    progress: `${p.done} de ${p.total} ítems terminados`,
    eta: p.done === p.total ? 'Todos los ítems están terminados.' : p.etaAt ? `A este ritmo termina el ${dayText(p.etaAt)}.` : 'Todavía no hay ritmo para decir cuándo termina.',
    deadline: p.deadline ? `Fecha objetivo: ${dayText(`${p.deadline}T12:00:00`)} (${left > 0 ? (left === 1 ? 'falta 1 día' : `faltan ${left} días`) : left === 0 ? 'es hoy' : left === -1 ? 'pasó hace 1 día' : `pasó hace ${-left} días`})` : null,
    late: p.late,
    attention: i.fronts.filter((f) => f.attention).map((f) => ({ id: f.id, title: f.title, floor: f.floor, text: why(f) })),
    clashes: (i.clashes ?? []).map((c) => {
      const n = c.sameCount + c.usesCount;
      return c.sameCount ? `${c.a} y ${c.b} cambiaron ${c.sameCount === 1 ? 'el mismo archivo' : `los mismos ${c.sameCount} archivos`}` : `${c.a} y ${c.b}: uno cambió algo que el otro usa (${n === 1 ? '1 archivo' : `${n} archivos`})`;
    }),
    efficiency:
      i.efficiency && i.efficiency.tokens > 0
        ? `${i.efficiency.perDone !== null ? `Un ítem terminado cuesta ${tokensText(i.efficiency.perDone)} tokens en promedio. ` : ''}En repetir trabajo se fue el ${Math.round(i.efficiency.redoShare * 100)} %.`
        : null,
    // El cierre, en una frase: lo que duró, lo trabajado, las sesiones y los tokens de todas las PCs
    closing:
      i.summary && i.summary.startedAt
        ? `${i.summary.finished ? 'El proyecto llevó' : 'Hasta ahora lleva'} ${durationText(i.summary.elapsedMs)}: ${durationText(i.summary.workedMs)} de trabajo, ${i.summary.sessions === 1 ? '1 sesión' : `${i.summary.sessions} sesiones`} y ${tokensText(i.summary.tokens)} tokens entre todas las PCs.`
        : null,
  };
}

/** Una cantidad de tokens, corta: «1,5 M», «320 mil». */
export function tokensText(n: number): string {
  if (n >= 1e6) return `${(Math.round(n / 1e5) / 10).toLocaleString('es-AR')} M`;
  if (n >= 1e3) return `${Math.round(n / 1e3).toLocaleString('es-AR')} mil`;
  return String(Math.round(n));
}

/** Lo que lleva usado un frente contra su tope, en una frase; '' si todavía no usó nada. */
export function spentText(t: BoardTask): string {
  const tokens = t.spent?.tokens ?? 0;
  if (tokens > 0) return `usó ${tokensText(tokens)}${t.budgetTokens ? ` de ${tokensText(t.budgetTokens)}` : ''} tokens`;
  // Un opensoma anterior (o una herramienta que solo informa su costo): en dólares
  if (t.spent?.usd) return `gastó USD ${t.spent.usd.toFixed(2)}${t.budgetUsd ? ` de ${t.budgetUsd.toFixed(2)}` : ''}`;
  return '';
}

export type LevelState = 'offline' | 'waiting' | 'working' | 'idle' | 'none';
export type Level = {
  pc: string;
  name: string;
  /** El equipo por defecto de ese proyecto en esa PC: por él se la reconoce («backend»), más que por su nombre de red */
  team: string | null;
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
  /** Sus herramientas sin cupo ahora, la que antes se renueva primero */
  outOfQuota: { tool: string; until: number }[];
  error: string | null;
};

/** Las herramientas sin cupo de una PC, en una frase: «codex hasta las 18:00, cursor hasta el mar 09:00»; '' si tiene cupo. */
export function quotaText(out: { tool: string; until: number }[], now = Date.now()): string {
  return out
    .map((o) => {
      const d = new Date(o.until);
      const time = d.toLocaleTimeString('es-AR', { hourCycle: 'h23', hour: '2-digit', minute: '2-digit' });
      return d.toDateString() === new Date(now).toDateString() ? `${o.tool} hasta las ${time}` : `${o.tool} hasta el ${d.toLocaleDateString('es-AR', { weekday: 'short' })} ${time}`;
    })
    .join(', ');
}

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
export function buildLevels(activePc: string, mine: ProjectOverview | null, sources: FloorSource[], tasks: BoardTask[], now = Date.now()): Level[] {
  const sharedId = mine?.shared?.id ?? null;
  const rows = sources.map((s) => {
    const project = s.pc === activePc ? mine : sharedId ? ((s.items ?? []).find((p) => p.shared?.id === sharedId) ?? null) : null;
    const sessions = project?.current ?? [];
    const waiting = sessions.some((c) => c.status === 'waiting_approval') || (project?.attention?.length ?? 0) > 0;
    const state: LevelState = !s.online ? 'offline' : !project ? 'none' : waiting ? 'waiting' : sessions.length ? 'working' : 'idle';
    return {
      pc: s.pc,
      name: s.name,
      team: project?.defaultTeam ?? null,
      number: 0,
      online: s.online,
      state,
      project,
      sessions,
      tasks: tasks.filter((t) => t.status === 'doing' && t.claim?.floor === s.name),
      version: s.health?.version ?? null,
      outOfQuota: Object.entries(s.health?.sinCupo ?? {})
        .filter(([, until]) => typeof until === 'number' && until > now)
        .map(([tool, until]) => ({ tool, until }))
        .sort((a, b) => a.until - b.until),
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
    tokens: board?.costs?.tokens ?? 0,
  };
}

/** Las versiones de opensoma distintas entre las PCs que lo informan (si hay más de una, conviene actualizarlas). */
export function versionsOf(levels: Level[]): string[] {
  return [...new Set(levels.map((l) => l.version).filter((v): v is string => Boolean(v)))].sort();
}
