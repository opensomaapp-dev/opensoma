// Copiado de panel/src/lib/office/camera.ts por scripts/copy-office.mjs: no editar acá.
/**
 * La cámara de la Oficina para equipos grandes (`docs/es/arquitectura/oficina/MAPA-GRANDE.md`, paso 1): cuando la sala entera no entra en la
 * pantalla con un tamaño en el que se lea, la cámara se acerca a un zoom fijo y **se mueve por el mapa**, como en un
 * juego de rol: sigue la acción (lo que te necesita primero), sigue al robot que tocaste o queda donde la llevaste.
 * Con un equipo chico la sala entra entera y nada cambia (`on: false`: el dibujo encaja todo, como siempre).
 *
 * No es parte del mundo (no se guarda ni la ve el motor): la crea el lienzo de la pantalla Oficina y la anota en el
 * mundo (`attachCam`) para que el dibujo, los toques y las terminales que siguen a cada robot usen la misma vista. Sin
 * React: la comparten el panel y el celular.
 */
import { bossVisible, iso, roomBounds, type View } from "./draw";
import { L, type Actor, type OfficeWorld, type Pt } from "./engine";

/** Zoom legible (píxeles de pantalla por píxel de arte): por debajo de esto, la cámara se acerca y se mueve. */
export const LEGIBLE = 1.4;
/**
 * En el celular (apaisado, unos 800 × 390) la pantalla es mucho más chica: con el zoom de la PC, hasta un equipo de 5
 * no entraría. Ahí el umbral es el tamaño con el que se ve un equipo de 12 (≈ 0,97): los chicos siguen viéndose
 * enteros, como siempre, y desde unos 20 agentes manda la cámara, que los muestra a ese mismo tamaño.
 */
export const LEGIBLE_MOVIL = 0.95;
/** El zoom más cercano. */
export const ZOOM_MAX = 3;
/** Cuánto se queda mirando algo antes de pasar a otra cosa de la misma importancia (que no salte de un lado a otro). */
const DWELL_MS = 5000;

export type CamMode = "accion" | "robot" | "mano";

export type Cam = {
  /** ¿Manda la cámara? (la sala no entra legible); si no, el dibujo encaja todo. */
  on: boolean;
  /** Centro de lo que se ve, en píxeles de arte, y zoom en píxeles de pantalla por píxel de arte. */
  cx: number;
  cy: number;
  z: number;
  /** Tamaño del lienzo en pantalla (CSS): con esto se pasa a los píxeles reales de cualquier lienzo. */
  w: number;
  h: number;
  /** Sigue la acción, sigue a un robot (`key`) o queda donde la llevaste a mano. */
  mode: CamMode;
  key: string | null;
  /** Lo que está mirando en «seguir la acción» y desde cuándo (para no saltar). */
  focus: { key: string | null; prio: number; why: string; since: number } | null;
  /** Ya se ubicó una vez (la primera, sin viajar). */
  placed: boolean;
  /** El zoom legible de esta pantalla (`LEGIBLE` en la PC, `LEGIBLE_MOVIL` en el celular). */
  legible: number;
  /**
   * Cámara libre aunque la sala entre entera (la oficina clara, que con su cocina es más honda): arranca mostrándola
   * toda y se puede acercar, alejar y mover como en un equipo grande.
   */
  free?: boolean;
};

const cams = new WeakMap<OfficeWorld, Cam>();

/** La cámara de esta oficina, si la pantalla le puso una. */
export function camOf(world: OfficeWorld): Cam | null {
  return cams.get(world) ?? null;
}

export function attachCam(world: OfficeWorld, cam: Cam | null) {
  if (cam) cams.set(world, cam);
  else cams.delete(world);
}

export function newCam(legible = LEGIBLE): Cam {
  return { on: false, cx: 0, cy: 0, z: legible, w: 1, h: 1, mode: "accion", key: null, focus: null, placed: false, legible };
}

/** El zoom con el que la sala entera entra en un lienzo de `w × h` (en pantalla). */
export function fitZoom(world: OfficeWorld, w: number, h: number): number {
  const b = roomBounds(world);
  return Math.min(w / (b.maxX - b.minX), h / (b.maxY - b.minY));
}

/** Lo que ve la cámara en un lienzo de `cw × ch` píxeles (los reales: puede ser más que en pantalla). */
export function camView(cam: Cam, cw: number, ch: number): View {
  const s = cam.z * (cw / Math.max(1, cam.w));
  return { s, ox: cw / 2 - cam.cx * s, oy: ch / 2 - cam.cy * s };
}

/** De un punto de la pantalla (CSS, relativo al lienzo) a píxeles de arte. */
export function toArt(cam: Cam, x: number, y: number): Pt {
  return { x: cam.cx + (x - cam.w / 2) / cam.z, y: cam.cy + (y - cam.h / 2) / cam.z };
}

