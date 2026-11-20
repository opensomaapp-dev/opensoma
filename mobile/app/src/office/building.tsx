'use dom';

import { useEffect, useRef, useState } from 'react';
import type { DOMProps } from 'expo/dom';
import { createBuilding, deliveryMs, type Delivery, frontAt, officeAt, scatterTeam, sceneBounds, seeded, stepBuilding, type BuildingFront, type BuildingOffice, type BuildingState } from './game/building';
import { drawBuilding, loadBuildingArt, renderRoom, type BuildingArt, type RoomShot } from './game/building-draw';
import { createWorld, setKitchen, settle, type OfficeWorld } from './game/engine';
import { loadLightArt, type Art } from './game/sprites';
import type { Look } from './game/people';

/**
 * El **edificio** del proyecto en el celular: el mismo del panel (la lógica, el dibujo y el arte se copian en `game/`
 * con `scripts/copy-office.mjs`), en un lienzo. Cada PC que tiene el proyecto es una oficina (dos por piso, con el
 * hall y los ascensores en el medio); en la vereda de la planta baja, los frentes del tablero del proyecto.
 *
 * Es un componente DOM de Expo (`'use dom'`): corre en su propio WebView. Del lado nativo llegan las oficinas y los
 * frentes, ya armados, en JSON; para el otro lado va lo que se tocó (`onOpen`, `onFront`). Un dedo arrastra, dos
 * pellizcan para acercar y un toque sin moverse entra a la oficina o abre el frente.
 *
 * Liviano a propósito, como en la PC: los agentes quedan quietos y cada sala se redibuja de a una; en cada cuadro
 * solo se animan los ascensores.
 */
const ROOM_EVERY_MS = 90;
const ZOOM_MAX = 5;

type Fit = { scale: number; dx: number; dy: number };

/** La oficina de una PC como se ve en el edificio: los que trabajan, sentados en su puesto; el resto, por la sala. */
function teamWorld(office: BuildingOffice, index: number, seed: number): OfficeWorld {
  const team = office.team;
  const world = createWorld({ id: `edificio-${office.key}`, order: team?.title ?? office.name, status: 'running', roles: team?.roles ?? [], tasks: {} });
  settle(world);
  scatterTeam(world, seeded(seed + index * 7919), new Set(team?.working ?? []));
  world.status = team?.waiting ? 'waiting_approval' : (team?.status ?? 'idle');
  return world;
}

const teamKey = (o: BuildingOffice) =>
  `${o.key}:${(o.team?.roles ?? []).map((r) => `${r.id}/${r.tool ?? ''}`).join(',')}:${(o.team?.working ?? []).join(',')}:${o.team?.status ?? ''}:${o.team?.waiting ? 1 : 0}`;

