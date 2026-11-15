"use client";

import { useEffect, useRef, useState } from "react";
import { createBuilding, floorAt, sceneBounds, stepBuilding, type BuildingOffice, type BuildingState } from "@/lib/office/building";
import { drawBuilding, floorAnchor, loadBuildingArt, type BuildingArt } from "@/lib/office/building-draw";
import { loadArt, type Art } from "@/lib/office/sprites";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n/text";
import { Cargando } from "./Loading";

/**
 * El **edificio** del juego: el proyecto con varias oficinas (una por PC), un piso por cada una. Se ve el equipo de
 * cada piso y, por el costado, los ascensores con la persona de cada oficina. Tocando un piso (o su cartel, que
 * también se alcanza con el teclado) se entra a esa oficina.
 *
 * El modelo está hecho en Blender (`lib/office/art/blender/edificio.py`); qué va dónde y cómo se mueve, en
 * `lib/office/building.ts`; el dibujo, en `building-draw.ts`. Acá solo está el lienzo: lo anima en cada cuadro y se
 * frena solo cuando la pestaña no se ve.
 */
export function BuildingScene({ offices, onOpen, label }: { offices: BuildingOffice[]; onOpen: (index: number) => void; label: string }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [arts, setArts] = useState<{ building: BuildingArt; office: Art | null } | null | "error">(null);
  const [hover, setHover] = useState<number | null>(null);
  // Dónde quedó el edificio en la pantalla (para los carteles de los pisos, que son botones de verdad)
  const [fit, setFit] = useState<{ scale: number; dx: number; dy: number } | null>(null);
  const live = useRef({ offices, hover });
  const state = useRef<BuildingState | null>(null);
  const fitRef = useRef<{ scale: number; dx: number; dy: number } | null>(null);

  useEffect(() => {
    live.current = { offices, hover };
  }, [offices, hover]);

  useEffect(() => {
    let alive = true;
    void Promise.all([loadBuildingArt(), loadArt()]).then(([building, office]) => {
      if (alive) setArts(building ? { building, office } : "error");
    });
    return () => {
      alive = false;
    };
  }, []);

  const n = offices.length;
  useEffect(() => {
    if (!arts || arts === "error") return;
    const canvas = canvasRef.current;
    const box = boxRef.current;
    if (!canvas || !box) return;
    const a = arts.building.atlas;
    state.current = createBuilding(a, n);
    const bounds = sceneBounds(a, n);
    const layout = () => {
      const w = box.clientWidth;
      const h = box.clientHeight;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      // El edificio entero, con lugar a la izquierda para los carteles de los pisos
      const side = Math.min(220, w * 0.3);
      const scale = Math.max(0.5, Math.min((w - side) / bounds.w, (h - 16) / bounds.h, 6));
      const f = { scale, dx: side + (w - side - bounds.w * scale) / 2 - bounds.x * scale, dy: (h - bounds.h * scale) / 2 - bounds.y * scale };
      fitRef.current = f;
      setFit(f);
    };
    layout();
    const ro = new ResizeObserver(layout);
    ro.observe(box);
    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const ctx = canvas.getContext("2d");
      const f = fitRef.current;
      if (!ctx || !f || !state.current) return;
      // Si la pestaña estuvo tapada, no se avanza todo de golpe
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      stepBuilding(a, state.current, dt);
      const dpr = window.devicePixelRatio || 1;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(f.scale * dpr, 0, 0, f.scale * dpr, f.dx * dpr, f.dy * dpr);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      drawBuilding(ctx, arts.building, arts.office, live.current.offices, state.current, now, { hover: live.current.hover });
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [arts, n]);

  const floorUnder = (e: React.MouseEvent) => {
    if (!arts || arts === "error" || !fit) return null;
    const r = e.currentTarget.getBoundingClientRect();
    const i = floorAt(arts.building.atlas, n, { x: (e.clientX - r.left - fit.dx) / fit.scale, y: (e.clientY - r.top - fit.dy) / fit.scale });
    return i !== null && i >= 0 ? i : null;
  };

  if (arts === "error") return <p className="p-6 text-ui text-danger">{tr("No se pudo cargar el edificio")}</p>;
  return (
    <div ref={boxRef} className="dark absolute inset-0 overflow-hidden" style={{ background: "radial-gradient(120% 90% at 60% 20%, #0b1730 0%, #050b14 55%, #02060c 100%)" }}>
      {!arts ? (
        <Cargando label={tr("Abriendo el edificio")} />
      ) : (
        <>
          <canvas
            ref={canvasRef}
            role="img"
            aria-label={label}
            className={cn("absolute inset-0 size-full", hover !== null && "cursor-pointer")}
            onMouseMove={(e) => setHover(floorUnder(e))}
            onMouseLeave={() => setHover(null)}
            onClick={(e) => {
              const i = floorUnder(e);
              if (i !== null) onOpen(i);
            }}
          />
          {/* Los carteles de los pisos: de arriba hacia abajo, como se lee un edificio */}
          {fit && (
            <ul className="pointer-events-none absolute inset-0">
              {offices
                .map((o, i) => ({ o, i }))
                .reverse()
                .map(({ o, i }) => {
                  const p = floorAnchor(arts.building.atlas, i);
                  const x = p.x * fit.scale + fit.dx;
                  const y = p.y * fit.scale + fit.dy;
                  const working = o.working.length;
                  return (
                    <li key={o.key} className="absolute" style={{ left: 12, width: Math.max(120, x - 30), top: y, transform: "translateY(-50%)" }}>
                      <button
                        type="button"
                        onClick={() => onOpen(i)}
                        onMouseEnter={() => setHover(i)}
                        onMouseLeave={() => setHover(null)}
                        onFocus={() => setHover(i)}
                        onBlur={() => setHover(null)}
                        className={cn(
                          "pointer-events-auto ml-auto flex max-w-[210px] items-center gap-2.5 rounded-lg border px-2.5 py-1.5 text-left transition-colors",
                          hover === i ? "border-[rgba(62,230,240,0.95)] bg-[rgba(62,230,240,0.14)]" : "border-[rgba(62,230,240,0.35)] bg-[rgba(2,6,12,0.72)]",
                        )}
                        title={tr("Entrar a esta oficina")}
                      >
                        <span className="text-[22px] font-semibold leading-6 tabular-nums text-[#d8fbff]" style={{ textShadow: "0 0 10px rgba(62,230,240,.6)" }}>
                          {i + 1}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-[12px] font-medium text-[#d8fbff]">{o.name}</span>
                          <span className="flex items-center gap-1.5 text-[10.5px] text-[rgba(190,240,250,0.7)]">
                            <span className="size-1.5 shrink-0 rounded-full" style={{ background: o.state === "offline" ? "#55606a" : o.state === "waiting" ? "#f6c945" : o.state === "working" ? "#3fd28a" : "#3ee6f0" }} aria-hidden />
                            <span className="truncate">
                              {o.state === "offline"
                                ? tr("sin conexión")
                                : o.state === "waiting"
                                  ? tr("te espera")
                                  : o.state === "working"
                                    ? tr("{n} trabajando", { n: working })
                                    : tr("en reposo")}
                            </span>
                          </span>
                          {o.doing ? <span className="block truncate text-[10.5px] text-[rgba(190,240,250,0.55)]">{o.doing}</span> : null}
                        </span>
                      </button>
                    </li>
                  );
                })}
            </ul>
          )}
          <p className="pointer-events-none absolute inset-x-0 bottom-2 text-center text-[11px] text-[rgba(190,240,250,0.6)]">{tr("Tocá un piso para entrar a esa oficina")}</p>
        </>
      )}
    </div>
  );
}
