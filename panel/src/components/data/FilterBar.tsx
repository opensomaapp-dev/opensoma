"use client";

import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { tr, intlLocale } from "@/i18n/text";

export type FilterChip = {
  id: string;
  label: string;
  onRemove: () => void;
};

type FilterBarProps = {
  chips: FilterChip[];
  resultCount?: number;
  resultLabel?: string;
  onAddFilter?: () => void;
  onClearAll?: () => void;
  trailing?: React.ReactNode;
  className?: string;
};

/**
 * Chips removibles + contador. Estado vive en la URL (nuqs en la pantalla).
 */
export function FilterBar({
  chips,
  resultCount,
  resultLabel = "resultados",
  onAddFilter,
  onClearAll,
  trailing,
  className,
}: FilterBarProps) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-2 border-b border-line bg-surface-sunk px-4 py-2",
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        {chips.map((chip) => (
          <button
            key={chip.id}
            type="button"
            onClick={chip.onRemove}
            className="inline-flex h-7 items-center gap-1 rounded border border-line-strong bg-accent-tint px-2 text-ui text-accent-text transition-opacity duration-100 hover:opacity-80"
          >
            <span>{chip.label}</span>
            <X size={12} aria-hidden />
            <span className="sr-only">{tr("Quitar filtro")} {chip.label}</span>
          </button>
        ))}
        {onAddFilter ? (
          <Button variant="ghost" type="button" size="sm" onClick={onAddFilter}>
            {tr("Agregar filtro")}
          </Button>
        ) : null}
        {chips.length > 0 && onClearAll ? (
          <Button variant="ghost" type="button" size="sm" onClick={onClearAll}>
            {tr("Limpiar filtros")}
          </Button>
        ) : null}
      </div>
      <div className="flex items-center gap-3">
        {typeof resultCount === "number" ? (
          <p className="font-mono text-meta tabular-nums text-ink-faint" aria-live="polite">
            {resultCount.toLocaleString(intlLocale())} {resultLabel}
          </p>
        ) : null}
        {trailing}
      </div>
    </div>
  );
}
