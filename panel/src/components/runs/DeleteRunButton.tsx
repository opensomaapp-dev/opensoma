"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { deleteRun } from "@/lib/api/runs";
import { tr } from "@/i18n/text";

/**
 * Eliminar una sesión: borra su historial, consultas, chats y sus tareas del tablero.
 * La rama de git con los cambios queda, salvo que se tilde borrarla (solo si la creó opensoma).
 */
export function DeleteRunButton({
  id,
  branch,
  working,
  compact = false,
  onDone,
}: {
  id: string;
  branch?: string | null;
  working: boolean;
  compact?: boolean;
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [withBranch, setWithBranch] = useState(false);
  // feature/<sesión> (o opensoma/<sesión>, las de antes)
  const ownBranch = /^(?:feature|opensoma)\/[\w-]+$/.test(branch ?? "");

  async function confirm() {
    setBusy(true);
    try {
      const r = await deleteRun(id, withBranch && ownBranch);
      toast.success(r.branches.length ? tr("Sesión eliminada (y la rama {v1})", { v1: r.branches[0] }) : tr("Sesión eliminada"));
      setOpen(false);
      onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {compact ? (
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setOpen(true);
          }}
          className="inline-flex size-8 shrink-0 items-center justify-center rounded text-ink-faint hover:bg-danger-tint hover:text-danger"
          aria-label={tr("Eliminar la sesión {id}", { id })}
          title={tr("Eliminar la sesión")}
        >
          <Trash2 size={15} aria-hidden />
        </button>
      ) : (
        <Button variant="ghost" onClick={() => setOpen(true)}>
          <Trash2 aria-hidden /> {tr("Eliminar")}
        </Button>
      )}
      <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
        <DialogContent className="max-w-md border border-line bg-popover shadow-float sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[15px] font-medium text-ink">{tr("¿Eliminar esta sesión?")}</DialogTitle>
            <DialogDescription className="text-ui text-ink-muted">
              {working
                ? tr("La sesión está trabajando: primero detenela.")
                : tr("Se borra su historial (lo que hizo cada agente, consultas, chats e informe) y sus tareas del tablero. No se puede deshacer.")}
            </DialogDescription>
          </DialogHeader>
          {!working && branch ? (
            ownBranch ? (
              <label className="flex items-start gap-2 text-ui text-ink">
                <input type="checkbox" className="mt-1" checked={withBranch} onChange={(e) => setWithBranch(e.target.checked)} />
                <span>
                  {tr("Borrar también la rama")} <code className="font-mono">{branch}</code> {tr("con los cambios del equipo.")}
                  <span className="block text-meta text-ink-faint">{tr("Si no la tildás, el código queda en git y lo podés integrar cuando quieras.")}</span>
                </span>
              </label>
            ) : (
              <p className="text-meta text-ink-faint">{tr("Los cambios del equipo quedan en la rama")} {branch}{tr(": no se tocan.")}</p>
            )
          ) : null}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
              {tr("Cancelar")}
            </Button>
            <Button variant="destructive" onClick={confirm} disabled={busy || working}>
              <Trash2 aria-hidden /> {busy ? tr("Eliminando…") : tr("Eliminar la sesión")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
