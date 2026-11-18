// Copiado de panel/src/lib/office/sprites.ts por scripts/copy-office.mjs: no editar acá.
/**
 * Arte propio de la Oficina: oficina futurista y robots (generado con Qwen y limpiado por `art/clean.mjs`): carga el atlas y dibuja sus
 * piezas. Todo es opcional: si una pieza no está, `piece` devuelve `false` y `draw.ts` la hace con rectángulos.
 *
 * Todo se dibuja en "píxeles de arte" (una baldosa del piso mide 32 × 16): `draw.ts` ya dejó el lienzo escalado.
 */
import type { Actor, OfficeWorld } from "./engine";
import type { VosLook } from "./building";
import { loadLightPack, type LightArt } from "./people";

export type Rect = { x: number; y: number; w: number; h: number };
export type Atlas = {
  src: string;
  /** Píxeles del atlas por cada píxel del juego (el arte se guarda al doble para que se vea nítido); sin dato, 1. */
  escala?: number;
  piezas: Record<string, Rect>;
  /**
   * Hoja de 4 × 9 cuadros de 48 × 56 por robot (una animación por fila); `filas` dice cuáles vinieron (1 a 9). Las que
   * no son de un robot del equipo (el de limpieza) traen su `celda` (en píxeles del juego).
   */
  robots: Record<string, Rect & { filas: number[]; celda?: [number, number] }>;
};
/** `bounds`: lo dibujado de cada pieza (sin el margen transparente), para encajarla justo donde va. */
export type Art = {
  img: HTMLImageElement;
  atlas: Atlas;
  robots: string[];
  bounds: Record<string, Rect>;
  /** La **oficina clara** (`people.ts`): con esto, la sala se dibuja de día, con sus muebles y con personas en vez de robots. */
  clara?: LightArt | null;
};

// La celda de cada cuadro de robot en el juego (en el atlas, por su `escala`: ver `CELDA` en `art/clean.mjs`)
const CELL: [number, number] = [48, 56];

/** Píxeles del atlas por cada píxel del juego. */
const scaleOf = (art: Art) => art.atlas.escala ?? 1;

let loading: Promise<Art | null> | null = null;

/** Carga el atlas una sola vez (en su propio pedazo de código: el panel no lo baja si nadie abre la Oficina). */
export function loadArt(): Promise<Art | null> {
  loading ??= import("./art/atlas")
    .then(({ ATLAS }) => {
      if (!ATLAS) return null;
      return new Promise<Art | null>((resolve) => {
        const img = new Image();
        // Los modelos en orden de número (robot-2 antes que robot-10): el rol 1 toma el robot 1, el 2 el 2…
        // (la hoja de Vos, `vos-hoja`, está con las de los robots pero no es un modelo para los roles)
        const robots = Object.keys(ATLAS.robots ?? {})
          .filter((k) => k.startsWith("robot-"))
          .sort((a, b) => (Number(a.replace(/\D/g, "")) || 0) - (Number(b.replace(/\D/g, "")) || 0));
        img.onload = () => resolve({ img, atlas: ATLAS, robots, bounds: boundsOf(img, ATLAS.piezas) });
        img.onerror = () => resolve(null);
        img.src = ATLAS.src;
      });
    })
    .catch(() => null);
  return loading;
}

let loadingLight: Promise<Art | null> | null = null;

/**
 * El arte de la **oficina clara**: el de siempre (de ahí salen el robot de limpieza, los cubos y lo de las paredes) más
 * los muebles claros y las personas. Si esa parte no carga, queda la oficina de siempre.
 */
export function loadLightArt(): Promise<Art | null> {
  loadingLight ??= Promise.all([loadArt(), loadLightPack()]).then(([art, clara]) => (art && clara ? { ...art, clara } : art));
  return loadingLight;
}

type Ctx = CanvasRenderingContext2D;

/** Busca lo opaco de cada pieza (una sola vez, al cargar). Si el navegador no deja leer la imagen, la pieza entera. */
function boundsOf(img: HTMLImageElement, piezas: Record<string, Rect>): Record<string, Rect> {
  const out: Record<string, Rect> = { ...piezas };
  try {
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext("2d", { willReadFrequently: true });
    if (!g) return out;
    g.drawImage(img, 0, 0);
    const data = g.getImageData(0, 0, img.width, img.height).data;
    for (const [name, r] of Object.entries(piezas)) {
      let [x0, y0, x1, y1] = [Infinity, Infinity, -1, -1];
      for (let y = r.y; y < r.y + r.h; y++)
        for (let x = r.x; x < r.x + r.w; x++)
          if (data[(y * img.width + x) * 4 + 3]) {
            x0 = Math.min(x0, x);
            y0 = Math.min(y0, y);
            x1 = Math.max(x1, x);
            y1 = Math.max(y1, y);
          }
      if (x1 >= 0) out[name] = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
    }
  } catch {
    // Sin poder leer los píxeles: se usan las piezas enteras
  }
  return out;
}

