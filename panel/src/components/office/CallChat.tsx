"use client";

import { useEffect, useRef, useState } from "react";
import { vosLook } from "@/lib/office/draw";
import { ensureLook, loadLightPack, portrait, VOS_KEY } from "@/lib/office/people";
import { floorHue } from "@/lib/floor-names";
import { hueRgb } from "@/lib/office/building";
import { VosAvatar } from "./AgentAvatar";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Minus, Send, Video } from "lucide-react";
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
 * arriba, la cámara de la otra oficina (su Vos, vestido como lo vistieron allá, con tu cámara chiquita en una esquina);
 * abajo, el pedido y lo que se dicen. Un solo botón, **Enviar**: si te lo piden a vos, lo que mandás es la respuesta
 * (cierra el pedido y la sesión que esperaba sigue); si lo pediste vos, es un mensaje de la charla (`say` del tablero).
 * Es la misma charla que «Pedidos entre oficinas», a mano mientras dura la llamada.
 */
const clock = (iso: string | null) => (iso ? new Intl.DateTimeFormat(intlLocale(), { timeStyle: "short" }).format(new Date(iso)) : "");
const field = "w-full rounded border border-line-strong bg-surface px-2 py-1.5 text-ui text-ink";

export function CallChat({
  request,
  me,
  onClose,
  demo,
  hue: hueProp,
}: {
  request: OfficeRequest;
  me: string;
  onClose: () => void;
  /** En la demo: lo que escribís queda en la llamada del juego (no va a ningún tablero). */
  demo?: { send: (text: string, answer: boolean) => void };
  /** El color de la otra oficina (si no, sale de su nombre). */
  hue?: number | null;
}) {
  const queryClient = useQueryClient();
  // Mientras dura la llamada, el tablero se lee más seguido (así llega lo que te dicen)
  useQuery({ queryKey: ["pisos", "tablero"], queryFn: () => call(), refetchInterval: 10_000, enabled: !demo });
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const incoming = request.from.floor !== me;
  const other = incoming ? request.from.floor : request.to;
  const otherName = other ? floorLabel(other) : tr("otra oficina");
  const suit = hueProp !== undefined ? hueProp : floorHue(other);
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
      <CallVideo name={otherName} suit={suit} look={incoming ? (request.look ?? null) : null} talking={messages.length} />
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
            {incoming ? tr("Contale lo que necesita: tu respuesta cierra el pedido.") : tr("Esperando que {pc} responda. Podés escribirle mientras.", { pc: otherName })}
          </li>
        ) : null}
      </ul>
      <form
        className="flex flex-col gap-1.5 border-t px-3 py-2"
        style={{ borderColor: HOLO.soft }}
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) void send(incoming ? "answer" : "say");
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
              if (text.trim() && !busy) void send(incoming ? "answer" : "say");
            }
          }}
          placeholder={incoming ? tr("Escribí la respuesta…") : tr("Escribí un mensaje…")}
          aria-label={tr("Mensaje para {pc}", { pc: otherName })}
        />
        <div className="flex items-center justify-end gap-2">
          <span className="mr-auto text-[11px]" style={{ color: HOLO.muted }}>
            {incoming ? tr("Lo que mandás es la respuesta") : null}
          </span>
          <button type="submit" disabled={busy || !text.trim()} className="inline-flex h-8 items-center gap-1.5 rounded px-3 text-[13px] font-semibold disabled:opacity-50" style={{ border: "1px solid rgba(47,111,237,0.45)", background: "rgba(47,111,237,0.1)", color: "#2f6fed" }}>
            <Send size={13} aria-hidden /> {tr("Enviar")}
          </button>
        </div>
      </form>
    </section>
  );
}

/**
 * La cámara de la videollamada: el Vos de la otra oficina de la cintura para arriba (vestido como lo vistieron allá; si
 * no se sabe, uno distinto del tuyo, con el saco del color de su oficina), «EN VIVO», su nombre y tu cámara chiquita.
 * Cuando llega un mensaje nuevo, el borde se enciende en verde un momento (está hablando, como en una videollamada).
 */
function CallVideo({ name, suit, look, talking }: { name: string; suit: number | null; look: Record<string, string | null> | null; talking: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const tint = suit === null ? "47, 111, 237" : hueRgb(suit);
  const dressed = JSON.stringify(look);
  useEffect(() => {
    let alive = true;
    void loadLightPack().then(async (pack) => {
      const canvas = ref.current;
      const ctx = canvas?.getContext("2d");
      if (!alive || !canvas || !ctx) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const [w, h] = [canvas.clientWidth || 320, canvas.clientHeight || 150];
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // El fondo: la pared de su oficina, con el color de su oficina abajo, y dos ventanas
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, "#eef2f9");
      bg.addColorStop(1, `rgba(${tint}, 0.32)`);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "rgba(255,255,255,0.65)";
      ctx.fillRect(16, 14, 54, 34);
      ctx.fillRect(w - 70, 14, 54, 34);
      if (!pack) return;
      const person = look ? vosLook(suit, { [VOS_KEY]: look }, pack) : { ...vosLook(suit, null, pack), hairColor: "#6b4226", skin: "#d9a37c" };
      await ensureLook(pack, person);
      if (!alive) return;
      // (de la cintura para arriba: la persona entera, bien grande, y se ve lo que entra)
      ctx.save();
      ctx.translate(w / 2 - 300, 12);
      portrait(ctx, pack, person, 600, h * 1.55);
      ctx.restore();
    });
    return () => {
      alive = false;
    };
  }, [suit, tint, dressed]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="relative h-[150px] shrink-0 overflow-hidden border-b" style={{ borderColor: HOLO.soft }}>
      <style>{"@keyframes call-speak { 0%, 60% { box-shadow: inset 0 0 0 3px rgba(34, 197, 94, 0.95); } 100% { box-shadow: inset 0 0 0 3px rgba(34, 197, 94, 0); } }"}</style>
      <canvas ref={ref} className="size-full" aria-label={tr("La cámara de {pc}", { pc: name })} role="img" />
      {/* (habla: el borde verde, que vuelve a encenderse con cada mensaje nuevo) */}
      {talking ? <span key={talking} className="pointer-events-none absolute inset-0" style={{ animation: "call-speak 2.6s ease-out both" }} aria-hidden /> : null}
      <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded bg-[rgba(10,16,32,0.6)] px-1.5 py-0.5 text-[10px] font-semibold text-white">
        <span className="size-1.5 animate-pulse rounded-full bg-[#ff4d4d]" aria-hidden /> {tr("EN VIVO")}
      </span>
      <span className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-[rgba(10,16,32,0.65)] px-2 py-1 text-[12px] font-semibold text-white">
        <span className="h-3.5 w-1 rounded-sm" style={{ background: `rgb(${tint})` }} aria-hidden />
        {name}
      </span>
      {/* Tu cámara, chiquita en una esquina */}
      <span className="absolute bottom-7 right-2 flex size-12 items-end justify-center overflow-hidden rounded border-2 border-white bg-[#cdd7e8] shadow" title={tr("Vos")}>
        <VosAvatar size={44} />
      </span>
    </div>
  );
}
