"use client";

import { useMemo, useState } from "react";
import { MessageSquarePlus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { ReviewComment } from "@/lib/api/runs";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n/text";

type Row = {
  text: string;
  kind: "file" | "meta" | "hunk" | "add" | "del" | "ctx";
  file: string | null;
  oldLine: number | null;
  newLine: number | null;
};

/** Líneas del diff con su archivo y sus números de línea (viejo / nuevo). */
export function parsePatch(patch: string): Row[] {
  const rows: Row[] = [];
  let file: string | null = null;
  let oldN = 0;
  let newN = 0;
  for (const text of patch.split("\n")) {
    if (text.startsWith("diff --git ")) {
      file = text.match(/ b\/(.+)$/)?.[1] ?? null;
      rows.push({ text, kind: "file", file, oldLine: null, newLine: null });
    } else if (text.startsWith("+++ ") || text.startsWith("--- ")) {
      if (text.startsWith("+++ b/")) file = text.slice(6);
      rows.push({ text, kind: "meta", file, oldLine: null, newLine: null });
    } else if (text.startsWith("@@")) {
      const m = text.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)/);
      if (m) {
        oldN = Number(m[1]);
        newN = Number(m[2]);
      }
      rows.push({ text, kind: "hunk", file, oldLine: null, newLine: null });
    } else if (text.startsWith("+")) rows.push({ text, kind: "add", file, oldLine: null, newLine: newN++ });
    else if (text.startsWith("-")) rows.push({ text, kind: "del", file, oldLine: oldN++, newLine: null });
    else if (text.startsWith(" ")) rows.push({ text, kind: "ctx", file, oldLine: oldN++, newLine: newN++ });
    else rows.push({ text, kind: "meta", file, oldLine: null, newLine: null });
  }
  return rows;
}

const commentable = (r: Row) => Boolean(r.file) && (r.kind === "add" || r.kind === "del" || r.kind === "ctx");

/** Comentario que corresponde a una fila del diff. */
function anchor(r: Row): Pick<ReviewComment, "file" | "line" | "side"> {
  return r.kind === "del" ? { file: r.file!, line: r.oldLine, side: "old" } : { file: r.file!, line: r.newLine, side: "new" };
}

const same = (a: Pick<ReviewComment, "file" | "line" | "side">, b: Pick<ReviewComment, "file" | "line" | "side">) =>
  a.file === b.file && a.line === b.line && (a.side ?? "new") === (b.side ?? "new");

/**
 * Diff donde se puede comentar cada línea (como en la revisión de un pull request).
 * Los comentarios quedan acá hasta que se piden los cambios.
 */
export function ReviewablePatch({
  patch,
  comments,
  canComment,
  onAdd,
  onRemove,
}: {
  patch: string;
  comments: ReviewComment[];
  canComment: boolean;
  onAdd: (c: ReviewComment) => void;
  onRemove: (c: ReviewComment) => void;
}) {
  const rows = useMemo(() => parsePatch(patch), [patch]);
  const [open, setOpen] = useState<number | null>(null);
  const [draft, setDraft] = useState("");

  if (!patch.trim()) return <p className="p-4 text-ui text-ink-faint">{tr("Elegí un archivo o esperá a que el agente escriba.")}</p>;

  const save = (r: Row) => {
    if (!draft.trim()) return;
    onAdd({ ...anchor(r), code: r.text.slice(1), text: draft.trim() });
    setDraft("");
    setOpen(null);
  };

  return (
    <div className="max-h-[560px] overflow-auto py-2 font-mono text-[12px] leading-5">
      {rows.map((r, i) => {
        const here = commentable(r) ? comments.filter((c) => same(c, anchor(r))) : [];
        return (
          <div key={i}>
            <div
              className={cn(
                "group grid grid-cols-[3rem_3rem_1fr] items-start",
                r.kind === "file" && "mt-2 border-t border-line pt-2 font-semibold text-ink",
                r.kind === "meta" && "font-semibold text-ink",
                r.kind === "hunk" && "text-accent-text",
                r.kind === "add" && "bg-ok-tint text-ok",
                r.kind === "del" && "bg-danger-tint text-danger",
                r.kind === "ctx" && "text-ink-muted",
                canComment && commentable(r) && "cursor-pointer hover:outline hover:outline-1 hover:outline-accent",
              )}
              onClick={canComment && commentable(r) ? () => (setOpen(open === i ? null : i), setDraft("")) : undefined}
              title={canComment && commentable(r) ? tr("Comentar esta línea") : undefined}
            >
              <span className="select-none pr-2 text-right text-ink-faint">{r.oldLine ?? ""}</span>
              <span className="select-none pr-2 text-right text-ink-faint">{r.newLine ?? ""}</span>
              <span className="relative whitespace-pre-wrap break-all pr-8">
                {r.text || " "}
                {canComment && commentable(r) ? (
                  <MessageSquarePlus size={13} className="absolute right-2 top-1 hidden text-accent group-hover:block" aria-hidden />
                ) : null}
              </span>
            </div>
            {here.map((c, k) => (
              <div key={k} className="my-1 ml-[6rem] mr-3 flex items-start gap-2 rounded border border-accent bg-accent-tint px-3 py-2 font-sans text-ui text-ink">
                <span className="flex-1 whitespace-pre-wrap">{c.text}</span>
                <Button variant="ghost" size="icon-xs" onClick={() => onRemove(c)} aria-label={tr("Borrar comentario")} title={tr("Borrar comentario")}>
                  <Trash2 aria-hidden />
                </Button>
              </div>
            ))}
            {open === i ? (
              <form
                className="my-1 ml-[6rem] mr-3 flex flex-col gap-2 rounded border border-line bg-surface p-2 font-sans"
                onSubmit={(e) => {
                  e.preventDefault();
                  save(r);
                }}
              >
                <Textarea
                  autoFocus
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) save(r);
                    if (e.key === "Escape") setOpen(null);
                  }}
                  rows={3}
                  placeholder={tr("Qué hay que cambiar en {file}{v2} (Ctrl+Enter guarda)", { file: r.file, v2: anchor(r).line ? `:${anchor(r).line}` : "" })}
                  aria-label={tr("Comentario")}
                />
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(null)}>
                    {tr("Cancelar")}
                  </Button>
                  <Button type="submit" size="sm" disabled={!draft.trim()}>
                    {tr("Agregar comentario")}
                  </Button>
                </div>
              </form>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
