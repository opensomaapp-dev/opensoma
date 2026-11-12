"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Info, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { TOOL_NAMES as CATALOG_NAMES } from "@/lib/tools";
import type { ToolId } from "@/types/team";
import { tr } from "@/i18n/text";

type ToolModels = {
  tool: ToolId;
  installed: boolean;
  models: { id: string; label: string; group: string }[];
  source: string;
  note: string | null;
  /** Herramientas que pueden usar modelos locales: cómo está Ollama (aunque no responda). */
  local?: { ok: boolean; url: string; count: number; detail: string };
  /** OpenCode: si está cargada la clave de OpenRouter (sin ella no aparecen sus modelos). */
  openrouter?: { key: boolean };
};

const TOOL_NAMES: Record<string, string> = { ...CATALOG_NAMES, ollama: tr("Ollama (local)") };
const CUSTOM = "__custom__";

async function fetchModels(tool: ToolId, refresh = false, ollamaUrl = ""): Promise<ToolModels> {
  const qs = new URLSearchParams({ tool, ...(refresh ? { refresh: "1" } : {}), ...(ollamaUrl ? { ollama: ollamaUrl } : {}) });
  const res = await fetch(`/api/tools/models?${qs}`);
  if (!res.ok) throw new Error(tr("No se pudieron leer los modelos"));
  return res.json();
}

/**
 * Selector de modelo: la lista se la pide a la herramienta instalada (OpenCode: `opencode models`,
 * Claude Code: los alias de su ayuda, Cursor: `agent models`). Vacío = automático (el que use la herramienta).
 */
