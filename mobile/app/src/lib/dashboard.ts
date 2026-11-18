/**
 * Cuentas del tablero de inicio (las mismas que la pantalla de inicio de opensoma): el resumen de cada proyecto lo arma
 * el motor (src/run/projects-overview.mjs) y llega por GET /api/mobile/summary; acá se filtra por período, proyecto y
 * herramienta y se suma.
 */

/** Consumo de un día con una herramienta (tok: tokens; in/out/cr/cw: entrada, salida, caché leída y escrita). */
export type DailyRow = { d: string; t: string; tok: number; in: number; out: number; cr: number; cw: number; calls: number; fail: number; ms: number; cred: Record<string, number> };
export type ProjectRun = { day: string | null; status: string; active: boolean; tasksDone: number; tasksTotal: number };
export type ProjectOverview = {
  id: string;
  path: string;
  name: string;
  /** Su equipo por defecto en esa PC (un opensoma anterior no lo manda) */
  defaultTeam?: string | null;
  daily: DailyRow[];
  runs: ProjectRun[];
  consumption: { tokens: number; calls: number; byDay: number[] };
  sessions: { total: number; active: number; withProblems: number; teams: string[]; last: { title: string; status: string; updatedAt: string } | null };
  tasks: { done: number; total: number };
  /** Las sesiones trabajando ahora: su avance y quién trabaja (pasos abiertos). */
  current?: CurrentRun[];
  /** Lo que espera a una persona (aprobaciones, consultas, sesiones frenadas) */
  attention?: { run: string; title: string; text: string }[];
  /** La identidad compartida del proyecto (la de su repositorio remoto): con ella se reconoce el mismo proyecto en otra PC */
  shared?: { id: string; repo: string } | null;
  lastAt: string | null;
};
export type CurrentRun = {
  id: string;
  title: string;
  team: string | null;
  status: string;
  startedAt: string;
  tasksDone: number;
  tasksRunning: number;
  tasksTotal: number;
  working: { role: string; tool: string; task: string | null; since: string }[];
  /** El equipo de la sesión y la tarea del tablero del proyecto que trabaja (un opensoma anterior no los manda) */
  roles?: { id: string; tool: string | null }[];
  projectTask?: { id: string; title: string | null } | null;
};

export type Period = '7' | '30' | '90' | 'todo';
export type Filters = { period: Period; projects: string[]; tools: string[] };
export type Row = DailyRow & { project: ProjectOverview };
export type Totals = { tok: number; in: number; out: number; cr: number; cw: number; calls: number; fail: number; ms: number; cred: Record<string, number> };

export const PALETTE = ['#8b7bff', '#fb923c', '#2dd4bf', '#fb7185', '#60a5fa', '#facc15', '#f472b6', '#4ade80', '#22d3ee', '#a3a3a3'];

export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const allRows = (projects: ProjectOverview[]): Row[] => projects.flatMap((p) => (p.daily ?? []).map((f) => ({ ...f, project: p })));

/** Días del período, hasta hoy. «Todo»: desde el primer día con consumo. */
export function periodDays(period: Period, rows: Row[]) {
  const today = new Date();
  let n = Number(period);
  if (!n) {
    const first = rows.reduce<string | null>((m, f) => (!m || f.d < m ? f.d : m), null);
    n = first ? Math.max(7, Math.round((Date.parse(dayKey(today)) - Date.parse(first)) / 864e5) + 1) : 30;
  }
  return Array.from({ length: n }, (_, i) => dayKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() - (n - 1 - i))));
}

export const periodLabel = (p: Period) => (p === 'todo' ? 'todo el historial' : `últimos ${p} días`);
export const periodShort = (p: Period) => (p === 'todo' ? 'todo' : `${p} días`);

export const projectVisible = (f: Filters, p: ProjectOverview) => !f.projects.length || f.projects.includes(p.id);

/** Filas del período con los filtros. allTools: sin el filtro de herramienta (sus tarjetas muestran todas). */
export function filterRows(rows: Row[], f: Filters, days: string[], { allTools = false } = {}) {
  const from = days[0];
  return rows.filter((r) => r.d >= from && projectVisible(f, r.project) && (allTools || !f.tools.length || f.tools.includes(r.t)));
}

export function sum(rows: (DailyRow | Row)[]): Totals {
  const s: Totals = { tok: 0, in: 0, out: 0, cr: 0, cw: 0, calls: 0, fail: 0, ms: 0, cred: {} };
  for (const r of rows) {
    s.tok += r.tok;
    s.in += r.in;
    s.out += r.out;
    s.cr += r.cr;
    s.cw += r.cw;
    s.calls += r.calls;
    s.fail += r.fail;
    s.ms += r.ms;
    for (const [u, a] of Object.entries(r.cred)) s.cred[u] = (s.cred[u] ?? 0) + a;
  }
  return s;
}

/** Agrupa filas por una clave y las suma (ordenadas de mayor a menor por tokens, después por llamadas). */
export function groupBy<K>(rows: Row[], key: (r: Row) => K): [K, Totals][] {
  const m = new Map<K, Row[]>();
  for (const r of rows) m.set(key(r), [...(m.get(key(r)) ?? []), r]);
  return [...m].map(([k, rs]) => [k, sum(rs)] as [K, Totals]).sort((a, b) => b[1].tok - a[1].tok || b[1].calls - a[1].calls);
}

/** Valores por día de cada grupo (para las barras apiladas). */
export function perDay<K>(rows: Row[], days: string[], key: (r: Row) => K, field: 'tok' | 'calls' = 'tok') {
  const idx = new Map(days.map((d, i) => [d, i]));
  const m = new Map<K, number[]>();
  for (const r of rows) {
    const i = idx.get(r.d);
    if (i === undefined) continue;
    if (!m.has(key(r))) m.set(key(r), days.map(() => 0));
    m.get(key(r))![i] += r[field];
  }
  return [...m].filter(([, v]) => v.some(Boolean)).sort((a, b) => b[1].reduce((x, y) => x + y, 0) - a[1].reduce((x, y) => x + y, 0));
}
