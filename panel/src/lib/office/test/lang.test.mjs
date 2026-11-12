// El idioma del juego (`L`, `tl`, `setGameLang` en engine.ts): cada texto marcado tiene su inglés, y una sesión
// entera en inglés no deja nada en castellano en lo que el juego dice con sus propias palabras.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { register } from "node:module";

register("./ts-ext.mjs", import.meta.url);
const { L, tl, setGameLang, gameLang, gameLocale, gameTexts, applyEvent, createWorld, tick } = await import("../engine.ts");
const { demoRun } = await import("../demo.ts");

const HERE = dirname(fileURLToPath(import.meta.url));

/** Las claves de los textos marcados con «L» en un archivo (la plantilla con «{}» en cada valor). */
function keysOf(src) {
  const keys = [];
  const re = /(?<![A-Za-z0-9_$.])L`/g;
  for (let m; (m = re.exec(src)); ) {
    let i = m.index + 2;
    let key = "";
    // Hasta la comilla que cierra, salteando lo de adentro de cada ${ } (que puede tener otras plantillas)
    for (;;) {
      const c = src[i];
      if (c === undefined) throw new Error("plantilla sin cerrar");
      if (c === "`") break;
      if (c === "\\") {
        key += src.slice(i, i + 2);
        i += 2;
      } else if (c === "$" && src[i + 1] === "{") {
        key += "{}";
        i = skipExpr(src, i + 2);
      } else {
        key += c;
        i++;
      }
    }
    keys.push(key);
  }
  return keys;
}
/** Dónde termina la expresión de un `${` que empieza en `i` (después de su `}`). */
function skipExpr(src, i) {
  let depth = 0;
  for (;;) {
    const c = src[i];
    if (c === undefined) throw new Error("expresión sin cerrar");
    if (c === "`") {
      // Una plantilla adentro: hasta su cierre
      i++;
      while (src[i] !== "`") {
        if (src[i] === "\\") i += 2;
        else if (src[i] === "$" && src[i + 1] === "{") i = skipExpr(src, i + 2);
        else i++;
      }
      i++;
    } else if (c === '"' || c === "'") {
      const q = c;
      i++;
      while (src[i] !== q) i += src[i] === "\\" ? 2 : 1;
      i++;
    } else if (c === "{") {
      depth++;
      i++;
    } else if (c === "}") {
      if (depth === 0) return i + 1;
      depth--;
      i++;
    } else i++;
  }
}

test("cada texto del juego marcado con «L» tiene su inglés", () => {
  const known = new Set(gameTexts());
  const missing = [];
  let total = 0;
  for (const f of ["engine.ts", "draw.ts", "camera.ts", "desk.ts"]) {
    for (const k of keysOf(readFileSync(join(HERE, "..", f), "utf8"))) {
      total++;
      if (!known.has(k)) missing.push(`${f}: ${JSON.stringify(k)}`);
    }
  }
  assert.ok(total > 120, `se encontraron ${total} textos: la búsqueda no está viendo los archivos`);
  assert.deepEqual(missing, [], "textos sin traducir (sumalos a EN en engine.ts)");
});

test("L y tl: en castellano sale lo escrito; en inglés, la traducción con sus valores (también en otro orden)", () => {
  try {
    setGameLang("es");
    assert.equal(L`Me pongo con ${"TASK-1"}`, "Me pongo con TASK-1");
    assert.equal(tl("Por hacer"), "Por hacer");
    assert.equal(gameLocale(), "es-AR");
    setGameLang("en");
    assert.equal(gameLang(), "en");
    assert.equal(L`Me pongo con ${"TASK-1"}`, "On it: TASK-1");
    assert.equal(L`Sin cupo en ${"codex"}: sigo con ${"cursor"}`, "codex out of quota: carrying on with cursor");
    assert.equal(tl("Por hacer"), "To do");
    assert.equal(tl("algo que no está"), "algo que no está", "sin traducción queda como está");
    assert.equal(gameLocale(), "en-US");
    setGameLang("fr");
    assert.equal(gameLang(), "es", "un idioma que no se conoce es castellano");
  } finally {
    setGameLang("es");
  }
});

test("una sesión entera en inglés: lo que dice el juego (globos, diario, fichas) no queda en castellano", () => {
  try {
    setGameLang("en");
    const { run, events } = demoRun();
    const w = createWorld(run);
    const seen = new Set();
    const look = () => {
      for (const a of w.actors) {
        if (a.bubble) seen.add(a.bubble.text);
        if (a.last) seen.add(a.last);
      }
      for (const n of Object.values(w.deskNote ?? {})) if (n?.text) seen.add(n.text);
      if (w.gate?.text) seen.add(w.gate.text);
    };
    for (const ev of events) {
      applyEvent(w, ev);
      for (let i = 0; i < 12; i++) {
        tick(w, 250);
        look();
      }
    }
    for (const f of w.feed) seen.add(f.text);
    for (const z of w.room.zones ?? []) seen.add(z.label);
    // Palabras del juego en castellano que no son parte del contenido de la demo (los pedidos, las tareas y lo que
    // escriben los agentes son de la sesión: van en el idioma en que se escribieron)
    const spanish = /\b(Me pongo|Terminó|terminó|empezó|Trabaja|Recibí|Te paso|Te devuelvo|devuelve|pregunta a|responde|Espera tu|Aprobaste|Pediste|La sesión|Entregado|Entrega:|Vuelta|Listo|Arrancó|Armo|Junto lo|Volví|Sigo yo|Tomaste|Cambio de turno|sigo con|quedó trabada|salteada|hecha!|No pudo|No pude|Paso cortado|Respondiste|consulta)\b/;
    const left = [...seen].filter((t) => spanish.test(t));
    assert.deepEqual(left, [], "textos del juego que quedaron en castellano");
    assert.ok([...seen].some((t) => /^On it: /.test(t)), "los globos salen en inglés");
    assert.ok(w.feed.some((f) => /finished/.test(f.text)), "el diario sale en inglés");
  } finally {
    setGameLang("es");
  }
});
