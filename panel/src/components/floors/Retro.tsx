"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, FileText, RotateCcw, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { ClosedSprint, RetroAction, RetroProposal } from "@/lib/fs/shared-board-fs";
import { toolInfo } from "@/lib/tools";
import { cn } from "@/lib/utils";
import { floorLabel } from "@/lib/floor-names";
import { announceFloorNews } from "@/lib/floor-news";
import { tr } from "@/i18n/text";
import { dur } from "./Pulse";
import { tok } from "./SharedBoard";

/**
 * La **retro** de un sprint cerrado (`board/retro.mjs` del motor). Sale sola al cerrar: los **hechos** del sprint
 * (cuánto se trabajó, cuánto se repitió, qué se frenó) y una **acción** por cada cosa que se pasó de la raya. Cada
 * acción la acepta o la descarta una persona: aceptarla la anota en la memoria del proyecto, que comparten todas las
 * oficinas, así los agentes la tienen en cuenta en el sprint que sigue. Nada se aplica solo.
 *
 * El equipo Scrum puede sumar sus propias acciones: «Dejarle los hechos al equipo» escribe lo que pasó en un archivo
 * del proyecto; una sesión con ese equipo lo lee y deja su propuesta, que aparece acá para sumarla o descartarla.
 */
export async function sprintCall<T = unknown>(body: Record<string, unknown>): Promise<T> {
  const r = await fetch("/api/shared-board/sprint", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new Error(data?.message ?? tr("No se pudo completar la operación. Reintentar"));
  return data as T;
}

const str = (v: unknown) => String(v ?? "");
const n = (v: unknown) => Number(v) || 0;

/** Lo que dice una acción, en el idioma de la persona. Las del equipo Scrum (y las de un opensoma más nuevo) traen su texto. */
function actionText(a: RetroAction): string {
  const p = a.params ?? {};
  if (a.source !== "auto") return a.text;
  switch (a.kind) {
    case "tool_rework":
      return tr("El rol {role} con {tool} repitió {redo} de {steps} pasos ({share}%): probá otra herramienta para ese rol, o sumale una skill de lo que le devuelven.", { role: str(p.role), tool: toolInfo(str(p.tool))?.name ?? str(p.tool), redo: n(p.redo), steps: n(p.steps), share: n(p.share) });
    case "tool_quota":
      return tr("{tool} se quedó sin cupo {times, plural, one {# vez} other {# veces}}: poneles un respaldo a los roles que la usan, o repartilos entre oficinas.", { tool: toolInfo(str(p.tool))?.name ?? str(p.tool), times: n(p.times) });
    case "item_rework":
      return tr("{id} «{title}» volvió {rework, plural, one {# vez} other {# veces}}: era grande o no estaba claro. Partí los ítems parecidos y escribí sus criterios de aceptación antes de arrancar.", { id: str(p.id), title: str(p.title), rework: n(p.rework) + n(p.reopened) });
    case "waiting_person":
      return tr("{id} «{title}» esperó {hours} h a una persona: contestá antes, o dale al equipo esos datos en el ítem.", { id: str(p.id), title: str(p.title), hours: n(p.hours) });
    case "over_budget":
      return tr("{id} «{title}» llegó a su tope de consumo: revisá el tope o el tamaño de ese tipo de ítem.", { id: str(p.id), title: str(p.title) });
    case "carried":
      return tr("{n, plural, one {# ítem no se terminó y pasa} other {# ítems no se terminaron y pasan}} al sprint que sigue ({ids}): el sprint era grande para las oficinas que hay.", { n: n(p.n), ids: str(p.ids) });
    case "requests_slow":
      return tr("{n, plural, one {# pedido entre oficinas lleva} other {# pedidos entre oficinas llevan}} horas sin respuesta: contestalos antes de arrancar el sprint que sigue.", { n: n(p.n) });
    case "conflict":
      return tr("Al integrar, {id} chocó con lo de otros ítems ({files}): dos ítems tocaron lo mismo. Hacé que uno dependa del otro, o repartilos distinto.", { id: str(p.id), files: str(p.files) });
    case "contract_missing":
      return tr("{id} dijo que entregaba {file} y no está en lo integrado: lo que se acuerda entre ítems se entrega antes de dar el ítem por terminado.", { id: str(p.id), file: str(p.file) });
    case "contract_changed":
      return tr("{id} no trabajó con la versión final de {file} (lo entrega {from}): cerrá ese acuerdo antes de arrancar los ítems que lo usan.", { id: str(p.id), file: str(p.file), from: str(p.from) });
    case "unpublished":
      return tr("{id} terminó pero su sesión no estaba publicada al cerrar: publicá la sesión al terminar cada ítem.", { id: str(p.id) });
    default:
      return a.text;
  }
}

function Fact({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="flex flex-col bg-panel px-3 py-2">
      <span className="text-[11px] uppercase tracking-wide text-ink-faint">{label}</span>
      <span className={cn("text-ui font-semibold tabular-nums", warn ? "text-warn" : "text-ink")}>{value}</span>
    </div>
  );
}

export function Retro({ sprint, offline }: { sprint: ClosedSprint; offline: boolean }) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const retro = sprint.retro;
  if (!retro) return <p className="px-4 py-3 text-meta text-ink-muted">{tr("Este sprint no tiene retro.")}</p>;
  const t = retro.facts.totals;

  async function run(key: string, body: Record<string, unknown>, done?: (r: { file?: string | null }) => void) {
    setBusy(key);
    try {
      const r = await sprintCall<{ file?: string | null }>(body);
      done?.(r);
      if (body.op !== "brief") announceFloorNews("tablero");
      await Promise.all(["tablero", "sprint"].map((k) => queryClient.invalidateQueries({ queryKey: ["pisos", k] })));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  const open = retro.actions.filter((a) => a.status === "open").length;
  return (
    <div className="flex flex-col gap-3 px-4 py-3">
      {/* Los hechos, en números */}
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded border border-line bg-line sm:grid-cols-4 lg:grid-cols-7">
        <Fact label={tr("Ítems cerrados")} value={String(t.items)} />
        <Fact label={tr("Sin terminar")} value={String(t.carried)} warn={t.carried > 0} />
        <Fact label={tr("Trabajado")} value={dur(t.workedMs)} />
        <Fact label={tr("Devoluciones")} value={String(t.rework)} warn={t.rework >= 3} />
        <Fact label={tr("Repetido")} value={t.tokens ? `${Math.round((t.redoTokens / t.tokens) * 100)}% · ${tok(t.redoTokens)}` : "—"} warn={t.tokens > 0 && t.redoTokens / t.tokens >= 0.3} />
        <Fact label={tr("Sin cupo")} value={t.stalls ? `${t.stalls} · ${dur(t.stalledMs)}` : "0"} warn={t.stalls > 0} />
        <Fact label={tr("Esperando a una persona")} value={dur(t.waitingMs)} warn={t.waitingMs >= 3_600_000} />
      </div>

      {/* Las acciones: qué cambiar antes del sprint que sigue */}
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="min-w-0 flex-1 text-ui font-semibold text-ink">
            {retro.actions.length ? tr("Qué cambiar antes del sprint que sigue") : tr("Nada para cambiar: ningún número se pasó de la raya")}
            {open ? <span className="ml-2 rounded-full bg-warn-tint px-2 py-0.5 text-[11px] font-medium text-warn">{tr("{n, plural, one {# sin decidir} other {# sin decidir}}", { n: open })}</span> : null}
          </h4>
          <Button
            type="button"
            variant="ghost"
            disabled={busy !== null}
            title={tr("Escribe lo que pasó en el sprint en un archivo del proyecto, para que el equipo Scrum lo lea y proponga sus cambios")}
            onClick={() => void run("brief", { op: "brief", n: sprint.n }, (r) => toast.success(tr("Los hechos quedaron en {file}. Lanzá una sesión con el equipo Scrum y pedile la retro del sprint {n}.", { file: r.file ?? "specs/scrum/retro/", n: sprint.n }), { duration: 12_000 }))}
          >
            <FileText aria-hidden /> {busy === "brief" ? tr("Guardando…") : tr("Dejarle los hechos al equipo")}
          </Button>
        </div>
        {retro.actions.length ? (
          <ul className="mt-2 flex flex-col gap-1.5">
            {retro.actions.map((a) => (
              <li key={a.id} className={cn("flex flex-wrap items-start gap-2 rounded border px-3 py-2 text-meta", a.status === "accepted" ? "border-ok bg-ok-tint" : a.status === "discarded" ? "border-line opacity-60" : "border-line bg-surface")}>
                <span className="min-w-0 flex-1 text-ink">
                  {a.source === "equipo" ? (
                    <span className="mr-1.5 inline-flex items-center gap-1 rounded-full border border-accent px-1.5 py-px text-[11px] text-accent-text">
                      <Sparkles size={10} aria-hidden /> {tr("Equipo Scrum")}
                    </span>
                  ) : null}
                  <span className={a.status === "discarded" ? "line-through" : undefined}>{actionText(a)}</span>
                  {a.status !== "open" ? (
                    <span className="block text-[11px] text-ink-faint">
                      {a.status === "accepted" ? tr("Aceptada por {who}: quedó en la memoria del proyecto", { who: floorLabel(a.by?.floor ?? null) || a.by?.account || "—" }) : tr("Descartada por {who}", { who: floorLabel(a.by?.floor ?? null) || a.by?.account || "—" })}
                    </span>
                  ) : null}
                </span>
                {a.status === "open" ? (
                  <>
                    <Button type="button" variant="secondary" disabled={busy !== null || offline} onClick={() => void run(a.id, { op: "decide", n: sprint.n, id: a.id, status: "accepted" })}>
                      <Check aria-hidden /> {tr("Aceptar")}
                    </Button>
                    <Button type="button" variant="ghost" disabled={busy !== null || offline} onClick={() => void run(a.id, { op: "decide", n: sprint.n, id: a.id, status: "discarded" })}>
                      <X aria-hidden /> {tr("Descartar")}
                    </Button>
                  </>
                ) : (
                  <Button type="button" variant="ghost" disabled={busy !== null || offline} title={tr("Volver a dejarla sin decidir")} aria-label={tr("Volver a dejarla sin decidir")} onClick={() => void run(a.id, { op: "decide", n: sprint.n, id: a.id, status: "open" })}>
                    <RotateCcw aria-hidden />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      {/* Dónde se fue el trabajo: los roles que más repitieron */}
      {retro.facts.tools.some((r) => r.redo > 0) ? (
        <p className="text-meta text-ink-muted">
          {tr("Lo que más se repitió:")}{" "}
          {retro.facts.tools
            .filter((r) => r.redo > 0)
            .slice(0, 4)
            .map((r) => tr("{role} con {tool} ({redo} de {steps} pasos)", { role: r.role, tool: toolInfo(r.tool)?.name ?? r.tool, redo: r.redo, steps: r.steps }))
            .join(" · ")}
        </p>
      ) : null}
    </div>
  );
}

/** Lo que propone el equipo Scrum para una retro (lo dejó una sesión en el proyecto): sumarlo a la retro o descartarlo. */
export function RetroProposalCard({ proposal, offline }: { proposal: RetroProposal; offline: boolean }) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<"apply" | "discard" | null>(null);

  async function act(action: "apply" | "discard") {
    setBusy(action);
    try {
      await sprintCall({ op: "proposal", action });
      if (action === "apply") {
        toast.success(tr("Sumadas a la retro del sprint {n}: ahora decidí cada una", { n: proposal.sprint ?? "" }));
        announceFloorNews("tablero");
      }
      await Promise.all(["tablero", "sprint"].map((k) => queryClient.invalidateQueries({ queryKey: ["pisos", k] })));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-2 border-b border-line bg-accent-tint px-4 py-3" role="region" aria-label={tr("Propuesta del equipo para la retro")}>
      <div className="flex flex-wrap items-start gap-2">
        <Sparkles size={16} className="mt-0.5 shrink-0 text-accent-text" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-ui font-medium text-ink">
            {tr("{n, plural, one {El equipo Scrum propone # cambio para la retro del sprint {sprint}} other {El equipo Scrum propone # cambios para la retro del sprint {sprint}}}", { n: proposal.actions.length, sprint: proposal.sprint ?? "?" })}
          </p>
          <p className="text-meta text-ink-muted">{tr("Sumalos a la retro para decidir cada uno. Nada cambia hasta que aceptes.")}</p>
        </div>
        <Button type="button" disabled={busy !== null || offline || proposal.problems.length > 0 || !proposal.actions.length} onClick={() => void act("apply")}>
          <Check aria-hidden /> {busy === "apply" ? tr("Sumando…") : tr("Sumar a la retro")}
        </Button>
        <Button type="button" variant="ghost" disabled={busy !== null} onClick={() => void act("discard")}>
          {tr("Descartar")}
        </Button>
      </div>
      {proposal.problems.length ? (
        <ul className="rounded border border-warn bg-warn-tint px-3 py-2 text-meta text-ink" role="alert">
          {proposal.problems.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      ) : null}
      <ul className="list-disc pl-9 text-meta text-ink">
        {proposal.actions.map((a) => (
          <li key={a.text}>{a.text}</li>
        ))}
      </ul>
    </div>
  );
}
