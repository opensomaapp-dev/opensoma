"use client";

import { Sparkles } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToolIcon } from "@/components/runs/ToolIcon";
import { cn } from "@/lib/utils";
import type { Tool } from "@/types/run";
import { tr } from "@/i18n/text";

const AUTO = "__auto__";

/**
 * Selector de herramienta de IA con el logo de cada una (un <select> nativo no puede mostrar íconos).
 * `value` vacío = la opción automática (`autoLabel`, ej. "Tu agente por defecto"), si se ofrece.
 */
export function ToolSelect({
  value,
  onChange,
  tools,
  autoLabel,
  autoTool,
  className,
  size = "md",
  ariaLabel = tr("Herramienta"),
}: {
  value: string;
  onChange: (tool: string) => void;
  tools: { id: string; name: string }[];
  /** Texto de la opción automática; sin él no se ofrece */
  autoLabel?: string;
  /** Herramienta que usa la opción automática (para su ícono) */
  autoTool?: string | null;
  className?: string;
  size?: "sm" | "md";
  ariaLabel?: string;
}) {
  const label = (v: string) => {
    if (v === AUTO) {
      return (
        <span className="flex min-w-0 items-center gap-2">
          {autoTool ? <ToolIcon tool={autoTool as Tool} size={16} /> : <Sparkles size={16} className="text-accent" aria-hidden />}
          <span className="truncate">{autoLabel}</span>
        </span>
      );
    }
    const t = tools.find((x) => x.id === v);
    return (
      <span className="flex min-w-0 items-center gap-2">
        <ToolIcon tool={v as Tool} size={16} />
        <span className="truncate">{t?.name ?? v}</span>
      </span>
    );
  };
  const current = value || (autoLabel ? AUTO : (tools[0]?.id ?? ""));
  return (
    <Select value={current} onValueChange={(v) => onChange(v === AUTO || v === null ? "" : String(v))}>
      <SelectTrigger
        aria-label={ariaLabel}
        className={cn("w-full justify-between rounded border-line-strong bg-surface text-ink", size === "sm" ? "h-7 text-meta" : "h-control text-ui", className)}
      >
        <SelectValue>{(v: string) => (v ? label(v) : <span className="text-ink-faint">{tr("Elegí una herramienta")}</span>)}</SelectValue>
      </SelectTrigger>
      <SelectContent className="border border-line bg-popover">
        {autoLabel ? (
          <SelectItem value={AUTO} className="py-1.5 text-ui">
            {label(AUTO)}
          </SelectItem>
        ) : null}
        {tools.map((t) => (
          <SelectItem key={t.id} value={t.id} className="py-1.5 text-ui">
            {label(t.id)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
