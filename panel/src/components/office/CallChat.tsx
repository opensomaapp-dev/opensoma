"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Minus, Send, Video } from "lucide-react";
import { toast } from "sonner";
import { call } from "@/components/floors/SharedBoard";
import { announceFloorNews } from "@/lib/floor-news";
import { floorLabel } from "@/lib/floor-names";
import type { OfficeRequest } from "@/lib/fs/shared-board-fs";
import { intlLocale, tr } from "@/i18n/text";
import { HOLO, HOLO_BOX } from "./holo";

/**
 * **La ventanita de la videollamada con otra oficina.** Mientras un pedido entre oficinas está abierto (otra te pide
 * algo, o vos le pediste algo a otra), en la sala de reuniones del juego se ve la llamada; acá está lo que se dicen:
 * el pedido, los mensajes de ida y vuelta (`say` del tablero del proyecto) y, si te lo piden a vos, la respuesta, que
 * cierra el pedido. Es la misma charla que «Pedidos entre oficinas», a mano mientras dura la llamada.
 */
const clock = (iso: string | null) => (iso ? new Intl.DateTimeFormat(intlLocale(), { timeStyle: "short" }).format(new Date(iso)) : "");
const field = "w-full rounded border border-line-strong bg-surface px-2 py-1.5 text-ui text-ink";

export function CallChat({
  request,
  me,
  onClose,
  demo,
}: {
  request: OfficeRequest;
  me: string;
  onClose: () => void;
  /** En la demo: lo que escribís queda en la llamada del juego (no va a ningún tablero). */
  demo?: { send: (text: string, answer: boolean) => void };
}) {
  const queryClient = useQueryClient();
  // Mientras dura la llamada, el tablero se lee más seguido (así llega lo que te dicen)
  useQuery({ queryKey: ["pisos", "tablero"], queryFn: () => call(), refetchInterval: 10_000, enabled: !demo });
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const incoming = request.from.floor !== me;
  const other = incoming ? request.from.floor : request.to;
  const otherName = other ? floorLabel(other) : tr("otra oficina");
  const list = useRef<HTMLUListElement>(null);
  const messages = request.messages ?? [];
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [messages.length]);

  async function send(op: "say" | "answer") {
    if (demo) {
      demo.send(text, op === "answer");
      setText("");
      return;
    }
    setBusy(true);
    try {
      queryClient.setQueryData(["pisos", "tablero"], await call({ op, request: request.id, text }));
      announceFloorNews("tablero");
      setText("");
      if (op === "answer") toast.success(tr("Respuesta enviada a {pc}", { pc: otherName }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="oficina-dia oficina-holo pointer-events-auto flex max-h-[min(440px,60vh)] w-[min(340px,calc(100vw-2rem))] flex-col overflow-hidden rounded-xl border bg-[rgba(255,255,255,0.96)] shadow-lg" style={{ borderColor: HOLO.line, color: HOLO.text }} aria-label={tr("Videollamada con {pc}", { pc: otherName })}>
      <header className="flex items-center gap-2 border-b px-3 py-2" style={{ borderColor: HOLO.soft }}>
        <span className="size-2 shrink-0 animate-pulse rounded-full bg-[#e53935]" aria-hidden />
        <Video size={14} aria-hidden style={{ color: "#2f6fed" }} />
        <h3 className="min-w-0 flex-1 truncate text-ui font-semibold">{tr("Videollamada con {pc}", { pc: otherName })}</h3>
        <button type="button" onClick={onClose} className="rounded p-1 hover:bg-[rgba(47,111,237,0.08)]" aria-label={tr("Minimizar la llamada")} title={tr("Minimizar la llamada")}>
          <Minus size={14} aria-hidden />
        </button>
      </header>
      <ul ref={list} className="oficina-holo-scroll flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-3 py-2">
        {/* El pedido, como el primer mensaje de quien lo hizo */}
        <li className={incoming ? "mr-6" : "ml-6"}>
          <div className="rounded-lg px-2.5 py-1.5" style={incoming ? HOLO_BOX : { background: "rgba(47,111,237,0.12)" }}>
            <p className="text-[11px]" style={{ color: HOLO.muted }}>
              {incoming ? tr("{pc} te pide", { pc: otherName }) : tr("Le pediste a {pc}", { pc: otherName })} · {request.id}
              {request.createdAt ? ` · ${clock(request.createdAt)}` : ""}
            </p>
            <p className="whitespace-pre-wrap break-words text-ui">{request.text}</p>
          </div>
        </li>
        {messages.map((m, i) => {
          const mine = m.by.floor === me;
          return (
            <li key={`${m.at ?? ""}-${i}`} className={mine ? "ml-6" : "mr-6"}>
              <div className="rounded-lg px-2.5 py-1.5" style={mine ? { background: "rgba(47,111,237,0.12)" } : HOLO_BOX}>
                <p className="text-[11px]" style={{ color: HOLO.muted }}>
                  {mine ? tr("Vos") : m.by.floor ? floorLabel(m.by.floor) : otherName}
                  {m.at ? ` · ${clock(m.at)}` : ""}
                </p>
                <p className="whitespace-pre-wrap break-words text-ui">{m.text}</p>
              </div>
            </li>
          );
        })}
        {!messages.length ? (
          <li className="text-center text-meta" style={{ color: HOLO.muted }}>
            {incoming ? tr("Escribile para aclarar algo, o respondé el pedido.") : tr("Esperando que {pc} responda. Podés escribirle mientras.", { pc: otherName })}
          </li>
        ) : null}
      </ul>
      <form
        className="flex flex-col gap-1.5 border-t px-3 py-2"
        style={{ borderColor: HOLO.soft }}
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) void send("say");
        }}
      >
        <textarea
          className={field}
          rows={2}
          maxLength={1000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              if (text.trim() && !busy) void send("say");
            }
          }}
          placeholder={tr("Escribí un mensaje…")}
          aria-label={tr("Mensaje para {pc}", { pc: otherName })}
        />
        <div className="flex items-center justify-end gap-2">
          {incoming ? (
            <button type="button" disabled={busy || !text.trim()} onClick={() => void send("answer")} className="inline-flex h-8 items-center gap-1.5 rounded px-3 text-[13px] font-semibold disabled:opacity-50" style={{ border: "1px solid rgba(22,163,74,0.5)", background: "rgba(22,163,74,0.1)", color: "#15803d" }} title={tr("Lo que escribiste es la respuesta: cierra el pedido")}>
              <Check size={13} aria-hidden /> {tr("Responder")}
            </button>
          ) : null}
          <button type="submit" disabled={busy || !text.trim()} className="inline-flex h-8 items-center gap-1.5 rounded px-3 text-[13px] font-semibold disabled:opacity-50" style={{ ...HOLO_BOX, color: "#2f6fed" }}>
            <Send size={13} aria-hidden /> {tr("Enviar")}
          </button>
        </div>
      </form>
    </section>
  );
}
