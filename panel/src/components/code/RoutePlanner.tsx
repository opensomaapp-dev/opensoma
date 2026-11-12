"use client";

import { useState } from "react";
import { ArrowRight, Loader2, Plus, Sparkles, X } from "lucide-react";
import { FileIcon } from "@/components/revision/FileIcon";
import { ToolIcon } from "@/components/runs/ToolIcon";
import { Button } from "@/components/ui/button";
import type { Tool } from "@/types/run";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n/text";

export type RouteRole = { id: string; description: string; access: string; tool: string; stage: "plan" | "task" | "close" | "publish" };
export type RouteItem = { file: string; comments: number; roles: string[] | null; reason: string | null };
export type RoutePlan = { runId: string; roles: RouteRole[]; suggestions: RouteItem[] };
export type ChosenRoutes = Record<string, { roles: string[]; by: "ia" | "persona" }>;

const same = (a: string[] | null, b: string[] | null) => Boolean(a && b && a.length === b.length && a.every((x, i) => x === b[i]));

/** Mientras la IA por defecto decide a quién le toca cada pedido. */
export function RoutePlanning({ onSkip, onCancel }: { onSkip: () => void; onCancel: () => void }) {
  return (
    <div className="flex flex-col gap-2 rounded border border-line bg-panel p-2.5">
      <p className="flex items-center gap-1.5 text-meta font-medium text-ink">
        <Loader2 size={13} className="animate-spin text-accent" aria-hidden /> {tr("Viendo a quién le toca cada pedido…")}
      </p>
      <p className="text-[11px] leading-4 text-ink-faint">{tr("La IA por defecto lee tus comentarios y lo que hace cada rol del equipo, y propone quiénes tienen que intervenir.")}</p>
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onCancel}>
          {tr("Cancelar")}
        </Button>
        <Button size="sm" variant="outline" onClick={onSkip} title={tr("Se envía ya y el equipo decide a quién le toca al empezar")}>
          {tr("Enviar sin esperar")}
        </Button>
      </div>
    </div>
  );
}

/**
 * La ruta de cada archivo antes de enviar: quién lo hace (el primero) y quiénes lo revisan, con el motivo que dio la IA.
 * Se pueden quitar o sumar roles. Si la persona no cambia nada, al final se controla igual si la ruta alcanzó.
 */
export function RouteReview({ plan, sending, onSend, onCancel }: { plan: RoutePlan; sending: boolean; onSend: (routes: ChosenRoutes) => void; onCancel: () => void }) {
  const [routes, setRoutes] = useState<Record<string, string[] | null>>(() => Object.fromEntries(plan.suggestions.map((s) => [s.file, s.roles])));
  const byId = new Map(plan.roles.map((r) => [r.id, r]));
  const canWrite = (id: string | undefined) => Boolean(id && byId.get(id)?.access === "write");
  const invalid = plan.suggestions.filter((s) => routes[s.file]?.length && !canWrite(routes[s.file]![0]));
  const set = (file: string, roles: string[] | null) => setRoutes((r) => ({ ...r, [file]: roles?.length ? roles : null }));

  const send = () => {
    const out: ChosenRoutes = {};
    for (const s of plan.suggestions) {
      const r = routes[s.file];
      if (r?.length) out[s.file] = { roles: r, by: same(r, s.roles) ? "ia" : "persona" };
    }
    onSend(out);
  };

  return (
    <div className="flex flex-col gap-2 rounded border border-line bg-panel p-2.5">
      <p className="flex items-center gap-1.5 text-meta font-medium text-ink">
        <Sparkles size={13} className="text-accent" aria-hidden /> {tr("A quién le toca")}
      </p>
      {plan.suggestions.map((s) => {
        const route = routes[s.file];
        const rest = plan.roles.filter((r) => !route?.includes(r.id) && (route?.length ? true : r.access === "write"));
        return (
          <div key={s.file} className="rounded border border-line bg-surface-sunk p-2">
            <p className="mb-1.5 flex min-w-0 items-center gap-1.5 text-meta" title={s.file}>
              <FileIcon name={s.file} size={13} />
              <span className="truncate font-medium text-ink">{s.file.split("/").pop()}</span>
              <span className="shrink-0 text-[11px] text-ink-faint">
                · {s.comments} {s.comments === 1 ? tr("comentario") : tr("comentarios")}
              </span>
            </p>
            <div className="flex flex-wrap items-center gap-1">
              {route?.map((id, i) => {
                const r = byId.get(id);
                return (
                  <span key={id} className="inline-flex items-center gap-1">
                    {i > 0 ? <ArrowRight size={11} className="text-ink-faint" aria-hidden /> : null}
                    <span
                      className={cn("inline-flex h-6 items-center gap-1 rounded-full border pl-1.5 pr-1 text-[11px]", i === 0 ? "border-accent/60 bg-accent-tint text-accent-text" : "border-line-strong bg-panel text-ink")}
                      title={`${r?.description ?? id}${i === 0 ? " " + tr("· lo hace") : " " + tr("· lo revisa")}`}
                    >
                      {r ? <ToolIcon tool={r.tool as Tool} size={11} /> : null}
                      {id}
                      <span className="text-[10px] opacity-70">{i === 0 ? tr("hace") : tr("revisa")}</span>
                      <button type="button" onClick={() => set(s.file, route.filter((x) => x !== id))} className="rounded-full p-0.5 hover:bg-surface-hover" aria-label={tr("Quitar a {id}", { id })}>
                        <X size={10} />
                      </button>
                    </span>
                  </span>
                );
              })}
              {rest.length ? (
                <label className="inline-flex h-6 items-center gap-0.5 rounded-full border border-dashed border-line-strong px-1.5 text-[11px] text-ink-muted hover:text-ink">
                  <Plus size={10} aria-hidden />
                  <select
                    value=""
                    onChange={(e) => e.target.value && set(s.file, [...(route ?? []), e.target.value])}
                    className="max-w-28 bg-transparent text-[11px] outline-none"
                    aria-label={tr("Sumar un rol")}
                  >
                    <option value="">{route?.length ? tr("sumar") : tr("elegir quién")}</option>
                    {rest.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.id}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </div>
            <p className="mt-1.5 text-[11px] leading-4 text-ink-muted">
              {!route?.length
                ? tr("Sin ruta: el equipo decide a quién le toca al empezar.")
                : !canWrite(route[0])
                  ? tr("{v1} no puede modificar: el primero tiene que ser quien hace el cambio.", { v1: route[0] })
                  : same(route, s.roles) && s.reason
                    ? s.reason
                    : same(route, s.roles)
                      ? tr("Sugerido por la IA.")
                      : tr("Ruta elegida por vos.")}
            </p>
          </div>
        );
      })}
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onCancel} disabled={sending}>
          {tr("Cancelar")}
        </Button>
        <Button size="sm" onClick={send} disabled={sending || invalid.length > 0}>
          {sending ? <Loader2 className="animate-spin" aria-hidden /> : null} {tr("Enviar")}
        </Button>
      </div>
    </div>
  );
}
