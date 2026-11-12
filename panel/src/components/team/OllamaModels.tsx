"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Cpu, Download, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ToolIcon } from "@/components/runs/ToolIcon";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n/text";

type OllamaModel = {
  name: string;
  sizeBytes: number | null;
  parameters: string | null;
  quantization: string | null;
  cloud: boolean;
  tools: boolean | null;
  loaded: { gpuPercent: number | null; context: number | null } | null;
};
type OllamaState = {
  url: string;
  ok: boolean;
  detail: string;
  models: OllamaModel[];
  suggested: { name: string; vramGb: number; use: string }[];
};

const gb = (n: number | null) => (n ? `${(n / 1024 ** 3).toFixed(1)} GB` : "");

async function fetchOllama(url: string): Promise<OllamaState> {
  const res = await fetch(`/api/ollama${url ? `?url=${encodeURIComponent(url)}` : ""}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.message ?? tr("No se pudo consultar Ollama"));
  return data;
}

/** Botón "Modelos de Ollama" (Calidad y límites): abre el administrador de modelos del servidor. */
export function OllamaModelsButton({ url }: { url: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="outline" size="sm" className="mt-2 gap-1.5" onClick={() => setOpen(true)}>
        <ToolIcon tool="ollama" size={13} />
        {tr("Modelos de Ollama")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl border border-line bg-popover shadow-float sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="text-[15px] font-medium text-ink">{tr("Modelos de Ollama")}</DialogTitle>
            <DialogDescription className="text-ui text-ink-muted">
              {tr("Los que bajes aparecen en el selector de modelos de OpenCode, Codex y Claude Code, en el grupo “Locales”.")}
            </DialogDescription>
          </DialogHeader>
          {open ? <OllamaModels url={url} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Administrador de modelos: ver los bajados (y si cargan en la placa de video), bajar otros y borrar. */
export function OllamaModels({ url }: { url: string }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["ollama-models", url], queryFn: () => fetchOllama(url), staleTime: 10_000 });
  const [name, setName] = useState("");
  const [pulling, setPulling] = useState<{ model: string; status: string; percent: number | null } | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  function refreshAll() {
    void qc.invalidateQueries({ queryKey: ["ollama-models"] });
    // El selector de modelos de los agentes vuelve a pedir la lista (ahí aparecen como ollama/<modelo>)
    void qc.invalidateQueries({ queryKey: ["tool-models"] });
  }

  async function pull(model: string) {
    const m = model.trim();
    if (!m || pulling) return;
    setPulling({ model: m, status: "empezando", percent: null });
    try {
      const res = await fetch("/api/ollama", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url, model: m }) });
      if (!res.ok || !res.body) throw new Error((await res.json().catch(() => ({}))).message ?? tr("No se pudo bajar el modelo"));
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let pending = "";
      let finished = false;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        pending += decoder.decode(value, { stream: true });
        const lines = pending.split("\n");
        pending = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const ev = JSON.parse(line);
          if (ev.error) throw new Error(ev.error);
          if (ev.done) finished = true;
          else setPulling({ model: m, status: ev.status, percent: ev.percent });
        }
      }
      if (!finished) throw new Error(tr("La descarga se cortó antes de terminar"));
      toast.success(tr("{m} listo: elegilo en un agente como ollama/{m}", { m }));
      setName("");
      refreshAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setPulling(null);
    }
  }

  async function remove(model: string) {
    if (!window.confirm(tr("¿Borrar {model} del servidor de Ollama? Libera el disco; si un agente lo usa, vas a tener que bajarlo de nuevo.", { model }))) return;
    setDeleting(model);
    try {
      const res = await fetch(`/api/ollama?model=${encodeURIComponent(model)}${url ? `&url=${encodeURIComponent(url)}` : ""}`, { method: "DELETE" });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message ?? tr("No se pudo borrar"));
      toast.success(tr("{model} borrado", { model }));
      refreshAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setDeleting(null);
    }
  }

  const data = q.data;
  const have = new Set(data?.models.map((m) => m.name) ?? []);
  const ideas = (data?.suggested ?? []).filter((s) => !have.has(s.name));

  return (
    <div className="flex min-w-0 flex-col gap-3 px-1 pb-1">
      <div className="flex items-center justify-between gap-2 text-meta text-ink-muted">
        <span className="min-w-0 truncate font-mono">{data?.url ?? (url || tr("esta PC"))}</span>
        <button
          type="button"
          onClick={refreshAll}
          className="grid size-7 shrink-0 place-items-center rounded hover:bg-surface-hover"
          aria-label={tr("Actualizar la lista de modelos de Ollama")}
          title={tr("Actualizar")}
        >
          <RefreshCw size={13} className={cn(q.isFetching && "animate-spin")} aria-hidden />
        </button>
      </div>

      {q.isLoading ? <p className="text-ui text-ink-muted">{tr("Consultando Ollama…")}</p> : null}
      {q.isError ? <p className="text-ui text-danger">{String(q.error)}</p> : null}
      {data && !data.ok ? (
        <p className="rounded border border-warn bg-warn-tint p-2 text-meta text-warn">
          {data.detail}{tr(". Revisá que Ollama esté abierto en esa PC (y, si es otra, con OLLAMA_HOST=0.0.0.0 y el puerto 11434 abierto).")}
        </p>
      ) : null}

      {data?.ok ? (
        <ul className="flex max-h-64 flex-col divide-y divide-line overflow-y-auto rounded border border-line">
          {data.models.length === 0 ? <li className="p-3 text-ui text-ink-muted">{tr("Todavía no hay modelos bajados.")}</li> : null}
          {data.models.map((m) => (
            <li key={m.name} className="flex items-center gap-2 px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="truncate font-mono text-ui text-ink">{m.name}</div>
                <div className="text-[11px] text-ink-faint">
                  {[gb(m.sizeBytes), m.parameters, m.quantization, m.cloud ? tr("en la nube de Ollama (no es local)") : null].filter(Boolean).join(" · ")}
                </div>
                {m.tools === false ? (
                  <div className="text-[11px] text-warn">{tr("No usa herramientas: no sirve para un agente (no puede leer ni escribir archivos)")}</div>
                ) : null}
              </div>
              {m.loaded ? (
                <span
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[11px]",
                    m.loaded.gpuPercent === 100 ? "bg-accent-tint text-accent-text" : "bg-warn-tint text-warn",
                  )}
                  title={m.loaded.gpuPercent === 100 ? tr("Entero en la placa de video: rápido") : tr("Parte en la RAM: más lento (bajá el contexto o usá un modelo más chico)")}
                >
                  <Cpu size={11} aria-hidden />
                  {m.loaded.gpuPercent ?? "?"}{tr("% en la placa")}
                </span>
              ) : null}
              <button
                type="button"
                onClick={() => remove(m.name)}
                disabled={deleting === m.name}
                className="grid size-7 shrink-0 place-items-center rounded text-ink-muted hover:bg-surface-hover hover:text-danger disabled:opacity-50"
                aria-label={tr("Borrar {name}", { name: m.name })}
                title={tr("Borrar del servidor")}
              >
                {deleting === m.name ? <Loader2 size={13} className="animate-spin" aria-hidden /> : <Trash2 size={13} aria-hidden />}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {data?.ok ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void pull(name);
          }}
        >
          <label htmlFor="ollama-pull" className="text-meta font-medium text-ink">
            {tr("Bajar un modelo")}
          </label>
          <div className="flex gap-2">
            <Input
              id="ollama-pull"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={tr("cualquiera de ollama.com/library, ej. qwen3:8b")}
              className="font-mono"
              disabled={Boolean(pulling)}
            />
            <Button type="submit" size="sm" className="gap-1.5" disabled={!name.trim() || Boolean(pulling)}>
              <Download size={13} aria-hidden />
              {tr("Bajar")}
            </Button>
          </div>
          {pulling ? (
            <div className="flex flex-col gap-1" aria-live="polite">
              <div className="flex justify-between text-[11px] text-ink-muted">
                <span className="truncate">
                  {pulling.model}: {pulling.status}
                </span>
                <span>{pulling.percent !== null ? `${pulling.percent}%` : ""}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded bg-surface-sunk">
                <div className="h-full bg-accent transition-[width]" style={{ width: `${pulling.percent ?? 0}%` }} />
              </div>
              <span className="text-[11px] text-ink-faint">{tr("Son varios GB: puede tardar. No cierres esta ventana.")}</span>
            </div>
          ) : null}
          {ideas.length && !pulling ? (
            <div className="flex flex-col gap-1">
              <span className="text-[11px] text-ink-faint">{tr("Sugeridos (memoria aproximada de placa con 16k de contexto):")}</span>
              <div className="flex flex-wrap gap-1.5">
                {ideas.map((s) => (
                  <button
                    key={s.name}
                    type="button"
                    onClick={() => setName(s.name)}
                    title={s.use}
                    className="rounded border border-line-strong px-1.5 py-0.5 font-mono text-[11px] text-ink-muted hover:bg-surface-hover hover:text-ink"
                  >
                    {s.name} · ~{s.vramGb} GB
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </form>
      ) : null}
    </div>
  );
}
