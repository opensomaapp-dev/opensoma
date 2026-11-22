"use client";

import { useEffect, useRef, useState } from "react";
import { vosLook } from "@/lib/office/draw";
import { loadLightPack, VOS_KEY } from "@/lib/office/people";
import { callFrame, callSheet, loadCallArt } from "@/lib/office/call-art";
import { useOfficeLooks } from "@/lib/hooks/office-style";
import { floorHue } from "@/lib/floor-names";
import { hueRgb } from "@/lib/office/building";
import { useQueryClient } from "@tanstack/react-query";
import { Minus, PhoneOff, Send, Video } from "lucide-react";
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
  demo?: { send: (text: string, answer: boolean) => void; hangUp?: () => void };
  /** El color de la otra oficina (si no, sale de su nombre). */
  hue?: number | null;
}) {
  const queryClient = useQueryClient();
  // (mientras dura la llamada, quien lee el tablero seguido es la pantalla del juego)
  // Lo que estás mandando: se ve en el momento, mientras viaja a la otra oficina
  const [sending, setSending] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const incoming = request.from.floor !== me;
  // Una llamada entre personas (no la espera la consulta de ninguna sesión): los dos escriben mensajes y dura hasta
  // que alguien corta. Si la espera una sesión, lo que manda quien la recibe es la respuesta, como siempre
  const plain = !request.run && !request.question;
  const answers = incoming && !plain;
  const other = incoming ? request.from.floor : request.to;
  const otherName = other ? floorLabel(other) : tr("otra oficina");
  const suit = hueProp !== undefined ? hueProp : floorHue(other);
  const list = useRef<HTMLUListElement>(null);
  const messages = request.messages ?? [];
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [messages.length, sending]);

  async function send(op: "say" | "answer") {
    if (demo) {
      demo.send(text, op === "answer");
      setText("");
      return;
    }
    setBusy(true);
    const mine = text;
    setSending(mine);
    setText("");
    try {
      queryClient.setQueryData(["pisos", "tablero"], await call({ op, request: request.id, text: mine }));
      announceFloorNews("tablero");
      if (op === "answer") toast.success(tr("Respuesta enviada a {pc}", { pc: otherName }));
    } catch (err) {
      // No salió: vuelve al campo para mandarlo de nuevo
      setText(mine);
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSending("");
      setBusy(false);
    }
  }

  async function hangUp() {
    if (demo) {
      demo.hangUp?.();
      return;
    }
    setBusy(true);
    try {
      queryClient.setQueryData(["pisos", "tablero"], await call({ op: "say", request: request.id, text: tr("Corté la llamada."), ended: true }));
      announceFloorNews("tablero");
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
        <button
          type="button"
          onClick={() => void hangUp()}
          disabled={busy}
          className="inline-flex h-7 items-center gap-1 rounded-full bg-[#e0563f] px-2.5 text-[12px] font-semibold text-white hover:brightness-110 disabled:opacity-50"
          aria-label={tr("Cortar la llamada")}
          title={tr("Cortar la llamada: es la única forma de terminarla")}
        >
          <PhoneOff size={12} aria-hidden /> {tr("Cortar")}
        </button>
      </header>
      <CallVideo name={otherName} suit={suit} look={incoming ? (request.look ?? null) : null} talking={messages.filter((m) => m.by.floor !== me).length} mine={messages.filter((m) => m.by.floor === me).length} />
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
        {sending ? (
          <li className="ml-6 opacity-70">
            <div className="rounded-lg px-2.5 py-1.5" style={{ background: "rgba(47,111,237,0.12)" }}>
              <p className="text-[11px]" style={{ color: HOLO.muted }}>
                {tr("Vos")} · {tr("enviando…")}
              </p>
              <p className="whitespace-pre-wrap break-words text-ui">{sending}</p>
            </div>
          </li>
        ) : null}
        {!messages.length && !sending ? (
          <li className="text-center text-meta" style={{ color: HOLO.muted }}>
            {plain ? tr("Ya están en la llamada: escribile a {pc}.", { pc: otherName }) : incoming ? tr("Contale lo que necesita: tu respuesta cierra el pedido.") : tr("Esperando que {pc} responda. Podés escribirle mientras.", { pc: otherName })}
          </li>
        ) : null}
      </ul>
      <form
        className="flex flex-col gap-1.5 border-t px-3 py-2"
        style={{ borderColor: HOLO.soft }}
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) void send(answers ? "answer" : "say");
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
              if (text.trim() && !busy) void send(answers ? "answer" : "say");
            }
          }}
          placeholder={answers ? tr("Escribí la respuesta…") : tr("Escribí un mensaje…")}
          aria-label={tr("Mensaje para {pc}", { pc: otherName })}
        />
        <div className="flex items-center justify-end gap-2">
          <span className="mr-auto text-[11px]" style={{ color: HOLO.muted }}>
            {answers ? tr("Lo que mandás es la respuesta") : plain ? tr("La llamada sigue hasta que alguien corte") : null}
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
 * La cámara de la videollamada: el Vos de la otra oficina **de frente**, de los hombros para arriba, con auriculares y
 * micrófono (el arte de la llamada, hecho en Blender: `lib/office/call-art`), y tu cámara chiquita en una esquina.
 * Se mueven como en una reunión: al conectarse saludan con la mano; quien dice algo habla (abre la boca y mueve las
 * manos, y su borde se enciende en verde); quien escucha respira, sonríe, parpadea y asiente.
 */
