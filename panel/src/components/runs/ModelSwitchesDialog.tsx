"use client";

import { ArrowRight, Clock, Copy, Hourglass, KeyRound, RotateCcw, TriangleAlert, Zap } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { RunEvent, Tool } from "@/types/run";
import { TOOL_LABEL, ToolBadge } from "./run-parts";
import { Pager, usePaged } from "@/components/ui/pager";
import { tr, intlLocale } from "@/i18n/text";

type Side = { tool: Tool; model: string | null };

/** Un cambio (o una espera) de herramienta/modelo durante la corrida, con su motivo. */
export type ModelSwitch = {
  kind: "limite" | "sesion" | "local" | "colgada" | "lenta" | "consolas" | "error" | "respaldo" | "reintento" | "espera";
  at: string;
  role: string;
  task: string | null;
  from: Side | null;
  /** Con qué siguió el paso (null si se esperó o si todavía no siguió) */
  to: (Side & { step: number; costUsd: number | null; ok: boolean | null }) | null;
  message: string;
  until: string | null;
  tools?: Tool[];
};

const KIND: Record<ModelSwitch["kind"], { label: string; icon: React.ReactNode; cls: string }> = {
  limite: { label: tr("Límite de uso / créditos"), icon: <Zap size={12} aria-hidden />, cls: "border-warn text-warn" },
  sesion: { label: tr("Sesión vencida"), icon: <KeyRound size={12} aria-hidden />, cls: "border-danger text-danger" },
  local: { label: tr("El modelo local no pudo"), icon: <TriangleAlert size={12} aria-hidden />, cls: "border-warn text-warn" },
  colgada: { label: tr("Se colgó: el vigilante la cortó"), icon: <Hourglass size={12} aria-hidden />, cls: "border-warn text-warn" },
  lenta: { label: tr("Tardó demasiado sin terminar"), icon: <Hourglass size={12} aria-hidden />, cls: "border-warn text-warn" },
  consolas: { label: tr("Abría ventanas de consola"), icon: <TriangleAlert size={12} aria-hidden />, cls: "border-danger text-danger" },
  error: { label: tr("La herramienta no pudo"), icon: <TriangleAlert size={12} aria-hidden />, cls: "border-danger text-danger" },
  respaldo: { label: tr("Siguió en el respaldo"), icon: <ArrowRight size={12} aria-hidden />, cls: "border-line-strong text-ink-muted" },
  reintento: { label: tr("Límite momentáneo: esperó y reintentó"), icon: <RotateCcw size={12} aria-hidden />, cls: "border-line-strong text-ink-muted" },
  espera: { label: tr("Todas sin uso: esperó a que se renueve"), icon: <Clock size={12} aria-hidden />, cls: "border-line-strong text-ink-muted" },
};

const clock = (iso: string) => new Date(iso).toLocaleTimeString(intlLocale(), { hourCycle: "h23", hour: "2-digit", minute: "2-digit", second: "2-digit" });
const name = (s: Side) => `${TOOL_LABEL[s.tool] ?? s.tool}${s.model ? ` (${s.model})` : ""}`;