export function ModelPicker({
  tool,
  value,
  onChange,
  id,
  size = "sm",
  ollamaUrl = "",
  compact = false,
}: {
  tool: ToolId;
  value: string;
  onChange: (model: string) => void;
  id?: string;
  size?: "sm" | "md";
  /** Servidor de Ollama del equipo (Calidad y límites); vacío = esta PC */
  ollamaUrl?: string;
  /** En una tarjeta angosta: la nota de la herramienta va en un ícono (al pasar el mouse), no como texto debajo */
  compact?: boolean;
}) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["tool-models", tool, ollamaUrl], queryFn: () => fetchModels(tool, false, ollamaUrl), staleTime: 60 * 60 * 1000 });
  const local = q.data?.local;
  const [refreshing, setRefreshing] = useState(false);
  const models = q.data?.models ?? [];
  const known = models.some((m) => m.id === value);
  const [typing, setTyping] = useState(false);
  const custom = typing || (Boolean(value) && !known && !q.isLoading);

  async function refresh() {
    setRefreshing(true);
    try {
      qc.setQueryData(["tool-models", tool, ollamaUrl], await fetchModels(tool, true, ollamaUrl));
    } finally {
      setRefreshing(false);
    }
  }

  const groups = [...new Set(models.map((m) => m.group))];
  const control = size === "sm" ? "h-7 text-meta" : "h-control text-ui";

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex min-w-0 items-center gap-1">
        {custom ? (
          <input
            id={id}
            autoFocus={typing}
            value={value}
            onChange={(e) => onChange(e.target.value.trim())}
            onBlur={() => setTyping(false)}
            placeholder={tool === "opencode" ? tr("proveedor/modelo u ollama/modelo") : tool === "codex" || tool === "claude-code" ? tr("modelo u ollama/modelo") : tr("nombre del modelo")}
            className={cn("min-w-0 flex-1 rounded border border-line-strong bg-surface px-1.5 text-ink placeholder:text-ink-faint", control)}
          />
        ) : (
          <select
            id={id}
            value={value}
            onChange={(e) => {
              if (e.target.value === CUSTOM) {
                setTyping(true);
                onChange("");
              } else onChange(e.target.value);
            }}
            className={cn("min-w-0 flex-1 rounded border border-line-strong bg-surface px-1.5 text-ink", control)}
          >
            <option value="">{tr("Automático (el de {v1})", { v1: TOOL_NAMES[tool] })}</option>
            {q.isLoading ? <option disabled>{tr("Buscando modelos…")}</option> : null}
            {groups.map((g) => (
              <optgroup key={g} label={g}>
                {models
                  .filter((m) => m.group === g)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
              </optgroup>
            ))}
            {local && (!local.ok || local.count === 0) ? (
              <optgroup label={tr("Locales · Ollama (gratis)")}>
                <option disabled>{!local.ok ? tr("Ollama no responde en {url}", { url: local.url }) : tr("Ollama no tiene modelos en {url}", { url: local.url })}</option>
              </optgroup>
            ) : null}
            <option value={CUSTOM}>{tr("Otro… (escribirlo)")}</option>
          </select>
        )}
        {compact && q.data?.note ? (
          <span title={q.data.note} aria-label={q.data.note} className="grid size-7 shrink-0 place-items-center text-ink-faint">
            <Info size={12} aria-hidden />
          </span>
        ) : null}
        <button
          type="button"
          onClick={() => (custom ? (setTyping(false), onChange("")) : void refresh())}
          disabled={refreshing}
          title={custom ? tr("Volver a la lista") : tr("Volver a preguntarle a la herramienta qué modelos tiene")}
          aria-label={custom ? tr("Volver a la lista de modelos") : tr("Actualizar la lista de modelos")}
          className="grid size-7 shrink-0 place-items-center rounded text-ink-muted hover:bg-surface-hover disabled:opacity-50"
        >
          <RefreshCw size={12} className={cn(refreshing && "animate-spin")} aria-hidden />
        </button>
      </div>
      {q.data?.note ? (
        compact ? null : <span className="text-[11px] text-ink-faint">{q.data.note}</span>
      ) : null}
      {size === "md" && local && !local.ok ? (
        <span className="text-[11px] text-ink-faint">
          {tr("Modelos locales gratis: abrí Ollama en esta PC, o en Equipo → Calidad y límites poné la dirección de otra PC con placa de video, y tocá ↻.")}
        </span>
      ) : null}
      {size === "md" && local?.ok && local.count === 0 ? (
        <span className="text-[11px] text-ink-faint">{tr("Ollama responde pero no tiene modelos: bajá uno (por ejemplo: ollama pull qwen3:4b) y tocá ↻.")}</span>
      ) : null}
      {value.startsWith("openrouter/") ? (
        <span className="text-[11px] text-ink-faint">
          {value.endsWith(":free")
            ? tr("OpenRouter gratis: no gasta, pero tiene un tope de pedidos por día (con el respaldo, el equipo sigue con otra herramienta).")
            : tr("OpenRouter: se paga por uso con tu crédito de OpenRouter.")}
          {q.data?.openrouter && !q.data.openrouter.key ? (
            <>
              {" "}
              <a href="/keys" className="text-danger underline">
                {tr("Falta la clave OPENROUTER_API_KEY: cargala en Claves.")}
              </a>
            </>
          ) : null}
        </span>
      ) : null}
      {size === "md" && tool === "opencode" && q.data?.openrouter && !q.data.openrouter.key && !value.startsWith("openrouter/") ? (
        <span className="text-[11px] text-ink-faint">
          {tr("Con una clave de OpenRouter (en")} <a href="/keys" className="underline">{tr("Claves")}</a>{tr(") aparecen cientos de modelos más, algunos gratis.")}
        </span>
      ) : null}
      {value.startsWith("ollama/") ? (
        <span className="text-[11px] text-ink-faint">
          {tr("Modelo local de Ollama: gratis y privado, sin respaldo (no se agota).")}
          {tool === "claude-code" ? " " + tr("Claude Code con Ollama es experimental: Anthropic no lo soporta oficialmente.") : ""}
        </span>
      ) : null}
    </div>
  );
}
