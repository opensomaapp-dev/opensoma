"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleDollarSign, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Pager, usePaged } from "@/components/ui/pager";
import type { BoardCosts } from "@/lib/fs/shared-board-fs";
import { announceFloorNews } from "@/lib/floor-news";
import { toolInfo } from "@/lib/tools";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n/text";
import { call, usd } from "./SharedBoard";

/**
 * **Costos del proyecto**, sumando lo que gastaron las sesiones de todas las PCs en los frentes del tablero: el total,
 * por PC (con su tope), por frente (con el suyo) y por herramienta. Sale del tablero compartido: cada sesión lanzada
 * desde un frente informa lo que gastó, así que no hace falta que las otras PCs estén prendidas para verlo.
 *
 * El tope de una PC se pone acá; el de un frente, al editarlo en el tablero. Un tope alcanzado no deja lanzar más
 * sesiones para ese frente (o desde esa PC) y frena la que está corriendo antes de su paso siguiente.
 *
 * Etapa 7 de «un proyecto, varias oficinas» (docs/es/arquitectura/18-propuesta-varias-oficinas.md).
 */
const card = "rounded-container border border-line bg-panel";

export function Costs({ floors = [] }: { /** los nombres de las otras PCs de la cuenta (para ponerles tope antes de que gasten) */ floors?: string[] }) {
  const queryClient = useQueryClient();
  // La misma consulta que el tablero: no pregunta de más
  const board = useQuery({ queryKey: ["pisos", "tablero"], queryFn: () => call(), refetchInterval: 30_000 });
  const [editing, setEditing] = useState<{ floor: string; value: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const data = board.data;
  const costs: BoardCosts = data?.costs ?? { usd: 0, fronts: [], offices: [], tools: [] };
  const frontsPaged = usePaged(costs.fronts, 8);
  if (!data?.shared || !data.tasks.length) return null;

  // Todas las PCs conocidas, aunque todavía no hayan gastado
  const known = new Map(costs.offices.map((o) => [o.floor, o]));
  for (const f of [data.floor, ...floors]) if (f && !known.has(f)) known.set(f, { floor: f, usd: 0, budgetUsd: null, over: false });
  const offices = [...known.values()].filter((o) => o.floor !== "—" || o.usd > 0);

  async function saveCap() {
    if (!editing) return;
    const n = Number(editing.value.replace(",", "."));
    setBusy(true);
    try {
      queryClient.setQueryData(["pisos", "tablero"], await call({ op: "office", floor: editing.floor, budgetUsd: Number.isFinite(n) && n > 0 ? n : null }));
      announceFloorNews("tablero");
      setEditing(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={cn(card)} aria-label={tr("Costos del proyecto")}>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <span className="text-ink-muted">
          <CircleDollarSign size={16} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold text-ink">{tr("Costos del proyecto")}</h2>
          <p className="text-meta text-ink-muted">{tr("Lo que gastaron las sesiones lanzadas desde los frentes, sumando todas las PCs. Con planes pagos por mes es un equivalente: lo que informa cada herramienta.")}</p>
        </div>
        <p className="text-[22px] font-semibold tabular-nums text-ink">{usd(costs.usd)}</p>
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
                    <Input className="w-24" inputMode="decimal" autoFocus value={editing.value} onChange={(e) => setEditing({ floor: o.floor, value: e.target.value.replace(/[^0-9.,]/g, "") })} placeholder={tr("Sin tope")} aria-label={tr("Tope de gasto de {pc} (USD)", { pc: o.floor })} />
                    <Button type="submit" variant="secondary" disabled={busy}>
                      {tr("Guardar")}
                    </Button>
                    <Button type="button" variant="ghost" onClick={() => setEditing(null)}>
                      {tr("Cancelar")}
                    </Button>
                  </form>
                ) : (
                  <>
                    <span className={cn("tabular-nums", o.over ? "font-medium text-danger" : "text-ink-muted")}>{o.budgetUsd ? tr("{spent} de {cap}", { spent: usd(o.usd), cap: usd(o.budgetUsd) }) : usd(o.usd)}</span>
                    {o.floor !== "—" ? (
                      <Button type="button" variant="ghost" size="icon" title={tr("Tope de gasto de {pc} (USD)", { pc: o.floor })} aria-label={tr("Tope de gasto de {pc} (USD)", { pc: o.floor })} onClick={() => setEditing({ floor: o.floor, value: o.budgetUsd ? String(o.budgetUsd) : "" })}>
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
                    <span className="tabular-nums text-ink-muted">{usd(t.usd)}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>

        <div className="bg-panel px-4 py-3">
          <h3 className="mb-1.5 text-meta font-medium text-ink-muted">{tr("Por frente")}</h3>
          {!costs.fronts.length ? <p className="text-meta text-ink-faint">{tr("Todavía ninguna sesión lanzada desde un frente informó gasto. El tope de un frente se pone al editarlo.")}</p> : null}
          <ul className="flex flex-col gap-2">
            {frontsPaged.rows.map((f) => {
              const pct = f.budgetUsd ? Math.min(100, Math.round((f.usd / f.budgetUsd) * 100)) : 0;
              return (
                <li key={f.id} className="text-ui">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] text-ink-faint">{f.id}</span>
                    <span className="min-w-0 flex-1 truncate text-ink">{f.title}</span>
                    <span className={cn("tabular-nums", f.over ? "font-medium text-danger" : "text-ink-muted")}>{f.budgetUsd ? tr("{spent} de {cap}", { spent: usd(f.usd), cap: usd(f.budgetUsd) }) : usd(f.usd)}</span>
                  </div>
                  {f.budgetUsd ? (
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-sunk" aria-hidden>
                      <div className={cn("h-full rounded-full", f.over ? "bg-danger" : "bg-accent")} style={{ width: `${pct}%` }} />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
          <Pager {...frontsPaged.pager} label={tr("Páginas de frentes con gasto")} className="pt-2" />
        </div>
      </div>
    </section>
  );
}
