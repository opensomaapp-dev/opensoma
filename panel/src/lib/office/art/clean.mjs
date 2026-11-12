/**
 * Limpia el arte generado con Qwen (`art/raw/*.png`) y arma lo que usa el juego (`art/atlas.ts`): una sola
 * imagen con todas las piezas y el lugar de cada una.
 *
 * Por cada imagen: quita el fondo magenta, recorta lo vacío, la reduce a su medida (la de `docs/es/arquitectura/oficina/PEDIDOS-DE-ARTE.md`) y deja los
 * bordes duros (sin semitransparencias), así se ve como pixel art aunque Qwen la haya hecho borrosa o enorme; al final
 * el atlas se reduce a una paleta de pocos colores. Las hojas de robots se cortan en su cuadrícula (4 × 9, o una fila
 * de 4 si viene por filas, que es lo normal) y cada cuadro se acomoda apoyado sobre el borde de abajo de una celda de 48 × 56.
 * Todas las animaciones quedan del tamaño del robot base (ver `hoja`): Qwen hace cada fila con otro zoom.
 *
 * Uso (desde `panel/`):  node src/lib/office/art/clean.mjs
 * Lo que no reconoce lo avisa y lo saltea; si no hay nada, deja `atlas.ts` vacío (el juego dibuja con código).
 */
import { readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const HERE = dirname(fileURLToPath(import.meta.url));
const RAW = join(HERE, "raw");
/**
 * El arte hecho en Blender (`art/blender/raw/`, lo arma `art/blender/robot.py`) va **por encima** del de `raw/`: una
 * imagen con el mismo nombre la reemplaza, y lo demás (la oficina, Vos, el robot de limpieza) sigue saliendo de `raw/`.
 * No se borra nada: con `ARTE_ENCIMA=no` el atlas se arma solo con `raw/`, como antes, y con otra carpeta se prueba
 * otro arte. `ARTE_ATLAS`: dónde escribir el atlas (para probar sin tocar el del juego).
 */
const OUT = process.env.ARTE_ATLAS ? resolve(process.env.ARTE_ATLAS) : join(HERE, "atlas.ts");
const ENCIMA = process.env.ARTE_ENCIMA === "no" ? null : process.env.ARTE_ENCIMA ? resolve(process.env.ARTE_ENCIMA) : join(HERE, "blender", "raw");
const ruta = (f) => (ENCIMA && existsSync(join(ENCIMA, f)) ? join(ENCIMA, f) : join(RAW, f));

/**
 * Resolución del arte: cuántos píxeles del atlas por cada píxel del juego. Con 2, el arte se guarda al doble y en
 * pantalla queda casi 1 a 1 (con 1 se veía muy pixelado: el juego lo agranda sin suavizar). El juego la lee del atlas.
 */
export const ESCALA = 2;

/** Medida de cada pieza en el juego (ancho × alto en píxeles del juego); en el atlas va por `ESCALA`. */
export const PIEZAS = {
  // Isométricas
  piso: [32, 16],
  "piso-2": [32, 16],
  // La consola de cada puesto (el riel en arco con el proyector). De `blender/muebles.py`; a la escala del juego
  puesto: [47, 30],
  carga: [32, 32],
  rack: [32, 64],
  // A la escala de Vos (antes 64 × 40: quedaba chico al lado de él)
  sofa: [75, 55],
  "mesa-holo": [64, 48],
  planta: [24, 40],
  cubo: [10, 10],
  dron: [16, 12],
  vos: [32, 48],
  // De pared (de frente; el juego las inclina)
  pared: [32, 80],
  tablero: [192, 80],
  pantalla: [64, 48],
  ventana: [96, 56],
  puerta: [48, 80],
  "puerta-abierta": [48, 80],
  // La base de carga del robot de limpieza (isométrica, baja)
  "limpieza-dock": [32, 20],
  // El teletransportador y la máquina de café (opcionales: sin ellos, el juego los dibuja con formas)
  teletransportador: [40, 48],
  // El ascensor (reemplaza al teletransportador: por ahí llegan y se van los robots). De `blender/muebles.py`
  ascensor: [44, 80],
  cafetera: [24, 40],
};
/** Cada cuadro del sillón con Vos (`sofa-vos.png`): más ancho y alto que el sillón, para que entren la persona y el brazo. */
export const CELDA_SILLON = [96, 80];

/** Las texturas se repiten: van a la medida justa, sin recortar ni dejar margen. */
const TEXTURAS = new Set(["pared"]);

/** Celda de cada cuadro de robot: más ancha que el robot, para que entren las poses con brazos o el teclado. */
export const CELDA = [48 * ESCALA, 56 * ESCALA];
/**
 * La celda de los robots del equipo: más grande que la de Vos, porque la cabeza va siempre en el mismo punto de la
 * celda (ver `nucleo`) y la estela del vuelo o los brazos arriba tienen que entrar alrededor.
 */
export const CELDA_ROBOT = [64 * ESCALA, 64 * ESCALA];
/**
 * Cuántos píxeles del juego mide una unidad de los modelos de Blender (`art/blender/robot.py`): un robot mide unas dos
 * unidades de alto con su llama, que en la vista del juego son unos 32 píxeles, como los robots de siempre.
 */
export const UNIDAD_ROBOT = 17;
/** Lo mismo para Vos (`art/blender/vos.py`): mide unas 2,3 unidades de alto, unos 44 píxeles en el juego. */
export const UNIDAD_VOS = 21;
/** Y para el robot de limpieza (`art/blender/muebles.py`): un disco de 1,6 unidades, unos 21 píxeles de ancho. */
export const UNIDAD_LIMPIEZA = 13;
const COLS = 4;
const FILAS = 9;
/**
 * Las filas de más de Vos (solo él las tiene): 10 sentado en el sillón tomando café, 11 y 12 caminando de frente y
 * de espaldas con la taza, 13 parado con la taza (ver «Vos en el sillón» en PEDIDOS-DE-ARTE).
 */
const SENTADO = 10;
const FILAS_VOS = 16;
/** Alto máximo del robot dentro de la celda. */
export const ALTO_ROBOT = 44 * ESCALA;

/**
 * Hojas que no son de un robot del equipo y tienen su propia medida (en píxeles del juego): el robot de limpieza es
 * más chico y más bajo, y solo trae 4 animaciones (barriendo de frente, de espaldas, dormido y contento). La celda es
 * más alta que el robot para que entre la «z» de cuando duerme.
 */
export const HOJAS = {
  limpieza: { celda: [32, 30], alto: 20, filas: 4 },
};

/** Colores finales del atlas: los saca de la misma imagen (una paleta fija apagaría los brillos neón). */
const COLORES = 256;

/**
 * Piezas oscuras cuya sombra Qwen pinta sobre el fondo (un magenta más oscuro que la limpieza no toma por fondo): en
 * ellas se borra todo lo rosado. Solo en las que no tienen rosa propio (un robot coral se quedaría sin color).
 */
const SIN_ROSA = new Set(["limpieza-dock", "sofa"]);

/** Borra lo rosado o magenta (rojo y azul por encima del verde) que quedó alrededor. */
export function sinRosa(im) {
  const d = im.data;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] && d[i] > d[i + 1] + 40 && d[i + 2] > d[i + 1] + 15) d[i + 3] = 0;
  return im;
}

/** Imagen en memoria: RGBA, 4 bytes por píxel. */
const img = (w, h, data = Buffer.alloc(w * h * 4)) => ({ w, h, data });

async function load(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return img(info.width, info.height, data);
}

/**
 * Quita el fondo: toma su color de las esquinas (Qwen no siempre lo hace magenta exacto; a veces sale rosa) y lo borra
 * desde los bordes hacia adentro, así no se come lo de adentro que se le parezca (el robot coral, por ejemplo). Los
 * huecos cerrados del mismo color (entre un brazo y el cuerpo) se borran con una tolerancia más chica.
 */
