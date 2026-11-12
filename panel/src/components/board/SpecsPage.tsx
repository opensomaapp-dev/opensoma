"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ExternalLink, FileText, Pencil, Plus, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { type SpecItem, listSpecs, saveSpec, setSpecStatus } from "@/lib/api/board";
import { cn } from "@/lib/utils";
import { Markdown } from "./Markdown";
import { Loading } from "@/components/feedback/Loading";
import { useCada } from "@/lib/live/live";
import { tr, intlLocale } from "@/i18n/text";

const NEW = "__nueva";

/** Especificaciones del proyecto (specs/<área>/<nombre>.md): leer, editar y aprobar. */
export function SpecsPage() {
  // Con los avisos de cambios conectados, preguntar es solo el respaldo (ver lib/live/live.tsx)
  const cada = useCada();
  const qc = useQueryClient();
  const specs = useQuery({ queryKey: ["specs"], queryFn: listSpecs, refetchInterval: cada(5000) });
  const [picked, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  const items = useMemo(() => specs.data?.items ?? [], [specs.data]);
  const areas = useMemo(() => [...new Set(items.map((s) => s.area))], [items]);
  // Sin selección: la primera
  const selected = picked ?? items[0]?.id ?? null;
  const current = items.find((s) => s.id === selected) ?? null;

  const status = useMutation({
    mutationFn: ({ id, to }: { id: string; to: "borrador" | "aprobada" }) => setSpecStatus(id, to),
    onSuccess: (s) => {
      qc.invalidateQueries({ queryKey: ["specs"] });
      toast.success(s.status === "aprobada" ? tr("Aprobada {id}", { id: s.id }) : tr("{id} volvió a borrador", { id: s.id }));
    },
    onError: (err) => toast.error(String(err instanceof Error ? err.message : err)),
  });

  if (specs.isError) return <p className="p-6 text-ui text-danger">{String(specs.error)}</p>;
  if (!specs.data) return <Loading className="p-6" label={tr("Cargando especificaciones…")} />;

  return (
    <div className="flex h-full min-h-0">
      <nav className="flex w-[300px] shrink-0 flex-col border-r border-line bg-panel" aria-label={tr("Especificaciones")}>
        <div className="flex items-center gap-2 border-b border-line p-4">
          <h1 className="flex-1 text-[18px] font-semibold text-ink">{tr("Especificaciones")}</h1>
          <Button size="sm" onClick={() => (setSelected(NEW), setEditing(true))}>
            <Plus aria-hidden /> {tr("Nueva")}
          </Button>
        </div>
        <div className="flex-1 overflow-y-auto p-2">
          {items.length === 0 && (
            <p className="p-2 text-meta text-ink-faint">
              {tr("Todavía no hay. Las escribe el rol que las produce (por ejemplo un analista) o las creás acá.")}
            </p>
          )}
          {areas.map((a) => (
            <div key={a} className="mb-3">
              <p className="px-2 pb-1 text-meta font-medium uppercase text-ink-faint">{a}</p>
              {items
                .filter((s) => s.area === a)
                .map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => (setSelected(s.id), setEditing(false))}
                    className={cn(
                      "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-ui",
                      s.id === selected ? "bg-surface-hover font-medium text-ink" : "text-ink-muted hover:bg-surface-hover hover:text-ink",
                    )}
                  >
                    <FileText size={14} className="shrink-0" aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{s.title}</span>
                    <StatusDot status={s.status} />
                  </button>
                ))}
            </div>
          ))}
        </div>
      </nav>

      <div className="min-w-0 flex-1 overflow-y-auto bg-panel">
        {selected === NEW ? (
          <Editor
            key="nueva"
            onCancel={() => (setSelected(items[0]?.id ?? null), setEditing(false))}
            onSaved={(s) => (setSelected(s.id), setEditing(false))}
          />
        ) : current && editing ? (
          <Editor key={current.id} spec={current} onCancel={() => setEditing(false)} onSaved={() => setEditing(false)} />
        ) : current ? (
          <article className="mx-auto max-w-3xl p-6">
            <header className="mb-4 flex flex-wrap items-start gap-3 border-b border-line pb-4">
              <div className="min-w-0 flex-1">
                <p className="font-mono text-meta text-ink-faint">specs/{current.id}.md</p>
                <h2 className="text-[20px] font-semibold text-ink">{current.title}</h2>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-meta text-ink-muted">
                  <StatusLabel status={current.status} />
                  {current.updatedAt && <span>{tr("· actualizada")} {new Date(current.updatedAt).toLocaleString(intlLocale(), { dateStyle: "short", timeStyle: "short", hourCycle: "h23" })}</span>}
                  {current.source && <Source value={current.source} />}
                </p>
              </div>
              <div className="flex gap-2">
                <Button variant="secondary" onClick={() => setEditing(true)}>
                  <Pencil aria-hidden /> {tr("Editar")}
                </Button>
                {current.status === "aprobada" ? (
                  <Button variant="secondary" disabled={status.isPending} onClick={() => status.mutateAsync({ id: current.id, to: "borrador" }).catch(() => {})}>
                    <RotateCcw aria-hidden /> {tr("Volver a borrador")}
                  </Button>
                ) : (
                  <Button disabled={status.isPending} onClick={() => status.mutateAsync({ id: current.id, to: "aprobada" }).catch(() => {})}>
                    <CheckCircle2 aria-hidden /> {tr("Aprobar")}
                  </Button>
                )}
              </div>
            </header>
            <Markdown text={current.content} />
          </article>
        ) : (
          <p className="p-6 text-ui text-ink-muted">{tr("Elegí una especificación.")}</p>
        )}
      </div>
    </div>
  );
}

