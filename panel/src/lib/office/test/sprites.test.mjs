// Pruebas de qué animación le toca a Vos (sprites.ts): Node carga el .ts sin compilar (22.6 o más nuevo).
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

// (los archivos del juego se importan entre sí sin extensión)
register("./ts-ext.mjs", import.meta.url);
const { createWorld } = await import("../engine.ts");
const { bossRow } = await import("../sprites.ts");

test("Vos: escribe si chateás, piensa si hay consultas, quieto si falta tu aprobación", () => {
  const all = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const w = createWorld({ id: "r", roles: [{ id: "dev" }] });
  assert.equal(bossRow(w, all), 1);
  w.questions = 1;
  assert.equal(bossRow(w, all), 9);
  Object.assign(w.actors[0], { chatting: true });
  assert.equal(bossRow(w, all), 4);
  assert.equal(bossRow(w, [1]), 1, "sin esa animación, la quieta");
});