export default function Edificio({
  offices,
  fronts,
  handovers = [],
  onOpen,
  onFront,
  onReady,
  looks = null,
}: {
  offices: BuildingOffice[];
  /** Cómo vistió la persona a su equipo (se lee de la PC): se ve en la sala de la oficina de esa PC. */
  looks?: Record<string, Partial<Look>> | null;
  fronts: BuildingFront[];
  /**
   * Los pedidos entre oficinas que se respondieron: la persona de la oficina `from` cruza por el hueco de su ascensor
   * a entregárselo a la de `to` y vuelve (lo mismo que en la PC). Una vez por pedido, y solo los recientes.
   */
  handovers?: { key: string; from: number; to: number; at: string | null }[];
  /** Tocaron una oficina (su lugar en la lista). */
  onOpen: (index: number) => Promise<void>;
  /** Tocaron un frente de la planta baja (su lugar en la lista). */
  onFront: (index: number) => Promise<void>;
  /** El arte ya cargó y el edificio se empieza a dibujar: la pantalla saca su «Abriendo el edificio». */
  onReady?: () => Promise<void>;
  dom?: DOMProps;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [arts, setArts] = useState<{ building: BuildingArt; office: Art | null } | null>(null);
  const live = useRef({ offices, fronts, handovers, onOpen, onFront, onReady, looks });
  useEffect(() => {
    live.current = { offices, fronts, handovers, onOpen, onFront, onReady, looks };
  });
  // Las entregas que ya se mostraron (o eran viejas al abrir el edificio) y las que están en camino
  const shown = useRef(new Set<string>());
  const deliveries = useRef<(Delivery & { key: string })[]>([]);
  const worlds = useRef<(OfficeWorld | null)[]>([]);
  const built = useRef<string[]>([]);
  const state = useRef<BuildingState | null>(null);
  const fitRef = useRef<Fit | null>(null);
  // Lo que la persona movió a mano: cuánto acercó y cuánto corrió
  const hand = useRef({ zoom: 1, x: 0, y: 0 });
  const [seed] = useState(() => Math.floor(Math.random() * 1e9));
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ moved: boolean; pinch: number | null }>({ moved: false, pinch: null });

  useEffect(() => {
    let alive = true;
    void Promise.all([loadBuildingArt(), loadLightArt()]).then(([building, office]) => {
      if (!alive || !building) return;
      setArts({ building, office });
      void live.current.onReady?.();
    });
    return () => {
      alive = false;
    };
  }, []);

  // La oficina de cada ala: se vuelve a armar solo la que cambió
  const keys = offices.map(teamKey).join('|');
  useEffect(() => {
    worlds.current = offices.map((o, i) => (built.current[i] === teamKey(o) && worlds.current[i] ? worlds.current[i] : teamWorld(o, i, seed)));
    built.current = offices.map(teamKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys, seed]);

  const n = offices.length;
  useEffect(() => {
    if (process.env.EXPO_DOM_HOST_OS) {
      for (const el of [document.documentElement, document.body]) Object.assign(el.style, { margin: '0', height: '100%', overflow: 'hidden', background: '#dcebfa' });
    }
    const canvas = canvasRef.current;
    if (!arts || !canvas) return;
    const a = arts.building.atlas;
    state.current = createBuilding(a, n);
    const bounds = sceneBounds(a, n);
    const shots: (RoomShot | null)[] = [];
    const drawnAt: number[] = [];
    const dprOf = () => Math.min(2, window.devicePixelRatio || 1);
    const layout = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      const dpr = dprOf();
      const cw = Math.max(1, Math.round(w * dpr));
      const ch = Math.max(1, Math.round(h * dpr));
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
      const base = Math.max(0.2, Math.min((w - 8) / bounds.w, (h - 8) / bounds.h));
      const scale = base * hand.current.zoom;
      fitRef.current = { scale, dx: w / 2 - (bounds.x + bounds.w / 2) * scale + hand.current.x, dy: h / 2 - (bounds.y + bounds.h / 2) * scale + hand.current.y };
    };
    layout();
    const ro = new ResizeObserver(layout);
    ro.observe(canvas);

    const pointOf = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height };
    };
    const spread = () => {
      const [p, q] = [...fingers.current.values()];
      return p && q ? Math.hypot(p.x - q.x, p.y - q.y) : null;
    };
    const down = (e: PointerEvent) => {
      canvas.setPointerCapture?.(e.pointerId);
      fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.current.size === 1) gesture.current = { moved: false, pinch: null };
      else gesture.current = { moved: true, pinch: spread() };
    };
    const move = (e: PointerEvent) => {
      const prev = fingers.current.get(e.pointerId);
      if (!prev) return;
      fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.current.size >= 2) {
        // Dos dedos: acercar o alejar (hacia el medio de la pantalla)
        const now = spread();
        const before = gesture.current.pinch;
        if (now && before) {
          const zoom = Math.min(ZOOM_MAX, Math.max(1, hand.current.zoom * (now / before)));
          const k = zoom / hand.current.zoom;
          hand.current = zoom === 1 ? { zoom: 1, x: 0, y: 0 } : { zoom, x: hand.current.x * k, y: hand.current.y * k };
          layout();
        }
        gesture.current.pinch = now;
        return;
      }
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      if (!gesture.current.moved && Math.hypot(dx, dy) < 6) {
        fingers.current.set(e.pointerId, prev);
        return;
      }
      gesture.current.moved = true;
      hand.current = { ...hand.current, x: hand.current.x + dx, y: hand.current.y + dy };
      layout();
    };
    const up = (e: PointerEvent) => {
      const was = fingers.current.size;
      fingers.current.delete(e.pointerId);
      gesture.current.pinch = null;
      const f = fitRef.current;
      // Un toque sin moverse: un frente de la planta baja (están delante) o una oficina
      if (was !== 1 || gesture.current.moved || !f) return;
      const p = pointOf(e);
      const at = { x: (p.x - f.dx) / f.scale, y: (p.y - f.dy) / f.scale };
      const front = live.current.fronts.length ? frontAt(a, live.current.fronts.length, at) : null;
      if (front !== null) return void live.current.onFront(front);
      const office = officeAt(a, live.current.offices.length, at);
      if (office !== null && !live.current.offices[office]?.offline) void live.current.onOpen(office);
    };
    const cancel = (e: PointerEvent) => {
      fingers.current.delete(e.pointerId);
      gesture.current.pinch = null;
    };
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', cancel);

    let raf = 0;
    let last = performance.now();
    let turn = 0;
    let lastRoom = -Infinity;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const ctx = canvas.getContext('2d');
      const f = fitRef.current;
      if (!ctx || !f || !state.current) return;
      const ms = Math.min(100, now - last);
      last = now;
      stepBuilding(a, state.current, ms / 1000);
      // Las entregas entre oficinas: sale la que se respondió hace poco y todavía no se mostró; la que volvió, se va
      for (const h of live.current.handovers) {
        if (shown.current.has(h.key)) continue;
        shown.current.add(h.key);
        const age = h.at ? Date.now() - Date.parse(h.at) : Infinity;
        if (age < 3 * 60_000 && h.from !== h.to && live.current.offices[h.from] && live.current.offices[h.to]) deliveries.current.push({ key: h.key, from: h.from, to: h.to, start: now });
      }
      deliveries.current = deliveries.current.filter((d) => now - d.start < deliveryMs(a, d));
      const dpr = dprOf();
      const px = Math.min(2.5, Math.max(0.4, a.medidas.sala[2] * f.scale * dpr));
      const waiting: boolean[] = [];
      const all = worlds.current;
      all.forEach((w, i) => {
        if (!w) return;
        // El reloj de la sala avanza (para sus pantallas), pero nadie camina
        w.t += ms;
        waiting[i] = w.status === 'waiting_approval' || w.questions > 0;
      });
      // Una sala por vez, en ronda; primero las que todavía no se dibujaron o cambiaron mucho de medida
      const stale = all.findIndex((w, i) => w && (!shots[i] || Math.abs((drawnAt[i] ?? 0) - px) > px * 0.3));
      if (all.length && (stale >= 0 || now - lastRoom >= ROOM_EVERY_MS)) {
        const i = stale >= 0 ? stale : turn++ % all.length;
        const w = all[i];
        if (w) {
          // Cada sala trae su cocina (el edificio es hondo por eso)
          setKitchen(w, true);
          if (stale >= 0) drawnAt[i] = px;
          shots[i] = renderRoom(shots[i] ?? null, w, arts.office, drawnAt[i] ?? px, { hue: live.current.offices[i]?.hue ?? null }, live.current.offices[i]?.mine ? live.current.looks : null);
          lastRoom = now;
        }
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(f.scale * dpr, 0, 0, f.scale * dpr, f.dx * dpr, f.dy * dpr);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'medium';
      drawBuilding(ctx, arts.building, arts.office, live.current.offices, shots, state.current, now, { hover: null, waiting, fronts: live.current.fronts, hoverFront: null, labels: true, deliveries: deliveries.current });
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', cancel);
    };
  }, [arts, n]);

  return (
    <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, #bfdcf7 0%, #dcebfa 55%, #eef4fb 100%)' }}>
      <canvas ref={canvasRef} role="img" aria-label="El edificio del proyecto: sus oficinas" style={{ width: '100%', height: '100%', display: 'block', touchAction: 'none' }} />
    </div>
  );
}
