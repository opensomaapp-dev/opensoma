"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Phone, PhoneOff, Video } from "lucide-react";
import { CamFeed } from "@/components/office/CallChat";
import { MeetChat, MeetPill, useMeetCorner } from "@/components/office/MeetChat";
import { useOfficeLooks } from "@/lib/hooks/office-style";
import { useMeet, type Meet } from "@/lib/meet/use-meet";
import { hueRgb } from "@/lib/office/building";
import { VOS_KEY } from "@/lib/office/people";
import { studioPisos } from "@/lib/studio";
import { tr } from "@/i18n/text";

const Ctx = createContext<Meet | null>(null);

/** Meet, desde cualquier pantalla: la llamada en curso y cómo llamar, atender, escribir y cortar. Fuera del proveedor, null. */
export const useMeetCall = () => useContext(Ctx);

/**
 * **Meet arriba de todas las pantallas.** Mantiene la llamada con otra oficina (por la línea directa entre las PCs) y
 * muestra lo suyo estés donde estés en la app: el aviso de **llamada entrante** (la cámara y el nombre de quien llama,
 * atender o cortar), el de **«Llamando…»** mientras esperás que atiendan, y la **charla** una vez atendida (texto y
 * mensajes de voz). Si además está abierta la Oficina, la llamada se ve en el juego (`bindWorld`).
 */
