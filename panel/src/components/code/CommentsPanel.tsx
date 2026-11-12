"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { CheckCircle2, Clock, Loader2, MessageSquare, Pencil, Send, Trash2, Users, X } from "lucide-react";
import { toast } from "sonner";
import { FileIcon } from "@/components/revision/FileIcon";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { type CodeComment, type CommentRun, commentAction } from "@/lib/api/code";
import { cn } from "@/lib/utils";
import { type ChosenRoutes, type RoutePlan, RoutePlanning, RouteReview } from "./RoutePlanner";
import { tr } from "@/i18n/text";

/** Dónde se va a comentar: un archivo y, si hay, las líneas y el código seleccionado. */
export type CommentDraft = { file: string; line: number | null; endLine: number | null; excerpt: string };

const where = (c: { file: string; line: number | null; endLine: number | null }) =>
  `${c.file.split("/").pop()}${c.line ? `:${c.line}${c.endLine ? `-${c.endLine}` : ""}` : " " + tr("(todo el archivo)")}`;

/**
 * Comentarios del editor (como en el Revisor): la persona marca lo que quiere cambiar, quedan como borradores y con
 * "Enviar al equipo" se convierten en tareas (una por archivo). Antes de enviar, la IA por defecto propone quiénes
 * intervienen en cada una (y la persona lo puede cambiar); la sesión elegida se retoma para hacerlas. Cada comentario muestra después en qué tarea quedó y si ya está hecho.
 */