/**
 * Dibuja lo dibujado de la pieza (sin su margen) estirado a `x, y, w, h`; `sw`: solo esa parte de su ancho (para
 * cortar una pared al final). Sirve para las baldosas y la pared, que tienen que tocarse sin huecos.
 */
export function pieceFill(ctx: Ctx, art: Art | null | undefined, name: string, x: number, y: number, w: number, h: number, sw = 1): boolean {
  const r = art?.bounds[name];
  if (!art || !r) return false;
  ctx.drawImage(art.img, r.x, r.y, r.w * sw, r.h, x, y, w * sw, h);
  return true;
}

/**
 * Encaja lo dibujado de la pieza en `w × h` sin deformarla (centrada y apoyada abajo) y devuelve dónde quedó (para
 * dibujar encima justo en el pizarrón o la pantalla), o `null` si no está.
 */
export function pieceFit(ctx: Ctx, art: Art | null | undefined, name: string, w: number, h: number): Rect | null {
  const r = art?.bounds[name];
  if (!art || !r) return null;
  const s = Math.min(w / r.w, h / r.h);
  const dw = r.w * s;
  const dh = r.h * s;
  const out = { x: (w - dw) / 2, y: h - dh, w: dw, h: dh };
  ctx.drawImage(art.img, r.x, r.y, r.w, r.h, out.x, out.y, out.w, out.h);
  return out;
}

/**
 * De dónde sale un cuadro de una hoja (un robot o `vos-hoja`): la imagen y el rectángulo de su celda, en píxeles del
 * atlas. Para quien lo dibuja por su cuenta (las fichas del panel, que lo recortan y lo agrandan).
 */
export function frameSource(art: Art | null | undefined, name: string, f: { row: number; col: number }, variant = 0): { src: CanvasImageSource; x: number; y: number; w: number; h: number } | null {
  const s = art?.atlas.robots[name];
  if (!art || !s || !s.filas.includes(f.row)) return null;
  const sheet = sheetOf(art, name, variant);
  if (!sheet) return null;
  const k = scaleOf(art);
  const [CW, CH] = s.celda ?? CELL;
  return { src: sheet.src, x: sheet.x + f.col * CW * k, y: sheet.y + (f.row - 1) * CH * k, w: CW * k, h: CH * k };
}

/** Dibuja la pieza `name` con su esquina en (x, y), a su tamaño o al que se pida (`sw`: solo esa parte de su ancho). */
export function piece(ctx: Ctx, art: Art | null | undefined, name: string, x: number, y: number, w?: number, h?: number, sw = 1): boolean {
  const r = art?.atlas.piezas[name];
  if (!art || !r) return false;
  const k = scaleOf(art);
  ctx.drawImage(art.img, r.x, r.y, r.w * sw, r.h, x, y, (w ?? r.w / k) * sw, h ?? r.h / k);
  return true;
}


export const hasPiece = (art: Art | null | undefined, name: string) => Boolean(art?.atlas.piezas[name]);

/** La medida de una pieza en el juego (píxeles del juego), o `null` si no está. */
export function pieceSize(art: Art | null | undefined, name: string): { w: number; h: number } | null {
  const r = art?.atlas.piezas[name];
  if (!art || !r) return null;
  const k = scaleOf(art);
  return { w: r.w / k, h: r.h / k };
}

/**
 * Dibuja la pieza apoyada con el centro de su base en (cx, bottom), a su medida: así una pieza que cambió de tamaño
 * (el sillón, que se arma a la escala de Vos) sigue en su lugar.
 */
export function pieceAt(ctx: Ctx, art: Art | null | undefined, name: string, cx: number, bottom: number): boolean {
  const sz = pieceSize(art, name);
  if (!sz) return false;
  return piece(ctx, art, name, cx - sz.w / 2, bottom - sz.h);
}

/**
 * Qué cuadro de la hoja del robot usar: fila (1 a 9, una animación de 4 cuadros cada una; ver `docs/es/arquitectura/oficina/PEDIDOS-DE-ARTE.md`),
 * columna y si va espejado. Si falta una animación, usa la más parecida que haya.
 *
 * 1 flotando · 2 trabajando (de espaldas) · 3 yendo hacia adelante · 4 yendo hacia atrás · 5 llevando un cubo ·
 * 6 levantando la mano · 7 festejando · 8 sin batería (0-1) y cargándose (2-3) · 9 error
 */
