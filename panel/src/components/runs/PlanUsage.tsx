"use client";

import { useQuery } from "@tanstack/react-query";
import { Gauge } from "lucide-react";
import { toolName } from "@/lib/tools";
import { cn } from "@/lib/utils";
import type { Tool } from "@/types/run";
import { ToolIcon } from "./ToolIcon";
import { useCada } from "@/lib/live/live";
import { tr, intlLocale } from "@/i18n/text";

/** Al ritmo actual, cuándo se termina la ventana (src/run/usage.mjs → projectWindow). */
type Projection = { exhaustAt: number | null; beforeReset: boolean; perHour: number; basis: "reciente" | "ventana"; soon: boolean } | null;
type Window = { usedPercent: number | null; resetsAt: number | null; projection?: Projection; renewed?: boolean };
type Usage = Record<string, { plan: string | null; at: string; windows: Record<string, Window>; monthCredits: number | null; monthProjection?: number | null }>;
type Limits = { exhausted: Record<string, { until: number; message: string }>; usage: Usage; installed?: string[] };

const WINDOW: Record<string, string> = { five_hour: tr("5 horas"), seven_day: tr("Semana") };
/** Las que informan cuánto les queda del plan (las demás no lo dicen: se muestra que no informan). */
const REPORTS = ["claude-code", "codex", "kiro"];
/** Primero las que informan su uso, después el resto en el orden del catálogo. */
const rank = (t: string) => (REPORTS.includes(t) ? REPORTS.indexOf(t) : REPORTS.length);

const decimal = (n: number) => new Intl.NumberFormat(intlLocale(), { maximumFractionDigits: 1 }).format(n);
const when = (ms: number) => new Date(ms).toLocaleString(intlLocale(), { weekday: "short", hourCycle: "h23", hour: "2-digit", minute: "2-digit" });

/**
 * Cuánto queda de cada plan, según lo que informó cada herramienta en su último paso. Muestra todas las herramientas
 * instaladas en esta PC (no solo las del equipo): una que se instala aparece y una que se desinstala desaparece.
 */
