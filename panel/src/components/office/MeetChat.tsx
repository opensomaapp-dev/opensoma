"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, Minus, PhoneOff, Send, Square, Trash2, Video } from "lucide-react";
import { toast } from "sonner";
import type { MeetCall } from "@/lib/meet/state";
import { intlLocale, tr } from "@/i18n/text";
import { CallVideo } from "./CallChat";
import { HOLO, HOLO_BOX } from "./holo";

/** Un mensaje de voz dura como mucho esto (más no entra por la línea). */
const MAX_SECONDS = 90;
/** El tamaño máximo del audio ya en base64 (el mismo tope que revisa la otra PC). */
const MAX_AUDIO = 420_000;
const clock = (iso: string) => new Intl.DateTimeFormat(intlLocale(), { timeStyle: "short" }).format(new Date(iso));
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/**
 * **La ventanita de una llamada de Meet**, una vez atendida: arriba la cámara de la otra oficina (su Vos) con la tuya
 * chiquita en una esquina; abajo lo que se dicen, que llega en el momento por la línea directa entre las dos PCs. Se
 * escribe o se manda un **mensaje de voz** (el micrófono: grabás, lo ves correr y lo mandás o lo descartás). La
 * llamada dura hasta que alguno de los dos aprieta **Cortar**.
 */
export function MeetChat({ call, onSay, onVoice, onHangUp, onMinimize }: { call: MeetCall; onSay: (text: string) => void; onVoice: (audio: string, mime: string, seconds: number) => void; onHangUp: () => void; onMinimize: () => void }) {
  const [text, setText] = useState("");
  const list = useRef<HTMLUListElement>(null);
  const count = call.messages.length;
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [count]);
  const rec = useRecorder(onVoice);

  return (
    <section className="oficina-dia oficina-holo pointer-events-auto flex max-h-[min(480px,64vh)] w-[min(340px,calc(100vw-2rem))] flex-col overflow-hidden rounded-xl border bg-[rgba(255,255,255,0.96)] shadow-lg" style={{ borderColor: HOLO.line, color: HOLO.text }} aria-label={tr("Videollamada con {pc}", { pc: call.label })}>
      <header className="flex items-center gap-2 border-b px-3 py-2" style={{ borderColor: HOLO.soft }}>
        <span className="size-2 shrink-0 animate-pulse rounded-full bg-[#e53935]" aria-hidden />
        <Video size={14} aria-hidden style={{ color: "#2f6fed" }} />
        <h3 className="min-w-0 flex-1 truncate text-ui font-semibold" title={call.label}>
          {tr("Videollamada con {pc}", { pc: call.label })}
        </h3>
        <button type="button" onClick={onMinimize} className="rounded p-1 hover:bg-[rgba(47,111,237,0.08)]" aria-label={tr("Minimizar la llamada")} title={tr("Minimizar la llamada")}>
          <Minus size={14} aria-hidden />
        </button>
        <button type="button" onClick={onHangUp} className="inline-flex h-7 items-center gap-1 rounded-full bg-[#e0563f] px-2.5 text-[12px] font-semibold text-white hover:brightness-110" aria-label={tr("Cortar la llamada")} title={tr("Cortar la llamada: es la única forma de terminarla")}>
          <PhoneOff size={12} aria-hidden /> {tr("Cortar")}
        </button>
      </header>
      {call.auto ? (
        <p className="border-b px-3 py-1.5 text-[11px]" style={{ borderColor: HOLO.soft, color: HOLO.muted, background: "rgba(47,163,107,0.1)" }}>
          {tr("Atendió tu Vos y contesta solo. Si escribís, seguís vos.")}
        </p>
      ) : null}
      <CallVideo name={call.label} suit={call.hue} look={call.look} talking={call.messages.filter((m) => !m.mine).length} mine={call.messages.filter((m) => m.mine).length} />
      <ul ref={list} className="oficina-holo-scroll flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-3 py-2">
        {call.messages.map((m) => (
          <li key={m.id} className={m.mine ? "ml-6" : "mr-6"} style={m.pending ? { opacity: 0.65 } : undefined}>
            <div className="rounded-lg px-2.5 py-1.5" style={m.mine ? { background: "rgba(47,111,237,0.12)" } : HOLO_BOX}>
              <p className="text-[11px]" style={{ color: m.failed ? "#c0392b" : HOLO.muted }}>
                {m.mine ? (m.auto ? tr("Tu Vos") : tr("Vos")) : call.label}
                {m.auto && !m.mine ? ` · ${tr("contestó sola")}` : ""} · {m.failed ? tr("no se envió") : m.pending ? tr("enviando…") : clock(m.at)}
              </p>
              {m.text ? <p className="text-ui break-words whitespace-pre-wrap">{m.text}</p> : null}
              {m.audio ? (
                <div className="mt-1 flex items-center gap-2">
                  {/* (los controles del navegador: reproducir, pausar y adelantar) */}
                  <audio controls preload="metadata" src={m.audio.src} className="h-8 w-full min-w-0" aria-label={tr("Mensaje de voz de {s} segundos", { s: String(Math.round(m.audio.seconds)) })} />
                  <span className="shrink-0 text-[11px] tabular-nums" style={{ color: HOLO.muted }}>
                    {mmss(m.audio.seconds)}
                  </span>
                </div>
              ) : null}
            </div>
          </li>
        ))}
        {!count ? (
          <li className="text-center text-meta" style={{ color: HOLO.muted }}>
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
            if (!text.trim()) return;
            onSay(text);
            setText("");
          }}
        >
          <textarea
            className="min-h-9 w-full flex-1 resize-none rounded border border-line-strong bg-surface px-2 py-1.5 text-ui text-ink"
            rows={1}
            maxLength={2000}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                if (text.trim()) {
                  onSay(text);
                  setText("");
                }
              }
            }}
            placeholder={tr("Escribí un mensaje…")}
            aria-label={tr("Mensaje para {pc}", { pc: call.label })}
          />
          {text.trim() ? (
            <button type="submit" className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-[#2f6fed] text-white hover:brightness-110" aria-label={tr("Enviar")} title={tr("Enviar")}>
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
