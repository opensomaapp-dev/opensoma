// La cocina de la oficina clara (`setKitchen` en engine.ts): donde descansa el equipo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { KITCHEN_DEPTH, createWorld, kitchenAt, layoutKitchen, route, setKitchen, tick } from "../engine.ts";

const run = (roles = ["lider", "dev-1", "dev-2", "tester", "revisor"]) =>
  createWorld({ id: "r1", order: "Alta de clientes", status: "running", roles: roles.map((id) => ({ id, tool: "claude-code" })), tasks: {} });
const runFor = (w, ms) => {
  for (let t = 0; t < ms; t += 50) tick(w, 50, () => 0.5);
};

test("la cocina se suma adelante de la sala y se saca sin dejar rastro", () => {
  const w = run();
  const gy = w.room.gy;
  setKitchen(w, true);
  assert.equal(w.room.gy, gy + KITCHEN_DEPTH);
  assert.equal(w.kitchen.y0, gy);
  setKitchen(w, true);
  assert.equal(w.room.gy, gy + KITCHEN_DEPTH, "encenderla dos veces no la agranda de nuevo");
  setKitchen(w, false);
  assert.equal(w.room.gy, gy);
  assert.equal(w.kitchen, null);
});

test("tiene de todo y cada lugar queda en el piso, sin pisar un mueble ni otro lugar", () => {
  for (const gx of [20, 34, 60]) {
    const { items, spots } = layoutKitchen(gx, 17);
    const kinds = new Set(items.map((i) => i.kind));
    for (const k of ["heladera", "mesada", "dispenser", "desayunador", "banqueta", "mesa", "silla", "sillon", "mesita", "tv", "sillon-juegos", "gaseosas", "snacks", "biblioteca", "biblioteca-frente", "sillon-lectura", "lampara", "alfombra"]) assert.ok(kinds.has(k), `con ${gx} de ancho hay ${k}`);
    for (const k of ["cafe", "heladera", "micro", "agua", "barra", "mesa", "sillon", "charla", "juego", "gaseosa", "snack", "libros", "lectura"]) assert.ok(spots.some((s) => s.kind === k), `un lugar para ${k}`);
    assert.equal(new Set(spots.map((s) => `${s.x},${s.y}`)).size, spots.length);
    for (const s of spots) {
      assert.ok(s.x > 0.5 && s.x < gx - 0.5 && s.y > 17 && s.y < 17 + KITCHEN_DEPTH - 0.5, `dentro de la cocina (${s.kind} en ${s.x}, ${s.y})`);
      for (const it of items.filter((i) => i.solid)) assert.ok(!(s.x > it.box.x && s.x < it.box.x + it.box.w && s.y > it.box.y && s.y < it.box.y + it.box.h), `${s.kind} no queda adentro de ${it.kind}`);
      // Quien tiene a alguien al lado para charlar, lo tiene de verdad (y es mutuo)
      if (s.mate !== undefined) assert.equal(spots[s.mate].mate, spots.indexOf(s));
      // Cada lugar para sacar un libro dice de qué biblioteca (a esa le falta el libro después)
      if (s.kind === "libros") assert.ok(["biblioteca", "biblioteca-frente"].includes(items[s.shelf]?.kind), `libros en ${s.x}, ${s.y} tiene su biblioteca`);
    }
  }
  // Una sala más ancha tiene más lugares
  assert.ok(layoutKitchen(60, 17).spots.length > layoutKitchen(20, 17).spots.length);
});

test("sin trabajo, el equipo va a la cocina: cada uno a un lugar distinto, y se llega caminando", () => {
  const w = run();
  setKitchen(w, true);
  runFor(w, 24_000);
  const resting = w.actors.map((a) => kitchenAt(w, a)).filter(Boolean);
  assert.equal(resting.length, w.actors.length, "todos descansando en su lugar");
  assert.equal(new Set(resting.map((r) => r.index)).size, w.actors.length);
  for (const a of w.actors) assert.ok(a.y > w.kitchen.y0, `${a.key} está en la cocina`);
  // Los dos primeros se sentaron a jugar: la tele ya tiene quién la mire
  assert.equal(resting.filter((r) => r.spot.kind === "juego").length, 2);
  // Se puede ir de un puesto a cualquier lugar (los muebles no encierran ninguno)
  for (const s of w.kitchen.spots) {
    const path = route(w, w.desks[0].seat, { x: s.x, y: s.y });
    assert.deepEqual(path.at(-1), { x: s.x, y: s.y });
  }
});

