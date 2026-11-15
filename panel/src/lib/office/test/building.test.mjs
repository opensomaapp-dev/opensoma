// El edificio (`building.ts`): un piso por oficina, los ascensores con la persona de cada una y qué piso se toca.
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

register("./ts-ext.mjs", import.meta.url);
const { boxOutline, createBuilding, floorAt, floorZ, groundZ, project, robotSpots, sceneBounds, stepBuilding } = await import("../building.ts");
const { BUILDING: A } = await import("../art/building-atlas.ts");

const office = (over = {}) => ({ key: "a", name: "Oficina", person: "Ana", roles: [{ id: "lider", tool: "codex" }, { id: "dev", tool: "codex" }, { id: "tester", tool: "codex" }], working: ["dev"], state: "working", ...over });
const centerOf = (i) => project(A, { x: 0.5, y: -A.medidas.fondo / 2, z: floorZ(A, i) + A.medidas.alto / 2 });

test("el arte del edificio trae sus cuatro piezas y las medidas del modelo", () => {
  for (const name of ["base", "piso", "techo", "cabina"]) assert.ok(A.piezas[name].w > 0 && A.piezas[name].h > 0, name);
  assert.equal(A.medidas.cabinasY.length, 2, "dos ascensores");
  assert.ok(A.medidas.puestos.length >= 4 && A.medidas.descanso.length >= 4);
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

test("los robots de un piso: los que trabajan van a los puestos; sin conexión, nadie trabaja", () => {
  const spots = robotSpots(A, office());
  assert.equal(spots.length, 3);
  const dev = spots.find((s) => s.role === "dev");
  assert.ok(dev.working);
  assert.deepEqual([dev.x, dev.y], A.medidas.puestos[0]);
  assert.ok(spots.filter((s) => !s.working).every((s) => A.medidas.descanso.some(([x, y]) => x === s.x && y === s.y)));
  assert.ok(robotSpots(A, office({ state: "offline" })).every((s) => !s.working));
  // Un equipo enorme no se dibuja uno arriba del otro: entran los que tienen lugar
  const big = office({ roles: Array.from({ length: 40 }, (_, i) => ({ id: `r${i}`, tool: null })), working: [] });
  assert.ok(robotSpots(A, big).length <= A.medidas.descanso.length);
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
  for (const stages of seen) for (const st of ["up", "inside", "down"]) assert.ok(stages.has(st), `todos pasaron por ${st}`);
  // Arriba, cada uno está en su piso
  const s2 = createBuilding(A, 3);
  for (let i = 0; i < 60 * 60; i++) {
    stepBuilding(A, s2, 1 / 60);
    for (const p of s2.people) if (p.stage === "inside") assert.ok(Math.abs(p.pos.z - (floorZ(A, p.office) + A.medidas.losa)) < 0.001);
  }
});
