"use client";

import { useEffect, useRef, useState } from "react";
import { Minus, Plus, Scan } from "lucide-react";
import { cancelErrand, createBuilding, deliveryMs, type Delivery, frontAt, frontRoom, frontSpot, officeAt, project, scatterTeam, sceneBounds, seeded, slotOf, startErrand, stepBuilding, type BuildingFront, type BuildingOffice, type BuildingState } from "@/lib/office/building";
import { drawBuilding, loadBuildingArt, officeAnchor, renderRoom, type BuildingArt, type RoomShot } from "@/lib/office/building-draw";
import { demoRun } from "@/lib/office/demo";
import { applyEvent, createWorld, setKitchen, settle, type OfficeWorld } from "@/lib/office/engine";
import { loadArt, loadLightArt, type Art } from "@/lib/office/sprites";
import { useOfficeLight } from "@/lib/hooks/office-style";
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
/** Hasta cuánto después de respondido un pedido se muestra su entrega en el edificio (lo anterior ya pasó). */
const HANDOVER_FRESH_MS = 3 * 60_000;

/** Una oficina de muestra: la sesión de la demo en un momento dado (su pizarrón, sus pantallas), con el equipo quieto y repartido por la sala. */
/**
 * Dónde está el cubo que alguien va a buscar: su lugar en la playa de los frentes (`i`: su lugar en la lista; si no
 * está, el primero). Aunque esté arriba de una pila, quien lo busca se para a nivel de la tarima.
 */
function errandSpot(a: Parameters<typeof frontSpot>[0], i: number, count: number) {
  const k = Math.max(0, Math.min(i, frontRoom(a) - 1));
  return { ...frontSpot(a, k, Math.max(count, k + 1)), z: frontSpot(a, 0).z };
}

function demoWorld(index: number, seed: number): OfficeWorld {
  const { run, events } = demoRun();
  const world = createWorld({ ...run, id: `edificio-${index}` });
  const upTo = Math.min(DEMO_START[index % DEMO_START.length], events.length - 1);
  for (let i = 0; i < upTo; i++) applyEvent(world, events[i], { instant: true });
  settle(world);
  scatterTeam(world, seeded(seed + index * 7919));
  return world;
}

/**
 * La oficina de verdad de una PC, como se ve en el edificio: su equipo (los que trabajan, sentados en su puesto; los
 * demás, repartidos por la sala). Lo que informa esa PC es un resumen, no cada paso: por eso no se anima a nadie.
 */
function teamWorld(office: BuildingOffice, index: number, seed: number): OfficeWorld {
  const team = office.team!;
  const world = createWorld({ id: `edificio-${office.key}`, order: team.title ?? office.name, status: "running", roles: team.roles, tasks: {} });
  settle(world);
  scatterTeam(world, seeded(seed + index * 7919), new Set(team.working));
  world.status = team.waiting ? "waiting_approval" : (team.status ?? "idle");
  return world;
}

/** Lo que cambia la oficina de un ala: si esto no cambió, no hace falta volver a armarla. */
const teamKey = (o: BuildingOffice) => (o.team ? `${o.key}:${o.team.roles.map((r) => `${r.id}/${r.tool ?? ""}`).join(",")}:${o.team.working.join(",")}:${o.team.status ?? ""}:${o.team.waiting ? 1 : 0}:${o.team.title ?? ""}` : `demo:${o.key}`);

const FRONT_TEXT: Record<BuildingFront["state"], () => string> = {
  ready: () => tr("Se puede empezar"),
  blocked: () => tr("Espera a otro frente"),
  doing: () => tr("En curso"),
  done: () => tr("Terminado"),
};

