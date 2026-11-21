"use client";

import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { PhoneOff, Video, X } from "lucide-react";
import { toast } from "sonner";
import { call } from "@/components/floors/SharedBoard";
import { announceFloorNews } from "@/lib/floor-news";
import { useOfficeLooks } from "@/lib/hooks/office-style";
import { hueRgb } from "@/lib/office/building";
import { hangUpCall, setVisit, type OfficeWorld } from "@/lib/office/engine";
import { VOS_KEY } from "@/lib/office/people";
import { tr } from "@/i18n/text";
import { CamFeed } from "./CallChat";
import { HOLO, HOLO_BOX } from "./holo";

/** Una oficina a la que se puede llamar: su nombre en el tablero (`name`), cómo se muestra, su color y si está sin conexión. */
export type CallTarget = { name: string; label: string; hue: number | null; offline?: boolean };

/**
 * **La pantallita de inicio de una videollamada**, en la oficina que llama. Se abre con el botón «Videollamada» del
 * juego, como la antesala de una reunión: tu cámara (tu Vos) y a quién llamás (las otras oficinas del proyecto). No
 * se escribe nada para llamar: se habla cuando atienden. **Llamar** crea el pedido para esa oficina (`ask` del tablero) y empieza la llamada: la pantallita
 * pasa a «Llamando a …», con la cámara de la otra oficina y el botón rojo para cortar (retira el pedido). Cuando
 * atienden, se cierra y sigue la charla (`CallChat`); si no pueden atender, el juego lo avisa.
 *
 * En la demo no va a ningún tablero: la llamada pasa en el juego (`setVisit`), con las oficinas de la demo.
 */
