"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Mail, MessageSquarePlus, Paperclip } from "lucide-react";
import { type RevisionComment, type RevisionFileDetail, getEmailView } from "@/lib/api/revision";
import { cn } from "@/lib/utils";
import { CommentComposer, InlineComments } from "./Reviewer";
import { tr, intlLocale } from "@/i18n/text";

/**
 * Un mail (.eml) como en un programa de correo: De, Para, CC, Asunto, Fecha, adjuntos y el cuerpo por párrafos.
 * Se comenta el asunto, los destinatarios o un párrafo del cuerpo; lo que cambió se resalta.
 */
export function EmailViewer({ runId, file, comments, onChange }: { runId: string; file: RevisionFileDetail; comments: RevisionComment[]; onChange: () => void }) {
  const q = useQuery({ queryKey: ["email", runId, file.path, file.size], queryFn: () => getEmailView(runId, file.path) });
  const [composer, setComposer] = useState<{ anchor: string; line: number; excerpt: string } | null>(null);
  const at = (anchor: string) => comments.filter((c) => c.anchor === anchor);
  const box = (anchor: string) =>
    composer?.anchor === anchor ? (
      <CommentComposer
        runId={runId}
        file={file.path}
        line={composer.line}
        excerpt={composer.excerpt}
        anchor={anchor}
        onDone={() => {
          setComposer(null);
          onChange();
        }}
      />
    ) : null;
  const v = q.data;

  if (q.isLoading) {
    return (
      <p className="flex items-center gap-2 p-6 text-ui text-ink-muted">
        <Loader2 size={14} className="animate-spin" aria-hidden /> {tr("Abriendo el mail…")}
      </p>
    );
  }
  if (q.error) return <p className="p-6 text-ui text-danger">{q.error instanceof Error ? q.error.message : String(q.error)}</p>;
  if (!v) return null;
  if (v.type === "unsupported") {
    return (
      <div className="m-6 rounded-container border border-line bg-surface p-6 text-ui text-ink-muted">
        <p className="font-medium text-ink">{v.reason}</p>
      </div>
    );
  }

  const header: [string, string][] = [
    [tr("De"), v.from],
    [tr("Para"), v.to.join(", ")],
    ...(v.cc.length ? ([["CC", v.cc.join(", ")]] as [string, string][]) : []),
    [tr("Asunto"), v.subject],
  ];
  const changed = v.paragraphs.filter((p) => p.changed).length;

  return (
    <article className="mx-auto max-w-3xl px-6 py-6">
      {v.isNew ? <p className="mb-4 rounded border border-ok/40 bg-ok-tint px-3 py-1.5 text-meta text-ok">{tr("Mail nuevo de esta sesión")}</p> : null}
      {!v.isNew && changed ? <p className="mb-4 rounded border border-ok/40 bg-ok-tint px-3 py-1.5 text-meta text-ok">{changed} {tr("párrafo(s) con cambios (resaltados en verde)")}</p> : null}
      <div className="overflow-hidden rounded-container border border-line bg-surface shadow-sm">
        <header className="border-b border-line bg-surface-sunk px-5 py-3">
          <div className="mb-2 flex items-center gap-2 text-meta text-ink-faint">
            <Mail size={14} aria-hidden /> {tr("Mail")}
            {v.date ? <span className="ml-auto">{new Date(v.date).toLocaleString(intlLocale(), { dateStyle: "medium", timeStyle: "short", hourCycle: "h23" })}</span> : null}
          </div>
          {header.map(([label, value]) => (
            <div key={label} className="group relative">
              <div className={cn("flex gap-3 py-0.5 text-ui", label === "Asunto" && "pt-1.5 text-[16px] font-semibold text-ink")}>
                {label !== "Asunto" ? <span className="w-12 shrink-0 text-ink-faint">{label}</span> : null}
                <span className={cn("min-w-0 break-words", label !== "Asunto" && "text-ink")}>{value || "—"}</span>
                <button
                  type="button"
                  onClick={() => setComposer({ anchor: label, line: 1, excerpt: `${label}: ${value}` })}
                  className="ml-auto inline-flex shrink-0 items-center gap-1 text-meta font-medium text-accent opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                  title={tr("Comentar {v1}", { v1: label.toLowerCase() })}
                >
                  <MessageSquarePlus size={13} aria-hidden />
                </button>
              </div>
              <InlineComments comments={at(label)} runId={runId} onChange={onChange} />
              {box(label)}
            </div>
          ))}
          {v.attachments.length ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {v.attachments.map((a, i) => (
                <span key={i} className="inline-flex items-center gap-1 rounded border border-line bg-surface px-2 py-0.5 text-meta text-ink-muted" title={a.mimeType}>
                  <Paperclip size={12} aria-hidden /> {a.filename}
                  {a.size ? <span className="text-ink-faint">· {Math.max(1, Math.round(a.size / 1024))} KB</span> : null}
                </span>
              ))}
            </div>
          ) : null}
        </header>
        <div className="py-4 pr-5 pl-10">
          {v.paragraphs.length ? null : <p className="text-ui text-ink-faint">{tr("(sin texto)")}</p>}
          {v.paragraphs.map((p, i) => {
            const anchor = tr("párrafo {v1} del cuerpo", { v1: i + 1 });
            return (
              <div key={i} className="group relative -ml-9 pl-9">
                <p
                  className={cn(
                    "my-1 whitespace-pre-wrap rounded px-3 py-1 text-[15px] leading-7 text-ink",
                    p.changed && "border-l-2 border-ok bg-ok-tint/40",
                    at(anchor).some((c) => c.status === "borrador") && "ring-1 ring-accent/40",
                  )}
                >
                  {p.text}
                </p>
                <button
                  type="button"
                  onClick={() => setComposer({ anchor, line: i + 1, excerpt: p.text.slice(0, 300) })}
                  className="absolute top-1.5 left-1.5 inline-flex size-6 items-center justify-center rounded bg-accent text-white opacity-0 shadow-sm transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                  title={tr("Comentar este párrafo")}
                  aria-label={tr("Comentar este párrafo")}
                >
                  <MessageSquarePlus size={13} aria-hidden />
                </button>
                <InlineComments comments={at(anchor)} runId={runId} onChange={onChange} />
                {box(anchor)}
              </div>
            );
          })}
        </div>
      </div>
    </article>
  );
}
