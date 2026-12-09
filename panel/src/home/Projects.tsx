import { useId } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n/text";
import { sessionState, type Board } from "./data";
import { compact, relative, whole } from "./format";
import { Bar, BoardLogo, Faint, Pill, SectionTitle, pressable } from "./ui";
import type { Current, Recent } from "./studio";

/** Curva de consumo de un proyecto (30 días) para su tarjeta. */
function Sparkline({ values, color }: { values: number[]; color: string }) {
  const id = useId();
  const w = 300,
    h = 48;
  const max = Math.max(...values, 1);
  const line = values.map((v, i) => `${i ? "L" : "M"}${((i / Math.max(1, values.length - 1)) * w).toFixed(1)},${(h - 3 - (v / max) * (h - 8)).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden className="h-12 w-full">
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity=".35" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L${w},${h} L0,${h} Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

/** La sesión en curso en la tarjeta de su proyecto: el avance de sus tareas y quién trabaja ahora. */
function Running({ b, c }: { b: Board; c: Current }) {
  const waits = c.status === "waiting_approval";
  const pct = (n: number) => (c.tasksTotal ? (n / c.tasksTotal) * 100 : 0);
  return (
    <div title={c.title} className={cn("rounded-lg border p-2.5", waits ? "border-warn bg-warn-tint" : "border-accent bg-accent-tint")}>
      <div className="flex items-center gap-2 text-meta">
        <span className={cn("size-2 animate-pulse rounded-full", waits ? "bg-warn" : "bg-accent")} />
        <b className="text-ink">{waits ? tr("Espera tu aprobación") : tr("Sesión en curso")}</b>
        <span className="ml-auto text-ink-muted">{tr("empezó {when}", { when: relative(c.startedAt) })}</span>
      </div>
      <div className="mt-1 truncate text-ui text-ink">{c.title}</div>
      {c.tasksTotal ? (
        <>
          <Bar
            className="mt-2"
            parts={[
              [pct(c.tasksDone), "var(--ok)"],
              [pct(c.tasksRunning), "var(--accent)"],
            ]}
          />
          <div className="mt-1 text-meta text-ink-muted">
            {tr("{a} de {b} tareas hechas", {
              a: c.tasksDone,
              b: c.tasksTotal,
            })}
            {c.tasksRunning ? ` · ${tr("{n} en curso", { n: c.tasksRunning })}` : ""}
          </div>
        </>
      ) : (
        <div className="mt-1 text-meta text-ink-muted">{waits ? tr("Abrí el proyecto para aprobar y que siga.") : tr("Todavía armando las tareas…")}</div>
      )}
      {(c.working ?? []).map((w, i) => (
        <div key={i} className="mt-1.5 flex items-center gap-2 text-meta">
          <BoardLogo b={b} id={w.tool} size={14} />
          <span className="font-semibold text-ink">{w.role}</span>
          {w.task ? <span className="min-w-0 flex-1 truncate text-ink-muted">{w.task}</span> : <span className="flex-1" />}
          <span className="shrink-0 text-ink-faint">{relative(w.since)}</span>
        </div>
      ))}
    </div>
  );
}

function ProjectCard({ b, r, onOpen, onForget }: { b: Board; r: Recent; onOpen: (dir: string) => void; onForget: (dir: string) => void }) {
  const o = b.overviewOf(r);
  const color = b.colorOf(r);
  const active = (o?.sessions.active ?? 0) > 0;
  const last = o?.sessions.last;
  const pct = o?.tasks.total ? (o.tasks.done / o.tasks.total) * 100 : 0;
  const figure = (value: string, label: string) => (
    <div className="min-w-0">
      <b className="block text-[16px] font-semibold text-ink tabular-nums">{value}</b>
      <span className="text-meta text-ink-muted">{label}</span>
    </div>
  );
  return (
    <article
      title={r.path}
      style={{ borderTopColor: color }}
      className={cn("flex cursor-pointer flex-col gap-3 rounded-lg border border-t-[3px] border-line bg-panel p-4 hover:bg-surface-hover", active && "ring-1 ring-accent", !r.initialized && "opacity-70")}
      {...pressable(() => onOpen(r.path))}
    >
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-ui font-semibold text-ink">{r.name}</div>
          <div className="truncate text-meta text-ink-faint">{r.path}</div>
        </div>
        {!active ? (
          <Pill tone="neutro">{!r.initialized ? tr("sin preparar") : r.hasTeam ? tr("con equipo") : tr("sin equipo")}</Pill>
        ) : o?.current?.some((c) => c.status !== "waiting_approval") ? (
          <Pill tone="trabaja">{tr("Trabajando")}</Pill>
        ) : (
          <Pill tone="alerta">{tr("Espera tu aprobación")}</Pill>
        )}
      </header>
      {!r.initialized ? (
        <Faint>{tr("Todavía no tiene opensoma: abrilo para prepararlo.")}</Faint>
      ) : !o ? (
        <Faint>{b.loaded ? tr("No se pudo leer su actividad.") : tr("Calculando su actividad…")}</Faint>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            {figure(compact(o.consumption.tokens), tr("tokens · 30 días"))}
            {figure(
              whole(o.sessions.total),
              o.sessions.withProblems
                ? tr("sesiones · {n} con problemas", {
                    n: o.sessions.withProblems,
                  })
                : tr("sesiones"),
            )}
            {figure(`${o.tasks.done}/${o.tasks.total}`, tr("tareas hechas"))}
          </div>
          <Sparkline values={o.consumption.byDay} color={color} />
          <Bar
            title={tr("{pct}% de las tareas hechas (todas las sesiones)", {
              pct: Math.round(pct),
            })}
            parts={[[pct, pct === 100 ? "var(--ok)" : "var(--accent)"]]}
          />
          {/* La sesión en curso: su propio avance y quién está trabajando ahora (se actualiza cada 15 s mientras trabaja) */}
          {(o.current ?? []).map((c) => (
            <Running key={c.id} b={b} c={c} />
          ))}
          {o.current?.length ? null : last ? (
            <div title={last.title} className="flex items-center gap-2 text-meta">
              <Pill tone={sessionState(last.status)[1]}>{sessionState(last.status)[0]}</Pill>
              <span className="min-w-0 flex-1 truncate text-ink">{last.title}</span>
              <span className="shrink-0 text-ink-faint">{relative(last.updatedAt)}</span>
            </div>
          ) : (
            <Faint>{tr("Todavía sin sesiones.")}</Faint>
          )}
        </>
      )}
      <div className="mt-auto flex items-center gap-2 pt-1">
        <div className="flex min-w-0 flex-1 flex-wrap gap-1">
          {(o?.sessions.teams ?? []).map((t) => (
            <span key={t} className="rounded bg-surface-sunk px-1.5 py-0.5 text-[11px] text-ink-muted">
              {t}
            </span>
          ))}
        </div>
        <Button size="sm" onClick={(e) => (e.stopPropagation(), onOpen(r.path))}>
          {tr("Abrir")}
        </Button>
        <Button variant="secondary" size="sm" title={tr("Quitar de la lista (no borra nada)")} onClick={(e) => (e.stopPropagation(), onForget(r.path))}>
          {tr("Quitar")}
        </Button>
      </div>
    </article>
  );
}

/** Los proyectos de esta PC: primero los que trabajan; después por la última actividad. */
export function Projects({ b, onOpen, onForget }: { b: Board; onOpen: (dir: string) => void; onForget: (dir: string) => void }) {
  const order = [...b.recents].sort((x, y) => {
    const ox = b.overviewOf(x),
      oy = b.overviewOf(y);
    return (oy?.sessions.active ?? 0) - (ox?.sessions.active ?? 0) || String(oy?.lastAt ?? y.openedAt ?? "").localeCompare(String(ox?.lastAt ?? x.openedAt ?? ""));
  });
  return (
    <>
      <SectionTitle title={tr("Proyectos")} right={b.recents.length ? <span className="text-meta text-ink-faint">{tr("{n} en esta PC", { n: b.recents.length })}</span> : null} />
      {order.length ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(320px,1fr))] gap-4">
          {order.map((r) => (
            <ProjectCard key={r.path} b={b} r={r} onOpen={onOpen} onForget={onForget} />
          ))}
        </div>
      ) : (
        <Faint className="rounded-lg border border-dashed border-line p-6 text-center">{tr("Todavía no abriste ningún proyecto: tocá «Abrir carpeta…» o «Nuevo proyecto…».")}</Faint>
      )}
    </>
  );
}
