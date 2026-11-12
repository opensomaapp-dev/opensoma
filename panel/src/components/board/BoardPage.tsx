"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Circle, CircleCheck, CircleDot, Clock, ExternalLink, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { RunStatusBadge } from "@/components/runs/run-parts";
import { type BoardCard, type BoardStatus, createBoardTask, editBoardTask, getBoard } from "@/lib/api/board";
import { listRuns } from "@/lib/api/runs";
import { specLabel } from "@/lib/spec";
import { cn } from "@/lib/utils";
import type { RunSummary } from "@/types/run";
import { TaskDialog } from "./TaskDialog";
import { Loading } from "@/components/feedback/Loading";
import { useCada } from "@/lib/live/live";
import { tr, intlLocale } from "@/i18n/text";

const NO_RUN = "__sin-sesion";
const NO_TEAM = tr("sin equipo");

/** Colores de los equipos: se asignan en orden de aparición y se repiten si hay más. */
const PALETTE = ["#8b5cf6", "#f97316", "#14b8a6", "#ef4444", "#3b82f6", "#eab308", "#ec4899", "#22c55e", "#06b6d4", "#a3a3a3"];

type State = BoardStatus | "blocked";
// Orden de la barra de progreso: lo hecho primero, lo que falta al final
const STATES: State[] = ["done", "doing", "blocked", "todo"];

const roleOf = (t: BoardCard) => t.labels.find((l) => l.startsWith("role:"))?.slice(5) ?? null;
const runOf = (t: BoardCard) => t.labels.find((l) => l.startsWith("run:"))?.slice(4) ?? null;
const stateOf = (t: BoardCard): State => (t.status === "todo" && !t.ready ? "blocked" : t.status);
const num = (id: string) => Number(id.replace(/\D/g, "")) || 0;

/** Nombre de una sesión: el título real de su página de Notion, el del enlace o la primera línea de la orden. */
function runTitle(r: RunSummary | undefined, id: string) {
  if (!r) return tr("Sesión {id}", { id });
  if (r.specTitle) return r.specTitle;
  const spec = r.spec ? specLabel(r.spec).replace(/^Notion · /, "") : "";
  if (spec && spec !== "Notion") return spec;
  return r.order.split(/\r?\n/)[0].slice(0, 120) || tr("Sesión {id}", { id });
}

type Group = { key: string; run: RunSummary | undefined; team: string; tasks: BoardCard[] };

// Columnas de la lista (las mismas en el encabezado y en cada sesión, para que todo quede alineado)
const COLS = "grid-cols-[16px_minmax(0,1fr)_auto] md:grid-cols-[16px_minmax(0,1fr)_150px_130px_52px_190px_20px]";

/**
 * Tareas del proyecto organizadas por sesión, como la lista de proyectos de Linear: arriba los números del proyecto,
 * una barra de filtros y una fila por sesión con su equipo, estado y progreso, todas alineadas. La que trabaja va
 * primero y abierta; las otras se despliegan tocándolas y muestran sus tareas en filas compactas.
 */
