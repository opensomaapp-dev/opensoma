"use client";

import { useEffect, useId, useLayoutEffect, useRef } from "react";
import { IdCard, X } from "lucide-react";
import type { OfficeWorld, TermLine } from "@/lib/office/engine";
import { deskScreen } from "@/lib/office/draw";
import { RobotAvatar } from "./RobotAvatar";
import { STATE } from "./AgentCard";
import { HOLO, HoloFrame } from "./holo";
import { Agarre, Esquina, loadRect, onGrip, rectOf, saveRect, track, type Rect } from "./window";
import { tr, intlLocale } from "@/i18n/text";

/*
 * La terminal holográfica de un robot: al tocarlo se despliega a su lado, en el aire, una pantalla con lo que hace en
 * vivo (cada acción de su herramienta, lo que escribe, cuándo empieza y termina cada paso). Lo sigue mientras camina,
 * con un haz de luz desde su cabeza, y se abre del lado donde hay lugar (a la izquierda si el robot está a la derecha
 * de la escena, y al revés; se queda de ese lado mientras entre). Se pueden tener varias abiertas a la vez, una por
 * robot.
 *
 * Solo lee: las líneas las guarda el motor (`Actor.term`). La posición se mueve en cada cuadro sin volver a dibujar
 * React (el robot camina a 60 cuadros por segundo; lo de adentro cambia solo con cada novedad de la sesión).
 *
 * Se puede mover (arrastrando desde arriba) y agrandar o achicar (desde la esquina), como las demás ventanas
 * (`window.tsx`): movida, deja de seguir al robot y queda donde la dejaste (el haz de luz lo sigue apuntando); con
 * doble clic arriba vuelve a seguirlo, con su tamaño de siempre. El tamaño se recuerda para todas las terminales; el
 * lugar no (cada robot está en otro lado).
 */

const W = 340;
const H = 250;
/** Lo más chica que se puede achicar. */
const MIN_W = 220;
const MIN_H = 120;
/** Cuánto se separa del robot. */
const GAP = 46;

const MARK: Record<TermLine["kind"], { mark: string; color: string }> = {
  tool: { mark: "$", color: "#3ee6f0" },
  text: { mark: "›", color: HOLO.muted },
  start: { mark: "▶", color: "#7cc4ff" },
  ok: { mark: "✔", color: "#8be0a4" },
  fail: { mark: "✖", color: "#ff7a7a" },
};

