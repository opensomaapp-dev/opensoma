// Logos de las herramientas de IA (Claude Code, Codex, Cursor…) para la app del celular, a partir de los del panel
// (skillforge/public/tools, ver su README con el origen de cada uno). Versión para fondo oscuro, sin fondo propio:
// la app los pone sobre su mosaico.
//
//   node assets/tools/generate.mjs
//
//   · mobile/app/assets/tools/<id>.png        (128 px, fondo transparente)
//   · mobile/app/src/constants/tool-icons.ts          (el mapa id → imagen; generado, no editar)
// Usa sharp del panel (skillforge/node_modules): no hace falta instalar nada.

import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "..", "..");
const require = createRequire(join(repo, "panel", "package.json"));
const sharp = require("sharp");

const SRC = join(repo, "panel", "public", "tools");
const OUT = join(repo, "mobile", "app", "assets", "tools");
const MAP = join(repo, "mobile", "app", "src", "constants", "tool-icons.ts");

/** id de la herramienta en opensoma (src/team/spec.mjs → TOOLS) → logo del panel en su versión para fondo oscuro. */
const TOOLS = {
  "claude-code": { file: "claude.svg" },
  codex: { file: "codex.svg" },
  cursor: { file: "cursor-dark.svg" },
  opencode: { file: "opencode-dark.svg" },
  kiro: { file: "kiro.svg" },
  copilot: { file: "copilot-dark.svg" },
  // Negro sobre transparente: se invierte para que se vea sobre fondo oscuro (como hace el panel en tema oscuro)
  ollama: { file: "ollama.png", invert: true },
};

const SIZE = 128;
mkdirSync(OUT, { recursive: true });
for (const [id, spec] of Object.entries(TOOLS)) {
  let img = sharp(join(SRC, spec.file), { density: 600 }).resize(SIZE, SIZE, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } });
  if (spec.invert) img = img.negate({ alpha: false });
  await img.png({ compressionLevel: 9 }).toFile(join(OUT, `${id}.png`));
}

writeFileSync(
  MAP,
  [
    "// Generado por assets/tools/generate.mjs: no editar a mano.",
    "// Logos de las herramientas de IA (id → imagen). Origen: panel/public/tools/README.md.",
    "",
    "export const TOOL_ICONS: Record<string, number> = {",
    ...Object.keys(TOOLS).map((id) => `  '${id}': require('../../assets/tools/${id}.png'),`),
    "};",
    "",
  ].join("\n"),
);
console.log(`${Object.keys(TOOLS).length} logos → ${OUT}`);
