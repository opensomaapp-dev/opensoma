"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, Check, Clock3, Send } from "lucide-react";
import { toast } from "sonner";
import { DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { call } from "@/components/floors/SharedBoard";
import { listQuestions } from "@/lib/api/runs";
import { announceFloorNews } from "@/lib/floor-news";
import { floorLabel } from "@/lib/floor-names";
import { intlLocale, tr } from "@/i18n/text";
import { HOLO, HOLO_BOX, HoloDialog } from "./holo";

/**
 * **Pedirle algo a otra oficina, desde el juego.** Es el mismo pedido de Pisos → Pedidos entre oficinas
 * (`floors/Requests.tsx`, `board/shared.mjs` del motor), como una charla con esa oficina: arriba lo que se pidieron
 * y en qué quedó, abajo el pedido nuevo. Si entraste a mirar la oficina de otra PC, el pedido va para ella.
 *
 * Con una consulta de un agente de esta PC elegida, cuando llegue la respuesta esa consulta se contesta sola y la
 * sesión sigue. Si la otra oficina tiene prendido «contesta sola», su IA mira lo que su equipo ya hizo y responde o
 * lo deja en espera del frente que lo va a entregar; si no, lo responde una persona desde esa PC.
 */
const moment = (iso: string | null) => (iso ? new Intl.DateTimeFormat(intlLocale(), { dateStyle: "short", timeStyle: "short" }).format(new Date(iso)) : "");
const field = "w-full rounded border border-line-strong bg-surface px-2 py-1.5 text-ui text-ink";

export function PedirAOficina({ open, onOpenChange, office = null }: { open: boolean; onOpenChange: (open: boolean) => void; /** la oficina que estás mirando (null: elegís a cuál) */ office?: string | null }) {
  const queryClient = useQueryClient();
  const board = useQuery({ queryKey: ["pisos", "tablero"], queryFn: () => call(), refetchInterval: 30_000, enabled: open });
  const pending = useQuery({ queryKey: ["consultas", "pendientes"], queryFn: () => listQuestions(null), refetchInterval: 30_000, enabled: open });
  const [text, setText] = useState("");
  const [to, setTo] = useState("");
  const [forQuestion, setForQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const data = board.data;
  const me = data?.floor ?? "";
  const target = office ?? (to || null);
  const requests = data?.requests ?? [];
  // La charla con esa oficina (o, sin una elegida, todo lo de esta PC): lo más viejo arriba
  const thread = requests.filter((r) => (office ? (r.from.floor === me && (r.to === office || !r.to || r.answer?.by.floor === office || r.hold?.by.floor === office)) || (r.from.floor === office && (!r.to || r.to === me)) : r.from.floor === me || r.to === me || (!r.to && r.from.floor !== me)));
  const known = [...new Set([...(data?.tasks ?? []).flatMap((t) => [t.claim?.floor, t.doneBy?.floor, t.assignedTo]), ...requests.flatMap((r) => [r.from.floor, r.to])])].filter((f): f is string => Boolean(f) && f !== me);
  const asked = new Set(requests.filter((r) => r.from.floor === me && r.status !== "answered").map((r) => `${r.run}:${r.question}`));
  const questions = (pending.data?.items ?? []).filter((q) => !asked.has(`${q.run}:${q.id}`));

  async function ask() {
    const q = questions.find((x) => `${x.run}:${x.id}` === forQuestion);
    setBusy(true);
    try {
      queryClient.setQueryData(["pisos", "tablero"], await call({ op: "ask", text, to: target, run: q?.run ?? null, question: q?.id ?? null }));
      announceFloorNews("tablero");
      setText("");
      setForQuestion("");
      toast.success(tr("Pedido enviado: lo ven todas las oficinas del proyecto"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <HoloDialog id="pedidos" open={open} onOpenChange={onOpenChange} width="w-[min(620px,calc(100vw-2rem))]">
      <div className="flex max-h-[80vh] flex-col gap-3 p-5" style={{ color: HOLO.text }}>
        <div>
          <DialogTitle className="oficina-holo-glow flex items-center gap-2 text-[17px] font-semibold" style={{ color: HOLO.line }}>
            <ArrowLeftRight size={16} aria-hidden /> {office ? tr("Pedirle algo a {pc}", { pc: office }) : tr("Pedidos entre oficinas")}
          </DialogTitle>
          <DialogDescription className="mt-1 text-meta" style={{ color: HOLO.muted }}>
            {tr("Lo que tu equipo necesita de otra oficina para seguir. Si todavía no está, espera al frente que lo entrega y llega solo.")}
          </DialogDescription>
        </div>

        {!data?.shared || data.requests === undefined ? (
          <p className="text-meta" style={{ color: HOLO.muted }}>
            {board.isLoading ? tr("Cargando…") : tr("Este proyecto todavía no comparte un tablero entre oficinas.")}
          </p>
        ) : (
          <>
            <ul className="oficina-holo-scroll flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-1">
              {!thread.length ? (
                <li className="text-meta" style={{ color: HOLO.muted }}>
                  {tr("Todavía no hay pedidos con esta oficina.")}
                </li>
              ) : null}
              {thread.map((r) => {
                const mine = r.from.floor === me;
                const [label, color, Icon] = r.status === "answered" ? [tr("Respondido"), "#4ade80", Check] : r.status === "waiting" ? [tr("Espera a {front}", { front: r.waitingFor ?? "" }), "#f6c945", Clock3] : [tr("Sin responder"), HOLO.muted, Send];
                return (
                  <li key={r.id} className={mine ? "ml-8" : "mr-8"}>
                    <div className="rounded-md p-2.5" style={HOLO_BOX}>
                      <p className="flex flex-wrap items-center gap-2 text-meta" style={{ color: HOLO.muted }}>
                        <span className="font-mono text-[11px]">{r.id}</span>
                        <span className="min-w-0 flex-1">{mine ? tr("Lo pediste a {to}", { to: r.to ? floorLabel(r.to) : tr("cualquier oficina") }) : tr("{from} le pide a {to}", { from: r.from.floor ? floorLabel(r.from.floor) : tr("Alguien"), to: r.to === me ? tr("esta PC") : r.to ? floorLabel(r.to) : tr("cualquier oficina") })}</span>
                        <span className="inline-flex items-center gap-1" style={{ color }}>
                          <Icon size={11} aria-hidden /> {label}
                        </span>
                      </p>
                      <p className="mt-1 whitespace-pre-wrap break-words text-ui">{r.text}</p>
                      {r.status === "waiting" && r.hold ? (
                        <p className="mt-1 text-meta" style={{ color: "#f6c945" }}>
                          {tr("{pc} todavía no lo tiene: lo entrega {front}.", { pc: r.hold.by.floor ? floorLabel(r.hold.by.floor) : tr("La otra oficina"), front: r.waitingFor ?? "" })}
                          {r.hold.text ? ` ${r.hold.text}` : ""}
                        </p>
                      ) : null}
                      {r.answer ? (
                        <div className="mt-1.5 border-t pt-1.5" style={{ borderColor: "rgba(110, 160, 255, 0.25)" }}>
                          <p className="text-meta" style={{ color: "#4ade80" }}>
                            {r.answer.auto && r.answer.front
                              ? tr("Llegó sola al terminar {front} ({pc})", { front: r.answer.front, pc: floorLabel(r.answer.by.floor) })
                              : r.answer.auto
                                ? tr("Respondió sola {pc}, mirando lo que su equipo ya hizo (no la revisó una persona)", { pc: r.answer.by.floor ? floorLabel(r.answer.by.floor) : tr("otra oficina") })
                                : tr("Respondió {pc}", { pc: r.answer.by.floor ? floorLabel(r.answer.by.floor) : tr("otra oficina") })}
                            {r.answer.at ? ` · ${moment(r.answer.at)}` : ""}
                          </p>
                          <p className="whitespace-pre-wrap break-words text-ui">{r.answer.text}</p>
                          {r.answer.files.length ? (
                            <p className="mt-0.5 break-words font-mono text-[11px]" style={{ color: HOLO.muted }}>
                              {r.answer.files.join(" · ")}
                            </p>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>

            <form
              className="flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void ask();
              }}
            >
              <textarea className={field} rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder={tr("Qué necesitás (un dato, un archivo, una decisión…)")} aria-label={tr("Qué necesitás de la otra oficina")} />
              <div className="flex flex-wrap items-end gap-2">
                {!office ? (
                  <label className="flex min-w-[10rem] flex-1 flex-col gap-1 text-meta" style={{ color: HOLO.muted }}>
                    {tr("A qué oficina")}
                    <select className={field} value={to} onChange={(e) => setTo(e.target.value)}>
                      <option value="">{tr("A cualquiera que lo tenga")}</option>
                      {known.map((f) => (
                        <option key={f} value={f}>
                          {floorLabel(f)}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                {questions.length ? (
                  <label className="flex min-w-[12rem] flex-1 flex-col gap-1 text-meta" style={{ color: HOLO.muted }}>
                    {tr("Es para una consulta que frena a una sesión de esta PC")}
                    <select
                      className={field}
                      value={forQuestion}
                      onChange={(e) => {
                        setForQuestion(e.target.value);
                        const q = questions.find((x) => `${x.run}:${x.id}` === e.target.value);
                        if (q && !text.trim()) setText(q.question.slice(0, 2000));
                      }}
                    >
                      <option value="">{tr("No: es un pedido suelto")}</option>
                      {questions.map((q) => (
                        <option key={`${q.run}:${q.id}`} value={`${q.run}:${q.id}`}>
                          {q.from}
                          {q.task ? ` · ${q.task}` : ""}: {q.question.split("\n")[0].slice(0, 60)}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                <button type="submit" disabled={busy || text.trim().length < 3} className="oficina-holo-item inline-flex h-9 items-center gap-1.5 rounded px-4 text-ui font-semibold disabled:opacity-50" style={{ ...HOLO_BOX, color: HOLO.line }}>
                  <Send size={14} aria-hidden /> {tr("Pedir")}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </HoloDialog>
  );
}
