"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { getRun } from "@/lib/api/runs";
import type { RunEvent, RunState, Tool } from "@/types/run";
import { tr } from "@/i18n/text";

const LIVE_MS = 1500;
const IDLE_MS = 6000;

/**
 * Sigue una corrida en vivo: pide estado + eventos nuevos (incremental por `since`)
 * cada 1,5 s mientras corre, y más espaciado cuando está parada.
 */
export function useRunStream(id: string) {
  const [state, setState] = useState<RunState | null>(null);
  const [events, setEvents] = useState<RunEvent[]>([]);
  const [cliLog, setCliLog] = useState<string | null>(null);
  const [report, setReport] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [startFailed, setStartFailed] = useState<string | null>(null);
  const [canRetryStart, setCanRetryStart] = useState(false);
  const since = useRef(0);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;

    async function poll() {
      try {
        const res = await getRun(id, since.current);
        if (cancelled) return;
        since.current = res.next;
        if (res.events.length) setEvents((prev) => [...prev, ...res.events]);
        setState(res.state);
        setCliLog(res.cliLog);
        setReport(res.report);
        setStale(Boolean(res.stale));
        setStartFailed(res.startFailed ?? null);
        setCanRetryStart(Boolean(res.canRetryStart));
        setError(null);
        // Sin estado y con el arranque frenado no hay nada que esperar: se consulta más espaciado
        const live = (!res.state && !res.startFailed) || (res.state?.status === "running" && !res.stale);
        timer = setTimeout(poll, live ? LIVE_MS : IDLE_MS);
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : String(err));
        timer = setTimeout(poll, IDLE_MS);
      }
    }
    poll();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [id, tick]);

  /** Forzar una lectura inmediata (después de aprobar, rechazar…). */
  const refresh = () => setTick((t) => t + 1);

  const closed = useMemo(() => closeCutSteps(events, Boolean(state && (state.status !== "running" || stale)), state?.updatedAt ?? null), [events, state, stale]);
  return { state, events: closed, cliLog, report, error, refresh, stale, startFailed, canRetryStart };
}

type Started = Extract<RunEvent, { type: "step_started" }>;

/**
 * Cierra los pasos que nunca terminaron: si la corrida cambia de estado (se detuvo, se retomó, se bloqueó) o ya no
 * corre, el agente de ese paso ya no existe. Se marcan "cortados" para que no queden girando para siempre.
 */
export function closeCutSteps(events: RunEvent[], ended: boolean, endedAt: string | null): RunEvent[] {
  const open = new Map<number, Started>();
  const out: RunEvent[] = [];
  const cut = (s: Started, at: string, why: string): RunEvent => ({
    at,
    type: "step_finished",
    step: s.step,
    role: s.role,
    task: s.task,
    ok: false,
    result: null,
    costUsd: null,
    totalCostUsd: 0,
    durationMs: Math.max(0, Date.parse(at) - Date.parse(s.at)),
    error: why,
    summary: "",
    cut: true,
  });
  for (const e of events) {
    if (e.type === "step_started") open.set(e.step, e);
    else if (e.type === "step_finished") open.delete(e.step);
    // Solo un cambio de estado real de la sesión corta los pasos abiertos (no un cambio de herramienta de otro rol)
    else if (e.type === "run_status" && open.size && !/ pasa a .* en esta sesión$|^Indicación tuya para /.test(e.reason ?? "")) {
      const why =
        e.status === "stopped"
          ? tr("Se cortó: detuviste la sesión. Se rehace si retomás.")
          : e.status === "running"
            ? tr("Se cortó: el proceso de la sesión ya no estaba cuando la retomaste. Se rehízo desde cero.")
            : tr("Se cortó: la sesión cambió de estado antes de que el paso terminara.");
      for (const s of open.values()) out.push(cut(s, e.at, why));
      open.clear();
    }
    out.push(e);
  }
  if (ended && open.size) {
    const at = endedAt ?? out.at(-1)?.at ?? new Date().toISOString();
    for (const s of open.values()) out.push(cut(s, at, tr("Se cortó: la sesión dejó de trabajar antes de que el paso terminara.")));
  }
  return out;
}

