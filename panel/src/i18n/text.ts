import { enUS, es } from "date-fns/locale";
import { format, normalize } from "./format";
import EN from "../../messages/texts/en";

/**
 * Los textos de las pantallas: `tr("Texto en castellano")`. El castellano es la referencia y la clave; el inglés sale de
 * `messages/texts/en/*.json` (castellano → inglés) y lo que falta se ve en castellano. Variables con llaves
 * (`tr("{n} tareas", { n })`) y plurales ICU. Es una función común (no un hook): se usa en componentes, ayudantes y
 * constantes.
 *
 * El idioma: en el navegador, el `lang` del `<html>` (lo pone el servidor antes de que corra cualquier script, así
 * también las constantes de los módulos salen bien); en el servidor, el que fija el layout en cada pedido
 * (`setTextLocale`). Las constantes que el servidor armó al cargar un módulo quedan en el idioma de ese momento: por
 * eso opensoma vuelve a levantar el panel cuando cambia el idioma.
 *
 * `tx("…")` marca un texto que se traduce después, donde se muestra (`tr(variable)`): así la prueba
 * (src/i18n/test/texts.test.mjs) igual lo encuentra y revisa que tenga traducción.
 */
type Locale = "es" | "en";

// En el servidor, Next carga este módulo varias veces por separado (componentes de servidor, el armado de los de
// cliente, instrumentation): el idioma va en globalThis para que todas las copias vean el mismo
const SERVER_KEY = "__opensomaTextLocale";
const shared = globalThis as unknown as Record<string, Locale | undefined>;
const browserLocale: Locale | null = typeof document !== "undefined" ? (document.documentElement.lang === "en" ? "en" : "es") : null;
const locale = (): Locale => browserLocale ?? shared[SERVER_KEY] ?? "es";

const DICT = EN as Record<string, string>;

export function setTextLocale(next: string) {
  shared[SERVER_KEY] = next === "en" ? "en" : "es";
}

export const textLocale = (): Locale => locale();

/** Etiqueta de idioma para Intl y toLocale…: "es-AR" o "en-US". */
export const intlLocale = () => (locale() === "en" ? "en-US" : "es-AR");

/** El idioma para date-fns (formatDistanceToNow y compañía). */
export const dateLocale = () => (locale() === "en" ? enUS : es);

export function tr(src: string, vars?: Record<string, unknown>): string {
  if (src === null || src === undefined) return src;
  const l = locale();
  const msg = l === "en" ? (DICT[normalize(src)] ?? src) : src;
  return vars || msg.includes("{") ? format(msg, vars, l) : msg;
}

/** Marca un texto para traducirlo donde se muestra (no lo traduce). */
export const tx = <T extends string>(s: T): T => s;
