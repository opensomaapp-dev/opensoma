"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Gauge, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Pager, usePaged } from "@/components/ui/pager";
import type { BoardCosts } from "@/lib/fs/shared-board-fs";
import { announceFloorNews } from "@/lib/floor-news";
import { toolInfo } from "@/lib/tools";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n/text";
import { call, capFromText, capToText, tok, usd } from "./SharedBoard";

/**
 * **Consumo del proyecto**, sumando lo que usaron las sesiones de todas las PCs en los frentes del tablero: el total,
 * por PC (con su tope), por frente (con el suyo) y por herramienta. Sale del tablero compartido: cada sesión lanzada
 * desde un frente informa lo que usó, así que no hace falta que las otras PCs estén prendidas para verlo.
 *
 * **Se mide en tokens**, que es lo que informa casi toda herramienta. El costo en dólares lo informan pocas (Claude
 * Code): solo, dejaba en cero a un frente hecho entero con las demás, y un tope en dólares no las frenaba. Los dólares
 * se muestran al lado, chicos, donde alguna herramienta los informó. Las que no informan tokens (Kiro) se dicen.
 *
 * El tope de una PC se pone acá; el de un frente, al editarlo en el tablero. Los dos, en millones de tokens. Un tope
 * alcanzado no deja lanzar más sesiones para ese frente (o desde esa PC) y frena la que está corriendo antes de su
 * paso siguiente. Un tope en dólares puesto antes sigue valiendo.
 *
 * Etapa 7 de «un proyecto, varias oficinas» (docs/es/arquitectura/18-propuesta-varias-oficinas.md).
 */
const card = "rounded-container border border-line bg-panel";

type Row = { usd: number; tokens?: number; budgetUsd: number | null; budgetTokens?: number | null };

/** Lo usado contra su tope: en tokens; si solo hay un tope en dólares de antes, en dólares. */
function Spent({ row, over }: { row: Row; over: boolean }) {
  const tokens = row.tokens ?? 0;
  const text = row.budgetTokens
    ? tr("{spent} de {cap} tokens", { spent: tok(tokens), cap: tok(row.budgetTokens) })
    : tokens || !row.usd
      ? tr("{spent} tokens", { spent: tok(tokens) })
      : null;
  const money = row.budgetUsd ? tr("{spent} de {cap}", { spent: usd(row.usd), cap: usd(row.budgetUsd) }) : row.usd ? usd(row.usd) : null;
  return (
    <span className={cn("flex items-baseline gap-2 tabular-nums", over ? "font-medium text-danger" : "text-ink-muted")}>
      {text ? <span>{text}</span> : null}
      {money ? <span className={cn("text-meta", text && !over ? "text-ink-faint" : "")}>{money}</span> : null}
    </span>
  );
}

