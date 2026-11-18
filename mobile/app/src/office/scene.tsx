'use dom';

import { useEffect, useRef, useState } from 'react';
import type { DOMProps } from 'expo/dom';
import { chatDoing, setCards, setChatting, setKitchen, tick, zoneTasks, type Hit, type OfficeWorld } from './game/engine';
import { drawOffice, hitOffice, robotOf } from './game/draw';
import type { VosLook } from './game/building';
import { frameSource, loadArt, loadLightArt, pieceFit, type Art } from './game/sprites';
import type { Look } from './game/people';
import { achievements, demoStats, levelResult, statsFromObservability, type OfficeStats } from './game/stats';
import { startOffice, type OfficeSource, type RunRead } from './game/source';
import { attachCam, edgeAlerts, focusOn, LEGIBLE_MOVIL, newCam, panBy, stepCam, zoomAt, type CamMode, type EdgeAlert } from './game/camera';
import { drawMinimap, minimapPoint } from './game/minimap';
import type { Avatars, OfficeSnap } from './types';

/**
 * La escena de la Oficina en el celular: el mismo juego del panel (motor, dibujo y arte, copiados en `juego/` por
 * `scripts/copy-office.mjs`) dibujado en un lienzo. Es un componente DOM de Expo (`'use dom'`): corre en su propio
 * WebView, así el dibujo con Canvas 2D es exactamente el de la PC.
 *
 * Del lado nativo vienen la fuente (qué sesión y cómo mirarla), el consumo y con quién chateás; la lectura de la sesión
 * la hace la pantalla nativa por el puente (`read`: acá no hay red propia). Para el otro lado van, siempre en JSON: una
 * foto del mundo para las ventanas (`onSnap`), lo que se tocó (`onHit`) y los robots como imágenes (`onAvatars`).
 *
 * Con un equipo grande (`camera.ts`, umbral `LEGIBLE_MOVIL`), la cámara se acerca y se mueve como en la PC: un dedo
 * arrastra, dos dedos pellizcan para el zoom, sigue la acción o al robot tocado, y hay minimapa y avisos al borde.
 */
/** Ancho del minimapa en el celular. */
const MINI = 120;

