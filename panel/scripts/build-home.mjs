// Arma el **inicio de opensoma** (la pantalla de antes de abrir un proyecto) a partir de `panel/src/home/`.
//
// El inicio está hecho con lo mismo que el panel (React, TypeScript, Tailwind, sus componentes y sus colores), pero no
// es una pantalla del panel: el panel es un servidor que arranca atado a un proyecto, y el inicio se ve sin ninguno y
// al instante. Por eso se compila aparte, a dos archivos que la app abre directo:
//   desktop/ui/home/home.js    el código (un solo archivo)
//   desktop/ui/home/home.css   los estilos (Tailwind con los tokens de globals.css)
// `desktop/ui/home.html` es la página que los carga.
//
// Uso: node scripts/build-home.mjs [--si-hace-falta] [--sin-achicar]
//   --si-hace-falta   no hace nada si lo armado es más nuevo que el código (lo usa `npm run desktop`)
//   --sin-achicar     deja el código legible, para depurar
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PANEL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(PANEL, "..", "desktop", "ui", "home");
const ENTRY = path.join(PANEL, "src", "home", "main.tsx");
const CSS = path.join(PANEL, "src", "home", "home.css");
// De dónde sale el inicio: su código, lo que toma del panel (componentes, idiomas, colores) y este script
const SOURCES = ["src/home", "src/components/ui", "src/i18n", "src/lib/utils.ts", "messages/texts", "src/app/globals.css", "src/app/shadcn-tailwind.css", "scripts/build-home.mjs", "package.json"];

function newest(p) {
  let st;
  try {
    st = statSync(p);
  } catch {
    return 0;
  }
  if (!st.isDirectory()) return st.mtimeMs;
  return Math.max(0, ...readdirSync(p).map((n) => newest(path.join(p, n))));
}

/** ¿Lo armado es más viejo que su código (o no está)? */
export function homeIsStale() {
  const built = Math.min(...["home.js", "home.css"].map((f) => newest(path.join(OUT, f))));
  return !built || Math.max(...SOURCES.map((s) => newest(path.join(PANEL, s)))) > built;
}

export async function buildHome({ minify = true } = {}) {
  const esbuild = await import("esbuild");
  const { default: postcss } = await import("postcss");
  const { default: tailwind } = await import("@tailwindcss/postcss");
  mkdirSync(OUT, { recursive: true });
  await esbuild.build({
    entryPoints: [ENTRY],
    outfile: path.join(OUT, "home.js"),
    bundle: true,
    format: "iife",
    platform: "browser",
    target: "chrome130", // el Chromium de Electron
    jsx: "automatic",
    minify,
    legalComments: "none",
    tsconfig: path.join(PANEL, "tsconfig.json"), // los atajos «@/…»
    define: { "process.env.NODE_ENV": '"production"' },
    logLevel: "warning",
  });
  // Tailwind mira el código desde la carpeta del panel: se corre parado ahí
  const cwd = process.cwd();
  process.chdir(PANEL);
  try {
    const r = await postcss([tailwind({ optimize: minify })]).process(readFileSync(CSS, "utf8"), { from: CSS, to: path.join(OUT, "home.css") });
    writeFileSync(path.join(OUT, "home.css"), r.css);
  } finally {
    process.chdir(cwd);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.includes("--si-hace-falta") && !homeIsStale()) process.exit(0);
  if (!existsSync(path.join(PANEL, "node_modules", "esbuild"))) {
    console.error("Faltan las dependencias del panel: corré `npm run install:all` en la raíz");
    process.exit(1);
  }
  const t = Date.now();
  await buildHome({ minify: !args.includes("--sin-achicar") });
  console.log(`Inicio de opensoma armado en desktop/ui/home (${((Date.now() - t) / 1000).toFixed(1)} s)`);
}
