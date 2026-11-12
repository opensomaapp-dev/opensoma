"use client";

import { useMemo, useState } from "react";
import { usePanZoom } from "./usePanZoom";
import { ZoomControls } from "./ZoomControls";
import { tr } from "@/i18n/text";

export type BrainNode = {
  id: string;
  label: string;
  /** Peso del nodo (archivos, definiciones…): da el tamaño */
  size: number;
  /** Color de relleno (una variable del tema, ej. "var(--accent)") */
  color: string;
  /** Cuánto lo usaron los agentes, de 0 a 1: da el brillo */
  heat: number;
  /** Número chico al costado (ej. notas de la memoria) */
  badge?: number;
  /** Anillo: el punto de partida (en la galaxia, la definición elegida) */
  ring?: boolean;
  title?: string;
};
/** `color`: si la unión tiene sentido (ej. entrante / saliente); si no, el color de las líneas */
export type BrainLink = { a: string; b: string; w: number; color?: string };

type Placed = BrainNode & { x: number; y: number; r: number };

/**
 * Disposición por fuerzas, sin bibliotecas: los nodos se repelen, las uniones tiran (más cuanto más pesan) y todo
 * cae hacia el centro. Determinista (arranca en una espiral), así el dibujo no salta cada vez que se refresca.
 */
function layout(nodes: BrainNode[], links: BrainLink[], minR: number, maxR: number, aspect: number): Placed[] {
  const maxSize = Math.max(1, ...nodes.map((n) => n.size));
  const ps: Placed[] = nodes.map((n, i) => {
    const angle = i * 2.399963; // ángulo áureo
    const dist = 30 * Math.sqrt(i + 1);
    return {
      ...n,
      x: Math.cos(angle) * dist * aspect,
      y: Math.sin(angle) * dist,
      r: minR + (maxR - minR) * Math.sqrt(n.size / maxSize),
    };
  });
  const idx = new Map(ps.map((p, i) => [p.id, i]));
  const maxW = Math.max(1, ...links.map((l) => l.w));
  const edges = links.flatMap((l) => {
    const a = idx.get(l.a);
    const b = idx.get(l.b);
    return a === undefined || b === undefined ? [] : [{ a, b, s: 0.15 + (0.85 * Math.log1p(l.w)) / Math.log1p(maxW) }];
  });
  const k = 26 + maxR;
  const n = ps.length;
  for (let it = 0; it < 360; it++) {
    const temp = 18 * (1 - it / 360) + 0.4;
    const dx = new Float64Array(n);
    const dy = new Float64Array(n);
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        let x = ps[i].x - ps[j].x;
        let y = ps[i].y - ps[j].y;
        let d = Math.hypot(x, y);
        if (d < 0.01) {
          x = 0.01 * (i - j);
          y = 0.01;
          d = 0.02;
        }
        const gap = ps[i].r + ps[j].r + 10;
        const f = (k * k) / d + (d < gap ? (gap - d) * 4 : 0);
        dx[i] += (x / d) * f;
        dy[i] += (y / d) * f;
        dx[j] -= (x / d) * f;
        dy[j] -= (y / d) * f;
      }
    for (const e of edges) {
      const x = ps[e.a].x - ps[e.b].x;
      const y = ps[e.a].y - ps[e.b].y;
      const d = Math.max(0.01, Math.hypot(x, y));
      // Resorte con largo de reposo: tira de lo que está lejos sin aplastar lo que ya está cerca (con muchas uniones
      // entre pocos nodos, la atracción cuadrática los apilaba)
      const rest = ps[e.a].r + ps[e.b].r + 36;
      const f = Math.max(0, d - rest) * e.s * 0.35;
      dx[e.a] -= (x / d) * f;
      dy[e.a] -= (y / d) * f;
      dx[e.b] += (x / d) * f;
      dy[e.b] += (y / d) * f;
    }
    for (let i = 0; i < n; i++) {
      // Menos gravedad a lo ancho: el dibujo ocupa el panel (que es más ancho que alto)
      dx[i] -= (ps[i].x * 0.9) / aspect;
      dy[i] -= ps[i].y * 0.9;
      const d = Math.hypot(dx[i], dy[i]) || 1;
      const m = Math.min(d, temp);
      ps[i].x += (dx[i] / d) * m;
      ps[i].y += (dy[i] / d) * m;
    }
  }
  // Ocupar el panel a lo ancho: se estira en x (solo se separan, nunca se juntan)
  const xs = ps.map((p) => p.x);
  const ys = ps.map((p) => p.y);
  const w = Math.max(1, Math.max(...xs) - Math.min(...xs));
  const h = Math.max(1, Math.max(...ys) - Math.min(...ys));
  const stretch = Math.min(1.8, Math.max(1, aspect / (w / h)));
  for (const p of ps) p.x *= stretch;
  // Último ajuste: que ningún círculo pise a otro
  for (let it = 0; it < 80; it++) {
    let moved = false;
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const x = ps[i].x - ps[j].x;
        const y = ps[i].y - ps[j].y;
        const d = Math.hypot(x, y) || 0.01;
        const gap = ps[i].r + ps[j].r + 6;
        if (d >= gap) continue;
        const push = (gap - d) / 2;
        ps[i].x += (x / d) * push;
        ps[i].y += (y / d) * push;
        ps[j].x -= (x / d) * push;
        ps[j].y -= (y / d) * push;
        moved = true;
      }
    if (!moved) break;
  }
  return ps;
}