export function quitarFondo(im) {
  const d = im.data;
  const at = (x, y) => (y * im.w + x) * 4;
  const corners = [at(0, 0), at(im.w - 1, 0), at(0, im.h - 1), at(im.w - 1, im.h - 1)];
  // Ya viene sin fondo (PNG transparente de verdad): no hay nada que borrar. Si no, el color de las esquinas vacías
  // (suele ser negro) se tomaría como fondo y se comería los contornos oscuros.
  if (corners.filter((i) => d[i + 3] < 40).length >= 2) return im;
  // El color del fondo: el más repetido en todo el borde (no solo las esquinas: una estela o unas chispas pueden caer
  // justo en una esquina y confundirlo). Se agrupan los colores parecidos y se promedia el grupo más grande.
  const groups = new Map();
  const add = (i) => {
    if (d[i + 3] < 40) return;
    const key = ((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4);
    const g = groups.get(key) ?? [0, 0, 0, 0];
    g[0] += d[i];
    g[1] += d[i + 1];
    g[2] += d[i + 2];
    g[3]++;
    groups.set(key, g);
  };
  for (let x = 0; x < im.w; x++) {
    add(at(x, 0));
    add(at(x, im.h - 1));
  }
  for (let y = 1; y < im.h - 1; y++) {
    add(at(0, y));
    add(at(im.w - 1, y));
  }
  const top = [...groups.values()].sort((a, b) => b[3] - a[3])[0] ?? [0, 0, 0, 1];
  const bg = [0, 1, 2].map((c) => Math.round(top[c] / top[3]));
  const dist = (i) => Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]);
  const seen = new Uint8Array(im.w * im.h);
  const stack = [];
  const push = (x, y) => {
    const n = y * im.w + x;
    if (seen[n]) return;
    seen[n] = 1;
    if (dist(n * 4) < 120) stack.push(n);
  };
  for (let x = 0; x < im.w; x++) {
    push(x, 0);
    push(x, im.h - 1);
  }
  for (let y = 0; y < im.h; y++) {
    push(0, y);
    push(im.w - 1, y);
  }
  while (stack.length) {
    const n = stack.pop();
    d[n * 4 + 3] = 0;
    const x = n % im.w;
    const y = (n - x) / im.w;
    if (x > 0) push(x - 1, y);
    if (x < im.w - 1) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y < im.h - 1) push(x, y + 1);
  }
  for (let i = 0; i < d.length; i += 4) if (dist(i) < 40) d[i + 3] = 0;
  return im;
}

/** Caja de lo que no es transparente dentro de un rectángulo (o null si está vacío). */
export function caja(im, x0 = 0, y0 = 0, w = im.w, h = im.h) {
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -1, -1];
  for (let y = y0; y < y0 + h; y++)
    for (let x = x0; x < x0 + w; x++)
      if (im.data[(y * im.w + x) * 4 + 3] > 40) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
  return maxX < 0 ? null : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

function recortar(im, r) {
  const out = img(r.w, r.h);
  for (let y = 0; y < r.h; y++) im.data.copy(out.data, y * r.w * 4, ((r.y + y) * im.w + r.x) * 4, ((r.y + y) * im.w + r.x + r.w) * 4);
  return out;
}

/**
 * Reduce promediando cada bloque (pesado por la opacidad, así el borde no se ensucia de magenta) y después deja
 * cada píxel opaco o transparente.
 */
export function reducir(im, w, h) {
  const out = img(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const sx0 = Math.floor((x * im.w) / w);
      const sx1 = Math.max(sx0 + 1, Math.floor(((x + 1) * im.w) / w));
      const sy0 = Math.floor((y * im.h) / h);
      const sy1 = Math.max(sy0 + 1, Math.floor(((y + 1) * im.h) / h));
      let [r, g, b, a, n] = [0, 0, 0, 0, 0];
      for (let yy = sy0; yy < sy1; yy++)
        for (let xx = sx0; xx < sx1; xx++) {
          const i = (yy * im.w + xx) * 4;
          const al = im.data[i + 3];
          r += im.data[i] * al;
          g += im.data[i + 1] * al;
          b += im.data[i + 2] * al;
          a += al;
          n++;
        }
      const o = (y * w + x) * 4;
      if (a / n < 128) continue;
      out.data[o] = Math.round(r / a);
      out.data[o + 1] = Math.round(g / a);
      out.data[o + 2] = Math.round(b / a);
      out.data[o + 3] = 255;
    }
  return out;
}

function pegar(dst, src, x, y) {
  for (let yy = 0; yy < src.h; yy++)
    for (let xx = 0; xx < src.w; xx++) {
      const i = (yy * src.w + xx) * 4;
      if (!src.data[i + 3]) continue;
      const tx = x + xx;
      const ty = y + yy;
      if (tx < 0 || ty < 0 || tx >= dst.w || ty >= dst.h) continue;
      src.data.copy(dst.data, (ty * dst.w + tx) * 4, i, i + 4);
    }
}

/** Pieza suelta: recorta lo vacío y la encaja en su medida sin deformarla, apoyada abajo y centrada. */
export function pieza(im, name) {
  const [w, h] = PIEZAS[name].map((v) => v * ESCALA);
  if (TEXTURAS.has(name)) return reducir(im, w, h);
  const r = caja(im);
  if (!r) return null;
  const src = recortar(im, r);
  const s = Math.min(w / src.w, h / src.h);
  const sw = Math.max(1, Math.round(src.w * s));
  const sh = Math.max(1, Math.round(src.h * s));
  const out = img(w, h);
  pegar(out, reducir(src, sw, sh), Math.floor((w - sw) / 2), h - sh);
  return out;
}

/** Cuántos píxeles opacos tiene `im` (o un pedazo). */
export function area(im, x0 = 0, y0 = 0, w = im.w, h = im.h) {
  let n = 0;
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (im.data[(y * im.w + x) * 4 + 3]) n++;
  return n;
}

/**
 * Borra la marca de agua de Qwen («✦ Qwen», abajo a la derecha de cada imagen) de un cuadro ya sin fondo: cae dentro
 * del último cuadro de cada fila y, si queda, ese cuadro sale más chico y corrido. Se borra cada grupo de píxeles
 * sueltos (separado del personaje) que esté entero en la franja de abajo a la derecha y sea chico al lado del
 * personaje. Los íconos sobre la cabeza (✓, ?, el lápiz) están arriba: no se tocan.
 */
export function sinMarca(im) {
  const { w, h, data } = im;
  const op = (i) => data[i * 4 + 3] > 40;
  const label = new Int32Array(w * h).fill(-1);
  const groups = [];
  for (let start = 0; start < w * h; start++) {
    if (!op(start) || label[start] >= 0) continue;
    const g = { id: groups.length, n: 0, minX: w, minY: h, maxX: -1, maxY: -1, px: [] };
    const stack = [start];
    label[start] = g.id;
    while (stack.length) {
      const i = stack.pop();
      const x = i % w;
      const y = (i - x) / w;
      g.n++;
      g.px.push(i);
      if (x < g.minX) g.minX = x;
      if (x > g.maxX) g.maxX = x;
      if (y < g.minY) g.minY = y;
      if (y > g.maxY) g.maxY = y;
      // Vecinos a 2 píxeles: une las letras de un mismo trazo, pero no la marca con el personaje
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (label[j] < 0 && op(j)) {
            label[j] = g.id;
            stack.push(j);
          }
        }
    }
    groups.push(g);
  }
  if (groups.length < 2) return im;
  const main = groups.reduce((a, b) => (b.n > a.n ? b : a));
  for (const g of groups) {
    if (g === main) continue;
    // Más alto que ancho, pegado debajo del personaje: es el fuego del propulsor de un robot, no la marca (que queda
    // lejos, en la esquina)
    const cx = (g.minX + g.maxX) / 2;
    if (g.maxY - g.minY > (g.maxX - g.minX) * 1.2 && cx >= main.minX && cx <= main.maxX && g.minY - main.maxY < h * 0.04) continue;
    // Abajo y llegando al borde derecho (en las imágenes cuadradas la marca es más grande y arranca más a la izquierda)
    const enLaEsquina = g.minY > h * 0.8 && (g.minX > w * 0.45 || g.maxX > w * 0.75);
    const chico = g.n < main.n * 0.05;
    const abajoDelPersonaje = g.minY > main.maxY - (main.maxY - main.minY) * 0.1;
    if (enLaEsquina && chico && (abajoDelPersonaje || g.minX > main.maxX)) for (const i of g.px) data[i * 4 + 3] = 0;
  }
  // En las imágenes cuadradas la marca es grande y queda partida en una letra por grupo: los grupos chicos de la franja
  // de abajo que juntos forman una línea ancha y baja (un texto) son la marca. El fuego de un robot es angosto y alto.
  const abajo = groups.filter((g) => g !== main && g.minY > h * 0.85 && g.n < main.n * 0.05);
  if (abajo.length) {
    const minX = Math.min(...abajo.map((g) => g.minX));
    const maxX = Math.max(...abajo.map((g) => g.maxX));
    const minY = Math.min(...abajo.map((g) => g.minY));
    const maxY = Math.max(...abajo.map((g) => g.maxY));
    if (maxX - minX > w * 0.25 && maxY - minY < h * 0.08) for (const g of abajo) for (const i of g.px) data[i * 4 + 3] = 0;
  }
  return im;
}

