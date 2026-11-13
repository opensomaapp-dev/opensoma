// Genera los logos de las herramientas de IA para la app (PNG: React Native no muestra SVG sin una librería nativa)
// y la lista de herramientas del catálogo del motor (nombre, empresa, color, letras, estado).
//
// Origen de los logos: los mismos de opensoma (desktop/ui/tools, versión para fondo oscuro: la app es oscura).
// Convierte con sharp, que ya está instalado en el panel (skillforge/node_modules).
//
// Uso (desde mobile/app):  node assets/tools/generate.mjs
// Escribe: assets/tools/<id>.png, src/constants/tool-icons.ts y src/constants/tool-catalog.ts

import { copyFileSync, existsSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const app = join(here, "..", "..");
const repo = join(app, "..", "..");
const logos = join(repo, "desktop", "ui", "tools");
const sharp = createRequire(join(repo, "panel", "package.json"))("sharp");
const { CATALOG } = await import(pathToFileURL(join(repo, "engine", "src", "tools", "catalog.mjs")).href);

const SIZE = 128;
const icons = [];
for (const t of CATALOG) {
  const svg = join(logos, `${t.id}.svg`);
  const png = join(logos, `${t.id}.png`);
  const out = join(here, `${t.id}.png`);
  if (existsSync(svg)) {
    // density alta: los SVG chicos (viewBox de 24) salen nítidos a 128 px
    await sharp(svg, { density: 512 })
      .resize(SIZE, SIZE, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toFile(out);
  } else if (existsSync(png)) copyFileSync(png, out);
  else continue;
  icons.push(t.id);
}

const header = (what) => `// Generado por assets/tools/generate.mjs: no editar a mano.\n// ${what}\n\n`;
writeFileSync(
  join(app, "src", "constants", "tool-icons.ts"),
  header("Logos de las herramientas de IA (id → imagen). Origen: desktop/ui/tools (los mismos de opensoma).") +
    `export const TOOL_ICONS: Record<string, number> = {\n${icons.map((id) => `  '${id}': require('../../assets/tools/${id}.png'),`).join("\n")}\n};\n`,
);
const catalog = CATALOG.map((t) => `  '${t.id}': { name: ${JSON.stringify(t.name)}, vendor: ${JSON.stringify(t.vendor)}, color: '${t.color}', mark: ${JSON.stringify(t.mark)}, status: '${t.status}' },`);
writeFileSync(
  join(app, "src", "constants", "tool-catalog.ts"),
  header("Herramientas que soporta opensoma (engine/src/tools/catalog.mjs): nombre, empresa, color de la marca, letras (sin logo) y estado.") +
    `export type ToolStatus = 'verificado' | 'experimental' | 'consola';\n\n` +
    `export const TOOL_CATALOG: Record<string, { name: string; vendor: string; color: string; mark: string; status: ToolStatus }> = {\n${catalog.join("\n")}\n};\n`,
);
console.log(`${icons.length} logos, ${CATALOG.length} herramientas en el catálogo`);
