"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Box, FolderOpen, Network, Square } from "lucide-react";
import { cn } from "@/lib/utils";
import { Loading } from "@/components/feedback/Loading";
import { usePanZoom } from "./usePanZoom";
import { ALTO_GRAFICO, PANTALLA_COMPLETA, ZoomControls } from "./ZoomControls";
import { type ArchArea, type Architecture, FILE_KIND, IN_COLOR, OUT_COLOR, colorOf, fmt, getJson } from "./brain-shared";
import { tr } from "@/i18n/text";

const S = 64; // tamaño de una celda del plano
const PITCH = 1.4; // distancia entre bloques de una misma plataforma (deja lugar para las etiquetas)
type Placed = ArchArea & {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  h: number;
  group: string;
};
type Group = {
  id: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  size: number;
};

/**
 * Ubica las áreas en un plano: cada carpeta de primer nivel es una plataforma con sus áreas en una grilla, y las
 * plataformas se acomodan en filas. La altura de cada bloque es cuánto contenido tiene (líneas).
 */
function place(areas: ArchArea[]) {
  const byGroup = new Map<string, ArchArea[]>();
  for (const a of areas) {
    const g = a.id.includes("/") ? a.id.split("/")[0] : a.id;
    byGroup.set(g, [...(byGroup.get(g) ?? []), a]);
  }
  const groups = [...byGroup].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  const cells = groups.reduce((n, [, list]) => n + list.length, 0);
  const rowWidth = Math.max(5, Math.ceil(Math.sqrt(cells) * 1.7 * PITCH));
  const maxLines = Math.max(1, ...areas.map((a) => a.lines));
  const placed: Placed[] = [];
  const boxes: Group[] = [];
  let cx = 0;
  let cy = 0;
  let rowH = 0;
  for (const [id, list] of groups) {
    const cols = Math.ceil(Math.sqrt(list.length));
    const rows = Math.ceil(list.length / cols);
    const w = cols * PITCH;
    const hh = rows * PITCH;
    if (cx > 0 && cx + w > rowWidth) {
      cx = 0;
      cy += rowH + 0.7;
      rowH = 0;
    }
    list
      .sort((a, b) => b.files - a.files)
      .forEach((a, i) => {
        const x = cx + (i % cols) * PITCH + (PITCH - 1) / 2;
        const y = cy + Math.floor(i / cols) * PITCH + (PITCH - 1) / 2;
        placed.push({
          ...a,
          group: id,
          x0: x + 0.2,
          y0: y + 0.2,
          x1: x + 0.8,
          y1: y + 0.8,
          h: 6 + 50 * Math.sqrt(a.lines / maxLines),
        });
      });
    boxes.push({
      id,
      x0: cx,
      y0: cy,
      x1: cx + w,
      y1: cy + hh,
      size: list.length,
    });
    cx += w + 0.7;
    rowH = Math.max(rowH, hh);
  }
  // Centrado en el origen (el acercar con la rueda gira alrededor del centro)
  const mx = (Math.max(...boxes.map((b) => b.x1)) + Math.min(...boxes.map((b) => b.x0))) / 2;
  const my = (Math.max(...boxes.map((b) => b.y1)) + Math.min(...boxes.map((b) => b.y0))) / 2;
  for (const p of placed)
    Object.assign(p, {
      x0: p.x0 - mx,
      x1: p.x1 - mx,
      y0: p.y0 - my,
      y1: p.y1 - my,
    });
  for (const b of boxes)
    Object.assign(b, {
      x0: b.x0 - mx,
      x1: b.x1 - mx,
      y0: b.y0 - my,
      y1: b.y1 - my,
    });
  return { placed, boxes };
}

/**
 * Arquitectura: las áreas del proyecto como bloques sobre un plano (en perspectiva o visto desde arriba), unidas por
 * cuánto usa cada una a la otra. Elegí un área para ver de quién depende, quién depende de ella y abrir sus archivos.
 */
