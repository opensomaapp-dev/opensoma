// El edificio (`building.ts`): un piso por oficina, los ascensores con la persona de cada una y qué piso se toca.
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

register("./ts-ext.mjs", import.meta.url);
const { boxOutline, createBuilding, floorAt, floorZ, groundZ, project, riderAlpha, roomPlace, scatterTeam, sceneBounds, seeded, stepBuilding } = await import("../building.ts");
const { createWorld } = await import("../engine.ts");
const { iso } = await import("../draw.ts");
const { BUILDING: A } = await import("../art/building-atlas.ts");

const centerOf = (i) => project(A, { x: 0.5, y: -A.medidas.fondo / 2, z: floorZ(A, i) + A.medidas.alto / 2 });

test("el arte del edificio trae sus cuatro piezas y las medidas del modelo", () => {
  for (const name of ["base", "piso", "techo", "cabina"]) assert.ok(A.piezas[name].w > 0 && A.piezas[name].h > 0, name);
  assert.equal(A.medidas.cabinasY.length, 3, "tres ascensores");
  // Los ejes de la vista del juego: X e Y a 2:1, Z hacia arriba
  assert.equal(A.ejes.x[0], 16);
  assert.ok(Math.abs(A.ejes.x[1] - 8) < 0.01 && Math.abs(A.ejes.y[1] + 8) < 0.01);
  assert.ok(A.ejes.z[0] === 0 && A.ejes.z[1] < 0);
});

test("tocar: cada piso responde por su número, la planta baja es -1 y afuera no hay nada", () => {
  for (let i = 0; i < 3; i++) assert.equal(floorAt(A, 3, centerOf(i)), i);
  const lobby = project(A, { x: 0.5, y: -A.medidas.fondo / 2, z: groundZ(A) / 2 });
  assert.equal(floorAt(A, 3, lobby), -1);
  assert.equal(floorAt(A, 3, { x: -4000, y: 0 }), null);
  // Con un piso menos, el lugar del tercero ya no es un piso (es la terraza, que se ve más arriba)
  assert.notEqual(floorAt(A, 2, project(A, { x: 0.5, y: -A.medidas.fondo / 2, z: floorZ(A, 2) + A.medidas.alto - 0.2 })), 2);
});

test("el contorno de un piso son seis puntos y el edificio entra en su cuadro, que crece con los pisos", () => {
  assert.equal(boxOutline(A, 0, A.medidas.alto).length, 6);
  const b3 = sceneBounds(A, 3);
  const b5 = sceneBounds(A, 5);
  assert.ok(b5.h > b3.h && b5.w === b3.w);
  for (const i of [0, 2]) {
    const p = centerOf(i);
    assert.ok(p.x > b3.x && p.x < b3.x + b3.w && p.y > b3.y && p.y < b3.y + b3.h);
  }
});

test("en cada piso entra justa la sala de la Oficina: la vista del edificio y la del juego son la misma", () => {
  // El piso mide lo que la sala de un equipo de hasta 7 agentes
  const world = createWorld({ id: "r", roles: Array.from({ length: 7 }, (_, i) => ({ id: `rol-${i}`, tool: "codex" })), tasks: {} });
  const { gx, gy } = world.room;
  const [sx, sy, scale] = A.medidas.sala;
  assert.deepEqual([gx, gy], [sx, sy]);
  // A lo ancho sobra el hall de los ascensores; de fondo, justo
  assert.ok(A.medidas.ancho > gx * scale + 2 && Math.abs(A.medidas.fondo - gy * scale) < 1e-9);
  for (const i of [0, 2]) {
    const place = roomPlace(A, i, gx, gy);
    assert.equal(place.scale, scale);
    // Cualquier baldosa del juego cae en el mismo punto que su lugar en el modelo
    for (const [x, y] of [[0, 0], [gx, 0], [0, gy], [gx, gy], [7, 11]]) {
      const game = iso(x, y);
      const model = project(A, { x: -A.medidas.ancho / 2 + x * scale, y: A.medidas.fondo / 2 - y * scale, z: floorZ(A, i) + A.medidas.losa });
      assert.ok(Math.abs(place.at.x + game.x * scale - model.x) < 0.01 && Math.abs(place.at.y + game.y * scale - model.y) < 0.01, `baldosa ${x},${y}`);
    }
  }
  // Una sala más grande que el piso se achica hasta entrar
  const big = roomPlace(A, 0, gx, gy * 2);
  assert.equal(big.scale, scale / 2);
});

