// Los diccionarios del panel: el inglés tiene que tener las mismas claves que el castellano (la referencia) y las mismas
// variables {x} en cada texto. Una clave que falta en inglés se vería en castellano; una de más es basura.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const load = (l) => JSON.parse(readFileSync(fileURLToPath(new URL(`../../../messages/${l}.json`, import.meta.url)), "utf8"));

/** Las hojas del diccionario: { "Sidebar.items.home": "Inicio", … } */
function flat(obj, prefix = "", out = {}) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object") flat(v, key, out);
    else out[key] = v;
  }
  return out;
}

const vars = (s) => [...String(s).matchAll(/\{(\w+)/g)].map((m) => m[1]).sort();

test("es y en tienen las mismas claves", () => {
  const es = Object.keys(flat(load("es"))).sort();
  const en = Object.keys(flat(load("en"))).sort();
  assert.deepEqual(en.filter((k) => !es.includes(k)), [], "claves en inglés que no están en castellano");
  assert.deepEqual(es.filter((k) => !en.includes(k)), [], "claves en castellano sin traducir");
});

test("cada texto usa las mismas variables en los dos idiomas", () => {
  const es = flat(load("es"));
  const en = flat(load("en"));
  for (const k of Object.keys(es)) {
    if (k in en) assert.deepEqual(vars(en[k]), vars(es[k]), `variables distintas en ${k}`);
  }
});

test("ningún texto vacío", () => {
  for (const l of ["es", "en"]) {
    for (const [k, v] of Object.entries(flat(load(l)))) assert.ok(typeof v === "string" && v.trim(), `${l}: ${k} vacío`);
  }
});
