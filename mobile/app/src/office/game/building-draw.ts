// Copiado de panel/src/lib/office/building-draw.ts por scripts/copy-office.mjs: no editar acá.
/**
 * El dibujo del **edificio** (ver `building.ts`): apila las piezas hechas en Blender (planta baja, los pisos,
 * terraza), pone en cada ala **la oficina de verdad** de ese equipo (la dibuja `drawOffice`, la misma de la pantalla
 * Oficina, en un lienzo aparte que acá se pega achicado) y por delante los ascensores con quien viaja. Todo en
 * píxeles del juego, con el origen del modelo en (0, 0): quien llama ya dejó el lienzo corrido y a escala
 * (`BuildingScene.tsx`).
 */
import { deliveryPose, hueRgb, type Delivery, type VosLook, boxOutline, floorsFor, floorZ, FRONT_SIZE, frontCapacity, frontOrder, frontRoom, frontSlot, frontSpot, groundZ, officeFaces, onSidewalk, project, riderAlpha, roomPlace, slotOf, wingX, type BuildingAtlas, type BuildingFront, type BuildingOffice, type BuildingState, type Point, type Vec3 } from "./building";
import { drawOffice, roomBounds, viewFor, vosLook } from "./draw";
import type { OfficeWorld } from "./engine";
import { person, type Look } from "./people";
import type { Art } from "./sprites";

type Ctx = CanvasRenderingContext2D;

export type BuildingArt = { img: HTMLImageElement; atlas: BuildingAtlas };

let loading: Promise<BuildingArt | null> | null = null;

/** Carga el arte del edificio una sola vez (en su propio pedazo de código: solo lo baja quien ve un edificio). */
export function loadBuildingArt(): Promise<BuildingArt | null> {
  loading ??= import("./art/building-atlas-clara")
    .then(
      ({ BUILDING }) =>
        new Promise<BuildingArt | null>((resolve) => {
          const img = new Image();
          img.onload = () => resolve({ img, atlas: BUILDING });
          img.onerror = () => resolve(null);
          img.src = BUILDING.src;
        }),
    )
    .catch(() => null);
  return loading;
}

// El color de las luces del edificio: un azul que se lee sobre el blanco (se llama `CYAN` porque el edificio de antes,
// de noche, las tenía cian)
const CYAN = "47, 111, 237";
const AMBER = "246, 201, 69";

// ── El paisaje ─────────────────────────────────────────────────────────────────────────────────────────────────────────
// El edificio está en su manzana, visto desde arriba: el asfalto alrededor, la vereda de esquinas redondeadas, las
// sendas peatonales y unos canteros de césped con árboles. Todo dibujado con código, en el piso de la vereda.

function quad(ctx: Ctx, a: BuildingAtlas, x0: number, y0: number, x1: number, y1: number, z: number, color: string) {
  path(ctx, [project(a, { x: x0, y: y0, z }), project(a, { x: x1, y: y0, z }), project(a, { x: x1, y: y1, z }), project(a, { x: x0, y: y1, z })]);
  ctx.fillStyle = color;
  ctx.fill();
}

/** Una caja apoyada en `z` (un auto, un cantero): sus tres caras que se ven. */
function box(ctx: Ctx, a: BuildingAtlas, x: number, y: number, z: number, w: number, d: number, h: number, top: string, front: string, side: string) {
  const q = (dx: number, dy: number, dz: number) => project(a, { x: x + dx, y: y + dy, z: z + dz });
  path(ctx, [q(0, 0, 0), q(w, 0, 0), q(w, 0, h), q(0, 0, h)]);
  ctx.fillStyle = front;
  ctx.fill();
  path(ctx, [q(w, 0, 0), q(w, d, 0), q(w, d, h), q(w, 0, h)]);
  ctx.fillStyle = side;
  ctx.fill();
  path(ctx, [q(0, 0, h), q(w, 0, h), q(w, d, h), q(0, d, h)]);
  ctx.fillStyle = top;
  ctx.fill();
}