/**
 * Grafo de neuronas: nodos que brillan según cuánto se usan, unidos por lo que se usa junto. Al pasar el mouse se
 * resalta el nodo con sus vecinos; al tocarlo, `onSelect`. Rueda para acercar, arrastrar el fondo para moverse.
 */
export function BrainGraph({
  nodes,
  links,
  selected = null,
  onSelect,
  height = 520,
  minR = 6,
  maxR = 30,
  labels = "auto",
  aspect = 1.8,
}: {
  nodes: BrainNode[];
  links: BrainLink[];
  selected?: string | null;
  onSelect?: (id: string) => void;
  /** Píxeles o un alto CSS (ej. ALTO_GRAFICO); en pantalla completa manda `--alto-grafico` del contenedor */
  height?: number | string;
  minR?: number;
  maxR?: number;
  /** "auto": los nodos grandes y el resaltado; "all": todos; "focus": solo el anillo, lo elegido y sus vecinos */
  labels?: "auto" | "all" | "focus";
  /** Ancho / alto que conviene ocupar */
  aspect?: number;
}) {
  const laidOut = useMemo(() => layout(nodes, links, minR, maxR, aspect), [nodes, links, minR, maxR, aspect]);
  // Nodos movidos a mano (arrastrándolos): valen para este dibujo; si cambian los datos, se vuelve a acomodar todo
  const [moved, setMoved] = useState<{
    for: Placed[];
    pos: Record<string, { x: number; y: number }>;
  }>({ for: [], pos: {} });
  const placed = useMemo(() => {
    const pos = moved.for === laidOut ? moved.pos : {};
    return laidOut.map((p) => (pos[p.id] ? { ...p, ...pos[p.id] } : p));
  }, [laidOut, moved]);
  const byId = useMemo(() => new Map(placed.map((p) => [p.id, p])), [placed]);
  const [hover, setHover] = useState<string | null>(null);

  // El encuadre sale de la disposición inicial: arrastrar un nodo no mueve la cámara
  const box = useMemo(() => {
    if (!laidOut.length) return { x: -100, y: -100, w: 200, h: 200 };
    const xs = laidOut.flatMap((p) => [p.x - p.r, p.x + p.r]);
    const ys = laidOut.flatMap((p) => [p.y - p.r, p.y + p.r + 16]);
    const pad = 40;
    const x0 = Math.min(...xs) - pad;
    const y0 = Math.min(...ys) - pad;
    return {
      x: x0,
      y: y0,
      w: Math.max(...xs) + pad - x0,
      h: Math.max(...ys) + pad - y0,
    };
  }, [laidOut]);
  const { svgRef, view, grabbing, transform, handlers, dragItem, zoomIn, zoomOut, reset } = usePanZoom(box);
  const k = view.k;

  const focus = hover ?? selected;
  const near = useMemo(() => {
    if (!focus) return null;
    const s = new Set([focus]);
    for (const l of links) {
      if (l.a === focus) s.add(l.b);
      if (l.b === focus) s.add(l.a);
    }
    return s;
  }, [focus, links]);
  const maxW = Math.max(1, ...links.map((l) => l.w));
  const bigLabel = useMemo(() => {
    if (labels === "focus" && placed.length > 30) return new Set(placed.filter((p) => p.ring).map((p) => p.id));
    if (labels === "all" || placed.length <= 24) return new Set(placed.map((p) => p.id));
    return new Set(
      [...placed]
        .sort((a, b) => b.r - a.r)
        .slice(0, 14)
        .map((p) => p.id),
    );
  }, [placed, labels]);

  return (
    <div className="relative">
      <svg
        ref={svgRef}
        role="img"
        aria-label={tr("Grafo del cerebro del proyecto")}
        viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
        style={{
          height: `var(--alto-grafico, ${typeof height === "number" ? `${height}px` : height})`,
          cursor: grabbing ? "grabbing" : "grab",
          touchAction: "none",
        }}
        className="w-full select-none"
        {...handlers}
      >
        <defs>
          <filter id="neurona-brillo" x="-100%" y="-100%" width="300%" height="300%">
            <feGaussianBlur stdDeviation="6" />
          </filter>
          <style>{`
          @keyframes sinapsis { to { stroke-dashoffset: -24; } }
          @keyframes latido { 0%,100% { opacity: .35 } 50% { opacity: .75 } }
          .sinapsis { stroke-dasharray: 4 8; animation: sinapsis 1.2s linear infinite; }
          .latido { animation: latido 2.8s ease-in-out infinite; }
          @media (prefers-reduced-motion: reduce) { .sinapsis, .latido { animation: none; } }
        `}</style>
        </defs>
        <g transform={transform}>
          {links.map((l) => {
            const a = byId.get(l.a);
            const b = byId.get(l.b);
            if (!a || !b) return null;
            const on = !!focus && (l.a === focus || l.b === focus);
            const t = Math.log1p(l.w) / Math.log1p(maxW);
            // Curva suave: parece una dendrita y no una tabla de líneas rectas
            const mx = (a.x + b.x) / 2 + (b.y - a.y) * 0.12;
            const my = (a.y + b.y) / 2 - (b.x - a.x) * 0.12;
            return (
              <path
                key={`${l.a}|${l.b}`}
                d={`M${a.x},${a.y} Q${mx},${my} ${b.x},${b.y}`}
                fill="none"
                stroke={l.color ?? (on ? "var(--accent)" : "var(--line-strong)")}
                strokeOpacity={near ? (on ? 0.95 : 0.06) : (l.color ? 0.35 : 0.12) + 0.45 * t}
                strokeWidth={(0.6 + 2.4 * t) / Math.sqrt(k)}
                className={on ? "sinapsis" : undefined}
              />
            );
          })}
          {placed.map((p) => {
            const dim = near && !near.has(p.id);
            const isSel = p.id === selected;
            const showLabel = bigLabel.has(p.id) || near?.has(p.id) || isSel;
            return (
              <g
                key={p.id}
                transform={`translate(${p.x} ${p.y})`}
                opacity={dim ? 0.25 : 1}
                style={{
                  cursor: grabbing ? "grabbing" : "pointer",
                  transition: "opacity 150ms",
                  outline: "none",
                }}
                onPointerEnter={() => setHover(p.id)}
                onPointerLeave={() => setHover((h) => (h === p.id ? null : h))}
                // Arrastrar el nodo lo mueve; tocarlo sin moverlo lo elige
                onPointerDown={(e) => {
                  const start = { x: p.x, y: p.y };
                  dragItem(
                    e,
                    (dx, dy) =>
                      setMoved((m) => ({
                        for: laidOut,
                        pos: {
                          ...(m.for === laidOut ? m.pos : {}),
                          [p.id]: { x: start.x + dx, y: start.y + dy },
                        },
                      })),
                    () => onSelect?.(p.id),
                  );
                }}
                tabIndex={0}
                role="button"
                aria-label={p.title ?? p.label}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onSelect?.(p.id)}
              >
                <title>{p.title ?? p.label}</title>
                {p.heat > 0.02 ? (
                  <circle
                    r={p.r * (1.15 + 0.6 * p.heat)}
                    fill={p.color}
                    opacity={0.2 + 0.5 * p.heat}
                    filter="url(#neurona-brillo)"
                    className={p.heat > 0.6 ? "latido" : undefined}
                  />
                ) : null}
                {p.ring ? <circle r={p.r + 6} fill="none" stroke="var(--warn)" strokeWidth={2} /> : null}
                <circle r={p.r} fill={p.color} fillOpacity={0.35 + 0.55 * p.heat} stroke={isSel ? "var(--ink)" : p.color} strokeWidth={isSel ? 2.5 : 1.2} />
                <circle r={Math.max(1.5, p.r * 0.28)} fill="var(--panel)" opacity={0.55} />
                {p.badge ? (
                  <g transform={`translate(${p.r * 0.75} ${-p.r * 0.75})`}>
                    <circle r={7.5} fill="var(--warn)" stroke="var(--panel)" strokeWidth={1.5} />
                    <text textAnchor="middle" dy="3" fontSize="8.5" fontWeight={600} fill="var(--panel)">
                      {p.badge > 99 ? "99+" : p.badge}
                    </text>
                  </g>
                ) : null}
                {showLabel ? (
                  <text
                    y={p.r + (p.ring ? 18 : 13)}
                    textAnchor="middle"
                    fontSize={11 / Math.sqrt(k)}
                    fill={isSel || hover === p.id || p.ring ? "var(--ink)" : "var(--ink-muted)"}
                    stroke="var(--panel)"
                    strokeWidth={3}
                    paintOrder="stroke"
                    style={{ pointerEvents: "none" }}
                  >
                    {p.label}
                  </text>
                ) : null}
              </g>
            );
          })}
        </g>
      </svg>
      <ZoomControls onIn={zoomIn} onOut={zoomOut} onFit={() => (reset(), setMoved({ for: [], pos: {} }))} />
    </div>
  );
}
