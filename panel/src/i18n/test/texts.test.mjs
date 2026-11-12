// Los textos de las pantallas con tr("…") / tx("…") (src/i18n/text.ts): cada uno tiene que estar en el diccionario inglés
// (messages/texts/en/*.json), con las mismas variables; el diccionario no guarda textos que ya no se usan, y una clave
// repetida en dos archivos dice lo mismo en los dos.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const SRC = fileURLToPath(new URL("../..", import.meta.url));
const DICT = fileURLToPath(new URL("../../../messages/texts/en", import.meta.url));
const norm = (s) => String(s).replace(/\s+/g, " ").trim();
// El juego de la Oficina (lib/office) se copia al celular, que no tiene este traductor; i18n/ es el traductor mismo
const SKIP = /[\\/](i18n|lib[\\/]office)[\\/]/;

function walk(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(e.name) && !SKIP.test(p)) out.push(p);
  }
  return out;
}

function used() {
  const keys = new Map();
  for (const f of walk(SRC)) {
    const src = readFileSync(f, "utf8");
    for (const m of src.matchAll(/\bt[rx]\(\s*("(?:[^"\\]|\\.)*")/g)) keys.set(norm(JSON.parse(m[1])), relative(SRC, f));
  }
  return keys;
}

function dictionary() {
  const files = readdirSync(DICT).filter((f) => f.endsWith(".json"));
  const merged = {};
  const clashes = [];
  for (const f of files) {
    for (const [k, v] of Object.entries(JSON.parse(readFileSync(join(DICT, f), "utf8")))) {
      if (k in merged && merged[k] !== v) clashes.push(`${k}: «${merged[k]}» / «${v}» (${f})`);
      merged[k] = v;
    }
  }
  return { files, merged, clashes };
}

const vars = (s) => [...new Set([...String(s).matchAll(/\{(\w+)\s*[,}]/g)].map((m) => m[1]))].sort();

test("cada texto de las pantallas tiene su inglés, y el diccionario no guarda de más", () => {
  const keys = used();
  const { merged } = dictionary();
  const missing = [...keys].filter(([k]) => !(k in merged)).map(([k, f]) => `${f}: ${k}`);
  assert.deepEqual(missing, [], "textos sin traducir (sumalos a messages/texts/en/)");
  const extra = Object.keys(merged).filter((k) => !keys.has(k));
  assert.deepEqual(extra, [], "textos del diccionario que ya no se usan");
});

test("las traducciones tienen las mismas variables, no están vacías y no se contradicen", () => {
  const { merged, clashes } = dictionary();
  assert.deepEqual(clashes, [], "la misma clave traducida distinto en dos archivos");
  for (const [k, v] of Object.entries(merged)) {
    assert.ok(typeof v === "string" && v.trim(), `vacía: ${k}`);
    assert.deepEqual(vars(v), vars(k), `variables distintas en: ${k}`);
  }
});

test("index.ts importa todos los archivos del diccionario", () => {
  const index = readFileSync(join(DICT, "index.ts"), "utf8");
  for (const f of dictionary().files) assert.ok(index.includes(`"./${f}"`), `index.ts no importa ${f}`);
});
