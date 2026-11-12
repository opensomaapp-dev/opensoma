"use client";

import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n/text";

type InlineFieldProps = {
  label: string;
  value: string;
  onSave: (next: string) => Promise<void> | void;
  placeholder?: string;
  multiline?: boolean;
  mono?: boolean;
  readOnly?: boolean;
  readOnlyReason?: string;
  validate?: (value: string) => string | null;
  emptyLabel?: string;
};

/**
 * Clic → input. Enter guarda, Esc cancela. Blur guarda si cambió.
 */
export function InlineField({
  label,
  value,
  onSave,
  placeholder,
  multiline = false,
  mono = false,
  readOnly = false,
  readOnlyReason,
  validate,
  emptyLabel = tr("Sin valor"),
}: InlineFieldProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!editing) setDraft(value);
  }, [value, editing]);

  useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  async function commit() {
    const next = draft.trim() === "" && !multiline ? "" : draft;
    if (next === value) {
      setEditing(false);
      setError(null);
      return;
    }
    const msg = validate?.(next) ?? null;
    if (msg) {
      setError(msg);
      return;
    }
    setSaving(true);
    try {
      await onSave(next);
      setEditing(false);
      setError(null);
    } catch {
      setError(tr("No se pudo guardar. Reintentar"));
    } finally {
      setSaving(false);
    }
  }

  function cancel() {
    setDraft(value);
    setError(null);
    setEditing(false);
  }

  if (readOnly) {
    return (
      <div className="grid gap-1">
        <p className="text-meta text-ink-faint">{label}</p>
        <p
          className={cn(
            "min-h-control rounded px-2 py-1.5 text-ui text-ink-muted",
            mono && "font-mono tabular-nums",
          )}
          title={readOnlyReason}
        >
          {value || emptyLabel}
        </p>
      </div>
    );
  }

  if (editing) {
    return (
      <div className="grid gap-1">
        <label className="text-meta text-ink-faint" htmlFor={`inline-${label}`}>
          {label}
        </label>
        {multiline ? (
          <Textarea
            id={`inline-${label}`}
            ref={inputRef as React.RefObject<HTMLTextAreaElement>}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                cancel();
              }
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                commit();
              }
            }}
            onBlur={() => {
              if (!saving) void commit();
            }}
            placeholder={placeholder}
            disabled={saving}
            aria-invalid={!!error}
            className="min-h-20"
          />
        ) : (
          <Input
            id={`inline-${label}`}
            ref={inputRef as React.RefObject<HTMLInputElement>}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                cancel();
              }
              if (e.key === "Enter") {
                e.preventDefault();
                void commit();
              }
            }}
            onBlur={() => {
              if (!saving) void commit();
            }}
            placeholder={placeholder}
            disabled={saving}
            aria-invalid={!!error}
            className={cn(mono && "font-mono tabular-nums")}
          />
        )}
        {error ? (
          <p className="text-[12px] leading-4 text-danger" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="grid gap-1">
      <p className="text-meta text-ink-faint">{label}</p>
      <button
        type="button"
        onClick={() => setEditing(true)}
        className={cn(
          "min-h-control w-full rounded px-2 py-1.5 text-left text-ui transition-opacity duration-100",
          "hover:bg-surface-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent",
          value ? "text-ink" : "text-ink-faint",
          mono && "font-mono tabular-nums",
        )}
      >
        {value || emptyLabel}
      </button>
    </div>
  );
}
