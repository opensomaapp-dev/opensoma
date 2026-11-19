// Copiado de panel/src/lib/office/people.ts por scripts/copy-office.mjs: no editar acá.
/**
 * Las **personas** de la oficina clara: cada agente es un maniquí que se viste. Su aspecto (`Look`) elige la silueta,
 * la ropa de arriba y la de abajo, el peinado y los colores de la piel, el pelo, la ropa y el calzado.
 *
 * El arte (`art/atlas-clara.ts`, hecho en Blender: `art/blender/persona.py`) trae una hoja por cada cuerpo vestido y
 * una por cada peinado, pintadas con colores **marcadores** (uno por zona). Acá se arma la hoja de cada aspecto: el
 * cuerpo, con el pelo encima, y cada marcador cambiado por el color elegido conservando sus luces y sus sombras
 * (`recolor`). Se arma una sola vez por aspecto y queda guardada.
 *
 * Sin React ni nada del panel: se copia al celular como el resto del juego. Lo que toca el navegador (cargar la
 * imagen, el lienzo) está en las funciones que lo dicen; el resto se prueba suelto.
 */
export type Rect = { x: number; y: number; w: number; h: number };

/** Un mueble de la oficina clara: dónde está en el atlas y dónde cae su origen (el punto del piso por el que se ubica), en píxeles del juego. */
export type LightPiece = Rect & { ox: number; oy: number; /** Las pantallas de sus monitores: cuatro esquinas cada una, desde el origen. */ pantallas?: number[][][] };

export type LightAtlas = {
  src: string;
  /** Píxeles del atlas por cada píxel del juego. */
  escala: number;
  piezas: Record<string, LightPiece>;
  personas: {
    /** La celda de cada cuadro, en píxeles del juego. */
    celda: number[];
    /** Las animaciones que trae cada hoja (las mismas filas que los robots: ver `frameOf` en sprites.ts). */
    filas: number[];
    cuerpos: string[];
    arribas: string[];
    abajos: string[];
    pelos: string[];
    /** El color marcador de cada zona, como se ve en pantalla (de 0 a 1). */
    marcadores: Record<Zone, number[]>;
    /** Cada hoja (`<cuerpo>-<arriba>-<abajo>` y `pelo-<peinado>`): su imagen, que se carga cuando hace falta, y su medida. */
    hojas: Record<string, { src: string; w: number; h: number }>;
  };
};

export type Zone = "piel" | "pelo" | "arriba" | "abajo" | "calzado";

/** Cómo se ve una persona. Los colores, en hexadecimal (`#rrggbb`). */
export type Look = {
  /** La silueta: `a` (hombros anchos) o `b` (cintura marcada). */
  body: string;
  /** La ropa de arriba (remera, camisa, saco, buzo) y la de abajo (pantalon, short, pollera). */
  top: string;
  bottom: string;
  /** El peinado, o null sin pelo. */
  hair: string | null;
  skin: string;
  hairColor: string;
  topColor: string;
  bottomColor: string;
  shoes: string;
};

/** Los colores para elegir en cada zona (cualquier otro `#rrggbb` también vale). */
export const SKINS = ["#f6d3b8", "#eebd98", "#d9a37c", "#b9825a", "#8f5d3d", "#5e3b26"];
export const HAIR_COLORS = ["#1d1b22", "#3b2a20", "#6b4226", "#a8703a", "#d9b469", "#b5452c", "#8e9099", "#e9e6df"];
export const CLOTH_COLORS = ["#2f6fed", "#1f3a6b", "#e0563f", "#2fa36b", "#f2b233", "#8a5cf0", "#e2578d", "#19a3b4", "#f4f6fb", "#3a4150", "#b7c0cf", "#8b5a3c"];
export const SHOE_COLORS = ["#2b2f3a", "#f4f6fb", "#8b5a3c", "#2f6fed", "#e0563f"];

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

/**
 * El aspecto con el que arranca un agente si nadie lo vistió: sale de su nombre (siempre el mismo para el mismo rol)
 * y de su lugar en el equipo (así dos vecinos no quedan vestidos igual).
 */