/**
 * Corta una hoja en `rows` × 4 cuadros y los deja en celdas de `CELDA`, todos con la misma escala.
 *
 * Con `ref` (los píxeles opacos del robot base ya achicado), la escala hace que el robot ocupe lo mismo que el base:
 * Qwen dibuja cada fila con otro zoom y con cosas alrededor (el fuego del propulsor, los brazos arriba, el teclado),
 * así que encajar por el cuadro más alto dejaba las animaciones más chicas que el robot quieto. Sin `ref`, la escala
 * sale del cuadro más alto. En los dos casos, ningún cuadro se sale de su celda.
 */
export function hoja(im, rows, ref = 0, celda = CELDA, alto = ALTO_ROBOT, altoFijo = 0, escala = 0) {
  const CELDA = celda;
  const ALTO_ROBOT = alto;
  const cw = im.w / COLS;
  const ch = im.h / rows;
  const frames = [];
  // A veces Qwen separa los cuadros con una línea fina: esa línea encierra el fondo de cada cuadro y la limpieza de
  // toda la imagen no llega adentro. Por eso cada cuadro se recorta un poco hacia adentro (sin la línea) y se le quita
  // el fondo de nuevo (si ya estaba limpio, queda igual).
  const inset = Math.round(cw * 0.03);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < COLS; c++) {
      const cell = sinMarca(
        quitarFondo(
          recortar(im, { x: Math.round(c * cw) + inset, y: Math.round(r * ch) + inset, w: Math.round(cw) - inset * 2, h: Math.round(ch) - inset * 2 }),
        ),
      );
      const b = caja(cell);
      frames.push(b ? recortar(cell, b) : null);
    }
  const tallest = Math.max(1, ...frames.map((f) => f?.h ?? 0));
  const widest = Math.max(1, ...frames.map((f) => f?.w ?? 0));
  const fits = Math.min((CELDA[1] - 1) / tallest, (CELDA[0] - 2) / widest);
  let s = Math.min(ALTO_ROBOT / tallest, fits);
  const areas = frames
    .filter(Boolean)
    .map((f) => area(f))
    .sort((a, b) => a - b);
  if (ref > 0 && areas.length) s = Math.min(Math.sqrt(ref / areas[Math.floor(areas.length / 2)]), fits);
  // Con `altoFijo` (Vos sentado), el cuadro más alto queda de esa altura: por superficie se vería más grande que parado
  if (altoFijo > 0) s = Math.min(altoFijo / tallest, fits);
  // Con `escala` (Vos: la que iguala su cabeza con la de la fila quieta), esa, si entra en la celda
  if (escala > 0) s = Math.min(escala, fits);
  const out = img(COLS * CELDA[0], rows * CELDA[1]);
  frames.forEach((f, i) => {
    if (!f) return;
    const sw = Math.max(1, Math.round(f.w * s));
    const sh = Math.max(1, Math.round(f.h * s));
    const x = (i % COLS) * CELDA[0] + Math.floor((CELDA[0] - sw) / 2);
    const y = Math.floor(i / COLS) * CELDA[1] + CELDA[1] - 1 - sh;
    pegar(out, reducir(f, sw, sh), x, y);
  });
  return out;
}

/**
 * El sillón con Vos sentado tomando café (`sofa-vos.png`, 4 cuadros): Qwen lo dibuja editando el sillón vacío, así el
 * sillón y la persona calzan siempre. Cada cuadro se achica para que el sillón (la franja de abajo del dibujo) mida lo
 * mismo que la pieza `sofa` (`anchoSillon`) y se centra por el sillón, no por la persona (el brazo con la taza sobresale):
 * así, en el juego, el cuadro va exactamente donde va el sillón vacío. Devuelve los 4 cuadros de `celda` (w × h).
 */
export function sillonOcupado(im, anchoSillon, celda) {
  const [cw, ch] = celda;
  const fw = im.w / COLS;
  const inset = Math.round(fw * 0.03);
  const out = [];
  for (let c = 0; c < COLS; c++) {
    const cell = sinMarca(quitarFondo(recortar(im, { x: Math.round(c * fw) + inset, y: inset, w: Math.round(fw) - inset * 2, h: im.h - inset * 2 })));
    const b = caja(cell);
    if (!b) {
      out.push(img(cw, ch));
      continue;
    }
    const f = recortar(cell, b);
    const y0 = Math.floor(f.h * 0.8);
    const band = caja(f, 0, y0, f.w, f.h - y0) ?? { x: 0, w: f.w };
    const s = Math.min(anchoSillon / band.w, (ch - 1) / f.h);
    const sw = Math.max(1, Math.round(f.w * s));
    const sh = Math.max(1, Math.round(f.h * s));
    const frame = img(cw, ch);
    const x = Math.round(cw / 2 - (band.x + band.w / 2) * s);
    pegar(frame, reducir(f, sw, sh), Math.max(0, Math.min(cw - sw, x)), ch - sh);
    out.push(frame);
  }
  return out;
}

/**
 * El sillón con Vos sentado, una imagen por pose (`sofa-vos-1.png`, `-2`…), cada una editada en Qwen sobre el mismo
 * `sofa.png`: el sillón queda en el mismo lugar de la imagen, así que se le aplica **el mismo recorte y la misma escala
 * que a la pieza `sofa`** y calza justo encima del vacío. Si una imagen no tiene la medida del sillón vacío (Qwen la
 * hizo de otro tamaño), se acomoda como las tiras (`sillonOcupado`). Devuelve un cuadro de `celda` por pose.
 */
export function sillonPorPoses(poses, vacio, anchoSillon, celda) {
  const [cw, ch] = celda;
  const [pw, ph] = PIEZAS.sofa.map((v) => v * ESCALA);
  const r = vacio ? caja(vacio) : null;
  return poses.map((im) => {
    if (!r || im.w !== vacio.w || im.h !== vacio.h) {
      // Otra medida: como una tira de un solo cuadro
      const tira = img(im.w * COLS, im.h);
      pegar(tira, im, 0, 0);
      return sillonOcupado(tira, anchoSillon, celda)[0];
    }
    const e = sinMarca(im);
    const b = caja(e);
    const frame = img(cw, ch);
    if (!b) return frame;
    const sc = Math.min(pw / r.w, ph / r.h);
    const sw = Math.max(1, Math.round(r.w * sc));
    const sh = Math.max(1, Math.round(r.h * sc));
    // Dónde queda el sillón dentro de su pieza (centrado y apoyado abajo) y dónde queda la pieza dentro de la celda
    const px = Math.floor((pw - sw) / 2) + Math.floor((cw - pw) / 2);
    const py = ph - sh + (ch - ph);
    const x = Math.round((b.x - r.x) * sc) + px;
    const y = Math.round((b.y - r.y) * sc) + py;
    pegar(frame, reducir(recortar(e, b), Math.max(1, Math.round(b.w * sc)), Math.max(1, Math.round(b.h * sc))), x, y);
    return frame;
  });
}