/** Arma la lista de cambios a partir de los eventos de la corrida (motivo → con qué siguió el paso). */
export function modelSwitches(events: RunEvent[]): ModelSwitch[] {
  const finished = new Map<number, Extract<RunEvent, { type: "step_finished" }>>();
  for (const e of events) if (e.type === "step_finished") finished.set(e.step, e);
  const out: ModelSwitch[] = [];
  events.forEach((e, i) => {
    const next = (role: string, task: string | null) => {
      const s = events.slice(i + 1).find((x): x is Extract<RunEvent, { type: "step_started" }> => x.type === "step_started" && x.role === role && (x.task ?? null) === (task ?? null));
      if (!s) return null;
      const f = finished.get(s.step);
      return { tool: s.tool, model: s.model ?? null, step: s.step, costUsd: f?.costUsd ?? null, ok: f ? f.ok : null };
    };
    if (e.type === "tool_limit" || e.type === "tool_no_session") {
      out.push({
        kind: e.type === "tool_limit" ? "limite" : "sesion",
        at: e.at,
        role: e.role,
        task: e.task,
        from: { tool: e.tool, model: e.model ?? null },
        to: e.next ? next(e.role, e.task) : null,
        message: e.message,
        until: e.type === "tool_limit" ? e.until : null,
      });
    } else if (e.type === "tool_idle") {
      out.push({
        kind: "colgada",
        at: e.at,
        role: e.role,
        task: e.task,
        from: { tool: e.tool, model: e.model ?? null },
        to: e.next ? next(e.role, e.task) : null,
        message: tr("{minutes} min sin ninguna actividad: se cortó{v2}", { minutes: e.minutes, v2: e.next ? "" : " y se reintentó" }),
        until: null,
      });
    } else if (e.type === "tool_slow" || e.type === "console_storm") {
      out.push({
        kind: e.type === "tool_slow" ? "lenta" : "consolas",
        at: e.at,
        role: e.role,
        task: e.task,
        from: { tool: e.tool, model: e.type === "tool_slow" ? (e.model ?? null) : null },
        to: e.next ? next(e.role, e.task) : null,
        message: e.type === "tool_slow" ? tr("más de {minutes} min sin terminar: se cortó", { minutes: e.minutes }) : tr("abrió {count} ventana(s) de consola: se cortó", { count: e.count }),
        until: null,
      });
    } else if (e.type === "tool_failed") {
      out.push({ kind: "error", at: e.at, role: e.role, task: e.task, from: { tool: e.tool, model: e.model ?? null }, to: e.next ? next(e.role, e.task) : null, message: e.message, until: null });
    } else if (e.type === "local_escalated") {
      out.push({ kind: "local", at: e.at, role: e.role, task: e.task, from: { tool: "opencode", model: e.model }, to: next(e.role, e.task), message: e.reason, until: null });
    } else if (e.type === "waiting_limit") {
      const retry = e.retry !== undefined;
      out.push({
        kind: retry ? "reintento" : "espera",
        at: e.at,
        role: e.role,
        task: e.task,
        from: retry ? { tool: e.tools[0], model: e.model ?? null } : null,
        to: null,
        message: e.message ?? "",
        until: e.until,
        tools: e.tools,
      });
    }
  });
  // Un paso en respaldo sin un motivo de los de arriba (ej. la herramienta falló): también es un cambio
  const explained = new Set(out.filter((s) => s.to).map((s) => s.to!.step));
  events.forEach((e, i) => {
    if (e.type !== "step_started" || !e.fallback || explained.has(e.step)) return;
    // Solo el primer paso en respaldo de ese rol y tarea (los que siguen ya están cambiados)
    const prev = events.slice(0, i).reverse().find((x): x is Extract<RunEvent, { type: "step_started" }> => x.type === "step_started" && x.role === e.role && (x.task ?? null) === (e.task ?? null));
    if (!prev || prev.fallback) return;
    const failed = events.find((x): x is Extract<RunEvent, { type: "step_finished" }> => x.type === "step_finished" && x.step === prev.step);
    const f = events.find((x): x is Extract<RunEvent, { type: "step_finished" }> => x.type === "step_finished" && x.step === e.step);
    out.push({
      kind: "respaldo",
      at: e.at,
      role: e.role,
      task: e.task,
      from: { tool: prev.tool, model: prev.model ?? null },
      to: { tool: e.tool, model: e.model ?? null, step: e.step, costUsd: f?.costUsd ?? null, ok: f ? f.ok : null },
      message: failed?.error ?? tr("la herramienta del rol no pudo"),
      until: null,
    });
  });
  return out.sort((a, b) => a.at.localeCompare(b.at));
}