export function frameOf(a: Actor, t: number, seated: boolean, filas: number[]): { row: number; col: number; flip: boolean } | null {
  const pick = (...rows: number[]) => rows.find((r) => filas.includes(r)) ?? null;
  const loop = (ms: number, from = 0, n = 4) => from + (Math.floor(t / ms) % n);
  const at = (row: number | null, col: number, flip = false) => (row === null ? null : { row, col, flip });
  if (a.path.length) {
    const next = a.path[0];
    // La dirección en la pantalla (la vista es isométrica): `sx` a la derecha, `sy` hacia abajo
    const sx = next.x - a.x - (next.y - a.y);
    const sy = next.x - a.x + (next.y - a.y);
    const step = Math.floor(a.walkPhase / 120) % 4;
    // El arte mira abajo a la izquierda (de frente) o arriba a la derecha (de espaldas); la otra diagonal, espejada
    // Con un cubo (de cualquier color): la animación de llevarlo con las dos tenazas; el cubo lo dibuja `draw.ts` ahí
    if (a.carrying) return at(pick(5, 3, 1), step, sx > 0);
    if (sy < 0) return at(pick(4, 2, 1), step, sx < 0);
    return at(pick(3, 1), step, sx > 0);
  }
  if (seated) {
    // Esperando cupo en su puesto: se queda sin batería
    if (a.state === "sleep") return at(pick(8, 2, 1), filas.includes(8) ? loop(900, 0, 2) : 0);
    if (a.asking > 0) return at(pick(6, 1), loop(220));
    if (a.state === "blocked") return at(pick(9, 2, 1), loop(140));
    if (a.state === "work") return at(pick(2, 1), loop(150));
    return at(pick(2, 1), filas.includes(2) ? 0 : loop(400));
  }
  // Parado con un cubo (esperando en el rack, por darlo): lo sigue sosteniendo
  if (a.carrying && filas.includes(5)) return at(5, loop(160));
  if (a.state === "party") return at(pick(7, 1), loop(180));
  if (a.state === "blocked") return at(pick(9, 1), loop(140));
  if (a.asking > 0) return at(pick(6, 1), loop(220));
  // Descansando en su base de carga (`tick` le pone idleSince infinito mientras está ahí)
  if (a.state === "idle" && a.idleSince === Number.POSITIVE_INFINITY) return at(pick(8, 1), filas.includes(8) ? loop(500, 2, 2) : loop(400));
  if (a.facing === "back") return at(pick(4, 2, 1), 0);
  return at(pick(1), loop(400));
}

/**
 * Qué hace Vos (fila de su hoja `vos-hoja`, ver «Parte 4 bis» de `docs/es/arquitectura/oficina/PEDIDOS-DE-ARTE.md`): escribiendo en la tablet si
 * chateás con un agente, pensando si hay consultas, y quieto con la tablet si falta tu aprobación. Sin esa fila, quieto.
 */
export function bossRow(world: OfficeWorld, filas: number[]): number {
  const want = world.actors.some((a) => a.chatting) ? 4 : world.questions > 0 ? 9 : 1;
  return filas.includes(want) ? want : 1;
}

// ── Variantes de color ──────────────────────────────────────────────────────────────────────────────────────────
// Con más agentes que modelos, los modelos se repiten con otro color: se giran los tonos de lo que tiene color (luces,
// detalles, cuerpos de color) y lo blanco, gris y negro queda igual. La primera vuelta es el original.

/** Cuántos grados gira el tono cada vuelta de modelos (0 = el original). */
export const VARIANT_HUES = [0, 150, 260, 45, 200, 310, 100];

/** Gira el tono de los píxeles con color (RGBA), sin tocar los grises ni los transparentes. */
export function shiftHue(data: Uint8ClampedArray | Uint8Array, deg: number) {
  if (!deg) return;
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const r = data[i] / 255;
    const g = data[i + 1] / 255;
    const b = data[i + 2] / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    const d = max - min;
    const sat = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
    // Casi gris: es blanco, gris o negro del robot, queda como está
    if (sat < 0.18 || d < 0.08) continue;
    let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h = (((h * 60 + deg) % 360) + 360) % 360;
    const c = (1 - Math.abs(2 * l - 1)) * sat;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    const [r1, g1, b1] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    data[i] = Math.round((r1 + m) * 255);
    data[i + 1] = Math.round((g1 + m) * 255);
    data[i + 2] = Math.round((b1 + m) * 255);
  }
}

// ── El traje de Vos, del color de su oficina ───────────────────────────────────────────────────────────────────
// En un proyecto con varias oficinas (una por PC), el Vos de cada una lleva el traje del color de la suya: así se
// sabe de quién es cuando cruza el edificio, y es el mismo adentro de su sala. Solo se cambia el azul del traje: la
// piel, el pelo, la camisa y la pantalla de la tablet quedan igual (girar todos los tonos le deja la piel verde).

