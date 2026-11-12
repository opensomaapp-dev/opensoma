// Pruebas de las variantes de color de los robots (sprites.ts): Node carga el .ts sin compilar (22.6 o más nuevo).
import { test } from "node:test";
import assert from "node:assert/strict";
import { VARIANT_HUES, shiftHue } from "../sprites.ts";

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
