// El edificio (`building.ts`): dos oficinas por piso (un ala cada una), los ascensores con la persona de cada una y
// qué oficina se toca.
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

register("./ts-ext.mjs", import.meta.url);
const { boxOutline, cancelErrand, createBuilding, onSidewalk, startErrand, stepBuilding: stepB, floorsFor, floorZ, frontAt, frontCapacity, frontSpot, FRONT_SIZE, groundZ, officeAt, officeFaces, project, riderAlpha, roomPlace, scatterTeam, sceneBounds, seeded, slotOf, stepBuilding, wingX } =
  await import("../building.ts");
const { createWorld, setKitchen } = await import("../engine.ts");
const { iso } = await import("../draw.ts");
const { BUILDING: A } = await import("../art/building-atlas-clara.ts");

/** Un punto en el medio del frente del ala de la oficina `k`. */
const frontOf = (k) => {
  const { floor, wing } = slotOf(k);
  const [x0, x1] = wingX(A, wing);
  return project(A, { x: (x0 + x1) / 2, y: -A.medidas.fondo / 2, z: floorZ(A, floor) + A.medidas.alto / 2 });
};

test("el arte del edificio trae sus cinco piezas y las medidas del modelo", () => {
  for (const name of ["base", "piso", "techo", "cabina", "dron"]) assert.ok(A.piezas[name].w > 0 && A.piezas[name].h > 0, name);
  assert.equal(A.medidas.cabinas.length, 3, "tres ascensores");
  // Los ascensores están delante del hall, que va en el medio
  for (const [x, y] of A.medidas.cabinas) assert.ok(Math.abs(x) < A.medidas.hall / 2 && y < -A.medidas.fondo / 2);
  // Los ejes de la vista del juego: X e Y a 2:1, Z hacia arriba
  assert.equal(A.ejes.x[0], 16);
  assert.ok(Math.abs(A.ejes.x[1] - 8) < 0.01 && Math.abs(A.ejes.y[1] + 8) < 0.01);
  assert.ok(A.ejes.z[0] === 0 && A.ejes.z[1] < 0);
});

test("dos oficinas por piso: cada una en su ala, de abajo hacia arriba y de izquierda a derecha", () => {
  assert.deepEqual([0, 1, 2, 3, 4].map(slotOf), [{ floor: 0, wing: 0 }, { floor: 0, wing: 1 }, { floor: 1, wing: 0 }, { floor: 1, wing: 1 }, { floor: 2, wing: 0 }]);
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(floorsFor), [1, 1, 2, 2, 3, 3]);
  // Las dos alas miden lo mismo y dejan el hall en el medio
  const [w0, w1] = wingX(A, 0);
  const [e0, e1] = wingX(A, 1);
  assert.ok(Math.abs(w1 - w0 - (e1 - e0)) < 1e-9);
  assert.ok(Math.abs(e0 - w1 - A.medidas.hall) < 1e-9 && Math.abs(w1 + e0) < 1e-9);
});

test("tocar: cada oficina responde por su número; el hall, un ala vacía, la planta baja y afuera, no", () => {
  for (let k = 0; k < 5; k++) assert.equal(officeAt(A, 5, frontOf(k)), k);
  // Con cinco oficinas, el ala derecha del último piso está vacía
  assert.equal(officeAt(A, 5, frontOf(5)), null);
  assert.equal(officeAt(A, 6, frontOf(5)), 5);
  const hall = project(A, { x: 0, y: -A.medidas.fondo / 2, z: floorZ(A, 1) + A.medidas.alto / 2 });
  assert.equal(officeAt(A, 5, hall), null);
  const lobby = project(A, { x: -4, y: -A.medidas.fondo / 2, z: groundZ(A) / 2 });
  assert.equal(officeAt(A, 5, lobby), null);
  assert.equal(officeAt(A, 5, { x: -4000, y: 0 }), null);
});