export function BuildingScene({
  offices,
  onOpen,
  label,
  fronts = [],
  onFront,
  errand = null,
  onErrandDone,
  handovers = [],
}: {
  offices: BuildingOffice[];
  onOpen: (index: number) => void;
  label: string;
  /** Los frentes del tablero del proyecto: van como cubos en la planta baja. */
  fronts?: BuildingFront[];
  /** Tocaron un frente (su lugar en la lista). */
  onFront?: (index: number) => void;
  /**
   * Un mandado: la persona de la oficina `office` baja a buscar el cubo del frente `front`, lo levanta y lo sube a su
   * piso (lo que se ve al lanzar una sesión desde un cubo). Con `null` se cancela.
   */
  errand?: { front: string; office: number } | null;
  /** Llegó a su oficina con el cubo. */
  onErrandDone?: () => void;
  /**
   * Los pedidos entre oficinas que se respondieron: la persona de la oficina `from` le lleva a la de `to` lo que le
   * pidió (cruza por el hueco de su ascensor, lo entrega y vuelve). `at`: cuándo se respondió. Se ve una vez por
   * pedido, y solo los recientes: lo viejo no se vuelve a pasar cada vez que se abre el edificio.
   */
  handovers?: { key: string; from: number; to: number; at: string | null }[];
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [light] = useOfficeLight();
  const [arts, setArts] = useState<{ building: BuildingArt; office: Art | null } | null | "error">(null);
  const [hover, setHover] = useState<number | null>(null);
  // El frente (cubo de la planta baja) bajo el puntero
  const [hoverFront, setHoverFront] = useState<number | null>(null);
  // Dónde está el puntero dentro del edificio (ahí al lado va el cartel); null si el piso se eligió con el teclado
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
  // Dónde quedó el edificio en la pantalla (para los carteles de los pisos, que son botones de verdad)
  const [fit, setFit] = useState<Fit | null>(null);
  const [info, setInfo] = useState<(FloorInfo | null)[]>([]);
  const live = useRef({ offices, hover, fronts, hoverFront, handovers });
  // Las entregas que ya se mostraron (o que eran viejas al abrir el edificio) y las que están en camino
  const shown = useRef(new Set<string>());
  const deliveries = useRef<(Delivery & { key: string })[]>([]);
  // El azar de esta vez que se abrió el edificio: mientras dure, cada agente queda en su lugar aunque lleguen datos nuevos
  const [seed] = useState(() => Math.floor(Math.random() * 1e9));
  const state = useRef<BuildingState | null>(null);
  const worlds = useRef<(OfficeWorld | null)[]>([]);
  const fitRef = useRef<Fit | null>(null);
  // Lo que la persona movió a mano: cuánto acercó y cuánto corrió (sobre el encuadre que entra entero)
  const hand = useRef({ zoom: 1, x: 0, y: 0 });
  const relayout = useRef<() => void>(() => {});
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  // El mandado en curso y a quién avisar cuando termina (se leen dentro del dibujo, que no se vuelve a armar por esto)
  const errandRef = useRef<{ front: string; office: number } | null>(null);
  const errandDone = useRef<(() => void) | undefined>(undefined);
  const errandTold = useRef(false);
  useEffect(() => {
    errandDone.current = onErrandDone;
  }, [onErrandDone]);
  const errandKey = errand ? `${errand.office}:${errand.front}` : "";
  useEffect(() => {
    errandRef.current = errand;
    errandTold.current = false;
    const s = state.current;
    if (!s || !arts || arts === "error") return;
    const a = arts.building.atlas;
    if (!errand) return void cancelErrand(a, s);
    // Dónde está su cubo ahora (si no entró en la vereda, el último que se ve)
    const i = live.current.fronts.findIndex((f) => f.id === errand.front);
    startErrand(s, errand.office, errand.front, errandSpot(a, i, live.current.fronts.length));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [errandKey, arts]);

  useEffect(() => {
    live.current = { offices, hover, fronts, hoverFront, handovers };
  }, [offices, hover, fronts, hoverFront, handovers]);

  useEffect(() => {
    let alive = true;
    // (el edificio y cada oficina se dibujan con el estilo elegido: el claro, de día, o el futurista de antes)
    void Promise.all([loadBuildingArt(light), light ? loadLightArt() : loadArt()]).then(([building, office]) => {
      if (alive) setArts(building ? { building, office } : "error");
    });
    return () => {
      alive = false;
    };
  }, [light]);

  const n = offices.length;
  // La oficina de cada ala: la de verdad si esa PC informó su equipo, o una de muestra (la demo). Se vuelve a armar
  // solo la que cambió (otro equipo, otro que trabaja, otro estado)
  const keys = offices.map(teamKey).join("|");
  const built = useRef<string[]>([]);
  useEffect(() => {
    const next = offices.map((o, i) => {
      const key = teamKey(o);
      const same = built.current[i] === key ? worlds.current[i] : null;
      return same ?? (o.team ? teamWorld(o, i, seed) : demoWorld(i, seed));
    });
    built.current = offices.map(teamKey);
    worlds.current = next;
    setInfo(
      next.map((w, i) => {
        const team = offices[i]?.team;
        if (team) return { status: team.status ?? "", working: team.working.length, waiting: team.waiting, title: team.title ?? "" };
        return { status: w.status, working: w.actors.filter((a) => a.state === "work" && !a.away).length, waiting: w.status === "waiting_approval" || w.questions > 0, title: w.title };
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys, seed]);

  useEffect(() => {
    if (!arts || arts === "error") return;
    const canvas = canvasRef.current;
    const box = boxRef.current;
    if (!canvas || !box) return;
    const a = arts.building.atlas;
    state.current = createBuilding(a, n);
    // Si el edificio se rearma (cambió la cantidad de oficinas) con un mandado en curso, sigue
    const pending = errandRef.current;
    if (pending) {
      const i = live.current.fronts.findIndex((f) => f.id === pending.front);
      startErrand(state.current, pending.office, pending.front, errandSpot(a, i, live.current.fronts.length));
    }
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
      // Llegó con el cubo a su oficina: se avisa una sola vez
      if (state.current.errand?.done && !errandTold.current) {
        errandTold.current = true;
        errandDone.current?.();
      }
      // Las entregas entre oficinas: sale la que se respondió hace poco y todavía no se mostró; la que volvió, se va
      for (const h of live.current.handovers) {
        if (shown.current.has(h.key)) continue;
        shown.current.add(h.key);
        const age = h.at ? Date.now() - Date.parse(h.at) : Infinity;
        if (age < HANDOVER_FRESH_MS && h.from !== h.to && live.current.offices[h.from] && live.current.offices[h.to]) deliveries.current.push({ key: h.key, from: h.from, to: h.to, start: now });
      }
      deliveries.current = deliveries.current.filter((d) => now - d.start < deliveryMs(a, d));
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
          // En la oficina clara cada sala trae su cocina (el edificio claro es más hondo por eso)
          setKitchen(w, Boolean(arts.office?.clara));
          shots[i] = renderRoom(shots[i], w, arts.office, stale >= 0 ? px : (drawnAt[i] ?? px), { hue: live.current.offices[i]?.hue ?? null });
          drawnAt[i] = stale >= 0 ? px : (drawnAt[i] ?? px);
          lastRoom = now;
        }
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(f.scale * dpr, 0, 0, f.scale * dpr, f.dx * dpr, f.dy * dpr);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "medium";
      drawBuilding(ctx, arts.building, arts.office, live.current.offices, shots, state.current, now, { hover: live.current.hover, waiting, fronts: live.current.fronts, hoverFront: live.current.hoverFront, deliveries: deliveries.current });
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener("wheel", onWheel);
    };
  }, [arts, n]);

  /** Qué hay bajo el puntero: un frente de la planta baja (están delante) o una oficina. */
  const under = (e: React.MouseEvent): { front: number | null; office: number | null } => {
    if (!arts || arts === "error" || !fit) return { front: null, office: null };
    const r = e.currentTarget.getBoundingClientRect();
    const at = { x: (e.clientX - r.left - fit.dx) / fit.scale, y: (e.clientY - r.top - fit.dy) / fit.scale };
    const front = fronts.length ? frontAt(arts.building.atlas, fronts.length, at) : null;
    if (front !== null) return { front, office: null };
    const i = officeAt(arts.building.atlas, n, at);
    return { front: null, office: i !== null && !offices[i]?.offline ? i : null };
  };
  const zoomBy = (k: number) => {
    const zoom = Math.min(ZOOM_MAX, Math.max(1, hand.current.zoom * k));
    hand.current = zoom === 1 ? { zoom: 1, x: 0, y: 0 } : { zoom, x: (hand.current.x * zoom) / hand.current.zoom, y: (hand.current.y * zoom) / hand.current.zoom };
    relayout.current();
  };

  if (arts === "error") return <p className="p-6 text-ui text-danger">{tr("No se pudo cargar el edificio")}</p>;
  const btn = "inline-flex size-8 items-center justify-center rounded-md border border-[rgba(62,230,240,0.35)] bg-[rgba(2,6,12,0.72)] text-[#d8fbff] hover:border-[rgba(62,230,240,0.95)] hover:bg-[rgba(62,230,240,0.14)]";
  return (
    <div ref={boxRef} className="dark absolute inset-0 overflow-hidden" style={{ background: light ? "linear-gradient(180deg, #bfdcf7 0%, #dcebfa 55%, #eef4fb 100%)" : "radial-gradient(120% 90% at 55% 15%, #0b1730 0%, #050b14 55%, #02060c 100%)" }}>
      {!arts ? (
        <Cargando label={tr("Abriendo el edificio")} />
      ) : (
        <>
          <canvas
            ref={canvasRef}
            role="img"
            aria-label={label}
            className={cn("absolute inset-0 size-full touch-none", hover !== null || hoverFront !== null ? "cursor-pointer" : "cursor-grab active:cursor-grabbing")}
            onPointerDown={(e) => {
              drag.current = { x: e.clientX, y: e.clientY, moved: false };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d) {
                const u = under(e);
                setHover(u.office);
                setHoverFront(u.front);
                const r = e.currentTarget.getBoundingClientRect();
                setPointer(u.office === null && u.front === null ? null : { x: e.clientX - r.left, y: e.clientY - r.top });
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
              // Sin arrastrar, es un toque: se abre el frente o se entra a la oficina
              if (d && !d.moved) {
                const u = under(e);
                if (u.front !== null) onFront?.(u.front);
                else if (u.office !== null) onOpen(u.office);
              }
            }}
            onPointerLeave={() => {
              setHover(null);
              setHoverFront(null);
            }}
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
          {/* Los frentes de la planta baja, también con el teclado */}
          {fronts.length ? (
            <ul className="sr-only">
              {fronts.slice(0, frontRoom(arts.building.atlas)).map((f, i) => (
                <li key={f.id}>
                  <button
                    type="button"
                    onClick={() => onFront?.(i)}
                    onFocus={() => {
                      setPointer(null);
                      setHover(null);
                      setHoverFront(i);
                    }}
                    onBlur={() => setHoverFront(null)}
                  >
                    {tr("Frente {id}: {title}. {state}", { id: f.id, title: f.title, state: FRONT_TEXT[f.state]() })}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {/* El cartel del frente por el que pasa el puntero */}
          {fit && hoverFront !== null && fronts[hoverFront]
            ? (() => {
                const f = fronts[hoverFront];
                const spot = project(arts.building.atlas, frontSpot(arts.building.atlas, hoverFront, fronts.length));
                const at = pointer ?? { x: spot.x * fit.scale + fit.dx, y: spot.y * fit.scale + fit.dy - 40 };
                const w = 270;
                const left = Math.max(8, Math.min(at.x + 18, fit.w - w - 8));
                const top = Math.max(8, Math.min(at.y - 110, fit.h - 130));
                const dot = f.state === "ready" ? "#3ee6f0" : f.state === "doing" ? "#f6c945" : f.state === "done" ? "#3fd28a" : "#6b7696";
                return (
                  <div role="status" className="pointer-events-none absolute rounded-lg border border-[rgba(62,230,240,0.95)] bg-[rgba(4,14,24,0.95)] px-3 py-2" style={{ left, top, width: w, boxShadow: "0 0 24px rgba(62,230,240,0.25)" }}>
                    <span className="flex items-baseline gap-2">
                      <span className="font-mono text-[11px] text-[rgba(190,240,250,0.75)]">{f.id}</span>
                      <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-[#d8fbff]">{f.title}</span>
                    </span>
                    <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[rgba(190,240,250,0.8)]">
                      <span className="size-1.5 shrink-0 rounded-full" style={{ background: dot }} aria-hidden />
                      <span className="truncate">
                        {FRONT_TEXT[f.state]()}
                        {f.state === "blocked" && f.waitingFor.length ? ` (${f.waitingFor.join(", ")})` : ""}
                        {f.office ? ` · ${f.office}` : ""}
                      </span>
                    </span>
                    {f.deliverables ? <span className="mt-0.5 block truncate text-[11px] text-[rgba(190,240,250,0.55)]">{f.deliverables}</span> : null}
                    <span className="mt-1 block text-[10.5px] text-[rgba(190,240,250,0.6)]">{f.state === "ready" ? tr("Tocalo para lanzar una sesión") : tr("Tocalo para ver el frente")}</span>
                  </div>
                );
              })()
            : null}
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
                          {o.offline ? tr("sin conexión") : f?.waiting ? tr("te espera") : f?.status === "done" ? tr("terminó") : o.team && !o.team.title ? tr("en reposo") : f ? tr("{n} trabajando", { n: f.working }) : tr("en reposo")}
                        </span>
                      </span>
                      {f?.title && !o.offline ? <span className="block truncate text-[11px] text-[rgba(190,240,250,0.55)]">{f.title}</span> : null}
                      {o.team?.front && !o.offline ? (
                        <span className="block truncate text-[11px] text-[rgba(246,201,69,0.9)]">
                          {o.team.front.id}
                          {o.team.front.title ? ` · ${o.team.front.title}` : ""}
                        </span>
                      ) : null}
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
          <p className={cn("pointer-events-none absolute inset-x-0 bottom-2 text-center text-[11px]", light ? "text-[rgba(40,60,100,0.75)]" : "text-[rgba(190,240,250,0.6)]")}>{tr("Pasá por una oficina para ver de quién es y tocala para entrar · la rueda acerca, arrastrando se mueve")}</p>
        </>
      )}
    </div>
  );
}