export function BoardPage() {
  // Con los avisos de cambios conectados, preguntar es solo el respaldo (ver lib/live/live.tsx)
  const cada = useCada();
  const qc = useQueryClient();
  const board = useQuery({ queryKey: ["board"], queryFn: getBoard, refetchInterval: cada(4000) });
  const runs = useQuery({ queryKey: ["runs"], queryFn: listRuns, refetchInterval: cada(8000) });
  const [hiddenTeams, setHiddenTeams] = useState<Set<string>>(new Set());
  const [hiddenStates, setHiddenStates] = useState<Set<State>>(new Set());
  const [role, setRole] = useState("");
  const [query, setQuery] = useState("");
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const edit = useMutation({
    mutationFn: ({ id, changes }: { id: string; changes: Parameters<typeof editBoardTask>[1] }) => editBoardTask(id, changes),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["board"] }),
    onError: (err) => toast.error(String(err instanceof Error ? err.message : err)),
  });

  const runById = useMemo(() => new Map((runs.data?.items ?? []).map((r) => [r.id, r])), [runs.data]);
  const all = useMemo(() => board.data?.tasks ?? [], [board.data]);
  // Equipos en el orden en que aparecieron (el color de cada uno no cambia al filtrar)
  const teams = useMemo(() => {
    const sorted = [...(runs.data?.items ?? [])].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const list = [...new Set(sorted.map((r) => r.team).filter((t): t is string => Boolean(t)))];
    if (all.some((t) => !runOf(t))) list.push(NO_TEAM);
    return list;
  }, [runs.data, all]);
  const color = (team: string) => (team === NO_TEAM ? "#a3a3a3" : PALETTE[teams.indexOf(team) % PALETTE.length]);
  const roles = [...new Set(all.map(roleOf).filter((r): r is string => Boolean(r)))].sort();
  const filtering = Boolean(hiddenTeams.size || hiddenStates.size || role || query.trim());

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const teamOf = (t: BoardCard) => {
      const r = runOf(t);
      return (r ? runById.get(r)?.team : null) ?? NO_TEAM;
    };
    const byRun = new Map<string, BoardCard[]>();
    for (const t of all) {
      if (hiddenTeams.has(teamOf(t)) || hiddenStates.has(stateOf(t))) continue;
      if (role && roleOf(t) !== role) continue;
      if (q && !`${t.id} ${t.title} ${roleOf(t) ?? ""}`.toLowerCase().includes(q)) continue;
      const k = runOf(t) ?? NO_RUN;
      byRun.set(k, [...(byRun.get(k) ?? []), t]);
    }
    const rank = (g: Group) => {
      const live = g.run?.working || g.run?.status === "running" || g.run?.status === "waiting_approval" ? 0 : 1;
      return [g.key === NO_RUN ? 2 : live, -(g.run ? Date.parse(g.run.createdAt) : 0)] as const;
    };
    return [...byRun]
      .map(([key, tasks]): Group => ({
        key,
        run: runById.get(key),
        team: runById.get(key)?.team ?? NO_TEAM,
        tasks: tasks.sort((a, b) => num(a.id) - num(b.id)),
      }))
      .sort((a, b) => {
        const [x1, x2] = rank(a);
        const [y1, y2] = rank(b);
        return x1 - y1 || x2 - y2;
      });
  }, [all, runById, hiddenTeams, hiddenStates, role, query]);

  // Abierta: la que trabaja (o todas si se está filtrando, para ver los resultados)
  const isOpen = (g: Group) => toggled[g.key] ?? (filtering || Boolean(g.run?.working));
  const current = all.find((t) => t.id === selected) ?? null;

  if (board.isError) return <p className="p-6 text-ui text-danger">{String(board.error)}</p>;
  if (!board.data) return <Loading className="p-6" label={tr("Cargando las tareas…")} />;
  const labels: Record<State, string> = { ...board.data.labels, blocked: tr("Esperando otra tarea") };
  const flip = <T,>(set: Set<T>, v: T) => {
    const n = new Set(set);
    if (n.has(v)) n.delete(v);
    else n.add(v);
    return n;
  };
  // Números del proyecto entero (no cambian con los filtros)
  const count = (s: State) => all.filter((t) => stateOf(t) === s).length;
  const sessions = new Set(all.map(runOf).filter(Boolean)).size;
  const pct = all.length ? Math.round((count("done") / all.length) * 100) : 0;
  const allOpen = groups.length > 0 && groups.every(isOpen);

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-[1200px] flex-col gap-4 p-5">
        {/* Números del proyecto */}
        <section className="grid grid-cols-2 gap-px overflow-hidden rounded-container border border-line bg-line sm:grid-cols-5" aria-label={tr("Resumen")}>
          <Kpi label={tr("Sesiones")} value={sessions} />
          <Kpi label={tr("Tareas")} value={all.length} />
          <Kpi label={labels.doing} value={count("doing")} tone="text-accent-text" />
          <Kpi label={tr("Esperando")} value={count("blocked")} tone={count("blocked") ? "text-warn" : undefined} />
          <Kpi label={tr("Hecho")} value={`${pct}%`} tone={pct === 100 ? "text-ok" : undefined}>
            <StackBar counts={STATES.map((s) => [s, count(s)])} className="mt-2 h-1.5" />
          </Kpi>
        </section>

        {/* Filtros */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-48">
            <Search size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-faint" aria-hidden />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tr("Buscar tarea…")} className="pl-8" aria-label={tr("Buscar tareas")} />
          </div>
          {teams.map((t) => (
            <Chip key={t} on={!hiddenTeams.has(t)} onClick={() => setHiddenTeams((s) => flip(s, t))}>
              <span className="size-2 shrink-0 rounded-full" style={{ background: color(t) }} aria-hidden />
              {t}
            </Chip>
          ))}
          <span className="mx-1 hidden h-5 w-px bg-line sm:block" aria-hidden />
          {STATES.map((s) => (
            <Chip key={s} on={!hiddenStates.has(s)} onClick={() => setHiddenStates((x) => flip(x, s))}>
              <StateIcon state={s} size={13} />
              {s === "blocked" ? tr("Esperando") : labels[s]}
              <span className="tabular-nums text-ink-faint">{count(s)}</span>
            </Chip>
          ))}
          <select
            value={role}
            onChange={(e) => setRole(e.target.value)}
            aria-label={tr("Rol")}
            className="h-7 rounded-full border border-line bg-panel px-2.5 text-[12px] text-ink-muted"
          >
            <option value="">{tr("Todos los roles")}</option>
            {roles.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          {filtering ? (
            <button
              type="button"
              className="text-[12px] text-accent hover:underline"
              onClick={() => (setHiddenTeams(new Set()), setHiddenStates(new Set()), setRole(""), setQuery(""))}
            >
              {tr("Limpiar")}
            </button>
          ) : null}{" "}
          <Button size="sm" className="ml-auto" onClick={() => setCreating(true)}>
            <Plus aria-hidden /> {tr("Nueva tarea")}
          </Button>
        </div>

        {creating && <NewTask onClose={() => setCreating(false)} onCreated={(t) => (setCreating(false), setSelected(t.id))} />}

        {groups.length === 0 ? (
          <p className="rounded-container border border-line bg-panel px-4 py-6 text-ui text-ink-muted">
            {filtering ? tr("Ninguna tarea con esos filtros.") : tr("Todavía no hay tareas: las arma el equipo al trabajar una sesión, o creá una a mano.")}
          </p>
        ) : (
          <section className="overflow-hidden rounded-container border border-line bg-panel" aria-label={tr("Sesiones")}>
            <div
              className={cn(
                "grid items-center gap-3 border-b border-line bg-surface-sunk px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-ink-faint",
                COLS,
              )}
            >
              <button
                type="button"
                onClick={() => setToggled(Object.fromEntries(groups.map((g) => [g.key, !allOpen])))}
                className="text-ink-faint hover:text-ink"
                title={allOpen ? tr("Plegar todas") : tr("Desplegar todas")}
                aria-label={allOpen ? tr("Plegar todas") : tr("Desplegar todas")}
              >
                <ChevronRight size={14} className={cn("transition-transform", allOpen && "rotate-90")} aria-hidden />
              </button>
              <span>{tr("Sesión")}</span>
              <span className="hidden md:block">{tr("Equipo")}</span>
              <span className="hidden md:block">{tr("Estado")}</span>
              <span className="hidden md:block">{tr("Fecha")}</span>
              <span className="md:block">{tr("Progreso")}</span>
              <span className="hidden md:block" />
            </div>
            <div className="divide-y divide-line">
              {groups.map((g) => (
                <SessionRow
                  key={g.key}
                  group={g}
                  open={isOpen(g)}
                  onToggle={() => setToggled((s) => ({ ...s, [g.key]: !isOpen(g) }))}
                  color={color(g.team)}
                  labels={labels}
                  selected={selected}
                  onOpenTask={setSelected}
                />
              ))}
            </div>
          </section>
        )}
      </div>

      <TaskDialog
        key={current?.id ?? "ninguna"}
        task={current}
        labels={board.data.labels}
        busy={edit.isPending}
        onClose={() => setSelected(null)}
        onEdit={(changes) => current && edit.mutate({ id: current.id, changes })}
        onOpenTask={(id) => setSelected(id)}
      />
    </div>
  );
}

