import path from "node:path";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// Traducciones (next-intl, sin idioma en la dirección): la configuración está en src/i18n/request.ts
const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  // SKILLFORGE_DIST: compilar en otra carpeta (pruebas) sin pisar el .next que está usando opensoma abierto
  ...(process.env.SKILLFORGE_DIST ? { distDir: process.env.SKILLFORGE_DIST } : {}),
  // opensoma arma el panel al actualizarse: sin la revisión de tipos (se hace al programar), tarda la mitad
  ...(process.env.SKILLFORGE_SIN_TIPOS === "1" ? { typescript: { ignoreBuildErrors: true } } : {}),
  // Raíz = el repositorio: el panel importa el motor (`@opensoma/*` → ../engine/src). No subir más para no tomar
  // lockfiles ajenos.
  turbopack: {
    root: path.resolve(process.cwd(), ".."),
  },
  // Addon nativo (.node) / wasm unrar — no empaquetar
  serverExternalPackages: ["@bindrs/rfd", "node-unrar-js", "mammoth", "exceljs"],
};

export default withNextIntl(nextConfig);