export function Costs({ floors = [] }: { /** los nombres de las otras PCs de la cuenta (para ponerles tope antes de que gasten) */ floors?: string[] }) {
  const queryClient = useQueryClient();
  // La misma consulta que el tablero: no pregunta de más
  const board = useQuery({ queryKey: ["pisos", "tablero"], queryFn: () => call(), refetchInterval: 30_000 });
  const [editing, setEditing] = useState<{ floor: string; value: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const data = board.data;
  const costs: BoardCosts = data?.costs ?? { usd: 0, tokens: 0, fronts: [], offices: [], tools: [] };
  const frontsPaged = usePaged(costs.fronts, 8);
  if (!data?.shared || !data.tasks.length) return null;

  // Todas las PCs conocidas, aunque todavía no hayan gastado
  const known = new Map(costs.offices.map((o) => [o.floor, o]));
  for (const f of [data.floor, ...floors]) if (f && !known.has(f)) known.set(f, { floor: f, usd: 0, tokens: 0, budgetUsd: null, budgetTokens: null, over: false });
  const offices = [...known.values()].filter((o) => o.floor !== "—" || o.usd > 0 || (o.tokens ?? 0) > 0);
  // Las herramientas que trabajaron y no informaron tokens (Kiro): su trabajo no está en la cuenta
  const silent = costs.tools.filter((t) => !t.tokens).map((t) => toolInfo(t.tool)?.name ?? t.tool);

  async function saveCap() {
    if (!editing) return;
    setBusy(true);
    try {
      queryClient.setQueryData(["pisos", "tablero"], await call({ op: "office", floor: editing.floor, budgetTokens: capFromText(editing.value) }));
      announceFloorNews("tablero");
      setEditing(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={cn(card)} aria-label={tr("Consumo del proyecto")}>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <span className="text-ink-muted">
          <Gauge size={16} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold text-ink">{tr("Consumo del proyecto")}</h2>
          <p className="text-meta text-ink-muted">{tr("Lo que usaron las sesiones lanzadas desde los frentes, sumando todas las PCs. Se mide en tokens porque es lo que informan casi todas las herramientas; el costo en dólares lo informan pocas.")}</p>
        </div>
        <div className="text-right">
          <p className="text-[22px] font-semibold leading-7 tabular-nums text-ink">{tr("{n} tokens", { n: tok(costs.tokens ?? 0) })}</p>
          {costs.usd > 0 ? (
            <p className="text-meta tabular-nums text-ink-muted" title={tr("Solo lo de las herramientas que informan su costo. Con planes pagos por mes es un equivalente, no lo que pagás.")}>
              {tr("{usd} informados", { usd: usd(costs.usd) })}
            </p>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-px bg-line lg:grid-cols-2">
        <div className="bg-panel px-4 py-3">
          <h3 className="mb-1.5 text-meta font-medium text-ink-muted">{tr("Por PC")}</h3>
          <ul className="flex flex-col gap-1.5">
            {offices.map((o) => (
              <li key={o.floor} className="flex flex-wrap items-center gap-2 text-ui">
                <span className="min-w-0 flex-1 truncate text-ink">{o.floor === data.floor ? tr("{pc} (esta PC)", { pc: o.floor }) : o.floor}</span>
                {editing?.floor === o.floor ? (
                  <form
                    className="flex items-center gap-1.5"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void saveCap();
                    }}
                  >
                    <Input
                      className="w-24"
                      inputMode="decimal"
                      autoFocus
                      value={editing.value}
                      onChange={(e) => setEditing({ floor: o.floor, value: e.target.value.replace(/[^0-9.,]/g, "") })}
                      placeholder={tr("Sin tope")}
                      aria-label={tr("Tope de consumo de {pc} (millones de tokens)", { pc: o.floor })}
                    />
                    <span className="text-meta text-ink-muted">{tr("millones de tokens")}</span>
                    <Button type="submit" variant="secondary" disabled={busy}>
                      {tr("Guardar")}
                    </Button>
                    <Button type="button" variant="ghost" onClick={() => setEditing(null)}>
                      {tr("Cancelar")}
                    </Button>
                  </form>
                ) : (
                  <>
                    <Spent row={o} over={o.over} />
                    {o.floor !== "—" ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        title={tr("Tope de consumo de {pc} (millones de tokens)", { pc: o.floor })}
                        aria-label={tr("Tope de consumo de {pc} (millones de tokens)", { pc: o.floor })}
                        onClick={() => setEditing({ floor: o.floor, value: capToText(o.budgetTokens) })}
                      >
                        <Pencil size={14} aria-hidden />
                      </Button>
                    ) : null}
                  </>
                )}
              </li>
            ))}
          </ul>
          {costs.tools.length ? (
            <>
              <h3 className="mb-1.5 mt-3 text-meta font-medium text-ink-muted">{tr("Por herramienta")}</h3>
              <ul className="flex flex-wrap gap-2">
                {costs.tools.map((t) => (
                  <li key={t.tool} className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1 text-meta text-ink">
                    <span className="font-medium">{toolInfo(t.tool)?.name ?? t.tool}</span>
                    <span className="tabular-nums text-ink-muted">{t.tokens ? tr("{n} tokens", { n: tok(t.tokens) }) : tr("no informa tokens")}</span>
                    {t.usd > 0 ? <span className="tabular-nums text-ink-faint">{usd(t.usd)}</span> : null}
                  </li>
                ))}
              </ul>
              {silent.length ? <p className="mt-2 text-meta text-ink-faint">{tr("{tools} trabajó en el proyecto pero no informa tokens: su consumo no está en esta cuenta ni lo frenan los topes.", { tools: silent.join(", ") })}</p> : null}
            </>
          ) : null}
        </div>

        <div className="bg-panel px-4 py-3">
          <h3 className="mb-1.5 text-meta font-medium text-ink-muted">{tr("Por frente")}</h3>
          {!costs.fronts.length ? <p className="text-meta text-ink-faint">{tr("Todavía ninguna sesión lanzada desde un frente informó consumo. El tope de un frente se pone al editarlo.")}</p> : null}
          <ul className="flex flex-col gap-2">
            {frontsPaged.rows.map((f) => {
              // La barra: contra el tope en tokens; si solo tiene uno en dólares de antes, contra ese
              const pct = f.budgetTokens ? Math.min(100, Math.round(((f.tokens ?? 0) / f.budgetTokens) * 100)) : f.budgetUsd ? Math.min(100, Math.round((f.usd / f.budgetUsd) * 100)) : null;
              return (
                <li key={f.id} className="text-ui">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] text-ink-faint">{f.id}</span>
                    <span className="min-w-0 flex-1 truncate text-ink">{f.title}</span>
                    <Spent row={f} over={f.over} />
                  </div>
                  {pct !== null ? (
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-sunk" aria-hidden>
                      <div className={cn("h-full rounded-full", f.over ? "bg-danger" : "bg-accent")} style={{ width: `${pct}%` }} />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
          <Pager {...frontsPaged.pager} label={tr("Páginas de frentes con consumo")} className="pt-2" />
        </div>
      </div>
    </section>
  );
}
