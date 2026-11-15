"use client";

import { useEffect, useRef, useState } from "react";
import { Minus, Plus, Scan } from "lucide-react";
import { createBuilding, officeAt, scatterTeam, sceneBounds, seeded, slotOf, stepBuilding, type BuildingOffice, type BuildingState } from "@/lib/office/building";
import { drawBuilding, loadBuildingArt, officeAnchor, renderRoom, type BuildingArt, type RoomShot } from "@/lib/office/building-draw";
import { demoRun } from "@/lib/office/demo";
import { applyEvent, createWorld, settle, type OfficeWorld } from "@/lib/office/engine";
import { loadArt, type Art } from "@/lib/office/sprites";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n/text";
import { Cargando } from "./Loading";

/**
 * El **edificio** del juego: el proyecto con varias oficinas (una por PC). Cada piso tiene dos alas, una oficina en
 * cada una, con el hall y los ascensores en el medio. En cada ala se ve la oficina de verdad de ese equipo (la misma
 * sala de la pantalla Oficina) y, por el frente, los ascensores con la persona de cada oficina. Al pasar por una
 * oficina aparece su cartel (de quién es y cómo va) y tocándola se entra; con el teclado, cada oficina es un botón. Ocupa toda la pantalla; con la rueda se acerca y
 * arrastrando se mueve.
 *
 * El modelo está hecho en Blender (`lib/office/art/blender/edificio.py`); qué va dónde y cómo se mueve, en
 * `lib/office/building.ts`; el dibujo, en `building-draw.ts`. Acá está el lienzo y, por ahora, las oficinas de
 * muestra: cada piso es la sesión inventada de la demo en un momento distinto.
 *
 * **Liviano a propósito.** Dibujar y hacer avanzar cinco oficinas enteras en cada cuadro era muy lento. Por eso en el
 * edificio los agentes quedan quietos, repartidos al azar por su sala (`scatterTeam`), y cada sala se redibuja de a
 * una y pocas veces por segundo (`ROOM_EVERY_MS`): alcanza para que se muevan las pantallas de los puestos y los
 * cuadros de la pared. En cada cuadro solo se anima lo liviano: los ascensores con sus personas.
 */

/** En qué momento de la sesión de muestra arranca cada piso (cuántos eventos ya pasaron), así no hacen todos lo mismo. */
const DEMO_START = [46, 12, 78, 30, 60, 22, 90, 54, 70, 38];
const ZOOM_MAX = 4;

type Fit = { scale: number; dx: number; dy: number; w: number; h: number };
type FloorInfo = { status: string; working: number; waiting: boolean; title: string };

/** Cada cuánto se redibuja una sala (de a una por vez, en ronda): con nueve oficinas, cada una unas 2 veces por segundo. */
const ROOM_EVERY_MS = 55;

/** Una oficina de muestra: la sesión de la demo en un momento dado (su pizarrón, sus pantallas), con el equipo quieto y repartido por la sala. */
function demoWorld(index: number, seed: number): OfficeWorld {
  const { run, events } = demoRun();
  const world = createWorld({ ...run, id: `edificio-${index}` });
  const upTo = Math.min(DEMO_START[index % DEMO_START.length], events.length - 1);
  for (let i = 0; i < upTo; i++) applyEvent(world, events[i], { instant: true });
  settle(world);
  scatterTeam(world, seeded(seed + index * 7919));
  return world;
}