test("en el edificio el equipo queda quieto, repartido al azar por su sala (y con la misma semilla, igual)", () => {
  const make = () => createWorld({ id: "r", roles: Array.from({ length: 7 }, (_, i) => ({ id: `rol-${i}`, tool: "codex" })), tasks: {} });
  const a = make();
  const b = make();
  const c = make();
  scatterTeam(a, seeded(42));
  scatterTeam(b, seeded(42));
  scatterTeam(c, seeded(43));
  const where = (w) => w.actors.map((x) => [x.x, x.y, x.state]);
  assert.deepEqual(where(a), where(b), "la misma semilla deja a todos en el mismo lugar");
  assert.notDeepEqual(where(a), where(c), "otra semilla, otro reparto");
  const { gx, gy, furniture } = a.room;
  for (const x of a.actors) {
    // Dentro de la sala, lejos de las paredes, y quieto
    assert.ok(x.x >= 2 && x.x <= gx - 2 && x.y >= 2 && x.y <= gy - 2);
    assert.equal(x.path.length, 0);
    assert.equal(x.away, false);
    assert.ok(x.state === "work" || x.state === "idle");
    // Fuera de los muebles
    assert.ok(!furniture.some((f) => x.x > f.box.x && x.x < f.box.x + f.box.w && x.y > f.box.y && x.y < f.box.y + f.box.h));
  }
  // Nadie encima de otro
  for (let i = 0; i < a.actors.length; i++) for (let j = i + 1; j < a.actors.length; j++) assert.ok(Math.hypot(a.actors[i].x - a.actors[j].x, a.actors[i].y - a.actors[j].y) >= 1);
});

test("la vida del edificio: cada persona sube a su piso en ascensor y vuelve a bajar, sin compartir cabina", () => {
  const s = createBuilding(A, 3);
  assert.equal(s.people.length, 3);
  const seen = s.people.map(() => new Set());
  let top = groundZ(A);
  for (let i = 0; i < 60 * 90; i++) {
    stepBuilding(A, s, 1 / 60);
    s.people.forEach((p, k) => seen[k].add(p.stage));
    for (const c of s.cabins) {
      top = Math.max(top, c.z);
      // La cabina no se sale de sus rieles
      assert.ok(c.z >= groundZ(A) - 0.001 && c.z <= floorZ(A, 2) + A.medidas.losa + 0.001);
      if (c.rider !== null) {
        // Quien viaja va en su cabina y a la altura de ella
        const p = s.people[c.rider];
        assert.ok(p.stage === "up" || p.stage === "down");
        assert.equal(s.cabins[p.cabin], c);
        assert.ok(Math.abs(p.pos.z - c.z) < 0.5);
      }
    }
    // Nadie viaja en dos cabinas ni dos en la misma
    const riders = s.cabins.map((c) => c.rider).filter((r) => r !== null);
    assert.equal(new Set(riders).size, riders.length);
  }
  assert.ok(top >= floorZ(A, 2), "alguna cabina llegó al último piso");
  // Nadie sale a la vereda: fuera de la cabina, solo se camina en los pisos
  for (const stages of seen) for (const st of stages) assert.ok(["away", "waiting", "up", "entering", "inside", "leaving", "calling", "down"].includes(st), st);
  for (const stages of seen) for (const st of ["up", "inside", "down"]) assert.ok(stages.has(st), `todos pasaron por ${st}`);
  // En la planta baja se entra y se sale por el hall: quien viaja aparece al subirse y se va al llegar; en viaje, entero
  const s3 = createBuilding(A, 1);
  let fadedIn = false;
  let fadedOut = false;
  for (let i = 0; i < 60 * 60; i++) {
    stepBuilding(A, s3, 1 / 60);
    const c = s3.cabins[0];
    const alpha = riderAlpha(A, c);
    assert.ok(alpha >= 0 && alpha <= 1);
    if (c.rider === null) assert.equal(alpha, 0);
    else if (Math.abs(c.z - groundZ(A)) > 0.01) assert.equal(alpha, 1, "en viaje y en los pisos se ve entero");
    else if (alpha < 1 && c.target !== null) fadedIn = true;
    else if (alpha < 1) fadedOut = true;
  }
  assert.ok(fadedIn && fadedOut, "abajo aparece al subirse y se va al llegar");
  // Arriba, cada uno está en su piso
  const s2 = createBuilding(A, 3);
  for (let i = 0; i < 60 * 60; i++) {
    stepBuilding(A, s2, 1 / 60);
    for (const p of s2.people) if (p.stage === "inside") assert.ok(Math.abs(p.pos.z - (floorZ(A, p.office) + A.medidas.losa)) < 0.001);
  }
});
