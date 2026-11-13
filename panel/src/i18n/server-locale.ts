import { readLanguage } from "@opensoma/lib/preferences.mjs";

/**
 * El idioma del panel, del lado del servidor: el que la persona eligió (`~/.opensoma/preferencias.json`, las mismas
 * preferencias de opensoma) o, con «sistema», el de la PC. El panel corre en la misma PC que opensoma, así que el idioma
 * del sistema es el del proceso (opensoma igual lo pasa en OPENSOMA_LOCALE, con el mismo criterio que su menú).
 */
export function serverLocale(): "es" | "en" {
  const pref = readLanguage();
  if (pref === "es" || pref === "en") return pref;
  const system = process.env.OPENSOMA_LOCALE || Intl.DateTimeFormat().resolvedOptions().locale || "";
  return /^en\b/i.test(system) ? "en" : "es";
}