export function BuildingScene({ offices, onOpen, label }: { offices: BuildingOffice[]; onOpen: (index: number) => void; label: string }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [arts, setArts] = useState<{ building: BuildingArt; office: Art | null } | null | "error">(null);
  const [hover, setHover] = useState<number | null>(null);
  // Dónde está el puntero dentro del edificio (ahí al lado va el cartel); null si el piso se eligió con el teclado
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
  // Dónde quedó el edificio en la pantalla (para los carteles de los pisos, que son botones de verdad)
  const [fit, setFit] = useState<Fit | null>(null);
  const [info, setInfo] = useState<(FloorInfo | null)[]>([]);
  const live = useRef({ offices, hover });
  const state = useRef<BuildingState | null>(null);
  const worlds = useRef<(OfficeWorld | null)[]>([]);
  const fitRef = useRef<Fit | null>(null);
  // Lo que la persona movió a mano: cuánto acercó y cuánto corrió (sobre el encuadre que entra entero)
  const hand = useRef({ zoom: 1, x: 0, y: 0 });
  const relayout = useRef<() => void>(() => {});
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);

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
  // Las oficinas de muestra de cada piso: se arman una vez (cada vez que se abre el edificio, con otro azar)
  useEffect(() => {
    const seed = Math.floor(Math.random() * 1e9);
    worlds.current = Array.from({ length: n }, (_, i) => demoWorld(i, seed));
    setInfo(worlds.current.map((w) => (w ? { status: w.status, working: w.actors.filter((a) => a.state === "work" && !a.away).length, waiting: w.status === "waiting_approval" || w.questions > 0, title: w.title } : null)));
  }, [n]);

  useEffect(() => {
    if (!arts || arts === "error") return;
    const canvas = canvasRef.current;
    const box = boxRef.current;
    if (!canvas || !box) return;
    const a = arts.building.atlas;
    state.current = createBuilding(a, n);
    const bounds = sceneBounds(a, n);
    const shots: (RoomShot | null)[] = Array.from({ length: n }, () => null);
    const layout = () => {
      const w = box.clientWidth;
      const h = box.clientHeight;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      // El edificio entero, lo más grande que entre; encima, lo que la persona acercó o corrió
      const base = Math.max(0.3, Math.min((w - 12) / bounds.w, (h - 12) / bounds.h));
      const scale = base * hand.current.zoom;
      const f = { scale, dx: w / 2 - (bounds.x + bounds.w / 2) * scale + hand.current.x, dy: h / 2 - (bounds.y + bounds.h / 2) * scale + hand.current.y, w, h };
      fitRef.current = f;
      setFit(f);
    };
    relayout.current = layout;
    layout();
    const ro = new ResizeObserver(layout);
    ro.observe(box);
    // La rueda acerca y aleja hacia donde está el puntero (con `passive: false`, para que la página no se mueva)
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const f = fitRef.current;
      if (!f) return;
      const r = canvas.getBoundingClientRect();
      const before = hand.current.zoom;
      const zoom = Math.min(ZOOM_MAX, Math.max(1, before * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
      const k = zoom / before;
      // El punto bajo el puntero se queda donde está
      const cx = e.clientX - r.left - r.width / 2;
      const cy = e.clientY - r.top - r.height / 2;
      hand.current = zoom === 1 ? { zoom: 1, x: 0, y: 0 } : { zoom, x: cx - (cx - hand.current.x) * k, y: cy - (cy - hand.current.y) * k };
      layout();
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    let raf = 0;
    let last = performance.now();
    // Qué sala toca redibujar y cuándo se hizo la última; con qué medida se dibujó cada una
    let turn = 0;
    let lastRoom = -Infinity;
    const drawnAt: number[] = [];
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const ctx = canvas.getContext("2d");
      const f = fitRef.current;
      if (!ctx || !f || !state.current) return;
      // Si la pestaña estuvo tapada, no se avanza todo de golpe
      const ms = Math.min(100, now - last);
      last = now;
      stepBuilding(a, state.current, ms / 1000);
      const dpr = window.devicePixelRatio || 1;
      // La oficina de cada piso, dibujada a la medida en que se va a ver
      const px = Math.min(3, Math.max(0.5, a.medidas.sala[2] * f.scale * dpr));
      const waiting: boolean[] = [];
      const all = worlds.current;
      all.forEach((w, i) => {
        if (!w) return;
        // El reloj de la sala avanza (para sus pantallas), pero nadie camina: no se llama a `tick`
        w.t += ms;
        waiting[i] = w.status === "waiting_approval" || w.questions > 0;
      });
      // Una sala por vez, en ronda. Las que todavía no se dibujaron (o cambiaron mucho de medida, al acercar) van primero
      const stale = all.findIndex((w, i) => w && (!shots[i] || Math.abs((drawnAt[i] ?? 0) - px) > px * 0.25));
      if (all.length && (stale >= 0 || now - lastRoom >= ROOM_EVERY_MS)) {
        const i = stale >= 0 ? stale : turn++ % all.length;
        const w = all[i];
        if (w) {
          shots[i] = renderRoom(shots[i], w, arts.office, stale >= 0 ? px : (drawnAt[i] ?? px));
          drawnAt[i] = stale >= 0 ? px : (drawnAt[i] ?? px);
          lastRoom = now;
        }
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(f.scale * dpr, 0, 0, f.scale * dpr, f.dx * dpr, f.dy * dpr);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "medium";
      drawBuilding(ctx, arts.building, arts.office, live.current.offices, shots, state.current, now, { hover: live.current.hover, waiting });
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener("wheel", onWheel);
    };
  }, [arts, n]);

  const floorUnder = (e: React.MouseEvent) => {
    if (!arts || arts === "error" || !fit) return null;
    const r = e.currentTarget.getBoundingClientRect();
    const i = officeAt(arts.building.atlas, n, { x: (e.clientX - r.left - fit.dx) / fit.scale, y: (e.clientY - r.top - fit.dy) / fit.scale });
    return i !== null && !offices[i]?.offline ? i : null;
  };
  const zoomBy = (k: number) => {
    const zoom = Math.min(ZOOM_MAX, Math.max(1, hand.current.zoom * k));
    hand.current = zoom === 1 ? { zoom: 1, x: 0, y: 0 } : { zoom, x: (hand.current.x * zoom) / hand.current.zoom, y: (hand.current.y * zoom) / hand.current.zoom };
    relayout.current();
  };

  if (arts === "error") return <p className="p-6 text-ui text-danger">{tr("No se pudo cargar el edificio")}</p>;
  const btn = "inline-flex size-8 items-center justify-center rounded-md border border-[rgba(62,230,240,0.35)] bg-[rgba(2,6,12,0.72)] text-[#d8fbff] hover:border-[rgba(62,230,240,0.95)] hover:bg-[rgba(62,230,240,0.14)]";
  return (
    <div ref={boxRef} className="dark absolute inset-0 overflow-hidden" style={{ background: "radial-gradient(120% 90% at 55% 15%, #0b1730 0%, #050b14 55%, #02060c 100%)" }}>
      {!arts ? (
        <Cargando label={tr("Abriendo el edificio")} />
      ) : (
        <>
          <canvas
            ref={canvasRef}
            role="img"
            aria-label={label}
            className={cn("absolute inset-0 size-full touch-none", hover !== null ? "cursor-pointer" : "cursor-grab active:cursor-grabbing")}
            onPointerDown={(e) => {
              drag.current = { x: e.clientX, y: e.clientY, moved: false };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d) {
                const i = floorUnder(e);
                setHover(i);
                const r = e.currentTarget.getBoundingClientRect();
                setPointer(i === null ? null : { x: e.clientX - r.left, y: e.clientY - r.top });
                return;
              }
              const dx = e.clientX - d.x;
              const dy = e.clientY - d.y;
              if (!d.moved && Math.hypot(dx, dy) < 5) return;
              d.moved = true;
              d.x = e.clientX;
              d.y = e.clientY;
              hand.current = { ...hand.current, x: hand.current.x + dx, y: hand.current.y + dy };
              relayout.current();
            }}
            onPointerUp={(e) => {
              const d = drag.current;
              drag.current = null;
              // Sin arrastrar, es un toque: se entra al piso
              if (d && !d.moved) {
                const i = floorUnder(e);
                if (i !== null) onOpen(i);
              }
            }}
            onPointerLeave={() => setHover(null)}
            onDoubleClick={() => {
              hand.current = { zoom: 1, x: 0, y: 0 };
              relayout.current();
            }}
          />
          {/* Con el teclado, cada piso es un botón (no se ven: al tomar el foco aparece su cartel) */}
          <ul className="sr-only">
            {offices
              .map((o, i) => ({ o, i }))
              .reverse()
              .map(({ o, i }) => (
                <li key={o.key}>
                  <button
                    type="button"
                    disabled={o.offline}
                    onClick={() => onOpen(i)}
                    onFocus={() => {
                      setPointer(null);
                      setHover(i);
                    }}
                    onBlur={() => setHover(null)}
                  >
                    {tr("Piso {n}: {name}. Entrar a esta oficina", { n: slotOf(i).floor + 1, name: o.name })}
                  </button>
                </li>
              ))}
          </ul>
          {/* El cartel del piso por el que pasa el puntero: al lado del puntero, sin salirse de la pantalla */}
          {fit && hover !== null && offices[hover]
            ? (() => {
                const o = offices[hover];
                const f = info[hover] ?? null;
                const anchor = officeAnchor(arts.building.atlas, hover);
                const at = pointer ?? { x: anchor.x * fit.scale + fit.dx + 24, y: anchor.y * fit.scale + fit.dy };
                const w = 240;
                const left = Math.max(8, Math.min(at.x + 18, fit.w - w - 8));
                const top = Math.max(8, Math.min(at.y + 18, fit.h - 92));
                const dot = o.offline ? "#55606a" : f?.waiting ? "#f6c945" : f?.status === "done" ? "#3ee6f0" : "#3fd28a";
                return (
                  <div
                    role="status"
                    className="pointer-events-none absolute flex items-center gap-2.5 rounded-lg border border-[rgba(62,230,240,0.95)] bg-[rgba(4,14,24,0.94)] px-3 py-2"
                    style={{ left, top, width: w, boxShadow: "0 0 24px rgba(62,230,240,0.25)" }}
                  >
                    <span className="text-[26px] font-semibold leading-7 tabular-nums text-[#d8fbff]" style={{ textShadow: "0 0 10px rgba(62,230,240,.6)" }}>
                      {slotOf(hover).floor + 1}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-medium text-[#d8fbff]">{o.name}</span>
                      <span className="flex items-center gap-1.5 text-[11px] text-[rgba(190,240,250,0.75)]">
                        <span className="size-1.5 shrink-0 rounded-full" style={{ background: dot }} aria-hidden />
                        <span className="truncate">
                          {o.offline ? tr("sin conexión") : f?.waiting ? tr("te espera") : f?.status === "done" ? tr("terminó") : f ? tr("{n} trabajando", { n: f.working }) : tr("en reposo")}
                        </span>
                      </span>
                      {f?.title && !o.offline ? <span className="block truncate text-[11px] text-[rgba(190,240,250,0.55)]">{f.title}</span> : null}
                    </span>
                  </div>
                );
              })()
            : null}
          <div className="absolute bottom-3 right-3 flex gap-1.5">
            <button type="button" className={btn} onClick={() => zoomBy(1 / 1.25)} title={tr("Alejar")} aria-label={tr("Alejar")}>
              <Minus size={15} aria-hidden />
            </button>
            <button type="button" className={btn} onClick={() => zoomBy(1.25)} title={tr("Acercar")} aria-label={tr("Acercar")}>
              <Plus size={15} aria-hidden />
            </button>
            <button
              type="button"
              className={btn}
              onClick={() => {
                hand.current = { zoom: 1, x: 0, y: 0 };
                relayout.current();
              }}
              title={tr("Ver el edificio entero")}
              aria-label={tr("Ver el edificio entero")}
            >
              <Scan size={15} aria-hidden />
            </button>
          </div>
          <p className="pointer-events-none absolute inset-x-0 bottom-2 text-center text-[11px] text-[rgba(190,240,250,0.6)]">{tr("Pasá por una oficina para ver de quién es y tocala para entrar · la rueda acerca, arrastrando se mueve")}</p>
        </>
      )}
    </div>
  );
}
