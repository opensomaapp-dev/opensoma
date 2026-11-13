import { getRequestConfig } from "next-intl/server";
import { serverLocale } from "./server-locale";

/** Los idiomas de la interfaz. El castellano es el de referencia: lo que falte en inglés se ve en castellano. */
export const LOCALES = ["es", "en"] as const;
export type Locale = (typeof LOCALES)[number];

/**
 * El idioma sale de las preferencias de la persona (ver server-locale.ts), no de la dirección: el panel corre local
 * dentro de opensoma y sus rutas no llevan idioma (next-intl «sin i18n routing»).
 */
export default getRequestConfig(async () => {
  const locale: Locale = serverLocale();
  const es = (await import("../../messages/es.json")).default;
  // Inglés encima del castellano: una clave que todavía no se tradujo se ve en castellano en vez de romperse
  const messages = locale === "es" ? es : deepMerge(es, (await import("../../messages/en.json")).default);
  return { locale, messages };
});

type Tree = { [k: string]: string | Tree };
function deepMerge(base: Tree, over: Tree): Tree {
  const out: Tree = { ...base };
  for (const [k, v] of Object.entries(over)) {
    const b = out[k];
    out[k] = typeof v === "object" && typeof b === "object" ? deepMerge(b, v) : v;
  }
  return out;
}
