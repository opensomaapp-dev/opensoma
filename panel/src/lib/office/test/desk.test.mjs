// Pruebas de qué muestran las pantallas holográficas de cada puesto (desk.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

// desk.ts importa la cámara sin extensión: se resuelve con ts-ext.mjs
register("./ts-ext.mjs", import.meta.url);
const { screensOf, stationOf } = await import("../desk.ts");
const { createWorld } = await import("../engine.ts");
const { bossRow } = await import("../sprites.ts");

const world = () => createWorld({ id: "r", roles: [{ id: "dev" }] });
const actor = (w, patch) => Object.assign(w.actors[0], patch);

test("según lo que hace: IDE si edita, consola si corre algo, documentación si lee", () => {
  const w = world();
  assert.deepEqual(screensOf(actor(w, { state: "work", last: "Edita src/clientes/alta.ts" }), w), ["ide", "consola"]);
  assert.deepEqual(screensOf(actor(w, { state: "work", last: "Corre npm run build" }), w), ["consola", "ide"]);
  assert.deepEqual(screensOf(actor(w, { state: "work", last: "Prueba alta con pasaporte" }), w), ["consola", "pruebas"]);
  assert.deepEqual(screensOf(actor(w, { state: "work", last: "Lee specs/alta-clientes.md" }), w), ["docs", "ide"]);
  assert.deepEqual(screensOf(actor(w, { state: "work", last: null }), w), ["ide", "consola"], "sin saber qué hace: código");
});

test("libre, trabado, sin cupo y puesto vacío", () => {
  const w = world();
  assert.deepEqual(screensOf(actor(w, { state: "idle" }), w), ["espera", "espera"]);
  assert.deepEqual(screensOf(actor(w, { state: "blocked" }), w), ["error", "consola"]);
  assert.deepEqual(screensOf(actor(w, { state: "sleep" }), w), ["apagada", "apagada"]);
  assert.deepEqual(screensOf(null, w), ["apagada", "apagada"]);
});

test("Vos: escribe si chateás, piensa si hay consultas, quieto si falta tu aprobación", () => {
  const all = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const w = world();
  assert.equal(bossRow(w, all), 1);
  w.questions = 1;
  assert.equal(bossRow(w, all), 9);
  actor(w, { chatting: true });
  assert.equal(bossRow(w, all), 4);
  assert.equal(bossRow(w, [1]), 1, "sin esa animación, la quieta");
});

test("el oficio de cada puesto: sale de las etapas del equipo y, si no, del nombre del rol", () => {
  const w = { stages: { plan: ["lider"], close: ["cierre-final"], publish: ["mensajero"] } };
  assert.equal(stationOf(w, "lider"), "plan");
  assert.equal(stationOf(w, "mensajero"), "entrega");
  assert.equal(stationOf(w, "cierre-final"), "obra", "cerrar no dice de qué oficio es (puede documentar, revisar o probar): manda su nombre");
  assert.equal(stationOf(w, "tester"), "pruebas");
  assert.equal(stationOf(w, "qa-2"), "pruebas");
  assert.equal(stationOf(w, "revisor"), "revision");
  assert.equal(stationOf(w, "code-reviewer"), "revision");
  assert.equal(stationOf(w, "devops"), "entrega");
  assert.equal(stationOf(w, "tech-lead"), "plan");
  assert.equal(stationOf(w, "analista"), "plan");
  assert.equal(stationOf(w, "dev-backend-1"), "obra");
  assert.equal(stationOf(w, "redactor"), "obra", "un rol que no se reconoce (el equipo no tiene por qué ser de software)");
  assert.equal(stationOf(w, "tester·2"), "pruebas", "una copia en paralelo es del oficio de su rol");
  assert.equal(stationOf(w, null), "obra");
});
