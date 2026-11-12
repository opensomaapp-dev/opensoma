"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, MessageSquarePlus } from "lucide-react";
import { type RevisionComment, type RevisionFileDetail, getOfficeView, rawUrl } from "@/lib/api/revision";
import { cn } from "@/lib/utils";
import { CommentComposer, InlineComments } from "./Reviewer";
import { tr } from "@/i18n/text";

/**
 * Documentos de oficina en el Revisor: Word como documento (comentarios por párrafo), Excel como planilla
 * (comentarios por celda) y PDF página por página (comentarios por página). Lo que cambió se resalta.
 */
export function OfficeViewer({ runId, file, comments, onChange }: { runId: string; file: RevisionFileDetail; comments: RevisionComment[]; onChange: () => void }) {
  const q = useQuery({ queryKey: ["office", runId, file.path, file.size], queryFn: () => getOfficeView(runId, file.path) });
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

  if (q.isLoading) return <p className="flex items-center gap-2 p-6 text-ui text-ink-muted"><Loader2 size={14} className="animate-spin" aria-hidden /> {tr("Abriendo el documento…")}</p>;
  if (q.error) return <p className="p-6 text-ui text-danger">{q.error instanceof Error ? q.error.message : String(q.error)}</p>;
  if (!v) return null;
  if (v.type === "unsupported") {
    return (
      <div className="m-6 rounded-container border border-line bg-surface p-6 text-ui text-ink-muted">
        <p className="font-medium text-ink">{v.reason}</p>
        <p className="mt-1">{tr("Usá")} <strong>{tr("Abrir")}</strong> {tr("(arriba a la derecha) y dejá tus comentarios sobre todo el archivo (abajo).")}</p>
      </div>
    );
  }

  if (v.type === "docx") {
    return (
      <article className="mx-auto max-w-3xl px-6 py-6">
        <Banner isNew={v.isNew} changed={v.blocks.filter((b) => b.changed).length} unit={tr("párrafo(s)")} />
        <div className="rounded-container border border-line bg-surface px-8 py-6 shadow-sm">
          {v.blocks.map((b, i) => {
            const anchor = tr("párrafo {v1}", { v1: i + 1 });
            return (
              <div key={i} className="group relative -ml-8 pl-8">
                <div
                  className={cn(
                    "rounded px-3 py-0.5 text-[15px] leading-7 text-ink",
                    "[&_h1]:mt-3 [&_h1]:text-[20px] [&_h1]:font-semibold [&_h2]:mt-3 [&_h2]:text-[17px] [&_h2]:font-semibold [&_h3]:mt-2 [&_h3]:font-semibold",
                    "[&_p]:my-1 [&_strong]:font-semibold [&_a]:text-accent [&_a]:underline [&_ul]:ml-5 [&_ul]:list-disc [&_ol]:ml-5 [&_ol]:list-decimal",
                    "[&_table]:my-2 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-line [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:border-line [&_th]:px-2 [&_img]:max-w-full",
                    b.changed && "border-l-2 border-ok bg-ok-tint/40",
                    at(anchor).some((c) => c.status === "borrador") && "ring-1 ring-accent/40",
                  )}
                  // HTML de mammoth (sin scripts) y además saneado en el servidor
                  dangerouslySetInnerHTML={{ __html: b.html }}
                />
                <button
                  type="button"
                  onClick={() => setComposer({ anchor, line: i + 1, excerpt: b.text.slice(0, 300) })}
                  className="absolute top-1 left-0.5 inline-flex size-6 items-center justify-center rounded bg-accent text-white opacity-0 shadow-sm transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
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
      </article>
    );
  }

  if (v.type === "xlsx") return <Sheets runId={runId} view={v} comments={comments} at={at} box={box} ask={setComposer} composer={composer} onChange={onChange} />;
  return <PdfView runId={runId} file={file} at={at} box={box} ask={setComposer} onChange={onChange} />;
}

function Banner({ isNew, changed, unit }: { isNew: boolean; changed: number; unit: string }) {
  if (isNew) return <p className="mb-4 rounded border border-ok/40 bg-ok-tint px-3 py-1.5 text-meta text-ok">{tr("Archivo nuevo de esta sesión")}</p>;
  return changed ? (
    <p className="mb-4 rounded border border-ok/40 bg-ok-tint px-3 py-1.5 text-meta text-ok">
      {changed} {unit} {tr("con cambios (resaltados en verde)")}
    </p>
  ) : null;
}

type Ask = (c: { anchor: string; line: number; excerpt: string }) => void;

function Sheets({
  runId,
  view,
  comments,
  at,
  box,
  ask,
  composer,
  onChange,
}: {
  runId: string;
  view: { sheets: { name: string; rows: string[][]; changed: string[]; truncated: boolean }[]; isNew: boolean };
  comments: RevisionComment[];
  at: (anchor: string) => RevisionComment[];
  box: (anchor: string) => React.ReactNode;
  ask: Ask;
  composer: { anchor: string } | null;
  onChange: () => void;
}) {
  const [tab, setTab] = useState(0);
  const sheet = view.sheets[tab] ?? view.sheets[0];
  if (!sheet) return <p className="p-6 text-ui text-ink-muted">{tr("La planilla no tiene hojas.")}</p>;
  const changed = new Set(sheet.changed);
  const width = Math.max(1, ...sheet.rows.map((r) => r.length));
  const col = (n: number) => {
    let s = "";
    for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
    return s;
  };
  const selected = composer?.anchor.startsWith(`${sheet.name}!`) ? composer.anchor : null;

  return (
    <div className="flex flex-col gap-3 p-4">
      <Banner isNew={view.isNew} changed={sheet.changed.length} unit="celda(s)" />
      <div className="flex flex-wrap gap-1" role="tablist" aria-label={tr("Hojas")}>
        {view.sheets.map((s, i) => (
          <button
            key={s.name}
            type="button"
            role="tab"
            aria-selected={i === tab}
            onClick={() => setTab(i)}
            className={cn("rounded-t border border-b-0 px-3 py-1 text-meta", i === tab ? "border-line-strong bg-surface font-medium text-ink" : "border-transparent text-ink-muted hover:text-ink")}
          >
            {s.name}
            {s.changed.length ? <span className="ml-1 text-ok" title={tr("Tiene cambios")}>•</span> : null}
          </button>
        ))}
      </div>
      <p className="flex items-center gap-1.5 text-meta text-ink-muted">
        <MessageSquarePlus size={13} className="text-accent" aria-hidden /> {tr("Pasá el mouse sobre una celda y tocá el botón (o la celda) para comentarla. Las que tienen un triángulo ya tienen comentarios.")}
      </p>
      {selected ? box(selected) : null}
      <div className="max-h-[60vh] overflow-auto rounded border border-line bg-surface">
        <table className="border-collapse text-[12.5px]">
          <thead className="sticky top-0 z-10 bg-surface-sunk">
            <tr>
              <th className="sticky left-0 z-20 w-10 border-b border-r border-line bg-surface-sunk" />
              {Array.from({ length: width }, (_, c) => (
                <th key={c} className="min-w-[90px] border-b border-r border-line px-2 py-1 text-center font-medium text-ink-faint">
                  {col(c + 1)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sheet.rows.map((row, r) => (
              <tr key={r}>
                <td className="sticky left-0 border-b border-r border-line bg-surface-sunk px-2 text-right text-ink-faint">{r + 1}</td>
                {Array.from({ length: width }, (_, c) => {
                  const ref = `${col(c + 1)}${r + 1}`;
                  const anchor = `${sheet.name}!${ref}`;
                  const value = row[c] ?? "";
                  const notes = at(anchor);
                  return (
                    <td
                      key={c}
                      onClick={() => ask({ anchor, line: r + 1, excerpt: value ? `${anchor} = ${value}` : anchor })}
                      title={value ? tr("{ref}: {value} (clic para comentar)", { ref, value }) : tr("{ref} (clic para comentar)", { ref })}
                      className={cn(
                        "group/cell relative max-w-[260px] cursor-cell truncate border-b border-r border-line py-1 pr-7 pl-2 text-ink hover:bg-surface-hover",
                        changed.has(ref) && "bg-ok-tint/70",
                        selected === anchor && "outline outline-2 -outline-offset-2 outline-accent",
                      )}
                    >
                      {value}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          ask({ anchor, line: r + 1, excerpt: value ? `${anchor} = ${value}` : anchor });
                        }}
                        className="absolute top-1/2 right-1 inline-flex size-5 -translate-y-1/2 items-center justify-center rounded bg-accent text-white opacity-0 shadow-sm transition-opacity group-hover/cell:opacity-100 focus-visible:opacity-100"
                        title={tr("Comentar {ref}", { ref })}
                        aria-label={tr("Comentar la celda {ref}", { ref })}
                      >
                        <MessageSquarePlus size={12} aria-hidden />
                      </button>
                      {notes.length ? <span className="absolute top-0 right-0 size-0 border-t-[7px] border-l-[7px] border-t-accent border-l-transparent" aria-label={`${notes.length} comentario(s)`} /> : null}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {sheet.truncated ? <p className="text-meta text-ink-faint">{tr("Se muestran las primeras 300 filas y 40 columnas. El resto, con Abrir.")}</p> : null}
      <InlineComments comments={comments.filter((c) => c.anchor?.startsWith(`${sheet.name}!`))} runId={runId} onChange={onChange} />
    </div>
  );
}

function PdfView({
  runId,
  file,
  at,
  box,
  ask,
  onChange,
}: {
  runId: string;
  file: RevisionFileDetail;
  at: (anchor: string) => RevisionComment[];
  box: (anchor: string) => React.ReactNode;
  ask: Ask;
  onChange: () => void;
}) {
  const [side, setSide] = useState<"after" | "before">(file.status === "borrado" ? "before" : "after");
  const [pages, setPages] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const holder = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/api/pdf-worker";
        const doc = await pdfjs.getDocument({ url: rawUrl(runId, file.path, side) }).promise;
        if (cancelled) return;
        setPages(doc.numPages);
        // Se dibuja cuando los lienzos ya están en pantalla
        await new Promise((r) => setTimeout(r, 0));
        const width = Math.min(860, (holder.current?.clientWidth ?? 860) - 48);
        for (let n = 1; n <= doc.numPages && !cancelled; n++) {
          const page = await doc.getPage(n);
          const base = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: width / base.width });
          const canvas = holder.current?.querySelector<HTMLCanvasElement>(`canvas[data-page="${n}"]`);
          if (!canvas) continue;
          const ratio = window.devicePixelRatio || 1;
          canvas.width = Math.floor(viewport.width * ratio);
          canvas.height = Math.floor(viewport.height * ratio);
          canvas.style.width = `${viewport.width}px`;
          canvas.style.height = `${viewport.height}px`;
          const ctx = canvas.getContext("2d");
          if (!ctx) continue;
          ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
          await page.render({ canvas, canvasContext: ctx, viewport }).promise;
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [runId, file.path, side]);

  return (
    <div ref={holder} className="flex flex-col items-center gap-4 p-6">
      {file.status === "cambiado" ? (
        <div className="inline-flex rounded border border-line p-0.5 text-meta" role="group" aria-label={tr("Versión")}>
          {(["after", "before"] as const).map((s) => (
            <button key={s} type="button" onClick={() => setSide(s)} aria-pressed={side === s} className={cn("rounded px-2 py-0.5", side === s ? "bg-surface-hover font-medium text-ink" : "text-ink-muted")}>
              {s === "after" ? tr("Ahora") : tr("Antes")}
            </button>
          ))}
        </div>
      ) : null}
      {error ? <p className="text-ui text-danger">{tr("No se pudo mostrar el PDF (")}{error}{tr("). Abrilo con Abrir.")}</p> : null}
      {!pages && !error ? (
        <p className="flex items-center gap-2 text-ui text-ink-muted">
          <Loader2 size={14} className="animate-spin" aria-hidden /> {tr("Dibujando el PDF…")}
        </p>
      ) : null}
      {Array.from({ length: pages }, (_, i) => {
        const n = i + 1;
        const anchor = tr("página {n}", { n });
        return (
          <section key={`${side}-${n}`} className="flex w-full max-w-[880px] flex-col gap-2" aria-label={anchor}>
            <div className="flex items-center gap-2 text-meta text-ink-muted">
              <span className="font-medium">{tr("Página")} {n}</span>
              {side === "after" ? (
                <button type="button" onClick={() => ask({ anchor, line: n, excerpt: anchor })} className="ml-auto inline-flex items-center gap-1 font-medium text-accent hover:underline">
                  <MessageSquarePlus size={13} aria-hidden /> {tr("Comentar esta página")}
                </button>
              ) : null}
            </div>
            <canvas data-page={n} className="self-center rounded border border-line bg-white shadow-sm" />
            <InlineComments comments={at(anchor)} runId={runId} onChange={onChange} />
            {box(anchor)}
          </section>
        );
      })}
    </div>
  );
}
