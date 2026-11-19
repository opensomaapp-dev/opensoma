"use client";

import { useEffect, useMemo, useState } from "react";
import { createWorld } from "@/lib/office/engine";
import { demoRun } from "@/lib/office/demo";
import { AgentAvatar } from "./AgentAvatar";
import { HOLO } from "./holo";
import { tr } from "@/i18n/text";

/** Lo que va diciendo la pantalla de carga, como en un juego, mientras se arma la oficina. */
const TIPS = [
  tr("Encendiendo los robots…"),
  tr("Calibrando los hologramas…"),
  tr("Acomodando el pizarrón…"),
  tr("Cargando las baterías…"),
  tr("Despertando al dron…"),
  tr("Limpiando la mesa holográfica…"),
];

const CSS = `
@keyframes oficina-load-bob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-8px); } }
@keyframes oficina-load-cell { 0%, 100% { opacity: .15; } 30%, 60% { opacity: 1; } }
@keyframes oficina-load-blink { 0%, 49% { opacity: 1; } 50%, 100% { opacity: 0; } }
.oficina-load-bob { animation: oficina-load-bob 1.4s ease-in-out infinite; }
.oficina-load-cell { animation: oficina-load-cell 1.6s steps(1) infinite; }
.oficina-load-blink { animation: oficina-load-blink 1s steps(1) infinite; }
@media (prefers-reduced-motion: reduce) { .oficina-load-bob, .oficina-load-cell, .oficina-load-blink { animation: none; } }
`;

const CELLS = 16;

/**
 * La pantalla de carga de la Oficina: los robots flotando sobre un piso holográfico, una barra de bloques que se va
 * llenando y un mensaje que cambia. `waiting`: la sesión recién se lanzó y todavía no escribió su estado.
 *
 * `glass`: va encima del juego (que se ve borroso detrás), con fondo translúcido; por ejemplo mientras se aplica lo que
 * elegiste en «Cómo seguir». `tips`: otros mensajes en vez de los de abrir la oficina.
 */
export function Cargando({ label, waiting = false, glass = false, tips = TIPS }: { label?: string; waiting?: boolean; glass?: boolean; tips?: string[] }) {
  // Un equipo de muestra (el de la demo) solo para dibujar sus robots
  const world = useMemo(() => createWorld(demoRun().run), []);
  const roles = useMemo(() => [...new Set(world.actors.map((a) => a.role))].slice(0, 5), [world]);
  const [tip, setTip] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTip((t) => (t + 1) % tips.length), 1800);
    return () => clearInterval(id);
  }, [tips.length]);
  const title = waiting ? tr("Arrancando la sesión") : (label ?? tr("Abriendo la oficina"));

  return (
    <div
      role="status"
      aria-live="polite"
      className="relative flex h-full w-full flex-col items-center justify-center gap-6 overflow-hidden"
      style={{
        background: glass
          ? "radial-gradient(ellipse at 50% 60%, rgba(13,34,48,0.55) 0%, rgba(255, 255, 255,0.7) 60%, rgba(2,4,7,0.8) 100%)"
          : "radial-gradient(ellipse at 50% 60%, #0d2230 0%, #05090f 60%, #020407 100%)",
        backdropFilter: glass ? "blur(6px)" : undefined,
        color: HOLO.text,
      }}
    >
      <style>{CSS}</style>
      {/* Líneas de barrido, como los hologramas */}
      <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: "repeating-linear-gradient(0deg, rgba(47, 111, 237,0.04) 0 1px, transparent 1px 3px)" }} />

      <div className="font-mono text-3xl font-bold tracking-[0.35em]" style={{ textShadow: "0 0 10px rgba(47, 111, 237,.8), 0 0 24px rgba(47, 111, 237,.35)" }}>
        OFICINA
      </div>

      {/* Los robots flotando sobre el piso holográfico */}
      <div className="relative flex items-end gap-5 px-6 pb-3">
        {roles.map((r, i) => (
          <div key={r} className="oficina-load-bob" style={{ animationDelay: `${i * 0.18}s` }}>
            <AgentAvatar world={world} role={r} size={64} />
          </div>
        ))}
        <div
          aria-hidden
          className="absolute inset-x-0 bottom-0 h-3 rounded-[50%]"
          style={{ background: "radial-gradient(ellipse, rgba(47, 111, 237,.45), transparent 70%)", filter: "blur(2px)" }}
        />
      </div>

      {/* La barra de bloques, como la de un juego */}
      <div className="flex gap-1 rounded p-1.5" style={{ border: `1px solid ${HOLO.line}`, boxShadow: "0 0 16px rgba(47, 111, 237,.25)" }}>
        {Array.from({ length: CELLS }, (_, i) => (
          <span key={i} className="oficina-load-cell block h-4 w-3" style={{ background: "#2f6fed", animationDelay: `${(i / CELLS) * 1.6}s`, boxShadow: "0 0 6px #2f6fed" }} />
        ))}
      </div>

      <div className="flex flex-col items-center gap-1 font-mono">
        <div className="text-sm font-bold uppercase tracking-widest">
          {title}
          <span className="oficina-load-blink">_</span>
        </div>
        <div className="text-xs" style={{ color: HOLO.muted }}>
          {tips[tip % tips.length]}
        </div>
        {waiting && (
          <div className="mt-1 max-w-sm text-center text-xs" style={{ color: HOLO.muted }}>
            {tr("opensoma está preparando la sesión; la oficina aparece sola apenas el equipo empieza.")}
          </div>
        )}
      </div>
    </div>
  );
}
