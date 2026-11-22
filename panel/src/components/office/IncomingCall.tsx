"use client";

import { useEffect, useRef, useState } from "react";
import { Phone, PhoneOff } from "lucide-react";
import { toast } from "sonner";
import { acceptCall, askOnCalls, declineCall, type OfficeWorld } from "@/lib/office/engine";
import { hueRgb } from "@/lib/office/building";
import { tr } from "@/i18n/text";
import { CamFeed } from "./CallChat";
import { HOLO } from "./holo";

/**
 * **El aviso de llamada entrante.** Cuando el Vos de otra oficina te escribe (un pedido entre oficinas para esta PC),
 * en la pantalla del juego aparece esto, como en una aplicación de reuniones: la cámara de quien llama (su Vos,
 * vestido como lo vistieron allá, con el saco del color de su oficina), su nombre, de qué se trata y dos botones.
 * **Atender** abre la charla (`CallChat`) y en la sala de reuniones empieza la llamada; **Cortar** la corta, a la otra
 * oficina se le avisa que no pudiste atender y que intente más tarde (un mensaje `busy` en la charla del pedido) y el
 * pedido queda esperando (se responde después, desde la charla). Y al revés: si la que cortó fue la otra oficina en una
 * llamada tuya, acá se avisa («no pudo atender: intentá más tarde»). Si nadie hace nada, a los 25 segundos queda como
 * perdida. Mientras suena, el juego espera: la llamada no se atiende sola (`world.callsAsk`).
 *
 * Mira `world.visit` cada tanto (el juego cambia por su cuenta, sin avisarle a React).
 */
