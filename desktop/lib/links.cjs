"use strict";
/**
 * Qué direcciones son de confianza para la ventana de opensoma. Lo que se muestra en el panel puede traer enlaces
 * escritos por otros (un documento del proyecto, la respuesta de un agente, una tarea): acá se decide cuáles son el
 * panel, cuáles se abren afuera y cuáles no se abren.
 *
 * - `sameOrigin`: ¿esta dirección es del mismo servidor (protocolo, máquina **y puerto**) que `base`? Se compara el
 *   origen entero y no el comienzo del texto: `http://127.0.0.1:52110.otro.com` *empieza* igual que el panel
 *   (`http://127.0.0.1:52110`) y es otro sitio. Con esa comparación floja, un enlace así se abría adentro de la
 *   ventana como si fuera el panel y recibía lo que el panel puede pedirle a opensoma (hasta una terminal).
 * - `opensOutside`: solo `http`, `https` y `mailto` se le pasan al sistema. Un `file:` o el protocolo de otro programa
 *   instalado (`ms-…:`, `vscode:`…) puede ejecutar cosas con solo abrirse.
 * - `isOwnScreen`: las pantallas propias de opensoma (su carpeta `ui/`), las únicas `file:` a las que la ventana navega.
 */
const path = require("node:path");
const { fileURLToPath } = require("node:url");

function sameOrigin(url, base) {
  try {
    const a = new URL(String(url));
    const b = new URL(String(base));
    return (a.protocol === "http:" || a.protocol === "https:") && a.origin === b.origin;
  } catch {
    return false;
  }
}

function opensOutside(url) {
  try {
    return ["http:", "https:", "mailto:"].includes(new URL(String(url)).protocol);
  } catch {
    return false;
  }
}

function isOwnScreen(url, uiDir) {
  try {
    const u = new URL(String(url));
    if (u.protocol !== "file:") return false;
    const file = path.normalize(fileURLToPath(u));
    const dir = path.normalize(uiDir) + path.sep;
    const eq = process.platform === "win32" ? (x) => x.toLowerCase() : (x) => x;
    return eq(file).startsWith(eq(dir)) && /\.html$/i.test(file);
  } catch {
    return false;
  }
}

module.exports = { sameOrigin, opensOutside, isOwnScreen };
