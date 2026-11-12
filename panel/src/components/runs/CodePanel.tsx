"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Copy, FileDiff, FolderOpen, MessageSquareWarning, PenLine } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { type ReviewComment, getRunCode, openRunFolder, requestChanges } from "@/lib/api/runs";
import { ReviewablePatch } from "./ReviewablePatch";
import { cn } from "@/lib/utils";
import type { RunState } from "@/types/run";
import { Loading } from "@/components/feedback/Loading";
import { tr } from "@/i18n/text";

/**
 * Cambios que está haciendo el equipo (código, documentos o lo que sea): por tarea o lo ya integrado.
 * Muestra archivos, cambios y lo que un agente está escribiendo en este momento.
 */
export function CodePanel({
  state,
  selected,
  onSelect,
}: {
  state: RunState;
  selected: string | null;
  onSelect: (task: string | null) => void;
}) {
  const running = state.status === "running";
  const tasks = Object.values(state.tasks);
  const [file, setFile] = useState<string | null>(null);
  const code = useQuery({
    queryKey: ["run-code", state.id, selected],
    queryFn: () => getRunCode(state.id, selected),
    refetchInterval: running ? 5000 : false,
  });

  const shownPatch = useMemo(() => {
    const patch = code.data?.patch ?? "";
    if (!file) return patch;
    // Solo el bloque del archivo elegido
    return patch
      .split(/(?=^diff --git )/m)
      .filter((block) => block.startsWith(`diff --git a/${file} `) || block.includes(` b/${file}\n`))
      .join("");
  }, [code.data?.patch, file]);

  const writing = code.data?.files.filter((f) => f.state === "working").length ?? 0;

  // Revisión: comentarios por lo que se está mirando (una tarea o todo lo integrado) hasta pedir los cambios
  const key = selected ?? "__corrida";
  const [comments, setComments] = useState<Record<string, ReviewComment[]>>({});
  const mine = comments[key] ?? [];
  const selectedTask = selected ? state.tasks[selected] : null;
  const canComment = selectedTask?.status !== "running";
  const [sending, setSending] = useState(false);
  const send = async () => {
    setSending(true);
    try {
      const r = await requestChanges(state.id, selected, mine);
      setComments((c) => ({ ...c, [key]: [] }));
      toast.success(
        tr("Creada {taskId} para {role}.", { taskId: r.taskId, role: r.role }) + " " +
          (r.alive ? tr("El equipo la toma antes de terminar.") : r.otherWorking ? tr("Otra sesión está trabajando en el proyecto: se hacen cuando retomes esta (una sesión a la vez).") : r.waiting ? tr("Se hace cuando apruebes y la sesión siga.") : r.resumed ? tr("La sesión se retomó.") : ""),
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <section aria-label={tr("Cambios")} className="rounded-container border border-line bg-panel">
      <header className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <FileDiff size={16} className="text-accent" aria-hidden />
        <h2 className="mr-auto text-[15px] font-semibold text-ink">{tr("Cambios")}</h2>
        {code.data?.exists ? (
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                try {
                  await openRunFolder(state.id, selected);
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : String(err));
                }
              }}
            >
              <FolderOpen aria-hidden /> {tr("Abrir carpeta")}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={async () => {
                await navigator.clipboard.writeText(code.data!.dir);
                toast.success(tr("Ruta copiada"));
              }}
            >
              <Copy aria-hidden /> {tr("Copiar ruta")}
            </Button>
          </>
        ) : null}
      </header>

      <div className="flex flex-wrap gap-1.5 border-b border-line px-4 py-2">
        <Chip active={selected === null} onClick={() => (onSelect(null), setFile(null))}>
          {tr("Todo lo de esta sesión")}
        </Chip>
        {tasks.map((t) => (
          <Chip key={t.id} active={selected === t.id} onClick={() => (onSelect(t.id), setFile(null))} title={t.title}>
            <span className={cn("size-1.5 rounded-full", t.status === "done" ? "bg-ok" : t.status === "running" ? "animate-pulse bg-accent" : t.status === "blocked" ? "bg-danger" : "bg-ink-faint")} />
            {t.id}
          </Chip>
        ))}
      </div>

      {code.isLoading ? (
        <Loading className="p-4" label={tr("Leyendo los cambios…")} />
      ) : !code.data?.exists ? (
        <p className="p-4 text-ui text-ink-muted">{selected ? tr("Esta tarea todavía no empezó.") : tr("Todavía no hay nada integrado.")}</p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)]">
          <div className="border-b border-line lg:border-b-0 lg:border-r">
            <p className="break-all px-4 pt-3 font-mono text-[11px] text-ink-faint">{code.data.dir}</p>
            <p className="px-4 pb-2 pt-1 text-meta text-ink-muted">
              {code.data.files.length} {tr("archivo(s)")} {selected ? tr("cambiados por esta tarea") : tr("cambiados desde {base}", { base: code.data.base })}
              {writing ? <span className="text-accent-text"> · {writing} {tr("escribiéndose ahora")}</span> : null}
            </p>
            <ul className="max-h-[480px] overflow-auto px-2 pb-2">
              {file ? (
                <li>
                  <button type="button" onClick={() => setFile(null)} className="w-full rounded px-2 py-1 text-left text-meta text-accent hover:bg-surface-hover">
                    {tr("← Ver todos los cambios")}
                  </button>
                </li>
              ) : null}
              {code.data.files.map((f) => (
                <li key={f.path}>
                  <button
                    type="button"
                    onClick={() => setFile(f.path)}
                    className={cn("flex w-full items-center gap-2 rounded px-2 py-1 text-left hover:bg-surface-hover", file === f.path && "bg-accent-tint")}
                    title={f.path}
                  >
                    {f.state === "working" ? <PenLine size={12} className="shrink-0 text-accent-text" aria-label={tr("escribiéndose")} /> : null}
                    <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-ink" dir="rtl">
                      {f.path}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-ok">+{f.added}</span>
                    {f.removed ? <span className="shrink-0 font-mono text-[11px] text-danger">−{f.removed}</span> : null}
                  </button>
                </li>
              ))}
              {!code.data.files.length ? <li className="px-2 py-1 text-meta text-ink-faint">{tr("Sin cambios todavía.")}</li> : null}
            </ul>
          </div>
          <ReviewablePatch
            patch={shownPatch}
            comments={mine}
            canComment={canComment}
            onAdd={(c) => setComments((all) => ({ ...all, [key]: [...(all[key] ?? []), c] }))}
            onRemove={(c) => setComments((all) => ({ ...all, [key]: (all[key] ?? []).filter((x) => x !== c) }))}
          />
        </div>
      )}
      {code.data?.exists && code.data.files.length ? (
        <footer className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-2">
          <MessageSquareWarning size={14} className="text-ink-faint" aria-hidden />
          <p className="mr-auto text-meta text-ink-muted">
            {!canComment
              ? tr("{selected} se está haciendo ahora: comentala cuando termine (o tomá el control del paso).", { selected })
              : mine.length
                ? tr("{length} comentario(s) para corregir{v2}. Vuelven al equipo como una tarea nueva.", { length: mine.length, v2: selected ? ` en ${selected}` : "" })
                : tr("Tocá una línea para comentarla y pedir cambios.")}
          </p>
          {mine.length ? (
            <>
              <Button variant="ghost" size="sm" onClick={() => setComments((c) => ({ ...c, [key]: [] }))}>
                {tr("Descartar")}
              </Button>
              <Button size="sm" disabled={sending} onClick={send}>
                {tr("Pedir cambios (")}{mine.length})
              </Button>
            </>
          ) : null}
        </footer>
      ) : null}
    </section>
  );
}

function Chip({ active, onClick, children, title }: { active: boolean; onClick: () => void; children: React.ReactNode; title?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded border px-2 text-meta",
        active ? "border-accent bg-accent-tint font-medium text-accent-text" : "border-line text-ink-muted hover:bg-surface-hover",
      )}
    >
      {children}
    </button>
  );
}

