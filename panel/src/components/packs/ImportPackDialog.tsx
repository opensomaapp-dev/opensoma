"use client";

import { useCallback, useRef, useState } from "react";
import { type QueryClient, useMutation, useQueryClient } from "@tanstack/react-query";
import { Upload } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { importPack, type Pack } from "@/lib/api";
import { ApiError } from "@/lib/api/client";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n/text";

type ImportPackDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported?: (pack: Pack) => void;
};

const ARCHIVE_RE = /\.(zip|rar)$/i;

function isPackArchiveFile(file: File): boolean {
  if (ARCHIVE_RE.test(file.name)) return true;
  return (
    file.type.includes("zip") ||
    file.type.includes("rar") ||
    file.type === "application/octet-stream"
  );
}

/**
 * Después de instalar un pack: lo que puede haber cambiado (packs, y el equipo si el pack lo trajo). Lo usan Proyecto →
 * Packs, el "Importar" de Armar equipo y el «Importar pack» de Equipos.
 */
export function refreshAfterPackImport(queryClient: QueryClient) {
  for (const key of ["packs", "pack", "pack-skills", "pack-rules", "team", "equipos", "tools-catalog", "onboarding", "inicio", "installed-teams"]) {
    queryClient.invalidateQueries({ queryKey: [key] });
  }
}

/**
 * Solo .zip / .rar. Selector del browser (adelante), no diálogo nativo de Windows.
 */
export function ImportPackDialog({
  open,
  onOpenChange,
  onImported,
}: ImportPackDialogProps) {
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);

  const resetLocal = useCallback(() => {
    setBusyLabel(null);
    setDragging(false);
  }, []);

  const finishImport = useCallback(
    (pack: Pack) => {
      resetLocal();
      onOpenChange(false);
      refreshAfterPackImport(queryClient);
      const agentCount = Object.keys(pack.bindings ?? {}).length;
      toast.success(
        agentCount > 0
          ? tr("Equipo importado · {agentCount} agentes", { agentCount })
          : tr("Equipo importado"),
      );
      onImported?.(pack);
    },
    [onImported, onOpenChange, queryClient, resetLocal],
  );

  const importMutation = useMutation({
    mutationFn: (source: File) => importPack(source),
    onSuccess: finishImport,
    onError: (err) => {
      setBusyLabel(null);
      toast.error(
        err instanceof ApiError
          ? err.message
          : tr("No se pudo importar. Reintentar"),
      );
    },
  });

  function startImport(file: File) {
    if (!isPackArchiveFile(file) || !ARCHIVE_RE.test(file.name)) {
      toast.error(tr("Soltá un archivo .zip o .rar"));
      return;
    }
    setBusyLabel(tr("Importando el equipo…"));
    importMutation.mutate(file);
  }

  function openFilePicker() {
    inputRef.current?.click();
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
    if (importMutation.isPending || busyLabel) return;

    const items = e.dataTransfer.items
      ? Array.from(e.dataTransfer.items)
      : [];
    const entry =
      items[0]?.kind === "file"
        ? (items[0].webkitGetAsEntry?.() ?? null)
        : null;
    if (entry?.isDirectory) {
      toast.error(tr("Solo se aceptan archivos .zip o .rar, no carpetas"));
      return;
    }

    const file =
      e.dataTransfer.files?.[0] ||
      (items[0]?.kind === "file" ? items[0].getAsFile() : null);
    if (!file) {
      toast.error(tr("Soltá un archivo .zip o .rar"));
      return;
    }
    startImport(file);
  }

  const pending = Boolean(importMutation.isPending || busyLabel);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        if (!next) resetLocal();
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-lg border border-line bg-popover shadow-float sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-[15px] font-medium text-ink">
            {tr("Importar equipo")}
          </DialogTitle>
          <DialogDescription className="text-ui text-ink-muted">
            {tr("Arrastrá un .zip o .rar, o buscalo en el disco.")}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3 px-1 pb-1">
          <input
            ref={inputRef}
            type="file"
            accept=".zip,.rar,application/zip,application/x-rar-compressed,application/vnd.rar"
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) startImport(file);
            }}
          />

          <div
            role="button"
            tabIndex={0}
            aria-disabled={pending}
            onDragEnter={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              if (e.currentTarget.contains(e.relatedTarget as Node)) return;
              setDragging(false);
            }}
            onDrop={onDrop}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                openFilePicker();
              }
            }}
            onClick={() => {
              if (!pending) openFilePicker();
            }}
            className={cn(
              "flex min-h-[140px] w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-6 text-center transition-[opacity,transform] duration-100",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)]",
              dragging
                ? "border-accent bg-accent-tint"
                : "border-line-strong bg-surface-sunk hover:bg-surface-hover",
              pending && "pointer-events-none opacity-60",
            )}
          >
            <Upload
              size={20}
              className={dragging ? "text-accent" : "text-ink-muted"}
              aria-hidden
            />
            <span className="text-ui font-medium text-ink">
              {busyLabel ??
                (dragging ? tr("Soltá acá el archivo") : tr("Arrastrá .zip o .rar"))}
            </span>
            <span className="text-meta text-ink-faint">
              {tr("O hacé clic para elegir")}
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="primary"
              disabled={pending}
              onClick={openFilePicker}
            >
              <Upload size={14} />
              {tr("Elegir archivo")}
            </Button>
            <Button
              variant="ghost"
              type="button"
              disabled={pending}
              onClick={() => {
                resetLocal();
                onOpenChange(false);
              }}
            >
              {tr("Cancelar")}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