export function defaultLook(role: string, index: number, atlas?: Pick<LightAtlas["personas"], "cuerpos" | "arribas" | "abajos" | "pelos"> | null): Look {
  const h = hash(role);
  const pick = <T>(list: T[], n: number) => list[n % list.length];
  const cuerpos = atlas?.cuerpos ?? ["a", "b"];
  const arribas = atlas?.arribas ?? ["remera", "camisa", "saco", "buzo"];
  const pelos = atlas?.pelos ?? ["corto", "rapado", "largo", "colita", "rodete", "rulos", "melena"];
  const body = pick(cuerpos, h >>> 3);
  // Los peinados más comunes de cada silueta primero, para que el equipo se vea variado sin rarezas
  const hairs = body === "a" ? ["corto", "rapado", "rulos", "corto", "colita"] : ["largo", "melena", "colita", "rodete", "rulos"];
  return {
    body,
    top: pick(arribas, index + (h >>> 5)),
    bottom: body === "b" && (h >>> 7) % 3 === 0 && (atlas?.abajos ?? ["pollera"]).includes("pollera") ? "pollera" : "pantalon",
    hair: pick(hairs.filter((p) => pelos.includes(p)), h >>> 9) ?? pelos[0] ?? null,
    skin: pick(SKINS, h >>> 11),
    hairColor: pick(HAIR_COLORS, h >>> 14),
    topColor: pick(CLOTH_COLORS, index),
    bottomColor: pick(["#3a4150", "#1f3a6b", "#2b2f3a", "#b7c0cf", "#8b5a3c"], h >>> 17),
    shoes: pick(SHOE_COLORS, h >>> 20),
  };
}

/** El aspecto que se eligió (lo que falte o no exista en el arte, del que le toca por defecto). */
export function resolveLook(saved: Partial<Look> | null | undefined, role: string, index: number, atlas?: LightAtlas["personas"] | null): Look {
  const base = defaultLook(role, index, atlas);
  if (!saved) return base;
  const color = (v: unknown, d: string) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : d);
  const one = (v: unknown, list: string[] | undefined, d: string) => (typeof v === "string" && (!list || list.includes(v)) ? v : d);
  return {
    body: one(saved.body, atlas?.cuerpos, base.body),
    top: one(saved.top, atlas?.arribas, base.top),
    bottom: one(saved.bottom, atlas?.abajos, base.bottom),
    hair: saved.hair === null ? null : one(saved.hair, atlas?.pelos, base.hair ?? "corto"),
    skin: color(saved.skin, base.skin),
    hairColor: color(saved.hairColor, base.hairColor),
    topColor: color(saved.topColor, base.topColor),
    bottomColor: color(saved.bottomColor, base.bottomColor),
    shoes: color(saved.shoes, base.shoes),
  };
}

/** Con qué nombre se guarda el aspecto de **Vos** (la persona) junto a los de los roles: no puede ser el de un rol. */
export const VOS_KEY = ".vos";

export const lookKey = (l: Look) => [l.body, l.top, l.bottom, l.hair ?? "", l.skin, l.hairColor, l.topColor, l.bottomColor, l.shoes].join("|");

const rgbOf = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255];

/** El tono (0 a 360), cuánto color tiene (`c`: la distancia entre su canal más alto y el más bajo) y cuán claro es. */
function hueOf(r: number, g: number, b: number): { h: number; c: number; l: number } {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;
  if (d < 1e-4) return { h: 0, c: 0, l };
  const h = (((max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60) + 360) % 360;
  return { h, c: d, l };
}

/**
 * Cambia los marcadores por los colores elegidos (RGBA, en el lugar). Cada píxel con color se asigna al marcador de
 * tono más cercano y toma el color de esa zona, más oscuro o más claro según cuánta luz tenía (la sombra y el brillo
 * del dibujo). Lo gris, blanco o negro (ojos, boca, cuello de la camisa) y lo transparente quedan como están.
 */
export function recolor(data: Uint8ClampedArray | Uint8Array, marcadores: Record<Zone, number[]>, colors: Record<Zone, string>) {
  const zones = (Object.keys(marcadores) as Zone[]).map((z) => {
    const m = hueOf(marcadores[z][0], marcadores[z][1], marcadores[z][2]);
    return { h: m.h, l: m.l, to: rgbOf(colors[z]) };
  });
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const p = hueOf(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255);
    // Poco color: es gris, blanco o negro (un blanco apenas azulado no es «lo de abajo»)
    if (p.c < 0.2) continue;
    let best = zones[0];
    let far = 999;
    for (const z of zones) {
      const d = Math.abs(((p.h - z.h + 540) % 360) - 180);
      if (d < far) {
        far = d;
        best = z;
      }
    }
    if (far > 45) continue;
    const f = p.l / best.l;
    // Sombra: más oscuro, pero menos que en el marcador (una piel oscura no tiene que quedar negra). Brillo: hacia el blanco
    const dark = f < 1 ? 1 - (1 - f) * 0.62 : 1;
    const light = f > 1 ? Math.min(0.5, (f - 1) * 0.55) : 0;
    for (let c = 0; c < 3; c++) {
      const v = best.to[c] * dark;
      data[i + c] = Math.round((v + (1 - v) * light) * 255);
    }
  }
}