export function MeetProvider({ children }: { children: ReactNode }) {
  const pisosApi = studioPisos();
  const corner = useMeetCorner();
  // Las otras PCs: para saber a cuál contestarle (el puente dice el nombre de quien manda)
  const pisos = useQuery({ queryKey: ["oficina", "pisos"], queryFn: () => pisosApi!.lista(), enabled: Boolean(pisosApi), refetchInterval: 30_000 });
  const mine = useQuery({ queryKey: ["pisos", "proyecto"], queryFn: () => fetch("/api/project").then((r) => (r.ok ? (r.json() as Promise<{ shared?: { repo?: string } | null }>) : null)), staleTime: 60_000, enabled: Boolean(pisosApi) });
  // ¿El Vos de esta oficina contesta solo si nadie atiende? (el interruptor de Pisos → Pedidos entre oficinas)
  const auto = useQuery({ queryKey: ["meet", "contesta-sola"], queryFn: () => fetch("/api/meet/answer").then((r) => (r.ok ? (r.json() as Promise<{ auto: boolean }>) : { auto: false })), staleTime: 60_000, enabled: Boolean(pisosApi) });
  const { looks } = useOfficeLooks();
  const meet = useMeet({ pcs: pisos.data?.pisos ?? [], myLook: (looks[VOS_KEY] as Record<string, string | null> | undefined) ?? null, project: mine.data?.shared?.repo ?? null, autoAnswer: auto.data?.auto === true });
  // La llamada minimizada (cuál) y cuántos mensajes de la otra oficina había al minimizarla: los que llegan después
  // son los que la pastilla marca como no vistos
  const [hidden, setHidden] = useState("");
  const [seen, setSeen] = useState(0);
  const theirs = meet.call?.messages.reduce((n, m) => n + (m.mine ? 0 : 1), 0) ?? 0;
  const call = meet.call;
  const rgb = call?.hue == null ? "47, 111, 237" : hueRgb(call.hue);

  return (
    <Ctx.Provider value={meet}>
      {children}
      {call && call.stage === "ringing" ? (
        // Sonando: te llaman (atender o cortar) o estás llamando (cortar)
        <div className="pointer-events-none fixed inset-x-0 top-4 z-[70] flex justify-center px-4">
          <section
            role="alertdialog"
            aria-label={call.dir === "in" ? tr("Videollamada entrante de {pc}", { pc: call.label }) : tr("Llamando a {pc}", { pc: call.label })}
            className="oficina-dia meet-aviso pointer-events-auto flex w-[min(440px,100%)] items-center gap-4 rounded-2xl border bg-[rgba(255,255,255,0.98)] p-3 pr-4 text-[#1c2540] shadow-xl"
            style={{ borderColor: `rgba(${rgb}, 0.55)`, boxShadow: `0 12px 40px rgba(28, 37, 64, 0.32), 0 0 0 4px rgba(${rgb}, 0.14)` }}
          >
            <style>{`
@keyframes meet-aviso-in { from { opacity: 0; transform: translateY(-14px) scale(.96); } to { opacity: 1; transform: none; } }
@keyframes meet-anillo { 0% { transform: scale(1); opacity: .7; } 100% { transform: scale(1.55); opacity: 0; } }
@keyframes meet-timbre { 0%, 100% { transform: rotate(0); } 15% { transform: rotate(-14deg); } 30% { transform: rotate(12deg); } 45% { transform: rotate(-8deg); } 60% { transform: rotate(6deg); } }
.meet-aviso { animation: meet-aviso-in .28s cubic-bezier(.2,.8,.2,1) both; }
.meet-anillo { animation: meet-anillo 1.6s ease-out infinite; }
.meet-timbre { animation: meet-timbre 1.2s ease-in-out infinite; transform-origin: 50% 50%; }
@media (prefers-reduced-motion: reduce) { .meet-aviso, .meet-anillo, .meet-timbre { animation: none; } }
`}</style>
            <div className="relative size-[72px] shrink-0">
              <span className="meet-anillo absolute inset-0 rounded-full" style={{ border: `2px solid rgb(${rgb})` }} aria-hidden />
              <span className="meet-anillo absolute inset-0 rounded-full" style={{ border: `2px solid rgb(${rgb})`, animationDelay: ".8s" }} aria-hidden />
              <div className="absolute inset-0 overflow-hidden rounded-full" style={{ background: `linear-gradient(180deg, rgba(${rgb}, 0.22), rgba(${rgb}, 0.08))`, border: `2px solid rgb(${rgb})` }}>
                <CamFeed look={call.look} suit={call.hue} talks={0} label={tr("La cámara de {pc}", { pc: call.label })} className="size-full" other />
              </div>
            </div>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 text-meta font-medium text-[rgba(72,88,120,0.92)]">
                {call.dir === "in" ? <span className="size-2 animate-pulse rounded-full bg-[#2fa36b]" aria-hidden /> : <Video size={13} aria-hidden />}
                {call.dir === "in" ? tr("Videollamada entrante") : tr("Llamando…")}
              </p>
              <p className="line-clamp-2 text-[17px] leading-tight font-bold break-words" title={call.label}>
                {call.label}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={call.dir === "in" ? meet.decline : meet.hangUp}
                title={call.dir === "in" ? tr("Cortar: se le avisa que no pudiste atender y que intente más tarde") : tr("Cortar la llamada")}
                aria-label={tr("Cortar")}
                className="inline-flex size-11 items-center justify-center rounded-full bg-[#e0563f] text-white shadow-md transition-[filter,transform] hover:brightness-110 active:scale-95"
              >
                <PhoneOff size={18} aria-hidden />
              </button>
              {call.dir === "in" ? (
                <button
                  type="button"
                  onClick={() => {
                    setHidden("");
                    meet.accept();
                  }}
                  title={tr("Atender la llamada")}
                  aria-label={tr("Atender")}
                  className="inline-flex size-11 items-center justify-center rounded-full bg-[#2fa36b] text-white shadow-md transition-[filter,transform] hover:brightness-110 active:scale-95"
                >
                  <Phone size={18} className="meet-timbre" aria-hidden />
                </button>
              ) : null}
            </div>
          </section>
        </div>
      ) : null}
      {call && call.stage === "live" ? (
        // Atendida: la charla, abajo a la izquierda (no tapa la sala de reuniones; se minimiza a una pastilla)
        <div className={corner.className} style={corner.style}>
          {hidden === call.id ? (
            <MeetPill label={call.label} unread={Math.max(0, theirs - seen)} onOpen={() => setHidden("")} />
          ) : (
            <MeetChat call={call} onSay={meet.say} onVoice={meet.voice} onFile={meet.file} onActivity={meet.activity} onHangUp={meet.hangUp} onMinimize={() => (setSeen(theirs), setHidden(call.id))} />
          )}
        </div>
      ) : null}
    </Ctx.Provider>
  );
}
