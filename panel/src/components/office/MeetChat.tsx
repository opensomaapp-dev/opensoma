"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Maximize2, Mic, Minimize2, Minus, PhoneOff, Send, Square, Trash2, Video } from "lucide-react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { toast } from "sonner";
import type { MeetCall } from "@/lib/meet/state";
import { hueRgb } from "@/lib/office/building";
import { intlLocale, tr } from "@/i18n/text";
import { CallVideo } from "./CallChat";
import { HOLO } from "./holo";

/** Un mensaje de voz dura como mucho esto (más no entra por la línea). */
const MAX_SECONDS = 90;
/** El tamaño máximo del audio ya en base64 (el mismo tope que revisa la otra PC). */
const MAX_AUDIO = 420_000;
/** Dónde se recuerda el tamaño que le diste a la ventanita (en esta PC). */
const SIZE_KEY = "opensoma:meet:tamano";
/** El tamaño con el que se abre, y lo más chica que puede quedar. */
const SIZE_0 = { w: 360, h: 520 };
const SIZE_MIN = { w: 320, h: 400 };
type Size = { w: number; h: number };
const readSize = (): Size => {
  try {
    const v = JSON.parse(window.localStorage.getItem(SIZE_KEY) ?? "null") as Size | null;
    return v && v.w >= SIZE_MIN.w && v.h >= SIZE_MIN.h ? { w: Math.round(v.w), h: Math.round(v.h) } : SIZE_0;
  } catch {
    return SIZE_0;
  }
};
const clock = (iso: string) => new Intl.DateTimeFormat(intlLocale(), { timeStyle: "short" }).format(new Date(iso));
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
/** El azul de lo que mandás vos. */
const MINE = "#2f6fed";

const CSS = `
@keyframes meet-brillo { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }
@keyframes meet-punto { 0%, 80%, 100% { transform: translateY(0); opacity: .45; } 40% { transform: translateY(-4px); opacity: 1; } }
@keyframes meet-onda { 0%, 100% { transform: scaleY(.35); } 50% { transform: scaleY(1); } }
@keyframes meet-entra { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
.meet-hueso { border-radius: 999px; background: linear-gradient(90deg, rgba(72,88,120,.14) 25%, rgba(72,88,120,.32) 50%, rgba(72,88,120,.14) 75%); background-size: 200% 100%; animation: meet-brillo 1.4s linear infinite; }
.meet-punto { animation: meet-punto 1.2s ease-in-out infinite; }
.meet-onda { transform-origin: 50% 50%; animation: meet-onda .9s ease-in-out infinite; }
.meet-entra { animation: meet-entra .2s ease-out both; }
@keyframes meet-llega { 0% { box-shadow: 0 0 0 0 rgba(47,163,107,.85), inset 0 0 0 3px rgba(47,163,107,.95); } 100% { box-shadow: 0 0 0 18px rgba(47,163,107,0), inset 0 0 0 3px rgba(47,163,107,0); } }
@keyframes meet-pastilla { 0%, 100% { box-shadow: 0 0 0 0 rgba(47,163,107,.7); } 50% { box-shadow: 0 0 0 9px rgba(47,163,107,0); } }
.meet-llega { animation: meet-llega 1.5s ease-out both; }
.meet-pastilla { animation: meet-pastilla 1.4s ease-out infinite; }
@media (prefers-reduced-motion: reduce) { .meet-hueso, .meet-punto, .meet-onda, .meet-entra, .meet-llega, .meet-pastilla { animation: none; } }
`;

