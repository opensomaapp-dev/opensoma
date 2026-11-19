// El aspecto de cada agente en la oficina clara: se guarda por rol en el proyecto y se valida su forma
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cleanLook, readOfficeLooks, writeOfficeLook } from "../src/lib/office-looks.mjs";

test("el aspecto de un rol se guarda en el proyecto, se lee igual y se puede olvidar", () => {
  const root = mkdtempSync(join(tmpdir(), "soma-aspectos-"));
  try {
    assert.deepEqual(readOfficeLooks(root), {}, "sin archivo, cada uno con el que le toca");
    const look = { body: "b", top: "saco", bottom: "pollera", hair: "largo", skin: "#D9A37C", hairColor: "#3b2a20", topColor: "#2f6fed", bottomColor: "#3a4150", shoes: "#2b2f3a" };
    writeOfficeLook(root, "dev-backend-1", look);
    writeOfficeLook(root, "tester", { hair: null, topColor: "#e0563f" });
    assert.deepEqual(readOfficeLooks(root), {
      "dev-backend-1": { ...look, skin: "#d9a37c" },
      tester: { hair: null, topColor: "#e0563f" },
    });
    assert.ok(existsSync(join(root, ".opensoma", "oficina", "aspectos.json")));
    // Olvidarlo: vuelve al que le toca
    assert.deepEqual(Object.keys(writeOfficeLook(root, "tester", null)), ["dev-backend-1"]);
    assert.throws(() => writeOfficeLook(root, "../afuera", look), /Rol inválido/);
    // Vos (la persona) también se viste: se guarda con su clave, que no puede ser el nombre de un rol
    writeOfficeLook(root, ".vos", { top: "buzo", topColor: "#e0563f" });
    assert.deepEqual(readOfficeLooks(root)[".vos"], { top: "buzo", topColor: "#e0563f" });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("solo queda lo que tiene forma de aspecto: textos cortos y colores #rrggbb", () => {
  assert.deepEqual(cleanLook({ body: "a", top: "<script>", bottom: 7, hair: "rulos", skin: "rojo", topColor: "#12345", shoes: "#ABCDEF", otra: "cosa" }), { body: "a", hair: "rulos", shoes: "#abcdef" });
  assert.equal(cleanLook({ otra: "cosa" }), null);
  assert.equal(cleanLook(null), null);
  // Un archivo roto o con roles raros no rompe la lectura
  const root = mkdtempSync(join(tmpdir(), "soma-aspectos-"));
  try {
    mkdirSync(join(root, ".opensoma", "oficina"), { recursive: true });
    writeFileSync(join(root, ".opensoma", "oficina", "aspectos.json"), JSON.stringify({ roles: { "rol malo!": { body: "a" }, dev: { body: "a" }, vacio: {} } }));
    assert.deepEqual(readOfficeLooks(root), { dev: { body: "a" } });
    writeFileSync(join(root, ".opensoma", "oficina", "aspectos.json"), "{ roto");
    assert.deepEqual(readOfficeLooks(root), {});
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
