// Genera los íconos de las integraciones para el panel y para la app del celular, a partir de las fuentes
// (assets/integrations/sources, ver README.md con el origen de cada una).
//
//   node assets/integrations/generate.mjs
//
// Cada ícono es un mosaico de esquinas redondeadas con el logo en blanco sobre el color de la marca (así se ve igual
// en tema claro y oscuro, y los logos negros como Notion o GitHub no desaparecen sobre fondo negro).
//   · panel/public/integrations/<id>.svg          (panel)
//   · mobile/app/assets/integrations/<id>.png          (app, 128 px)
//   · mobile/app/src/constants/integration-icons.ts     (el mapa id → imagen que usa la app)
//   · panel/src/components/team/integration-icons.ts (qué integraciones tienen ícono en el panel)
// Usa sharp del panel (skillforge/node_modules): no hace falta instalar nada.

import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "..", "..");
const require = createRequire(join(repo, "panel", "package.json"));
const sharp = require("sharp");

const src = (f) => join(here, "sources", f);
const PANEL = join(repo, "panel", "public", "integrations");
const APP = join(repo, "mobile", "app", "assets", "integrations");
const APP_MAP = join(repo, "mobile", "app", "src", "constants", "integration-icons.ts");
const PANEL_LIST = join(repo, "panel", "src", "components", "team", "integration-icons.ts");

/**
 * id de la integración (el nombre en el catálogo, src/lib/mcp-probe.mjs) → cómo se arma.
 *   simple: un ícono de Simple Icons (un solo path, viewBox 24) en blanco sobre `bg`
 *   mono:   un SVG de un color (viewBox propio) en blanco sobre `bg`
 *   color:  un SVG a color tal cual, sobre `bg`
 *   raster: un PNG que ya es el mosaico de la marca
 */
const ICONS = {
  n8n: { kind: "simple", file: "n8n.svg", bg: "#EA4B71" },
  buffer: { kind: "simple", file: "buffer.svg", bg: "#231F20" },
  typefully: { kind: "mono", file: "typefully-mono.svg", bg: ["#30B1F6", "#1885F4"] },
  zapier: { kind: "simple", file: "zapier.svg", bg: "#FF4F00" },
  gmail: { kind: "simple", file: "gmail.svg", bg: "#EA4335" },
  "google-drive": { kind: "simple", file: "googledrive.svg", bg: "#4285F4" },
  "google-calendar": { kind: "simple", file: "googlecalendar.svg", bg: "#4285F4" },
  "google-docs": { kind: "simple", file: "googledocs.svg", bg: "#4285F4" },
  "google-sheets": { kind: "simple", file: "googlesheets.svg", bg: "#34A853" },
  "google-slides": { kind: "simple", file: "googleslides.svg", bg: "#F4A400" },
  notion: { kind: "simple", file: "notion.svg", bg: "#000000" },
  "notion-integracion": { kind: "simple", file: "notion.svg", bg: "#000000" },
  linear: { kind: "simple", file: "linear.svg", bg: "#5E6AD2" },
  atlassian: { kind: "simple", file: "atlassian.svg", bg: "#0052CC" },
  sentry: { kind: "simple", file: "sentry.svg", bg: "#362D59" },
  github: { kind: "simple", file: "github.svg", bg: "#181717" },
  playwright: { kind: "color", file: "playwright.svg", bg: "#1F2328" },
  figma: { kind: "color", file: "figma.svg", bg: "#1E1E1E" },
  penpot: { kind: "simple", file: "penpot.svg", bg: "#000000" },
  grydex: { kind: "mono", file: "grydex.svg", bg: "#0A6F93" },
  context7: { kind: "raster", file: "context7.png" },
};

const SIZE = 64;
const RADIUS = 14;
// Borde suave para que los mosaicos oscuros se distingan sobre fondo negro
const STROKE = `<rect x="0.5" y="0.5" width="${SIZE - 1}" height="${SIZE - 1}" rx="${RADIUS - 0.5}" fill="none" stroke="#FFFFFF" stroke-opacity="0.14"/>`;

