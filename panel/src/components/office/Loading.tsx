"use client";

import { useEffect, useMemo, useState } from "react";
import { createWorld } from "@/lib/office/engine";
import { demoRun } from "@/lib/office/demo";
import { AgentAvatar } from "./AgentAvatar";
import { HOLO } from "./holo";
import { tr } from "@/i18n/text";

/** Lo que va diciendo la pantalla de carga, como en un juego, mientras se arma la oficina. */
const TIPS = [
  tr("Prendiendo las luces…"),
  tr("Subiendo las persianas…"),
  tr("Haciendo el café…"),
  tr("Ordenando el archivador…"),
  tr("Acomodando el pizarrón…"),
  tr("Regando las plantas…"),
];

const CSS = `
@keyframes oficina-load-walk { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-4px); } }
@keyframes oficina-load-bar { from { transform: translateX(-100%); } to { transform: translateX(250%); } }
@keyframes oficina-load-dot { 0%, 100% { opacity: .25; } 50% { opacity: 1; } }
.oficina-load-walk { animation: oficina-load-walk .9s ease-in-out infinite; }
.oficina-load-bar { animation: oficina-load-bar 1.6s cubic-bezier(.4, 0, .2, 1) infinite; }
.oficina-load-dot { animation: oficina-load-dot 1.2s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) { .oficina-load-walk, .oficina-load-bar, .oficina-load-dot { animation: none; } }
`;

/**
 * La pantalla de carga de la Oficina, de día como la escena: el equipo (las mismas personas, vestidas como en la
 * sala) parado sobre un piso de baldosas claras, una barra que avanza y un mensaje que cambia. `waiting`: la sesión
 * recién se lanzó y todavía no escribió su estado.
 *
 * `glass`: va encima del juego (que se ve borroso detrás), con fondo translúcido; por ejemplo mientras se aplica lo que
 * elegiste en «Cómo seguir». `tips`: otros mensajes en vez de los de abrir la oficina.
 */
export function Cargando({ label, waiting = false, glass = false, tips = TIPS }: { label?: string; waiting?: boolean; glass?: boolean; tips?: string[] }) {
  // Un equipo de muestra (el de la demo) solo para dibujar a sus personas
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
      className="oficina-dia relative flex h-full w-full flex-col items-center justify-center gap-6 overflow-hidden"
      style={{
        background: glass ? "rgba(236, 242, 251, 0.72)" : "radial-gradient(ellipse at 50% 38%, #ffffff 0%, #eef3fa 45%, #dde6f2 100%)",
        backdropFilter: glass ? "blur(8px)" : undefined,
        color: HOLO.text,
      }}
    >
      <style>{CSS}</style>
      <div className="flex flex-col items-center gap-1">
        <span className="text-[11px] font-semibold uppercase tracking-[0.4em]" style={{ color: HOLO.muted }}>
          opensoma
        </span>
        <span className="text-[30px] font-semibold tracking-[0.18em]" style={{ color: "#1c2540" }}>
          {tr("OFICINA")}
        </span>
      </div>

      {/* El equipo, parado sobre un piso de baldosas claras */}
      <div className="relative flex items-end gap-4 px-8 pb-4">
        <div
          aria-hidden
          className="absolute inset-x-0 bottom-0 h-9 rounded-[50%]"
          style={{
            background: "repeating-linear-gradient(90deg, rgba(120,140,172,.18) 0 1px, transparent 1px 22px), linear-gradient(180deg, #f6f8fc, #e3e9f2)",
            boxShadow: "inset 0 -2px 0 #ccd5e2, 0 8px 20px rgba(30, 50, 100, .12)",
          }}
        />
        {roles.map((r, i) => (
          <div key={r} className="oficina-load-walk relative" style={{ animationDelay: `${i * 0.18}s` }}>
            <AgentAvatar world={world} role={r} size={68} />
          </div>
        ))}
      </div>

      {/* La barra: una pista clara con un tramo azul que la recorre */}
      <div className="relative h-2 w-64 overflow-hidden rounded-full" style={{ background: "#d6e0ee", boxShadow: "inset 0 1px 2px rgba(30,50,100,.12)" }} aria-hidden>
        <span className="oficina-load-bar absolute inset-y-0 left-0 block w-2/5 rounded-full" style={{ background: "linear-gradient(90deg, #2f6fed, #5aa2ff)" }} />
      </div>

      <div className="flex flex-col items-center gap-1">
        <div className="flex items-center gap-1 text-sm font-semibold" style={{ color: "#1c2540" }}>
          {title}
          {[0, 1, 2].map((k) => (
            <span key={k} className="oficina-load-dot" style={{ animationDelay: `${k * 0.2}s` }} aria-hidden>
              .
            </span>
          ))}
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