// ── Lo que toca el navegador ────────────────────────────────────────────────────────────────────────────────────────

/** El arte de la oficina clara ya cargado. */
export type LightArt = { img: HTMLImageElement; atlas: LightAtlas };

let loading: Promise<LightArt | null> | null = null;

/** Carga el arte de la oficina clara una sola vez (en su propio pedazo de código: nadie lo baja si no abre esa oficina). */
export function loadLightPack(): Promise<LightArt | null> {
  loading ??= import("./art/atlas-clara")
    .then(
      ({ CLARA }) =>
        new Promise<LightArt | null>((resolve) => {
          const img = new Image();
          img.onload = () => resolve({ img, atlas: CLARA });
          img.onerror = () => resolve(null);
          img.src = CLARA.src;
        }),
    )
    .catch(() => null);
  return loading;
}

const sheets = new WeakMap<LightArt, Map<string, HTMLCanvasElement | null>>();
/** Las imágenes de las hojas que ya se pidieron: cargada, cargándose (la promesa) o rota (null). */
const images = new WeakMap<LightArt, Map<string, HTMLImageElement | Promise<void> | null>>();

/** La imagen de una hoja si ya está; si no, la pide (se usa cuando llega) y devuelve null. */
function sheetImage(pack: LightArt, name: string): HTMLImageElement | null {
  let cache = images.get(pack);
  if (!cache) images.set(pack, (cache = new Map()));
  const got = cache.get(name);
  if (got instanceof HTMLImageElement) return got;
  if (got !== undefined) return null;
  const store = cache;
  const src = pack.atlas.personas.hojas[name]?.src;
  if (!src) {
    store.set(name, null);
    return null;
  }
  store.set(
    name,
    new Promise<void>((done) => {
      const img = new Image();
      img.onload = () => {
        store.set(name, img);
        done();
      };
      img.onerror = () => {
        store.set(name, null);
        done();
      };
      img.src = src;
    }),
  );
  return null;
}

const bodyOf = (pack: LightArt, look: Look) => (pack.atlas.personas.hojas[`${look.body}-${look.top}-${look.bottom}`] ? `${look.body}-${look.top}-${look.bottom}` : Object.keys(pack.atlas.personas.hojas)[0]);

/** Espera a que estén las imágenes de un aspecto (para quien dibuja una sola vez, como un retrato). */
export async function ensureLook(pack: LightArt, look: Look): Promise<void> {
  const names = [bodyOf(pack, look), ...(look.hair ? [`pelo-${look.hair}`] : [])];
  for (const n of names) sheetImage(pack, n);
  await Promise.all(names.map((n) => images.get(pack)?.get(n)).filter((x): x is Promise<void> => x instanceof Promise));
}

/**
 * La hoja de un aspecto: el cuerpo vestido con el pelo encima, ya con sus colores. `null` si no se pudo armar o si sus
 * imágenes todavía están cargando (se piden acá: en unos cuadros aparece).
 */
export function personSheet(pack: LightArt, look: Look): HTMLCanvasElement | null {
  let cache = sheets.get(pack);
  if (!cache) sheets.set(pack, (cache = new Map()));
  const key = lookKey(look);
  if (cache.has(key)) return cache.get(key) ?? null;
  const p = pack.atlas.personas;
  const bodyName = bodyOf(pack, look);
  const hairName = look.hair && p.hojas[`pelo-${look.hair}`] ? `pelo-${look.hair}` : null;
  const body = sheetImage(pack, bodyName);
  const hair = hairName ? sheetImage(pack, hairName) : null;
  // Todavía cargando (si alguna se rompió, se arma con lo que haya)
  const pending = (n: string | null) => n !== null && images.get(pack)?.get(n) instanceof Promise;
  if (pending(bodyName) || pending(hairName)) return null;
  let canvas: HTMLCanvasElement | null = null;
  try {
    canvas = body ? document.createElement("canvas") : null;
    const g = canvas?.getContext("2d", { willReadFrequently: true });
    if (!canvas || !body || !g) canvas = null;
    else {
      canvas.width = body.width;
      canvas.height = body.height;
      g.drawImage(body, 0, 0);
      if (hair) g.drawImage(hair, 0, 0);
      const im = g.getImageData(0, 0, body.width, body.height);
      recolor(im.data, p.marcadores, { piel: look.skin, pelo: look.hairColor, arriba: look.topColor, abajo: look.bottomColor, calzado: look.shoes });
      g.putImageData(im, 0, 0);
    }
  } catch {
    canvas = null;
  }
  // (para no juntar hojas sin fin mientras alguien prueba colores en el editor)
  if (cache.size > 200) cache.clear();
  cache.set(key, canvas);
  return canvas;
}