/** Piel (cara y manos): para encontrar la cara de Vos y medir su cabeza. */
const esPiel = (r, g, b) => r > 180 && g > 120 && b > 80 && r - b > 35 && r >= g && g > b;

/**
 * La cabeza de Vos: de la punta del pelo al mentón (la mancha de piel más grande es la cara). Es lo que el ojo compara:
 * si Vos sentado y parado tienen la cabeza del mismo tamaño, se ven del mismo tamaño. `null` si no hay cara.
 */
export function medirCabeza(im) {
  const { w, h, data } = im;
  const piel = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) if (data[i * 4 + 3] > 40 && esPiel(data[i * 4], data[i * 4 + 1], data[i * 4 + 2])) piel[i] = 1;
  const visto = new Uint8Array(w * h);
  let cara = null;
  for (let s0 = 0; s0 < w * h; s0++) {
    if (!piel[s0] || visto[s0]) continue;
    const pila = [s0];
    visto[s0] = 1;
    const g = { n: 0, minX: w, maxX: 0, minY: h, maxY: 0 };
    while (pila.length) {
      const i = pila.pop();
      const x = i % w;
      const y = (i - x) / w;
      g.n++;
      if (x < g.minX) g.minX = x;
      if (x > g.maxX) g.maxX = x;
      if (y < g.minY) g.minY = y;
      if (y > g.maxY) g.maxY = y;
      for (const j of [i - 1, i + 1, i - w, i + w]) if (j >= 0 && j < w * h && piel[j] && !visto[j]) (visto[j] = 1), pila.push(j);
    }
    if (!cara || g.n > cara.n) cara = g;
  }
  if (!cara) return null;
  // La punta del pelo: lo opaco que sigue hacia arriba sobre las columnas de la cara
  let top = cara.minY;
  for (let y = cara.minY - 1; y >= 0; y--) {
    let hay = false;
    for (let x = cara.minX; x <= cara.maxX && !hay; x++) hay = data[(y * w + x) * 4 + 3] > 40;
    if (!hay) break;
    top = y;
  }
  return { top, chin: cara.maxY, h: cara.maxY - top + 1 };
}

/**
 * El sillón vacío y el sillón con Vos a **la misma escala que Vos parado**: la escala sale de igualar su cabeza sentado
 * (en las poses) con su cabeza parado (`cabezaParado`, en píxeles del atlas). Todas las imágenes salen de la misma
 * medida, con el sillón centrado y apoyado abajo, así en el juego van en el mismo lugar y Vos no cambia de tamaño al
 * sentarse. Devuelve `{ vacio, poses }` o `null` si no se pudo medir (sin cara).
 */
export function sillonAEscala(vacio, poses, cabezaParado) {
  const r = caja(vacio);
  const cabezas = poses.map(medirCabeza).filter(Boolean);
  if (!r || !cabezas.length || !(cabezaParado > 0)) return null;
  const sentado = cabezas.reduce((a, c) => a + c.h, 0) / cabezas.length;
  const sc = cabezaParado / sentado;
  // Lo que ocupan juntos el sillón y Vos en todas las poses; centrado en el sillón y sin pasar de su base
  let [x0, y0, x1] = [r.x, r.y, r.x + r.w];
  for (const p of poses) {
    const b = caja(p);
    if (!b) continue;
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w);
  }
  const cx = r.x + r.w / 2;
  const mitad = Math.max(cx - x0, x1 - cx);
  const U = { x: Math.floor(cx - mitad), y: y0, w: Math.ceil(mitad * 2), h: r.y + r.h - y0 };
  const W = Math.max(1, Math.round(U.w * sc));
  const H = Math.max(1, Math.round(U.h * sc));
  const encuadrar = (im) => {
    const out = img(U.w, U.h);
    // Copia la región U (lo que cae afuera de la imagen queda transparente)
    for (let y = 0; y < U.h; y++)
      for (let x = 0; x < U.w; x++) {
        const sx = U.x + x;
        const sy = U.y + y;
        if (sx < 0 || sy < 0 || sx >= im.w || sy >= im.h) continue;
        im.data.copy(out.data, (y * U.w + x) * 4, (sy * im.w + sx) * 4, (sy * im.w + sx) * 4 + 4);
      }
    return reducir(out, W, H);
  };
  return { vacio: encuadrar(vacio), poses: poses.map(encuadrar), escala: sc };
}

/**
 * Los 4 cuadros de una fila **ya alineada** (el arte de Blender: la cámara no se mueve, así que cada cuadro ya está en
 * su lugar y a su tamaño), con dónde cae cada recorte dentro de su celda: `x`, `y` y el ancho de la celda (`cw`).
 */
export function cuadrosAlineados(im) {
  const cw = Math.round(im.w / COLS);
  const out = [];
  for (let c = 0; c < COLS; c++) {
    const cell = quitarFondo(recortar(im, { x: c * cw, y: 0, w: cw, h: im.h }));
    const b = caja(cell);
    out.push(b ? { im: recortar(cell, b), x: b.x, y: b.y, cw } : null);
  }
  return out;
}

/** Los 4 cuadros de una fila suelta, limpios y recortados a lo dibujado (como los corta `hoja`). */
export function cuadrosDe(im) {
  const cw = im.w / COLS;
  const inset = Math.round(cw * 0.03);
  const out = [];
  for (let c = 0; c < COLS; c++) {
    const cell = sinMarca(quitarFondo(recortar(im, { x: Math.round(c * cw) + inset, y: inset, w: Math.round(cw) - inset * 2, h: im.h - inset * 2 })));
    const b = caja(cell);
    if (b) out.push(recortar(cell, b));
  }
  return out;
}

function mediana(xs) {
  const v = [...xs].sort((a, b) => a - b);
  return v.length ? v[Math.floor(v.length / 2)] : 0;
}

/** El tamaño de la cabeza en una fila ya armada de la hoja (mediana de sus 4 cuadros), o 0 si no hay cara. */
function cabezaEnHoja(sheet, r, cel) {
  const hs = [0, 1, 2, 3].map((c) => medirCabeza(recortar(sheet, { x: c * cel[0], y: (r - 1) * cel[1], w: cel[0], h: cel[1] }))?.h ?? 0).filter((h) => h > 0);
  return hs.length >= 2 ? mediana(hs) : 0;
}

/** Lo que mide de alto lo dibujado en una fila ya armada (mediana de sus 4 cuadros). */
function altoEnHoja(sheet, r, cel) {
  return mediana([0, 1, 2, 3].map((c) => caja(sheet, c * cel[0], (r - 1) * cel[1], cel[0], cel[1])?.h ?? 0).filter((h) => h > 0));
}

/** La fila de los robots trabajando en su puesto (ver `frameOf` en `sprites.ts`). */
const TRABAJANDO = 2;

/** Filas de espaldas de Vos (sin cara) → su par de frente, del que toman la altura. */
const ESPALDAS = { 3: 2, 12: 11 };

