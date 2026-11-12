"use client";

import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Observability } from "@/lib/fs/observability-fs";
import type { Tool } from "@/types/run";
import { ToolBadge } from "./run-parts";
import { Pager, usePaged } from "@/components/ui/pager";
import { tr, intlLocale } from "@/i18n/text";

/**
 * Consumo de IA de una sesión, en lo que informa cada herramienta: tokens (entrada, caché, salida) y créditos (Kiro,
 * Copilot). Sin dólares: con los planes no hay costo por uso y la mayoría de las herramientas no lo informa.
 */

type Call = Observability["calls"][number];
type Credit = { unit: string; amount: number };

const compact = (n: number) => new Intl.NumberFormat(intlLocale(), { notation: "compact", maximumFractionDigits: n < 1e4 ? 0 : 1 }).format(n);
const amount = (n: number) => new Intl.NumberFormat(intlLocale(), { maximumFractionDigits: n < 10 ? 2 : 0 }).format(n);

async function fetchConsumption(runId: string): Promise<Observability> {
  const res = await fetch(`/api/observability?sesiones=${encodeURIComponent(runId)}`);
  if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.message ?? tr("No se pudo leer el consumo"));
  return res.json();
}

/** Lo que consumió la sesión (para la tarjeta y el detalle). Se actualiza mientras trabaja. */
export function useRunConsumption(runId: string, live: boolean) {
  return useQuery({ queryKey: ["consumo-sesion", runId], queryFn: () => fetchConsumption(runId), refetchInterval: live ? 15_000 : false, staleTime: 10_000 });
}

/** "12,3 M tokens" o, si nadie informó tokens, los créditos. */
export function consumptionHeadline(d: Observability | undefined) {
  if (!d) return { value: "…", hint: tr("leyendo lo que informó cada herramienta") };
  const s = d.summary;
  const credits = (s.credits as Credit[]).filter((c) => c.amount > 0);
  const creditText = credits.map((c) => `${amount(c.amount)} ${c.unit}`).join(" · ");
  if (s.tokens.total) return { value: `${compact(s.tokens.total)} tokens`, hint: creditText ? tr("+ {creditText} · ver detalle", { creditText }) : `${s.calls} llamada(s) · ver detalle` };
  if (creditText) return { value: creditText, hint: tr("ver detalle") };
  return { value: "—", hint: s.calls ? tr("las herramientas no informaron tokens") : tr("todavía sin consumo") };
}

type Row = { role: string; tool: Tool; model: string; calls: number; input: number; cache: number; output: number; total: number; withTokens: number; credits: Map<string, number> };

function rowsOf(calls: Call[]): Row[] {
  const rows = new Map<string, Row>();
  for (const c of calls) {
    const role = c.role ?? (c.source === "despacho" ? "despachador" : "—");
    const model = c.model ?? (c.tool === "cursor" ? "auto" : tr("no lo informa"));
    const key = `${role}|${c.tool}|${model}`;
    const r = rows.get(key) ?? { role, tool: c.tool as Tool, model, calls: 0, input: 0, cache: 0, output: 0, total: 0, withTokens: 0, credits: new Map() };
    r.calls += 1;
    r.input += c.tokens.input;
    r.cache += c.tokens.cacheRead + c.tokens.cacheWrite;
    r.output += c.tokens.output + c.tokens.reasoning;
    r.total += c.tokens.total;
    if (c.hasTokens) r.withTokens += 1;
    for (const cr of c.credits as Credit[]) r.credits.set(cr.unit, (r.credits.get(cr.unit) ?? 0) + cr.amount);
    rows.set(key, r);
  }
  return [...rows.values()].sort((a, b) => b.total - a.total || b.calls - a.calls);
}

