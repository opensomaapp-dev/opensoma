import type { RunEvent, RunState } from './types';

/**
 * Cómo le va a cada rol del equipo en una sesión, a partir de los eventos (igual que el tablero del panel:
 * panel/src/components/runs/TeamBoard.tsx y use-run-stream.ts).
 */

export type StageKey = 'runLevel' | 'pipeline' | 'close' | 'publish';
export const STAGES: { key: StageKey; label: string; hint: string }[] = [
  { key: 'runLevel', label: 'Planificación', hint: 'una vez por sesión' },
  { key: 'pipeline', label: 'Por tarea', hint: 'cada tarea pasa por estos roles' },
  { key: 'close', label: 'Cierre', hint: 'con todo integrado' },
  { key: 'publish', label: 'Entrega', hint: 'después de la verificación final' },
];

export type StepDot = { step: number; ok: boolean | null; cut: boolean; fallback: boolean };
export type RoleLive = {
  id: string;
  tool: string;
  model: string | null;
  replicas: number;
  status: 'working' | 'done' | 'idle' | 'failed';
  /** Pasos en curso: tarea, desde cuándo y lo último que hizo. */
  working: { step: number; task: string | null; since: string; last?: string; tool: string }[];
  steps: number;
  costUsd: number;
  workedMs: number;
  dots: StepDot[];
  returnsIn: number;
  returnsOut: number;
  canReturnTo: string[];
  /** Aprobación tuya después de este rol: ya dada (no se muestra), esperándote ahora, o más adelante. */
  gate: 'none' | 'done' | 'waiting' | 'later';
};

const str = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v));
const num = (v: unknown) => (typeof v === 'number' ? v : 0);

export function computeRoles(state: RunState, events: RunEvent[], stale = false): { stage: (typeof STAGES)[number]; roles: RoleLive[] }[] {
  const snap = state.teamSnapshot;
  if (!snap) return [];
  const live = new Map<string, RoleLive>();
  for (const r of snap.roles) {
    live.set(r.id, {
      id: r.id,
      tool: r.tool,
      model: r.model ?? null,
      replicas: r.replicas ?? 1,
      status: 'idle',
      working: [],
      steps: 0,
      costUsd: 0,
      workedMs: 0,
      dots: [],
      returnsIn: 0,
      returnsOut: 0,
      canReturnTo: [],
      gate: 'none',
    });
  }
  const active = new Map<number, { role: string; task: string | null; since: string; last?: string; tool: string }>();
  const lastOk = new Map<string, boolean>();

  for (const e of events) {
    const role = live.get(str(e.role));
    if (e.type === 'step_started' && role) {
      active.set(num(e.step), { role: role.id, task: e.task ? str(e.task) : null, since: e.at, tool: str(e.tool) });
      role.dots.push({ step: num(e.step), ok: null, cut: false, fallback: Boolean(e.fallback) });
    } else if (e.type === 'activity') {
      const a = active.get(num(e.step));
      if (a) a.last = str(e.text);
    } else if (e.type === 'step_finished' && role) {
      active.delete(num(e.step));
      const d = [...role.dots].reverse().find((x) => x.step === num(e.step));
      if (d) Object.assign(d, { ok: Boolean(e.ok), cut: Boolean(e.cut) });
      if (e.cut) continue;
      role.steps += 1;
      role.costUsd += num(e.costUsd);
      role.workedMs += num(e.durationMs);
      lastOk.set(role.id, Boolean(e.ok));
    } else if (e.type === 'handoff') {
      const from = live.get(str(e.from));
      const to = live.get(str(e.to));
      if (from) from.returnsOut += 1;
      if (to) to.returnsIn += 1;
    }
  }
  for (const f of snap.flow ?? []) if (f.when) live.get(f.from)?.canReturnTo.push(f.to);

  // Si la sesión ya no corre, nadie queda "trabajando"
  const running = state.status === 'running' && !stale;
  for (const [step, a] of active) {
    const role = live.get(a.role);
    if (role && running) role.working.push({ step, ...a });
  }
  for (const r of live.values()) r.status = r.working.length ? 'working' : lastOk.has(r.id) ? (lastOk.get(r.id) ? 'done' : 'failed') : 'idle';

  const approved = new Set(state.approvedGates ?? []);
  const gates = new Set((snap.gates ?? []).map((g) => g.after));
  const groups = STAGES.map((stage) => {
    const ids = (snap[stage.key] ?? []) as string[];
    const perTask = stage.key === 'pipeline';
    const roles = ids
      .map((id) => live.get(id))
      .filter((r): r is RoleLive => Boolean(r))
      .map((r) => {
        if (!gates.has(r.id)) return r;
        const done = state.status === 'done' || approved.has(r.id) || approved.has(`tasks:${r.id}`) || (perTask && approved.has('final'));
        const key = state.gate?.key;
        const waiting = state.status === 'waiting_approval' && (key === r.id || key === `tasks:${r.id}` || (perTask && key === 'final'));
        return { ...r, gate: done ? 'done' : waiting ? 'waiting' : 'later' } as RoleLive;
      });
    return { stage, roles };
  });
  return groups.filter((g) => g.roles.length);
}

export function formatDuration(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ${s % 60} s`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}
