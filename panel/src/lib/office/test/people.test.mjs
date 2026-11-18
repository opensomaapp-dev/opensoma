// Las personas de la oficina clara (`people.ts`): el aspecto de cada agente y el cambio de los colores marcadores.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CLOTH_COLORS, SKINS, defaultLook, lookKey, recolor, resolveLook } from "../people.ts";

const MARKERS = { piel: [0.85, 0.25, 0.85], pelo: [0.25, 0.8, 0.25], arriba: [0.9, 0.25, 0.25], abajo: [0.25, 0.35, 0.9], calzado: [0.85, 0.8, 0.2] };
const COLORS = { piel: "#d9a37c", pelo: "#1d1b22", arriba: "#2fa36b", abajo: "#3a4150", calzado: "#f4f6fb" };
const px = (...rgba) => new Uint8ClampedArray(rgba);
const to255 = (c) => c.map((v) => Math.round(v * 255));

test("cada marcador toma el color elegido para su zona", () => {
  const d = px(...to255(MARKERS.piel), 255, ...to255(MARKERS.pelo), 255, ...to255(MARKERS.arriba), 255, ...to255(MARKERS.abajo), 255, ...to255(MARKERS.calzado), 255);
  recolor(d, MARKERS, COLORS);
  const hex = (i) => `#${[...d.slice(i * 4, i * 4 + 3)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  assert.deepEqual([0, 1, 2, 3, 4].map(hex), [COLORS.piel, COLORS.pelo, COLORS.arriba, COLORS.abajo, COLORS.calzado]);
});

test("la sombra y el brillo del dibujo se conservan: más oscuro y más claro que el color elegido", () => {
  // El tono de sombra y el de brillo del material de Blender (`material` en robot.py) para la ropa de arriba
  const [r, g, b] = MARKERS.arriba;
  const d = px(...to255([r * 0.5, g * 0.56, b * 0.66]), 255, ...to255([r, g, b]), 255, ...to255([r + (1 - r) * 0.3, g + (1 - g) * 0.3, b + (1 - b) * 0.3]), 255);
  recolor(d, MARKERS, COLORS);
  const light = (i) => d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2];
  assert.ok(light(0) < light(1) && light(1) < light(2), `${light(0)} < ${light(1)} < ${light(2)}`);
  // La sombra no se va a negro (una piel oscura tiene que seguir siendo piel)
  assert.ok(light(0) > light(1) * 0.6);
});

test("lo que no es marcador queda igual: ojos, boca, cuello blanco y lo transparente", () => {
  const rest = [26, 26, 36, 255, 77, 61, 61, 255, 245, 247, 255, 255, 230, 64, 64, 0];
  const d = px(...rest);
  recolor(d, MARKERS, COLORS);
  assert.deepEqual([...d], rest);
});

test("el aspecto por defecto sale del nombre del rol: siempre el mismo, y distinto entre vecinos", () => {
  const a = defaultLook("dev-backend-1", 0);
  assert.deepEqual(defaultLook("dev-backend-1", 0), a);
  assert.ok(SKINS.includes(a.skin) && CLOTH_COLORS.includes(a.topColor));
  // Dos vecinos no van con la misma ropa del mismo color
  const team = ["lider", "dev-1", "dev-2", "tester", "revisor", "release"].map((r, i) => defaultLook(r, i));
  assert.equal(new Set(team.map((l) => l.topColor)).size, 6);
  assert.ok(new Set(team.map(lookKey)).size === 6);
});

test("lo que eligió la persona pisa lo por defecto; lo que no existe en el arte o no es un color, no", () => {
  const atlas = { cuerpos: ["a", "b"], arribas: ["remera", "camisa"], abajos: ["pantalon", "pollera"], pelos: ["corto", "largo"] };
  const base = resolveLook(null, "tester", 2, atlas);
  const l = resolveLook({ body: "b", top: "armadura", hair: null, skin: "#5E3B26", topColor: "rojo" }, "tester", 2, atlas);
  assert.equal(l.body, "b");
  assert.equal(l.top, base.top, "una prenda que el arte no tiene: la que le tocaba");
  assert.equal(l.hair, null, "sin pelo es una elección");
  assert.equal(l.skin, "#5e3b26");
  assert.equal(l.topColor, base.topColor);
  assert.ok(atlas.pelos.includes(base.hair), "el peinado por defecto es uno que el arte tiene");
});
