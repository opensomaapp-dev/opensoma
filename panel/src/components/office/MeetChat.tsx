"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Download, FileText, Maximize2, Mic, Minimize2, Minus, Paperclip, Pause, PhoneOff, Play, Send, Square, Trash2, Video } from "lucide-react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { toast } from "sonner";
import { MEET_FILE_MAX, MEET_FILE_TYPES, meetFileProblem, type MeetCall, type MeetMessage } from "@/lib/meet/state";
import { hueRgb } from "@/lib/office/building";
import { intlLocale, tr } from "@/i18n/text";
import { CallVideo } from "./CallChat";
import { HOLO } from "./holo";
import { usePreferences } from "@/components/layout/preferences-provider";

/**
 * Dónde se apoya la ventanita de la llamada: **abajo a la izquierda**, justo al lado del menú (en la Oficina, sobre la
 * cocina). Antes iba abajo a la derecha y tapaba la sala de reuniones, que es donde se ve la llamada. Sigue al menú
 * si se achica. `--meet-left` le dice a la ventanita cuánto lugar le queda a la derecha.
 */
export function useMeetCorner(): { className: string; style: React.CSSProperties } {
  const { sidebarCollapsed } = usePreferences();
  const left = sidebarCollapsed ? "calc(3.5rem + 1rem)" : "calc(var(--sidebar-width) + 1rem)";
  return { className: "pointer-events-none fixed bottom-4 z-[70] flex items-end", style: { left, ["--meet-left" as string]: left } };
}
/** El ancho y el alto que le quedan a la ventanita, apoyada a la izquierda. */
const ROOM_W = "calc(100vw - var(--meet-left, 1rem) - 1rem)";
const ROOM_H = "calc(100vh - 2rem)";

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
 * - Se manda un **archivo** con el clip (un contrato, un documento: solo tipos conocidos y hasta 4 MB). El que te
 *   mandan aparece con su nombre y un botón para **guardarlo** donde elijas; nunca se guarda solo.
 *
 * La llamada dura hasta que alguno de los dos aprieta **Cortar**.
 */