/**
 * El **núcleo** de un cuadro: el círculo más grande que entra en lo dibujado sin nada gordo encima. En un robot (y en
 * Vos) es la cabeza, de frente o de espaldas, y no lo cambian ni la estela del vuelo, ni las chispas, ni los brazos arriba (son más finos).
 * Sirve para dos cosas que la superficie y la caja del dibujo hacen mal: **igualar el tamaño** entre animaciones (con
 * estela, por superficie el robot quedaba chico) y **apoyar todos los cuadros en el mismo punto** (centrando la caja,
 * el cuerpo saltaba de lado cada vez que la estela o un brazo la agrandaban). Devuelve el radio y el centro, en
 * píxeles de `im` (y `alto`, lo que mide el cuerpo sin lo fino), o `null` si está vacío. Con `cerca` (el radio que dieron los otros cuadros de la fila), busca la
 * cabeza de ese tamaño: para el cuadro en que la medida sola eligió otra cosa.
 */
export function nucleo(im, cerca = 0) {
  // Alcanza con verlo en chico (unos 160 píxeles de lado): es una medida, no un dibujo
  const k = Math.max(1, Math.round(Math.max(im.w, im.h) / 160));
  const w = Math.ceil(im.w / k);
  const h = Math.ceil(im.h / k);
  const solido = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) solido[y * w + x] = im.data[(Math.min(im.h - 1, y * k) * im.w + Math.min(im.w - 1, x * k)) * 4 + 3] > 40 ? 1 : 0;
  // Los huecos cerrados (un visor que la limpieza dejó transparente) cuentan como cuerpo: afuera es solo lo que se
  // alcanza desde el borde
  const afuera = new Uint8Array(w * h);
  const pila = [];
  const probar = (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = y * w + x;
    if (solido[i] || afuera[i]) return;
    afuera[i] = 1;
    pila.push(i);
  };
  for (let x = 0; x < w; x++) probar(x, 0), probar(x, h - 1);
  for (let y = 0; y < h; y++) probar(0, y), probar(w - 1, y);
  while (pila.length) {
    const i = pila.pop();
    const x = i % w;
    const y = (i - x) / w;
    probar(x - 1, y), probar(x + 1, y), probar(x, y - 1), probar(x, y + 1);
  }
  // Distancia de cada punto al borde (dos pasadas): su máximo es el radio del círculo más grande
  const d = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) d[i] = afuera[i] ? 0 : 1e6;
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : d[y * w + x]);
  const D2 = Math.SQRT2;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) if (d[y * w + x]) d[y * w + x] = Math.min(d[y * w + x], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + D2, at(x + 1, y - 1) + D2);
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) if (d[y * w + x]) d[y * w + x] = Math.min(d[y * w + x], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + D2, at(x - 1, y + 1) + D2);
  let max = 0;
  for (const v of d) if (v > max) max = v;
  if (!max) return null;
  // De los círculos grandes, el más grande que **no tiene nada gordo encima**: esa es la cabeza. Sin esto, de frente
  // el círculo más grande abarca cabeza y torso juntos y de espaldas solo la cabeza, y las filas de espaldas quedaban
  // más grandes. Lo fino de arriba (antenas, hélices) no cuenta.
  const candidatos = [];
  for (let i = 0; i < w * h; i++) if (d[i] >= max * 0.45) candidatos.push(i);
  candidatos.sort((a, b) => d[b] - d[a]);
  let mejor = candidatos[0];
  const objetivo = cerca / k;
  const parecidos = objetivo > 0 ? candidatos.filter((i) => Math.abs(d[i] - objetivo) <= objetivo * 0.15) : [];
  if (parecidos.length) {
    // Con `cerca`: de los círculos de ese tamaño, el de más arriba (la cabeza es lo más alto de ese grosor)
    mejor = parecidos.reduce((a, b) => (b < a ? b : a));
  } else
    for (const i of candidatos) {
      const r = d[i];
      const x0 = i % w;
      const y0 = (i - x0) / w;
      let libre = true;
      // «Gordo» se mide contra el círculo más grande de todos (no contra el candidato: uno enorme, de cabeza y torso
      // juntos, daría por fino el pedazo de cabeza que le queda arriba)
      for (let y = 0; y < y0 - r * 1.15 && libre; y++)
        for (let x = Math.max(0, Math.round(x0 - r * 0.5)); x <= Math.min(w - 1, Math.round(x0 + r * 0.5)); x++)
          if (d[y * w + x] >= max * 0.18) {
            libre = false;
            break;
          }
      if (libre) {
        mejor = i;
        break;
      }
    }
  const mx = mejor % w;
  const my = (mejor - mx) / w;
  // El radio: el del punto más «adentro» de esa zona (con `cerca`, el elegido puede estar en el borde de la cabeza)
  let R = d[mejor];
  for (let y = Math.max(0, Math.floor(my - R * 0.5)); y <= Math.min(h - 1, Math.ceil(my + R * 0.5)); y++)
    for (let x = Math.max(0, Math.floor(mx - R * 0.5)); x <= Math.min(w - 1, Math.ceil(mx + R * 0.5)); x++) if (d[y * w + x] > R && d[y * w + x] <= d[mejor] * 1.2) R = d[y * w + x];
  // El centro: el de todos los puntos casi igual de «adentro» alrededor (no uno solo, que salta de un cuadro a otro)
  let [n, sx, sy] = [0, 0, 0];
  for (let y = Math.max(0, Math.floor(my - R * 0.5)); y <= Math.min(h - 1, Math.ceil(my + R * 0.5)); y++)
    for (let x = Math.max(0, Math.floor(mx - R * 0.5)); x <= Math.min(w - 1, Math.ceil(mx + R * 0.5)); x++)
      if (d[y * w + x] >= R * 0.9) {
        n++;
        sx += x;
        sy += y;
      }
  // El alto del cuerpo: de lo gordo, sin antenas, chispas ni la punta de la llama
  let [y0, y1] = [h, -1];
  for (let i = 0; i < w * h; i++)
    if (d[i] >= max * 0.18) {
      const y = Math.floor(i / w);
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  return { r: R * k, cx: (sx / n + 0.5) * k, cy: (sy / n + 0.5) * k, alto: Math.max(1, y1 - y0 + 1) * k, abajo: (y1 + 1) * k };
}

/**
 * Los núcleos de los cuadros de una misma animación, en dos pasadas: primero cada uno por su cuenta, y con el radio
 * que salió en la mayoría, de nuevo todos buscando la cabeza de ese tamaño. Así un cuadro en que la medida sola eligió
 * otra cosa (el torso, porque la antena tapaba la cabeza) no queda corrido respecto de los demás.
 */
export function nucleosDe(frames) {
  const ns = frames.map((f) => nucleo(f));
  const rs = ns.filter(Boolean).map((n) => n.r);
  if (rs.length < 2) return ns;
  const medio = mediana(rs);
  return frames.map((f, i) => nucleo(f, medio) ?? ns[i]);
}

/**
 * Pega `src` en la celda que empieza en (cx0, 0) de `dst`, con su esquina en (x, y) de la celda. Lo que se sale de la
 * celda se corta, pero no de golpe: cerca del borde por donde se sale, los píxeles se van raleando (una estela larga
 * termina en chispas, no en una línea recta).
 */
function pegarEnCelda(dst, src, cx0, celda, x, y) {
  const M = 10;
  const sale = { izq: x < 0, der: x + src.w > celda[0], arr: y < 0, aba: y + src.h > celda[1] };
  for (let yy = 0; yy < src.h; yy++)
    for (let xx = 0; xx < src.w; xx++) {
      const i = (yy * src.w + xx) * 4;
      if (!src.data[i + 3]) continue;
      const tx = x + xx;
      const ty = y + yy;
      if (tx < 0 || ty < 0 || tx >= celda[0] || ty >= celda[1]) continue;
      const borde = Math.min(sale.izq ? tx : M, sale.der ? celda[0] - 1 - tx : M, sale.arr ? ty : M, sale.aba ? celda[1] - 1 - ty : M);
      if (borde < M && (tx * 7 + ty * 13) % M >= borde) continue;
      src.data.copy(dst.data, (ty * dst.w + cx0 + tx) * 4, i, i + 4);
    }
}