export default function Escena({
  source,
  obs,
  chatting,
  chatSay = null,
  selected,
  blur = false,
  read,
  onSnap,
  onHit,
  onAvatars,
  onError,
  onWaiting,
  pad = { top: 56, right: 8, bottom: 8, left: 8 },
  locate = null,
  decks = null,
  vos = null,
  light = false,
  looks = null,
}: {
  /**
   * El mazo de cada rol (los ids y los nombres de sus skills y sus integraciones): con él, la carta que salta sobre un
   * robot cuando usa un poder o un objeto lleva su nombre. `null`: todavía no llegó.
   */
  decks?: Record<string, { skills: { id: string; name: string }[]; mcp: { id: string; name: string }[] }> | null;
  source: OfficeSource | null;
  /** El Vos de esta oficina cuando el proyecto está en varias PCs: el color de su traje y su cartel (los mismos que en el edificio). */
  vos?: VosLook | null;
  /** La oficina clara (de día, con personas en vez de robots) y cómo vistió la persona a cada rol. */
  light?: boolean;
  looks?: Record<string, Partial<Look>> | null;
  /** La respuesta de `/api/observability` para esta sesión (en la demo, nada: los números se inventan). */
  obs: unknown;
  /** Los roles con un chat respondiendo (van a su puesto a trabajar). */
  chatting: string[];
  /** De cada rol con un chat: lo que va haciendo para responder y, al terminar, lo que respondió (su robot lo dice). */
  chatSay?: Record<string, { doing: string | null; answer: string | null }> | null;
  /** El robot de la ficha abierta (se resalta). */
  selected: string | null;
  /** Se ve borrosa (mientras se aplica lo que elegiste en «Cómo seguir», con la pantalla de carga encima). */
  blur?: boolean;
  read: (runId: string, since: number) => Promise<RunRead>;
  onSnap: (snap: OfficeSnap) => Promise<void>;
  /** Lo que se tocó y dónde, de 0 (izquierda) a 1 (derecha): la terminal de un robot se abre del otro lado. */
  onHit: (hit: Hit | null, x: number) => Promise<void>;
  onAvatars: (avatars: Avatars) => Promise<void>;
  onError: (message: string | null) => Promise<void>;
  /** La sesión recién se lanzó y todavía no escribió su estado: la pantalla de carga lo dice. */
  onWaiting?: (waiting: boolean) => Promise<void>;
  /** Lo que tapan la barra de arriba y los bordes del teléfono (para ubicar el minimapa y los avisos). */
  pad?: { top: number; right: number; bottom: number; left: number };
  /** Ir a un robot (desde la ficha): la cámara va y lo sigue. `n` cambia en cada pedido. */
  locate?: { key: string; n: number } | null;
  dom?: DOMProps;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Lo último que llegó del lado nativo (las funciones cambian en cada render de allá)
  const live = useRef({ obs, chatting, chatSay, selected, read, onSnap, onHit, onAvatars, onError, onWaiting, pad, decks, vos, light, looks, demo: source?.kind === 'demo' });
  useEffect(() => {
    live.current = { obs, chatting, chatSay, selected, read, onSnap, onHit, onAvatars, onError, onWaiting, pad, decks, vos, light, looks, demo: source?.kind === 'demo' };
  });
  const state = useRef<{ world: OfficeWorld | null; finished: boolean; dirty: boolean }>({ world: null, finished: false, dirty: false });
  // La cámara de los equipos grandes (se anota en el mundo que se mira: la usan el dibujo y los toques)
  const camRef = useRef<ReturnType<typeof newCam> | null>(null);
  if (camRef.current == null) camRef.current = newCam(LEGIBLE_MOVIL);
  const miniRef = useRef<HTMLCanvasElement>(null);
  const [ui, setUi] = useState<{ on: boolean; mode: CamMode; who: string | null }>({ on: false, mode: 'accion', who: null });
  const [alerts, setAlerts] = useState<Pick<EdgeAlert, 'key' | 'text' | 'tone'>[]>([]);
  const alertEls = useRef(new Map<string, HTMLButtonElement>());
  // Los dedos sobre la escena: uno arrastra, dos pellizcan; un toque sin moverse es un toque
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ moved: boolean; pinch: number | null }>({ moved: false, pinch: null });
  // Ir a un robot desde la ficha
  useEffect(() => {
    const w = state.current.world;
    if (locate && w) focusOn(w, locate.key);
  }, [locate]);

  // La fuente: arranca de nuevo cada vez que cambia (otra sesión, otro modo, «Ver de nuevo»)
  const key = source ? JSON.stringify(source) : '';
  useEffect(() => {
    state.current = { world: null, finished: false, dirty: true };
    if (!source) return;
    return startOffice(
      source,
      (runId, since) => live.current.read(runId, since),
      (u) => {
        void live.current.onWaiting?.(Boolean(u.waiting));
        if (u.error) void live.current.onError(u.error);
        else if (!state.current.world && u.world) void live.current.onError(null);
        state.current = { world: u.world, finished: u.finished, dirty: true };
      },
      // Por el puente, cada 4 s (como la pantalla de la sesión): cada lectura es un pedido a la PC
      { pollMs: 4000 },
    );
    // `key` resume la fuente (el objeto llega nuevo en cada render)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    // Que el lienzo ocupe todo el WebView, sin márgenes ni rebote
    if (process.env.EXPO_DOM_HOST_OS) {
      for (const el of [document.documentElement, document.body]) Object.assign(el.style, { margin: '0', height: '100%', overflow: 'hidden', background: '#0b1220' });
    }
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const fit = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
      const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };
    let art: Art | null = null;
    let alive = true;
    // El arte del estilo elegido (si cambia el estilo, se carga el otro)
    let artLight: boolean | null = null;
    const pickArt = () => {
      const want = Boolean(live.current.light);
      if (want === artLight) return;
      artLight = want;
      void (want ? loadLightArt() : loadArt()).then((a) => {
        if (alive && artLight === want) art = a;
      });
    };
    pickArt();
    const ro = new ResizeObserver(fit);
    ro.observe(canvas);
    fit();

    let raf = 0;
    let last = performance.now();
    let sentVersion = -1;
    let sentAt = 0;
    let chatKey = '';
    let teamKey = '';
    let obsSeen: unknown = undefined;
    let attached: OfficeWorld | null = null;
    let uiKey = '';
    let alertsKey = '';
    let stats: OfficeStats | null = null;
    const said = new Map<string, string>();
    let decksSeen: unknown = undefined;
    let decksWorld: OfficeWorld | null = null;
    const frame = (now: number) => {
      const { world: w } = state.current;
      const l = live.current;
      if (w) {
        // El mazo de cada rol, para que la carta que usa un robot salga con su nombre (otra oficina: se vuelve a poner)
        if (l.decks !== decksSeen || w !== decksWorld) {
          decksSeen = l.decks;
          decksWorld = w;
          setCards(w, l.decks ?? null);
        }
        // Los chats: el agente va a su puesto mientras te responde (y vuelve a quedar libre al terminar)
        const ck = `${w.runId}|${l.chatting.join('|')}`;
        if (ck !== chatKey) {
          chatKey = ck;
          for (const r of new Set(w.actors.map((a) => a.role))) setChatting(w, r, l.chatting.includes(r), l.chatSay?.[r]?.answer ?? null);
        }
        // Lo que va haciendo cada uno para responder: lo dice desde su puesto (una vez por novedad)
        for (const [r, say] of Object.entries(l.chatSay ?? {})) {
          if (say.doing && said.get(r) !== say.doing) {
            said.set(r, say.doing);
            chatDoing(w, r, say.doing);
          }
        }
        tick(w, now - last);
        const cam = camRef.current!;
        if (attached !== w) {
          if (attached) attachCam(attached, null);
          attachCam(w, cam);
          attached = w;
        }
        // La oficina clara se puede acercar, alejar y mover siempre
        cam.free = Boolean(live.current.light);
        stepCam(cam, w, canvas.clientWidth || 1, canvas.clientHeight || 1, now - last);
        const who = cam.mode === 'robot' ? (w.actors.find((a) => a.key === cam.key)?.role ?? null) : cam.mode === 'accion' ? (cam.focus?.why ?? null) : null;
        const sig = `${cam.on}|${cam.mode}|${who}`;
        if (sig !== uiKey) {
          uiKey = sig;
          setUi({ on: cam.on, mode: cam.mode, who });
        }
        if (cam.on && miniRef.current) drawMinimap(miniRef.current, w, cam, MINI);
        // Los avisos al borde: la lista cambia poco; su lugar, en cada cuadro (sin meterse bajo la barra de arriba)
        const p = l.pad;
        const edge = edgeAlerts(w, cam).map((x) => ({ ...x, x: Math.min(cam.w - p.right - 20, Math.max(p.left + 20, x.x)), y: Math.min(cam.h - p.bottom - 20, Math.max(p.top + 20, x.y)) }));
        const asig = edge.map((x) => `${x.key}:${x.text}`).join('|');
        if (asig !== alertsKey) {
          alertsKey = asig;
          setAlerts(edge.map(({ key, text, tone }) => ({ key, text, tone })));
        }
        for (const x of edge) {
          const el = alertEls.current.get(x.key);
          if (!el) continue;
          el.style.left = `${x.x}px`;
          el.style.top = `${x.y}px`;
          el.style.setProperty('--ang', `${x.angle}rad`);
          el.style.transform = `translate(${x.x < cam.w * 0.3 ? 0 : x.x > cam.w * 0.7 ? -100 : -50}%, ${x.y < cam.h * 0.3 ? 0 : x.y > cam.h * 0.7 ? -100 : -50}%)`;
        }
        // El consumo real cambia cuando llega otra lectura; el de la demo, con lo que pasa en la oficina
        if (l.demo) stats = demoStats(w);
        else if (l.obs !== obsSeen) {
          obsSeen = l.obs;
          stats = l.obs ? statsFromObservability(l.obs as Parameters<typeof statsFromObservability>[0]) : null;
          state.current.dirty = true;
        }
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        pickArt();
        setKitchen(w, Boolean(l.light));
        drawOffice(ctx, w, canvas.width, canvas.height, { selected: l.selected, compact: false, art, stats, vos: l.demo ? null : l.vos, looks: l.looks });
        // La foto para las ventanas: si algo cambió, a lo sumo dos veces por segundo
        if ((w.version !== sentVersion || state.current.dirty) && now - sentAt > 500) {
          sentVersion = w.version;
          sentAt = now;
          state.current.dirty = false;
          void l.onSnap(snapOf(w, stats, state.current.finished));
        }
        // Los robots como imágenes, cuando hay arte y cada vez que cambia el equipo
        const tk = [...new Set(w.actors.map((a) => a.role))].join('|');
        if (art && tk !== teamKey) {
          teamKey = tk;
          void l.onAvatars(avatarsOf(w, art));
        }
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
      last = now;
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  return (
    <div style={{ position: 'absolute', inset: 0, background: '#0b1220', overflow: 'hidden', userSelect: 'none', WebkitUserSelect: 'none', WebkitTapHighlightColor: 'transparent', touchAction: ui.on ? 'none' : 'manipulation' }}>
      <canvas
        ref={canvasRef}
        role="img"
        aria-label="Oficina del equipo"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', filter: blur ? 'blur(5px) brightness(0.7)' : 'none', transition: 'filter 300ms' }}
        onPointerDown={(e) => {
          if (!camRef.current?.on) return;
          fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (fingers.current.size === 1) gesture.current = { moved: false, pinch: null };
        }}
        onPointerMove={(e) => {
          const cam = camRef.current;
          const w = state.current.world;
          const f = fingers.current.get(e.pointerId);
          if (!cam?.on || !w || !f) return;
          const r = e.currentTarget.getBoundingClientRect();
          if (fingers.current.size >= 2) {
            // Dos dedos: el zoom sigue la distancia entre ellos, alrededor del punto medio
            f.x = e.clientX;
            f.y = e.clientY;
            const [a, b] = [...fingers.current.values()];
            const d = Math.hypot(a.x - b.x, a.y - b.y);
            const g = gesture.current;
            if (g.pinch) zoomAt(cam, w, d / g.pinch, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
            g.pinch = d;
            g.moved = true;
            return;
          }
          const dx = e.clientX - f.x;
          const dy = e.clientY - f.y;
          if (!gesture.current.moved && Math.hypot(dx, dy) < 8) return;
          gesture.current.moved = true;
          panBy(cam, w, dx, dy);
          f.x = e.clientX;
          f.y = e.clientY;
        }}
        onPointerUp={(e) => {
          fingers.current.delete(e.pointerId);
          if (fingers.current.size < 2) gesture.current.pinch = null;
        }}
        onPointerCancel={(e) => {
          fingers.current.delete(e.pointerId);
          gesture.current.pinch = null;
        }}
        onClick={(e) => {
          const w = state.current.world;
          if (!w) return;
          // (El toque que llega al soltar un arrastre o un pellizco no es un toque)
          if (gesture.current.moved) {
            gesture.current.moved = false;
            return;
          }
          const c = e.currentTarget;
          const r = c.getBoundingClientRect();
          const fx = (e.clientX - r.left) / r.width;
          const hit = hitOffice(w, c.width, c.height, fx * c.width, ((e.clientY - r.top) / r.height) * c.height);
          // Tocar un robot: la cámara lo sigue
          const cam = camRef.current;
          if (cam?.on && hit?.kind === 'actor') {
            cam.mode = 'robot';
            cam.key = hit.key;
          }
          void live.current.onHit(hit, fx);
        }}
      />
      {ui.on ? (
        // El minimapa (tocalo para ir ahí) y «Seguir la acción», arriba a la derecha, debajo de la barra
        <div style={{ position: 'absolute', top: pad.top, right: pad.right, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
          <canvas
            ref={miniRef}
            aria-label="Minimapa de la oficina"
            style={{ width: MINI, display: 'block', borderRadius: 8, border: '1px solid rgba(62,230,240,0.55)', background: 'rgba(4,10,16,0.8)', boxShadow: '0 0 12px rgba(62,230,240,.25)' }}
            onClick={(e) => {
              const w = state.current.world;
              const cam = camRef.current;
              if (!w || !cam) return;
              const r = e.currentTarget.getBoundingClientRect();
              minimapPoint(w, cam, e.clientX - r.left, e.clientY - r.top, MINI);
            }}
          />
          <button
            type="button"
            onClick={() => {
              const cam = camRef.current;
              if (!cam) return;
              cam.mode = 'accion';
              cam.key = null;
              cam.focus = null;
            }}
            style={{
              maxWidth: 200,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              padding: '4px 10px',
              borderRadius: 99,
              fontSize: 12,
              fontWeight: 700,
              fontFamily: 'system-ui, sans-serif',
              color: '#d8fbff',
              border: '1px solid rgba(62,230,240,0.55)',
              background: ui.mode === 'accion' ? 'rgba(62,230,240,0.2)' : 'rgba(4,10,16,0.8)',
            }}>
            {ui.mode === 'accion' ? `◎ Siguiendo la acción${ui.who ? ` · ${ui.who}` : ''}` : ui.mode === 'robot' ? `◎ Siguiendo a ${ui.who ?? 'un robot'}` : '◎ Seguir la acción'}
          </button>
        </div>
      ) : null}
      {ui.on
        ? alerts.map((x) => (
            // Algo importante fuera de cuadro: tocándolo, la cámara va y lo sigue
            <button
              key={x.key}
              ref={(el) => {
                if (el) alertEls.current.set(x.key, el);
                else alertEls.current.delete(x.key);
              }}
              type="button"
              onClick={() => {
                const w = state.current.world;
                if (w) focusOn(w, x.key);
              }}
              style={{
                position: 'absolute',
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                whiteSpace: 'nowrap',
                padding: '4px 10px',
                borderRadius: 99,
                fontSize: 12,
                fontWeight: 700,
                fontFamily: 'system-ui, sans-serif',
                background: 'rgba(4,10,16,0.88)',
                border: `1px solid ${x.tone === 'bad' ? '#ff6b6b' : '#f6c945'}`,
                color: x.tone === 'bad' ? '#ffd9d9' : '#ffe9a8',
                boxShadow: `0 0 12px ${x.tone === 'bad' ? 'rgba(255,107,107,.4)' : 'rgba(246,201,69,.4)'}`,
              }}>
              {x.text}
              <span style={{ display: 'inline-block', transform: 'rotate(var(--ang, 0rad))' }}>➜</span>
            </button>
          ))
        : null}
    </div>
  );
}

/** La foto del mundo para las ventanas (sin lo que solo sirve para animar). */
function snapOf(w: OfficeWorld, stats: OfficeStats | null, finished: boolean): OfficeSnap {
  return {
    title: w.title,
    status: w.status,
    questions: w.questions,
    gate: w.gate,
    rack: w.rack.state,
    checks: w.checks,
    alert: w.gauge.alert,
    tasks: w.tasks,
    taskInfo: w.taskInfo,
    // El diario puede ser largo (va de lo más nuevo a lo más viejo): lo más nuevo alcanza para las ventanas
    feed: w.feed.slice(0, 300),
    // (Sin las copias en paralelo que ya terminaron y se desvanecieron)
    // (La terminal, con sus últimas líneas: el puente es lento y alcanza con lo que entra en la pantalla)
    actors: w.actors.filter((a) => !a.away).map(({ key, role, state, tool, model, task, last, asking, term, chatWork }) => ({ key, role, state, tool, model, task, last, asking, chatWork, term: (term ?? []).slice(-40) })),
    stats,
    finished,
    report: w.table.report,
    level: w.status === 'done' ? levelResult(w, stats) : null,
    achievements: achievements(w, stats),
    version: w.version,
    zones: zonesOf(w),
  };
}

/** Las zonas con sus tareas (equipos grandes), para el tablero de cada zona. */
function zonesOf(w: OfficeWorld): OfficeSnap['zones'] {
  const tasks = zoneTasks(w, true);
  return tasks ? (w.room.zones ?? []).map((z) => ({ key: z.key, label: z.label, tasks: tasks.get(z.key) ?? {} })) : null;
}

/**
 * Dibuja un cuadro de una hoja (un robot, o Vos) llenando el lienzo: recortado a lo que ocupa dentro de su celda,
 * centrado y apoyado abajo. El arte es un render (no pixel art): se achica suavizado, que si no queda dentado.
 */
function cuadroEntero(g: CanvasRenderingContext2D, art: Art, name: string, variant: number, w: number, h: number): boolean {
  const f = frameSource(art, name, { row: 1, col: 0 }, variant);
  if (!f) return false;
  let b = { x: 0, y: 0, w: f.w, h: f.h };
  try {
    const c = document.createElement('canvas');
    c.width = f.w;
    c.height = f.h;
    const m = c.getContext('2d');
    if (m) {
      m.drawImage(f.src, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
      const d = m.getImageData(0, 0, f.w, f.h).data;
      let x0 = f.w;
      let y0 = f.h;
      let x1 = -1;
      let y1 = -1;
      for (let y = 0; y < f.h; y++)
        for (let x = 0; x < f.w; x++)
          if (d[(y * f.w + x) * 4 + 3] > 40) {
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
      if (x1 >= x0) b = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
    }
  } catch {
    /* sin poder medir: la celda entera */
  }
  const s = Math.min(w / b.w, h / b.h);
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(f.src, f.x + b.x, f.y + b.y, b.w, b.h, (w - b.w * s) / 2, h - b.h * s, b.w * s, b.h * s);
  return true;
}

/** Cada robot (con su modelo y color de esta oficina) y vos, quietos y enteros, como PNG grande (se ven nítidos). */
function avatarsOf(w: OfficeWorld, art: Art): Avatars {
  const out: Avatars = {};
  const c = document.createElement('canvas');
  c.width = 112;
  c.height = 112;
  const g = c.getContext('2d');
  if (!g) return out;
  for (const role of new Set(w.actors.map((a) => a.role))) {
    const pick = robotOf(w, art, role);
    if (!pick) continue;
    g.clearRect(0, 0, c.width, c.height);
    if (cuadroEntero(g, art, pick.name, pick.variant, c.width, c.height)) out[role] = c.toDataURL('image/png');
  }
  g.clearRect(0, 0, c.width, c.height);
  // El Vos de la oficina (su hoja animada, quieto con la tablet); si no está, la pieza suelta
  if (cuadroEntero(g, art, 'vos-hoja', 0, c.width, c.height) || pieceFit(g, art, 'vos', c.width, c.height)) out.vos = c.toDataURL('image/png');
  return out;
}
