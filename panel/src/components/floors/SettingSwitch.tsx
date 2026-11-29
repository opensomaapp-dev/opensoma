"use client";

import { cn } from "@/lib/utils";
import { tr } from "@/i18n/text";

/**
 * Un ajuste de esta PC que se prende o se apaga, **a la vista**: una franja propia con un interruptor grande, el cartel
 * Prendida/Apagada y qué significa en cada caso. (Antes era un cuadradito chico a la derecha del título, que en modo
 * oscuro casi no se veía.) Lo usan la ayuda y los pedidos entre oficinas.
 */
export function SettingSwitch({ on, busy, label, onText, offText, onChange }: { on: boolean; busy?: boolean; label: string; onText: string; offText: string; onChange: (on: boolean) => void }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-3 border-b border-line px-4 py-3", on ? "bg-accent-tint" : "bg-surface-sunk")}>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={label}
        disabled={busy}
        onClick={() => onChange(!on)}
        className={cn(
          "relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50",
          on ? "border-accent bg-accent" : "border-line-strong bg-line",
        )}
      >
        <span className={cn("inline-block size-5 rounded-full bg-white shadow transition-transform", on ? "translate-x-6" : "translate-x-1")} aria-hidden />
      </button>
      <div className="min-w-0 flex-1">
        <p className="text-ui font-semibold text-ink">
          {label}{" "}
          <span className={cn("ml-1 rounded px-1.5 py-0.5 text-[11px] font-semibold uppercase", on ? "bg-ok-tint text-ok" : "bg-surface text-ink-muted")}>{on ? tr("Prendida") : tr("Apagada")}</span>
        </p>
        <p className="text-meta text-ink-muted">{on ? onText : offText}</p>
      </div>
    </div>
  );
}
