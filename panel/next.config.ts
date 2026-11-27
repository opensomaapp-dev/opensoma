import path from "node:path";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// Traducciones (next-intl, sin idioma en la dirección): la configuración está en src/i18n/request.ts
const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  // SKILLFORGE_DIST: compilar en otra carpeta (pruebas) sin pisar el .next que está usando opensoma abierto
  ...(process.env.SKILLFORGE_DIST ? { distDir: process.env.SKILLFORGE_DIST } : {}),
  // opensoma arma el panel al actualizarse: sin la revisión de tipos (se hace al programar), tarda la mitad
  // El armado de los instaladores revisa los tipos con tsconfig.instalador.json: solo el código y los tipos de su propia
  // carpeta. Así no lo rompen los tipos viejos de otra carpeta de compilados (un .next de hace semanas, en una copia en
  // Linux, que menciona pantallas que ya no existen)
  ...(process.env.SKILLFORGE_SIN_TIPOS === "1"
    ? { typescript: { ignoreBuildErrors: true } }
    : process.env.OPENSOMA_STANDALONE === "1"
      ? { typescript: { tsconfigPath: "tsconfig.instalador.json" } }
      : {}),
  // OPENSOMA_STANDALONE: el armado para los instaladores (`desktop/scripts/stage.cjs`). Deja en `<distDir>/standalone`
  // el panel con **solo los archivos de `node_modules` que usa al correr** (unos miles, en vez de los 46 mil del
  // `node_modules` entero, que hacían eterna la instalación en Windows) y un `server.js` que lo arranca. Para el
  // trabajo de todos los días no se prende: tarda más y en Windows crea accesos directos.
  ...(process.env.OPENSOMA_STANDALONE === "1" ? { output: "standalone" as const, outputFileTracingRoot: path.resolve(process.cwd(), "..") } : {}),
  // Raíz = el repositorio: el panel importa el motor (`@opensoma/*` → ../engine/src). No subir más para no tomar
  // lockfiles ajenos.
  turbopack: {
    root: path.resolve(process.cwd(), ".."),
  },
  // Addon nativo (.node) / wasm unrar — no empaquetar
  serverExternalPackages: ["@bindrs/rfd", "node-unrar-js", "mammoth", "exceljs"],
};

export default withNextIntl(nextConfig);
