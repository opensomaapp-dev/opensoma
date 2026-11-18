const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { format, normalize, translator, ATTRS } = require("../ui/i18n.js");

/**
 * Los textos de opensoma por fuera del panel (menú, avisos, inicio, cargando) se traducen con tr("texto en castellano").
 * Esta prueba junta todos —los tr("…") del código y el HTML fijo de las pantallas— y revisa que el diccionario inglés
 * (ui/locales/en.json) tenga exactamente esos, con las mismas variables.
 */
const ROOT = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const CODE = ["main.cjs", "lib/run-watch.cjs", "lib/board-watch.cjs", "ui/home.html", "ui/loading.html"];
const PAGES = ["ui/home.html", "ui/loading.html"];
const EN = JSON.parse(read("ui/locales/en.json"));

/** Los tr("…") del código (siempre con un texto fijo: si no, no se puede revisar). */
function codeKeys() {
  const keys = new Map();
  for (const f of CODE) {
    const src = read(f);
    for (const m of src.matchAll(/\btr\(\s*("(?:[^"\\]|\\.)*")/g)) keys.set(normalize(JSON.parse(m[1])), f);
    // tr(variable) o tr(`…`) no se pueden revisar: no se usan
    const raros = [...src.matchAll(/\btr\(\s*([^"\s)])/g)].map((m) => m[0]);
    assert.deepEqual(raros, [], `${f}: tr() con algo que no es un texto fijo`);
  }
  return keys;
}

/** El HTML fijo de las pantallas: los textos y los atributos que traduce translateDom. */
function pageKeys() {
  const keys = new Map();
  for (const f of PAGES) {
    const html = read(f)
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/<script[\s\S]*?<\/script>/g, "")
      .replace(/<style[\s\S]*?<\/style>/g, "");
    for (const m of html.matchAll(/>([^<]+)</g)) if (/\p{L}/u.test(m[1])) keys.set(normalize(m[1]), f);
    for (const a of ATTRS) for (const m of html.matchAll(new RegExp(`\\s${a}="([^"]*)"`, "g"))) if (/\p{L}/u.test(m[1])) keys.set(normalize(m[1]), f);
  }
  return keys;
}

const vars = (s) => [...new Set([...String(s).matchAll(/\{(\w+)\s*[,}]/g)].map((m) => m[1]))].sort();

test("el diccionario inglés tiene todos los textos de opensoma, y nada de más", () => {
  const all = new Map([...pageKeys(), ...codeKeys()]);
  const faltan = [...all].filter(([k]) => !(k in EN)).map(([k, f]) => `${f}: ${k}`);
  assert.deepEqual(faltan, [], "textos sin traducir en ui/locales/en.json");
  const sobran = Object.keys(EN).filter((k) => !all.has(k));
  assert.deepEqual(sobran, [], "textos del diccionario que ya no se usan");
});

test("cada traducción usa las mismas variables y no está vacía", () => {
  for (const [k, v] of Object.entries(EN)) {
    assert.ok(typeof v === "string" && v.trim(), `vacía: ${k}`);
    assert.deepEqual(vars(v), vars(k), `variables distintas en: ${k}`);
  }
});

test("format: variables, plurales con # y =0, y llaves anidadas", () => {
  assert.equal(format("{n} en esta PC", { n: 3 }), "3 en esta PC");
  assert.equal(format("Hola {nombre}"), "Hola {nombre}");
  const pl = "{n, plural, =0 {nada} one {# proyecto} other {# proyectos de {who}}}";
  assert.equal(format(pl, { n: 0, who: "x" }), "nada");
  assert.equal(format(pl, { n: 1, who: "x" }), "1 proyecto");
  assert.equal(format(pl, { n: 4, who: "Ana" }), "4 proyectos de Ana");
  assert.equal(format("{n, plural, one {# PC} other {# PCs}}", { n: 1 }, "en"), "1 PC");
});

test("translator: busca sin importar los espacios y sin traducción queda en castellano", () => {
  const tr = translator("en", { "Abrir carpeta…": "Open folder…", "{n} en esta PC": "{n} on this PC" });
  assert.equal(tr("  Abrir\n   carpeta…  "), "Open folder…");
  assert.equal(tr("{n} en esta PC", { n: 2 }), "2 on this PC");
  assert.equal(tr("Sin traducir {x}", { x: 1 }), "Sin traducir 1");
  assert.ok(tr.has("Abrir carpeta…") && !tr.has("otra cosa"));
});

test("lib/i18n.cjs: sin preferencia sigue a la PC; la preferencia manda", () => {
  const os = require("node:os");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-i18n-"));
  const prev = process.env.OPENSOMA_HOME;
  process.env.OPENSOMA_HOME = dir;
  try {
    const i18n = require("../lib/i18n.cjs");
    i18n.setSystemLocale("en-US");
    assert.equal(i18n.reload(), "en");
    assert.equal(i18n.tr("Abrir carpeta…"), EN["Abrir carpeta…"]);
    fs.writeFileSync(path.join(dir, "preferencias.json"), JSON.stringify({ idioma: "es" }));
    assert.equal(i18n.reload(), "es");
    assert.equal(i18n.tr("Abrir carpeta…"), "Abrir carpeta…");
    i18n.setSystemLocale("es-AR");
    fs.writeFileSync(path.join(dir, "preferencias.json"), JSON.stringify({ idioma: "en" }));
    assert.equal(i18n.reload(), "en");
    // Elegirlo desde opensoma no pisa lo demás (el agente por defecto)
    fs.writeFileSync(path.join(dir, "preferencias.json"), JSON.stringify({ defaultTool: "codex", idioma: "en" }));
    assert.equal(i18n.setLanguage("sistema"), "es");
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, "preferencias.json"), "utf8")), { defaultTool: "codex", idioma: "sistema" });
    assert.throws(() => i18n.setLanguage("fr"));
  } finally {
    if (prev === undefined) delete process.env.OPENSOMA_HOME;
    else process.env.OPENSOMA_HOME = prev;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
