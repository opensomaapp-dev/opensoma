"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BatteryLow } from "lucide-react";
import { TOOL_NAMES } from "@/lib/tools";
import { useCada } from "@/lib/live/live";
import { tr } from "@/i18n/text";

const TOOL_LABEL: Record<string, string> = { ...TOOL_NAMES, ollama: tr("Ollama (local)") };
type Limits = { exhausted: Record<string, { until: number; message: string }> };

/** Planes sin uso ahora (y hasta cuándo): el equipo sigue con las otras herramientas o espera. */
export function ToolLimitsBanner() {
  // Con los avisos de cambios conectados, preguntar es solo el respaldo (ver lib/live/live.tsx)
  const cada = useCada();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["tool-limits"],
    queryFn: async (): Promise<Limits> => (await fetch("/api/tools/limits")).json(),
    refetchInterval: cada(30_000),
  });
  const items = Object.entries(q.data?.exhausted ?? {});
  if (!items.length) return null;
  return (
    <section className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded border border-warn bg-warn-tint px-4 py-2.5 text-ui text-ink" role="status">
      <BatteryLow size={16} className="text-warn" aria-hidden />
      {items.map(([tool, v]) => (
        <span key={tool} className="flex items-center gap-2">
          <span>
            <strong>{limitLabel(tool)}</strong> {tr("sin uso hasta las")}{" "}
            {new Date(v.until).toLocaleTimeString([], { hourCycle: "h23", hour: "2-digit", minute: "2-digit" })}
          </span>
          <button
            type="button"
            className="text-meta font-medium text-accent hover:underline"
            title={tr("Si ya tenés uso de nuevo (por ejemplo, mejoraste el plan)")}
            onClick={async () => {
              const res = await fetch(`/api/tools/limits?tool=${tool}`, { method: "DELETE" });
              qc.setQueryData(["tool-limits"], await res.json());
            }}
          >
            {tr("Ya tengo uso")}
          </button>
        </span>
      ))}
      <span className="text-meta text-ink-muted">{tr("Mientras tanto trabajan las otras herramientas instaladas.")}</span>
    </section>
  );
}

/** "opencode@openrouter/x:free" (agotado solo ese modelo) → "OpenCode · openrouter/x:free" */
function limitLabel(key: string) {
  const [tool, model] = key.split("@");
  return model ? `${TOOL_LABEL[tool] ?? tool} · ${model}` : (TOOL_LABEL[tool] ?? tool);
}
