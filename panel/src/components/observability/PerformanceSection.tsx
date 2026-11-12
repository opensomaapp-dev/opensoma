"use client";

import Link from "next/link";
import { ToolIcon } from "@/components/runs/ToolIcon";
import { TOOL_LABEL } from "@/components/runs/run-parts";
import { Pager, usePaged } from "@/components/ui/pager";
import type { Observability } from "@/lib/fs/observability-fs";
import { cn } from "@/lib/utils";
import type { Tool } from "@/types/run";
import { DeltaBadge, type Delta } from "./trend-parts";
import { tr, intlLocale } from "@/i18n/text";

/**
 * Rendimiento: el consumo contra lo que se hizo (src/run/observability.mjs → performanceOf). Cuánto cuesta sacar una
 * tarea, en qué etapa se va el consumo, cuánto es retrabajo, las tareas más caras y cómo rinde cada herramienta y
 * cada rol (errores, tiempo, respaldos). Responde «¿en qué gasto y qué conviene cambiar del equipo?».
 */
type Performance = Observability["summary"]["performance"];
type PerfRow = Performance["byTool"][number];
type TaskRow = Performance["tasks"][number];
type Headline = NonNullable<Observability["current"]>;
type Cmp = (pick: (h: Headline) => number | null, opts?: { better?: "up" | "down"; points?: boolean }) => Delta | null;

const compact = (n: number) => new Intl.NumberFormat(intlLocale(), { notation: "compact", maximumFractionDigits: n < 1e4 ? 0 : 1 }).format(n);
const pct = (n: number) => `${Math.round(n * 100)}%`;
const duration = (ms: number | null) => {
  if (ms === null) return "—";
  const m = Math.round(ms / 60000);
  if (m < 1) return `${Math.max(1, Math.round(ms / 1000))} s`;
  return m < 60 ? tr("{m} min", { m }) : tr("{v1} h {v2} min", { v1: Math.floor(m / 60), v2: m % 60 });
};

const STAGE: Record<string, { label: string; color: string; hint: string }> = {
  plan: { label: tr("Planificación"), color: "bg-accent", hint: tr("pasos sin tarea antes de la primera tarea (análisis, arquitectura, plan)") },
  tarea: { label: tr("Tareas"), color: "bg-ok", hint: tr("el trabajo de cada tarea: hacer, probar, revisar") },
  cierre: { label: tr("Cierre y entrega"), color: "bg-warn", hint: tr("pasos sin tarea después de las tareas (documentar, publicar, el PR)") },
  general: { label: tr("Sesiones sin tareas"), color: "bg-line-strong", hint: tr("sesiones de un solo pedido, sin tablero de tareas") },
};

