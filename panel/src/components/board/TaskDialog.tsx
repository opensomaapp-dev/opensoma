"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, CalendarClock, CheckSquare, GitBranch, Link2, MessageSquareText, Square, Tag, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Markdown } from "@/components/ui/markdown";
import { Textarea } from "@/components/ui/textarea";
import { type BoardCard, type BoardStatus, editBoardTask } from "@/lib/api/board";
import { cn } from "@/lib/utils";
import { tr, intlLocale } from "@/i18n/text";

const COLUMNS: BoardStatus[] = ["todo", "doing", "done"];
const STATUS_CLS: Record<BoardStatus, string> = {
  todo: "border-line-strong text-ink-muted",
  doing: "border-accent bg-accent-tint text-accent-text",
  done: "border-ok bg-ok-tint text-ok",
};
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(intlLocale(), { dateStyle: "medium", timeStyle: "short", hourCycle: "h23" }) : "—");
const roleOf = (t: BoardCard) => t.labels.find((l) => l.startsWith("role:"))?.slice(5) ?? null;
const runOf = (t: BoardCard) => t.labels.find((l) => l.startsWith("run:"))?.slice(4) ?? null;

/** Detalle de una tarea del tablero en un popup: estado, descripción, criterios, datos y notas. */
export function TaskDialog({
  task,
  labels,
  busy,
  onClose,
  onEdit,
  onOpenTask,
}: {
  task: BoardCard | null;
  labels: Record<BoardStatus, string>;
  busy: boolean;
  onClose: () => void;
  onEdit: (changes: Parameters<typeof editBoardTask>[1]) => void;
  onOpenTask: (id: string) => void;
}) {
  const [note, setNote] = useState("");
  if (!task) return null;
  const idx = COLUMNS.indexOf(task.status);
  const done = task.acceptance.filter((a) => a.done).length;
  const total = task.acceptance.length;
  const role = roleOf(task);
  const run = runOf(task);
  const otherLabels = task.labels.filter((l) => !l.startsWith("role:") && !l.startsWith("run:"));

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[90vh] w-[min(1080px,calc(100vw-2rem))] max-w-none flex-col gap-0 overflow-hidden border border-line bg-panel p-0 shadow-float sm:max-w-none">
        {/* Encabezado */}
        <header className="flex flex-col gap-3 border-b border-line px-6 py-5 pr-14">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-meta text-ink-faint">{task.id}</span>
            <span className={cn("rounded-full border px-2.5 py-0.5 text-meta font-medium", STATUS_CLS[task.status])}>{labels[task.status]}</span>
            {role ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-0.5 text-meta text-ink-muted">
                <UserRound size={12} aria-hidden /> {role}
              </span>
            ) : null}
            {total ? (
              <span className={cn("ml-auto text-meta font-medium", done === total ? "text-ok" : "text-ink-muted")}>
                {done}/{total} {tr("criterios")}
              </span>
            ) : null}
          </div>
          <DialogTitle className="text-[20px] font-semibold leading-7 text-ink">{task.title}</DialogTitle>
          <DialogDescription className="sr-only">{tr("Detalle de la tarea")} {task.id}</DialogDescription>
          {total ? (
            <div className="h-1.5 overflow-hidden rounded-full bg-surface-sunk" aria-hidden>
              <div className={cn("h-full rounded-full", done === total ? "bg-ok" : "bg-accent")} style={{ width: `${Math.round((done / total) * 100)}%` }} />
            </div>
          ) : null}
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto md:grid-cols-[minmax(0,1fr)_320px]">
          {/* Contenido */}
          <div className="flex min-w-0 flex-col gap-6 px-6 py-5">
            <section>
              <h3 className="mb-2 text-meta font-semibold uppercase tracking-wide text-ink-faint">{tr("Descripción")}</h3>
              {task.description ? <Markdown text={task.description} className="text-[14px] leading-6 text-ink" /> : <p className="text-ui text-ink-faint">{tr("Sin descripción.")}</p>}
            </section>

            {total ? (
              <section>
                <h3 className="mb-2 text-meta font-semibold uppercase tracking-wide text-ink-faint">{tr("Criterios de aceptación")}</h3>
                <ul className="flex flex-col gap-1.5">
                  {task.acceptance.map((a, i) => (
                    <li key={i}>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onEdit(a.done ? { uncheck: [i + 1] } : { check: [i + 1] })}
                        className={cn(
                          "flex w-full items-start gap-2.5 rounded border px-3 py-2 text-left text-ui hover:border-line-strong",
                          a.done ? "border-ok/30 bg-ok-tint/40" : "border-line bg-surface-sunk/40",
                        )}
                        title={a.done ? tr("Marcar como pendiente") : tr("Marcar como cumplido")}
                      >
                        {a.done ? <CheckSquare size={17} className="mt-0.5 shrink-0 text-ok" aria-hidden /> : <Square size={17} className="mt-0.5 shrink-0 text-ink-faint" aria-hidden />}
                        <span className={cn("leading-6", a.done ? "text-ink-muted" : "text-ink")}>
                          <span className="mr-1.5 font-mono text-meta text-ink-faint">{i + 1}.</span>
                          {a.text}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <section>
              <h3 className="mb-2 flex items-center gap-1.5 text-meta font-semibold uppercase tracking-wide text-ink-faint">
                <MessageSquareText size={13} aria-hidden /> {tr("Notas")} {task.notes.length ? `(${task.notes.length})` : ""}
              </h3>
              {task.notes.length === 0 ? <p className="text-meta text-ink-faint">{tr("Sin notas todavía.")}</p> : null}
              <ol className="flex flex-col gap-2">
                {task.notes.map((n, i) => (
                  <li key={i} className="rounded border border-line bg-surface-sunk/50 px-3 py-2">
                    <p className="text-[11px] text-ink-faint">{when(n.at)}</p>
                    <Markdown text={n.text} className="text-ui leading-6 text-ink" />
                  </li>
                ))}
              </ol>
              <form
                className="mt-3 flex flex-col gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!note.trim()) return;
                  onEdit({ note: note.trim() });
                  setNote("");
                }}
              >
                <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder={tr("Dejar una nota (la leen los agentes)")} rows={2} />
                <Button type="submit" variant="secondary" size="sm" disabled={busy || !note.trim()} className="self-end">
                  {tr("Agregar nota")}
                </Button>
              </form>
            </section>
          </div>

          {/* Datos */}
          <aside className="flex flex-col gap-5 border-t border-line px-6 py-5 md:border-l md:border-t-0">
            <section>
              <h3 className="mb-2 text-meta font-semibold uppercase tracking-wide text-ink-faint">{tr("Estado")}</h3>
              <div className="flex items-center gap-2">
                <Button variant="secondary" size="sm" disabled={busy || idx === 0} onClick={() => onEdit({ status: COLUMNS[idx - 1] })} title={idx > 0 ? tr("Pasar a {v1}", { v1: labels[COLUMNS[idx - 1]] }) : undefined}>
                  <ArrowLeft aria-hidden />
                </Button>
                <span className="flex-1 text-center text-ui font-medium text-ink">{labels[task.status]}</span>
                <Button variant="secondary" size="sm" disabled={busy || idx === COLUMNS.length - 1} onClick={() => onEdit({ status: COLUMNS[idx + 1] })} title={idx < COLUMNS.length - 1 ? tr("Pasar a {v1}", { v1: labels[COLUMNS[idx + 1]] }) : undefined}>
                  <ArrowRight aria-hidden />
                </Button>
              </div>
              <p className="mt-1.5 text-[11px] text-ink-faint">{tr("Mientras corre una sesión, el orquestador mueve sus tareas solo.")}</p>
            </section>

            <dl className="flex flex-col gap-3 text-ui">
              {run ? (
                <Row icon={<GitBranch size={14} aria-hidden />} label={tr("Sesión")}>
                  <Link href={`/sessions/${encodeURIComponent(run)}`} className="font-mono text-accent hover:underline">
                    {run}
                  </Link>
                </Row>
              ) : null}
              {role ? (
                <Row icon={<UserRound size={14} aria-hidden />} label={tr("Agente")}>
                  {role}
                </Row>
              ) : null}
              {task.dependsOn.length ? (
                <Row icon={<Link2 size={14} aria-hidden />} label={tr("Depende de")}>
                  <span className="flex flex-wrap gap-1">
                    {task.dependsOn.map((d) => (
                      <button key={d} type="button" onClick={() => onOpenTask(d)} className="font-mono text-accent hover:underline">
                        {d}
                      </button>
                    ))}
                  </span>
                </Row>
              ) : null}
              <Row icon={<CalendarClock size={14} aria-hidden />} label={tr("Creada")}>
                {when(task.createdAt)}
              </Row>
              <Row icon={<CalendarClock size={14} aria-hidden />} label={tr("Actualizada")}>
                {when(task.updatedAt)}
              </Row>
              {otherLabels.length ? (
                <Row icon={<Tag size={14} aria-hidden />} label={tr("Etiquetas")}>
                  <span className="flex flex-wrap gap-1">
                    {otherLabels.map((l) => (
                      <span key={l} className="rounded-full border border-line px-2 text-meta text-ink-muted">
                        {l}
                      </span>
                    ))}
                  </span>
                </Row>
              ) : null}
            </dl>
          </aside>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Row({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="flex items-center gap-1.5 text-meta text-ink-faint">
        {icon} {label}
      </dt>
      <dd className="min-w-0 break-words pl-5 text-ink">{children}</dd>
    </div>
  );
}
