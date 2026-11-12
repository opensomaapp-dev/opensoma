"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ModelPicker } from "@/components/team/ModelPicker";
import { getTeam } from "@/lib/api/team";
import { runAction } from "@/lib/api/runs";
import { TOOL_CATALOG } from "@/lib/tools";
import type { Tool } from "@/types/run";
import type { RoleLive } from "./use-run-stream";
import { tr, intlLocale } from "@/i18n/text";

/**
 * Cambiar la herramienta y el modelo de un rol solo para esta sesión (el equipo no se toca) y volver a correrla:
 * desde ese rol si es de planificación (ej. el tech-lead dijo que no había nada pendiente), o retomándola.
 */
export function ChangeRoleDialog({
  runId,
  role,
  planning,
  live = false,
  open,
  onOpenChange,
  onDone,
}: {
  runId: string;
  role: RoleLive;
  planning: boolean;
  /** La sesión está andando: el cambio vale desde el próximo paso del rol (no se retoma ni se vuelve a correr). */
  live?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const team = useQuery({ queryKey: ["team"], queryFn: getTeam, staleTime: 60_000, enabled: open });
  const installed = team.data?.available.tools ?? {};
  // Herramientas sin uso ahora (plan agotado): elegirlas no sirve hasta que se renueven, el paso iría al respaldo
  const limits = useQuery({
    queryKey: ["tool-limits"],
    queryFn: async () => (await (await fetch("/api/tools/limits")).json()) as { exhausted: Record<string, { until: number }> },
    enabled: open,
  });
  const busyUntil = (id: string) => limits.data?.exhausted?.[id]?.until ?? null;
  const hhmm = (ms: number) => new Date(ms).toLocaleString(intlLocale(), { hourCycle: "h23", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  const [tool, setTool] = useState<string>(role.tool === "ollama" ? "opencode" : role.tool);
  const [model, setModel] = useState(role.model ?? "");
  const [busy, setBusy] = useState(false);
  // Solo las instaladas que pueden tener un rol (y la actual, aunque no esté)
  const options = TOOL_CATALOG.filter((t) => t.status !== "consola" && t.id !== "ollama" && (installed[t.id] || t.id === tool));

  async function send(rerun: boolean, reset = false) {
    setBusy(true);
    try {
      await runAction(runId, { action: "role", role: role.id, tool: reset ? null : tool, model: reset ? null : model || null, rerun });
      toast.success(
        rerun ? (planning ? tr("Vuelve a correr desde {id}", { id: role.id }) : tr("Retomando la sesión")) : live ? tr("{id} usa la herramienta nueva desde su próximo paso", { id: role.id }) : tr("Cambio guardado para esta sesión"),
      );
      onOpenChange(false);
      setTimeout(onDone, 800);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{tr("Cambiar")} {role.id} {tr("en esta sesión")}</DialogTitle>
          <DialogDescription>
            {tr("Solo para esta sesión: el equipo no cambia.")}{" "}
            {live
              ? tr("La sesión sigue trabajando: {id} usa la herramienta nueva desde su próximo paso.", { id: role.id })
              : planning
                ? tr("Después podés volver a correr la sesión desde {id}.", { id: role.id })
                : tr("Después retomás la sesión y sigue con la herramienta nueva.")}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-meta text-ink-muted">
            {tr("Herramienta")}
            <select
              className="h-control rounded border border-line-strong bg-surface px-2 text-ui text-ink"
              value={tool}
              onChange={(e) => (setTool(e.target.value), setModel(""))}
            >
              {options.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                  {t.status === "experimental" ? " (experimental)" : ""}
                  {installed[t.id] ? "" : " " + tr("(no instalada)")}
                  {busyUntil(t.id) ? " " + tr("— sin uso hasta {v1}", { v1: hhmm(busyUntil(t.id)!) }) : ""}
                </option>
              ))}
            </select>
          </label>
          {busyUntil(tool) ? (
            <p className="rounded border border-warn bg-warn-tint px-2 py-1.5 text-meta text-warn">
              {TOOL_CATALOG.find((t) => t.id === tool)?.name ?? tool} {tr("no tiene uso hasta el")} {hhmm(busyUntil(tool)!)} {tr("(plan agotado): hasta entonces el rol trabaja con su respaldo. Mejor elegí otra.")}
            </p>
          ) : null}
          <label className="flex flex-col gap-1 text-meta text-ink-muted">
            {tr("Modelo")}
            <ModelPicker tool={tool as Tool} value={model} onChange={setModel} size="md" />
          </label>
          {role.overridden ? <p className="text-meta text-ink-faint">{tr("Ya está cambiado en esta sesión (en el equipo es otra herramienta).")}</p> : null}
        </div>
        <DialogFooter className="flex-wrap gap-2">
          {role.overridden ? (
            <Button variant="ghost" disabled={busy} onClick={() => send(false, true)}>
              {tr("Volver a la del equipo")}
            </Button>
          ) : null}
          {live ? (
            <Button disabled={busy} onClick={() => send(false)}>
              {tr("Guardar")}
            </Button>
          ) : (
            <>
              <Button variant="secondary" disabled={busy} onClick={() => send(false)}>
                {tr("Solo guardar")}
              </Button>
              <Button disabled={busy} onClick={() => send(true)}>
                {planning ? tr("Guardar y volver a correr desde {id}", { id: role.id }) : tr("Guardar y retomar")}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
