"use client";

import { useState } from "react";
import { FileText, FolderOpen, Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { tr } from "@/i18n/text";

const MAX_FILES = 30;

/** Las rutas guardadas en el valor de la especificación: una por línea. */
export function specFileList(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

/**
 * Archivos de la especificación: uno o varios (el pedido y el material con el que se trabaja), de cualquier carpeta
 * o disco. **Elegir archivos…** abre el diálogo del sistema; lo que está fuera del proyecto lo copia el servidor a
 * `specs/fuentes/`, porque el equipo lee cada archivo por su ruta dentro del proyecto. También se puede escribir una
 * ruta del proyecto a mano.
 */
export function SpecFilesField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const files = specFileList(value);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (list: string[]) => onChange([...new Set(list)].slice(0, MAX_FILES).join("\n"));

  async function pick() {
    setBusy(true);
    try {
      const r = await fetch("/api/specs/pick", { method: "POST" });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.message ?? tr("No se pudo abrir el selector (HTTP {status})", { status: r.status }));
      const picked = (body.files ?? []) as { path: string; copied: boolean }[];
      if (!picked.length) return;
      set([...files, ...picked.map((f) => f.path)]);
      const copied = picked.filter((f) => f.copied).length;
      if (copied) toast.success(tr("{v1} de afuera a specs/fuentes/ para que el equipo los pueda leer", { v1: copied === 1 ? "Copié 1 archivo" : `Copié ${copied} archivos` }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }
  const addTyped = () => {
    if (!typed.trim()) return;
    set([...files, typed.trim()]);
    setTyped("");
  };

  return (
    <div className="flex flex-1 flex-col gap-2">
      {files.length ? (
        <ul className="flex flex-col divide-y divide-line rounded border border-line" aria-label={tr("Archivos de la especificación")}>
          {files.map((f) => (
            <li key={f} className="flex items-center gap-2 px-2.5 py-1.5">
              <FileText size={14} className="shrink-0 text-accent" aria-hidden />
              <code className="min-w-0 flex-1 truncate font-mono text-ui text-ink" title={f}>
                {f}
              </code>
              <button
                type="button"
                onClick={() => set(files.filter((x) => x !== f))}
                className="rounded p-0.5 text-ink-faint hover:bg-surface-hover hover:text-ink"
                aria-label={tr("Quitar {f}", { f })}
                title={tr("Quitar")}
              >
                <X size={14} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => void pick()}
          disabled={busy || files.length >= MAX_FILES}
          className="inline-flex h-control shrink-0 items-center gap-1.5 rounded border border-line-strong bg-surface px-3 text-[13px] font-medium text-ink hover:bg-surface-hover disabled:opacity-60"
          title={tr("Buscar en tus carpetas y discos; podés elegir varios a la vez")}
        >
          {busy ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <FolderOpen size={15} aria-hidden />}
          {files.length ? tr("Agregar archivos…") : tr("Elegir archivos…")}
        </button>
        <Input
          id="spec"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addTyped();
            }
          }}
          placeholder={tr("o escribí una ruta del proyecto (ej. docs/pedido.md) y Enter")}
          className="flex-1"
          aria-label={tr("Ruta de un archivo del proyecto")}
        />
        {typed.trim() ? (
          <button
            type="button"
            onClick={addTyped}
            className="inline-flex h-control shrink-0 items-center gap-1 rounded border border-line-strong bg-surface px-2.5 text-[13px] text-ink hover:bg-surface-hover"
          >
            <Plus size={14} aria-hidden /> {tr("Sumar")}
          </button>
        ) : null}
      </div>
    </div>
  );
}
