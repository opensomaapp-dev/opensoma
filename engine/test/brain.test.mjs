import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { areasOf, brainArea, brainGraph } from "../src/map/brain.mjs";
import { remember } from "../src/memory/store.mjs";

const write = (root, rel, text) => {
  mkdirSync(join(root, rel, ".."), { recursive: true });
  writeFileSync(join(root, rel), text);
};

test("áreas: subcarpetas grandes son área propia; las chicas van con la de arriba; los sueltos, a la raíz", () => {
  const big = Array.from({ length: 8 }, (_, i) => `services/users/f${i}.js`);
  const areas = areasOf([...big, "specs/a/spec.md", "specs/b/spec.md", "docs/x.md", "README.md"]);
  assert.equal(areas.get("services/users/f0.js"), "services/users");
  assert.equal(areas.get("specs/a/spec.md"), "specs");
  assert.equal(areas.get("docs/x.md"), "docs");
  assert.equal(areas.get("README.md"), "(raíz)");
});

test("cerebro: áreas unidas por lo que un paso leyó junto, notas en el área más específica, y un área por dentro", () => {
  const root = mkdtempSync(join(tmpdir(), "osm-cerebro-"));
  try {
    for (let i = 0; i < 8; i++) write(root, `servicios/usuarios/f${i}.js`, `export function uno${i}() {}\n`);
    write(root, "servicios/usuarios/central.js", "export function buscarUsuario() {}\nexport class Repo {}\n");
    write(root, "docs/guia.md", "# Guía\n\n## Cómo se prueba\n");
    write(root, "contratos/legal.md", "# Contrato\n");
    // Una sesión: un paso leyó la guía y central.js juntos (dos veces); otro, solo el contrato
    const ev = [
      { type: "activity", kind: "tool", step: 1, role: "dev", text: "read docs/guia.md" },
      { type: "activity", kind: "tool", step: 1, role: "dev", text: "read servicios/usuarios/central.js" },
      { type: "activity", kind: "tool", step: 1, role: "dev", text: "read servicios/usuarios/central.js" },
      { type: "activity", kind: "tool", step: 2, role: "tester", text: "$ Get-Content contratos/legal.md" },
      { type: "activity", kind: "tool", step: 2, role: "tester", text: "read .claude/agents/tester.md" },
    ];
    write(root, ".opensoma/runs/r1/events.jsonl", ev.map((e) => JSON.stringify(e)).join("\n") + "\n");
    remember(root, { texto: "Para probar servicios/usuarios hay que levantar la base antes", tipo: "trampa", rol: "dev" });
    remember(root, { texto: "La decisión general del equipo es usar castellano en todo", tipo: "decision" });

    const g = brainGraph(root);
    const area = (id) => g.areas.find((a) => a.id === id);
    assert.equal(g.files, 11);
    assert.deepEqual(g.areas.map((a) => a.id).sort(), ["contratos", "docs", "servicios/usuarios"]);
    assert.equal(area("servicios/usuarios").kind, "código");
    assert.equal(area("docs").kind, "documento");
    // Lecturas por paso (las instrucciones de los agentes no cuentan)
    assert.equal(area("servicios/usuarios").reads, 1);
    assert.equal(area("contratos").reads, 1);
    assert.deepEqual(g.links, [{ a: "docs", b: "servicios/usuarios", w: 1 }]);
    // La nota que nombra la carpeta cuelga de esa área; la general queda suelta
    assert.equal(area("servicios/usuarios").notes, 1);
    assert.equal(g.looseNotes, 1);

    const a = brainArea(root, "servicios/usuarios");
    assert.equal(a.total, 9);
    assert.equal(a.files[0].name, "central.js", "lo más usado primero");
    assert.equal(a.files[0].reads, 1);
    assert.deepEqual(
      a.files[0].symbols.map((s) => `${s.name}:${s.line}`),
      ["buscarUsuario:1", "Repo:2"],
    );
    assert.equal(a.notes.length, 1);
    assert.match(a.notes[0].texto, /levantar la base/);
    assert.throws(() => brainArea(root, "no-existe"), /No existe el área/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