test("el contorno de un ala son seis puntos; el ala derecha tiene además la cara del costado; el edificio entra en su cuadro", () => {
  assert.equal(boxOutline(A, 0, A.medidas.alto).length, 6);
  assert.equal(officeFaces(A, 0).length, 1);
  assert.equal(officeFaces(A, 1).length, 2);
  const b5 = sceneBounds(A, 5);
  const b9 = sceneBounds(A, 9);
  assert.ok(b9.h > b5.h && b9.w === b5.w, "más oficinas, más pisos");
  assert.equal(sceneBounds(A, 6).h, b5.h, "la sexta entra en el mismo piso que la quinta");
  for (const k of [0, 4]) {
    const p = frontOf(k);
    assert.ok(p.x > b5.x && p.x < b5.x + b5.w && p.y > b5.y && p.y < b5.y + b5.h);
  }
});

test("en cada ala entra justa la sala de la Oficina: la vista del edificio y la del juego son la misma", () => {
  // Un ala mide lo que la sala de un equipo de hasta 7 agentes, con su cocina
  const world = createWorld({ id: "r", roles: Array.from({ length: 7 }, (_, i) => ({ id: `rol-${i}`, tool: "codex" })), tasks: {} });
  // (con su cocina adelante, como se la ve en el edificio)
  setKitchen(world, true);
  const { gx, gy } = world.room;
  const [sx, sy, scale] = A.medidas.sala;
  assert.deepEqual([gx, gy], [sx, sy]);
  for (const k of [0, 1, 4]) {
    const [x0, x1] = wingX(A, slotOf(k).wing);
    assert.ok(Math.abs(x1 - x0 - gx * scale) < 1e-9 && Math.abs(A.medidas.fondo - gy * scale) < 1e-9);
    const place = roomPlace(A, k, gx, gy);
    assert.equal(place.scale, scale);
    // Cualquier baldosa del juego cae en el mismo punto que su lugar en el modelo
    for (const [x, y] of [[0, 0], [gx, 0], [0, gy], [gx, gy], [7, 11]]) {
      const game = iso(x, y);
      const model = project(A, { x: x0 + x * scale, y: A.medidas.fondo / 2 - y * scale, z: floorZ(A, slotOf(k).floor) + A.medidas.losa });
      assert.ok(Math.abs(place.at.x + game.x * scale - model.x) < 0.01 && Math.abs(place.at.y + game.y * scale - model.y) < 0.01, `oficina ${k}, baldosa ${x},${y}`);
    }
  }
  // Una sala más grande que el ala se achica hasta entrar
  assert.equal(roomPlace(A, 0, gx * 2, gy).scale, scale / 2);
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

test("con el equipo de verdad: los que trabajan van sentados en su puesto y el resto descansa por la sala", () => {
  const world = createWorld({ id: "r", roles: ["lider", "dev-a", "dev-b", "tester", "revisor"].map((id) => ({ id, tool: "codex" })), tasks: {} });
  scatterTeam(world, seeded(7), new Set(["dev-a", "tester"]));
  for (const a of world.actors) {
    const seat = world.desks[a.desk].seat;
    if (a.role === "dev-a" || a.role === "tester") {
      assert.equal(a.state, "work");
      assert.deepEqual([a.x, a.y], [seat.x, seat.y], `${a.role} está en su puesto`);
    } else {
      assert.equal(a.state, "idle", `${a.role} descansa`);
      assert.notDeepEqual([a.x, a.y], [seat.x, seat.y]);
    }
  }
  // Sin nadie trabajando, todos descansan
  const quiet = createWorld({ id: "q", roles: [{ id: "lider", tool: "codex" }, { id: "dev", tool: "codex" }], tasks: {} });
  scatterTeam(quiet, seeded(7), new Set());
  assert.ok(quiet.actors.every((a) => a.state === "idle"));
});

test("los frentes del proyecto van en la vereda de la planta baja, delante del ala izquierda, y se tocan por su lugar", () => {
  const cap = frontCapacity(A);
  assert.ok(cap >= 24, "entran muchos: la playa tiene lugar marcado para cada uno");
  const [x0, x1] = wingX(A, 0);
  const seen = new Set();
  for (let i = 0; i < cap; i++) {
    const at = frontSpot(A, i);
    // En la vereda (sobre la tarima de la playa de los frentes), delante del edificio y sin pasarse del ala izquierda
    assert.equal(at.z, groundZ(A) + A.medidas.frentes.alto);
    assert.ok(at.y < -A.medidas.fondo / 2 - FRONT_SIZE / 2 && at.x - FRONT_SIZE / 2 >= x0 && at.x + FRONT_SIZE / 2 <= x1, `frente ${i}`);
    seen.add(`${at.x.toFixed(2)},${at.y.toFixed(2)}`);
    // Tocando el medio de su cubo responde él
    const mid = project(A, { x: at.x, y: at.y, z: at.z + FRONT_SIZE / 2 });
    assert.equal(frontAt(A, cap, mid), i);
  }
  assert.equal(seen.size, cap, "ninguno encima de otro");
  // Los que no existen no se tocan, ni lo que queda lejos
  const third = project(A, { ...frontSpot(A, 2), z: groundZ(A) + FRONT_SIZE / 2 });
  assert.equal(frontAt(A, 2, third), null);
  assert.equal(frontAt(A, cap, { x: 4000, y: 4000 }), null);
  // Un cubo no cae sobre una oficina
  for (let i = 0; i < cap; i++) assert.equal(officeAt(A, 9, project(A, { ...frontSpot(A, i), z: groundZ(A) + FRONT_SIZE / 2 })), null);
});

test("la vida del edificio: cada persona sube a su piso en ascensor, cruza el hall hasta su ala y vuelve a bajar", () => {
  const N = 5;
  const s = createBuilding(A, N);
  assert.equal(s.people.length, N);
  assert.equal(s.cabins.length, 3);
  const seen = s.people.map(() => new Set());
  const topZ = floorZ(A, floorsFor(N) - 1) + A.medidas.losa;
  let top = groundZ(A);
  let opened = 0;
  for (let i = 0; i < 60 * 150; i++) {
    const before = s.cabins.map((c) => c.z);
    stepBuilding(A, s, 1 / 60);
    s.people.forEach((p, k) => seen[k].add(p.stage));
    s.cabins.forEach((c, ci) => {
      // La puerta va de cerrada a abierta, y la cabina nunca se mueve con la puerta abierta
      assert.ok(c.door >= 0 && c.door <= 1);
      if (c.z !== before[ci]) assert.equal(c.door, 0, "viaja con la puerta cerrada");
      if (c.door === 1) opened++;
    });
    for (const c of s.cabins) {
      top = Math.max(top, c.z);
      // La cabina no se sale de sus rieles
      assert.ok(c.z >= groundZ(A) - 0.001 && c.z <= topZ + 0.001);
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
    for (const p of s.people) {
      const { floor, wing } = slotOf(p.office);
      // Arriba, cada uno está en su piso; y al llegar a su sala, del lado de su ala
      if (p.stage === "inside" || p.stage === "entering" || p.stage === "leaving") assert.ok(Math.abs(p.pos.z - (floorZ(A, floor) + A.medidas.losa)) < 0.001);
      if (p.stage === "inside") assert.ok(wing === 0 ? p.pos.x < 0 : p.pos.x > 0);
    }
  }
  assert.ok(top >= topZ - 0.001, "alguna cabina llegó al último piso");
  assert.ok(opened > 0, "las puertas se abren del todo en las paradas");
  for (const stages of seen) for (const st of ["up", "inside", "down"]) assert.ok(stages.has(st), `todos pasaron por ${st}`);
  // Nadie sale a la vereda: fuera de la cabina, solo se camina en los pisos
  for (const stages of seen) for (const st of stages) assert.ok(["away", "waiting", "up", "entering", "inside", "leaving", "calling", "down"].includes(st), st);
});

test("en la planta baja se entra y se sale por dentro: quien viaja aparece al subirse y se va al llegar", () => {
  const s = createBuilding(A, 1);
  let fadedIn = false;
  let fadedOut = false;
  for (let i = 0; i < 60 * 60; i++) {
    stepBuilding(A, s, 1 / 60);
    const c = s.cabins[0];
    const alpha = riderAlpha(A, c);
    assert.ok(alpha >= 0 && alpha <= 1);
    if (c.rider === null) assert.equal(alpha, 0);
    else if (Math.abs(c.z - groundZ(A)) > 0.01) assert.equal(alpha, 1, "en viaje y en los pisos se ve entero");
    else if (alpha < 1 && c.target !== null) fadedIn = true;
    else if (alpha < 1) fadedOut = true;
  }
  assert.ok(fadedIn && fadedOut, "abajo aparece al subirse y se va al llegar");
});

test("un mandado: la persona baja, sale a la vereda, levanta el cubo del frente y lo sube a su oficina (así se lanza una sesión desde un cubo)", () => {
  for (const startInside of [false, true]) {
    const s = createBuilding(A, 4);
    const who = startInside ? 1 : 0; // (la 1 arranca arriba, con su equipo; la 0, abajo)
    assert.equal(s.people[who].stage, startInside ? "inside" : "away");
    const spot = frontSpot(A, 3);
    startErrand(s, who, "P-7", spot);
    const seen = new Set();
    let pickedAt = null;
    for (let i = 0; i < 4000 && !s.errand.done; i++) {
      stepB(A, s, 0.05);
      const p = s.people[who];
      seen.add(p.stage);
      if (p.stage === "pick" && !pickedAt) pickedAt = { ...p.pos };
      // En la vereda se la ve; arriba y en la cabina la dibuja lo de siempre
      if (p.stage === "out" || p.stage === "pick" || p.stage === "back") assert.ok(onSidewalk(s, who));
      // Las demás siguen con lo suyo: ninguna sale a la vereda
      for (let k = 0; k < 4; k++) if (k !== who) assert.ok(!onSidewalk(s, k));
    }
    assert.ok(s.errand.done, "llega a su oficina con el cubo");
    assert.ok(s.errand.carrying);
    for (const stage of ["out", "pick", "back", "waiting", "up", "entering"]) assert.ok(seen.has(stage), `pasa por ${stage}`);
    if (startInside) for (const stage of ["leaving", "calling", "down"]) assert.ok(seen.has(stage), `estaba arriba: primero ${stage}`);
    // Se para delante del cubo, sobre la vereda
    assert.ok(Math.abs(pickedAt.x - spot.x) < 0.01 && pickedAt.y < spot.y && Math.abs(pickedAt.z - groundZ(A)) < 0.1);
    assert.equal(s.people[who].stage, "inside");
    // Después sigue su vida de siempre
    for (let i = 0; i < 600; i++) stepB(A, s, 0.05);
    assert.ok(!onSidewalk(s, who));
  }
});

test("un mandado que se cancela (no se pudo lanzar): la persona vuelve a quedar dentro del edificio y el cubo, en su lugar", () => {
  const s = createBuilding(A, 2);
  startErrand(s, 0, "P-1", frontSpot(A, 0));
  for (let i = 0; i < 40 && s.people[0].stage !== "out"; i++) stepB(A, s, 0.05);
  assert.equal(s.people[0].stage, "out");
  cancelErrand(A, s);
  assert.equal(s.errand, null);
  assert.equal(s.people[0].stage, "away");
  assert.ok(!onSidewalk(s, 0));
  // Sin oficina a quien mandar, no hay mandado
  startErrand(s, 9, "P-1", frontSpot(A, 0));
  assert.equal(s.errand, null);
});

test("cuando los frentes no entran de a uno se apilan: los primeros (los que se pueden empezar) quedan arriba, ninguno encima de otro, y todos se pueden tocar", async () => {
  const { frontOrder, frontRoom, frontSlot } = await import("../building.ts");
  const slots = frontCapacity(A);
  // Mientras entran, uno por lugar y a nivel de la tarima
  for (let i = 0; i < slots; i++) assert.equal(frontSlot(A, i, slots).level, 0);
  for (const n of [slots + 1, 51, frontRoom(A)]) {
    const seen = new Set();
    const heights = new Map();
    for (let i = 0; i < n; i++) {
      const { slot, level } = frontSlot(A, i, n);
      assert.ok(!seen.has(`${slot}:${level}`), `${n} frentes: el ${i} cae encima de otro`);
      seen.add(`${slot}:${level}`);
      heights.set(slot, Math.max(heights.get(slot) ?? 0, level + 1));
    }
    // Las pilas no tienen huecos, y los primeros de la lista están arriba de la suya
    for (const [slot, height] of heights) for (let l = 0; l < height; l++) assert.ok(seen.has(`${slot}:${l}`), `${n} frentes: hueco en la pila ${slot}`);
    for (let i = 0; i < slots; i++) assert.equal(frontSlot(A, i, n).level, heights.get(i) - 1, `${n} frentes: el ${i} queda arriba`);
    // Se dibujan todos, y tocando la cara de arriba de uno que está arriba responde él
    assert.equal(frontOrder(A, n).length, n);
    for (let i = 0; i < slots; i++) {
      const at = frontSpot(A, i, n);
      assert.equal(frontAt(A, n, project(A, { x: at.x, y: at.y, z: at.z + FRONT_SIZE })), i);
    }
  }
  // Más de los que entran apilados: se muestran los que entran
  assert.equal(frontOrder(A, frontRoom(A) + 9).length, frontRoom(A));
});

test("una entrega entre oficinas: sale con el cubo, viaja por el hueco del ascensor, lo entrega y vuelve a su sala", async () => {
  const { deliveryMs, deliveryPose } = await import("../building.ts");
  // De la oficina 0 (planta de abajo, ala izquierda) a la 3 (un piso más arriba, ala derecha)
  const d = { from: 0, to: 3, start: 1000 };
  const total = deliveryMs(A, d);
  assert.ok(total > 5000 && total < 60000, `tarda algo razonable (${total} ms)`);
  assert.equal(deliveryPose(A, d, 999), null, "antes de salir no está");
  assert.equal(deliveryPose(A, d, 1000 + total + 1), null, "cuando volvió, tampoco");
  const first = deliveryPose(A, d, 1000);
  assert.equal(first.carrying, true);
  let rode = false;
  let gave = null;
  let carried = 0;
  let top = -Infinity;
  for (let t = 1000; t < 1000 + total; t += 50) {
    const p = deliveryPose(A, d, t);
    assert.ok(p, `está en camino a los ${t} ms`);
    rode ||= p.riding;
    if (p.giving) gave ??= p;
    carried += Number(p.carrying);
    top = Math.max(top, p.pos.z);
  }
  assert.ok(rode, "viaja por el hueco del ascensor");
  assert.ok(gave, "se queda un momento entregándolo");
  // Lo entrega en el piso de la otra oficina, del lado de su ala, y a la vuelta ya no lleva el cubo
  assert.ok(Math.abs(gave.pos.z - top) < 0.01 && top > first.pos.z + 1, "sube al piso de la otra");
  assert.ok(gave.pos.x > 0 && first.pos.x < 0, "de un ala a la otra");
  const last = deliveryPose(A, d, 1000 + total - 10);
  assert.equal(last.carrying, false);
  assert.ok(Math.hypot(last.pos.x - first.pos.x, last.pos.y - first.pos.y) < 0.3 && Math.abs(last.pos.z - first.pos.z) < 0.01, "vuelve a su sala");
  assert.ok(carried > 0);
});
