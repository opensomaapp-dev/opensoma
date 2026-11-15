// La auditoría del proyecto (`run/audit.mjs`): quién hizo qué en las sesiones, en el tablero y en las integraciones.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { auditCsv, auditLog } from "../src/run/audit.mjs";
import { recordPersonAction } from "../src/run/engine.mjs";
import { claimSharedTask, createSharedTask } from "../src/board/shared.mjs";

const git = (cwd, ...args) => {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", windowsHide: true });
  assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
};

test("la auditoría junta las acciones de las personas en las sesiones, los cambios del tablero y las integraciones", () => {
  const base = mkdtempSync(join(tmpdir(), "opensoma-auditoria-"));
  try {
    const remote = join(base, "remoto.git");
    const root = join(base, "oficina-a");
    git(base, "init", "-q", "--bare", "-b", "main", remote);
    git(base, "clone", "-q", remote, root);
    for (const [k, v] of [["user.name", "Ana"], ["user.email", "ana@empresa.test"], ["commit.gpgsign", "false"]]) git(root, "config", k, v);
    writeFileSync(join(root, "README.md"), "# App\n");
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "inicio");
    git(root, "push", "-q", "origin", "HEAD:main");

    // Sin nada todavía
    assert.deepEqual(auditLog(root), []);

    // Una sesión con acciones de la ventana, del celular y de otra PC (y eventos de agentes, que no cuentan)
    const run = "20261115-ab12";
    mkdirSync(join(root, ".opensoma", "runs", run), { recursive: true });
    writeFileSync(join(root, ".opensoma", "runs", run, "state.json"), JSON.stringify({ id: run, status: "done", projectRoot: root }));
    writeFileSync(join(root, ".opensoma", "runs", run, "events.jsonl"), `${JSON.stringify({ at: "2026-11-15T10:00:00.000Z", type: "step_started", role: "dev" })}\n`);
    recordPersonAction(root, run, "start", { via: "panel", account: "ana@empresa.test", floor: "PC-A" });
    recordPersonAction(root, run, "approve", { via: "celular", deviceName: "Pixel", account: "ana@empresa.test", floor: "PC-A" }, { gate: "analista" });
    recordPersonAction(root, run, "reject", { via: "pc", fromFloor: "PC-B", account: "beto@empresa.test", floor: "PC-A" }, { gate: "dev" });
    // Una integración hecha en esta PC
    const integ = "20261115-cd34";
    mkdirSync(join(root, ".opensoma", "runs", integ), { recursive: true });
    writeFileSync(join(root, ".opensoma", "runs", integ, "state.json"), JSON.stringify({ id: integ, status: "done", createdAt: "2026-11-15T12:00:00.000Z", branch: `feature/${integ}`, integration: { fronts: ["P-1", "P-2"], by: { account: "ana@empresa.test", floor: "PC-A" } } }));
    // El tablero del proyecto
    createSharedTask(root, { title: "Backend de turnos", by: { account: "ana@empresa.test", floor: "PC-A" } });
    claimSharedTask(root, "P-1", { by: { account: "ana@empresa.test", floor: "PC-A" } });

    const rows = auditLog(root);
    // (se anotaron en el mismo milisegundo: acá se ordenan por lo que dicen)
    const session = rows.filter((r) => r.source === "sesion").sort((x, y) => ["lanzó la sesión", "aprobó", "pidió cambios"].indexOf(x.what) - ["lanzó la sesión", "aprobó", "pidió cambios"].indexOf(y.what));
    assert.deepEqual(session.map((r) => [r.who, r.floor, r.via, r.what, r.ref, r.detail]), [
      ["ana@empresa.test", "PC-A", "opensoma", "lanzó la sesión", run, ""],
      ["ana@empresa.test", "PC-A", "celular (Pixel)", "aprobó", run, "gate: analista"],
      ["beto@empresa.test", "PC-A", "otra PC (PC-B)", "pidió cambios", run, "gate: dev"],
    ]);
    assert.deepEqual(rows.filter((r) => r.source === "integracion").map((r) => [r.who, r.floor, r.what, r.ref, r.detail]), [["ana@empresa.test", "PC-A", "integró los frentes P-1, P-2", integ, `feature/${integ}`]]);
    const board = rows.filter((r) => r.source === "tablero").sort((x, y) => Number(x.what.includes("toma")) - Number(y.what.includes("toma")));
    assert.deepEqual(board.map((r) => [r.who, r.what, r.ref, r.detail]), [
      ["ana@empresa.test", "nueva tarea «Backend de turnos»", "", "Ana"],
      ["ana@empresa.test", "PC-A toma P-1", "P-1", "Ana"],
    ]);
    // La más nueva primero, y con tope
    assert.ok(rows.every((r, i) => i === 0 || String(rows[i - 1].at) >= String(r.at)));
    assert.equal(auditLog(root, { max: 2 }).length, 2);

    // Como planilla: con comillas, y sin que una celda se tome por una fórmula
    const csv = auditCsv([{ at: "2026-11-15T10:00:00.000Z", source: "sesion", who: '=HYPERLINK("http://x")', floor: "PC-A", via: "opensoma", what: 'dijo "hola", y se fue', ref: run, detail: "" }]);
    const lines = csv.replace("﻿", "").trim().split("\r\n");
    assert.equal(lines[0], "fecha,origen,quien,pc,desde,que,referencia,detalle");
    assert.equal(lines[1], `"2026-11-15T10:00:00.000Z","sesion","'=HYPERLINK(""http://x"")","PC-A","opensoma","dijo ""hola"", y se fue","${run}",""`);
  } finally {
    rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