export function ConsumptionDialog({ runId, open, onOpenChange }: { runId: string; open: boolean; onOpenChange: (o: boolean) => void }) {
  const q = useRunConsumption(runId, false);
  const d = q.data;
  const all = d ? rowsOf(d.calls) : [];
  // Por agente, herramienta y modelo: en una sesión grande son muchas filas, van de a páginas
  const { rows, pager } = usePaged(all, 10);
  const credits = ((d?.summary.credits ?? []) as Credit[]).filter((c) => c.amount > 0);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl border border-line bg-popover shadow-float sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="text-[15px] font-medium text-ink">{tr("Consumo de la sesión")}</DialogTitle>
          <DialogDescription className="text-ui text-ink-muted">
            {tr("Tokens y créditos que informó cada herramienta, por agente y modelo. Con los planes no hay costo por uso: se consume el cupo del plan (lo ves en Uso de los planes).")}
          </DialogDescription>
        </DialogHeader>
        {q.isLoading ? (
          <p className="flex items-center gap-2 text-ui text-ink-muted">
            <Loader2 size={14} className="animate-spin" aria-hidden /> {tr("Leyendo el consumo…")}
          </p>
        ) : q.isError ? (
          <p className="text-ui text-danger">{String(q.error)}</p>
        ) : d ? (
          <div className="flex max-h-[65vh] flex-col gap-3 overflow-y-auto">
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-ui text-ink">
              <span>
                <span className="font-semibold tabular-nums">{compact(d.summary.tokens.total)}</span> {tr("tokens")}
              </span>
              <span className="text-ink-muted">
                {compact(d.summary.tokens.input)} {tr("entrada ·")} {compact(d.summary.tokens.cacheRead + d.summary.tokens.cacheWrite)} {tr("caché ·")}{" "}
                {compact(d.summary.tokens.output)} {tr("salida")}
              </span>
              {credits.map((c) => (
                <span key={c.unit}>
                  <span className="font-semibold tabular-nums">{amount(c.amount)}</span> {c.unit}
                </span>
              ))}
              <span className="text-ink-muted">{d.summary.calls} {tr("llamada(s)")}</span>
            </div>
            {all.length ? (
              <>
              <table className="w-full min-w-[720px] text-meta">
                <thead>
                  <tr className="border-b border-line text-left text-[11px] uppercase tracking-wide text-ink-faint">
                    <th className="py-1.5 pr-2 font-medium">{tr("Agente")}</th>
                    <th className="px-2 py-1.5 font-medium">{tr("Herramienta · modelo")}</th>
                    <th className="px-2 py-1.5 text-right font-medium">{tr("Llamadas")}</th>
                    <th className="px-2 py-1.5 text-right font-medium">{tr("Entrada")}</th>
                    <th className="px-2 py-1.5 text-right font-medium">{tr("Caché")}</th>
                    <th className="px-2 py-1.5 text-right font-medium">{tr("Salida")}</th>
                    <th className="px-2 py-1.5 text-right font-medium">{tr("Total")}</th>
                    <th className="py-1.5 pl-2 font-medium">{tr("Créditos")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={`${r.role}|${r.tool}|${r.model}`} className="border-b border-line last:border-b-0">
                      <td className="py-1.5 pr-2 font-medium text-ink">{r.role}</td>
                      <td className="px-2 py-1.5">
                        <ToolBadge tool={r.tool} model={r.model} />
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums text-ink-muted">{r.calls}</td>
                      {r.withTokens ? (
                        <>
                          <td className="px-2 py-1.5 text-right tabular-nums text-ink-muted">{compact(r.input)}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums text-ink-muted">{compact(r.cache)}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums text-ink-muted">{compact(r.output)}</td>
                          <td className="px-2 py-1.5 text-right font-medium tabular-nums text-ink">{compact(r.total)}</td>
                        </>
                      ) : (
                        <td colSpan={4} className="px-2 py-1.5 text-right text-ink-faint">
                          {tr("no informa tokens")}
                        </td>
                      )}
                      <td className="py-1.5 pl-2 text-ink-muted">
                        {[...r.credits.entries()].filter(([, v]) => v > 0).map(([u, v]) => `${amount(v)} ${u}`).join(" · ") || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <Pager {...pager} label={tr("Páginas del consumo por agente")} className="mt-2 border-t border-line pt-2" />
              </>
            ) : (
              <p className="text-ui text-ink-muted">{tr("Todavía no hay consumo registrado en esta sesión.")}</p>
            )}
            <p className="text-meta text-ink-faint">
              {tr("Salida incluye el razonamiento. Codex no dice qué modelo usó y Cursor en modo auto tampoco. Más detalle (por día, por herramienta, cada llamada) en Observabilidad.")}
            </p>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