export function CallVideo({ name, suit, look, talking, mine, tall = false }: { name: string; suit: number | null; look: Record<string, string | null> | null; talking: number; mine: number; /** con la ventanita agrandada, la cámara también es más alta */ tall?: boolean }) {
  const tint = suit === null ? "47, 111, 237" : hueRgb(suit);
  const { looks } = useOfficeLooks();
  const myLook = (looks[VOS_KEY] as Record<string, string | null> | undefined) ?? null;
  return (
    <div className={`relative shrink-0 overflow-hidden border-b ${tall ? "h-[260px]" : "h-[190px]"}`} style={{ borderColor: HOLO.soft, background: `linear-gradient(180deg, #eef2f9, rgba(${tint}, 0.3))` }}>
      <style>{"@keyframes call-speak { 0%, 60% { box-shadow: inset 0 0 0 3px rgba(34, 197, 94, 0.95); } 100% { box-shadow: inset 0 0 0 3px rgba(34, 197, 94, 0); } }"}</style>
      {/* (su oficina, de fondo: una ventana y una repisa) */}
      <span className="absolute left-4 top-4 h-12 w-16 rounded-sm bg-white/60" aria-hidden />
      <CamFeed className="absolute inset-0 size-full" look={look} suit={suit} other talks={talking} label={tr("La cámara de {pc}", { pc: name })} />
      {talking ? <span key={talking} className="pointer-events-none absolute inset-0" style={{ animation: "call-speak 2.6s ease-out both" }} aria-hidden /> : null}
      <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded bg-[rgba(10,16,32,0.6)] px-1.5 py-0.5 text-[10px] font-semibold text-white">
        <span className="size-1.5 animate-pulse rounded-full bg-[#ff4d4d]" aria-hidden /> {tr("EN VIVO")}
      </span>
      <span className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-[rgba(10,16,32,0.65)] px-2 py-1 text-[12px] font-semibold text-white">
        <span className="h-3.5 w-1 rounded-sm" style={{ background: `rgb(${tint})` }} aria-hidden />
        {name}
      </span>
      {/* Tu cámara, chiquita arriba a la derecha (con el borde verde cuando escribís); abajo quedan libres las manos */}
      <span className="absolute right-2 top-2 h-[60px] w-[80px] overflow-hidden rounded border-2 border-white bg-[#dbe3f0] shadow" title={tr("Vos")}>
        <CamFeed className="size-full" look={myLook} suit={null} talks={mine} label={tr("Tu cámara")} />
        {mine ? <span key={mine} className="pointer-events-none absolute inset-0" style={{ animation: "call-speak 2.6s ease-out both" }} aria-hidden /> : null}
      </span>
    </div>
  );
}

/**
 * Una cámara: la persona de frente, en vivo (los cuadros de su hoja de la llamada). `talks`: sube con cada mensaje de
 * quien está en esta cámara. `other`: es la otra oficina (si no se sabe cómo la vistieron, una persona distinta de tu
 * Vos, con el saco del color de su oficina).
 */
export function CamFeed({ look, suit, talks, label, className, other = false }: { look: Record<string, string | null> | null; suit: number | null; talks: number; label: string; className?: string; other?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const talkAt = useRef<number | null>(null);
  const lastTalks = useRef(talks);
  useEffect(() => {
    if (talks !== lastTalks.current) {
      lastTalks.current = talks;
      talkAt.current = performance.now();
    }
  }, [talks]);
  const dressed = JSON.stringify(look);
  useEffect(() => {
    let alive = true;
    let raf = 0;
    const start = performance.now();
    void Promise.all([loadCallArt(), loadLightPack()]).then(async ([atlas, pack]) => {
      if (!atlas || !alive) return;
      // El mismo aspecto que en la oficina (la silueta, la ropa de arriba, el pelo y los colores)
      const person = look ? vosLook(suit, { [VOS_KEY]: look }, pack) : other ? { ...vosLook(suit, null, pack), hairColor: "#6b4226", skin: "#d9a37c" } : vosLook(suit, null, pack);
      const sheet = await callSheet(atlas, person);
      const canvas = ref.current;
      const ctx = canvas?.getContext("2d");
      if (!alive || !sheet || !canvas || !ctx) return;
      const [cw, ch] = atlas.celda;
      const draw = (now: number) => {
        if (!alive) return;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const [w, h] = [canvas.clientWidth || 300, canvas.clientHeight || 190];
        if (canvas.width !== Math.round(w * dpr)) canvas.width = Math.round(w * dpr);
        if (canvas.height !== Math.round(h * dpr)) canvas.height = Math.round(h * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        const f = callFrame(now - start, talkAt.current === null ? null : now - talkAt.current);
        // De los hombros para arriba, con aire a los costados para las manos (el fondo es el de la cámara: la
        // persona viene recortada). Un poco más alta que la cámara: se corta por el pecho, como en una reunión
        const s = (h * 1.16) / ch;
        const x = (w - cw * s) / 2;
        const y = -ch * s * 0.03;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(sheet, f.col * cw, (atlas.filas[f.row] ?? 0) * ch, cw, ch, x, y, cw * s, ch * s);
        raf = requestAnimationFrame(draw);
      };
      raf = requestAnimationFrame(draw);
    });
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, [suit, dressed, other]); // eslint-disable-line react-hooks/exhaustive-deps

  return <canvas ref={ref} className={className} aria-label={label} role="img" />;
}