export function PlanUsage() {
  // Con los avisos de cambios conectados, preguntar es solo el respaldo (ver lib/live/live.tsx)
  const cada = useCada();
  const q = useQuery({
    queryKey: ["tool-limits"],
    queryFn: async (): Promise<Limits> => (await fetch("/api/tools/limits")).json(),
    refetchInterval: cada(60_000),
  });
  if (!q.data) return null;
  // Ollama es local: no tiene plan
  const tools = (q.data.installed ?? []).filter((t) => t !== "ollama").sort((a, b) => rank(a) - rank(b));
  if (!tools.length) return null;
  const usage = q.data.usage ?? {};
  const low = tools.filter((t) => Object.values(usage[t]?.windows ?? {}).some((w) => (w.usedPercent ?? 0) >= 80));
  // Las que, al ritmo actual, se terminan antes de renovarse (y ya no están agotadas)
  const ending = tools.filter((t) => !q.data.exhausted[t] && !low.includes(t) && Object.values(usage[t]?.windows ?? {}).some((w) => w.projection?.beforeReset && w.projection.exhaustAt));

  return (
    <section className="rounded-container border border-line bg-panel p-4">
      <div className="flex items-center gap-2">
        <Gauge size={16} className="text-ink-muted" aria-hidden />
        <h2 className="text-[15px] font-semibold text-ink">{tr("Uso de los planes")}</h2>
        <span className="text-meta text-ink-faint">{tr("de las herramientas instaladas, según lo que informó cada una en su último paso")}</span>
      </div>
      {low.length ? (
        <p className="mt-2 rounded border border-warn bg-warn-tint px-3 py-2 text-meta text-warn">
          {tr("A {tools} le queda poco: si se agota a mitad de la sesión, esos roles siguen en su respaldo.", { tools: low.map((t) => toolName(t)).join(` ${tr("y")} `) })}
        </p>
      ) : null}
      {ending.length ? (
        <p className="mt-2 rounded border border-warn bg-warn-tint px-3 py-2 text-meta text-warn">
          {tr("Al ritmo actual,")} {ending.map((t) => toolName(t)).join(" y ")} {tr("se queda sin uso antes de que se renueve: mirá a qué hora abajo.")}
        </p>
      ) : null}
      <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {tools.map((tool) => {
          const u = usage[tool];
          const windows = Object.entries(u?.windows ?? {}).filter(([, w]) => w.usedPercent !== null);
          const busy = q.data.exhausted[tool];
          return (
            <div key={tool} className="rounded border border-line p-3">
              <div className="flex items-center gap-2">
                <ToolIcon tool={tool as Tool} size={14} />
                <span className="text-ui font-medium text-ink">{toolName(tool)}</span>
                {u?.plan ? <span className="rounded bg-neutral-tint px-1.5 py-0.5 text-[11px] text-ink-muted">{tr("plan")} {u.plan}</span> : null}
              </div>
              {busy ? <p className="mt-1.5 text-meta text-danger">{tr("Sin uso hasta")} {when(busy.until)}</p> : null}
              {windows.map(([name, w]) => {
                const v = w.usedPercent ?? 0;
                return (
                  <div key={name} className="mt-2">
                    <div className="flex justify-between text-[11px] text-ink-muted">
                      <span>{WINDOW[name] ?? name}</span>
                      <span>
                        {v}{tr("% usado")}{w.resetsAt ? " " + tr("· se renueva {resetsAt}", { resetsAt: when(w.resetsAt) }) : ""}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded bg-surface-sunk" role="img" aria-label={`${WINDOW[name] ?? name}: ${v}% usado`}>
                      <div className={cn("h-full", v >= 90 ? "bg-danger" : v >= 80 ? "bg-warn" : "bg-accent")} style={{ width: `${Math.min(100, v)}%` }} />
                    </div>
                    <ProjectionLine p={w.projection ?? null} />
                  </div>
                );
              })}
              <RenewedNote tool={tool} at={u?.at ?? null} windows={u?.windows ?? {}} />
              {u?.monthCredits ? (
                <p className="mt-2 text-[11px] text-ink-muted">
                  {tr("Créditos usados este mes (según opensoma):")} {decimal(u.monthCredits)}
                  {u.monthProjection ? " " + tr("· a este ritmo, ~{monthProjection} a fin de mes", { monthProjection: decimal(u.monthProjection) }) : ""}
                </p>
              ) : null}
              {!windows.length && !u?.monthCredits && !busy && !Object.values(u?.windows ?? {}).some((w) => w.renewed) ? (
                <p className="mt-1.5 text-[11px] text-ink-faint">
                  {REPORTS.includes(tool)
                    ? tr("Todavía sin datos: se completa con el primer paso de esta herramienta.")
                    : tr("{tool} no informa su uso: si se agota, opensoma lo detecta en el paso y sigue con el respaldo.", { tool: toolName(tool) })}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/**
 * Al ritmo actual: a qué hora se termina (si es antes de renovarse) o que alcanza. Es una estimación con el ritmo de
 * las últimas sesiones; si se deja de trabajar, no se termina.
 */
function ProjectionLine({ p }: { p: Projection }) {
  if (!p) return null;
  if (!p.exhaustAt || !p.beforeReset)
    return <p className="mt-1 text-[11px] text-ink-faint">{tr("Al ritmo actual (")}{decimal(p.perHour)}{tr("% por hora) alcanza hasta que se renueva.")}</p>;
  return (
    <p className={cn("mt-1 text-[11px]", p.soon ? "font-medium text-danger" : "text-warn")} title={p.basis === "reciente" ? tr("ritmo de la última parte de la ventana") : tr("ritmo promedio desde que empezó la ventana")}>
      {tr("Al ritmo actual (")}{decimal(p.perHour)}{tr("% por hora) se termina")} {when(p.exhaustAt)}{tr(", antes de renovarse.")}
    </p>
  );
}

/**
 * Ventanas que se renovaron sin una lectura nueva: no se sabe cuánto llevan (no es 0%). opensoma lo lee cuando un paso
 * corre con esa herramienta; si la usás por fuera (otra terminal, la web), también consume el plan.
 */
function RenewedNote({ tool, at, windows }: { tool: string; at: string | null; windows: Record<string, Window> }) {
  const renewed = Object.entries(windows).filter(([, w]) => w.renewed).map(([name]) => WINDOW[name] ?? name);
  if (!renewed.length) return null;
  return (
    <p className="mt-2 text-[11px] text-ink-faint">
      {renewed.join(" y ")}{tr(": se renovó y no hay datos nuevos")}{at ? " " + tr("desde {v1}", { v1: new Date(at).toLocaleString(intlLocale(), { day: "numeric", month: "short", hourCycle: "h23", hour: "2-digit", minute: "2-digit" }) }) : ""}{tr(". opensoma lo mide cuando un paso corre con")} {toolName(tool)}{tr("; si la usás por fuera (otra terminal, la web), también consume el plan.")}
    </p>
  );
}