const STATE_BAR: Record<State, string> = { done: "bg-ok", doing: "bg-accent", blocked: "bg-warn", todo: "bg-line-strong" };

function StateIcon({ state, size = 14 }: { state: State; size?: number }) {
  if (state === "done") return <CircleCheck size={size} className="shrink-0 text-ok" aria-hidden />;
  if (state === "doing") return <CircleDot size={size} className="shrink-0 text-accent" aria-hidden />;
  if (state === "blocked") return <Clock size={size} className="shrink-0 text-warn" aria-hidden />;
  return <Circle size={size} className="shrink-0 text-ink-faint" aria-hidden />;
}

/** Barra segmentada: cuánto hay en cada estado. */
function StackBar({ counts, className }: { counts: [State, number][]; className?: string }) {
  const total = counts.reduce((n, [, c]) => n + c, 0);
  return (
    <span className={cn("flex w-full gap-px overflow-hidden rounded-full bg-surface-sunk", className)} aria-hidden>
      {total
        ? counts.filter(([, c]) => c).map(([s, c]) => <span key={s} className={STATE_BAR[s]} style={{ width: `${(c / total) * 100}%` }} />)
        : null}
    </span>
  );
}

function Kpi({ label, value, tone, children }: { label: string; value: number | string; tone?: string; children?: React.ReactNode }) {
  return (
    <div className="bg-panel px-4 py-3 max-sm:last:col-span-2">
      <p className="text-[11px] font-medium uppercase tracking-wide text-ink-faint">{label}</p>
      <p className={cn("text-[24px] leading-tight font-semibold tabular-nums text-ink", tone)}>{value}</p>
      {children}
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[12px] transition-colors",
        on
          ? "border-line-strong bg-panel text-ink hover:bg-surface-hover"
          : "border-dashed border-line text-ink-faint line-through hover:text-ink-muted",
      )}
    >
      {children}
    </button>
  );
}

