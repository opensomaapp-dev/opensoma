const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { translator } = require("../ui/i18n.js");

/**
 * El idioma de opensoma: el que la persona eligió en Configuración (lo guarda el panel en ~/.opensoma/preferencias.json,
 * `idioma`: es | en | sistema) o, con «sistema», el de la PC. Se lee al arrancar y cuando el panel avisa que cambió
 * (`studio:idioma-cambiado`); el menú, los avisos y el inicio usan `tr()`.
 */

// Igual que el motor (engine/src/lib/preferences.mjs): en las pruebas nunca se toca el archivo real de la persona
const home = () =>
  process.env.OPENSOMA_HOME || (process.env.NODE_TEST_CONTEXT ? path.join(os.tmpdir(), `opensoma-test-${process.pid}`) : path.join(os.homedir(), ".opensoma"));

const MESSAGES = { es: {}, en: require("../ui/locales/en.json") };

let systemLocale = "es";
let current = null;

function readLanguage() {
  try {
    const v = JSON.parse(fs.readFileSync(path.join(home(), "preferencias.json"), "utf8")).idioma;
    return v === "es" || v === "en" ? v : "sistema";
  } catch {
    return "sistema";
  }
}

/** El idioma de la PC (Electron: app.getLocale()). Solo inglés cambia algo: lo demás queda en castellano. */
function setSystemLocale(l) {
  systemLocale = /^en\b/i.test(String(l ?? "")) ? "en" : "es";
  current = null;
}

/** Vuelve a leer la preferencia (la cambió el panel). */
function reload() {
  current = null;
  return locale();
}

/** @returns {"es"|"en"} */
function locale() {
  if (!current) {
    const p = readLanguage();
    current = p === "sistema" ? systemLocale : p;
  }
  return current;
}

/**
 * Guarda el idioma elegido desde opensoma (el inicio o el menú Ver), en el mismo archivo y campo que usa el panel
 * (engine/src/lib/preferences.mjs → setLanguage): se suma a lo que ya hay y se escribe entero de una vez.
 * @param {"es"|"en"|"sistema"} idioma
 */
function setLanguage(idioma) {
  if (!["es", "en", "sistema"].includes(idioma)) throw new Error(`Idioma desconocido: ${idioma}`);
  const file = path.join(home(), "preferencias.json");
  let doc = {};
  try {
    doc = JSON.parse(fs.readFileSync(file, "utf8")) || {};
  } catch {
    /* sin preferencias todavía */
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ ...doc, idioma }, null, 2));
  fs.renameSync(tmp, file);
  return reload();
}

const messages = (l = locale()) => MESSAGES[l] ?? {};

/** Traduce un texto en castellano al idioma de opensoma (ver ui/i18n.js). */
const tr = (src, vars) => translator(locale(), messages())(src, vars);

module.exports = { tr, locale, messages, reload, setSystemLocale, readLanguage, setLanguage };