export function ArchitectureView({ onOpenArea, onExplore }: { onOpenArea: (id: string) => void; onExplore: (prefix: string) => void }) {
  const arch = useQuery({
    queryKey: ["cerebro", "arquitectura"],
    queryFn: () => getJson<Architecture>("/api/memory/brain?vista=arquitectura"),
  });
  const [iso, setIso] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const data = arch.data;
  const { placed: base, boxes } = useMemo(() => (data ? place(data.areas) : { placed: [], boxes: [] }), [data]);
  // Bloques movidos a mano (en unidades del plano): valen para este dibujo; «Encuadrar» los devuelve a su lugar
  const [moved, setMoved] = useState<{
    for: Placed[];
    d: Record<string, { dx: number; dy: number }>;
  }>({ for: [], d: {} });
  const placed = useMemo(() => {
    const d = moved.for === base ? moved.d : {};
    return base.map((p) =>
      d[p.id]
        ? {
            ...p,
            x0: p.x0 + d[p.id].dx,
            x1: p.x1 + d[p.id].dx,
            y0: p.y0 + d[p.id].dy,
            y1: p.y1 + d[p.id].dy,
          }
        : p,
    );
  }, [base, moved]);

  // Proyección: isométrica (2:1) o vista de arriba
  const P = (x: number, y: number) => (iso ? { x: (x - y) * S * 0.92, y: (x + y) * S * 0.46 } : { x: x * S, y: y * S });
  const box = useMemo(() => {
    const pts = boxes.flatMap((b) => [P(b.x0, b.y0), P(b.x1, b.y0), P(b.x0, b.y1), P(b.x1, b.y1)]);
    if (!pts.length) return { x: -100, y: -100, w: 200, h: 200 };
    const top = iso ? 120 : 30;
    const x0 = Math.min(...pts.map((p) => p.x)) - 60;
    const y0 = Math.min(...pts.map((p) => p.y)) - top;
    return {
      x: x0,
      y: y0,
      w: Math.max(...pts.map((p) => p.x)) + 60 - x0,
      h: Math.max(...pts.map((p) => p.y)) + 50 - y0,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boxes, iso]);
  const { svgRef, view, grabbing, transform, handlers, reset, wasDrag, dragItem, zoomIn, zoomOut } = usePanZoom(box);
  // Del movimiento del mouse (en el dibujo) al plano: la proyección al revés
  const toPlan = (dx: number, dy: number) => {
    if (!iso) return { dx: dx / S, dy: dy / S };
    const a = dx / (S * 0.92);
    const b = dy / (S * 0.46);
    return { dx: (a + b) / 2, dy: (b - a) / 2 };
  };

  const byId = useMemo(() => new Map(placed.map((p) => [p.id, p])), [placed]);
  const focus = hover ?? selected;
  const links = useMemo(() => {
    const all = data?.links ?? [];
    if (focus) return all.filter((l) => l.from === focus || l.to === focus);
    return [...all].sort((a, b) => b.w - a.w).slice(0, 24);
  }, [data, focus]);
  const maxW = Math.max(1, ...(data?.links ?? []).map((l) => l.w));
  const near = useMemo(() => (focus ? new Set([focus, ...links.flatMap((l) => [l.from, l.to])]) : null), [focus, links]);

  if (arch.isLoading) return <Loading className="" label={tr("Leyendo cómo se usan las áreas entre sí…")} />;
  if (arch.isError) return <p className="rounded-container border border-line bg-panel px-4 py-6 text-ui text-danger">{(arch.error as Error).message}</p>;
  if (!data?.areas.length) return null;

  const top = (p: Placed) => {
    const c = P((p.x0 + p.x1) / 2, (p.y0 + p.y1) / 2);
    return { x: c.x, y: c.y - (iso ? p.h : 0) };
  };
  const sel = selected ? data.areas.find((a) => a.id === selected) : null;
  const usesOf = (id: string) => data.links.filter((l) => l.from === id).sort((a, b) => b.w - a.w);
  const usedByOf = (id: string) => data.links.filter((l) => l.to === id).sort((a, b) => b.w - a.w);
  const order = [...placed].sort((a, b) => (iso ? a.x0 + a.y0 - (b.x0 + b.y0) : 0));
  const k = view.k;

  return (
    <section
      data-pantalla-completa
      className={cn(
        "overflow-hidden rounded-container border border-line bg-panel [&:is(:fullscreen,[data-expandido])]:[--alto-grafico:calc(100dvh-100px)]",
        PANTALLA_COMPLETA,
      )}
    >
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-2.5">
        <div>
          <p className="font-mono text-[10.5px] tracking-[0.18em] text-accent-text uppercase">{tr("Mapa del proyecto · arquitectura")}</p>
          <p className="text-meta text-ink-muted">{tr("Cada bloque es un área; la altura es cuánto contenido tiene. Las líneas: un área nombra cosas de la otra.")}</p>
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <div className="flex rounded-control border border-line p-0.5">
            {(
              [
                [true, "3D", Box],
                [false, tr("Plano"), Square],
              ] as const
            ).map(([v, label, Icon]) => (
              <button
                key={label}
                type="button"
                onClick={() => setIso(v)}
                className={cn(
                  "flex items-center gap-1 rounded-[3px] px-2 py-0.5 text-meta",
                  iso === v ? "bg-accent-tint text-accent-text" : "text-ink-muted hover:text-ink",
                )}
              >
                <Icon size={12} aria-hidden /> {label}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="flex flex-col lg:flex-row">
        <div className="relative min-w-0 flex-1">
          <ZoomControls onIn={zoomIn} onOut={zoomOut} onFit={() => (reset(), setMoved({ for: [], d: {} }))} />
          <svg
            ref={svgRef}
            role="img"
            aria-label={tr("Arquitectura del proyecto")}
            viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
            style={{
              height: `var(--alto-grafico, ${ALTO_GRAFICO})`,
              cursor: grabbing ? "grabbing" : "grab",
              touchAction: "none",
            }}
            className="w-full select-none"
            {...handlers}
            onClick={() => !wasDrag() && setSelected(null)}
          >
            <defs>
              <style>{`
                @keyframes flujo { to { stroke-dashoffset: -28; } }
                .flujo { stroke-dasharray: 5 9; animation: flujo 1.1s linear infinite; }
                @media (prefers-reduced-motion: reduce) { .flujo { animation: none; } }
              `}</style>
            </defs>
            <g transform={transform}>
              {/* Plataformas (carpetas de primer nivel) con su grilla */}
              {boxes.map((b) => {
                const pts = [P(b.x0, b.y0), P(b.x1, b.y0), P(b.x1, b.y1), P(b.x0, b.y1)];
                const grid: React.ReactNode[] = [];
                for (let x = b.x0; x <= b.x1 + 0.01; x += PITCH / 2) {
                  const a = P(x, b.y0);
                  const c = P(x, b.y1);
                  grid.push(<line key={`x${x}`} x1={a.x} y1={a.y} x2={c.x} y2={c.y} />);
                }
                for (let y = b.y0; y <= b.y1 + 0.01; y += PITCH / 2) {
                  const a = P(b.x0, y);
                  const c = P(b.x1, y);
                  grid.push(<line key={`y${y}`} x1={a.x} y1={a.y} x2={c.x} y2={c.y} />);
                }
                const label = P(b.x0 + 0.08, b.y1 - 0.08);
                return (
                  <g key={b.id}>
                    <polygon
                      points={pts.map((p) => `${p.x},${p.y}`).join(" ")}
                      fill="var(--accent)"
                      fillOpacity={0.045}
                      stroke="var(--line-strong)"
                      strokeOpacity={0.5}
                    />
                    <g stroke="var(--line)" strokeOpacity={0.35} strokeWidth={0.6}>
                      {grid}
                    </g>
                    {b.size > 1 ? (
                      <text
                        x={label.x}
                        y={label.y + 12}
                        fontSize={11}
                        fontFamily="var(--font-mono, monospace)"
                        fill="var(--ink-faint)"
                        textAnchor={iso ? "start" : "start"}
                      >
                        {b.id}
                      </text>
                    ) : null}
                  </g>
                );
              })}
              {/* Bloques (áreas) */}
              {order.map((p) => {
                const dim = near && !near.has(p.id);
                const isSel = p.id === selected;
                const color = colorOf(p.kind);
                const A = P(p.x0, p.y0);
                const B = P(p.x1, p.y0);
                const C = P(p.x1, p.y1);
                const D = P(p.x0, p.y1);
                const h = iso ? p.h : 0;
                const up = (q: { x: number; y: number }) => `${q.x},${q.y - h}`;
                return (
                  <g
                    key={p.id}
                    opacity={dim ? 0.3 : 1}
                    style={{
                      cursor: grabbing ? "grabbing" : "pointer",
                      transition: "opacity 150ms",
                      outline: "none",
                    }}
                    onPointerEnter={() => setHover(p.id)}
                    onPointerLeave={() => setHover((x) => (x === p.id ? null : x))}
                    // Arrastrar el bloque lo mueve por el plano; tocarlo sin moverlo lo elige
                    onPointerDown={(e) => {
                      const start = (moved.for === base ? moved.d : {})[p.id] ?? { dx: 0, dy: 0 };
                      dragItem(
                        e,
                        (dx, dy) => {
                          const d = toPlan(dx, dy);
                          setMoved((m) => ({
                            for: base,
                            d: {
                              ...(m.for === base ? m.d : {}),
                              [p.id]: {
                                dx: start.dx + d.dx,
                                dy: start.dy + d.dy,
                              },
                            },
                          }));
                        },
                        () => setSelected(p.id),
                      );
                    }}
                    role="button"
                    tabIndex={0}
                    aria-label={tr("{id}: {files} archivos", { id: p.id, files: p.files })}
                    onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setSelected(p.id)}
                  >
                    <title>{tr("{id} — {files} archivos, {lines} líneas", { id: p.id, files: fmt(p.files), lines: fmt(p.lines) })}</title>
                    {iso ? (
                      <>
                        <polygon
                          points={`${D.x},${D.y} ${C.x},${C.y} ${up(C)} ${up(D)}`}
                          fill={color}
                          fillOpacity={0.28}
                          stroke={color}
                          strokeOpacity={0.6}
                          strokeWidth={0.8}
                        />
                        <polygon
                          points={`${B.x},${B.y} ${C.x},${C.y} ${up(C)} ${up(B)}`}
                          fill={color}
                          fillOpacity={0.16}
                          stroke={color}
                          strokeOpacity={0.6}
                          strokeWidth={0.8}
                        />
                      </>
                    ) : null}
                    <polygon
                      points={[A, B, C, D].map(up).join(" ")}
                      fill={color}
                      fillOpacity={isSel ? 0.75 : 0.45}
                      stroke={isSel ? "var(--ink)" : color}
                      strokeWidth={isSel ? 2 : 1}
                    />
                  </g>
                );
              })}
              {/* Uniones por encima: arcos de un área a la otra */}
              {links.map((l) => {
                const a = byId.get(l.from);
                const b = byId.get(l.to);
                if (!a || !b) return null;
                const s = top(a);
                const e = top(b);
                const lift = 30 + Math.hypot(e.x - s.x, e.y - s.y) * 0.22;
                const on = !!focus;
                const color = on ? (l.from === focus ? OUT_COLOR : IN_COLOR) : "var(--line-strong)";
                const t = Math.log1p(l.w) / Math.log1p(maxW);
                return (
                  <path
                    key={`${l.from}>${l.to}`}
                    d={`M${s.x},${s.y} Q${(s.x + e.x) / 2},${Math.min(s.y, e.y) - lift} ${e.x},${e.y}`}
                    fill="none"
                    stroke={color}
                    strokeOpacity={on ? 0.9 : 0.18 + 0.4 * t}
                    strokeWidth={(0.8 + 3 * t) / Math.sqrt(k)}
                    className={on ? "flujo" : undefined}
                    style={{ pointerEvents: "none" }}
                  />
                );
              })}
              {/* Etiquetas al final: quedan arriba de los bloques y de los arcos */}
              {order.map((p) => {
                const t = top(p);
                const name = p.id.split("/").pop() ?? p.id;
                const isSel = p.id === selected;
                return (
                  <g
                    key={`l-${p.id}`}
                    transform={`translate(${t.x} ${t.y - (iso ? 16 : 0)}) scale(${1 / Math.sqrt(k)})`}
                    opacity={near && !near.has(p.id) ? 0.3 : 1}
                    style={{ pointerEvents: "none" }}
                  >
                    <rect
                      x={-(name.length * 3.4 + 9)}
                      y={-10}
                      width={name.length * 6.8 + 18}
                      height={20}
                      rx={4}
                      fill="var(--panel)"
                      stroke={isSel ? "var(--accent)" : "var(--line-strong)"}
                    />
                    <text textAnchor="middle" dy={4} fontSize={11} fill="var(--ink)">
                      {name}
                    </text>
                  </g>
                );
              })}
            </g>
          </svg>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-line px-4 py-2 text-meta text-ink-muted">
            {Object.entries(FILE_KIND).map(([kk, v]) => (
              <span key={kk} className="flex items-center gap-1.5">
                <span className="inline-block size-2.5 rounded-[2px]" style={{ background: v.color }} aria-hidden /> {v.label}
              </span>
            ))}
            <span className="flex items-center gap-1.5">
              · <span className="inline-block h-0.5 w-4" style={{ background: OUT_COLOR }} aria-hidden /> {tr("usa a")}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4" style={{ background: IN_COLOR }} aria-hidden /> {tr("la usan")}
            </span>
            <span className="ml-auto text-ink-faint">{tr("Arrastrá para moverte · rueda para acercar · tocá un área")}</span>
          </div>
        </div>
        <aside className="w-full shrink-0 border-t border-line p-4 lg:w-80 lg:border-t-0 lg:border-l">
          {sel ? (
            <div className="flex flex-col gap-3">
              <div>
                <p className="font-mono text-[10.5px] tracking-[0.18em] text-accent-text uppercase">{tr("Área")}</p>
                <p className="mt-1 font-mono text-[15px] break-all text-ink">{sel.id}</p>
              </div>
              <dl className="grid grid-cols-2 gap-2 text-meta">
                {(
                  [
                    [tr("Archivos"), sel.files],
                    [tr("Líneas"), sel.lines],
                    [tr("Definiciones"), sel.symbols],
                    [tr("Pruebas"), sel.tests],
                  ] as const
                ).map(([label, v]) => (
                  <div key={label} className="rounded-control border border-line px-2 py-1.5">
                    <dt className="text-ink-faint">{label}</dt>
                    <dd className="text-ui font-medium text-ink">{fmt(v)}</dd>
                  </div>
                ))}
              </dl>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => onOpenArea(sel.id)}
                  className="flex items-center gap-1.5 rounded-control border border-line px-2.5 py-1 text-meta text-ink hover:border-accent"
                >
                  <Network size={13} aria-hidden /> {tr("Ver por dentro")}
                </button>
                <button
                  type="button"
                  onClick={() => onExplore(sel.id === "(raíz)" ? "" : `${sel.id}/`)}
                  className="flex items-center gap-1.5 rounded-control border border-line px-2.5 py-1 text-meta text-ink hover:border-accent"
                >
                  <FolderOpen size={13} aria-hidden /> {tr("Explorar archivos")}
                </button>
              </div>
              <Rel title={tr("Usa a")} color={OUT_COLOR} items={usesOf(sel.id).map((l) => ({ id: l.to, w: l.w }))} onPick={setSelected} />
              <Rel title={tr("La usan")} color={IN_COLOR} items={usedByOf(sel.id).map((l) => ({ id: l.from, w: l.w }))} onPick={setSelected} />
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <p className="font-mono text-[10.5px] tracking-[0.18em] text-accent-text uppercase">{tr("Proyecto")}</p>
              <p className="text-[20px] font-semibold text-ink">{fmt(data.areas.reduce((n, a) => n + a.files, 0))} {tr("archivos")}</p>
              <p className="text-meta text-ink-muted">
                {tr("En")} {data.areas.length} {tr("áreas, con")} {fmt(data.links.length)} {tr("uniones entre ellas. Elegí un área para ver de quién depende y quién depende de ella.")}
              </p>
              <p className="mt-1 text-meta text-ink-faint">
                {tr("Las uniones salen del texto (un área nombra una definición o un archivo de la otra): son una guía, no un análisis del compilador.")}
              </p>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}

function Rel({ title, color, items, onPick }: { title: string; color: string; items: { id: string; w: number }[]; onPick: (id: string) => void }) {
  return (
    <div>
      <h3 className="mb-1 flex items-center gap-1.5 text-ui font-medium text-ink">
        <span className="inline-block h-0.5 w-3" style={{ background: color }} aria-hidden /> {title}
        <span className="ml-auto text-meta font-normal text-ink-faint">{items.length}</span>
      </h3>
      {items.length ? (
        <ul className="max-h-48 overflow-y-auto">
          {items.map((it) => (
            <li key={it.id}>
              <button
                type="button"
                onClick={() => onPick(it.id)}
                className="flex w-full items-baseline gap-2 rounded px-1 py-0.5 text-left text-meta hover:bg-surface-hover"
              >
                <span className="min-w-0 flex-1 truncate font-mono text-ink">{it.id}</span>
                <span className="shrink-0 text-ink-faint">{fmt(it.w)} {tr("arch.")}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-meta text-ink-faint">{tr("Ninguna.")}</p>
      )}
    </div>
  );
}