/** Resumen para la tarjeta: cambios de herramienta, reintentos y lo que se hizo con las de respaldo. */
export function switchesSummary(events: RunEvent[]) {
  const list = modelSwitches(events);
  const changes = list.filter(
    (s) => s.kind === "limite" || s.kind === "sesion" || s.kind === "local" || s.kind === "respaldo" || ((s.kind === "colgada" || s.kind === "lenta" || s.kind === "consolas" || s.kind === "error") && s.to),
  ).length;
  const waits = list.length - changes;
  // Todos los pasos que hizo una herramienta de respaldo (también los que siguieron después del cambio)
  const steps = events
    .filter((e): e is Extract<RunEvent, { type: "step_started" }> => e.type === "step_started" && Boolean(e.fallback))
    .map((s) => {
      const f = events.find((x): x is Extract<RunEvent, { type: "step_finished" }> => x.type === "step_finished" && x.step === s.step);
      return { step: s.step, at: s.at, role: s.role, task: s.task, tool: s.tool, model: s.model ?? null, ok: f ? f.ok : null, costUsd: f?.costUsd ?? null };
    });
  return { list, changes, waits, fallbackSteps: steps.length, fallbackOk: steps.filter((s) => s.ok).length, steps };
}

/** Texto para pegar en un informe o un mail (evidencia de los cambios). */
function asText(runId: string, list: ModelSwitch[], sum: ReturnType<typeof switchesSummary>) {
  const lines = [
    tr("Cambios de modelo — sesión {runId}", { runId }),
    tr("{changes} cambio(s) de herramienta · {waits} espera(s)/reintento(s) · {fallbackSteps} paso(s) con herramientas de respaldo ({fallbackOk} terminaron bien)", { changes: sum.changes, waits: sum.waits, fallbackSteps: sum.fallbackSteps, fallbackOk: sum.fallbackOk }),
    "",
  ];
  for (const s of list) {
    const where = `${s.role}${s.task ? ` · ${s.task}` : ""}`;
    const what =
      s.kind === "espera"
        ? (s.tools ?? []).map((t) => TOOL_LABEL[t] ?? t).join(", ")
        : `${s.from ? name(s.from) : ""}${s.to ? ` → ${name(s.to)}` : s.kind === "reintento" ? " " + tr("→ reintenta la misma") : ""}`;
    lines.push(tr("- {at} · {where} · {label}: {what}{v5}", { at: clock(s.at), where, label: KIND[s.kind].label, what, v5: s.until ? ` · disponible de nuevo ${clock(s.until)}` : "" }));
    if (s.message) lines.push(`  Mensaje: ${s.message.slice(0, 240)}`);
  }
  if (sum.steps.length) {
    lines.push("", tr("Pasos hechos con herramientas de respaldo:"));
    for (const p of sum.steps) {
      const done = p.ok === null ? " " + tr("· en curso") : p.ok ? " " + tr("· terminó bien") : " " + tr("· falló");
      lines.push(tr("- paso {step} · {at} · {role}{v4} · {p}{done}", { step: p.step, at: clock(p.at), role: p.role, v4: p.task ? ` · ${p.task}` : "", p: name(p), done }));
    }
  }
  return lines.join("\n");
}