export function IncomingCall({
  world,
  onAccept,
  onDecline,
  skip = null,
}: {
  world: OfficeWorld;
  onAccept?: (key: string) => void;
  onDecline?: (key: string) => void;
  /** Una llamada de Meet (la línea directa): su aviso lo muestra `MeetProvider`, arriba de todas las pantallas. */
  skip?: string | null;
}) {
  const [, setBeat] = useState(0);
  // La que estaba sonando la última vez que se miró: para avisar si quedó perdida
  const ringing = useRef<{ key: string; from: string } | null>(null);
  const skipRef = useRef(skip);
  useEffect(() => {
    skipRef.current = skip;
  }, [skip]);
  // Las llamadas tuyas que la otra oficina no pudo atender y ya se avisaron
  const told = useRef(new Set<string>());
  useEffect(() => {
    askOnCalls(world, true);
    const id = window.setInterval(() => {
      const v = world.visit && world.visit.key !== skipRef.current ? world.visit : null;
      const was = ringing.current;
      if (was && v && v.key === was.key && v.stage === "leaving" && v.unanswered === "missed") {
        toast(tr("Llamada perdida de {pc}", { pc: was.from }), { description: tr("El pedido sigue esperando: lo respondés desde la charla.") });
      }
      // La otra oficina cortó la llamada: se avisa una vez
      if (v && v.endedBy === "them" && !told.current.has(v.key)) {
        told.current.add(v.key);
        toast(tr("{pc} cortó la llamada", { pc: v.from }));
      }
      // La que hiciste vos y nadie atendió: se avisa una vez
      if (v && v.dir === "out" && v.unanswered === "missed" && !told.current.has(v.key)) {
        told.current.add(v.key);
        toast.warning(tr("{pc} no atendió", { pc: v.from }), { description: tr("Probá más tarde: el pedido sigue abierto.") });
      }
      // La que hiciste vos y la otra oficina cortó: se avisa una vez
      if (v && v.unanswered === "busy" && !told.current.has(v.key)) {
        told.current.add(v.key);
        toast.warning(tr("{pc} no pudo atender", { pc: v.from }), { description: tr("Intentá más tarde: el pedido sigue abierto.") });
      }
      ringing.current = v && v.stage === "ringing" && v.ask ? { key: v.key, from: v.from } : null;
      setBeat((n) => (n + 1) % 1_000_000);
    }, 250);
    return () => {
      window.clearInterval(id);
      askOnCalls(world, false);
    };
  }, [world]);

  const v = world.visit ?? null;
  if (!v || v.key === skip || v.stage !== "ringing" || !v.ask) return null;
  const rgb = v.hue === null ? "47, 111, 237" : hueRgb(v.hue);
  return (
    <div className="pointer-events-none absolute inset-x-0 top-4 z-30 flex justify-center px-4">
      <section
        role="alertdialog"
        aria-label={tr("Videollamada entrante de {pc}", { pc: v.from })}
        className="oficina-dia oficina-llamada pointer-events-auto flex w-[min(420px,100%)] items-center gap-4 rounded-2xl border bg-[rgba(255,255,255,0.97)] p-3 pr-4 shadow-xl"
        style={{ borderColor: `rgba(${rgb}, 0.55)`, color: HOLO.text, boxShadow: `0 12px 40px rgba(28, 37, 64, 0.28), 0 0 0 4px rgba(${rgb}, 0.12)` }}
      >
        <style>{`
@keyframes oficina-llamada-in { from { opacity: 0; transform: translateY(-14px) scale(.96); } to { opacity: 1; transform: none; } }
@keyframes oficina-llamada-anillo { 0% { transform: scale(1); opacity: .7; } 100% { transform: scale(1.55); opacity: 0; } }
@keyframes oficina-llamada-timbre { 0%, 100% { transform: rotate(0); } 15% { transform: rotate(-14deg); } 30% { transform: rotate(12deg); } 45% { transform: rotate(-8deg); } 60% { transform: rotate(6deg); } }
.oficina-llamada { animation: oficina-llamada-in .28s cubic-bezier(.2,.8,.2,1) both; }
.oficina-llamada-anillo { animation: oficina-llamada-anillo 1.6s ease-out infinite; }
.oficina-llamada-timbre { animation: oficina-llamada-timbre 1.2s ease-in-out infinite; transform-origin: 50% 50%; }
@media (prefers-reduced-motion: reduce) { .oficina-llamada, .oficina-llamada-anillo, .oficina-llamada-timbre { animation: none; } }
`}</style>
        {/* La cámara de quien llama, con los anillos de «está sonando» */}
        <div className="relative size-[72px] shrink-0">
          <span className="oficina-llamada-anillo absolute inset-0 rounded-full" style={{ border: `2px solid rgb(${rgb})` }} aria-hidden />
          <span className="oficina-llamada-anillo absolute inset-0 rounded-full" style={{ border: `2px solid rgb(${rgb})`, animationDelay: ".8s" }} aria-hidden />
          <div className="absolute inset-0 overflow-hidden rounded-full" style={{ background: `linear-gradient(180deg, rgba(${rgb}, 0.22), rgba(${rgb}, 0.08))`, border: `2px solid rgb(${rgb})` }}>
            <CamFeed look={v.look ?? null} suit={v.hue} talks={0} label={tr("La cámara de {pc}", { pc: v.from })} className="size-full" other />
          </div>
        </div>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-meta font-medium" style={{ color: HOLO.muted }}>
            <span className="size-2 animate-pulse rounded-full bg-[#2fa36b]" aria-hidden />
            {tr("Videollamada entrante")}
          </p>
          <p className="truncate text-[17px] leading-tight font-bold">{v.from}</p>
          {v.asks ? (
            <p className="mt-0.5 truncate text-meta" style={{ color: HOLO.muted }} title={v.askFull || v.asks}>
              {v.asks}
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const [key, from] = [v.key, v.from];
              if (declineCall(world)) {
                onDecline?.(key);
                toast(tr("Cortaste la llamada de {pc}", { pc: from }), { description: tr("Le avisamos que no pudiste atender y que intente más tarde.") });
              }
              setBeat((n) => n + 1);
            }}
            title={tr("Cortar: se le avisa que no pudiste atender y que intente más tarde")}
            aria-label={tr("Cortar")}
            className="inline-flex size-11 items-center justify-center rounded-full bg-[#e0563f] text-white shadow-md transition-[filter,transform] hover:brightness-110 active:scale-95"
          >
            <PhoneOff size={18} aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => {
              const key = v.key;
              if (acceptCall(world)) onAccept?.(key);
              setBeat((n) => n + 1);
            }}
            title={tr("Atender la llamada")}
            aria-label={tr("Atender")}
            className="inline-flex size-11 items-center justify-center rounded-full bg-[#2fa36b] text-white shadow-md transition-[filter,transform] hover:brightness-110 active:scale-95"
          >
            <Phone size={18} className="oficina-llamada-timbre" aria-hidden />
          </button>
        </div>
      </section>
    </div>
  );
}