const hour = (at: string | null) => {
  if (!at) return "";
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleTimeString(intlLocale(), { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
};

export function Terminal({
  world,
  version,
  actorKey,
  stage,
  index,
  onClose,
  onFicha,
  onFix = null,
}: {
  world: OfficeWorld;
  /** Cambia con cada novedad de la sesión (para volver a leer las líneas). */
  version: number;
  actorKey: string;
  /** La caja de la escena (el lienzo la llena): la terminal y el haz se ubican dentro de ella. */
  stage: React.RefObject<HTMLDivElement | null>;
  /** Su orden entre las abiertas: se corren un poco para no taparse entera una con otra. */
  index: number;
  onClose: () => void;
  onFicha: () => void;
  /** «Cómo seguir», si este robot te necesita (te consulta, se trabó o espera tu aprobación). */
  onFix?: (() => void) | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  // El haz: el robot proyecta su terminal (un cono de luz que se abre hasta el borde de la ventana)
  const cone = useRef<SVGPolygonElement>(null);
  const fade = useRef<SVGLinearGradientElement>(null);
  const edgeA = useRef<SVGLineElement>(null);
  const edgeB = useRef<SVGLineElement>(null);
  const landing = useRef<SVGLineElement>(null);
  const packets = useRef<(SVGCircleElement | null)[]>([]);
  const glow = useRef<SVGCircleElement>(null);
  const glow2 = useRef<SVGCircleElement>(null);
  const fadeId = `haz-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const svg = useRef<SVGSVGElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  /** De qué lado del robot está (`true`: a su izquierda). */
  const side = useRef<boolean | null>(null);
  /** Dónde la dejaste (`null`: sigue al robot). */
  const pin = useRef<Rect | null>(null);
  /** Su tamaño (el que elegiste, o el de siempre). Se lee al abrir (en el navegador). */
  const size = useRef<{ w: number; h: number } | null>(null);
  const actor = world.actors.find((a) => a.key === actorKey && !a.away) ?? null;
  const lines = actor?.term ?? [];

  // Sigue al robot: cada cuadro se ubica al lado de su cabeza, del lado donde hay lugar, y estira el haz de luz
  useEffect(() => {
    let raf = 0;
    // Quien pidió menos movimiento ve el cono quieto, sin paquetes
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const frame = () => {
      const el = stage.current;
      const b = box.current;
      if (el && b) {
        const sw = el.clientWidth;
        const sh = el.clientHeight;
        // El haz sale del puesto del agente (su «PC»), no del robot: la consola queda fija aunque él camine
        const head = deskScreen(world, actorKey, sw, sh);
        if (head) {
          size.current ??= loadRect("terminal") ?? { w: W, h: H };
          const w = Math.min(size.current.w, sw - 16);
          const h = Math.min(size.current.h, sh - 16);
          // Del lado donde se abrió mientras entre (si salta de lado cada vez que el robot cruza el medio, marea)
          const fits = (l: boolean) => (l ? head.x - GAP - w >= 8 : head.x + GAP + w <= sw - 8);
          if (side.current === null || !fits(side.current)) side.current = fits(head.x > sw / 2) ? head.x > sw / 2 : head.x <= sw / 2;
          const p = pin.current;
          // Movida a mano: queda ahí (dentro de la escena aunque se achique), y el haz sale del lado que da al robot
          const x = p ? Math.max(0, Math.min(sw - w, p.x)) : Math.max(8, Math.min(sw - w - 8, side.current ? head.x - GAP - w : head.x + GAP));
          const y = p ? Math.max(0, Math.min(sh - h, p.y)) : Math.max(8, Math.min(sh - h - 8, head.y - h / 2 + index * 28));
          const left = p ? head.x > x + w / 2 : side.current;
          b.style.transform = `translate(${x}px, ${y}px)`;
          b.style.width = `${w}px`;
          b.style.height = `${h}px`;
          b.style.transformOrigin = left ? "right center" : "left center";
          svg.current?.setAttribute("viewBox", `0 0 ${sw} ${sh}`);
          const ex = left ? x + w : x;
          const ey = Math.max(y + 18, Math.min(y + h - 18, head.y));
          // El haz: un cono que sale de la cabeza del robot y se abre hasta el borde de la terminal que le da la cara,
          // más tenue cuanto más lejos; por dentro viajan paquetes de datos hacia la terminal (rápido si trabaja)
          const y0 = y + 10;
          const y1 = y + h - 10;
          cone.current?.setAttribute("points", `${head.x},${head.y} ${ex},${y0} ${ex},${y1}`);
          const g = fade.current;
          if (g) {
            g.setAttribute("x1", String(head.x));
            g.setAttribute("y1", String(head.y));
            g.setAttribute("x2", String(ex));
            g.setAttribute("y2", String(ey));
          }
          for (const [ln, yy] of [
            [edgeA.current, y0],
            [edgeB.current, y1],
          ] as const) {
            ln?.setAttribute("x1", String(head.x));
            ln?.setAttribute("y1", String(head.y));
            ln?.setAttribute("x2", String(ex));
            ln?.setAttribute("y2", String(yy));
          }
          const land = landing.current;
          if (land) {
            land.setAttribute("x1", String(ex));
            land.setAttribute("x2", String(ex));
            land.setAttribute("y1", String(y0));
            land.setAttribute("y2", String(y1));
          }
          const busy = world.actors.find((a) => a.key === actorKey && !a.away)?.state === "work";
          const now = still ? 0 : performance.now() / (busy ? 900 : 2200);
          packets.current.forEach((c, i) => {
            if (!c) return;
            // Cada paquete va por su propia línea dentro del cono (arriba, al medio, abajo…)
            const u = (now + i / packets.current.length) % 1;
            const lane = y0 + ((i * 0.37 + 0.2) % 1) * (y1 - y0);
            c.setAttribute("cx", String(head.x + (ex - head.x) * u));
            c.setAttribute("cy", String(head.y + (lane - head.y) * u));
            c.setAttribute("opacity", String(still ? 0 : Math.sin(u * Math.PI) * 0.9));
          });
          for (const c of [glow.current, glow2.current]) {
            c?.setAttribute("cx", String(head.x));
            c?.setAttribute("cy", String(head.y));
          }
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [world, actorKey, stage, index]);

  // Arrastrar desde arriba la mueve (y la deja ahí); la esquina la agranda o la achica
  const grab = (e: React.PointerEvent<HTMLDivElement>) => {
    const b = box.current;
    if (!b || !onGrip(e, b)) return;
    const { rect, bounds } = rectOf(b);
    track(e, "move", rect, bounds, [MIN_W, MIN_H], (r) => (pin.current = r));
  };
  const resize = (e: React.PointerEvent<HTMLElement>) => {
    const b = box.current;
    if (!b) return;
    const { rect, bounds } = rectOf(b);
    track(e, "size", rect, bounds, [MIN_W, MIN_H], (r) => {
      // Agrandada a mano queda donde está (si siguiera al robot, la esquina se le escaparía del mouse)
      size.current = { w: r.w, h: r.h };
      pin.current = r;
    }, (r) => saveRect("terminal", r));
  };
  const reset = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!box.current || !onGrip(e, box.current)) return;
    pin.current = null;
    size.current = { w: W, h: H };
    saveRect("terminal", null);
  };

  // Lo nuevo aparece abajo y la terminal baja sola, salvo que hayas subido a leer algo anterior
  useLayoutEffect(() => {
    const l = list.current;
    if (l && stick.current) l.scrollTop = l.scrollHeight;
  }, [version, lines.length]);

  if (!actor) return null;
  const st = STATE[actor.state];
  const working = actor.state === "work";

  return (
    <>
      <svg ref={svg} aria-hidden className="pointer-events-none absolute inset-0 z-[9] h-full w-full overflow-visible">
        <defs>
          {/* (un azul más oscuro y más cargado que el cian de la consola: sobre el piso blanco de la oficina, el cian claro se perdía) */}
          <linearGradient ref={fade} id={fadeId} gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#0c86ad" stopOpacity="0.6" />
            <stop offset="0.35" stopColor="#0c86ad" stopOpacity="0.34" />
            <stop offset="1" stopColor="#0c86ad" stopOpacity="0.16" />
          </linearGradient>
        </defs>
        <polygon ref={cone} fill={`url(#${fadeId})`} className="oficina-term-cone" />
        <line ref={edgeA} stroke="#0a7396" strokeOpacity="0.75" strokeWidth="1" />
        <line ref={edgeB} stroke="#0a7396" strokeOpacity="0.75" strokeWidth="1" />
        <line ref={landing} stroke="#0c9cc4" strokeOpacity="0.9" strokeWidth="2" strokeLinecap="round" />
        {[0, 1, 2, 3, 4].map((i) => (
          <circle
            key={i}
            ref={(c) => {
              packets.current[i] = c;
            }}
            r={i % 2 ? 1.4 : 2}
            fill="#075f7d"
            opacity="0"
          />
        ))}
        <circle ref={glow} r="9" fill="#0c86ad" fillOpacity="0.32" />
        <circle ref={glow2} r="3.5" fill="#e8fdff" fillOpacity="0.8" className="oficina-term-pulse" />
      </svg>
      <div ref={box} data-ventana onPointerDown={grab} onDoubleClick={reset} className="pointer-events-auto absolute top-0 left-0 z-10" style={{ width: W, height: H, ...WHITE_TEXT }}>
        <HoloFrame className="h-full" glass>
          <style>{CSS}</style>
          <div className="relative z-20 flex items-center gap-2 px-2.5 py-1.5" style={{ borderBottom: `1px solid ${HOLO.soft}` }}>
            <RobotAvatar world={world} role={actor.role} size={24} active={working} />
            <div className="min-w-0 flex-1 leading-tight">
              <div className="flex items-center gap-1.5 text-meta font-semibold">
                <span className="truncate">{actor.key}</span>
                <span className="size-1.5 shrink-0 rounded-full" style={{ background: st.color, boxShadow: `0 0 6px ${st.color}` }} title={st.label} />
              </div>
              <div className="truncate font-mono text-[10px]" style={{ color: HOLO.muted }}>
                {[actor.tool, actor.task].filter(Boolean).join(" · ") || st.label}
              </div>
            </div>
            {onFix && (actor.asking > 0 || actor.state === "blocked" || actor.state === "door") && (
              <button
                type="button"
                onClick={onFix}
                className="shrink-0 rounded px-2 py-0.5 text-[11px] font-semibold"
                style={{ background: "rgba(246,201,69,0.18)", color: "#f6c945", border: "1px solid rgba(246,201,69,0.5)" }}
              >
                {actor.asking > 0 ? tr("Responder") : actor.state === "door" ? tr("Aprobar") : tr("Cómo seguir")}
              </button>
            )}
            <button type="button" onClick={onFicha} className="rounded p-1 opacity-70 hover:opacity-100" title={tr("Ver su ficha")} aria-label={tr("Ver la ficha de {key}", { key: actor.key })}>
              <IdCard size={14} aria-hidden />
            </button>
            <button type="button" onClick={onClose} className="rounded p-1 opacity-70 hover:opacity-100" title={tr("Cerrar")} aria-label={tr("Cerrar la terminal de {key}", { key: actor.key })}>
              <X size={14} aria-hidden />
            </button>
          </div>
          <div
            ref={list}
            role="log"
            aria-label={tr("Terminal de {key}", { key: actor.key })}
            onScroll={(e) => {
              const l = e.currentTarget;
              stick.current = l.scrollHeight - l.scrollTop - l.clientHeight < 24;
            }}
            className="oficina-holo-scroll relative z-20 min-h-0 flex-1 overflow-y-auto px-2.5 py-1.5 font-mono text-[11px] leading-[1.45]"
          >
            {lines.length === 0 && <p style={{ color: HOLO.muted }}>{tr("Todavía no hizo nada en esta sesión.")}</p>}
            {lines.map((l, i) => {
              const m = MARK[l.kind];
              const last = i === lines.length - 1;
              return (
                <div key={`${i}-${l.text.length}`} className={last ? "oficina-holo-item flex gap-1.5" : "flex gap-1.5"}>
                  <span className="shrink-0 tabular-nums opacity-75">{hour(l.at)}</span>
                  <span className="shrink-0" style={{ color: m.color }}>
                    {m.mark}
                  </span>
                  <span className="min-w-0 break-words whitespace-pre-wrap" style={{ color: l.kind === "text" ? HOLO.muted : l.kind === "tool" ? HOLO.text : m.color }}>
                    {l.text}
                  </span>
                </div>
              );
            })}
            {working && <span className="oficina-term-cursor inline-block h-3 w-1.5 align-middle" style={{ background: "#3ee6f0" }} aria-hidden />}
          </div>
        </HoloFrame>
        <Agarre />
        <Esquina onPointerDown={resize} />
      </div>
    </>
  );
}

// La consola es de vidrio y deja ver la oficina, que es blanca: las letras van blancas (con el cian apagado de las
// otras ventanas quedaban opacas, sin contraste)
const WHITE_TEXT = { "--holo-text": "#ffffff", "--holo-muted": "rgba(255, 255, 255, 0.94)" } as React.CSSProperties;

const CSS = `
@keyframes oficina-term-blink { 0%, 50% { opacity: 1; } 51%, 100% { opacity: 0; } }
@keyframes oficina-term-cone { 0%, 100% { opacity: 1; } 50% { opacity: .72; } }
@keyframes oficina-term-pulse { 0%, 100% { fill-opacity: .85; } 50% { fill-opacity: .35; } }
.oficina-term-cursor { animation: oficina-term-blink 1s steps(1) infinite; }
.oficina-term-cone { animation: oficina-term-cone 2.6s ease-in-out infinite; }
.oficina-term-pulse { animation: oficina-term-pulse 1.6s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) { .oficina-term-cursor, .oficina-term-cone, .oficina-term-pulse { animation: none; } }
`;