type Ctx = CanvasRenderingContext2D;

/** Dibuja un cuadro de una persona con el centro de sus pies en (x, y). Devuelve `false` si no está esa fila o no se pudo. */
export function person(ctx: Ctx, pack: LightArt, look: Look, f: { row: number; col: number; flip: boolean }, x: number, y: number): boolean {
  const p = pack.atlas.personas;
  const i = p.filas.indexOf(f.row);
  const sheet = i < 0 ? null : personSheet(pack, look);
  if (!sheet) return false;
  const k = pack.atlas.escala;
  const [CW, CH] = p.celda;
  // El piso cae 3 píxeles del juego arriba del borde de la celda (`PISO_ABAJO` en persona.py)
  const dx = Math.round(x - CW / 2);
  const dy = Math.round(y) - CH + 3;
  const sx = f.col * CW * k;
  const sy = i * CH * k;
  if (f.flip) {
    ctx.save();
    ctx.translate(dx + CW, dy);
    ctx.scale(-1, 1);
    ctx.drawImage(sheet, sx, sy, CW * k, CH * k, 0, 0, CW, CH);
    ctx.restore();
  } else ctx.drawImage(sheet, sx, sy, CW * k, CH * k, dx, dy, CW, CH);
  return true;
}

/**
 * El retrato de una persona (parada, de frente), entero y apoyado abajo en un lienzo de `w × h`: para las fichas y las
 * listas. `false` si sus imágenes todavía no están (ver `ensureLook`).
 */
export function portrait(ctx: Ctx, pack: LightArt, look: Look, w: number, h: number): boolean {
  const sheet = personSheet(pack, look);
  if (!sheet) return false;
  const k = pack.atlas.escala;
  const [cw, ch] = pack.atlas.personas.celda;
  // Lo que la persona ocupa de verdad dentro de su celda (sin el aire de alrededor), medido una vez por hoja
  let b = frames.get(sheet);
  if (!b) {
    b = { x: 0, y: 0, w: cw * k, h: ch * k };
    try {
      const d = sheet.getContext("2d", { willReadFrequently: true })?.getImageData(0, 0, cw * k, ch * k).data;
      let [x0, y0, x1, y1] = [cw * k, ch * k, -1, -1];
      if (d)
        for (let y = 0; y < ch * k; y++)
          for (let x = 0; x < cw * k; x++)
            if (d[(y * cw * k + x) * 4 + 3] > 40) {
              if (x < x0) x0 = x;
              if (x > x1) x1 = x;
              if (y < y0) y0 = y;
              if (y > y1) y1 = y;
            }
      if (x1 >= x0) b = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
    } catch {
      // sin poder medir: la celda entera
    }
    frames.set(sheet, b);
  }
  const s = Math.min(w / b.w, h / b.h);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(sheet, b.x, b.y, b.w, b.h, (w - b.w * s) / 2, h - b.h * s, b.w * s, b.h * s);
  return true;
}

const frames = new WeakMap<HTMLCanvasElement, Rect>();

/**
 * Dibuja un mueble con su origen (el punto del piso por el que se ubica) en (x, y). `flip`: espejado (mira hacia el
 * otro lado). `clip`: solo la franja entre esas dos X de la pantalla (un mueble largo se dibuja por tramos, cada uno a
 * su turno, para que quien pasa por delante o por detrás quede bien).
 */
export function lightPiece(ctx: Ctx, pack: LightArt | null | undefined, name: string, x: number, y: number, flip = false, clip?: [number, number]): boolean {
  const r = pack?.atlas.piezas[name];
  if (!pack || !r) return false;
  const k = pack.atlas.escala;
  if (!flip && !clip) {
    ctx.drawImage(pack.img, r.x, r.y, r.w, r.h, Math.round(x - r.ox), Math.round(y - r.oy), r.w / k, r.h / k);
    return true;
  }
  ctx.save();
  if (clip) {
    ctx.beginPath();
    ctx.rect(clip[0], y - r.oy - 2, clip[1] - clip[0], r.h / k + 4);
    ctx.clip();
  }
  if (flip) {
    ctx.translate(Math.round(x), 0);
    ctx.scale(-1, 1);
    ctx.drawImage(pack.img, r.x, r.y, r.w, r.h, -r.ox, Math.round(y - r.oy), r.w / k, r.h / k);
  } else ctx.drawImage(pack.img, r.x, r.y, r.w, r.h, Math.round(x - r.ox), Math.round(y - r.oy), r.w / k, r.h / k);
  ctx.restore();
  return true;
}
