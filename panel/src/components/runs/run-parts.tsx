"use client";

import { cn } from "@/lib/utils";
import type { RunStatus, TaskStatus, Tool } from "@/types/run";
import { ToolIcon } from "./ToolIcon";
import { TOOL_NAMES } from "@/lib/tools";
import { tr, intlLocale } from "@/i18n/text";

// Todas las del catálogo (Gemini, Droid, Amp…), no solo las verificadas
export const TOOL_LABEL: Record<Tool, string> = TOOL_NAMES;

/** Cada herramienta con su color, para reconocerla de un vistazo en todo el panel (las del catálogo: neutro). */
const TOOL_CLASS: Record<string, string> = {
  "claude-code": "border-[#d9a384] bg-[#fbeee6] text-[#8a3f16] dark:border-[#7a4a30] dark:bg-[#3a2418] dark:text-[#f0b894]",
  opencode: "border-line-strong bg-surface-sunk text-ink dark:bg-surface-hover",
  cursor: "border-[#9aa7c7] bg-[#e9edf7] text-[#2c3b63] dark:border-[#4a5578] dark:bg-[#1f2640] dark:text-[#b9c6ec]",
  kiro: "border-[#b994ff] bg-[#f1e9ff] text-[#4b1fa3] dark:border-[#5b3a99] dark:bg-[#251a3d] dark:text-[#cdb3ff]",
  copilot: "border-[#d0d7de] bg-[#f6f8fa] text-[#1f2328] dark:border-[#3d444d] dark:bg-[#151b23] dark:text-[#f0f6fc]",
  codex: "border-[#a9b8d6] bg-[#eef2fa] text-[#1f3a6e] dark:border-[#3d4f73] dark:bg-[#18213a] dark:text-[#b9c8ea]",
  ollama: "border-[#a7c4a0] bg-[#eef6ec] text-[#2f5a28] dark:border-[#3f5e39] dark:bg-[#1b2a19] dark:text-[#b6dcae]",
};

export function ToolBadge({ tool, model, className }: { tool: Tool; model?: string | null; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center gap-1 rounded border px-1.5 text-[11px] font-medium leading-none whitespace-nowrap",
        TOOL_CLASS[tool] ?? "border-line bg-surface-sunk text-ink",
        className,
      )}
    >
      <ToolIcon tool={tool} size={12} />
      {TOOL_LABEL[tool] ?? tool}
      {model ? <span className="font-normal opacity-75">· {model}</span> : null}
    </span>
  );
}

const RUN_STATUS: Record<RunStatus, { label: string; className: string }> = {
  starting: { label: tr("Arrancando"), className: "bg-neutral-tint text-ink-muted" },
  running: { label: tr("Trabajando"), className: "bg-accent-tint text-accent-text" },
  waiting_approval: { label: tr("Esperando tu aprobación"), className: "bg-warn-tint text-warn" },
  done: { label: tr("Terminada"), className: "bg-ok-tint text-ok" },
  failed: { label: tr("Falló"), className: "bg-danger-tint text-danger" },
  stopped: { label: tr("Detenida"), className: "bg-danger-tint text-danger" },
  blocked: { label: tr("Bloqueada"), className: "bg-danger-tint text-danger" },
};

export function RunStatusBadge({ status }: { status: RunStatus }) {
  const s = RUN_STATUS[status] ?? RUN_STATUS.starting;
  return (
    <span className={cn("inline-flex h-6 items-center gap-1.5 rounded px-2 text-[12px] font-medium", s.className)}>
      {status === "running" ? <span className="size-1.5 animate-pulse rounded-full bg-current" aria-hidden /> : null}
      {s.label}
    </span>
  );
}

export const TASK_COLUMNS: { status: TaskStatus; label: string }[] = [
  { status: "pending", label: tr("Pendientes") },
  { status: "running", label: tr("En curso") },
  { status: "done", label: tr("Integradas") },
  { status: "blocked", label: tr("Bloqueadas") },
];


export function formatDuration(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return tr("{m} min {v2} s", { m, v2: s % 60 });
  return tr("{v1} h {v2} min", { v1: Math.floor(m / 60), v2: m % 60 });
}

export function formatClock(iso: string) {
  return new Date(iso).toLocaleTimeString(intlLocale(), {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}
