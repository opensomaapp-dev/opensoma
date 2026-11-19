/**
 * Arma el arte del **edificio** (`art/building-atlas.ts`) con lo que deja `art/blender/edificio.py` en
 * `art/blender/raw/`: las cinco piezas (`edificio-base`, `-piso`, `-techo`, `-cabina`, `-dron`) recortadas, achicadas a la
 * medida del juego y pegadas en una sola imagen, más lo que el juego necesita para apilarlas: dónde cae el origen del
 * modelo dentro de cada pieza y cuántos píxeles del juego mide una unidad del modelo hacia cada lado.
 *
 * Va aparte del atlas de la Oficina (`atlas.ts`) a propósito: el edificio solo se baja si el proyecto tiene varias
 * oficinas, y rehacerlo no toca los colores del resto del arte.
 *
 * Con `--clara` arma el del edificio de la oficina clara (`art/building-atlas-clara.ts`, con `claro: true`) a partir de
 * `edificio-clara-*.png`.
 *
 * Uso (desde `panel/`):  node src/lib/office/art/building.mjs [--clara]
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const HERE = dirname(fileURLToPath(import.meta.url));
const RAW = join(HERE, "blender", "raw");
const CLARA = process.argv.includes("--clara");
const PREFIJO = CLARA ? "edificio-clara" : "edificio";
const OUT = join(HERE, CLARA ? "building-atlas-clara.ts" : "building-atlas.ts");
/** Píxeles del atlas por cada píxel del juego (como el atlas de la Oficina). */
const ESCALA = 2;
/** Cuántos píxeles del juego mide, a lo ancho, una unidad del modelo hacia +X (la mitad de una baldosa de 32 × 16). */
const UNIDAD = 16;
const PIEZAS = ["base", "piso", "techo", "cabina", "dron"];

async function main() {
  const datos = JSON.parse(readFileSync(join(RAW, `${PREFIJO}.json`), "utf8"));
  // Del render al atlas
  const k = (UNIDAD * ESCALA) / datos.x[0];
  const partes = [];
  for (const nombre of PIEZAS) {
    const file = join(RAW, `${PREFIJO}-${nombre}.png`);
    if (!existsSync(file)) throw new Error(`Falta ${file}: corré antes art/blender/edificio.py`);
    const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    // Lo dibujado (sin el margen transparente)
    let [x0, y0, x1, y1] = [info.width, info.height, -1, -1];
    for (let y = 0; y < info.height; y++)
      for (let x = 0; x < info.width; x++)
        if (data[(y * info.width + x) * 4 + 3] > 8) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
    if (x1 < 0) throw new Error(`${file} está vacía`);
    const w = Math.max(1, Math.round((x1 - x0 + 1) * k));
    const h = Math.max(1, Math.round((y1 - y0 + 1) * k));
    const buf = await sharp(file)
      .extract({ left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 })
      .resize(w, h, { kernel: "lanczos3", fit: "fill" })
      .png()
      .toBuffer();
    // Dónde cae el origen del modelo dentro de la pieza, en píxeles del juego
    partes.push({ nombre, buf, w, h, ox: ((datos.origen[0] - x0) * k) / ESCALA, oy: ((datos.origen[1] - y0) * k) / ESCALA });
  }
  // Una debajo de la otra
  const ancho = Math.max(...partes.map((p) => p.w));
  let y = 0;
  const piezas = {};
  const capas = [];
  for (const p of partes) {
    piezas[p.nombre] = { x: 0, y, w: p.w, h: p.h, ox: +p.ox.toFixed(2), oy: +p.oy.toFixed(2) };
    capas.push({ input: p.buf, left: 0, top: y });
    y += p.h + 2;
  }
  const png = await sharp({ create: { width: ancho, height: y, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(capas)
    .png({ palette: true, colours: 256, compressionLevel: 9 })
    .toBuffer();
  const eje = (v) => [+((v[0] * k) / ESCALA).toFixed(4), +((v[1] * k) / ESCALA).toFixed(4)];
  const atlas = {
    src: `data:image/png;base64,${png.toString("base64")}`,
    escala: ESCALA,
    ...(CLARA ? { claro: true } : {}),
    ejes: { x: eje(datos.x), y: eje(datos.y), z: eje(datos.z) },
    piezas,
    medidas: datos.medidas,
  };
  writeFileSync(
    OUT,
    `// Generado por art/building.mjs a partir de art/blender/raw/${PREFIJO}-*.png (no editar a mano).\nimport type { BuildingAtlas } from "../building";\n\nexport const BUILDING: BuildingAtlas = ${JSON.stringify(atlas, null, 1)};\n`,
  );
  console.log(`edificio: ${ancho} × ${y} px, ${(png.length / 1024).toFixed(0)} KB → ${OUT}`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