function StatusDot({ status }: { status: SpecItem["status"] }) {
  return <span className={cn("size-2 shrink-0 rounded-full", status === "aprobada" ? "bg-ok" : "bg-warn")} title={status} aria-label={status} />;
}

function StatusLabel({ status }: { status: SpecItem["status"] }) {
  return (
    <span className={cn("rounded-full border px-2", status === "aprobada" ? "border-ok text-ok" : "border-warn text-warn")}>
      {status === "aprobada" ? tr("Aprobada") : tr("Borrador")}
    </span>
  );
}

function Source({ value }: { value: string }) {
  if (/^https?:\/\//.test(value)) {
    return (
      <a href={value} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent hover:underline">
        {tr("fuente")} <ExternalLink size={12} aria-hidden />
      </a>
    );
  }
  return <span>{tr("· fuente:")} {value}</span>;
}

const TEMPLATE = "# Título\n\n## Propósito\n\nQué resuelve y para quién.\n";

function Editor({ spec, onCancel, onSaved }: { spec?: SpecItem; onCancel: () => void; onSaved: (s: SpecItem) => void }) {
  const qc = useQueryClient();
  const [id, setId] = useState(spec?.id ?? "");
  const [content, setContent] = useState(spec?.content ?? TEMPLATE);
  const [source, setSource] = useState(spec?.source ?? "");
  const save = useMutation({
    mutationFn: () => saveSpec({ id: id.trim(), content, source: source.trim() || null }),
    onSuccess: (s) => {
      qc.invalidateQueries({ queryKey: ["specs"] });
      toast.success(spec && spec.content !== s.content && spec.status === "aprobada" ? tr("Guardada {id} (volvió a borrador)", { id: s.id }) : tr("Guardada {id}", { id: s.id }));
      onSaved(s);
    },
    onError: (err) => toast.error(String(err instanceof Error ? err.message : err)),
  });
  return (
    <form
      className="mx-auto flex h-full max-w-4xl flex-col gap-3 p-6"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <div className="flex flex-wrap gap-3">
        <label className="flex min-w-[220px] flex-1 flex-col gap-1 text-meta text-ink-muted">
          {tr("Id (área/nombre)")}
          <Input value={id} onChange={(e) => setId(e.target.value)} placeholder="usuarios/alta" disabled={Boolean(spec)} autoFocus={!spec} />
        </label>
        <label className="flex min-w-[220px] flex-1 flex-col gap-1 text-meta text-ink-muted">
          {tr("Fuente (opcional)")}
          <Input value={source} onChange={(e) => setSource(e.target.value)} placeholder={tr("Link de Notion, archivo…")} />
        </label>
      </div>
      <Textarea
        value={content}
        onChange={(e) => setContent(e.target.value)}
        className="min-h-[420px] flex-1 font-mono text-[12px] leading-[18px]"
        aria-label={tr("Contenido en Markdown")}
        spellCheck={false}
      />
      {spec?.status === "aprobada" && <p className="text-meta text-warn">{tr("Si cambiás el contenido, vuelve a borrador hasta que la apruebes de nuevo.")}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          {tr("Cancelar")}
        </Button>
        <Button type="submit" disabled={save.isPending || !id.trim() || !content.trim()}>
          {tr("Guardar")}
        </Button>
      </div>
    </form>
  );
}