let mine: VosLook | null = null;
/** El Vos de esta PC (lo anota la pantalla que conoce las oficinas del proyecto): así se dibuja en toda sala que no diga otra cosa. */
export function setMyVos(look: VosLook | null) {
  mine = look;
}
export function myVos(): VosLook | null {
  return mine;
}

/** Pinta el traje (los azules oscuros de la hoja de Vos) con el tono `hue` (0 a 360), un poco más claro para que se note de lejos. */
export function dyeSuit(data: Uint8ClampedArray | Uint8Array, hue: number) {
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const r = data[i] / 255;
    const g = data[i + 1] / 255;
    const b = data[i + 2] / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const d = max - min;
    let l = (max + min) / 2;
    // Lo casi negro y lo claro (la camisa, los brillos) no son traje; el pelo, azulado pero apagado, tampoco
    if (d < 0.06 || l < 0.12 || l > 0.5) continue;
    const sat = d / (1 - Math.abs(2 * l - 1));
    if (sat < 0.55) continue;
    const h0 = (((max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60) + 360) % 360;
    // Solo el azul marino del traje (la pantalla de la tablet es celeste: queda afuera)
    if (h0 < 203 || h0 > 245) continue;
    l = Math.min(0.62, l * 1.5 + 0.03);
    const c = (1 - Math.abs(2 * l - 1)) * Math.min(0.75, sat + 0.1);
    const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
    const m = l - c / 2;
    const [r1, g1, b1] = hue < 60 ? [c, x, 0] : hue < 120 ? [x, c, 0] : hue < 180 ? [0, c, x] : hue < 240 ? [0, x, c] : hue < 300 ? [x, 0, c] : [c, 0, x];
    data[i] = Math.round((r1 + m) * 255);
    data[i + 1] = Math.round((g1 + m) * 255);
    data[i + 2] = Math.round((b1 + m) * 255);
  }
}

/** Hojas de robot ya recoloreadas (se arman una vez por modelo y variante, la primera vez que se dibujan). */
const tinted = new WeakMap<Art, Map<string, HTMLCanvasElement | null>>();

/** La hoja del robot con su variante de color: el atlas (variante 0) o una copia recoloreada; `null` si no se pudo. */
function sheetOf(art: Art, name: string, variant: number, suit: number | null = null): { src: CanvasImageSource; x: number; y: number } | null {
  const s = art.atlas.robots[name];
  const deg = VARIANT_HUES[variant % VARIANT_HUES.length];
  if (!deg && suit === null) return { src: art.img, x: s.x, y: s.y };
  let cache = tinted.get(art);
  if (!cache) tinted.set(art, (cache = new Map()));
  const key = `${name}:${deg}:${suit ?? ""}`;
  if (!cache.has(key)) {
    let canvas: HTMLCanvasElement | null = null;
    try {
      canvas = document.createElement("canvas");
      canvas.width = s.w;
      canvas.height = s.h;
      const g = canvas.getContext("2d", { willReadFrequently: true });
      if (g) {
        g.drawImage(art.img, s.x, s.y, s.w, s.h, 0, 0, s.w, s.h);
        const im = g.getImageData(0, 0, s.w, s.h);
        shiftHue(im.data, deg);
        if (suit !== null) dyeSuit(im.data, suit);
        g.putImageData(im, 0, 0);
      } else canvas = null;
    } catch {
      // Sin poder leer los píxeles: va con el color original
      canvas = null;
    }
    cache.set(key, canvas);
  }
  const c = cache.get(key);
  return c ? { src: c, x: 0, y: 0 } : { src: art.img, x: s.x, y: s.y };
}

/**
 * Dibuja el robot con el centro de su base en (x, y); `variant`: la vuelta de modelos (0 = su color original, 1 en
 * adelante = otro color); `suit`: para Vos, el tono del traje de su oficina (`dyeSuit`). Devuelve `false` si no está.
 */
export function robot(ctx: Ctx, art: Art, name: string, f: { row: number; col: number; flip: boolean }, x: number, y: number, variant = 0, suit: number | null = null): boolean {
  const s = art.atlas.robots[name];
  if (!s) return false;
  const sheet = sheetOf(art, name, variant, suit);
  if (!sheet) return false;
  const k = scaleOf(art);
  const [CW, CH] = s.celda ?? CELL;
  const sx = sheet.x + f.col * CW * k;
  const sy = sheet.y + (f.row - 1) * CH * k;
  const dx = Math.round(x - CW / 2);
  const dy = Math.round(y) - CH;
  if (f.flip) {
    ctx.save();
    ctx.translate(dx + CW, dy);
    ctx.scale(-1, 1);
    ctx.drawImage(sheet.src, sx, sy, CW * k, CH * k, 0, 0, CW, CH);
    ctx.restore();
  } else ctx.drawImage(sheet.src, sx, sy, CW * k, CH * k, dx, dy, CW, CH);
  return true;
}