/** Pantalla con los cambios de herramienta/modelo de la corrida (por límites de uso, créditos o sesión). */
export function ModelSwitchesDialog({ runId, events, open, onOpenChange }: { runId: string; events: RunEvent[]; open: boolean; onOpenChange: (open: boolean) => void }) {
  const sum = switchesSummary(events);
  // Una sesión larga puede tener muchos cambios y pasos en respaldo: de a páginas, para que el diálogo no sea eterno
  const changes = usePaged(sum.list, 10);
  const steps = usePaged(sum.steps, 10);
  const { list } = sum;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] max-w-3xl overflow-y-auto border border-line bg-popover shadow-float sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="text-[15px] font-medium text-ink">{tr("Cambios de modelo")}</DialogTitle>
          <DialogDescription className="text-ui text-ink-muted">
            {tr("Cuando una herramienta se quedó sin uso, sin créditos o sin sesión, el paso siguió con la de respaldo del rol (o esperó y reintentó).")}
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label={tr("Cambios de herramienta")} value={String(sum.changes)} />
          <Stat label={tr("Esperas y reintentos")} value={String(sum.waits)} />
          <Stat label={tr("Pasos en respaldo")} value={String(sum.fallbackSteps)} />
          <Stat label={tr("Terminaron bien en respaldo")} value={`${sum.fallbackOk}/${sum.fallbackSteps}`} />
        </div>

        {list.length === 0 ? (
          <p className="text-ui text-ink-muted">{tr("En esta sesión cada rol trabajó con su herramienta: no hubo cambios.")}</p>
        ) : (
          <ol className="flex flex-col gap-2">
            {changes.rows.map((s, i) => (
              <li key={i} className="rounded border border-line p-3">
                <div className="flex flex-wrap items-center gap-2 text-meta">
                  <span className="font-mono text-[11px] text-ink-faint">{clock(s.at)}</span>
                  <span className="font-semibold text-ink">{s.role}</span>
                  {s.task ? <span className="rounded bg-neutral-tint px-1.5 py-0.5 font-mono text-[11px] text-ink-muted">{s.task}</span> : null}
                  <span className={`ml-auto inline-flex items-center gap-1 rounded-full border px-2 ${KIND[s.kind].cls}`}>
                    {KIND[s.kind].icon}
                    {KIND[s.kind].label}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {s.kind === "espera" ? (
                    (s.tools ?? []).map((t) => <ToolBadge key={t} tool={t} />)
                  ) : (
                    <>
                      {s.from ? <ToolBadge tool={s.from.tool} model={s.from.model} /> : null}
                      <ArrowRight size={14} className="text-ink-faint" aria-label={tr("siguió con")} />
                      {s.to ? (
                        <>
                          <ToolBadge tool={s.to.tool} model={s.to.model} />
                          <span className="text-meta text-ink-faint">
                            {tr("paso")} {s.to.step}
                            {s.to.ok === null ? " " + tr("· en curso") : s.to.ok ? " " + tr("· terminó bien") : " " + tr("· falló")}
                          </span>
                        </>
                      ) : (
                        <span className="text-meta text-ink-muted">{s.kind === "reintento" ? tr("reintenta la misma") : tr("sin respaldo disponible: espera")}</span>
                      )}
                    </>
                  )}
                </div>
                {s.until ? <p className="mt-1 text-meta text-ink-muted">{tr("Disponible de nuevo a las")} {clock(s.until)}</p> : null}
                {s.message ? <p className="mt-1 break-words font-mono text-[11px] text-ink-faint">{s.message.slice(0, 400)}</p> : null}
              </li>
            ))}
          </ol>
        )}
        {list.length ? <Pager {...changes.pager} label={tr("Páginas de cambios de herramienta")} className="border-t border-line pt-2" /> : null}

        {sum.steps.length ? (
          <section aria-label={tr("Pasos en respaldo")}>
            <h3 className="text-ui font-medium text-ink">{tr("Pasos hechos con herramientas de respaldo")}</h3>
            <p className="text-meta text-ink-muted">{tr("Incluye los que siguieron después del cambio, mientras la herramienta del rol seguía sin uso.")}</p>
            <table className="mt-2 w-full text-meta">
              <tbody>
                {steps.rows.map((p) => (
                  <tr key={p.step} className="border-t border-line">
                    <td className="py-1.5 pr-2 font-mono text-[11px] text-ink-faint">{tr("paso")} {p.step}</td>
                    <td className="py-1.5 pr-2 font-mono text-[11px] text-ink-faint">{clock(p.at)}</td>
                    <td className="py-1.5 pr-2 font-semibold text-ink">{p.role}</td>
                    <td className="py-1.5 pr-2 font-mono text-[11px] text-ink-muted">{p.task ?? ""}</td>
                    <td className="py-1.5 pr-2">
                      <ToolBadge tool={p.tool} model={p.model} />
                    </td>
                    <td className="py-1.5 pr-2 text-ink-muted">{p.ok === null ? tr("en curso") : p.ok ? tr("terminó bien") : tr("falló")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pager {...steps.pager} label={tr("Páginas de pasos en respaldo")} className="mt-2 border-t border-line pt-2" />
          </section>
        ) : null}

        <div className="flex justify-end">
          <Button
            variant="secondary"
            size="sm"
            onClick={async () => {
              await navigator.clipboard.writeText(asText(runId, list, sum));
              toast.success(tr("Copiado: pegalo en un informe o un mail"));
            }}
          >
            <Copy aria-hidden /> {tr("Copiar como texto")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded border border-line bg-surface-sunk px-3 py-2">
      <div className="text-meta text-ink-muted">{label}</div>
      <div className="text-[18px] font-semibold tabular-nums text-ink">{value}</div>
    </div>
  );
}
