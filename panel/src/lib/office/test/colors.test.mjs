// Pruebas de las variantes de color de los robots (sprites.ts): Node carga el .ts sin compilar (22.6 o más nuevo).
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

// (`sprites.ts` importa otras partes del juego sin extensión)
register("./ts-ext.mjs", import.meta.url);
const { VARIANT_HUES, dyeSuit, shiftHue } = await import("../sprites.ts");
const { OFFICE_HUES, hueRgb, officeHues } = await import("../building.ts");

const px = (...rgba) => new Uint8ClampedArray(rgba);

test("la primera vuelta es el color original", () => {
  assert.equal(VARIANT_HUES[0], 0);
  const d = px(62, 230, 240, 255);
  shiftHue(d, 0);
  assert.deepEqual([...d], [62, 230, 240, 255]);
});

test("cambia el tono de lo que tiene color, sin cambiar cuán claro es", () => {
  const d = px(62, 230, 240, 255); // cian de las luces
  shiftHue(d, 150);
  assert.notDeepEqual([...d.slice(0, 3)], [62, 230, 240]);
  const light = (r, g, b) => (Math.max(r, g, b) + Math.min(r, g, b)) / 2;
  assert.ok(Math.abs(light(...d.slice(0, 3)) - light(62, 230, 240)) <= 2);
  assert.equal(d[3], 255);
});

test("lo blanco, gris, negro y transparente queda igual", () => {
  const d = px(245, 245, 250, 255, 128, 128, 130, 255, 12, 14, 20, 255, 255, 0, 0, 0);
  const before = [...d];
  shiftHue(d, 150);
  assert.deepEqual([...d], before);
});

test("todas las variantes dan colores distintos", () => {
  const out = new Set(VARIANT_HUES.map((deg) => {
    const d = px(62, 230, 240, 255);
    shiftHue(d, deg);
    return d.slice(0, 3).join(",");
  }));
  assert.equal(out.size, VARIANT_HUES.length);
});

// ── El color de cada oficina: el traje de su Vos ────────────────────────────────────────────────────────────────

test("el traje de Vos toma el color de su oficina; la piel, el pelo, la camisa y la tablet quedan igual", () => {
  const suit = [20, 45, 110, 255]; // el azul marino del saco
  const rest = [245, 200, 165, 255, 22, 26, 44, 255, 240, 242, 250, 255, 62, 230, 240, 255, 20, 45, 110, 0]; // piel, pelo, camisa, tablet, transparente
  const d = px(...suit, ...rest);
  dyeSuit(d, 0);
  const [r, g, b] = d;
  assert.ok(r > 120 && r > g * 2 && r > b * 2, `el saco queda rojo: ${r}, ${g}, ${b}`);
  assert.deepEqual([...d.slice(4)], rest);
});

test("cada oficina tiene su color: siempre el mismo para el mismo nombre, y distinto del de las otras", () => {
  const names = ["DESKTOP-JVEJTUF", "DESKTOP-A1B2C3D", "thinkpad"];
  const a = officeHues(names);
  // En otra PC (o en el celular) la lista llega en otro orden: el color no cambia
  const b = officeHues([...names].reverse());
  for (const n of names) assert.equal(a.get(n), b.get(n));
  assert.equal(new Set(a.values()).size, 3);
  for (const h of a.values()) assert.ok(OFFICE_HUES.includes(h));
  // Hasta ocho oficinas, ninguna repite color; con más, se repiten pero todas tienen uno
  const eight = officeHues(Array.from({ length: 8 }, (_, i) => `pc-${i}`));
  assert.equal(new Set(eight.values()).size, 8);
  assert.equal(officeHues(Array.from({ length: 12 }, (_, i) => `pc-${i}`)).size, 12);
  assert.match(hueRgb(0), /^\d+, \d+, \d+$/);
});