/**
 * **La ventanita de una llamada de Meet**, una vez atendida: arriba la cámara de la otra oficina (su Vos) con la tuya
 * chiquita en una esquina; abajo lo que se dicen, que llega en el momento por la línea directa entre las dos PCs.
 *
 * - **De quién es cada mensaje** se ve de un vistazo: los tuyos van a la derecha, en azul lleno; los de la otra
 *   oficina a la izquierda, en blanco, con su inicial, su nombre y su color.
 * - **Qué está haciendo la otra oficina**: si escribe, aparece un globo con renglones que se van llenando; si graba un
 *   mensaje de voz, un micrófono con su onda (`call.peerDoing`; lo avisa la otra PC, sin mandar lo que escribe).
 * - **El tamaño lo elegís vos**: se estira arrastrando la esquina de arriba a la izquierda (queda recordado en esta
 *   PC), se **maximiza** a toda la pantalla con el botón de las flechas y se **minimiza** a una pastilla (`MeetPill`).
 * - **Se ilumina** cuando llega un mensaje de la otra oficina (un destello verde en el borde); minimizada, la
 *   pastilla late y cuenta los que no viste.
 * - Se escribe o se manda un **mensaje de voz** (el micrófono: grabás, lo ves correr y lo mandás o lo descartás).
 *
 * La llamada dura hasta que alguno de los dos aprieta **Cortar**.
 */