function SessionRow({
  group,
  open,
  onToggle,
  color,
  labels,
  selected,
  onOpenTask,
}: {
  group: Group;
  open: boolean;
  onToggle: () => void;
  color: string;
  labels: Record<State, string>;
  selected: string | null;
  onOpenTask: (id: string) => void;
}) {
  const { key, run, tasks, team } = group;
  const noRun = key === NO_RUN;
  const done = tasks.filter((t) => t.status === "done").length;
  const title = noRun ? tr("Tareas sin sesión (creadas a mano)") : runTitle(run, key);
  return (
    <section aria-label={title}>
      <div
        role="button"
        tabIndex={0}
        onClick={onToggle}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onToggle())}
        aria-expanded={open}
        className={cn(
          "grid cursor-pointer items-center gap-3 border-l-[3px] px-3 py-2 hover:bg-surface-hover",
          COLS,
          run?.working && "bg-accent-tint",
        )}
        style={{ borderLeftColor: color }}
      >
        <ChevronRight size={14} className={cn("text-ink-faint transition-transform", open && "rotate-90")} aria-hidden />
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate text-ui font-medium text-ink" title={noRun ? undefined : run?.order}>
            {title}
          </span>
          <span className="shrink-0 rounded-full bg-surface-sunk px-1.5 text-[11px] tabular-nums text-ink-faint">{tasks.length}</span>
        </span>
        <span className="hidden min-w-0 items-center gap-1.5 text-meta text-ink-muted md:flex">
          <span className="size-2 shrink-0 rounded-full" style={{ background: color }} aria-hidden />
          <span className="truncate">{team}</span>
        </span>
        <span className="hidden md:block">{!noRun && run ? <RunStatusBadge status={run.status} /> : null}</span>
        <span className="hidden text-meta tabular-nums text-ink-faint md:block">
          {!noRun && run ? new Date(run.createdAt).toLocaleDateString(intlLocale(), { day: "2-digit", month: "2-digit" }) : ""}
        </span>
        <span className="flex items-center gap-2" title={tr("{done} de {length} hechas", { done, length: tasks.length })}>
          <StackBar counts={STATES.map((s) => [s, tasks.filter((t) => stateOf(t) === s).length])} className="h-1.5 w-24 md:flex-1" />
          <span className="w-10 text-right text-[12px] tabular-nums text-ink-muted">
            {done}/{tasks.length}
          </span>
        </span>
        <span className="hidden md:block">
          {!noRun ? (
            <Link
              href={`/sessions/${key}`}
              onClick={(e) => e.stopPropagation()}
              className="text-ink-faint hover:text-accent"
              title={tr("Abrir la sesión")}
              aria-label={tr("Abrir la sesión")}
            >
              <ExternalLink size={13} aria-hidden />
            </Link>
          ) : null}
        </span>
      </div>
      {open ? (
        <ul className="border-t border-line bg-surface-sunk/60">
          {tasks.map((t) => (
            <TaskRow key={t.id} task={t} labels={labels} active={t.id === selected} onOpen={() => onOpenTask(t.id)} />
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function TaskRow({ task, labels, active, onOpen }: { task: BoardCard; labels: Record<State, string>; active: boolean; onOpen: () => void }) {
  const state = stateOf(task);
  const done = task.acceptance.filter((a) => a.done).length;
  const total = task.acceptance.length;
  const role = roleOf(task);
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className={cn("grid w-full items-center gap-3 py-1.5 pr-3 pl-[15px] text-left hover:bg-surface-hover", COLS, active && "bg-accent-tint")}
        title={labels[state]}
      >
        <StateIcon state={state} />
        <span className="flex min-w-0 items-center gap-2">
          <span className="w-[68px] shrink-0 font-mono text-[11px] whitespace-nowrap text-ink-faint">{task.id}</span>
          <span className={cn("truncate text-meta", state === "done" ? "text-ink-muted" : "text-ink")}>{task.title}</span>
          {state === "blocked" && task.dependsOn.length ? (
            <span className="shrink-0 text-[11px] text-warn">{tr("espera")} {task.dependsOn.join(", ")}</span>
          ) : null}
        </span>
        <span className="hidden truncate text-[12px] text-ink-muted md:block">{role ?? "—"}</span>
        <span className="hidden truncate text-[12px] text-ink-faint md:block">{labels[state]}</span>
        <span className="hidden md:block" />
        <span className="flex items-center gap-2 md:flex" title={total ? tr("{done} de {total} criterios de aceptación", { done, total }) : undefined}>
          {total ? (
            <>
              <span className="h-1 flex-1 overflow-hidden rounded-full bg-line">
                <span
                  className={cn("block h-full rounded-full", done === total ? "bg-ok" : "bg-accent")}
                  style={{ width: `${(done / total) * 100}%` }}
                />
              </span>
              <span className="w-10 text-right text-[11px] tabular-nums text-ink-faint">
                {done}/{total}
              </span>
            </>
          ) : null}
        </span>
        <span className="hidden md:block" />
      </button>
    </li>
  );
}

function NewTask({ onClose, onCreated }: { onClose: () => void; onCreated: (t: BoardCard) => void }) {
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [acceptance, setAcceptance] = useState("");
  const create = useMutation({
    mutationFn: () =>
      createBoardTask({
        title,
        description,
        acceptance: acceptance
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean),
      }),
    onSuccess: (t) => {
      qc.invalidateQueries({ queryKey: ["board"] });
      toast.success(tr("Creada {id}", { id: t.id }));
      onCreated(t);
    },
    onError: (err) => toast.error(String(err instanceof Error ? err.message : err)),
  });
  return (
    <form
      className="grid gap-2 rounded-container border border-accent bg-accent-tint p-4"
      onSubmit={(e) => {
        e.preventDefault();
        create.mutate();
      }}
    >
      <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={tr("Título")} autoFocus aria-label={tr("Título")} />
      <Textarea
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder={tr("Qué hay que hacer y para qué")}
        rows={2}
        aria-label={tr("Descripción")}
      />
      <Textarea
        value={acceptance}
        onChange={(e) => setAcceptance(e.target.value)}
        placeholder={tr("Criterios de aceptación (uno por línea)")}
        rows={2}
        aria-label={tr("Criterios de aceptación")}
      />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onClose}>
          {tr("Cancelar")}
        </Button>
        <Button type="submit" disabled={!title.trim() || create.isPending}>
          {tr("Crear")}
        </Button>
      </div>
    </form>
  );
}