export function MeetChat({
  call,
  onSay,
  onVoice,
  onFile,
  onActivity,
  onHangUp,
  onMinimize,
}: {
  call: MeetCall;
  onSay: (text: string) => void;
  onVoice: (audio: string, mime: string, seconds: number) => void;
  /** Mandar un archivo (entero, en base64). Sin esto, la ventanita no muestra el clip. */
  onFile?: (name: string, size: number, data: string) => void;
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
  // Estirar la ventanita desde su esquina de arriba a la derecha (está apoyada abajo a la izquierda: crece para allá)
  const grab = (e: ReactPointerEvent<HTMLSpanElement>) => {
    if (max) return;
    e.preventDefault();
    const from = { x: e.clientX, y: e.clientY, ...size };
    // Cuánto puede crecer hacia la derecha (se mide ahora: después React ya soltó el evento)
    const room = window.innerWidth - (e.currentTarget.closest("section")?.getBoundingClientRect().left ?? 16) - 16;
    let last = size;
    const fit = (v: number, lo: number, hi: number) => Math.round(Math.min(Math.max(v, lo), Math.max(lo, hi)));
    const move = (ev: PointerEvent) => {
      last = { w: fit(from.w + ev.clientX - from.x, SIZE_MIN.w, room), h: fit(from.h + from.y - ev.clientY, SIZE_MIN.h, window.innerHeight - 32) };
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
  // Elegir un archivo para mandar: solo documentos conocidos, y hasta el tope
  const picker = useRef<HTMLInputElement>(null);
  const pick = (f: File | undefined) => {
    if (!f || !onFile) return;
    const why = meetFileProblem(f.name, f.size);
    if (why === "type") return void toast.error(tr("Ese tipo de archivo no se puede mandar."), { description: tr("Se pueden mandar: {tipos}.", { tipos: MEET_FILE_TYPES.join(", ") }) });
    if (why === "size") return void toast.error(tr("El archivo es muy grande: se pueden mandar hasta {mb} MB.", { mb: String(MEET_FILE_MAX / 1024 / 1024) }));
    const reader = new FileReader();
    reader.onload = () => {
      const data = String(reader.result ?? "").split(",")[1] ?? "";
      if (data) onFile(f.name, f.size, data);
      else toast.error(tr("No se pudo leer el archivo."));
    };
    reader.onerror = () => toast.error(tr("No se pudo leer el archivo."));
    reader.readAsDataURL(f);
  };
  const status = doing === "typing" ? tr("está escribiendo…") : doing === "recording" ? tr("está grabando un mensaje de voz…") : tr("en la llamada");

  return (
    <section
      className="oficina-dia oficina-holo pointer-events-auto relative flex flex-col overflow-hidden rounded-xl border bg-[rgba(255,255,255,0.98)] shadow-lg"
      style={{ borderColor: HOLO.line, color: HOLO.text, width: max ? ROOM_W : `min(${size.w}px, ${ROOM_W})`, height: max ? ROOM_H : `min(${size.h}px, ${ROOM_H})` }}
      aria-label={tr("Videollamada con {pc}", { pc: call.label })}
    >
      <style>{CSS}</style>
      {/* Llegó un mensaje de la otra oficina: el borde hace un destello */}
      {incoming > incoming0 ? <span key={incoming} className="meet-llega pointer-events-none absolute inset-0 z-10 rounded-xl" aria-hidden /> : null}
      {/* De acá se estira (la esquina de arriba a la derecha) */}
      {max ? null : (
        <span onPointerDown={grab} className="absolute top-0 right-0 z-20 size-4 cursor-nesw-resize touch-none" title={tr("Arrastrá para cambiar el tamaño")} aria-hidden>
          <span className="absolute top-1 right-1 size-2 rounded-tr border-t-2 border-r-2" style={{ borderColor: HOLO.line }} />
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
                {m.audio ? <VoiceNote src={m.audio.src} seconds={m.audio.seconds} mine /> : null}
                {m.file ? <FileNote file={m.file} mine /> : null}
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
                {m.file ? <FileNote file={m.file} /> : null}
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
          <span className="text-ui tabular-nums" aria-live="polite">
            {tr("Grabando")} · {mmss(rec.seconds)} / {mmss(MAX_SECONDS)}
          </span>
          {/* Cuánto está captando el micrófono: si la barra no se mueve, no te está escuchando */}
          <span className="h-2 min-w-8 flex-1 overflow-hidden rounded-full bg-[rgba(72,88,120,0.16)]" title={tr("Lo que capta el micrófono")} aria-hidden>
            <span className="block h-full rounded-full bg-[#2fa36b] transition-[width] duration-100" style={{ width: `${Math.round(Math.min(1, rec.level * 3) * 100)}%` }} />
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
          {onFile ? (
            <>
              <input ref={picker} type="file" className="hidden" accept={MEET_FILE_TYPES.map((t) => `.${t}`).join(",")} onChange={(e) => (pick(e.target.files?.[0]), (e.target.value = ""))} tabIndex={-1} aria-hidden />
              <button type="button" onClick={() => picker.current?.click()} className="inline-flex size-9 shrink-0 items-center justify-center rounded-full hover:bg-[rgba(47,111,237,0.1)]" style={{ color: MINE }} aria-label={tr("Mandar un archivo")} title={tr("Mandar un archivo (un contrato, un documento): hasta {mb} MB", { mb: String(MEET_FILE_MAX / 1024 / 1024) })}>
                <Paperclip size={17} aria-hidden />
              </button>
            </>
          ) : null}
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

/** Cuánto pesa, para leer: «12 KB», «1,4 MB». */
const weight = (bytes: number) => (bytes >= 1024 * 1024 ? `${new Intl.NumberFormat(intlLocale(), { maximumFractionDigits: 1 }).format(bytes / 1024 / 1024)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

/**
 * Un archivo dentro de un globo: su nombre y cuánto pesa. El que te mandaron se va armando (dice cuánto falta) y,
 * cuando está entero, tiene el botón **Guardar**: la persona elige dónde (nunca se guarda solo).
 */
function FileNote({ file, mine = false }: { file: NonNullable<MeetMessage["file"]>; mine?: boolean }) {
  const got = file.data ? file.total : (file.parts?.filter((p) => p !== null).length ?? 0);
  const save = () => {
    if (!file.data) return;
    try {
      const bin = atob(file.data);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      // (como descarga, sea lo que sea: no se abre ni se muestra adentro de la app)
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch {
      toast.error(tr("No se pudo guardar el archivo."));
    }
  };
  return (
    <div className="mt-1 flex min-w-[210px] items-center gap-2.5">
      <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg" style={{ background: mine ? "rgba(255,255,255,0.2)" : "rgba(47,111,237,0.12)", color: mine ? "#ffffff" : MINE }} aria-hidden>
        <FileText size={18} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-ui font-semibold" title={file.name}>
          {file.name}
        </p>
        <p className="text-[10px] tabular-nums" style={{ opacity: 0.85 }}>
          {weight(file.size)}
          {!mine && !file.data ? ` · ${tr("recibiendo {a} de {b}", { a: String(got), b: String(file.total) })}` : ""}
        </p>
      </div>
      {!mine && file.data ? (
        <button type="button" onClick={save} className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-3 text-[12px] font-semibold text-white hover:brightness-110" style={{ background: MINE }} aria-label={tr("Guardar {archivo}", { archivo: file.name })} title={tr("Guardarlo: elegís dónde")}>
          <Download size={13} aria-hidden /> {tr("Guardar")}
        </button>
      ) : null}
    </div>
  );
}

/**
 * Un mensaje de voz dentro de un globo: un botón grande para escucharlo y pausarlo, la barra por donde va (se toca
 * para saltar) y el tiempo. Es un reproductor propio y no el del navegador, que dentro de un globo queda apretado y
 * apenas se ve. Si no se puede reproducir, lo dice.
 */
function VoiceNote({ src, seconds, mine = false }: { src: string; seconds: number; /** va en un globo tuyo (azul): los colores se invierten */ mine?: boolean }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [failed, setFailed] = useState(false);
  // (lo grabado con el micrófono no trae cuánto dura: vale lo que se midió al grabar)
  const total = Math.max(0.1, seconds);
  useEffect(() => {
    const a = new Audio(src);
    a.preload = "auto";
    audio.current = a;
    const tick = () => setAt(a.currentTime);
    const end = () => {
      setPlaying(false);
      setAt(0);
      a.currentTime = 0;
    };
    const stop = () => setPlaying(false);
    const fail = () => {
      setPlaying(false);
      setFailed(true);
    };
    a.addEventListener("timeupdate", tick);
    a.addEventListener("ended", end);
    a.addEventListener("pause", stop);
    a.addEventListener("error", fail);
    return () => {
      a.pause();
      a.removeEventListener("timeupdate", tick);
      a.removeEventListener("ended", end);
      a.removeEventListener("pause", stop);
      a.removeEventListener("error", fail);
      audio.current = null;
    };
  }, [src]);
  const toggle = () => {
    const a = audio.current;
    if (!a) return;
    if (playing) return a.pause();
    a.volume = 1;
    a.muted = false;
    a.play()
      .then(() => setPlaying(true))
      .catch(() => {
        setFailed(true);
        toast.error(tr("No se pudo reproducir el mensaje de voz: revisá el volumen y la salida de audio de la PC."));
      });
  };
  const seek = (e: ReactPointerEvent<HTMLDivElement>) => {
    const a = audio.current;
    if (!a) return;
    const box = e.currentTarget.getBoundingClientRect();
    const to = Math.min(1, Math.max(0, (e.clientX - box.left) / Math.max(1, box.width))) * total;
    a.currentTime = to;
    setAt(to);
  };
  const ink = mine ? "#ffffff" : MINE;
  return (
    <div className="mt-1 flex min-w-[210px] items-center gap-2.5" role="group" aria-label={tr("Mensaje de voz de {s} segundos", { s: String(Math.round(seconds)) })}>
      <button type="button" onClick={toggle} className="inline-flex size-9 shrink-0 items-center justify-center rounded-full transition-transform hover:brightness-110 active:scale-95" style={{ background: ink, color: mine ? MINE : "#ffffff" }} aria-label={playing ? tr("Pausar") : tr("Escuchar")} title={playing ? tr("Pausar") : tr("Escuchar")}>
        {playing ? <Pause size={16} aria-hidden /> : <Play size={16} className="ml-0.5" aria-hidden />}
      </button>
      <div className="min-w-0 flex-1">
        <div onPointerDown={seek} className="relative h-5 cursor-pointer" title={tr("Tocá para saltar a esa parte")}>
          <span className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full" style={{ background: mine ? "rgba(255,255,255,0.35)" : "rgba(47,111,237,0.2)" }} />
          <span className="absolute left-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full" style={{ background: ink, width: `${Math.min(100, (at / total) * 100)}%` }} />
          <span className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full shadow" style={{ background: ink, left: `${Math.min(100, (at / total) * 100)}%` }} />
        </div>
        <p className="flex items-center justify-between text-[10px] tabular-nums" style={{ opacity: 0.85 }}>
          <span className="inline-flex items-center gap-1">
            <Mic size={10} aria-hidden /> {failed ? tr("no se pudo reproducir") : playing || at > 0 ? mmss(at) : tr("Mensaje de voz")}
          </span>
          <span>{mmss(total)}</span>
        </p>
      </div>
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
  // Cuánto capta el micrófono ahora (0 a 1) y lo más fuerte que captó en esta grabación: si fue nada, no se manda
  const [level, setLevel] = useState(0);
  const media = useRef<{ rec: MediaRecorder; stream: MediaStream; chunks: Blob[]; since: number; send: boolean; timer: number; peak: number; meter: AudioContext | null } | null>(null);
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
    const m = { rec, stream, chunks: [] as Blob[], since: performance.now(), send: false, timer: 0, peak: 0, meter: null as AudioContext | null };
    media.current = m;
    // El medidor: cuánto sonido entra (si no se puede armar, se graba igual, sin medir)
    let read: (() => number) | null = null;
    try {
      const ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const buf = new Uint8Array(analyser.fftSize);
      m.meter = ctx;
      read = () => {
        analyser.getByteTimeDomainData(buf);
        let top = 0;
        for (const v of buf) top = Math.max(top, Math.abs(v - 128) / 128);
        return top;
      };
    } catch {
      read = null;
    }
    rec.ondataavailable = (e) => {
      if (e.data.size) m.chunks.push(e.data);
    };
    rec.onstop = () => {
      window.clearInterval(m.timer);
      for (const t of stream.getTracks()) t.stop();
      void m.meter?.close().catch(() => {});
      media.current = null;
      setRecording(false);
      setLevel(0);
      const took = Math.max(1, (performance.now() - m.since) / 1000);
      if (!m.send || !m.chunks.length) return;
      // El micrófono no captó nada (está silenciado, o el sistema no deja usarlo): mandarlo sería un mensaje mudo
      if (m.meter && m.peak < 0.02) {
        toast.error(tr("El micrófono no captó ningún sonido: no se mandó."), { description: tr("Revisá que el micrófono no esté silenciado y que sea el que está elegido en el sistema.") });
        return;
      }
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
      if (read) {
        const now = read();
        m.peak = Math.max(m.peak, now);
        setLevel(now);
      }
      if (s >= MAX_SECONDS) finish(true);
    }, 200);
  }

  return { recording, seconds, level, start: () => void start(), stop: () => finish(true), cancel: () => finish(false) };
}