function tree(ctx: Ctx, a: BuildingAtlas, x: number, y: number, z: number, size: number, tone: number) {
  const p = project(a, { x, y, z });
  ctx.fillStyle = "rgba(40, 70, 50, 0.16)";
  ctx.beginPath();
  ctx.ellipse(p.x + 2 * size, p.y + 1, 9 * size, 4.5 * size, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#8a6748";
  ctx.fillRect(p.x - 1.1 * size, p.y - 9 * size, 2.2 * size, 9 * size);
  const greens = [
    ["#4f9d5a", "#69b56c", "#8acb82"],
    ["#3f8f58", "#58a868", "#7cc07c"],
    ["#5aa552", "#78bd62", "#9bd17c"],
  ][((Math.round(tone) % 3) + 3) % 3];
  for (const [dx, dy, r, c] of [
    [0, -13, 8.5, 0],
    [-4, -17, 6.5, 1],
    [4, -18, 6, 1],
    [0, -22, 5.5, 2],
  ] as const) {
    ctx.fillStyle = greens[c];
    ctx.beginPath();
    ctx.arc(p.x + dx * size, p.y + dy * size, r * size, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Un pino: tres copas en punta, una sobre otra. */
function pine(ctx: Ctx, a: BuildingAtlas, x: number, y: number, z: number, size: number) {
  const p = project(a, { x, y, z });
  ctx.fillStyle = "rgba(40, 70, 50, 0.18)";
  ctx.beginPath();
  ctx.ellipse(p.x + 1.5 * size, p.y + 1, 7 * size, 3.5 * size, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#7a5a40";
  ctx.fillRect(p.x - size, p.y - 5 * size, 2 * size, 5 * size);
  [
    [7.5, 4, 13, "#3f8a3a"],
    [6, 9, 18, "#4a9a42"],
    [4.5, 14, 23, "#5aa94e"],
  ].forEach(([half, base, tip, color]) => {
    ctx.fillStyle = color as string;
    ctx.beginPath();
    ctx.moveTo(p.x - (half as number) * size, p.y - (base as number) * size);
    ctx.lineTo(p.x + (half as number) * size, p.y - (base as number) * size);
    ctx.lineTo(p.x, p.y - (tip as number) * size);
    ctx.closePath();
    ctx.fill();
  });
}

/** Un rectángulo del piso con las esquinas redondeadas (en el modelo), ya proyectado. */
function roundedBlock(a: BuildingAtlas, x0: number, y0: number, x1: number, y1: number, r: number, z: number): Point[] {
  const pts: Point[] = [];
  const corner = (cx: number, cy: number, from: number) => {
    for (let k = 0; k <= 8; k++) {
      const ang = from + (k / 8) * (Math.PI / 2);
      pts.push(project(a, { x: cx + Math.cos(ang) * r, y: cy + Math.sin(ang) * r, z }));
    }
  };
  corner(x1 - r, y1 - r, 0);
  corner(x0 + r, y1 - r, Math.PI / 2);
  corner(x0 + r, y0 + r, Math.PI);
  corner(x1 - r, y0 + r, Math.PI * 1.5);
  return pts;
}

/**
 * La manzana del edificio (va antes que el edificio: lo que queda detrás, lo tapa): el asfalto alrededor, la vereda con
 * las esquinas redondeadas y su cordón, las sendas peatonales, unos canteros de césped con árboles en las esquinas y
 * una isla verde con pinos adelante. Chico a propósito: el edificio es lo que se mira.
 */
function drawLandscape(ctx: Ctx, a: BuildingAtlas, t: number) {
  const m = a.medidas;
  const z = groundZ(a);
  const F = 400;
  // El asfalto, hasta donde alcanza la vista
  quad(ctx, a, -F, -F, F, F, z, "#9b9895");
  // La manzana: el cordón y la vereda
  const [x0, x1] = [-m.ancho / 2 - 7, m.ancho / 2 + 7];
  const [y0, y1] = [-m.fondo / 2 - 14.5, m.fondo / 2 + 6];
  path(ctx, roundedBlock(a, x0 - 0.5, y0 - 0.5, x1 + 0.5, y1 + 0.5, 5, z));
  ctx.fillStyle = "#ece9e1";
  ctx.fill();
  path(ctx, roundedBlock(a, x0, y0, x1, y1, 4.5, z));
  ctx.fillStyle = "#d3d0c7";
  ctx.fill();
  // Las sendas peatonales: una en cada calle, cerca de las esquinas
  const stripes = (cx: number, cy: number, alongX: boolean) => {
    for (let k = -3; k <= 3; k++) {
      if (alongX) quad(ctx, a, cx + k * 1.3 - 0.4, cy - 2.6, cx + k * 1.3 + 0.4, cy + 2.6, z, "#f1efea");
      else quad(ctx, a, cx - 2.6, cy + k * 1.3 - 0.4, cx + 2.6, cy + k * 1.3 + 0.4, z, "#f1efea");
    }
  };
  stripes(x1 - 8, y0 - 4.2, true);
  stripes(x0 + 8, y1 + 4.2, true);
  stripes(x0 - 4.2, y0 + 8, false);
  stripes(x1 + 4.2, y1 - 8, false);
  // Un auto que pasa por la calle del frente, cada tanto
  const u = ((t / 14000) % 1) * 2 - 1;
  const cx = u * 75;
  box(ctx, a, cx, y0 - 5.2, z, 2.3, 1.15, 0.5, "#f4f6fb", "#d5dbe6", "#c2cad8");
  box(ctx, a, cx + 0.45, y0 - 5.08, z + 0.5, 1.2, 0.9, 0.4, "#e8eefa", "#9fc0ee", "#86abdf");
  // Los canteros de césped (con su borde), en las esquinas de la manzana y a los costados de la entrada
  const lawn = (lx0: number, ly0: number, lx1: number, ly1: number) => {
    quad(ctx, a, lx0 - 0.25, ly0 - 0.25, lx1 + 0.25, ly1 + 0.25, z, "#e6e3da");
    quad(ctx, a, lx0, ly0, lx1, ly1, z, "#5aa63c");
    quad(ctx, a, lx0, ly0, lx1, (ly0 + ly1) / 2, z, "rgba(255, 255, 255, 0.06)");
  };
  const lawns: [number, number, number, number][] = [
    [x0 + 1.2, y1 - 4.6, x0 + 6.2, y1 - 1.2],
    [x1 - 6.2, y1 - 4.6, x1 - 1.2, y1 - 1.2],
    [x0 + 1.2, m.fondo / 2 - 6, x0 + 4.4, m.fondo / 2 - 1],
    [x1 - 5.4, -m.fondo / 2 - 12.8, x1 - 1.2, -m.fondo / 2 - 8.6],
  ];
  // (los de atrás primero: el edificio tapa lo que le queda detrás)
  for (const l of lawns) lawn(...l);
  for (const [lx0, ly0, lx1, ly1] of [...lawns].sort((p, q) => q[3] - q[2] - (p[3] - p[2]))) {
    tree(ctx, a, lx0 + (lx1 - lx0) * 0.3, ly0 + (ly1 - ly0) * 0.62, z, 1.05, Math.round(lx0 + ly0));
    tree(ctx, a, lx0 + (lx1 - lx0) * 0.72, ly0 + (ly1 - ly0) * 0.38, z, 0.95, Math.round(lx1 + ly1));
  }
  // La isla verde de adelante, del otro lado de la calle, con sus pinos
  const iy = y0 - 11.5;
  path(ctx, roundedBlock(a, -9, iy - 5, 9, iy + 1.6, 3, z));
  ctx.fillStyle = "#e6e3da";
  ctx.fill();
  path(ctx, roundedBlock(a, -8.6, iy - 4.6, 8.6, iy + 1.2, 2.7, z));
  ctx.fillStyle = "#5aa63c";
  ctx.fill();
  for (const [px, py, size] of [
    [-5.5, iy - 0.6, 1.7],
    [-2.6, iy - 2.6, 1.5],
    [3.2, iy - 0.4, 1.6],
    [5.6, iy - 2.8, 1.8],
  ])
    pine(ctx, a, px, py, z, size);
}

/** La sala de una oficina ya dibujada: su lienzo, dónde quedó la baldosa (0, 0) y con cuántos píxeles por píxel del juego. */
export type RoomShot = { canvas: HTMLCanvasElement; ox: number; oy: number; s: number; gx: number; gy: number };

/**
 * Dibuja la oficina de `world` en su lienzo aparte, con unos `px` píxeles por cada píxel del juego (lo justo para
 * que, pegada en su ala, se vea nítida). Es la sala entera, con sus paredes, sus puestos y su equipo, sin fondo.
 */
export function renderRoom(shot: RoomShot | null, world: OfficeWorld, art: Art | null, px: number, vos: VosLook | null = null, looks: Record<string, Partial<Look> | null | undefined> | null = null): RoomShot {
  const b = roomBounds(world);
  const cw = Math.max(8, Math.ceil((b.maxX - b.minX) * px));
  const ch = Math.max(8, Math.ceil((b.maxY - b.minY) * px));
  const canvas = shot?.canvas ?? document.createElement("canvas");
  if (canvas.width !== cw || canvas.height !== ch) {
    canvas.width = cw;
    canvas.height = ch;
  }
  const ctx = canvas.getContext("2d");
  const out: RoomShot = { canvas, ox: 0, oy: 0, s: px, gx: world.room.gx, gy: world.room.gy };
  if (!ctx) return out;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cw, ch);
  drawOffice(ctx, world, cw, ch, { art, compact: true, bare: true, vos, looks });
  const v = viewFor(world, cw, ch);
  return { ...out, ox: v.ox, oy: v.oy, s: v.s };
}

function piece(ctx: Ctx, b: BuildingArt, name: keyof BuildingAtlas["piezas"], at: Vec3) {
  const r = b.atlas.piezas[name];
  const p = project(b.atlas, at);
  const k = b.atlas.escala;
  ctx.drawImage(b.img, r.x, r.y, r.w, r.h, p.x - r.ox, p.y - r.oy, r.w / k, r.h / k);
}

function path(ctx: Ctx, pts: Point[]) {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
}

/** Un dibujo de la hoja de Vos, achicado, con el centro de su base en `p`. */
function sprite(ctx: Ctx, art: Art, f: { row: number; col: number; flip: boolean }, p: Point, scale: number, suit: number | null = null) {
  // Vos es una persona de saco (del color de su oficina), como en su sala
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(scale, scale);
  // (acá se pide 1 quieto, 2 caminando de frente, 3 de espaldas y 4 llevando algo; en la hoja de una persona son la 1,
  // la 3, la 4 y la 5: la 2 es sentada frente al escritorio)
  const row = f.row === 2 ? 3 : f.row === 3 ? 4 : f.row === 4 ? 5 : 1;
  const ok = person(ctx, art, vosLook(suit), { ...f, row }, 0, 0);
  ctx.restore();
  return ok;
}

function shadow(ctx: Ctx, p: Point, w: number) {
  ctx.fillStyle = "rgba(40, 60, 100, 0.16)";
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, w, w / 2, 0, 0, Math.PI * 2);
  ctx.fill();
}

function tag(ctx: Ctx, text: string, p: Point, color: string) {
  ctx.font = "600 6px ui-sans-serif, system-ui, sans-serif";
  const w = ctx.measureText(text).width + 7;
  ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.roundRect(p.x - w / 2, p.y - 9.5, w, 9.5, 2.5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#1f2a44";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, p.x, p.y - 4.5);
}

/**
 * Un tramo de piso entre dos X: el mismo vidrio con baldosas que el de la Oficina (`drawFloor` en `draw.ts`),
 * siguiendo su cuadrícula. Es el piso del hall, y el de un ala que todavía no tiene oficina.
 */
function tiledFloor(ctx: Ctx, a: BuildingAtlas, floor: number, x0: number, x1: number) {
  const m = a.medidas;
  const tile = m.sala[2];
  const z = floorZ(a, floor) + m.losa + 0.02;
  const y0 = -m.fondo / 2 + 0.08;
  const y1 = m.fondo / 2 - 0.12;
  const q = (x: number, y: number) => project(a, { x, y, z });
  const back = q(x0, y1);
  const front = q(x1, y0);
  const glass = ctx.createLinearGradient(back.x, back.y, front.x, front.y);
  // (las baldosas claras de la oficina: `L_FLOOR` en `draw.ts`)
  glass.addColorStop(0, "#eef2f8");
  glass.addColorStop(1, "#dfe6f0");
  path(ctx, [q(x0, y0), q(x1, y0), q(x1, y1), q(x0, y1)]);
  ctx.fillStyle = glass;
  ctx.fill();
  ctx.lineWidth = 0.6 * tile;
  const line = (p: Point, r: Point, strong: boolean) => {
    ctx.strokeStyle = strong ? "rgba(120, 140, 172, 0.30)" : "rgba(120, 140, 172, 0.16)";
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(r.x, r.y);
    ctx.stroke();
  };
  // Una línea por baldosa; una de cada cuatro, un poco más marcada
  for (let k = 1; x0 + k * tile < x1; k++) line(q(x0 + k * tile, y0), q(x0 + k * tile, y1), k % 4 === 0);
  for (let k = 1; m.fondo / 2 - k * tile > y0; k++) line(q(x0, m.fondo / 2 - k * tile), q(x1, m.fondo / 2 - k * tile), k % 4 === 0);
}

/**
 * La puerta de una cabina, en su cara del fondo (la que da al edificio; se ve a través del vidrio): dos hojas que se
 * corren hacia los costados, como la puerta de la Oficina (`DOOR_LEAVES` en `draw.ts`), y detrás la luz del piso.
 */
function cabinDoor(ctx: Ctx, a: BuildingAtlas, c: BuildingState["cabins"][number]) {
  const [cw, cd, ch] = a.medidas.cabina;
  const w = cw / 2 - 0.1;
  const z0 = c.z + 0.12;
  const z1 = c.z + ch - 0.08;
  const y = c.y + cd / 2 - 0.06;
  const q = (dx: number, z: number) => project(a, { x: c.x + dx, y, z });
  const quad = (x0: number, x1: number) => [q(x0, z0), q(x1, z0), q(x1, z1), q(x0, z1)];
  const open = Math.max(0, Math.min(1, c.door));
  // El vano: la luz del piso que se ve cuando las hojas se corren
  if (open > 0.02) {
    const gap = w * open;
    const top = q(0, z1);
    const bottom = q(0, z0);
    const light = ctx.createLinearGradient(0, top.y, 0, bottom.y);
    light.addColorStop(0, `rgba(255, 255, 255, ${0.85 * open})`);
    light.addColorStop(1, `rgba(${CYAN}, ${0.45 * open})`);
    path(ctx, quad(-gap, gap));
    ctx.fillStyle = light;
    ctx.shadowColor = `rgba(${CYAN}, 0.9)`;
    ctx.shadowBlur = 6 * open;
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  // Las dos hojas: cada una se corre hacia su costado y se va angostando contra el marco
  for (const side of [-1, 1]) {
    const inner = side * w * open;
    const outer = side * w;
    if (Math.abs(outer - inner) < 0.02) continue;
    path(ctx, quad(Math.min(inner, outer), Math.max(inner, outer)));
    ctx.fillStyle = "#cfd8e6";
    ctx.fill();
    ctx.strokeStyle = "rgba(120, 136, 164, 0.9)";
    ctx.lineWidth = 0.5;
    ctx.stroke();
    // El filo de luz de cada hoja, donde se encuentran
    const e0 = q(inner, z0 + 0.1);
    const e1 = q(inner, z1 - 0.1);
    ctx.strokeStyle = `rgba(${CYAN}, ${0.55 + 0.4 * open})`;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(e0.x, e0.y);
    ctx.lineTo(e1.x, e1.y);
    ctx.stroke();
    // Una ventanita en cada hoja
    const mid = (inner + outer) / 2;
    const half = Math.abs(outer - inner) * 0.22;
    if (half > 0.03) {
      const zc = c.z + ch * 0.62;
      path(ctx, [q(mid - half, zc - 0.22), q(mid + half, zc - 0.22), q(mid + half, zc + 0.22), q(mid - half, zc + 0.22)]);
      ctx.fillStyle = "rgba(150, 196, 246, 0.95)";
      ctx.fill();
    }
  }
}

/** De qué color es el cubo de un frente según cómo está: la cara de arriba, la de la izquierda y la de la derecha. */
const FRONT_COLORS: Record<BuildingFront["state"], [string, string, string, string]> = {
  ready: ["#7ff4fb", "#22a9c4", "#167f98", CYAN],
  blocked: ["#39446a", "#262e4c", "#1c2340", "120, 140, 190"],
  doing: ["#ffe08a", "#e0a428", "#b17f17", AMBER],
  done: ["#8df0b6", "#2fae6c", "#208352", "63, 210, 138"],
};

/**
 * Los frentes del tablero del proyecto, en la playa de los frentes (la tarima de la vereda, con un lugar marcado para
 * cada uno): un cubo por frente. Encendido y con un haz hacia arriba el que se puede empezar, apagado el que espera a
 * otro, ámbar y con su lugar latiendo el que tiene una oficina, y verde con su tilde el terminado.
 */
/**
 * Los cubos de los frentes. `picked`: el que alguien fue a buscar (su id): mientras lo va a buscar late, y cuando se lo
 * lleva ya no está en la vereda. `afterRow`: se llama al terminar cada fila (la de atrás primero), para dibujar entre
 * una y otra a quien camina por ahí.
 */
function drawFronts(ctx: Ctx, a: BuildingAtlas, fronts: BuildingFront[], hover: number | null, t: number, picked: { id: string; gone: boolean } | null = null, afterRow: (y: number) => void = () => {}) {
  const shown = Math.min(fronts.length, frontRoom(a));
  const h = FRONT_SIZE / 2;
  // Si no entran de a uno van apilados; se dibujan de atrás para adelante y cada pila de abajo para arriba
  let lastY: number | null = null;
  for (const i of frontOrder(a, shown)) {
    const f = fronts[i];
    const at = frontSpot(a, i, shown);
    // Si tiene otro encima: no flota, ni proyecta su haz, ni se le ve la cara de arriba
    const onTop = i < frontCapacity(a);
    const onDeck = frontSlot(a, i, shown).level === 0;
    // Cambia la fila: lo que camina entre las dos va acá
    if (lastY !== null && lastY !== at.y) afterRow(at.y);
    lastY = at.y;
    const wanted = picked?.id === f.id;
    if (wanted && picked?.gone) continue;
    // El que se puede empezar flota apenas; el que se señala (o el que van a buscar), sube un poco más
    const lift = (hover === i ? 0.22 : 0) + (wanted ? 0.16 + 0.1 * Math.sin(t / 160) : 0) + (f.state === "ready" && onTop ? 0.06 + 0.05 * Math.sin(t / 520 + i) : 0);
    const q = (dx: number, dy: number, dz: number) => project(a, { x: at.x + dx, y: at.y + dy, z: at.z + dz + lift });
    const [top, left, right, glow] = FRONT_COLORS[f.state];
    if (onDeck) shadow(ctx, project(a, at), 6);
    // El que está en curso: su lugar de la playa late
    if (f.state === "doing" && onDeck) {
      const g = FRONT_SIZE / 2 + 0.07 + 0.05 * Math.sin(t / 300 + i);
      path(ctx, [project(a, { x: at.x - g, y: at.y - g, z: at.z }), project(a, { x: at.x + g, y: at.y - g, z: at.z }), project(a, { x: at.x + g, y: at.y + g, z: at.z }), project(a, { x: at.x - g, y: at.y + g, z: at.z })]);
      ctx.strokeStyle = `rgba(${glow}, ${0.55 + 0.35 * Math.sin(t / 300 + i)})`;
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }
    if (f.state !== "blocked") {
      ctx.shadowColor = `rgba(${glow}, 0.9)`;
      ctx.shadowBlur = hover === i ? 9 : f.state === "ready" ? 5 : 3;
    }
    // Cada frente es un **tótem de señalización** (como los del lobby de un edificio moderno): un pie blanco y fino con
    // una pantalla del color de cómo está, que mira hacia el frente (−Y), y una tira de luz arriba. Antes era una
    // carpeta parada (y antes, un cubo)
    const [tw, td, th] = [h * 0.62, h * 0.3, FRONT_SIZE * 0.98];
    const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, front: string, side: string, cap: string) => {
      path(ctx, [q(x0, y0, z0), q(x1, y0, z0), q(x1, y0, z1), q(x0, y0, z1)]);
      ctx.fillStyle = front;
      ctx.fill();
      path(ctx, [q(x1, y0, z0), q(x1, y1, z0), q(x1, y1, z1), q(x1, y0, z1)]);
      ctx.fillStyle = side;
      ctx.fill();
      path(ctx, [q(x0, y0, z1), q(x1, y0, z1), q(x1, y1, z1), q(x0, y1, z1)]);
      ctx.fillStyle = cap;
      ctx.fill();
    };
    // (la base, un poco más ancha, y el cuerpo)
    box(-tw * 1.15, tw * 1.15, -td * 1.4, td * 1.4, 0, th * 0.06, "#cfd6e2", "#b9c2d2", "#e4e9f1");
    ctx.shadowBlur = 0;
    box(-tw, tw, -td, td, th * 0.06, th, "#f5f7fb", "#dbe1ec", "#ffffff");
    // La pantalla, en la cara de adelante, con un brillo de vidrio
    const sx0 = -tw * 0.8;
    const sx1 = tw * 0.8;
    const sz0 = th * 0.3;
    const sz1 = th * 0.9;
    const scr = (x0: number, x1: number, z0: number, z1: number) => [q(x0, -td - 0.01, z0), q(x1, -td - 0.01, z0), q(x1, -td - 0.01, z1), q(x0, -td - 0.01, z1)];
    const lit = f.state === "blocked" ? 0 : f.state === "ready" ? 0.8 + 0.2 * Math.sin(t / 420 + i) : 1;
    if (f.state !== "blocked" && onTop) {
      ctx.shadowColor = `rgba(${glow}, ${0.8 * lit})`;
      ctx.shadowBlur = hover === i ? 10 : 5;
    }
    path(ctx, scr(sx0, sx1, sz0, sz1));
    ctx.fillStyle = f.state === "blocked" ? "#2a3247" : left;
    ctx.fill();
    ctx.shadowBlur = 0;
    const shine = ctx.createLinearGradient(q(sx0, -td, sz1).x, q(sx0, -td, sz1).y, q(sx1, -td, sz0).x, q(sx1, -td, sz0).y);
    shine.addColorStop(0, `rgba(255, 255, 255, ${0.28 * (f.state === "blocked" ? 0.4 : 1)})`);
    shine.addColorStop(0.45, "rgba(255, 255, 255, 0.04)");
    shine.addColorStop(1, "rgba(255, 255, 255, 0)");
    path(ctx, scr(sx0, sx1, sz0, sz1));
    ctx.fillStyle = shine;
    ctx.fill();
    ctx.strokeStyle = "rgba(28, 40, 72, 0.35)";
    ctx.lineWidth = 0.35;
    ctx.stroke();
    // Lo que muestra la pantalla: dos renglones (el título), y según cómo está, su avance
    if (f.state !== "blocked") {
      for (const [z, w] of [[0.8, 0.9], [0.7, 0.55]] as const) {
        path(ctx, scr(sx0 + tw * 0.15, sx0 + tw * 0.15 + (sx1 - sx0 - tw * 0.3) * w, th * z - th * 0.025, th * z + th * 0.025));
        ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
        ctx.fill();
      }
    }
    if (f.state === "doing") {
      // (la barra de avance, que se mueve)
      path(ctx, scr(sx0 + tw * 0.15, sx1 - tw * 0.15, th * 0.4, th * 0.46));
      ctx.fillStyle = "rgba(255, 255, 255, 0.3)";
      ctx.fill();
      const k = 0.25 + 0.65 * ((t / 2600 + i * 0.37) % 1);
      path(ctx, scr(sx0 + tw * 0.15, sx0 + tw * 0.15 + (sx1 - sx0 - tw * 0.3) * k, th * 0.4, th * 0.46));
      ctx.fillStyle = "#ffffff";
      ctx.fill();
    }
    // La tira de luz de arriba, del color de cómo está
    if (f.state !== "blocked") {
      path(ctx, [q(-tw, -td - 0.01, th * 0.95), q(tw, -td - 0.01, th * 0.95), q(tw, -td - 0.01, th), q(-tw, -td - 0.01, th)]);
      ctx.fillStyle = `rgba(${glow}, ${0.5 + 0.5 * lit})`;
      ctx.fill();
    }
    void top;
    void right;
    if (f.state === "ready" && onTop) {
      // El que se puede empezar proyecta un haz hacia arriba: se lo ve de lejos
      const foot = q(0, 0, FRONT_SIZE);
      const head = q(0, 0, FRONT_SIZE + 1.0 + 0.15 * Math.sin(t / 700 + i));
      const beam = ctx.createLinearGradient(0, foot.y, 0, head.y);
      beam.addColorStop(0, `rgba(${glow}, 0.5)`);
      beam.addColorStop(1, `rgba(${glow}, 0)`);
      ctx.fillStyle = beam;
      ctx.fillRect(foot.x - 2.2, head.y, 4.4, foot.y - head.y);
    } else if (f.state === "done" && onTop) {
      // El terminado lleva su tilde en la cara de arriba
      const tick = [q(-tw * 0.3, -td - 0.02, th * 0.5), q(-tw * 0.05, -td - 0.02, th * 0.4), q(tw * 0.4, -td - 0.02, th * 0.62)];
      ctx.beginPath();
      ctx.moveTo(tick[0].x, tick[0].y);
      ctx.lineTo(tick[1].x, tick[1].y);
      ctx.lineTo(tick[2].x, tick[2].y);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }
    if (hover === i || wanted) {
      path(ctx, [q(-tw, -td, th), q(-tw, td, th), q(tw, td, th), q(tw, td, th * 0.06), q(tw, -td, th * 0.06), q(-tw, -td, th * 0.06)]);
      ctx.strokeStyle = "#2f6fed";
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }
  }
  afterRow(Number.NEGATIVE_INFINITY);
  // Los que no entraron ni apilados
  if (fronts.length > shown) tag(ctx, `+${fronts.length - shown}`, project(a, { ...frontSpot(a, frontCapacity(a) - 1), z: groundZ(a) + FRONT_SIZE * 3 + 1.2 }), `rgba(${CYAN}, 0.8)`);
}

/** Lo que alguien lleva en alto (el frente que fue a buscar, lo que le entrega a otra oficina): una carpeta ámbar; su base está en `p` (en pantalla). */
function carriedFolder(ctx: Ctx, a: BuildingAtlas, p: Point, t: number) {
  void a;
  const bob = Math.sin(t / 180) * 0.5;
  const [w, h] = [6.4, 4.6];
  ctx.save();
  ctx.translate(p.x, p.y + bob);
  ctx.lineWidth = 0.35;
  ctx.strokeStyle = "rgba(28, 40, 72, 0.5)";
  ctx.fillStyle = "#c98f1c";
  ctx.beginPath();
  ctx.moveTo(-w / 2, 0);
  ctx.lineTo(-w / 2, -h - 1.1);
  ctx.lineTo(-w / 2 + w * 0.4, -h - 1.1);
  ctx.lineTo(-w / 2 + w * 0.5, -h - 0.1);
  ctx.lineTo(w / 2, -h - 0.1);
  ctx.lineTo(w / 2, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(-w / 2 + 0.8, -h + 0.3, w - 1.6, h - 1);
  ctx.fillStyle = "#f2b53a";
  ctx.fillRect(-w / 2, -h + 1.3, w, h - 1.3);
  ctx.strokeRect(-w / 2, -h + 1.3, w, h - 1.3);
  ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
  ctx.fillRect(-w / 2 + 0.9, -h + 2.3, w * 0.45, 0.8);
  ctx.restore();
}

export type BuildingView = {
  /** La oficina bajo el puntero (su número), o null. */
  hover: number | null;
  /** Qué oficinas esperan a una persona (laten en ámbar). */
  waiting: boolean[];
  /** Los frentes del tablero del proyecto (los cubos de la planta baja) y cuál está bajo el puntero. */
  fronts?: BuildingFront[];
  hoverFront?: number | null;
  /** Escribir el nombre de cada oficina sobre su ala (el celular: ahí no hay puntero para pasar por encima). */
  labels?: boolean;
  /** Las entregas entre oficinas en curso: alguien le lleva a otra oficina lo que le pidió (`deliveryPose`). */
  deliveries?: Delivery[];
};

/**
 * Dibuja el edificio entero. `t`: milisegundos (para las animaciones); `rooms`: la oficina de cada ala ya dibujada
 * (`renderRoom`), o null si no hay; `art`: el arte de la Oficina (para quien viaja en el ascensor).
 */
export function drawBuilding(ctx: Ctx, b: BuildingArt, art: Art | null, offices: BuildingOffice[], rooms: (RoomShot | null)[], state: BuildingState, t: number, view: BuildingView) {
  const a = b.atlas;
  const m = a.medidas;
  const n = offices.length;
  const floors = floorsFor(n);
  // Si se sabe cuál es la oficina de esta PC, su ala va iluminada y las demás, más oscuras
  const anyMine = offices.some((o) => o.mine);
  // Las personas, un poco más grandes que en su sala (es lo que se mira) y del mismo tamaño caminando que viajando
  const small = m.sala[2] * 1.2;
  // El parque y las calles, alrededor; después, el edificio
  drawLandscape(ctx, a, t);
  piece(ctx, b, "base", { x: 0, y: 0, z: 0 });

  // Quien fue a buscar el cubo de un frente (un mandado): lo lleva en alto desde que lo levanta
  const job = state.errand ?? null;
  // A qué altura de la persona va el cubo que lleva (píxeles del juego sobre sus pies)
  const overHead = 36 * small;
  // Cada oficina, con su color: el traje de su Vos y su cartel (sin color, el azul y el ámbar de siempre)
  const suitOf = (i: number) => offices[i]?.hue ?? null;
  const colorOf = (i: number, alpha: number) => `rgba(${suitOf(i) === null ? AMBER : hueRgb(suitOf(i)!)}, ${alpha})`;
  const drawPerson = (i: number) => {
    const p = state.people[i];
    if (!art || !p) return;
    const at = project(a, p.pos);
    shadow(ctx, at, 6 * small);
    const row = p.walking ? (p.back ? 3 : 2) : 1;
    const col = p.walking ? Math.floor(t / 140) % 4 : Math.floor(t / 500) % 4;
    const flip = p.walking ? (p.back ? !p.flip : p.flip) : false;
    // (solo el traje, del color de su oficina: girar todos los tonos de una persona le deja la piel verde)
    sprite(ctx, art, { row, col, flip }, at, small, suitOf(i));
    if (job?.office === i && job.carrying && !job.done) carriedFolder(ctx, a, { x: at.x, y: at.y - overHead }, t);
  };

  // La vereda: los cubos de los frentes y, entre sus filas, quien salió a buscar uno
  const walkers = state.people.map((_, i) => i).filter((i) => onSidewalk(state, i));
  const drawn = new Set<number>();
  const walkersBehind = (y: number) => {
    for (const i of walkers) {
      if (drawn.has(i) || state.people[i].pos.y <= y) continue;
      drawn.add(i);
      drawPerson(i);
      if (offices[i]) tag(ctx, offices[i].person, project(a, { ...state.people[i].pos, z: state.people[i].pos.z + 2.6 }), colorOf(i, 0.9));
    }
  };
  if (view.fronts?.length) drawFronts(ctx, a, view.fronts, view.hoverFront ?? null, t, job && !job.done ? { id: job.front, gone: job.carrying } : null, walkersBehind);
  walkersBehind(Number.NEGATIVE_INFINITY);

  const pulse = 0.5 + 0.5 * Math.sin(t / 380);
  for (let floor = 0; floor < floors; floor++) {
    piece(ctx, b, "piso", { x: 0, y: 0, z: floorZ(a, floor) });
    tiledFloor(ctx, a, floor, -m.hall / 2, m.hall / 2);
    // Las dos alas: primero la de la izquierda (queda detrás), después la de la derecha
    for (const wing of [0, 1] as const) {
      const k = floor * 2 + wing;
      const office = offices[k];
      if (!office) {
        // Un ala sin oficina: su piso vacío, a oscuras
        const [x0, x1] = wingX(a, wing);
        tiledFloor(ctx, a, floor, x0 + 0.1, x1 - 0.1);
        continue;
      }
      const room = rooms[k];
      if (room && !office.offline) {
        const place = roomPlace(a, k, room.gx, room.gy);
        const s = place.scale / room.s;
        ctx.drawImage(room.canvas, place.at.x - room.ox * s, place.at.y - room.oy * s, room.canvas.width * s, room.canvas.height * s);
      }
    }
    // Quien cruza el hall entre el ascensor y su sala
    state.people.forEach((p, i) => {
      if (slotOf(i).floor === floor && (p.stage === "entering" || p.stage === "leaving" || p.stage === "calling")) drawPerson(i);
    });
    // El vidrio de cada ala, y cómo está
    for (const wing of [0, 1] as const) {
      const k = floor * 2 + wing;
      const office = offices[k];
      const off = !office || Boolean(office.offline);
      const hover = view.hover === k;
      const waiting = Boolean(view.waiting[k]) && !off;
      const dim = anyMine && !office?.mine;
      for (const f of officeFaces(a, k)) {
        path(ctx, f);
        // Sin oficina o sin conexión, a oscuras; la de otra PC, apagada (se aclara al pasar por ella); la de esta, con su luz
        // Sin oficina o sin conexión, un vidrio esmerilado. La de otra PC, en penumbra (un velo azulado que le baja la
        // luz; se aclara al pasar por ella). La de esta PC, con la luz prendida: un tono cálido
        ctx.fillStyle = !office ? "rgba(214, 224, 238, 0.45)" : off ? "rgba(196, 206, 222, 0.86)" : dim ? `rgba(52, 70, 110, ${hover ? 0.06 : 0.24})` : office?.mine ? `rgba(255, 226, 150, ${hover ? 0.2 : 0.16})` : `rgba(${CYAN}, ${hover ? 0.1 : 0.02})`;
        ctx.fill();
        if (off || !office) continue;
        if (waiting) {
          ctx.strokeStyle = `rgba(${AMBER}, ${0.35 + 0.6 * pulse})`;
          ctx.lineWidth = 1.2;
          ctx.stroke();
        } else if (office.mine) {
          // (el marco, del mismo tono de luz, con su resplandor)
          ctx.strokeStyle = `rgba(245, 176, 50, ${hover ? 1 : 0.9})`;
          ctx.lineWidth = 1.6;
          ctx.shadowColor = "rgba(255, 200, 90, 0.95)";
          ctx.shadowBlur = 9;
          ctx.stroke();
          ctx.shadowBlur = 0;
        } else if (hover) {
          ctx.strokeStyle = `rgba(${CYAN}, 0.95)`;
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
      }
    }
  }
  piece(ctx, b, "techo", { x: 0, y: 0, z: floorZ(a, floors) });

  // Los ascensores, por delante de todo: la cabina, quien viaja, y su vidrio
  const [cw, cd, ch] = m.cabina;
  state.cabins.forEach((c, ci) => {
    const base = { x: c.x, y: c.y, z: c.z };
    // La luz que recorre el hueco, de la planta baja a la terraza
    const foot = project(a, { x: c.x, y: -m.fondo / 2 - 0.12, z: groundZ(a) });
    const head = project(a, { x: c.x, y: -m.fondo / 2 - 0.12, z: floorZ(a, floors) });
    const g = ctx.createLinearGradient(0, head.y, 0, foot.y);
    const run = (t / 1800 + ci * 0.33) % 1;
    g.addColorStop(0, `rgba(${CYAN}, 0)`);
    g.addColorStop(Math.max(0.01, 1 - run - 0.08), `rgba(${CYAN}, 0)`);
    g.addColorStop(1 - run, `rgba(${CYAN}, 0.55)`);
    g.addColorStop(Math.min(0.99, 1 - run + 0.08), `rgba(${CYAN}, 0)`);
    g.addColorStop(1, `rgba(${CYAN}, 0)`);
    ctx.strokeStyle = g;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(foot.x, foot.y);
    ctx.lineTo(head.x, head.y);
    ctx.stroke();

    piece(ctx, b, "cabina", { x: c.x - m.cabinas[0][0], y: c.y - m.cabinas[0][1], z: c.z });
    cabinDoor(ctx, a, c);
    // Quien viaja, parado en el piso de la cabina. En la planta baja entra y sale por dentro: aparece y se va adentro
    const seen = riderAlpha(a, c);
    if (c.rider !== null && art && seen > 0) {
      ctx.globalAlpha = seen;
      const feet = project(a, { ...base, z: c.z + 0.1 });
      sprite(ctx, art, { row: 1, col: Math.floor(t / 500) % 4, flip: false }, feet, small, suitOf(c.rider));
      if (job?.office === c.rider && job.carrying && !job.done) carriedFolder(ctx, a, { x: feet.x, y: feet.y - overHead }, t);
      ctx.globalAlpha = 1;
    }
    const q = (dx: number, dy: number, dz: number) => project(a, { x: base.x + dx, y: base.y + dy, z: base.z + dz });
    const moving = c.target !== null && c.pause <= 0;
    for (const f of [
      [q(-cw / 2, -cd / 2, 0.1), q(cw / 2, -cd / 2, 0.1), q(cw / 2, -cd / 2, ch), q(-cw / 2, -cd / 2, ch)],
      [q(cw / 2, -cd / 2, 0.1), q(cw / 2, cd / 2, 0.1), q(cw / 2, cd / 2, ch), q(cw / 2, -cd / 2, ch)],
    ]) {
      path(ctx, f);
      ctx.fillStyle = `rgba(${CYAN}, ${moving ? 0.2 : 0.12})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(${CYAN}, ${moving ? 0.9 : 0.5})`;
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
    if (c.rider !== null && offices[c.rider] && seen > 0.5) tag(ctx, offices[c.rider].person, q(0, 0, ch + 0.6), colorOf(c.rider, 0.9));
  });

  // Las entregas entre oficinas: quien le lleva a otra oficina lo que le pidió. Va con el cubo en alto (a la ida), por
  // el hueco del ascensor sobre una plataforma de luz, y con su nombre para que se sepa de qué oficina sale
  for (const d of view.deliveries ?? []) {
    const pose = art ? deliveryPose(a, d, t) : null;
    if (!pose || !art) continue;
    const at = project(a, { ...pose.pos, z: pose.pos.z + (pose.riding ? 0.1 : 0) });
    if (pose.riding) {
      // La plataforma: un rombo de luz bajo los pies y su haz hacia abajo
      const r = 0.55;
      const corners = [
        [-r, -r],
        [r, -r],
        [r, r],
        [-r, r],
      ].map(([dx, dy]) => project(a, { x: pose.pos.x + dx, y: pose.pos.y + dy, z: pose.pos.z + 0.05 }));
      path(ctx, corners);
      ctx.fillStyle = colorOf(d.from, 0.35);
      ctx.fill();
      ctx.strokeStyle = colorOf(d.from, 0.95);
      ctx.lineWidth = 0.8;
      ctx.stroke();
    } else shadow(ctx, at, 6 * small);
    const row = pose.walking ? (pose.back ? 3 : 2) : pose.giving ? 4 : 1;
    const col = pose.walking ? Math.floor(t / 110) % 4 : Math.floor(t / 400) % 4;
    sprite(ctx, art, { row, col, flip: pose.walking ? (pose.back ? !pose.flip : pose.flip) : false }, at, small, suitOf(d.from));
    if (pose.carrying) carriedFolder(ctx, a, { x: at.x, y: at.y - overHead }, t);
    if (offices[d.from]) tag(ctx, offices[d.from].person, project(a, { ...pose.pos, z: pose.pos.z + 2.6 }), colorOf(d.from, 0.95));
    // Al entregar: un destello en el ala que lo recibe
    if (pose.giving) {
      for (const f of officeFaces(a, d.to)) {
        path(ctx, f);
        ctx.strokeStyle = `rgba(74, 222, 128, ${0.5 + 0.4 * Math.sin(t / 120)})`;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
    }
  }


  // El nombre de cada oficina, arriba de su ala, del lado de afuera
  if (view.labels) {
    offices.forEach((office, k) => {
      const { floor, wing } = slotOf(k);
      const [x0, x1] = wingX(a, wing);
      const at = project(a, { x: wing === 0 ? x0 + 1.9 : x1 - 1.9, y: -m.fondo / 2, z: floorZ(a, floor + 1) - 0.25 });
      tag(ctx, office.name, at, office.offline ? "rgba(120, 140, 190, 0.8)" : view.waiting[k] ? `rgba(${AMBER}, 0.95)` : office.mine ? `rgba(${CYAN}, 1)` : `rgba(${CYAN}, 0.5)`);
    });
  }
}

/** Dónde poner el cartel de la oficina `k` cuando se la elige con el teclado: el medio del frente de su ala. */
export function officeAnchor(a: BuildingAtlas, k: number): Point {
  const { floor, wing } = slotOf(k);
  const [x0, x1] = wingX(a, wing);
  const o = boxOutline(a, floorZ(a, floor), floorZ(a, floor + 1), x0, x1);
  return { x: (o[0].x + o[4].x) / 2, y: (o[0].y + o[4].y) / 2 };
}