/**
 * Una fila de la hoja a partir de sus cuadros ya cortados (`cuadrosDe`), todos a la misma `escala` (o una por cuadro). `anclas[i]` dice qué
 * punto del cuadro (en sus píxeles) va al centro de la celda (`x`) y, si trae `destY`, a qué altura de la celda va su
 * `y` (los robots, que flotan: la cabeza siempre a la misma altura); sin `destY`, apoyado abajo (Vos, que pisa el
 * suelo). Con `entero`, el cuadro no se sale de la celda por los costados.
 */
export function armarFila(frames, escala, celda = CELDA, anclas = [], entero = false) {
  const out = img(COLS * celda[0], celda[1]);
  frames.slice(0, COLS).forEach((f, i) => {
    if (!f) return;
    const s = Array.isArray(escala) ? escala[i] : escala;
    const sw = Math.max(1, Math.round(f.w * s));
    const sh = Math.max(1, Math.round(f.h * s));
    const a = anclas[i];
    let x = Math.round(celda[0] / 2 - (a ? a.x * s : sw / 2));
    if (entero && sw <= celda[0] - 2) x = Math.max(1, Math.min(celda[0] - 1 - sw, x));
    const y = a && a.destY != null ? Math.round(a.destY - a.y * s) : celda[1] - 1 - sh;
    pegarEnCelda(out, reducir(f, sw, sh), i * celda[0], celda, x, y);
  });
  return out;
}

/**
 * Lleva un cuadro de Vos «alto» a las proporciones de Vos quieto: la cabeza queda igual y el cuerpo (del mentón para
 * abajo) se achica `k` veces hacia el cuello. Qwen dibuja a Vos caminando con el cuerpo más largo que parado (el mismo
 * tamaño de cabeza, un cuarto más de alto): sin esto, al arrancar a caminar pegaba un estirón.
 */
export function proporcionar(f, menton, k) {
  if (!(k > 0) || k > 0.97 || menton <= 0 || menton >= f.h - 1) return f;
  // El cuello: el centro de lo dibujado justo debajo del mentón
  let [n, sx] = [0, 0];
  for (let y = menton; y < Math.min(f.h, menton + Math.max(2, Math.round(f.h * 0.02))); y++)
    for (let x = 0; x < f.w; x++)
      if (f.data[(y * f.w + x) * 4 + 3] > 40) {
        n++;
        sx += x;
      }
  const nx = n ? sx / n : f.w / 2;
  const h = menton + Math.ceil((f.h - menton) * k);
  const out = img(f.w, h);
  f.data.copy(out.data, 0, 0, menton * f.w * 4);
  for (let y = menton; y < h; y++) {
    const sy = Math.min(f.h - 1, Math.round(menton + (y - menton) / k));
    for (let x = 0; x < f.w; x++) {
      const px = Math.round(nx + (x - nx) / k);
      if (px < 0 || px >= f.w) continue;
      f.data.copy(out.data, (y * f.w + x) * 4, (sy * f.w + px) * 4, (sy * f.w + px) * 4 + 4);
    }
  }
  const b = caja(out);
  return b ? recortar(out, b) : out;
}

/** Una sola pose (el robot base) repetida en los 4 cuadros de una fila, a la misma escala que las hojas. */
export function quieto(im, celda = CELDA, alto = ALTO_ROBOT) {
  const CELDA = celda;
  const ALTO_ROBOT = alto;
  const r = caja(im);
  const out = img(COLS * CELDA[0], CELDA[1]);
  if (!r) return out;
  const f = recortar(im, r);
  const s = Math.min(ALTO_ROBOT / f.h, (CELDA[0] - 2) / f.w);
  const sw = Math.max(1, Math.round(f.w * s));
  const sh = Math.max(1, Math.round(f.h * s));
  const pose = reducir(f, sw, sh);
  for (let c = 0; c < COLS; c++) pegar(out, pose, c * CELDA[0] + Math.floor((CELDA[0] - sw) / 2), CELDA[1] - 1 - sh);
  return out;
}

/** Acomoda las imágenes en filas (de la más alta a la más baja) y devuelve el atlas y dónde quedó cada una. */
function empacar(items, ancho = 2048) {
  const sorted = [...items].sort((a, b) => b.im.h - a.im.h);
  const pos = {};
  let [x, y, rowH] = [0, 0, 0];
  for (const it of sorted) {
    if (x + it.im.w > ancho) [x, y, rowH] = [0, y + rowH + 1, 0];
    pos[it.name] = { x, y, w: it.im.w, h: it.im.h };
    x += it.im.w + 1;
    rowH = Math.max(rowH, it.im.h);
  }
  const atlas = img(ancho, Math.max(1, y + rowH));
  for (const it of sorted) pegar(atlas, it.im, pos[it.name].x, pos[it.name].y);
  return { atlas, pos };
}

