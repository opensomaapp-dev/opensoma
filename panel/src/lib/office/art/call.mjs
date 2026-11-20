/**
 * Arma el arte de la **videollamada** (`atlas-llamada.ts`) con lo que saca `art/blender/llamada.py` en
 * `art/blender/raw-llamada/`: el busto de frente de cada persona, con auriculares, en sus tres animaciones (escucha,
 * habla, saluda). Una hoja por cada cuerpo vestido (`<cuerpo>-<arriba>`) y una por cada peinado (`pelo-<peinado>`),
 * con los colores marcadores de las personas del juego (los cambia `recolor`, de `people.ts`).
 *
 * Va en su propio archivo (no en `atlas-clara.ts`): lo baja solo quien abre la ventanita de una llamada, y no viaja
 * con el juego al celular.
 *
 * Uso (desde `panel/`):  node src/lib/office/art/call.mjs
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const HERE = dirname(fileURLToPath(import.meta.url));
const RAW = join(HERE, "blender", "raw-llamada");
const OUT = join(HERE, "atlas-llamada.ts");

const datos = JSON.parse(readFileSync(join(RAW, "llamada.json"), "utf8"));
const [cw, ch] = datos.celda;
const filas = Object.entries(datos.filas).sort((a, b) => a[1] - b[1]);
const nombres = [];
for (const c of datos.cuerpos) for (const a of datos.arribas) nombres.push([`${c}-${a}`, `llamada-${c}-${a}`]);
for (const p of datos.pelos) nombres.push([`pelo-${p}`, `llamada-pelo-${p}`]);

const hojas = {};
let peso = 0;
for (const [clave, archivo] of nombres) {
  const partes = [];
  for (const [, n] of filas) {
    const tira = join(RAW, `${archivo}-fila-${n + 1}.png`);
    if (!existsSync(tira)) throw new Error(`Falta ${tira}: corré art/blender/llamada.py`);
    partes.push({ input: await sharp(tira).resize(cw * 4, ch, { kernel: "lanczos3", fit: "fill" }).png().toBuffer(), left: 0, top: partes.length * ch });
  }
  // Pocos colores planos: con paleta pesa mucho menos y los marcadores se siguen reconociendo por su tono
  const buf = await sharp({ create: { width: cw * 4, height: ch * filas.length, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(partes)
    .png()
    .toBuffer()
    .then((b) => sharp(b).png({ palette: true, colours: 128, compressionLevel: 9 }).toBuffer());
  hojas[clave] = { src: `data:image/png;base64,${buf.toString("base64")}`, w: cw * 4, h: ch * filas.length };
  peso += buf.length;
}

const atlas = { celda: [cw, ch], filas: datos.filas, cuerpos: datos.cuerpos, arribas: datos.arribas, pelos: datos.pelos, marcadores: datos.marcadores, hojas };
writeFileSync(OUT, `// Generado por art/call.mjs a partir de art/blender/raw-llamada/ (no editar a mano).\nimport type { CallAtlas } from "../call-art";\n\nexport const LLAMADA: CallAtlas = ${JSON.stringify(atlas, null, 1)};\n`);
console.log(`videollamada: ${nombres.length} hojas de ${cw * 4} × ${ch * filas.length} px, ${(peso / 1024).toFixed(0)} KB → ${OUT}`);
