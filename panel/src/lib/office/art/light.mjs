/**
 * Arma el arte de la **oficina clara** (`art/atlas-clara.ts`) con lo que dejan `art/blender/oficina_clara.py` (los
 * muebles, en `art/blender/raw-clara/`) y `art/blender/persona.py` (las personas, en `art/blender/raw-personas/`):
 *
 * - Los **muebles**, recortados y achicados a la medida del juego, con el punto del piso por el que se ubican
 *   (`ox`, `oy`: dónde cae su origen dentro del dibujo, en píxeles del juego). Del escritorio, además, las esquinas
 *   de las pantallas de sus monitores (desde ese mismo origen).
 * - Las **personas**: una hoja por cada cuerpo vestido (`<cuerpo>-<arriba>-<abajo>`) y una por cada peinado, todas con
 *   las mismas celdas y las mismas filas. Salen con colores **marcadores** (piel, pelo, ropa de arriba, de abajo y
 *   calzado) que el juego cambia por los elegidos (`people.ts`). Cada hoja es una imagen aparte: se cargan solo las
 *   que hacen falta (en un celular, todas juntas son demasiada memoria).
 *
 * Va aparte del atlas de la Oficina (`atlas.ts`): la oficina clara solo se baja si alguien la abre.
 *
 * Uso (desde `panel/`):  node src/lib/office/art/light.mjs
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const HERE = dirname(fileURLToPath(import.meta.url));
const MUEBLES = join(HERE, "blender", "raw-clara");
const PERSONAS = join(HERE, "blender", "raw-personas");
const OUT = join(HERE, "atlas-clara.ts");
/** Píxeles del atlas por cada píxel del juego. */
const ESCALA = 2;
/** Los renders salen a 4 veces la medida del atlas. */
const SOBRA = 4;

async function muebles() {
  const datos = JSON.parse(readFileSync(join(MUEBLES, "clara.json"), "utf8"));
  const partes = [];
  for (const [nombre, info] of Object.entries(datos.piezas)) {
    const file = join(MUEBLES, `${nombre}.png`);
    const { data, info: im } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let [x0, y0, x1, y1] = [im.width, im.height, -1, -1];
    for (let y = 0; y < im.height; y++)
      for (let x = 0; x < im.width; x++)
        if (data[(y * im.width + x) * 4 + 3] > 8) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
    if (x1 < 0) throw new Error(`${file} está vacía`);
    // Al múltiplo de `SOBRA`, así achicar no corre el dibujo medio píxel
    x0 -= x0 % SOBRA;
    y0 -= y0 % SOBRA;
    const w = Math.ceil((x1 - x0 + 1) / SOBRA);
    const h = Math.ceil((y1 - y0 + 1) / SOBRA);
    const buf = await sharp(file)
      .extract({ left: x0, top: y0, width: Math.min(w * SOBRA, im.width - x0), height: Math.min(h * SOBRA, im.height - y0) })
      .resize(w, h, { kernel: "lanczos3", fit: "fill" })
      .png()
      .toBuffer();
    const juego = ([x, y]) => [+((x - x0) / SOBRA / ESCALA).toFixed(2), +((y - y0) / SOBRA / ESCALA).toFixed(2)];
    const [ox, oy] = juego(info.origen);
    const pieza = { nombre, buf, w, h, ox, oy };
    // Las pantallas, desde el origen del mueble
    if (info.pantallas) pieza.pantallas = info.pantallas.map((q) => q.map((p) => juego(p)).map(([x, y]) => [+(x - ox).toFixed(2), +(y - oy).toFixed(2)]));
    partes.push(pieza);
  }
  return partes;
}