export function CommentsPanel({
  query,
  draft,
  onCancelDraft,
  onReveal,
  currentFile,
}: {
  query: UseQueryResult<{ comments: CodeComment[]; runs: CommentRun[] }>;
  draft: CommentDraft | null;
  onCancelDraft: () => void;
  onReveal: (file: string, line: number | null) => void;
  currentFile: string | null;
}) {
  const qc = useQueryClient();
  const router = useRouter();
  const [text, setText] = useState("");
  const [onlyFile, setOnlyFile] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [run, setRun] = useState("");
  // Antes de enviar: "pensando" (la IA decide a quién le toca) o la ruta propuesta para revisar
  const [routing, setRouting] = useState<"pensando" | RoutePlan | null>(null);
  const attempt = useRef(0);
  const box = useRef<HTMLTextAreaElement>(null);
  const comments = useMemo(() => query.data?.comments ?? [], [query.data]);
  const runs = query.data?.runs ?? [];
  const drafts = comments.filter((c) => c.status === "borrador");
  const chosenRun = run || runs[0]?.id || "";

  // El foco va a la caja del comentario (aunque se haya pedido con un atajo desde el editor)
  useEffect(() => {
    if (!draft) return;
    const t = setTimeout(() => box.current?.focus(), 60);
    return () => clearTimeout(t);
  }, [draft]);

  const refresh = () => qc.invalidateQueries({ queryKey: ["code-comments"] });
  const add = useMutation({
    mutationFn: () => commentAction({ action: "add", ...draft, text }),
    onSuccess: () => {
      setText("");
      onCancelDraft();
      refresh();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : String(e)),
  });
  const send = useMutation({
    mutationFn: (routes: ChosenRoutes = {}) =>
      commentAction<{ runId: string; tasks: { taskId: string }[]; resumed: boolean; waiting: boolean; otherWorking?: boolean }>({ action: "send", run: chosenRun || null, routes }),
    onSuccess: (r) => {
      setRouting(null);
      refresh();
      toast.success(tr("{v1} para el equipo", { v1: r.tasks.length === 1 ? "Se creó 1 tarea" : `Se crearon ${r.tasks.length} tareas` }), {
        description: r.otherWorking ? tr("Otra sesión está trabajando en el proyecto: se hacen cuando retomes esta (una sesión a la vez).") : r.waiting ? tr("La sesión espera tu aprobación: aprobala para que siga.") : r.resumed ? tr("El equipo retomó la sesión para hacerlas.") : tr("La sesión las toma cuando termine lo que está haciendo."),
        action: { label: tr("Ver la sesión"), onClick: () => router.push(`/sessions/${r.runId}`) },
        duration: 8000,
      });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : String(e)),
  });
  /** Enviar: primero se pregunta a quién le toca cada archivo (si se cancela o se envía sin esperar, se ignora la respuesta). */
  const plan = async () => {
    const mine = ++attempt.current;
    setRouting("pensando");
    try {
      const r = await commentAction<RoutePlan>({ action: "suggest", run: chosenRun || null });
      if (attempt.current === mine) setRouting(r);
    } catch (e) {
      if (attempt.current !== mine) return;
      setRouting(null);
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };
  const stopPlanning = () => {
    attempt.current++;
    setRouting(null);
  };
  const act = async (body: Record<string, unknown>) => {
    try {
      await commentAction(body);
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const shown = comments.filter((c) => !onlyFile || c.file === currentFile);
  const groups = useMemo(() => {
    const m = new Map<string, CodeComment[]>();
    for (const c of [...shown].sort((a, b) => (a.status === b.status ? 0 : a.status === "borrador" ? -1 : 1))) m.set(c.file, [...(m.get(c.file) ?? []), c]);
    return [...m.entries()];
  }, [shown]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Enviar al equipo */}
      <div className="flex flex-col gap-2 border-b border-line p-2">
        <div className="flex items-center gap-2 text-meta">
          <span className="text-ink">
            <strong>{drafts.length}</strong> {drafts.length === 1 ? tr("comentario sin enviar") : tr("comentarios sin enviar")}
          </span>
          <label className="ml-auto flex items-center gap-1 text-ink-muted">
            <input type="checkbox" checked={onlyFile} onChange={(e) => setOnlyFile(e.target.checked)} /> {tr("solo este archivo")}
          </label>
        </div>
        {runs.length ? (
          <label className="flex min-w-0 items-center gap-1 text-meta text-ink-muted">
            <Users size={12} className="shrink-0" /> {tr("Sesión")}
            <select value={chosenRun} onChange={(e) => setRun(e.target.value)} className="h-7 min-w-0 flex-1 rounded border border-line-strong bg-panel px-1 text-meta text-ink" aria-label={tr("Sesión del equipo")}>
              {runs.map((r, i) => (
                <option key={r.id} value={r.id}>
                  {i === 0 ? tr("Última:") + " " : ""}
                  {r.order ? r.order.slice(0, 60) : r.id}
                  {r.working ? " (trabajando)" : ""}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="text-[11px] text-ink-faint">{tr("Todavía no hay sesiones del equipo: lanzá una desde Inicio o Equipo para poder enviarle los comentarios.")}</p>
        )}
        {routing === "pensando" ? (
          <RoutePlanning
            onCancel={stopPlanning}
            onSkip={() => {
              attempt.current++;
              send.mutate({});
            }}
          />
        ) : routing ? (
          <RouteReview plan={routing} sending={send.isPending} onSend={(routes) => send.mutate(routes)} onCancel={() => setRouting(null)} />
        ) : (
          <Button size="sm" disabled={!drafts.length || !chosenRun || send.isPending} onClick={() => void plan()} title={tr("Una tarea por archivo; antes te muestra quiénes intervienen en cada una")}>
            {send.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />} {tr("Enviar al equipo")}{drafts.length ? ` (${drafts.length})` : ""}
          </Button>
        )}
      </div>

      {/* Nuevo comentario */}
      {draft ? (
        <div className="border-b border-line bg-panel p-2">
          <p className="mb-1 flex items-center gap-1.5 text-meta font-medium text-ink">
            <MessageSquare size={12} className="text-warn" /> {tr("Comentario en")} {where(draft)}
            <button type="button" onClick={onCancelDraft} className="ml-auto rounded p-0.5 text-ink-muted hover:bg-surface-hover" aria-label={tr("Cancelar")}>
              <X size={12} />
            </button>
          </p>
          {draft.excerpt ? <pre className="mb-1.5 max-h-24 overflow-auto rounded border border-line bg-surface-sunk p-1.5 font-mono text-[11px] text-ink-muted">{draft.excerpt}</pre> : null}
          <Textarea
            ref={box}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && text.trim()) add.mutate();
              if (e.key === "Escape") onCancelDraft();
            }}
            rows={3}
            placeholder={tr("¿Qué hay que cambiar? Ej.: validá que el mail no esté repetido (Ctrl+Enter guarda)")}
            className="text-[13px]"
          />
          <div className="mt-1.5 flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={onCancelDraft}>
              {tr("Cancelar")}
            </Button>
            <Button size="sm" disabled={!text.trim() || add.isPending} onClick={() => add.mutate()}>
              {tr("Guardar comentario")}
            </Button>
          </div>
        </div>
      ) : null}

      {/* Lista */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {!groups.length && !draft ? (
          <div className="m-3 rounded border border-dashed border-line p-3 text-meta leading-5 text-ink-faint">
            {tr("Seleccioná código (o parate en una línea) y tocá")} <strong className="text-ink-muted">{tr("Comentar")}</strong> {tr("(o")} <kbd className="rounded border border-line px-1 font-mono">Ctrl+Alt+M</kbd>{tr(", o el margen izquierdo del editor) para pedir un cambio. Juntá todos los que quieras y después")} <strong className="text-ink-muted">{tr("Enviar al equipo")}</strong>{tr(": se crea una tarea por archivo y el equipo se pone a trabajar.")}
          </div>
        ) : null}
        {groups.map(([file, list]) => (
          <div key={file} className="border-b border-line">
            <button type="button" onClick={() => onReveal(file, null)} className="flex w-full items-center gap-1.5 px-2 py-1.5 text-left text-meta hover:bg-surface-hover" title={file}>
              <FileIcon name={file} size={14} />
              <span className="truncate font-medium text-ink">{file.split("/").pop()}</span>
              <span className="min-w-0 truncate text-[11px] text-ink-faint">{file.split("/").slice(0, -1).join("/")}</span>
            </button>
            {list.map((c) => (
              <div key={c.id} className="group mx-2 mb-2 rounded border border-line bg-panel">
                <button type="button" onClick={() => onReveal(c.file, c.line)} className="flex w-full items-center gap-1.5 px-2 pt-1.5 text-left text-[11px] text-ink-faint hover:text-ink">
                  {c.line ? tr("Línea {line}{v2}", { line: c.line, v2: c.endLine ? `-${c.endLine}` : "" }) : tr("Todo el archivo")}
                  <Status c={c} />
                </button>
                {c.excerpt ? <pre className="mx-2 mt-1 max-h-16 overflow-hidden rounded bg-surface-sunk px-1.5 py-1 font-mono text-[11px] text-ink-muted">{c.excerpt}</pre> : null}
                {editing === c.id ? (
                  <div className="p-2">
                    <Textarea value={editText} onChange={(e) => setEditText(e.target.value)} rows={3} className="text-[13px]" autoFocus />
                    <div className="mt-1 flex justify-end gap-1">
                      <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                        {tr("Cancelar")}
                      </Button>
                      <Button
                        size="sm"
                        disabled={!editText.trim()}
                        onClick={async () => {
                          await act({ action: "edit", id: c.id, text: editText });
                          setEditing(null);
                        }}
                      >
                        {tr("Guardar")}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="whitespace-pre-wrap px-2 py-1.5 text-[13px] leading-5 text-ink">{c.text}</p>
                )}
                <div className="flex items-center gap-1 px-2 pb-1.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                  {c.status === "borrador" ? (
                    <button type="button" onClick={() => (setEditing(c.id), setEditText(c.text))} className="inline-flex items-center gap-1 rounded px-1 text-[11px] text-ink-muted hover:bg-surface-hover hover:text-ink">
                      <Pencil size={11} /> {tr("Editar")}
                    </button>
                  ) : c.run ? (
                    <Link href={`/sessions/${c.run}`} className="inline-flex items-center gap-1 rounded px-1 text-[11px] text-accent hover:underline">
                      {tr("Ver la sesión")}
                    </Link>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => {
                      if (c.status === "borrador" || window.confirm(tr("Ya se envió al equipo: ¿quitarlo de la lista? (la tarea sigue en el tablero)"))) void act({ action: "delete", id: c.id });
                    }}
                    className="ml-auto inline-flex items-center gap-1 rounded px-1 text-[11px] text-ink-muted hover:bg-surface-hover hover:text-danger"
                  >
                    <Trash2 size={11} /> {c.status === "borrador" ? tr("Borrar") : tr("Quitar")}
                  </button>
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function Status({ c }: { c: CodeComment }) {
  if (c.status === "borrador") return <span className={cn("ml-auto rounded bg-warn/15 px-1.5 text-[10px] font-medium text-warn")}>{tr("sin enviar")}</span>;
  const done = c.taskStatus === "done";
  const doing = c.taskStatus === "doing";
  return (
    <span className={cn("ml-auto inline-flex items-center gap-1 rounded px-1.5 text-[10px] font-medium", done ? "bg-ok/15 text-ok" : "bg-accent/15 text-accent-text")} title={c.role ? tr("Para {role}", { role: c.role }) : undefined}>
      {done ? <CheckCircle2 size={10} /> : doing ? <Loader2 size={10} className="animate-spin" /> : <Clock size={10} />}
      {c.task} · {done ? tr("hecho") : doing ? tr("el equipo trabaja") : tr("en espera")}
    </span>
  );
}
