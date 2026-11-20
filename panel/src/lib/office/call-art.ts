/**
 * El arte de la **videollamada** entre oficinas: cada persona de frente, de los hombros para arriba, con auriculares y
 * micrófono, como la muestra la cámara de una reunión. Sale de Blender (`art/blender/llamada.py` → `art/call.mjs` →
 * `art/atlas-llamada.ts`) con el mismo maniquí que las personas de la oficina: la misma silueta, la misma ropa de
 * arriba y el mismo peinado, con sus colores marcadores, que acá se cambian por los elegidos (`recolor`).
 *
 * Tiene tres animaciones de cuatro cuadros: `escucha` (respira, sonríe, parpadea, asiente), `habla` (abre la boca y
 * mueve las manos) y `saluda` (la mano levantada). Lo usa la ventanita de la llamada (`components/office/CallChat`):
 * se carga solo cuando se abre una.
 */
import { lookKey, recolor, type Look, type Zone } from "./people";

export type CallRow = "escucha" | "habla" | "saluda";

export type CallAtlas = {
  /** La celda de cada cuadro, en píxeles (4:3, como una cámara). */
  celda: number[];
  /** En qué fila de la hoja está cada animación. */
  filas: Record<string, number>;
  cuerpos: string[];
  arribas: string[];
  pelos: string[];
  marcadores: Record<Zone, number[]>;
  /** Una hoja por cada cuerpo vestido (`<cuerpo>-<arriba>`) y por cada peinado (`pelo-<peinado>`). */
  hojas: Record<string, { src: string; w: number; h: number }>;
};

let loading: Promise<CallAtlas | null> | null = null;

/** Carga el arte de la videollamada una sola vez (en su propio pedazo de código). */
export function loadCallArt(): Promise<CallAtlas | null> {
  loading ??= import("./art/atlas-llamada").then(({ LLAMADA }) => LLAMADA).catch(() => null);
  return loading;
}

const images = new Map<string, Promise<HTMLImageElement | null>>();
function image(src: string): Promise<HTMLImageElement | null> {
  let p = images.get(src);
  if (!p) {
    p = new Promise((done) => {
      const img = new Image();
      img.onload = () => done(img);
      img.onerror = () => done(null);
      img.src = src;
    });
    images.set(src, p);
  }
  return p;
}

const sheets = new Map<string, Promise<HTMLCanvasElement | null>>();

/**
 * La hoja de una persona en la llamada: su busto vestido con el pelo encima, ya con sus colores. Tres filas (las de
 * `atlas.filas`) de cuatro cuadros de `atlas.celda`. `null` si no se pudo armar.
 */
export function callSheet(atlas: CallAtlas, look: Look): Promise<HTMLCanvasElement | null> {
  const key = lookKey(look);
  let made = sheets.get(key);
  if (made) return made;
  const bodyName = atlas.hojas[`${look.body}-${look.top}`] ? `${look.body}-${look.top}` : Object.keys(atlas.hojas)[0];
  const hairName = look.hair && atlas.hojas[`pelo-${look.hair}`] ? `pelo-${look.hair}` : null;
  made = Promise.all([image(atlas.hojas[bodyName].src), hairName ? image(atlas.hojas[hairName].src) : null]).then(([body, hair]) => {
    if (!body) return null;
    try {
      const canvas = document.createElement("canvas");
      canvas.width = body.width;
      canvas.height = body.height;
      const g = canvas.getContext("2d", { willReadFrequently: true });
      if (!g) return null;
      g.drawImage(body, 0, 0);
      if (hair) g.drawImage(hair, 0, 0);
      const im = g.getImageData(0, 0, body.width, body.height);
      recolor(im.data, atlas.marcadores, { piel: look.skin, pelo: look.hairColor, arriba: look.topColor, abajo: look.bottomColor, calzado: look.shoes });
      g.putImageData(im, 0, 0);
      return canvas;
    } catch {
      return null;
    }
  });
  // (para no juntar hojas sin fin)
  if (sheets.size > 60) sheets.clear();
  sheets.set(key, made);
  return made;
}

/**
 * Qué cuadro mostrar: al conectarse saluda; después de decir algo, habla un rato; si no, escucha (casi siempre quieta,
 * cada tanto sonríe, parpadea o asiente). `t`: milisegundos desde que se conectó · `sinceTalk`: desde su último mensaje
 * (o null si todavía no dijo nada).
 */
export function callFrame(t: number, sinceTalk: number | null): { row: CallRow; col: number } {
  if (t < 2400) return { row: "saluda", col: Math.floor(t / 220) % 4 };
  if (sinceTalk !== null && sinceTalk < 3400) return { row: "habla", col: Math.floor(sinceTalk / 210) % 4 };
  const k = t % 5200;
  return { row: "escucha", col: k < 3300 ? 0 : k < 4300 ? 1 : k < 4460 ? 2 : k < 5000 ? 3 : 0 };
}