/** Que no se vaya fuera de la sala: si la sala es más chica que la vista en un sentido, queda centrada. */
export function clampCam(cam: Cam, world: OfficeWorld) {
  const b = roomBounds(world);
  const hw = cam.w / 2 / cam.z;
  const hh = cam.h / 2 / cam.z;
  cam.cx = b.maxX - b.minX <= hw * 2 ? (b.minX + b.maxX) / 2 : Math.min(b.maxX - hw, Math.max(b.minX + hw, cam.cx));
  cam.cy = b.maxY - b.minY <= hh * 2 ? (b.minY + b.maxY) / 2 : Math.min(b.maxY - hh, Math.max(b.minY + hh, cam.cy));
}

/** El zoom permitido: desde ver la sala entera hasta `ZOOM_MAX`. */
export function zoomRange(world: OfficeWorld, cam: Cam): [number, number] {
  return [Math.min(cam.legible, fitZoom(world, cam.w, cam.h)), ZOOM_MAX];
}

/** Acerca o aleja dejando quieto el punto `x, y` de la pantalla (donde está el mouse o los dedos). */
export function zoomAt(cam: Cam, world: OfficeWorld, factor: number, x = cam.w / 2, y = cam.h / 2) {
  const [lo, hi] = zoomRange(world, cam);
  const before = toArt(cam, x, y);
  cam.z = Math.min(hi, Math.max(lo, cam.z * factor));
  const after = toArt(cam, x, y);
  cam.cx += before.x - after.x;
  cam.cy += before.y - after.y;
  clampCam(cam, world);
}

/** Mueve la cámara (en píxeles de pantalla) y deja de seguir sola. */
export function panBy(cam: Cam, world: OfficeWorld, dx: number, dy: number) {
  cam.cx -= dx / cam.z;
  cam.cy -= dy / cam.z;
  cam.mode = "mano";
  cam.key = null;
  clampCam(cam, world);
}

/** Lleva la cámara a un punto (en píxeles de arte), por ejemplo desde el minimapa. */
export function lookAt(cam: Cam, world: OfficeWorld, p: Pt) {
  cam.cx = p.x;
  cam.cy = p.y;
  cam.mode = "mano";
  cam.key = null;
  clampCam(cam, world);
}

/** Dónde mirar a un robot: el cuerpo, no los pies. */
const robotPoint = (a: Pick<Actor, "x" | "y">): Pt => {
  const p = iso(a.x, a.y);
  return { x: p.x, y: p.y - 24 };
};

/**
 * Qué mirar en «seguir la acción», de más a menos importante: quien espera tu aprobación o te consulta, quien se
 * trabó, Vos cuando entra a hacer algo, quien lleva algo a otro (un pase, una devolución) o está en el rack, y quien
 * acaba de decir algo. Devuelve el robot (o `null` para Vos) y por qué.
 */
export function interest(world: OfficeWorld): { key: string | null; prio: number; why: string; at: Pt } | null {
  const t = world.t;
  let best: { key: string | null; prio: number; why: string; at: Pt; rank: number } | null = null;
  const offer = (key: string | null, prio: number, why: string, at: Pt, rank = 0) => {
    if (!best || prio > best.prio || (prio === best.prio && rank > best.rank)) best = { key, prio, why, at, rank };
  };
  for (const a of world.actors) {
    if (a.away) continue;
    if (a.state === "door") offer(a.key, 6, L`${a.role} espera tu aprobación`, robotPoint(a));
    else if (a.asking > 0) offer(a.key, 5, L`${a.role} te consulta`, robotPoint(a));
    else if (a.state === "blocked") offer(a.key, 4, L`${a.role} se trabó`, robotPoint(a));
    else if (a.carrying && a.path.length) offer(a.key, 2, L`${a.role} lleva ${a.carrying}`, robotPoint(a), a.path.length);
    else if (a.meeting && a.state === "work") offer(a.key, 2, L`${a.role} en el rack`, robotPoint(a));
    else if (a.bubble && a.bubble.until > t) offer(a.key, 1, a.role, robotPoint(a), a.bubble.from ?? 0);
  }
  if (bossVisible(world) && world.boss.path?.length) offer(null, 3, "Vos", robotPoint(world.boss));
  if (!best) return null;
  const { key, prio, why, at } = best;
  return { key, prio, why, at };
}

/** Dónde está ahora lo que se sigue (un robot o Vos). */
function whereIs(world: OfficeWorld, key: string | null): Pt | null {
  if (key === null) return robotPoint(world.boss);
  const a = world.actors.find((x) => x.key === key && !x.away);
  return a ? robotPoint(a) : null;
}

/**
 * Un cuadro de la cámara: decide si manda (la sala no entra legible), adónde mira y viaja suave hasta ahí. `w, h` es el
 * tamaño del lienzo en pantalla.
 */
