"use client";

import { cn } from "@/lib/utils";
import { tr } from "@/i18n/text";

type BulkActionBarProps = {
  count: number;
  children: React.ReactNode;
  className?: string;
};

/**
 * Barra sobre la tabla cuando hay selección. Fondo accent-tint.
 * No es modal ni flotante.
 */
export function BulkActionBar({ count, children, className }: BulkActionBarProps) {
  if (count <= 0) return null;

  return (
    <div
      className={cn(
        "flex items-center gap-3 border-b border-line bg-accent-tint px-4 py-2",
        className,
      )}
      role="region"
      aria-label={tr("Acciones masivas")}
    >
      <p className="text-ui font-medium text-accent-text">
        <span className="font-mono tabular-nums">{count}</span>{" "}
        {count === 1 ? tr("seleccionada") : tr("seleccionadas")}
      </p>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}
