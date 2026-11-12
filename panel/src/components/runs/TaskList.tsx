"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Check, CircleDashed, Clock, Columns3, CornerDownLeft, FileDiff, FlaskConical, List, Loader2, PanelRightOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import type { RunEvent, RunState, RunTask, TaskStatus } from "@/types/run";
import { formatDuration } from "./run-parts";
import { tr } from "@/i18n/text";

type Filter = "todas" | TaskStatus;
type View = "tablero" | "lista";

const STATUS: Record<TaskStatus, { label: string; column: string; icon: React.ReactNode; cls: string; top: string }> = {
  pending: { label: tr("Pendiente"), column: "Pendientes", icon: <CircleDashed size={14} aria-hidden />, cls: "text-ink-faint", top: "border-t-line-strong" },
  running: { label: tr("En curso"), column: tr("En curso"), icon: <Loader2 size={14} className="animate-spin" aria-hidden />, cls: "text-accent-text", top: "border-t-accent" },
  done: { label: tr("Integrada"), column: "Integradas", icon: <Check size={14} aria-hidden />, cls: "text-ok", top: "border-t-ok" },
  blocked: { label: tr("Bloqueada"), column: "Bloqueadas", icon: <AlertTriangle size={14} aria-hidden />, cls: "text-danger", top: "border-t-danger" },
};
const COLUMNS: TaskStatus[] = ["pending", "running", "done", "blocked"];

type Info = {
  /** Roles que trabajaron la tarea, con cómo terminó su último paso */
  roles: Map<string, { ok: boolean | null; steps: number }>;
  current: string | null;
  workedMs: number;
  returns: number;
  tests: boolean | null;
};

/** Lo que pasó con cada tarea: qué roles la trabajaron, quién la tiene, tiempo, devoluciones y tests. */
function taskInfo(events: RunEvent[]): Map<string, Info> {
  const out = new Map<string, Info>();
  const get = (id: string) => {
    let x = out.get(id);
    if (!x) out.set(id, (x = { roles: new Map(), current: null, workedMs: 0, returns: 0, tests: null }));
    return x;
  };
  const open = new Map<number, { task: string; role: string }>();
  for (const e of events) {
    if (e.type === "step_started" && e.task) {
      open.set(e.step, { task: e.task, role: e.role });
      const x = get(e.task);
      if (!x.roles.has(e.role)) x.roles.set(e.role, { ok: null, steps: 0 });
    } else if (e.type === "step_finished" && e.task) {
      open.delete(e.step);
      const x = get(e.task);
      if (e.cut) {
        // Cortado: no cuenta; si el rol no había terminado ningún paso, queda como "todavía no"
        if (!x.roles.get(e.role)?.steps) x.roles.delete(e.role);
        continue;
      }
      const r = x.roles.get(e.role) ?? { ok: null, steps: 0 };
      x.roles.set(e.role, { ok: e.ok, steps: r.steps + 1 });
      x.workedMs += e.durationMs ?? 0;
    } else if (e.type === "handoff" && e.task) {
      get(e.task).returns += 1;
    } else if (e.type === "verify" && e.task) {
      get(e.task).tests = e.ok;
    }
  }
  for (const { task, role } of open.values()) get(task).current = role;
  return out;
}

const VIEW_KEY = "opensoma.tareas.vista";