export function stepCam(cam: Cam, world: OfficeWorld, w: number, h: number, dt: number) {
  cam.w = w;
  cam.h = h;
  const fit = fitZoom(world, w, h);
  const big = fit < cam.legible * 0.95;
  const on = big || Boolean(cam.free);
  if (on !== cam.on) {
    cam.on = on;
    cam.placed = false;
    // Una sala que entra entera (cámara libre) arranca viéndose toda, y la mueve quien la mira
    cam.z = big ? cam.legible : fit;
    if (!big) cam.mode = "mano";
  }
  if (!on) return;
  const [lo, hi] = zoomRange(world, cam);
  cam.z = Math.min(hi, Math.max(lo, cam.z));

  let target: Pt | null = null;
  if (cam.mode === "robot") {
    target = whereIs(world, cam.key);
    // Se fue (una copia que terminó): vuelve a seguir la acción
    if (!target) cam.mode = "accion";
  }
  if (cam.mode === "accion") {
    const next = interest(world);
    const cur = cam.focus;
    const stale = !cur || world.t - cur.since > DWELL_MS || !whereIs(world, cur.key);
    if (next && (stale || next.prio > cur!.prio)) cam.focus = { key: next.key, prio: next.prio, why: next.why, since: world.t };
    target = cam.focus ? whereIs(world, cam.focus.key) : null;
    // Sin nada que mirar: el pizarrón y tu puerta
    if (!target) target = iso(world.room.board.x, world.room.board.y);
  }
  if (target) {
    if (!cam.placed) {
      cam.cx = target.x;
      cam.cy = target.y;
    } else {
      const k = 1 - Math.exp(-Math.max(0, dt) / 450);
      cam.cx += (target.x - cam.cx) * k;
      cam.cy += (target.y - cam.cy) * k;
    }
  }
  cam.placed = true;
  clampCam(cam, world);
}

/**
 * Lleva la cámara a un robot y la deja siguiéndolo (los atajos desde la ficha o el pizarrón). Si la cámara no manda
 * (equipo chico: se ve todo), no hace nada.
 */
export function focusOn(world: OfficeWorld, key: string) {
  const cam = camOf(world);
  if (!cam?.on) return;
  cam.mode = "robot";
  cam.key = key;
  cam.focus = null;
}

/** Un aviso al borde de la pantalla: algo importante que pasa fuera de cuadro, dónde va su flecha y hacia dónde apunta. */
export type EdgeAlert = { key: string; text: string; tone: "warn" | "bad"; x: number; y: number; angle: number };

/**
 * Los avisos al borde (`docs/es/arquitectura/oficina/MAPA-GRANDE.md`, paso 3): quien espera tu aprobación, te consulta o se trabó y quedó fuera de lo
 * que se ve. Cada uno en el borde de la pantalla (a `margin` píxeles), en la dirección del robot, con el ángulo de la
 * flecha. Sin cámara, ninguno (se ve todo).
 */
export function edgeAlerts(world: OfficeWorld, cam: Cam, margin = 34): EdgeAlert[] {
  if (!cam.on) return [];
  const out: EdgeAlert[] = [];
  const cx = cam.w / 2;
  const cy = cam.h / 2;
  for (const a of world.actors) {
    if (a.away) continue;
    const text = a.state === "door" ? L`${a.role} espera tu aprobación` : a.asking > 0 ? L`${a.role} te consulta` : a.state === "blocked" ? L`${a.role} se trabó` : null;
    if (!text) continue;
    const p = robotPoint(a);
    const sx = cx + (p.x - cam.cx) * cam.z;
    const sy = cy + (p.y - cam.cy) * cam.z;
    // Se ve (con un poco de margen para el cuerpo): no hace falta flecha
    if (sx > 10 && sx < cam.w - 10 && sy > 40 && sy < cam.h - 10) continue;
    const dx = sx - cx;
    const dy = sy - cy;
    const k = Math.min(dx ? (cx - margin) / Math.abs(dx) : Number.POSITIVE_INFINITY, dy ? (cy - margin) / Math.abs(dy) : Number.POSITIVE_INFINITY);
    out.push({ key: a.key, text, tone: a.state === "blocked" ? "bad" : "warn", x: cx + dx * k, y: cy + dy * k, angle: Math.atan2(dy, dx) });
  }
  return out;
}

/** El rectángulo de la sala que se ve (en píxeles de arte), con un margen: para no dibujar lo que queda afuera. */
export function visibleRect(cam: Cam, margin = 80) {
  const hw = cam.w / 2 / cam.z + margin;
  const hh = cam.h / 2 / cam.z + margin;
  return { minX: cam.cx - hw, maxX: cam.cx + hw, minY: cam.cy - hh, maxY: cam.cy + hh };
}
