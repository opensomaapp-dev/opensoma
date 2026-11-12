const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createProject, defaultProjectsRoot, invalidName } = require("../lib/new-project.cjs");

test("nombres de proyecto: los válidos pasan; rutas, reservados y raros no", () => {
  assert.equal(invalidName("Panadería La Espiga"), null);
  assert.equal(invalidName("estudio_2026-v2"), null);
  for (const bad of ["", "a", "../afuera", "C:\\Windows", "a/b", "con", "LPT1", ".oculto", "punto.", "x".repeat(61), 'dos"comillas']) {
    assert.ok(invalidName(bad), `debería rechazar ${JSON.stringify(bad)}`);
  }
});

test("carpeta de proyectos por defecto: la del proyecto más reciente, o Documentos\\opensoma", () => {
  assert.equal(defaultProjectsRoot([{ path: "C:\\Workspaces\\prueba-documento" }]), path.resolve("C:\\Workspaces"));
  assert.equal(defaultProjectsRoot([]), path.join(os.homedir(), "Documents", "opensoma"));
  assert.equal(defaultProjectsRoot([{ path: "C:\\proyecto" }]), path.join(os.homedir(), "Documents", "opensoma"), "la raíz del disco no");
});

test("crear un proyecto: carpeta adentro de la de proyectos, preparada con init; no pisa una carpeta con archivos", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-nuevo-"));
  const inits = [];
  const init = async (dir) => (inits.push(dir), fs.mkdirSync(path.join(dir, ".opensoma")), { ok: true, output: "ok" });
  try {
    const r = await createProject({ root, nombre: "  Panadería La Espiga ", init });
    assert.equal(r.nombre, "Panadería La Espiga");
    assert.equal(r.dir, path.join(root, "Panadería La Espiga"));
    assert.ok(fs.existsSync(path.join(r.dir, ".opensoma")));
    assert.deepEqual(inits, [r.dir]);
    await assert.rejects(createProject({ root, nombre: "Panadería La Espiga", init }), /Ya existe/);
    await assert.rejects(createProject({ root, nombre: "../afuera", init }), /no puede tener/);
    await assert.rejects(createProject({ root, nombre: "falla", init: async () => ({ ok: false, output: "error de init" }) }), /No se pudo preparar.*error de init/);
    // Una carpeta vacía con ese nombre sí se usa
    fs.mkdirSync(path.join(root, "vacia"));
    assert.equal((await createProject({ root, nombre: "vacia", init })).nombre, "vacia");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
