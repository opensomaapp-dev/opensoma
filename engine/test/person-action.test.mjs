// Quién hizo cada cosa en una sesión (`recordPersonAction`): el primer paso de «un proyecto, varias oficinas».
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { personBy, recordPersonAction } from "../src/run/engine.mjs";
import { projectOverview } from "../src/run/projects-overview.mjs";

const events = (root, id) =>
  readFileSync(join(root, ".opensoma", "runs", id, "events.jsonl"), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));

test("cada acción de la persona queda en la sesión con quién, desde dónde y en qué PC", () => {
  const root = mkdtempSync(join(tmpdir(), "opensoma-quien-"));
  const id = "20261113-ab12";
  try {
    mkdirSync(join(root, ".opensoma", "runs", id), { recursive: true });
    recordPersonAction(root, id, "approve", { via: "celular", device: "cel-1", deviceName: "Pixel de Ana", account: "ana@empresa.com", floor: "PC-OFICINA-A" }, { gate: "tech-lead" });
    recordPersonAction(root, id, "guide", { via: "panel", account: "ana@empresa.com", floor: "PC-OFICINA-A" }, { task: "TASK-3", role: "dev-backend", otra: "no va" });
    recordPersonAction(root, id, "stop", null);
    const [a, g, s] = events(root, id);
    assert.equal(a.type, "person_action");
    assert.equal(a.action, "approve");
    assert.deepEqual(a.by, { via: "celular", device: "cel-1", deviceName: "Pixel de Ana", account: "ana@empresa.com", floor: "PC-OFICINA-A" });
    assert.equal(a.gate, "tech-lead");
    assert.ok(!Number.isNaN(Date.parse(a.at)), "con su hora");
    assert.deepEqual([g.task, g.role, g.otra], ["TASK-3", "dev-backend", undefined], "solo los datos conocidos de la acción");
    assert.deepEqual(s.by, { via: "panel", device: null, deviceName: null, account: null, floor: null }, "sin datos: el panel, sin cuenta ni PC");
    assert.throws(() => recordPersonAction(root, id, "borrar-todo", {}), /Acción desconocida/);
    assert.equal(events(root, id).length, 3);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("lo que viene de un encabezado se guarda saneado y con tope", () => {
  const by = personBy({ via: "otra-cosa", device: "a\u0000b\nc", deviceName: "  ", account: "x".repeat(500), floor: 42 });
  assert.equal(by.via, "panel", "solo panel o celular");
  assert.equal(by.device, "a b c", "sin caracteres de control");
  assert.equal(by.deviceName, null, "vacío → null");
  assert.equal(by.account.length, 200);
  assert.equal(by.floor, "42");
});

test("el resumen de un proyecto trae su identidad compartida (o null si no tiene repositorio remoto)", () => {
  const root = mkdtempSync(join(tmpdir(), "opensoma-resumen-"));
  try {
    assert.equal(projectOverview(root).shared, null);
    mkdirSync(join(root, ".git"), { recursive: true });
    writeFileSync(join(root, ".git", "config"), `[remote "origin"]\n\turl = git@github.com:empresa/app.git\n`);
    const shared = projectOverview(root).shared;
    assert.equal(shared.repo, "github.com/empresa/app");
    assert.match(shared.id, /^[0-9a-f]{16}$/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
