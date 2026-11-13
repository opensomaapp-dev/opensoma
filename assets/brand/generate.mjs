// Reparte el ícono de opensoma (la neurona) por la app, a partir de los renders de Blender (`assets/brand/render/`,
// ver `icon.py`) y de la misma neurona dibujada en plano para los tamaños chicos y los de un solo color.
//
//   node assets/brand/generate.mjs
//
//   · desktop/resources/icon.png                 512 px, el render (Linux y la app abierta desde el código)
//   · desktop/resources/icon.ico                 Windows: 16 a 32 px en plano, 48 a 256 px el render
//   · panel/src/app/icon.svg y favicon.ico       la pestaña del panel, en plano
//   · mobile/app/assets/images/*.png             el ícono del celular, el de Android (primer plano, fondo y un color),
//                                                la pantalla de arranque, el de los avisos y el de la web
// La marca del panel (`panel/src/components/layout/BrandMark.tsx`) repite el dibujo en plano: si lo cambiás acá,
// cambialo ahí. Usa sharp del panel (panel/node_modules): no hace falta instalar nada.

import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "..", "..");
const require = createRequire(join(repo, "panel", "package.json"));
const sharp = require("sharp");

const RENDER = join(here, "render");
const BRAND = "#5b5bd6";
const SOMA = "#22e6f5";

// ── La neurona en plano, en un cuadro de 32×32 ───────────────────────────────────────────────────────────────────────
// Las mismas medidas que `icon.py` (una unidad de Blender = 8 px; el centro es 16,16 y «arriba» resta), con los trazos
// y los cubos un poco más gruesos para que se lean a 16 px.
const P = ([x, z]) => [+(16 + x * 8).toFixed(2), +(16 - z * 8).toFixed(2)];
const soma = [-0.36, -0.3];
const from = (deg, len) => [soma[0] + len * Math.cos((deg * Math.PI) / 180), soma[1] + len * Math.sin((deg * Math.PI) / 180)];
const dendrites = [from(118, 0.98), from(178, 0.78), from(248, 0.84), from(322, 0.7)];
const elbow = [0.52, 0.4];
const tips = [[1.02, 1.04], [1.2, 0.06]];

const line = (a, b, w, color) => `<path d="M${P(a).join(" ")} L${P(b).join(" ")}" stroke="${color}" stroke-width="${w}" stroke-linecap="round"/>`;
const box = (c, side, color) => {
  const [x, y] = P(c);
  return `<rect x="${+(x - side / 2).toFixed(2)}" y="${+(y - side / 2).toFixed(2)}" width="${side}" height="${side}" rx="${+(side * 0.28).toFixed(2)}" fill="${color}"/>`;
};
/** El dibujo solo (sin fondo). `mono`: todo de un color (Android, avisos). */
export const glyph = ({ color = "#fff", mono = false } = {}) =>
  dendrites.map((d) => line(soma, d, 1.5, color)).join("") +
  line(soma, elbow, 2, color) +
  tips.map((t) => line(elbow, t, 1.5, color)).join("") +
  dendrites.map((d) => box(d, 3, color)).join("") +
  tips.map((t) => box(t, 3.3, color)).join("") +
  `<circle cx="${P(soma)[0]}" cy="${P(soma)[1]}" r="4.2" fill="${mono ? color : SOMA}"/>`;

/** scale: tamaño del dibujo respecto del cuadro (los íconos adaptativos de Android recortan los bordes). */
const flat = ({ size, bg = null, rx = 0, scale = 1, mono = false }) => {
  const s = 32 / scale;
  const o = (s - 32) / 2;
  const back = bg ? `<rect x="${-o}" y="${-o}" width="${s}" height="${s}" rx="${rx}" fill="${bg}"/>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-o} ${-o} ${s} ${s}" width="${size}" height="${size}" fill="none">${back}${glyph({ mono })}</svg>`;
};
const TAB = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none"><rect width="32" height="32" rx="8" fill="${BRAND}"/>${glyph()}</svg>\n`;

const png = (markup) => sharp(Buffer.from(markup)).png().toBuffer();
const render = (file, size) => sharp(join(RENDER, file)).resize(size, size, { kernel: "lanczos3" }).png().toBuffer();
/** El dibujo del render, achicado a `scale` del cuadro y centrado sobre transparente. */
const centered = async (file, size, scale) => {
  const inner = Math.round(size * scale);
  const pad = Math.round((size - inner) / 2);
  return sharp({ create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: await render(file, inner), left: pad, top: pad }])
    .png()
    .toBuffer();
};

/** Un .ico con varias medidas (cada una, un PNG adentro: lo leen Windows y los navegadores). */
function ico(images) {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({ size, data }, i) => {
    const at = 6 + 16 * i;
    head.writeUInt8(size >= 256 ? 0 : size, at); // 0 quiere decir 256
    head.writeUInt8(size >= 256 ? 0 : size, at + 1);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(data.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...images.map((i) => i.data)]);
}

const tab = (size) => png(flat({ size, bg: BRAND, rx: 8 }));
const out = (parts, data) => {
  writeFileSync(join(repo, ...parts), data);
  console.log(parts.join("/"));
};

// Escritorio
out(["desktop", "resources", "icon.png"], await render("icon.png", 512));
const sizes = [16, 24, 32, 48, 64, 128, 256];
out(["desktop", "resources", "icon.ico"], ico(await Promise.all(sizes.map(async (size) => ({ size, data: size <= 32 ? await tab(size) : await render("icon.png", size) })))));

// Panel
out(["panel", "src", "app", "icon.svg"], TAB);
out(["panel", "src", "app", "favicon.ico"], ico(await Promise.all([16, 32, 48, 64].map(async (size) => ({ size, data: await tab(size) })))));

// Celular
const IMAGES = ["mobile", "app", "assets", "images"];
out([...IMAGES, "icon.png"], await render("icon-square.png", 1024));
out([...IMAGES, "android-icon-foreground.png"], await centered("mark.png", 1024, 0.95));
out([...IMAGES, "android-icon-background.png"], await render("tile.png", 1024));
out([...IMAGES, "android-icon-monochrome.png"], await png(flat({ size: 1024, scale: 0.55, mono: true })));
out([...IMAGES, "splash-icon.png"], await render("mark.png", 512));
out([...IMAGES, "notification-icon.png"], await png(flat({ size: 96, scale: 0.95, mono: true })));
out([...IMAGES, "favicon.png"], await png(flat({ size: 64, bg: BRAND, scale: 0.9 })));