/** Tareas de la corrida: como tablero (columnas por estado, como Backlog.md) o como lista con su recorrido. */
export function TaskList({
  state,
  events,
  onOpenCode,
  onOpenTask,
}: {
  state: RunState;
  events: RunEvent[];
  onOpenCode: (task: string) => void;
  onOpenTask: (task: string) => void;
}) {
  const [filter, setFilter] = useState<Filter>("todas");
  const [view, setViewState] = useState<View>(() => {
    try {
      return (typeof window !== "undefined" && (localStorage.getItem(VIEW_KEY) as View)) || "tablero";
    } catch {
      return "tablero";
    }
  });
  const setView = (v: View) => {
    setViewState(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* sin almacenamiento: no se recuerda */
    }
  };
  const tasks: RunTask[] = useMemo(
    () => [
      ...Object.values(state.tasks),
      ...Object.values(state.closeTaskInfo ?? {}).map((t) => ({ ...t, attempts: t.attempts ?? {}, close: true })),
    ],
    [state.tasks, state.closeTaskInfo],
  );
  const info = useMemo(() => taskInfo(events), [events]);
  const pipeline = state.teamSnapshot?.pipeline ?? [];
  const count = (s: TaskStatus) => tasks.filter((t) => t.status === s).length;
  const done = count("done");
  const route = (t: RunTask) => (t.close ? [t.role ?? ""] : pipeline.length ? pipeline : [...(info.get(t.id)?.roles.keys() ?? [])]).filter(Boolean);
  const card = (t: RunTask) => ({ task: t, info: info.get(t.id), route: route(t), onOpenTask, onOpenCode });

  return (
    <section aria-label={tr("Tareas")} className="rounded-container border border-line bg-panel">
      <header className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
        <h2 className="text-[15px] font-semibold text-ink">{tr("Tareas")}</h2>
        {tasks.length ? (
          <div className="flex min-w-[180px] flex-1 items-center gap-2" title={tr("{done} de {length} integradas", { done, length: tasks.length })}>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-sunk">
              <div className="h-full rounded-full bg-ok transition-[width]" style={{ width: `${(done / tasks.length) * 100}%` }} />
            </div>
            <span className="text-meta tabular-nums text-ink-muted">
              {done}/{tasks.length} {tr("integradas")}
            </span>
          </div>
        ) : null}
        {view === "lista" ? (
          <div className="flex flex-wrap gap-1" role="tablist" aria-label={tr("Filtrar tareas")}>
            {(["todas", ...COLUMNS] as Filter[]).map((f) => {
              const n = f === "todas" ? tasks.length : count(f);
              return (
                <button
                  key={f}
                  type="button"
                  role="tab"
                  aria-selected={filter === f}
                  onClick={() => setFilter(f)}
                  disabled={f !== "todas" && n === 0}
                  className={cn(
                    "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-meta disabled:opacity-40",
                    filter === f ? "border-accent bg-accent-tint font-medium text-accent-text" : "border-line text-ink-muted hover:bg-surface-hover",
                  )}
                >
                  {f === "todas" ? tr("Todas") : STATUS[f].column} <span className="tabular-nums text-ink-faint">{n}</span>
                </button>
              );
            })}
          </div>
        ) : null}
        <div className="inline-flex rounded border border-line p-0.5" role="group" aria-label={tr("Vista")}>
          {(
            [
              ["tablero", <Columns3 key="t" size={14} aria-hidden />, tr("Tablero")],
              ["lista", <List key="l" size={14} aria-hidden />, tr("Lista")],
            ] as [View, React.ReactNode, string][]
          ).map(([v, icon, label]) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              aria-pressed={view === v}
              className={cn("inline-flex h-6 items-center gap-1 rounded px-2 text-meta", view === v ? "bg-surface-hover font-medium text-ink" : "text-ink-muted hover:text-ink")}
            >
              {icon} {label}
            </button>
          ))}
        </div>
      </header>

      {tasks.length === 0 ? (
        <p className="px-4 py-6 text-ui text-ink-faint">{tr("El equipo todavía no creó tareas: las crea el rol que planifica.")}</p>
      ) : view === "tablero" ? (
        <div className="grid grid-cols-1 gap-3 p-3 md:grid-cols-2 xl:grid-cols-4">
          {COLUMNS.map((col) => {
            const items = tasks.filter((t) => t.status === col);
            const st = STATUS[col];
            return (
              <div key={col} className={cn("flex min-w-0 flex-col rounded-container border border-t-2 border-line bg-panel", st.top)}>
                <div className="flex items-center gap-2 px-3 py-2">
                  <span className={st.cls}>{st.icon}</span>
                  <h3 className="text-ui font-semibold text-ink">{st.column}</h3>
                  <span className="ml-auto rounded-full bg-surface-sunk px-2 text-meta tabular-nums text-ink-muted">{items.length}</span>
                </div>
                <div className="flex max-h-[560px] min-h-[80px] flex-col gap-2 overflow-y-auto px-2 pb-2">
                  {items.length === 0 ? <p className="rounded border border-dashed border-line px-2 py-4 text-center text-meta text-ink-faint">{tr("Sin tareas")}</p> : null}
                  {items.map((t) => (
                    <TaskCard key={t.id} {...card(t)} />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <ul className="max-h-[560px] divide-y divide-line overflow-y-auto">
          {(filter === "todas" ? tasks : tasks.filter((t) => t.status === filter)).map((t) => (
            <li key={t.id}>
              <TaskRow {...card(t)} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

type ItemProps = { task: RunTask; info: Info | undefined; route: string[]; onOpenTask: (id: string) => void; onOpenCode: (id: string) => void };

/** Tarjeta del tablero (al estilo Backlog.md): id, título, rol, recorrido en puntos y lo que pasó. */
function TaskCard({ task: t, info: x, route, onOpenTask, onOpenCode }: ItemProps) {
  const who = x?.current ?? t.role ?? null;
  return (
    <article
      role="button"
      tabIndex={0}
      onClick={() => onOpenTask(t.id)}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onOpenTask(t.id))}
      title={tr("Ver el detalle de la tarea")}
      className={cn(
        "cursor-pointer rounded border bg-panel p-3 text-meta hover:border-line-strong hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent",
        t.status === "running" ? "border-accent" : t.status === "blocked" ? "border-danger" : "border-line",
      )}
    >
      <div className="flex items-center gap-2">
        <span className="font-mono text-[11px] text-ink-faint">{t.id}</span>
        {t.close ? <span className="rounded bg-neutral-tint px-1.5 text-[11px] text-ink-muted">{tr("cierre")}</span> : null}
        {who ? (
          <span className={cn("ml-auto truncate rounded-full border px-2 text-[11px]", x?.current ? "border-accent text-accent-text" : "border-line text-ink-muted")}>
            {x?.current ? "● " : ""}
            {who}
          </span>
        ) : null}
      </div>
      <p className="mt-1.5 text-ui font-medium leading-5 text-ink">{t.title}</p>
      {t.reason ? <p className="mt-1 line-clamp-3 text-danger">{t.reason}</p> : null}

      {route.length > 1 ? (
        <div className="mt-2 flex items-center gap-1" title={route.map((r) => `${r}: ${x?.current === r ? "ahora" : x?.roles.get(r)?.ok ? "listo" : x?.roles.get(r) ? tr("falló") : tr("todavía no")}`).join(" · ")}>
          {route.map((r, i) => {
            const s = x?.roles.get(r);
            return (
              <span key={r} className="flex items-center gap-1">
                {i ? <span className="h-px w-2 bg-line-strong" aria-hidden /> : null}
                <span
                  className={cn(
                    "size-2 rounded-full",
                    x?.current === r ? "animate-pulse bg-accent" : s?.ok ? "bg-ok" : s ? "bg-danger" : "bg-line-strong",
                  )}
                  aria-hidden
                />
              </span>
            );
          })}
          <span className="ml-1 truncate text-[11px] text-ink-faint">{route.join(" › ")}</span>
        </div>
      ) : null}

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-ink-muted">
        {x?.returns ? (
          <span className="inline-flex items-center gap-1 text-warn" title={tr("Devoluciones (revisión o tests)")}>
            <CornerDownLeft size={12} aria-hidden /> {x.returns}
          </span>
        ) : null}
        {x?.tests !== null && x?.tests !== undefined ? (
          <span className={cn("inline-flex items-center gap-1", x.tests ? "text-ok" : "text-danger")} title={tr("Tests al integrar")}>
            <FlaskConical size={12} aria-hidden /> {x.tests ? tr("pasan") : tr("fallan")}
          </span>
        ) : null}
        {x?.workedMs ? (
          <span className="inline-flex items-center gap-1" title={tr("Tiempo de trabajo de los agentes")}>
            <Clock size={12} aria-hidden /> {formatDuration(x.workedMs)}
          </span>
        ) : null}
        {t.status !== "pending" && !t.close ? (
          <button type="button" onClick={(e) => (e.stopPropagation(), onOpenCode(t.id))} className="ml-auto inline-flex items-center gap-1 font-medium text-accent hover:underline">
            <FileDiff size={12} aria-hidden /> {tr("Cambios")}
          </button>
        ) : null}
      </div>
    </article>
  );
}

/** Fila de la vista Lista: estado, título, recorrido por los roles y lo que pasó. */
function TaskRow({ task: t, info: x, route, onOpenTask, onOpenCode }: ItemProps) {
  const st = STATUS[t.status];
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpenTask(t.id)}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onOpenTask(t.id))}
      className={cn(
        "grid cursor-pointer grid-cols-[20px_minmax(0,1fr)] gap-x-3 gap-y-1.5 px-4 py-3 hover:bg-surface-hover md:grid-cols-[20px_minmax(0,1.3fr)_minmax(0,1fr)_auto]",
        t.status === "running" && "bg-accent-tint/30",
      )}
      title={tr("Ver el detalle de la tarea")}
    >
      <span className={cn("mt-0.5", st.cls)} title={st.label}>
        {st.icon}
      </span>
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-meta">
          <span className="font-mono text-ink-faint">{t.id}</span>
          {t.close ? <span className="rounded bg-neutral-tint px-1.5 text-[11px] text-ink-muted">{tr("cierre")}</span> : null}
          <span className={cn("text-[11px]", st.cls)}>{st.label}</span>
        </div>
        <p className="mt-0.5 text-ui font-medium text-ink">{t.title}</p>
        {t.reason ? <p className="mt-0.5 line-clamp-2 text-meta text-danger">{t.reason}</p> : null}
      </div>
      <div className="col-start-2 flex flex-wrap items-center gap-1 md:col-start-auto md:self-center">
        {route.map((r, i) => {
          const step = x?.roles.get(r);
          const now = x?.current === r;
          return (
            <span key={r} className="inline-flex items-center gap-1">
              {i ? <span className="text-ink-faint">›</span> : null}
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px]",
                  now ? "border-accent bg-accent-tint text-accent-text" : step?.ok === true ? "border-ok/50 text-ok" : step?.ok === false ? "border-danger/50 text-danger" : "border-line text-ink-faint",
                )}
                title={now ? tr("{r}: trabajando ahora", { r }) : step ? tr("{r}: {steps} paso(s)", { r, steps: step.steps }) : tr("{r}: todavía no", { r })}
              >
                {now ? <span className="size-1.5 animate-pulse rounded-full bg-accent" aria-hidden /> : step?.ok ? <Check size={10} aria-hidden /> : null}
                {r}
              </span>
            </span>
          );
        })}
      </div>
      <div className="col-start-2 flex flex-wrap items-center gap-3 text-meta text-ink-muted md:col-start-auto md:justify-end md:self-center">
        {x?.returns ? (
          <span className="inline-flex items-center gap-1 text-warn" title={tr("Veces que la devolvieron (revisión o tests)")}>
            <CornerDownLeft size={12} aria-hidden /> {x.returns}
          </span>
        ) : null}
        {x?.tests !== null && x?.tests !== undefined ? (
          <span className={cn("inline-flex items-center gap-1", x.tests ? "text-ok" : "text-danger")} title={tr("Tests al integrar")}>
            <FlaskConical size={12} aria-hidden /> {x.tests ? tr("pasan") : tr("fallan")}
          </span>
        ) : null}
        {x?.workedMs ? (
          <span className="inline-flex items-center gap-1" title={tr("Tiempo de trabajo de los agentes")}>
            <Clock size={12} aria-hidden /> {formatDuration(x.workedMs)}
          </span>
        ) : null}
        {t.status !== "pending" && !t.close ? (
          <button type="button" onClick={(e) => (e.stopPropagation(), onOpenCode(t.id))} className="inline-flex items-center gap-1 rounded border border-line px-2 py-0.5 text-ink hover:border-line-strong">
            <FileDiff size={12} aria-hidden /> {tr("Cambios")}
          </button>
        ) : null}
        <span className="inline-flex items-center gap-1 text-ink-faint" aria-hidden>
          <PanelRightOpen size={12} /> {tr("Detalle")}
        </span>
      </div>
    </div>
  );
}