export type RoleLive = {
  id: string;
  tool: Tool;
  model: string | null;
  replicas: number;
  /** La herramienta/modelo se cambió solo para esta sesión (no es la del equipo). */
  overridden?: boolean;
  /** blocked: su último paso terminó pero respondió que no puede seguir (RESULTADO: bloqueado). */
  status: "working" | "done" | "idle" | "failed" | "blocked";
  /** Pasos en curso, con la herramienta que los corre de verdad (puede ser la de respaldo). */
  working: { step: number; task: string | null; since: string; last?: string; tool: Tool; model: string | null; fallback: boolean }[];
  /** Herramienta del último paso que hizo (si fue de respaldo, distinta de `tool`). */
  lastTool: Tool | null;
  /** Pasos terminados por herramienta (para ver cuánto trabajó el respaldo). */
  toolSteps: Partial<Record<Tool, number>>;
  steps: number;
  costUsd: number;
  /** Créditos gastados (herramientas que cobran en créditos, como Kiro). */
  credits: number;
};

/** Estado de cada rol derivado de los eventos (quién trabaja ahora, en qué, qué hizo último). */
export function useRoles(state: RunState | null, events: RunEvent[]): RoleLive[] {
  return useMemo(() => {
    const snap = state?.teamSnapshot;
    if (!snap) return [];
    const order = [...snap.runLevel, ...snap.pipeline, ...(snap.close ?? []), ...(snap.publish ?? [])];
    const active = new Map<number, { role: string; task: string | null; since: string; last?: string; tool: Tool; model: string | null; fallback: boolean }>();
    const lastTool = new Map<string, Tool>();
    const stepTool = new Map<number, Tool>();
    const toolSteps = new Map<string, Partial<Record<Tool, number>>>();
    const finished = new Map<string, { steps: number; cost: number; credits: number; lastOk: boolean; blocked: boolean }>();

    for (const e of events) {
      if (e.type === "step_started") {
        active.set(e.step, { role: e.role, task: e.task, since: e.at, tool: e.tool, model: e.model, fallback: Boolean(e.fallback) });
        lastTool.set(e.role, e.tool);
        stepTool.set(e.step, e.tool);
      }
      if (e.type === "activity") {
        const a = active.get(e.step);
        if (a) a.last = e.text;
      }
      if (e.type === "step_finished") {
        active.delete(e.step);
        if (e.cut) continue;
        const f = finished.get(e.role) ?? { steps: 0, cost: 0, credits: 0, lastOk: true, blocked: false };
        f.steps += 1;
        f.cost += e.costUsd ?? 0;
        f.credits += e.credits ?? 0;
        f.lastOk = e.ok;
        f.blocked = e.ok && e.result === "bloqueado";
        finished.set(e.role, f);
        const t = stepTool.get(e.step);
        if (t) {
          const per = toolSteps.get(e.role) ?? {};
          per[t] = (per[t] ?? 0) + 1;
          toolSteps.set(e.role, per);
        }
      }
    }
    // Si la corrida ya no corre, no queda nadie "trabajando" (proceso cortado)
    const running = state?.status === "running";

    return order
      .map((id) => snap.roles.find((r) => r.id === id))
      .filter((r): r is NonNullable<typeof r> => Boolean(r))
      .map((r) => {
        const working = running
          ? [...active.entries()]
              .filter(([, a]) => a.role === r.id)
              .map(([step, a]) => ({ step, task: a.task, since: a.since, last: a.last, tool: a.tool, model: a.model, fallback: a.fallback }))
          : [];
        const f = finished.get(r.id);
        const status: RoleLive["status"] = working.length ? "working" : f ? (!f.lastOk ? "failed" : f.blocked ? "blocked" : "done") : "idle";
        // Herramienta/modelo cambiados solo para esta sesión (desde su tablero)
        const o = state?.roleOverrides?.[r.id];
        return { ...r, ...(o ? { tool: o.tool as Tool, model: o.model ?? null, overridden: true } : {}), status, working, steps: f?.steps ?? 0, costUsd: f?.cost ?? 0, credits: f?.credits ?? 0, lastTool: lastTool.get(r.id) ?? null, toolSteps: toolSteps.get(r.id) ?? {} };
      });
  }, [state, events]);
}
