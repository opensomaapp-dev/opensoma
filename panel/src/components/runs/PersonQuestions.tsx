"use client";

import { useEffect, useState } from "react";
import { HelpCircle, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { answerQuestion, listQuestions } from "@/lib/api/runs";
import type { PersonQuestion, RunEvent } from "@/types/run";
import { tr } from "@/i18n/text";

/**
 * Consultas de los agentes a la persona (`PARA: persona`) que esperan respuesta. Solo esa parte de la corrida está
 * frenada: el resto del equipo sigue. También se pueden responder desde el celular.
 */
export function PersonQuestions({ runId, events }: { runId: string; events: RunEvent[] }) {
  const [items, setItems] = useState<PersonQuestion[]>([]);
  // Se vuelve a leer cuando llega una consulta o una respuesta nueva
  const marks = events.filter((e) => e.type === "person_question" || e.type === "person_answer").length;

  useEffect(() => {
    let alive = true;
    listQuestions(runId)
      .then((r) => alive && setItems(r.items))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [runId, marks]);

  const pending = items.filter((q) => q.answer === null);
  if (!pending.length) return null;
  return (
    <section aria-label={tr("Consultas para vos")} className="flex flex-col gap-3">
      {pending.map((q) => (
        <QuestionCard key={q.id} q={q} onAnswered={(a) => setItems((list) => list.map((x) => (x.id === a.id ? a : x)))} />
      ))}
    </section>
  );
}

function QuestionCard({ q, onAnswered }: { q: PersonQuestion; onAnswered: (q: PersonQuestion) => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  async function send() {
    setBusy(true);
    try {
      onAnswered(await answerQuestion(q.run, q.id, text));
      toast.success(`Respuesta enviada: ${q.from} sigue trabajando`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-container border border-accent bg-panel p-4">
      <div className="flex items-start gap-3">
        <HelpCircle size={20} className="mt-0.5 shrink-0 text-accent" aria-hidden />
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold text-ink">
            {q.from} {tr("te hace una consulta")}{q.task ? <span className="font-normal text-ink-muted"> · {q.task}</span> : null}
          </h2>
          <p className="mt-1 whitespace-pre-wrap text-ui leading-6 text-ink">{q.question}</p>
          <p className="mt-1 text-meta text-ink-muted">{tr("Esta parte espera tu respuesta; el resto del equipo sigue trabajando.")}</p>
          <form
            className="mt-3 flex flex-col gap-2"
            onSubmit={(ev) => {
              ev.preventDefault();
              if (text.trim()) send();
            }}
          >
            <Textarea
              value={text}
              onChange={(ev) => setText(ev.target.value)}
              onKeyDown={(ev) => {
                if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey) && text.trim()) send();
              }}
              placeholder={tr("Tu respuesta. Si no tenés preferencia, podés decirle que decida él.")}
              rows={3}
              aria-label={tr("Respuesta para {from}", { from: q.from })}
            />
            <div className="flex items-center justify-end gap-2">
              <span className="text-meta text-ink-faint">{tr("Ctrl+Enter para enviar")}</span>
              <Button type="submit" disabled={busy || !text.trim()}>
                {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />} {tr("Responder")}
              </Button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