function background(bg) {
  if (Array.isArray(bg)) {
    return {
      defs: `<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${bg[0]}"/><stop offset="1" stop-color="${bg[1]}"/></linearGradient>`,
      rect: `<rect width="${SIZE}" height="${SIZE}" rx="${RADIUS}" fill="url(#g)"/>`,
    };
  }
  return { defs: "", rect: `<rect width="${SIZE}" height="${SIZE}" rx="${RADIUS}" fill="${bg}"/>` };
}

const inner = (svg) => svg.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "").replace(/<title>[\s\S]*?<\/title>/g, "");
const viewBoxOf = (svg) => svg.match(/viewBox="([^"]+)"/)?.[1].split(/[\s,]+/).map(Number) ?? [0, 0, 24, 24];

/** Contenido (escalado al 56% del mosaico, o `ratio`, centrado) a partir de un SVG con su viewBox. */
function glyph(svg, { white, ratio = 0.56 }) {
  const [x, y, w, h] = viewBoxOf(svg);
  const box = SIZE * ratio;
  const s = box / Math.max(w, h);
  const tx = (SIZE - w * s) / 2 - x * s;
  const ty = (SIZE - h * s) / 2 - y * s;
  let body = inner(svg);
  if (white) body = body.replace(/fill="(?!none)[^"]*"/g, 'fill="#FFFFFF"');
  return `<g transform="translate(${tx.toFixed(3)} ${ty.toFixed(3)}) scale(${s.toFixed(5)})"${white ? ' fill="#FFFFFF"' : ""}>${body}</g>`;
}

function tileSvg(id, spec) {
  const open = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${SIZE} ${SIZE}" width="${SIZE}" height="${SIZE}" role="img" aria-label="${id}">`;
  if (spec.kind === "raster") {
    const b64 = readFileSync(src(spec.file)).toString("base64");
    return `${open}<defs><clipPath id="c"><rect width="${SIZE}" height="${SIZE}" rx="${RADIUS}"/></clipPath></defs><image width="${SIZE}" height="${SIZE}" clip-path="url(#c)" preserveAspectRatio="xMidYMid slice" href="data:image/png;base64,${b64}"/>${STROKE}</svg>\n`;
  }
  const { defs, rect } = background(spec.bg);
  const svg = readFileSync(src(spec.file), "utf8");
  const content = glyph(svg, { white: spec.kind !== "color", ratio: spec.kind === "color" ? 0.76 : 0.56 });
  return `${open}${defs ? `<defs>${defs}</defs>` : ""}${rect}${content}${STROKE}</svg>\n`;
}

mkdirSync(PANEL, { recursive: true });
mkdirSync(APP, { recursive: true });
for (const [id, spec] of Object.entries(ICONS)) {
  const svg = tileSvg(id, spec);
  writeFileSync(join(PANEL, `${id}.svg`), svg);
  await sharp(Buffer.from(svg), { density: 600 }).resize(128, 128).png({ compressionLevel: 9 }).toFile(join(APP, `${id}.png`));
}

const map = [
  "// Generado por assets/integrations/generate.mjs: no editar a mano.",
  "// Íconos de las integraciones (id del catálogo → imagen). Ver assets/integrations/README.md.",
  "",
  "export const INTEGRATION_ICONS: Record<string, number> = {",
  ...Object.keys(ICONS).map((id) => `  '${id}': require('../../assets/integrations/${id}.png'),`),
  "};",
  "",
].join("\n");
writeFileSync(APP_MAP, map);

const list = [
  "// Generado por assets/integrations/generate.mjs: no editar a mano.",
  "// Integraciones con ícono en public/integrations/<id>.svg. Ver assets/integrations/README.md.",
  "",
  "export const INTEGRATION_ICON_IDS = new Set<string>([",
  ...Object.keys(ICONS).map((id) => `  ${JSON.stringify(id)},`),
  "]);",
  "",
].join("\n");
writeFileSync(PANEL_LIST, list);
console.log(`${Object.keys(ICONS).length} íconos → ${PANEL} y ${APP}`);