export function MeetChat({
  call,
  onSay,
  onVoice,
  onActivity,
  onHangUp,
  onMinimize,
}: {
  call: MeetCall;
  onSay: (text: string) => void;
  onVoice: (audio: string, mime: string, seconds: number) => void;
  /** Avisarle a la otra oficina que estás escribiendo, grabando, o que dejaste. */
  onActivity?: (kind: "typing" | "recording" | "idle") => void;
  onHangUp: () => void;
  onMinimize: () => void;
}) {
  const [text, setText] = useState("");
  const [size, setSize] = useState<Size>(readSize);
  const [max, setMax] = useState(false);
  const big = max || size.h >= 640;
  // Cuántos mensajes de la otra oficina había al abrirse: cada uno nuevo hace un destello en el borde
  const incoming = call.messages.reduce((n, m) => n + (m.mine ? 0 : 1), 0);
  const [incoming0] = useState(incoming);
  const list = useRef<HTMLUListElement>(null);
  const count = call.messages.length;
  const doing = call.peerDoing ?? null;
  // Siempre a la vista lo último: un mensaje nuevo, o que la otra oficina se puso a escribir
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" });
  }, [count, doing, max, size.h]);
  const rec = useRecorder(onVoice);
  const tell = useRef(onActivity);
  useEffect(() => {
    tell.current = onActivity;
  });
  // Mientras grabás, la otra oficina ve el micrófono (el aviso se repite: si no, allá se da por terminado)
  const recording = rec.recording;
  useEffect(() => {
    if (!recording) return;
    tell.current?.("recording");
    const t = window.setInterval(() => tell.current?.("recording"), 2500);
    return () => {
      window.clearInterval(t);
      tell.current?.("idle");
    };
  }, [recording]);

  const rgb = call.hue === null ? "72, 88, 120" : hueRgb(call.hue);
  const initial = (call.name || call.label || "?").trim().slice(0, 1).toUpperCase();
  const write = (value: string) => {
    setText(value);
    onActivity?.(value.trim() ? "typing" : "idle");
  };
  const send = () => {
    if (!text.trim()) return;
    onSay(text);
    setText("");
  };
  // Estirar la ventanita desde su esquina de arriba a la izquierda (está apoyada abajo a la derecha: crece para allá)
  const grab = (e: ReactPointerEvent<HTMLSpanElement>) => {
    if (max) return;
    e.preventDefault();
    const from = { x: e.clientX, y: e.clientY, ...size };
    let last = size;
    const fit = (v: number, lo: number, hi: number) => Math.round(Math.min(Math.max(v, lo), Math.max(lo, hi)));
    const move = (ev: PointerEvent) => {
      last = { w: fit(from.w + from.x - ev.clientX, SIZE_MIN.w, window.innerWidth - 32), h: fit(from.h + from.y - ev.clientY, SIZE_MIN.h, window.innerHeight - 32) };
      setSize(last);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      try {
        window.localStorage.setItem(SIZE_KEY, JSON.stringify(last));
      } catch {
        /* sin dónde recordarlo: vale para esta vez */
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const status = doing === "typing" ? tr("está escribiendo…") : doing === "recording" ? tr("está grabando un mensaje de voz…") : tr("en la llamada");

  return (
    <section
      className="oficina-dia oficina-holo pointer-events-auto relative flex flex-col overflow-hidden rounded-xl border bg-[rgba(255,255,255,0.98)] shadow-lg"
      style={{ borderColor: HOLO.line, color: HOLO.text, width: max ? "calc(100vw - 2rem)" : `min(${size.w}px, calc(100vw - 2rem))`, height: max ? "calc(100vh - 2rem)" : `min(${size.h}px, calc(100vh - 2rem))` }}
      aria-label={tr("Videollamada con {pc}", { pc: call.label })}
    >
      <style>{CSS}</style>
      {/* Llegó un mensaje de la otra oficina: el borde hace un destello */}
      {incoming > incoming0 ? <span key={incoming} className="meet-llega pointer-events-none absolute inset-0 z-10 rounded-xl" aria-hidden /> : null}
      {/* De acá se estira (la esquina de arriba a la izquierda) */}
      {max ? null : (
        <span onPointerDown={grab} className="absolute top-0 left-0 z-20 size-4 cursor-nwse-resize touch-none" title={tr("Arrastrá para cambiar el tamaño")} aria-hidden>
          <span className="absolute top-1 left-1 size-2 rounded-tl border-t-2 border-l-2" style={{ borderColor: HOLO.line }} />
        </span>
      )}
      <header className="flex items-center gap-2 border-b px-3 py-2" style={{ borderColor: HOLO.soft }}>
        <span className="size-2 shrink-0 animate-pulse rounded-full bg-[#e53935]" aria-hidden />
        <Video size={14} aria-hidden className="shrink-0" style={{ color: MINE }} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-ui leading-tight font-semibold" title={call.label}>
            {tr("Videollamada con {pc}", { pc: call.label })}
          </h3>
          <p className="truncate text-[11px] leading-tight" style={{ color: doing ? "#1f8a55" : HOLO.muted }} aria-live="polite">
            {status}
          </p>
        </div>
        <button type="button" onClick={() => setMax((m) => !m)} className="rounded p-1 hover:bg-[rgba(47,111,237,0.08)]" aria-label={max ? tr("Volver al tamaño de antes") : tr("Maximizar la ventana")} title={max ? tr("Volver al tamaño de antes") : tr("Maximizar la ventana")}>
          {max ? <Minimize2 size={14} aria-hidden /> : <Maximize2 size={14} aria-hidden />}
        </button>
        <button type="button" onClick={onMinimize} className="rounded p-1 hover:bg-[rgba(47,111,237,0.08)]" aria-label={tr("Minimizar la llamada")} title={tr("Minimizar la llamada")}>
          <Minus size={14} aria-hidden />
        </button>
        <button type="button" onClick={onHangUp} className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full bg-[#e0563f] px-2.5 text-[12px] font-semibold text-white hover:brightness-110" aria-label={tr("Cortar la llamada")} title={tr("Cortar la llamada: es la única forma de terminarla")}>
          <PhoneOff size={12} aria-hidden /> {tr("Cortar")}
        </button>
      </header>
      {call.auto ? (
        <p className="border-b px-3 py-1.5 text-[11px]" style={{ borderColor: HOLO.soft, color: HOLO.muted, background: "rgba(47,163,107,0.1)" }}>
          {tr("Atendió tu Vos y contesta solo. Si escribís, seguís vos.")}
        </p>
      ) : null}
      <CallVideo name={call.label} suit={call.hue} look={call.look} talking={call.messages.filter((m) => !m.mine).length} mine={call.messages.filter((m) => m.mine).length} tall={big} />
      <ul ref={list} className="oficina-holo-scroll flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto bg-[#f3f5fa] px-3 py-3">
        {call.messages.map((m) =>
          m.mine ? (
            // Lo tuyo: a la derecha, en azul lleno
            <li key={m.id} className="meet-entra flex justify-end" style={m.pending ? { opacity: 0.7 } : undefined}>
              <div className="max-w-[82%] rounded-2xl rounded-br-md px-3 py-2 text-white shadow-sm" style={{ background: m.failed ? "#c0392b" : MINE }}>
                <p className="text-[11px] font-semibold text-white/85">{m.auto ? tr("Tu Vos") : tr("Vos")}</p>
                {m.text ? <p className="text-ui break-words whitespace-pre-wrap">{m.text}</p> : null}
                {m.audio ? <VoiceNote src={m.audio.src} seconds={m.audio.seconds} /> : null}
                <p className="mt-0.5 flex items-center justify-end gap-1 text-[10px] text-white/75">
                  {m.failed ? tr("no se envió") : m.pending ? tr("enviando…") : clock(m.at)}
                  {!m.failed && !m.pending ? <Check size={11} aria-label={tr("enviado")} /> : null}
                </p>
              </div>
            </li>
          ) : (
            // Lo de la otra oficina: a la izquierda, en blanco, con su inicial y su color
            <li key={m.id} className="meet-entra flex items-end gap-2">
              <Initial rgb={rgb} letter={initial} />
              <div className="max-w-[82%] rounded-2xl rounded-bl-md border bg-white px-3 py-2 shadow-sm" style={{ borderColor: `rgba(${rgb}, 0.35)`, color: HOLO.text }}>
                <p className="truncate text-[11px] font-semibold" style={{ color: `rgb(${rgb})`, filter: "brightness(0.75)" }} title={call.label}>
                  {call.label}
                  {m.auto ? ` · ${tr("contestó sola")}` : ""}
                </p>
                {m.text ? <p className="text-ui break-words whitespace-pre-wrap">{m.text}</p> : null}
                {m.audio ? <VoiceNote src={m.audio.src} seconds={m.audio.seconds} /> : null}
                <p className="mt-0.5 text-[10px]" style={{ color: HOLO.muted }}>
                  {clock(m.at)}
                </p>
              </div>
            </li>
          ),
        )}
        {doing ? (
          // La otra oficina está en eso ahora mismo
          <li className="meet-entra flex items-end gap-2" role="status" aria-label={`${call.label} ${status}`}>
            <Initial rgb={rgb} letter={initial} />
            <div className="rounded-2xl rounded-bl-md border bg-white px-3 py-2 shadow-sm" style={{ borderColor: `rgba(${rgb}, 0.35)` }}>
              {doing === "typing" ? (
                <>
                  {/* (los renglones de lo que viene, llenándose) */}
                  <div className="flex w-36 flex-col gap-1.5 py-0.5" aria-hidden>
                    <span className="meet-hueso h-2 w-full" />
                    <span className="meet-hueso h-2 w-2/3" />
                  </div>
                  <p className="mt-1.5 flex items-center gap-1 text-[11px]" style={{ color: HOLO.muted }}>
                    {tr("escribiendo")}
                    <span className="inline-flex gap-0.5" aria-hidden>
                      {[0, 1, 2].map((i) => (
                        <span key={i} className="meet-punto size-1 rounded-full bg-current" style={{ animationDelay: `${i * 0.15}s` }} />
                      ))}
                    </span>
                  </p>
                </>
              ) : (
                <div className="flex items-center gap-2">
                  <span className="inline-flex size-7 animate-pulse items-center justify-center rounded-full bg-[#e53935] text-white">
                    <Mic size={14} aria-hidden />
                  </span>
                  <span className="flex h-5 items-center gap-0.5" aria-hidden>
                    {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                      <span key={i} className="meet-onda h-full w-[3px] rounded-full bg-[#e53935]" style={{ animationDelay: `${(i % 4) * 0.12}s` }} />
                    ))}
                  </span>
                  <span className="text-[11px]" style={{ color: HOLO.muted }}>
                    {tr("grabando un mensaje de voz…")}
                  </span>
                </div>
              )}
            </div>
          </li>
        ) : null}
        {!count && !doing ? (
          <li className="m-auto text-center text-meta" style={{ color: HOLO.muted }}>
            {tr("Ya están en la llamada: escribile a {pc}.", { pc: call.label })}
          </li>
        ) : null}
      </ul>
      {rec.recording ? (
        // Grabando: cuánto va, descartar o mandar
        <div className="flex items-center gap-2 border-t px-3 py-2" style={{ borderColor: HOLO.soft }}>
          <span className="size-2.5 shrink-0 animate-pulse rounded-full bg-[#e53935]" aria-hidden />
          <span className="flex-1 text-ui tabular-nums" aria-live="polite">
            {tr("Grabando")} · {mmss(rec.seconds)} / {mmss(MAX_SECONDS)}
          </span>
          <button type="button" onClick={rec.cancel} className="inline-flex size-8 items-center justify-center rounded-full hover:bg-[rgba(224,86,63,0.12)]" aria-label={tr("Descartar el mensaje de voz")} title={tr("Descartar el mensaje de voz")}>
            <Trash2 size={15} aria-hidden style={{ color: "#c0392b" }} />
          </button>
          <button type="button" onClick={rec.stop} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#2fa36b] px-3 text-[13px] font-semibold text-white hover:brightness-110" aria-label={tr("Enviar el mensaje de voz")}>
            <Square size={11} aria-hidden /> {tr("Enviar")}
          </button>
        </div>
      ) : (
        <form
          className="flex items-end gap-2 border-t px-3 py-2"
          style={{ borderColor: HOLO.soft }}
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <textarea
            className="min-h-9 w-full flex-1 resize-none rounded-2xl border border-line-strong bg-surface px-3 py-1.5 text-ui text-ink"
            rows={big ? 2 : 1}
            maxLength={2000}
            value={text}
            onChange={(e) => write(e.target.value)}
            onBlur={() => onActivity?.("idle")}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            placeholder={tr("Escribí un mensaje…")}
            aria-label={tr("Mensaje para {pc}", { pc: call.label })}
          />
          {text.trim() ? (
            <button type="submit" className="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-white hover:brightness-110" style={{ background: MINE }} aria-label={tr("Enviar")} title={tr("Enviar")}>
              <Send size={15} aria-hidden />
            </button>
          ) : (
            <button type="button" onClick={rec.start} className="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-white hover:brightness-110" style={{ background: "#2fa36b" }} aria-label={tr("Grabar un mensaje de voz")} title={tr("Grabar un mensaje de voz")}>
              <Mic size={16} aria-hidden />
            </button>
          )}
        </form>
      )}
    </section>
  );
}

/**
 * **La llamada minimizada**: una pastilla con el nombre de la otra oficina. Si mientras tanto llegan mensajes, late en
 * verde y cuenta cuántos no viste; al tocarla vuelve la ventanita.
 */
export function MeetPill({ label, unread, onOpen }: { label: string; /** mensajes de la otra oficina que llegaron con la ventanita minimizada */ unread: number; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`oficina-dia pointer-events-auto inline-flex h-10 items-center gap-2 rounded-full border bg-[rgba(255,255,255,0.98)] px-4 text-ui font-medium text-[#1c2540] shadow-lg ${unread ? "meet-pastilla" : ""}`}
      style={{ borderColor: unread ? "#2fa36b" : "rgba(47,111,237,0.42)" }}
      aria-label={unread ? tr("Videollamada con {pc}: {n} mensajes sin ver", { pc: label, n: String(unread) }) : tr("Videollamada con {pc}", { pc: label })}
    >
      <style>{CSS}</style>
      <span className="size-2 animate-pulse rounded-full bg-[#e53935]" aria-hidden />
      <span className="max-w-[220px] truncate">{tr("Videollamada con {pc}", { pc: label })}</span>
      {unread ? (
        <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#2fa36b] px-1.5 text-[11px] font-bold text-white" aria-hidden>
          {unread}
        </span>
      ) : null}
    </button>
  );
}