async function main() {
  const pngsDe = (dir) => (dir && existsSync(dir) ? readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".png")) : []);
  const files = [...new Set([...pngsDe(RAW), ...pngsDe(ENCIMA)])].sort();
  const items = [];
  /** hoja (`robot-N` o `vos-hoja`) → filas sueltas (1..9), la hoja entera y la pose base */
  const robots = new Map();
  /** `sofa-vos.png`, si está (se arma al final, con el sillón vacío). */
  let sofaVos = null;
  /** `sofa-vos-1.png`, `-2`…: una pose por imagen, editadas sobre `sofa.png`. */
  const sofaPoses = new Map();
  const sheetOf = (key) => robots.get(key) ?? robots.set(key, { sheet: null, rows: new Map(), base: null }).get(key);
  for (const f of files) {
    const name = f.slice(0, -4).toLowerCase();
    // Referencia de estilo para Qwen, no va al juego
    if (name === "estilo") continue;
    const m = /^robot-(\d+)(?:-fila-([1-9])|-(base))?$/.exec(name);
    if (m) {
      const p = sheetOf(`robot-${m[1]}`);
      if (m[2]) p.rows.set(Number(m[2]), ruta(f));
      else if (m[3]) p.base = ruta(f);
      else p.sheet = ruta(f);
      continue;
    }
    // Vos animado: sus filas arman una hoja como la de un robot (`vos-hoja`); `vos.png` sigue siendo la pieza quieta
    // y además le da el tamaño a la hoja (como el robot base)
    const v = /^vos-fila-([1-9]|1[0-6])$/.exec(name);
    if (v) {
      sheetOf("vos-hoja").rows.set(Number(v[1]), ruta(f));
      continue;
    }
    // El robot de limpieza: su hoja (`limpieza`) con su propia medida (`HOJAS`)
    const l = /^limpieza-(?:fila-([1-4])|(base))$/.exec(name);
    if (l) {
      const p = sheetOf("limpieza");
      if (l[1]) p.rows.set(Number(l[1]), ruta(f));
      else p.base = ruta(f);
      continue;
    }
    if (name === "vos") sheetOf("vos-hoja").base = ruta(f);
    // El sillón con Vos sentado: se arma al final, con la medida del sillón vacío
    const sv = /^sofa-vos(?:-([1-4]))?$/.exec(name);
    if (sv) {
      if (sv[1]) sofaPoses.set(Number(sv[1]), ruta(f));
      else sofaVos = ruta(f);
      continue;
    }
    if (!PIEZAS[name]) {
      console.warn(`· ${f}: no es una pieza del pedido, la salteo`);
      continue;
    }
    let clean = quitarFondo(await load(ruta(f)));
    if (name === "sofa") clean = sinMarca(clean);
    if (SIN_ROSA.has(name)) sinRosa(clean);
    const out = pieza(clean, name);
    if (out) items.push({ name, im: out });
    else console.warn(`· ${f}: quedó vacía (¿todo magenta?), la salteo`);
  }

  // El sillón con Vos sentado: 4 piezas (`sofa-vos-1` a `-4`) del ancho del sillón vacío (o el de su medida, si no hay)
  const hojas = {};
  /** Vos viene de Blender: sentado se dibuja con su fila 10 sobre el sillón (no con las imágenes de Qwen del sillón con él) */
  let vosAlineado = false;
  /** hoja → su celda en píxeles del juego, si no es la común */
  const celdas = Object.fromEntries(Object.entries(HOJAS).map(([k, v]) => [k, v.celda]));
  for (const [key, p] of [...robots].sort((a, b) => (Number(a[0].replace(/\D/g, "")) || 0) - (Number(b[0].replace(/\D/g, "")) || 0))) {
    // Vos sin animaciones: alcanza con la pieza `vos`
    if (key === "vos-hoja" && !p.rows.size) continue;
    const cfg = HOJAS[key];
    // Los robots del equipo (con su fila 1, la quieta): todo se iguala y se apoya por el núcleo, en su celda grande
    const porNucleo = key.startsWith("robot-") && p.rows.has(1) && !p.sheet;
    const cel = cfg ? cfg.celda.map((v) => v * ESCALA) : porNucleo ? CELDA_ROBOT : CELDA;
    if (porNucleo) celdas[key] = CELDA_ROBOT.map((v) => v / ESCALA);
    const alto = cfg ? cfg.alto * ESCALA : ALTO_ROBOT;
    // Vos tiene una fila más: sentado en el sillón con su café (la 10)
    const nFilas = cfg?.filas ?? (key === "vos-hoja" ? Math.min(FILAS_VOS, Math.max(FILAS, ...p.rows.keys())) : FILAS);
    const sheet = img(COLS * cel[0], nFilas * cel[1]);
    const filas = [];
    // El tamaño de referencia: el robot base (o, si no está, la fila 1, flotando), así todas las filas lo igualan
    const base = p.base ? quieto(quitarFondo(await load(p.base)), cel, alto) : null;
    let ref = base ? area(base, 0, 0, cel[0], cel[1]) : 0;
    if (!ref && p.rows.has(1)) {
      const row1 = hoja(quitarFondo(await load(p.rows.get(1))), 1, 0, cel, alto);
      const all = [0, 1, 2, 3].map((c) => area(row1, c * cel[0], 0, cel[0], cel[1])).sort((a, b) => a - b);
      ref = all[2];
    }
    if (p.sheet) {
      pegar(sheet, hoja(quitarFondo(await load(p.sheet)), nFilas, ref, cel, alto), 0, 0);
      for (let r = 1; r <= nFilas; r++) filas.push(r);
    }
    // Una fila suelta reemplaza la de la hoja (sirve para corregir una sola animación)
    // Vos: cada fila se iguala por el tamaño de la cabeza con la fila quieta (la 1), no por superficie (con los brazos
    // arriba o las piernas abiertas, por superficie quedaba más chico o más grande). Las de espaldas (sin cara), por la
    // altura de su par de frente.
    let cabezaRef = 0;
    // Robots: el radio del núcleo y su altura en la celda salen de la fila quieta armada como siempre (a la medida
    // del robot base, apoyada abajo); después todas las filas, también esa, se arman con ese radio y esa altura
    let nucleoRef = null;
    if (porNucleo) {
      const row1 = hoja(quitarFondo(await load(p.rows.get(1))), 1, ref, cel, alto);
      const ns = nucleosDe([0, 1, 2, 3].map((c) => recortar(row1, { x: c * cel[0], y: 0, w: cel[0], h: cel[1] }))).filter(Boolean);
      if (ns.length) nucleoRef = { r: mediana(ns.map((n) => n.r)), y: mediana(ns.map((n) => n.cy)), alto: mediana(ns.map((n) => n.alto)) };
    }
    // Vos: cuánto mide el cuerpo por cada cabeza en la fila quieta (para llevar las demás a esa proporción)
    let cuerpoRef = 0;
    const proporcion = {};
    const pegarFila = (r, row) => {
      for (let i = (r - 1) * cel[1] * sheet.w * 4, j = 0; j < row.data.length; i++, j++) sheet.data[i] = row.data[j];
      if (!filas.includes(r)) filas.push(r);
    };
    // Arte ya alineado (el de Blender deja `robot-N.json` al lado de sus filas, con cuánto mide una unidad del modelo
    // y dónde cae el piso): una sola escala para todos los robots y cada cuadro donde lo dejó la cámara. No hay nada
    // que medir ni corregir.
    const ficha = key === "vos-hoja" ? "vos.json" : porNucleo || key === "limpieza" ? `${key}.json` : "";
    const aline = ficha && existsSync(ruta(ficha)) ? JSON.parse(readFileSync(ruta(ficha), "utf8")) : null;
    const esVos = key === "vos-hoja";
    if (esVos && aline?.alineado) vosAlineado = true;
    for (const [r, file] of [...p.rows].sort((a, b) => a[0] - b[0])) {
      const raw = quitarFondo(await load(file));
      if (aline?.alineado && aline.px_por_unidad > 0) {
        const cs = cuadrosAlineados(raw);
        if (cs.every(Boolean)) {
          const unidad = esVos ? UNIDAD_VOS : key === "limpieza" ? UNIDAD_LIMPIEZA : UNIDAD_ROBOT;
          const s = (unidad * ESCALA) / aline.px_por_unidad;
          // El punto de apoyo: el centro de la celda cruda y el piso del modelo, un poco arriba del borde de la celda (la
          // mano de adelante y la punta de la llama, o la punta del zapato de Vos, quedan por debajo de ese piso en la
          // vista del juego)
          const margen = (esVos ? 3 : key === "limpieza" ? 7 : 6) * ESCALA;
          pegarFila(r, armarFila(cs.map((c) => c.im), s, cel, cs.map((c) => ({ x: c.cw / 2 - c.x, y: aline.piso - c.y, destY: cel[1] - 1 - margen }))));
          continue;
        }
      }
      if (nucleoRef) {
        const crudos = cuadrosDe(raw);
        const ns = nucleosDe(crudos);
        if (crudos.length === COLS && ns.every(Boolean)) {
          // Una sola escala para toda la fila: así el robot no late de un cuadro a otro
          let s = nucleoRef.r / mediana(ns.map((n) => n.r));
          // Trabajando (de espaldas, en su puesto): además, un tope por el alto del cuerpo. Qwen suele dibujarlo ahí con
          // la cabeza más chica respecto del cuerpo, y por la cabeza sola quedaba un gigante al lado de los demás. En
          // las otras filas no: la llama, la estela y las chispas alargan el cuerpo y el tope lo achicaría.
          if (r === TRABAJANDO) s = Math.min(s, (nucleoRef.alto * 1.12) / mediana(ns.map((n) => n.alto)));
          pegarFila(r, armarFila(crudos, s, cel, ns.map((n) => ({ x: n.cx, y: n.cy, destY: nucleoRef.y }))));
          continue;
        }
      }
      if (key === "vos-hoja") {
        let crudos = cuadrosDe(raw);
        // De espaldas no hay cara (la piel que se ve es la nuca o una mano): no se mide
        const cabezas = crudos.map((f) => (ESPALDAS[r] ? null : medirCabeza(f)));
        const conCara = cabezas.filter(Boolean);
        if (crudos.length === COLS && (r === 1 || cabezaRef)) {
          // Las proporciones: cuerpo por cabeza, contra la fila quieta. Las de espaldas, las de su par de frente
          const cabeza = conCara.length >= 2 ? mediana(conCara.map((c) => c.h)) : 0;
          const cuerpo = cabeza ? mediana(crudos.map((f, i) => (cabezas[i] ? (f.h - cabezas[i].chin) / cabezas[i].h : 0)).filter((v) => v > 0)) : 0;
          if (r === 1) cuerpoRef = cuerpo;
          else if (cuerpo && cuerpoRef && r !== SENTADO && r !== 7) {
            const k = cuerpoRef / cuerpo;
            proporcion[r] = { k, menton: mediana(crudos.map((f, i) => (cabezas[i] ? cabezas[i].chin / f.h : 0)).filter((v) => v > 0)) };
            crudos = crudos.map((f, i) => (cabezas[i] ? proporcionar(f, cabezas[i].chin, k) : f));
            console.log(`· vos fila ${r}: cuerpo × ${k.toFixed(2)}`);
          } else if (!cabeza && proporcion[ESPALDAS[r]]) {
            const par = proporcion[ESPALDAS[r]];
            crudos = crudos.map((f) => proporcionar(f, Math.round(f.h * par.menton), par.k));
          }
          let s = 0;
          if (r === 1) {
            // La fila quieta, a la medida de siempre (la de `vos.png`)
            const vieja = hoja(raw, 1, ref, cel, alto);
            s = altoEnHoja(vieja, 1, cel) / mediana(crudos.map((f) => f.h));
          } else if (cabeza) s = cabezaRef / cabeza;
          else if (ESPALDAS[r] && filas.includes(ESPALDAS[r])) s = altoEnHoja(sheet, ESPALDAS[r], cel) / mediana(crudos.map((f) => f.h));
          if (s) {
            s = Math.min(s, (cel[1] - 1) / Math.max(...crudos.map((f) => f.h)), (cel[0] - 2) / Math.max(...crudos.map((f) => f.w)));
            // De costado, por el centro de la cabeza (el núcleo): caminando, la caja cambia con cada zancada
            const ns = nucleosDe(crudos);
            pegarFila(r, armarFila(crudos, s, cel, ns.map((n) => (n ? { x: n.cx, y: n.cy } : undefined)), true));
            if (r === 1) cabezaRef = cabezaEnHoja(sheet, 1, cel);
            continue;
          }
        }
      }
      let escala = 0;
      let altoFijo = 0;
      if (key === "vos-hoja" && r !== 1 && cabezaRef) {
        const crudos = cuadrosDe(raw);
        const cabezas = crudos.map(medirCabeza).filter(Boolean).map((c) => c.h);
        if (cabezas.length >= 2) escala = cabezaRef / mediana(cabezas);
        else if (ESPALDAS[r] && filas.includes(ESPALDAS[r])) escala = altoEnHoja(sheet, ESPALDAS[r], cel) / mediana(crudos.map((f) => f.h));
      }
      // Sin cara para medir: sentado, el 90% de lo que mide parado (así la cabeza queda parecida)
      if (!escala && r === SENTADO) altoFijo = Math.round((caja(sheet, 0, 0, sheet.w, cel[1])?.h ?? 0) * 0.9);
      const row = hoja(raw, 1, ref, cel, alto, altoFijo, escala);
      for (let i = (r - 1) * cel[1] * sheet.w * 4, j = 0; j < row.data.length; i++, j++) sheet.data[i] = row.data[j];
      if (!filas.includes(r)) filas.push(r);
      if (key === "vos-hoja" && r === 1) cabezaRef = cabezaEnHoja(sheet, 1, cel);
    }
    // Solo el robot base (todavía sin animaciones): queda quieto en la fila 1; el juego lo hace flotar
    if (!filas.length && base) {
      pegar(sheet, base, 0, 0);
      filas.push(1);
    }
    if (!filas.length) continue;
    items.push({ name: key, im: sheet });
    hojas[key] = filas.sort((a, b) => a - b);
  }

  // El sillón con Vos sentado (y el vacío, a la misma escala): después de las hojas, porque la escala sale de Vos parado
  if ((sofaPoses.size || sofaVos) && !vosAlineado) {
    const celda = CELDA_SILLON.map((v) => v * ESCALA);
    let cuadros = null;
    if (sofaPoses.size && existsSync(ruta("sofa.png"))) {
      // Sin el rosado que deja el fondo magenta mezclado con la luz de abajo (el sillón y Vos no tienen rosa propio)
      const vacio = sinRosa(sinMarca(quitarFondo(await load(ruta("sofa.png")))));
      const poses = await Promise.all([...sofaPoses].sort((a, b) => a[0] - b[0]).map(async ([, f]) => sinRosa(sinMarca(quitarFondo(await load(f))))));
      // La cabeza de Vos parado, en el atlas: el primer cuadro de su fila quieta
      const hojaVos = items.find((it) => it.name === "vos-hoja")?.im;
      const cabezaParado = hojaVos ? medirCabeza(recortar(hojaVos, { x: 0, y: 0, w: CELDA[0], h: CELDA[1] }))?.h : 0;
      const a = sillonAEscala(vacio, poses, cabezaParado);
      if (a) {
        // El sillón vacío pasa a tener esta misma medida (reemplaza al de la medida fija)
        const i = items.findIndex((it) => it.name === "sofa");
        if (i >= 0) items[i] = { name: "sofa", im: a.vacio };
        else items.push({ name: "sofa", im: a.vacio });
        cuadros = a.poses;
        console.log(`· el sillón con Vos: a la escala de Vos parado (${Math.round(a.vacio.w / ESCALA)} × ${Math.round(a.vacio.h / ESCALA)})`);
      } else {
        const pieza = items.find((it) => it.name === "sofa")?.im;
        cuadros = sillonPorPoses(poses, vacio, (pieza && caja(pieza)?.w) || PIEZAS.sofa[0] * ESCALA, celda);
        console.warn("· sofa-vos: no encontré la cara de Vos para medirlo; queda a la medida del sillón");
      }
    } else {
      const pieza = items.find((it) => it.name === "sofa")?.im;
      cuadros = sillonOcupado(quitarFondo(await load(sofaVos ?? [...sofaPoses.values()][0])), (pieza && caja(pieza)?.w) || PIEZAS.sofa[0] * ESCALA, celda);
    }
    // Siempre 4 cuadros: con menos poses, se repiten en orden (1, 2, 1, 2). Con Vos de Blender no van: ese Vos sentado
    // es otro dibujo, y el juego usa su fila 10
    if (!vosAlineado) for (let i = 0; i < 4; i++) items.push({ name: `sofa-vos-${i + 1}`, im: cuadros[i % cuadros.length] });
  }

  if (!items.length) {
    writeFileSync(OUT, VACIO);
    console.log("No hay arte en art/raw/: atlas.ts queda vacío (la Oficina dibuja con código).");
    return;
  }
  const { atlas, pos } = empacar(items);
  const png = await sharp(atlas.data, { raw: { width: atlas.w, height: atlas.h, channels: 4 } }).png({ compressionLevel: 9, palette: true, colors: COLORES, dither: 0 }).toBuffer();
  const robotsOut = Object.fromEntries(Object.entries(hojas).map(([k, filas]) => [k, { ...pos[k], filas, ...(celdas[k] ? { celda: celdas[k] } : {}) }]));
  const piezas = Object.fromEntries(Object.entries(pos).filter(([k]) => !hojas[k]));
  writeFileSync(
    OUT,
    `${CABECERA}export const ATLAS: Atlas | null = ${JSON.stringify(
      { src: `data:image/png;base64,${png.toString("base64")}`, escala: ESCALA, piezas, robots: robotsOut },
      null,
      1,
    )};\n`,
  );
  const nRobots = Object.keys(hojas).filter((k) => k.startsWith("robot-")).length;
  console.log(`Listo: ${Object.keys(piezas).length} piezas, ${nRobots} robots${hojas["vos-hoja"] ? ", Vos animado" : ""}${hojas.limpieza ? ", el robot de limpieza" : ""} en art/atlas.ts (${Math.round(png.length / 1024)} KB).`);
  for (const name of Object.keys(PIEZAS)) if (!piezas[name]) console.log(`  falta ${name}.png (se dibuja con código)`);
}

const CABECERA = `// Generado por art/clean.mjs a partir de art/raw/ (no editar a mano).
import type { Atlas } from "../sprites";

`;
const VACIO = `${CABECERA}export const ATLAS: Atlas | null = null;\n`;

// Corre solo si se lo llama directo (las pruebas lo importan para usar las funciones)
const direct = process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (direct) await main();
