"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, MicOff } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { tr, intlLocale } from "@/i18n/text";

/**
 * Micrófono de los chats: dictar en vez de escribir.
 *  · Dentro de opensoma Studio: el dictado del sistema, que escribe en la caja con el foco (Windows 11: Win+H;
 *    macOS: Iniciar dictado). Electron no trae el reconocimiento de voz de Chrome.
 *  · En Chrome o Edge: el reconocimiento de voz del navegador; el texto aparece en la caja mientras hablás.
 */

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

declare global {
  interface Window {
    webkitSpeechRecognition?: new () => Recognition;
    SpeechRecognition?: new () => Recognition;
  }
}

const studioDictation = () => (typeof window !== "undefined" ? window.studio?.dictado : undefined);
const browserRecognition = () => (typeof window !== "undefined" ? (window.SpeechRecognition ?? window.webkitSpeechRecognition) : undefined);

const ERRORS: Record<string, string> = {
  "not-allowed": tr("No hay permiso para usar el micrófono: habilitalo en el navegador."),
  "audio-capture": tr("No se encontró un micrófono."),
  network: tr("El reconocimiento de voz necesita internet."),
  "no-speech": tr("No se escuchó nada."),
};

export function VoiceButton({
  value,
  onChange,
  target,
  disabled,
}: {
  /** Lo que ya está escrito: lo dictado se agrega al final. */
  value: string;
  onChange: (text: string) => void;
  /** La caja del mensaje (el dictado del sistema escribe en la que tiene el foco). */
  target: React.RefObject<HTMLTextAreaElement | null>;
  disabled?: boolean;
}) {
  const [listening, setListening] = useState(false);
  const [mode, setMode] = useState<"studio" | "browser" | null>(null);
  const rec = useRef<Recognition | null>(null);
  const base = useRef("");

  useEffect(() => {
    setMode(studioDictation() ? "studio" : browserRecognition() ? "browser" : null);
    return () => rec.current?.stop();
  }, []);

  if (!mode) return null;

  async function toggle() {
    if (mode === "studio") {
      target.current?.focus();
      const r = await studioDictation()!();
      if (r.ok && r.system === "mac") toast(tr("Hablá: macOS escribe en la caja del mensaje"), { description: tr("Para terminar, tocá Listo en el micrófono de macOS o apretá Esc.") });
      else if (r.ok) toast(tr("Hablá: Windows escribe en la caja del mensaje"), { description: tr("Para terminar, tocá el micrófono de la barra de Windows o apretá Win+H.") });
      else toast.error(`No se pudo abrir el dictado por voz: ${r.error}`);
      return;
    }
    if (listening) {
      rec.current?.stop();
      return;
    }
    const Ctor = browserRecognition()!;
    const r = new Ctor();
    r.lang = navigator.language?.startsWith("es") ? navigator.language : intlLocale();
    r.continuous = true;
    r.interimResults = true;
    base.current = value ? `${value.replace(/\s+$/, "")} ` : "";
    let finalText = "";
    r.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) finalText += res[0].transcript;
        else interim += res[0].transcript;
      }
      onChange(`${base.current}${finalText}${interim}`.replace(/\s+/g, " ").trimStart());
    };
    r.onerror = (e) => {
      if (e.error !== "aborted") toast.error(ERRORS[e.error] ?? tr("El reconocimiento de voz falló ({error})", { error: e.error }));
    };
    r.onend = () => {
      setListening(false);
      rec.current = null;
      target.current?.focus();
    };
    rec.current = r;
    setListening(true);
    r.start();
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={disabled}
      className={cn(
        "relative inline-flex size-8 shrink-0 items-center justify-center rounded text-ink-muted hover:bg-surface-hover hover:text-ink disabled:opacity-40",
        listening && "bg-danger-tint text-danger hover:bg-danger-tint hover:text-danger",
      )}
      title={mode === "studio" ? tr("Dictar por voz (dictado del sistema)") : listening ? tr("Dejar de escuchar") : tr("Dictar por voz")}
      aria-label={listening ? tr("Dejar de escuchar") : tr("Dictar por voz")}
      aria-pressed={listening}
    >
      {listening ? <span className="absolute inset-0 animate-ping rounded bg-danger/20" aria-hidden /> : null}
      {listening ? <MicOff size={16} /> : <Mic size={16} />}
    </button>
  );
}
