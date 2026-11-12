// Genera los íconos de la app (Android/iOS, splash y avisos) a partir de la marca de opensoma.
// Usa sharp (viene con el panel):  node scripts/make-icons.cjs
const fs = require("node:fs");
const path = require("node:path");
const sharp = require(require.resolve("sharp", { paths: [path.join(__dirname, "..", "..", "..", "panel")] }));

const BRAND = "#5b5bd6";
// La marca (triángulo con tres nodos), dibujada en un cuadro de 32×32
const glyph = (color = "#fff") =>
  `<path d="M10 21 L16 10 L22 21 Z" fill="none" stroke="${color}" stroke-opacity="0.55" stroke-width="1.6" stroke-linejoin="round"/>` +
  `<circle cx="16" cy="10" r="3.2" fill="${color}"/><circle cx="10" cy="21" r="3.2" fill="${color}"/><circle cx="22" cy="21" r="3.2" fill="${color}"/>`;
// scale: tamaño de la marca respecto del cuadro (los íconos adaptativos de Android recortan los bordes)
const svg = ({ size, bg = null, scale = 1 }) => {
  const s = 32 / scale;
  const o = (s - 32) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-o} ${-o} ${s} ${s}" width="${size}" height="${size}">${bg ? `<rect x="${-o}" y="${-o}" width="${s}" height="${s}" fill="${bg}"/>` : ""}${glyph()}</svg>`;
};

const OUT = path.join(__dirname, "..", "assets", "images");
const ICONS = {
  "icon.png": svg({ size: 1024, bg: BRAND, scale: 0.9 }),
  "android-icon-foreground.png": svg({ size: 1024, scale: 0.55 }),
  "android-icon-background.png": `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><rect width="1024" height="1024" fill="${BRAND}"/></svg>`,
  "android-icon-monochrome.png": svg({ size: 1024, scale: 0.55 }),
  "splash-icon.png": svg({ size: 512, scale: 0.9 }),
  "notification-icon.png": svg({ size: 96, scale: 0.95 }),
  "favicon.png": svg({ size: 64, bg: BRAND, scale: 0.9 }),
};

(async () => {
  for (const [file, markup] of Object.entries(ICONS)) {
    await sharp(Buffer.from(markup)).png().toFile(path.join(OUT, file));
    console.log(file);
  }
})();