async function personas() {
  const file = join(PERSONAS, "personas.json");
  // (`personas.json` lo escribe persona.py al terminar: sin él, lo de siempre, para probar con lo que ya salió)
  const datos = existsSync(file)
    ? JSON.parse(readFileSync(file, "utf8"))
    : { celda: [96, 128], filas: [1, 2, 3, 4, 5, 6, 7, 8, 9], cuerpos: ["a", "b"], arribas: ["remera", "camisa", "saco", "buzo"], abajos: ["pantalon", "short", "pollera"], pelos: ["corto", "rapado", "largo", "colita", "rodete", "rulos", "melena"], marcadores: { piel: [0.85, 0.25, 0.85], pelo: [0.25, 0.8, 0.25], arriba: [0.9, 0.25, 0.25], abajo: [0.25, 0.35, 0.9], calzado: [0.85, 0.8, 0.2] } };
  const [cw, ch] = datos.celda;
  const hojas = [];
  const nombres = [];
  for (const c of datos.cuerpos) for (const a of datos.arribas) for (const b of datos.abajos) nombres.push([`${c}-${a}-${b}`, `persona-${c}-${a}-${b}`]);
  for (const p of datos.pelos) nombres.push([`pelo-${p}`, `pelo-${p}`]);
  for (const [clave, archivo] of nombres) {
    if (datos.filas.some((f) => !existsSync(join(PERSONAS, `${archivo}-fila-${f}.png`)))) {
      console.warn(`(todavía no está ${archivo}: sin esa hoja)`);
      continue;
    }
    const filas = [];
    for (const f of datos.filas) {
      const tira = join(PERSONAS, `${archivo}-fila-${f}.png`);
      if (!existsSync(tira)) throw new Error(`Falta ${tira}`);
      filas.push({ input: await sharp(tira).resize(cw * 4, ch, { kernel: "lanczos3", fit: "fill" }).png().toBuffer(), left: 0, top: filas.length * ch });
    }
    // Cada hoja va como su propia imagen (el juego carga solo las de las personas que hay en el equipo). Son pocos
    // colores planos: con paleta pesa mucho menos y los marcadores siguen reconociéndose por su tono
    const buf = await sharp({ create: { width: cw * 4, height: ch * datos.filas.length, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite(filas)
      .png()
      .toBuffer()
      .then((b) => sharp(b).png({ palette: true, colours: 160, compressionLevel: 9 }).toBuffer());
    hojas.push({ nombre: clave, buf, w: cw * 4, h: ch * datos.filas.length });
  }
  return { datos, hojas };
}

async function main() {
  const piezas = await muebles();
  const gente = await personas();
  // Estantes: se van acomodando de izquierda a derecha y, cuando no entra, en el renglón que sigue
  const ANCHO = 2048;
  let x = 0;
  let y = 0;
  let alto = 0;
  const capas = [];
  const lugar = (p) => {
    if (x + p.w > ANCHO) {
      x = 0;
      y += alto + 2;
      alto = 0;
    }
    const r = { x, y, w: p.w, h: p.h };
    capas.push({ input: p.buf, left: x, top: y });
    x += p.w + 2;
    alto = Math.max(alto, p.h);
    return r;
  };
  const atlas = { src: "", escala: ESCALA, piezas: {}, personas: { celda: [gente.datos.celda[0] / ESCALA, gente.datos.celda[1] / ESCALA], filas: gente.datos.filas, cuerpos: gente.datos.cuerpos, arribas: gente.datos.arribas, abajos: gente.datos.abajos, pelos: gente.datos.pelos, marcadores: gente.datos.marcadores, hojas: {} } };
  for (const p of piezas) {
    atlas.piezas[p.nombre] = { ...lugar(p), ox: p.ox, oy: p.oy, ...(p.pantallas ? { pantallas: p.pantallas } : {}) };
  }
  for (const h of gente.hojas) atlas.personas.hojas[h.nombre] = { src: `data:image/png;base64,${h.buf.toString("base64")}`, w: h.w, h: h.h };
  const png = await sharp({ create: { width: ANCHO, height: y + alto, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(capas)
    .png({ compressionLevel: 9 })
    .toBuffer();
  atlas.src = `data:image/png;base64,${png.toString("base64")}`;
  writeFileSync(
    OUT,
    `// Generado por art/light.mjs a partir de art/blender/raw-clara/ y art/blender/raw-personas/ (no editar a mano).\nimport type { LightAtlas } from "../people";\n\nexport const CLARA: LightAtlas = ${JSON.stringify(atlas, null, 1)};\n`,
  );
  const kb = gente.hojas.reduce((n, h) => n + h.buf.length, 0) / 1024;
  console.log(`oficina clara: muebles ${ANCHO} × ${y + alto} px, ${(png.length / 1024).toFixed(0)} KB · ${gente.hojas.length} hojas de personas, ${kb.toFixed(0)} KB → ${OUT}`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
