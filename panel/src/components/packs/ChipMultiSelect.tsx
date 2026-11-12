"use client";

import { X } from "lucide-react";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n/text";

type ChipMultiSelectProps = {
  id: string;
  label: string;
  options: string[];
  value: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  placeholder?: string;
  emptyHint?: string;
  error?: string;
  depletedHint?: string;
  className?: string;
};

/**
 * Label → combo → chips. Misma estructura en todas las columnas para alinear.
 */
export function ChipMultiSelect({
  id,
  label,
  options,
  value,
  onChange,
  disabled,
  placeholder = tr("Agregar…"),
  emptyHint,
  error,
  depletedHint = tr("No hay más opciones"),
  className,
}: ChipMultiSelectProps) {
  const available = options.filter((o) => !value.includes(o));

  function add(item: string) {
    if (!item || value.includes(item)) return;
    onChange([...value, item]);
  }

  function remove(item: string) {
    onChange(value.filter((v) => v !== item));
  }

  return (
    <div className={cn("flex min-w-0 flex-col gap-2", className)}>
      <Label htmlFor={id} className="h-4 leading-4">
        {label}
      </Label>

      <select
        id={id}
        disabled={disabled || available.length === 0}
        className={cn(
          "h-control w-full rounded border border-line-strong bg-surface px-2 font-mono text-ui tabular-nums text-ink",
          "disabled:cursor-not-allowed disabled:opacity-50",
        )}
        value=""
        onChange={(e) => {
          add(e.target.value);
          e.target.value = "";
        }}
        aria-invalid={!!error}
      >
        <option value="">
          {available.length === 0 ? depletedHint : placeholder}
        </option>
        {available.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>

      <div className="min-h-8">
        {value.length > 0 ? (
          <ul
            className="flex flex-wrap gap-2"
            aria-label={tr("{label} seleccionadas", { label })}
          >
            {value.map((item) => (
              <li key={item}>
                <span
                  className={cn(
                    "inline-flex h-7 max-w-full items-center gap-1 rounded border border-line-strong bg-accent-tint px-2",
                    "font-mono text-ui tabular-nums text-accent-text",
                  )}
                >
                  <span className="truncate" title={item}>
                    {item}
                  </span>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => remove(item)}
                    className="inline-flex size-5 shrink-0 items-center justify-center rounded text-accent-text transition-opacity duration-100 hover:bg-surface-hover disabled:opacity-50"
                    aria-label={tr("Quitar {item}", { item })}
                  >
                    <X size={12} aria-hidden />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-meta leading-7 text-ink-faint">
            {emptyHint ?? tr("Ninguna todavía")}
          </p>
        )}
      </div>

      {error ? (
        <p className="text-[12px] leading-4 text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