test("cada tanto cambian de lugar (hacen otra cosa), y con la sesión detenida se quedan donde están", () => {
  const w = run();
  setKitchen(w, true);
  runFor(w, 24_000);
  const before = Object.fromEntries(w.actors.map((a) => [a.key, w.kitchen.at[a.key]]));
  runFor(w, 60_000);
  const moved = w.actors.filter((a) => w.kitchen.at[a.key] !== before[a.key]);
  assert.ok(moved.length >= 3, `cambiaron de lugar ${moved.length}`);
  assert.equal(new Set(w.actors.map((a) => w.kitchen.at[a.key])).size, w.actors.length, "siguen sin pisarse");
  w.status = "stopped";
  const frozen = w.actors.map((a) => w.kitchen.at[a.key]).join();
  runFor(w, 60_000);
  assert.equal(w.actors.map((a) => w.kitchen.at[a.key]).join(), frozen);
});

test("al sacar la cocina, los que estaban ahí vuelven a su base de carga", () => {
  const w = run();
  setKitchen(w, true);
  runFor(w, 24_000);
  setKitchen(w, false);
  for (const a of w.actors) assert.deepEqual({ x: a.x, y: a.y }, w.room.chargers[a.desk]);
});

test("el rincón de lectura: se saca un libro de la biblioteca y se lo lee en un sillón (a los sillones no se llega sin libro)", () => {
  const w = run();
  setKitchen(w, true);
  const k = w.kitchen;
  const shelf = k.spots.findIndex((s) => s.kind === "libros");
  const seats = k.spots.map((s, i) => (s.kind === "lectura" ? i : -1)).filter((i) => i >= 0);
  assert.equal(seats.length, 2);
  // Nadie va derecho a un sillón de lectura; y si nadie está leyendo, uno va solo a buscar un libro (el rincón se ve
  // en uso)
  let read = false;
  for (let t = 0; t < 90_000; t += 500) {
    runFor(w, 500);
    for (const a of w.actors) if (seats.includes(k.at[a.key])) assert.ok(a.book, `${a.key} no se sentó a leer sin libro`);
    read ||= w.actors.some((a) => kitchenAt(w, a)?.spot.kind === "lectura");
  }
  assert.ok(read, "alguien fue solo a leer");
  assert.ok(w.actors.filter((a) => a.book).length <= 1, "sin juntarse todos a leer");
  // Uno va a la biblioteca: saca el libro y, al rato, lo lleva a un sillón libre
  for (const x of w.actors) {
    if (!seats.includes(k.at[x.key]) && k.spots[k.at[x.key]]?.kind !== "libros") continue;
    k.at[x.key] = undefined;
    x.book = false;
  }
  const a = w.actors.find((x) => k.at[x.key] !== shelf);
  k.at[a.key] = shelf;
  k.next[a.key] = 0;
  delete k.since[a.key];
  a.path = route(w, a, k.spots[shelf]);
  a.idleSince = Number.POSITIVE_INFINITY;
  runFor(w, 12_000);
  assert.ok(seats.includes(k.at[a.key]), "fue a un sillón de lectura");
  assert.equal(a.book, true, "con el libro");
  assert.equal(a.bookFrom, k.spots[shelf].shelf, "y se sabe de qué biblioteca lo sacó");
  runFor(w, 8_000);
  assert.equal(kitchenAt(w, a)?.spot.kind, "lectura", "y se sentó a leer");
  // Si le toca trabajar, deja el libro
  a.state = "work";
  runFor(w, 100);
  assert.equal(a.book, false);
  assert.equal(a.bookFrom, undefined);
});
