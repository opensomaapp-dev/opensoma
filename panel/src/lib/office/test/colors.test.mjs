// Pruebas del color de cada oficina (building.ts): Node carga el .ts sin compilar (22.6 o más nuevo).
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

// (los archivos del juego se importan entre sí sin extensión)
register("./ts-ext.mjs", import.meta.url);
const { OFFICE_HUES, hueRgb, officeHues } = await import("../building.ts");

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
