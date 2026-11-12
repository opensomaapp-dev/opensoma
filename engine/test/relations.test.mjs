import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { architecture, fileView, findSymbols, galaxy, mapFiles, popularSymbols } from "../src/map/relations.mjs";

const write = (root, rel, text) => {
  mkdirSync(join(root, rel, ".."), { recursive: true });
  writeFileSync(join(root, rel), text);
};

// Un proyecto chico: un servicio que usa un repositorio, una prueba del servicio y un documento que enlaza al servicio
function project() {
  const root = mkdtempSync(join(tmpdir(), "osm-relaciones-"));
  write(root, "api/repo.js", "export class UserRepository {\n  find() {}\n}\nexport function status() {}\n");
  write(root, "api/servicio.js", "import { UserRepository } from './repo.js';\nexport class UserService {\n  alta() {\n    return new UserRepository();\n  }\n  status() {}\n}\n");
  write(root, "pruebas/servicio.test.js", "import { UserService } from '../api/servicio.js';\nexport function probarAlta() {\n  new UserService().alta();\n}\n");
  write(root, "docs/guia.md", "# Guía\n\nEl servicio está en servicio.js y usa UserRepository.\n");
  return root;
}

test("relaciones: quién usa a quién por nombres distintivos y nombres de archivo (no por palabras comunes)", () => {
  const root = project();
  try {
    const f = fileView(root, "api/repo.js");
    assert.deepEqual(
      f.usedBy.map((u) => u.path),
      ["api/servicio.js", "docs/guia.md"],
    );
    assert.deepEqual(f.usedBy[0].names.sort(), ["UserRepository", "repo.js"]);
    // «status» está definido en los dos, pero es una palabra común: no une
    assert.ok(!f.usedBy.some((u) => u.names.includes("status")));
    // Hasta dónde llega un cambio: el servicio, la guía y (a través del servicio) la prueba
    assert.deepEqual(f.impact, { direct: 2, reached: 3, tests: 1 });
    assert.match(f.content, /class UserRepository/);
    assert.deepEqual(f.symbols[0], { name: "UserRepository", kind: "clase", line: 1 });
    assert.throws(() => fileView(root, "../afuera.txt"), /El mapa no tiene el archivo/);

    const s = fileView(root, "api/servicio.js");
    assert.deepEqual(s.uses.map((u) => u.path), ["api/repo.js"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("arquitectura: áreas y cuánto usa cada una a la otra", () => {
  const root = project();
  try {
    const a = architecture(root);
    assert.deepEqual(a.areas.map((x) => x.id).sort(), ["api", "docs", "pruebas"]);
    assert.equal(a.areas.find((x) => x.id === "pruebas").tests, 1);
    const w = (from, to) => a.links.find((l) => l.from === from && l.to === to)?.w ?? 0;
    assert.equal(w("pruebas", "api"), 1);
    assert.equal(w("docs", "api"), 2, "la guía nombra dos archivos de api");
    assert.equal(w("api", "docs"), 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("galaxia: una clase con quién la usa y qué usa (todo su cuerpo, no solo hasta el primer método), por capas", () => {
  const root = project();
  try {
    const g = galaxy(root, { name: "UserService", path: "api/servicio.js", direction: "both", layers: 1 });
    const names = (dir) =>
      g.edges
        .filter((e) => e.dir === dir)
        .map((e) => g.nodes.find((n) => n.id === (dir === "in" ? e.from : e.to)).name)
        .sort();
    assert.deepEqual(names("out"), ["UserRepository"]);
    assert.deepEqual(names("in"), ["probarAlta", "servicio.test.js"]);
    assert.equal(g.nodes.find((n) => n.layer === 0).name, "UserService");

    const two = galaxy(root, { name: "UserRepository", direction: "in", layers: 2 });
    assert.ok(two.nodes.some((n) => n.name === "probarAlta" && n.layer === 2), "la prueba llega en la segunda capa");
    assert.throws(() => galaxy(root, { name: "NoExiste" }), /No encontré/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("buscar definiciones, las más nombradas y la lista de archivos del mapa", () => {
  const root = project();
  try {
    assert.equal(findSymbols(root, "userrepo")[0].name, "UserRepository");
    assert.deepEqual(findSymbols(root, ""), []);
    assert.equal(popularSymbols(root)[0].name, "UserRepository");
    assert.deepEqual(
      mapFiles(root).map((f) => f.path),
      ["api/repo.js", "api/servicio.js", "docs/guia.md", "pruebas/servicio.test.js"],
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
