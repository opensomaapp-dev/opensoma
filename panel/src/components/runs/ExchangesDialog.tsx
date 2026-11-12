"use client";

import { ArrowRight, CornerDownLeft, HelpCircle, MessageSquare } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { RunEvent } from "@/types/run";
import { tr } from "@/i18n/text";

type Question = Extract<RunEvent, { type: "question" }>;
type Answer = Extract<RunEvent, { type: "answer" }>;
type Handoff = Extract<RunEvent, { type: "handoff" }>;

const WHEN: Record<string, string> = {
  changes_requested: tr("pidió cambios"),
  conflicto: tr("conflicto al integrar"),
  tests_fallan: tr("los tests fallan"),
};

const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hourCycle: "h23", hour: "2-digit", minute: "2-digit", second: "2-digit" });

/** Pares pregunta → respuesta, en orden (la respuesta es la siguiente de quien fue consultado a quien preguntó). */
export function questionPairs(events: RunEvent[]): { q: Question; a: Answer | null }[] {
  const out: { q: Question; a: Answer | null }[] = [];
  events.forEach((e, i) => {
    if (e.type !== "question") return;
    const a = events.slice(i + 1).find((x): x is Answer => x.type === "answer" && x.from === e.to && x.to === e.from && (x.task ?? null) === (e.task ?? null)) ?? null;
    out.push({ q: e, a });
  });
  return out;
}

function Who({ from, to, task, at }: { from: string; to: string; task: string | null; at: string }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-meta">
      <span className="font-semibold text-ink">{from}</span>
      <ArrowRight size={12} className="text-ink-faint" aria-label={tr("a")} />
      <span className="font-semibold text-ink">{to}</span>
      {task ? <span className="rounded bg-neutral-tint px-1.5 py-0.5 font-mono text-[11px] text-ink-muted">{task}</span> : null}
      <span className="ml-auto font-mono text-[11px] text-ink-faint">{clock(at)}</span>
    </div>
  );
}

/** Las consultas entre agentes (pregunta y respuesta) o las devoluciones (quién pidió qué a quién), como lista. */
export function ExchangesList({ kind, events, className }: { kind: "questions" | "returns"; events: RunEvent[]; className?: string }) {
  const pairs = kind === "questions" ? questionPairs(events) : [];
  const returns = kind === "returns" ? events.filter((e): e is Handoff => e.type === "handoff") : [];
  return (
    <ol className={className ?? "flex max-h-[65vh] flex-col gap-3 overflow-y-auto px-1 pb-1"}>
      {kind === "questions"
        ? pairs.map(({ q, a }, i) => (
            <li key={`${q.at}-${i}`} className="rounded border border-line p-3">
              <Who from={q.from} to={q.to} task={q.task} at={q.at} />
              <div className="mt-2 flex gap-2">
                <HelpCircle size={14} className="mt-0.5 shrink-0 text-accent-text" aria-label={tr("pregunta")} />
                <p className="min-w-0 whitespace-pre-wrap break-words text-ui text-ink">{q.text}</p>
              </div>
              <div className="mt-2 flex gap-2 border-t border-line pt-2">
                <MessageSquare size={14} className="mt-0.5 shrink-0 text-ok" aria-label={tr("respuesta")} />
                {a ? (
                  <div className="min-w-0">
                    <div className="text-[11px] text-ink-faint">
                      {tr("respondió")} {a.from} · {clock(a.at)}
                    </div>
                    <p className="whitespace-pre-wrap break-words text-ui text-ink-muted">{a.text}</p>
                  </div>
                ) : (
                  <p className="text-ui text-ink-faint">{tr("Todavía sin respuesta.")}</p>
                )}
              </div>
            </li>
          ))
        : returns.map((h, i) => (
            <li key={`${h.at}-${i}`} className="rounded border border-line p-3">
              <Who from={h.from} to={h.to} task={h.task} at={h.at} />
              <div className="mt-1 flex items-center gap-1.5 text-[11px] text-warn">
                <CornerDownLeft size={12} aria-hidden />
                {WHEN[h.when] ?? h.when} {tr("· devolución")} {h.attempt}
              </div>
              <p className="mt-2 whitespace-pre-wrap break-words text-ui text-ink-muted">{h.text || tr("(sin detalle)")}</p>
            </li>
          ))}
      {(kind === "questions" ? pairs.length : returns.length) === 0 ? <li className="text-ui text-ink-muted">{tr("No hubo ninguna.")}</li> : null}
    </ol>
  );
}

/** Popup con las consultas entre agentes (pregunta y respuesta) o las devoluciones (quién pidió qué a quién). */
export function ExchangesDialog({
  kind,
  events,
  open,
  onOpenChange,
}: {
  kind: "questions" | "returns";
  events: RunEvent[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl border border-line bg-popover shadow-float sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-[15px] font-medium text-ink">{kind === "questions" ? tr("Consultas entre agentes") : tr("Devoluciones")}</DialogTitle>
          <DialogDescription className="text-ui text-ink-muted">
            {kind === "questions"
              ? tr("Qué le preguntó cada agente a quién, y qué le respondieron.")
              : tr("Quién le devolvió qué a quién para corregir: revisión, conflictos al integrar o tests que fallan.")}
          </DialogDescription>
        </DialogHeader>
        <ExchangesList kind={kind} events={events} />
      </DialogContent>
    </Dialog>
  );
}