/** El círculo con la inicial de la otra oficina, en su color (al lado de lo que dice). */
function Initial({ rgb, letter }: { rgb: string; letter: string }) {
  return (
    <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white" style={{ background: `rgb(${rgb})` }} aria-hidden>
      {letter}
    </span>
  );
}

/** Un mensaje de voz dentro de un globo: los controles del navegador (reproducir, pausar y adelantar) y cuánto dura. */
function VoiceNote({ src, seconds }: { src: string; seconds: number }) {
  return (
    <div className="mt-1 flex min-w-[200px] items-center gap-2">
      <audio controls preload="metadata" src={src} className="h-8 w-full min-w-0" aria-label={tr("Mensaje de voz de {s} segundos", { s: String(Math.round(seconds)) })} />
      <span className="shrink-0 text-[11px] tabular-nums opacity-80">{mmss(seconds)}</span>
    </div>
  );
}

/**
 * El grabador de un mensaje de voz: el micrófono de la PC, comprimido para voz (Opus, poco peso). `start` pide el
 * micrófono y empieza; `stop` termina y lo manda; `cancel` lo descarta. Se corta solo al llegar al tope.
 */
function useRecorder(onVoice: (audio: string, mime: string, seconds: number) => void) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const media = useRef<{ rec: MediaRecorder; stream: MediaStream; chunks: Blob[]; since: number; send: boolean; timer: number } | null>(null);
  const out = useRef(onVoice);
  useEffect(() => {
    out.current = onVoice;
  });

  const finish = (send: boolean) => {
    const m = media.current;
    if (!m) return;
    m.send = send;
    if (m.rec.state !== "inactive") m.rec.stop();
  };
  // Al cerrarse la ventanita con una grabación a medias: se descarta y se suelta el micrófono
  useEffect(() => () => finish(false), []);

  async function start() {
    if (media.current) return;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      toast.error(tr("No se pudo usar el micrófono: revisá que esté conectado y que opensoma tenga permiso para usarlo."));
      return;
    }
    const mime = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/webm"].find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
    const rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 24_000 });
    const m = { rec, stream, chunks: [] as Blob[], since: performance.now(), send: false, timer: 0 };
    media.current = m;
    rec.ondataavailable = (e) => {
      if (e.data.size) m.chunks.push(e.data);
    };
    rec.onstop = () => {
      window.clearInterval(m.timer);
      for (const t of stream.getTracks()) t.stop();
      media.current = null;
      setRecording(false);
      const took = Math.max(1, (performance.now() - m.since) / 1000);
      if (!m.send || !m.chunks.length) return;
      const type = (rec.mimeType || mime || "audio/webm").replace(/\s+/g, "");
      const reader = new FileReader();
      reader.onload = () => {
        const b64 = String(reader.result ?? "").split(",")[1] ?? "";
        if (!b64) return;
        if (b64.length > MAX_AUDIO) toast.error(tr("El mensaje de voz quedó muy largo: grabá uno más corto."));
        else out.current(b64, type, Math.round(took * 10) / 10);
      };
      reader.readAsDataURL(new Blob(m.chunks, { type }));
    };
    rec.start(250);
    setSeconds(0);
    setRecording(true);
    m.timer = window.setInterval(() => {
      const s = (performance.now() - m.since) / 1000;
      setSeconds(s);
      if (s >= MAX_SECONDS) finish(true);
    }, 200);
  }

  return { recording, seconds, start: () => void start(), stop: () => finish(true), cancel: () => finish(false) };
}