export function PerformanceSection({ perf, cmp }: { perf: Performance; cmp: Cmp }) {
  if (!perf.steps) return null;
  const reworkWarn = perf.rework.share >= 0.25;
  return (
    <section className="flex flex-col gap-4" aria-label={tr("Rendimiento")}>
      <Box title={tr("Rendimiento")} hint={tr("lo que cuesta el trabajo terminado y en qué se va el consumo")}>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Figure label={tr("Tareas terminadas")} delta={cmp((h) => h.tasksDone, { better: "up" })} value={String(perf.tasksDone)} hint={tr("de {length} con consumo en el período", { length: perf.tasks.length })} />
          <Figure
            label={tr("Por tarea terminada")}
            delta={cmp((h) => h.tokensPerDone, { better: "down" })}
            value={perf.perDone.tokens === null ? "—" : compact(perf.perDone.tokens)}
            hint={perf.perDone.tokens === null ? tr("todavía no terminó ninguna") : tr("tokens · {durationMs} de IA · {v2} pasos", { durationMs: duration(perf.perDone.durationMs), v2: new Intl.NumberFormat(intlLocale(), { maximumFractionDigits: 1 }).format(perf.perDone.steps ?? 0) })}
          />
          <Figure
            label={tr("Retrabajo")}
            delta={cmp((h) => h.reworkShare, { better: "down", points: true })}
            value={pct(perf.rework.share)}
            hint={tr("{tokens} tokens en {steps} pasos que repitieron un rol", { tokens: compact(perf.rework.tokens), steps: perf.rework.steps })}
            tone={reworkWarn ? "warn" : undefined}
          />
          <Figure label={tr("Pasos de agentes")} value={String(perf.steps)} hint={tr("{v1} hechos por una herramienta de respaldo", { v1: perf.byTool.reduce((a, g) => a + g.fallback, 0) })} />
        </div>

        {/* En qué etapa se va el consumo */}
        <div className="mt-4">
          <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-ink-faint">{tr("Consumo por etapa")}</p>
          <div className="flex h-3 overflow-hidden rounded-full bg-surface-sunk" role="img" aria-label={perf.byStage.map((g) => `${STAGE[g.key]?.label ?? g.key} ${pct(g.share)}`).join(", ")}>
            {perf.byStage.map((g) => (
              <span key={g.key} className={cn("h-full", STAGE[g.key]?.color ?? "bg-line-strong")} style={{ width: `${g.share * 100}%` }} title={`${STAGE[g.key]?.label ?? g.key}: ${pct(g.share)}`} />
            ))}
          </div>
          <ul className="mt-2 grid gap-x-4 gap-y-1 text-meta sm:grid-cols-2 xl:grid-cols-4">
            {perf.byStage.map((g) => (
              <li key={g.key} className="flex min-w-0 items-center gap-2" title={STAGE[g.key]?.hint}>
                <span className={cn("size-2.5 shrink-0 rounded-sm", STAGE[g.key]?.color ?? "bg-line-strong")} aria-hidden />
                <span className="truncate text-ink">{STAGE[g.key]?.label ?? g.key}</span>
                <span className="ml-auto shrink-0 tabular-nums text-ink-muted">
                  {pct(g.share)} · {compact(g.tokens)} · {g.steps} {tr("pasos")}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="mt-3 text-meta text-ink-faint">
          {tr("Retrabajo: un rol que vuelve a trabajar en la misma tarea (corregir después de una devolución, revisar de nuevo, reintentar o pasar a un respaldo).")}
          {reworkWarn ? " " + tr("Más de un cuarto del consumo: mirá en las tareas más caras qué se repite (verificaciones que fallan, devoluciones del revisor).") : ""}
        </p>
      </Box>

      <TasksTable tasks={perf.tasks} />

      <section className="grid gap-4 xl:grid-cols-2">
        <PerfTable title={tr("Rendimiento por herramienta")} rows={perf.byTool} label={(k) => TOOL_LABEL[k as Tool] ?? k} icon />
        <PerfTable title={tr("Rendimiento por rol")} rows={perf.byRole} label={(k) => k} />
      </section>
    </section>
  );
}

/** Las tareas que más consumieron, con sus pasos y cuántos fueron retrabajo. */
function TasksTable({ tasks }: { tasks: TaskRow[] }) {
  const { rows, pager } = usePaged(tasks, 8);
  if (!tasks.length) return null;
  const max = Math.max(...tasks.map((t) => t.tokens), 1);
  return (
    <Box title={tr("Tareas más caras")} hint={tr("cuánto costó cada tarea y cuánto de eso fue repetir")}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-meta">
          <thead>
            <tr className="border-b border-line text-left text-[11px] uppercase tracking-wide text-ink-faint">
              <th className="py-1.5 pr-2 font-medium">{tr("Tarea")}</th>
              <th className="px-2 py-1.5 text-right font-medium">{tr("Pasos")}</th>
              <th className="px-2 py-1.5 text-right font-medium">{tr("Retrabajo")}</th>
              <th className="px-2 py-1.5 text-right font-medium">{tr("Tiempo IA")}</th>
              <th className="px-2 py-1.5 font-medium">{tr("Tokens")}</th>
              <th className="py-1.5 pl-2 font-medium">{tr("Estado")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr key={`${t.run}|${t.task}`} className="border-b border-line last:border-b-0">
                <td className="max-w-[340px] py-1.5 pr-2">
                  <span className="block truncate text-ink" title={t.title ?? t.task}>
                    <span className="font-mono text-[11px] text-ink-faint">{t.task}</span> {t.title ?? ""}
                  </span>
                  <span className="flex items-center gap-1.5 text-[11px] text-ink-faint">
                    {t.tools.map((tool) => (
                      <ToolIcon key={tool} tool={tool as Tool} size={11} />
                    ))}
                    <Link href={`/sessions/${t.run}`} className="truncate text-accent hover:underline" title={t.runLabel}>
                      {t.runLabel}
                    </Link>
                  </span>
                </td>
                <td className="px-2 py-1.5 text-right tabular-nums text-ink-muted">
                  {t.steps}
                  {t.failed ? <span className="text-danger"> · {t.failed} {tr("con error")}</span> : null}
                </td>
                <td className={cn("px-2 py-1.5 text-right tabular-nums", t.steps && t.reworkSteps / t.steps >= 0.5 ? "text-warn" : "text-ink-muted")}>
                  {t.reworkSteps ? tr("{reworkSteps} pasos", { reworkSteps: t.reworkSteps }) : "—"}
                </td>
                <td className="px-2 py-1.5 text-right tabular-nums text-ink-muted">{duration(t.durationMs)}</td>
                <td className="px-2 py-1.5">
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 w-20 overflow-hidden rounded-full bg-surface-sunk">
                      <div className="h-full rounded-full bg-accent" style={{ width: `${(t.tokens / max) * 100}%` }} />
                    </div>
                    <span className="tabular-nums text-ink-muted">{compact(t.tokens)}</span>
                  </div>
                </td>
                <td className="py-1.5 pl-2 text-ink-muted">{t.done ? <span className="text-ok">{tr("terminada")}</span> : tr("en curso o sin terminar")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager {...pager} label={tr("Páginas de tareas")} className="mt-3 border-t border-line pt-3" />
    </Box>
  );
}

/** Errores, tiempo por paso, respaldos y retrabajo de cada herramienta o rol. */
function PerfTable({ title, rows: all, label, icon }: { title: string; rows: PerfRow[]; label: (k: string) => string; icon?: boolean }) {
  const { rows, pager } = usePaged(all, 8);
  return (
    <Box title={title} hint={tr("de los pasos de las sesiones")}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-meta">
          <thead>
            <tr className="border-b border-line text-left text-[11px] uppercase tracking-wide text-ink-faint">
              <th className="py-1.5 pr-2 font-medium">{icon ? tr("Herramienta") : tr("Rol")}</th>
              <th className="px-2 py-1.5 text-right font-medium">{tr("Pasos")}</th>
              <th className="px-2 py-1.5 text-right font-medium" title={tr("pasos que terminaron con error")}>
                {tr("Errores")}
              </th>
              <th className="px-2 py-1.5 text-right font-medium" title={tr("tiempo promedio de un paso")}>
                {tr("Por paso")}
              </th>
              <th className="px-2 py-1.5 text-right font-medium" title={icon ? tr("pasos que hizo como respaldo de otra herramienta") : tr("pasos que hizo una herramienta de respaldo")}>
                {tr("Respaldo")}
              </th>
              <th className="px-2 py-1.5 text-right font-medium" title={tr("pasos que repitieron el rol en la misma tarea")}>
                {tr("Retrabajo")}
              </th>
              <th className="py-1.5 pl-2 text-right font-medium" title={tr("tokens promedio por paso")}>
                {tr("Tokens/paso")}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((g) => (
              <tr key={g.key} className="border-b border-line last:border-b-0">
                <td className="max-w-[200px] truncate py-1.5 pr-2 text-ink" title={label(g.key)}>
                  <span className="inline-flex items-center gap-1.5">
                    {icon ? <ToolIcon tool={g.key as Tool} size={13} /> : null}
                    {label(g.key)}
                  </span>
                </td>
                <td className="px-2 py-1.5 text-right tabular-nums text-ink-muted">{g.steps}</td>
                <td className={cn("px-2 py-1.5 text-right tabular-nums", g.errorRate >= 0.2 ? "font-semibold text-danger" : g.errorRate >= 0.05 ? "text-warn" : "text-ink-muted")}>
                  {g.failed ? `${pct(g.errorRate)} (${g.failed})` : "—"}
                </td>
                <td className="px-2 py-1.5 text-right tabular-nums text-ink-muted">{duration(g.avgMs)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums text-ink-muted">{g.fallback || "—"}</td>
                <td className={cn("px-2 py-1.5 text-right tabular-nums", g.steps && g.rework / g.steps >= 0.4 ? "text-warn" : "text-ink-muted")}>{g.rework || "—"}</td>
                <td className="py-1.5 pl-2 text-right tabular-nums text-ink-muted">{g.tokensPerStep === null ? tr("sin dato") : compact(g.tokensPerStep)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager {...pager} label={tr("Páginas de {v1}", { v1: title.toLowerCase() })} className="mt-3 border-t border-line pt-3" />
    </Box>
  );
}

function Box({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-container border border-line bg-panel p-4">
      <div className="mb-3 flex flex-wrap items-baseline gap-2">
        <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
        {hint ? <span className="text-meta text-ink-faint">{hint}</span> : null}
      </div>
      {children}
    </section>
  );
}

function Figure({ label, value, hint, tone, delta: d = null }: { label: string; value: string; hint: string; tone?: "warn"; delta?: Delta | null }) {
  return (
    <div className={cn("min-w-0 rounded border p-3", tone === "warn" ? "border-warn/60" : "border-line")}>
      <p className="flex items-center gap-2 text-[11px] uppercase tracking-wide text-ink-faint">
        {label}
        <span className="ml-auto normal-case tracking-normal">
          <DeltaBadge d={d} />
        </span>
      </p>
      <p className={cn("text-[20px] font-semibold tabular-nums", tone === "warn" ? "text-warn" : "text-ink")}>{value}</p>
      <p className="truncate text-[11px] text-ink-faint" title={hint}>
        {hint}
      </p>
    </div>
  );
}