export function StartCall({ world, open, onOpenChange, targets, demo = false }: { world: OfficeWorld; open: boolean; onOpenChange: (open: boolean) => void; targets: CallTarget[]; demo?: boolean }) {
  const queryClient = useQueryClient();
  const { looks } = useOfficeLooks();
  const myLook = (looks[VOS_KEY] as Record<string, string | null> | undefined) ?? null;
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  // La llamada que se está haciendo: a quién y el pedido que se creó (para retirarlo si se corta)
  const [dialing, setDialing] = useState<{ target: CallTarget; key: string } | null>(null);
  const close = useRef(onOpenChange);
  useEffect(() => {
    close.current = onOpenChange;
  }, [onOpenChange]);

  // Mientras llama: cuando atienden (o se corta), la pantallita se cierra y sigue la charla
  useEffect(() => {
    if (!dialing) return;
    const since = Date.now();
    const id = window.setInterval(() => {
      const v = world.visit ?? null;
      const mine = v && v.dir === "out" && (v.key === dialing.key || v.from === dialing.target.label);
      // (atendieron, se cortó, o pasó demasiado sin que empiece)
      if ((mine && v.stage !== "ringing") || (!mine && Date.now() - since > 20_000)) {
        setDialing(null);
        close.current(false);
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [dialing, world]);

  if (!open) return null;
  const target = targets.find((t) => t.name === to) ?? null;

  async function start() {
    if (!target) return;
    // (no se escribe nada para llamar: se habla cuando atienden. El pedido queda con este texto)
    const text = tr("Quiere hablar por videollamada.");
    if (demo) {
      const key = `D-${Math.round(world.t / 1000)}`;
      setVisit(world, { key, from: target.label, hue: target.hue, dir: "out", text, hold: true });
      setDialing({ target, key });
      return;
    }
    setBusy(true);
    try {
      const board = await call({ op: "ask", text, to: target.name, run: null, question: null });
      queryClient.setQueryData(["pisos", "tablero"], board);
      announceFloorNews("tablero");
      // El pedido que se acaba de crear: el más nuevo de esta PC para esa oficina, todavía abierto
      const made = [...(board.requests ?? [])].reverse().find((r) => r.status === "open" && r.to === target.name && r.from.floor === board.floor);
      setDialing({ target, key: made?.id ?? "" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function hangUp() {
    const d = dialing;
    setDialing(null);
    hangUpCall(world);
    close.current(false);
    if (demo || !d?.key) return;
    try {
      queryClient.setQueryData(["pisos", "tablero"], await call({ op: "cancel", request: d.key }));
      announceFloorNews("tablero");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }

  const rgb = (hue: number | null) => (hue === null ? "47, 111, 237" : hueRgb(hue));
  return (
    <div className="pointer-events-none absolute bottom-3 left-3 z-30 flex items-end">
      <section
        className="oficina-dia oficina-holo pointer-events-auto flex max-h-[min(560px,calc(100%-1rem))] w-[min(340px,calc(100vw-2rem))] flex-col overflow-hidden rounded-xl border bg-[rgba(255,255,255,0.97)] shadow-lg"
        style={{ borderColor: HOLO.line, color: HOLO.text }}
        aria-label={dialing ? tr("Llamando a {pc}", { pc: dialing.target.label }) : tr("Empezar una videollamada")}
      >
        <header className="flex items-center gap-2 px-3 py-2" style={{ borderBottom: `1px solid ${HOLO.soft}` }}>
          <Video size={14} aria-hidden style={{ color: "#2f6fed" }} />
          <h2 className="flex-1 text-ui font-semibold">{tr("Videollamada")}</h2>
          {!dialing ? (
            <button type="button" onClick={() => onOpenChange(false)} aria-label={tr("Cerrar")} className="inline-flex size-6 items-center justify-center rounded hover:bg-[rgba(47,111,237,0.1)]">
              <X size={14} aria-hidden />
            </button>
          ) : null}
        </header>
        {dialing ? (
          // Llamando: la cámara de la otra oficina, con los anillos de «está sonando», y el botón para cortar
          <div className="flex flex-col items-center gap-3 px-4 py-6">
            <style>{`
@keyframes oficina-marcando { 0% { transform: scale(1); opacity: .7; } 100% { transform: scale(1.5); opacity: 0; } }
.oficina-marcando { animation: oficina-marcando 1.6s ease-out infinite; }
@media (prefers-reduced-motion: reduce) { .oficina-marcando { animation: none; } }
`}</style>
            <div className="relative size-28">
              <span className="oficina-marcando absolute inset-0 rounded-full" style={{ border: `2px solid rgb(${rgb(dialing.target.hue)})` }} aria-hidden />
              <span className="oficina-marcando absolute inset-0 rounded-full" style={{ border: `2px solid rgb(${rgb(dialing.target.hue)})`, animationDelay: ".8s" }} aria-hidden />
              <div className="absolute inset-0 overflow-hidden rounded-full" style={{ background: `linear-gradient(180deg, rgba(${rgb(dialing.target.hue)}, 0.22), rgba(${rgb(dialing.target.hue)}, 0.08))`, border: `2px solid rgb(${rgb(dialing.target.hue)})` }}>
                <CamFeed look={null} suit={dialing.target.hue} talks={0} label={tr("La cámara de {pc}", { pc: dialing.target.label })} className="size-full" other />
              </div>
            </div>
            <div className="w-full min-w-0 text-center">
              <p className="line-clamp-2 text-[17px] leading-tight font-bold break-words" title={dialing.target.label}>
                {dialing.target.label}
              </p>
              <p className="mt-0.5 flex items-center justify-center gap-1.5 text-meta" style={{ color: HOLO.muted }}>
                <span className="size-2 animate-pulse rounded-full bg-[#2fa36b]" aria-hidden />
                {tr("Llamando…")}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void hangUp()}
              title={tr("Cortar la llamada y retirar el pedido")}
              aria-label={tr("Cortar")}
              className="inline-flex size-12 items-center justify-center rounded-full bg-[#e0563f] text-white shadow-md transition-[filter,transform] hover:brightness-110 active:scale-95"
            >
              <PhoneOff size={20} aria-hidden />
            </button>
          </div>
        ) : (
          <div className="oficina-holo-scroll flex min-h-0 min-w-0 flex-col gap-3 overflow-x-hidden overflow-y-auto p-3">
            {/* Tu cámara, como en la antesala de una reunión */}
            <div className="relative h-36 shrink-0 overflow-hidden rounded-lg" style={{ background: "linear-gradient(180deg, #dfe9fb, #f3f6fc)", border: `1px solid ${HOLO.soft}` }}>
              <CamFeed className="absolute inset-0 size-full" look={myLook} suit={null} talks={0} label={tr("Tu cámara")} />
              <span className="absolute bottom-1.5 left-1.5 rounded bg-[rgba(28,37,64,0.7)] px-1.5 py-0.5 text-[11px] font-medium text-white">{tr("Tu cámara")}</span>
            </div>
            <fieldset className="flex min-w-0 flex-col gap-1.5">
              <legend className="mb-1 text-meta font-medium" style={{ color: HOLO.muted }}>
                {tr("¿A quién llamás?")}
              </legend>
              {targets.length ? (
                targets.map((t) => {
                  const on = t.name === to;
                  return (
                    <button
                      key={t.name}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      disabled={t.offline}
                      onClick={() => setTo(t.name)}
                      className="flex w-full min-w-0 items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors disabled:opacity-50"
                      title={t.label}
                      style={on ? { border: `1px solid rgb(${rgb(t.hue)})`, background: `rgba(${rgb(t.hue)}, 0.1)` } : HOLO_BOX}
                    >
                      <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-[13px] font-bold text-white" style={{ background: `rgb(${rgb(t.hue)})` }} aria-hidden>
                        {t.label.slice(0, 1).toUpperCase()}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 text-ui leading-snug font-medium break-words">{t.label}</span>
                        <span className="block text-[11px]" style={{ color: HOLO.muted }}>
                          {t.offline ? tr("Sin conexión") : tr("Disponible")}
                        </span>
                      </span>
                      <span className="size-3 shrink-0 rounded-full" style={{ border: `2px solid rgb(${rgb(t.hue)})`, background: on ? `rgb(${rgb(t.hue)})` : "transparent" }} aria-hidden />
                    </button>
                  );
                })
              ) : (
                <p className="rounded-lg p-2.5 text-meta" style={{ ...HOLO_BOX, color: HOLO.muted }}>
                  {tr("Todavía no hay otra oficina en este proyecto para llamar: vinculá otra PC desde Pisos.")}
                </p>
              )}
            </fieldset>
            <button
              type="button"
              onClick={() => void start()}
              disabled={!target || busy}
              className="inline-flex h-10 w-full shrink-0 items-center justify-center gap-2 rounded-full bg-[#2fa36b] px-4 text-ui font-semibold text-white shadow-md transition-[filter,transform] hover:brightness-110 active:scale-[0.98] disabled:opacity-50"
            >
              <Video size={15} className="shrink-0" aria-hidden /> {tr("Llamar")}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
