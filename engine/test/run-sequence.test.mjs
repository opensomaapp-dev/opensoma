import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { activeRun, createEngine } from "../src/run/engine.mjs";
import { createBoard } from "../src/run/board.mjs";
import { installTeam } from "../src/team/build.mjs";

// Una sesión a la vez por proyecto (dos en la misma carpeta se cambian la rama y mezclan su trabajo), y sesiones en
// cadena con distintos equipos: el de front arranca desde lo que construyó el de backend.

const team = (name, file) => `
version: 1
name: ${name}
roles:
  lider:
    tool: claude-code
    description: Planifica y parte el trabajo en tareas
    produces: [tasks]
  hace:
    tool: claude-code
    description: Hace el trabajo
    access: write
    consumes: [tasks]
flow:
  - lider -> hace
# el rol "hace" deja ${file}
`;

const git = (cwd, ...a) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd, encoding: "utf8", windowsHide: true });

function project() {
  const root = mkdtempSync(join(tmpdir(), "osm-seq-"));
  git(root, "init", "-q", "-b", "main");
  writeFileSync(join(root, "README.md"), "# demo\n");
  git(root, "add", "-A");
  git(root, "commit", "-qm", "init");
  return root;
}

/** Pasos falsos: el líder crea una tarea; quien hace escribe el archivo que corresponde a su equipo. */
function engineFor(root, seen) {
  return createEngine(root, {
    runStep: async (step) => {
      const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
      seen.push({ runId, role: step.roleId, prompt: step.prompt, cwd: step.cwd, files: ["api.txt", "ui.txt"].filter((f) => existsSync(join(step.cwd, f))) });
      if (step.roleId === "lider") createBoard(root).createTask({ title: "Trabajo", description: "x", labels: [`run:${runId}`, "role:hace"] });
      if (step.roleId === "hace") writeFileSync(join(step.cwd, /front/.test(step.agent ?? "") ? "ui.txt" : "api.txt"), `${runId}\n`);
      return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
    },
  });
}

test("una sesión a la vez: no se empieza, retoma ni aprueba otra mientras una trabaja o espera", { timeout: 120000 }, async () => {
  const root = mkdtempSync(join(tmpdir(), "osm-seq-guard-"));
  try {
    writeFileSync(join(root, "README.md"), "# demo\n");
    writeFileSync(join(root, "team.yaml"), team("unico", "api.txt").replace("version: 1", "version: 1\nversioning: carpeta"));
    const fake = (id, status, pid) => {
      mkdirSync(join(root, ".opensoma", "runs", id), { recursive: true });
      writeFileSync(join(root, ".opensoma", "runs", id, "state.json"), JSON.stringify({ id, order: `Orden ${id}`, status, pid, projectRoot: root, createdAt: "2026-10-19T10:00:00Z", tasks: {}, steps: [] }));
    };
    const engine = engineFor(root, []);

    fake("otra-trabaja", "running", process.pid); // proceso vivo
    assert.equal(activeRun(root)?.id, "otra-trabaja");
    await assert.rejects(engine.start("Una orden nueva", { id: "nueva" }), /Ya hay una sesión trabajando en este proyecto: «Orden otra-trabaja»[\s\S]*antes de empezar otra/);
    fake("vieja", "stopped", null);
    await assert.rejects(engine.resume("vieja"), /antes de retomar esta/);

    fake("otra-trabaja", "waiting_approval", null); // esperando tu aprobación también ocupa la carpeta
    await assert.rejects(engine.start("Una orden nueva", { id: "nueva" }), /esperando tu aprobación/);

    fake("otra-trabaja", "running", 999999); // el proceso se cortó: no cuenta
    assert.equal(activeRun(root), null);
    const state = await engine.start("Una orden nueva", { id: "nueva" });
    assert.equal(state.status, "done", state.reason);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("en cadena: el equipo de front arranca desde lo que construyó el de backend y sabe qué hizo", { timeout: 120000 }, async () => {
  const root = project();
  try {
    writeFileSync(join(root, "team.yaml"), team("backend", "api.txt"));
    installTeam(root, team("front", "ui.txt"));
    const seen = [];
    const engine = engineFor(root, seen);

    const b = await engine.start("Construí la API de usuarios", { id: "b1" });
    assert.equal(b.status, "done", b.reason);
    assert.equal(b.branch, "feature/b1");

    // La persona volvió a main (o la carpeta quedó en otra rama): igual se puede continuar la sesión del backend
    git(root, "checkout", "-q", "main");
    assert.ok(!existsSync(join(root, "api.txt")), "en main todavía no está lo del backend");

    const f = await engine.start("Hacé la pantalla de usuarios con esa API", { id: "f1", team: "front", from: "b1" });
    assert.equal(f.status, "done", f.reason);
    assert.equal(f.baseBranch, "feature/b1", "parte de la rama de la sesión del backend");
    assert.deepEqual([f.continuesFrom.id, f.continuesFrom.team, f.continuesFrom.status], ["b1", "backend", "done"]);
    assert.match(f.continuesFrom.report ?? "", /Construí la API de usuarios|b1/, "lleva el resumen de la entrega anterior");

    const lider = seen.find((s) => s.runId === "f1" && s.role === "lider");
    assert.match(lider.prompt, /## Lo que ya hizo la sesión anterior[\s\S]*equipo `backend`[\s\S]*Construí la API de usuarios/);
    assert.ok(seen.find((s) => s.runId === "f1" && s.role === "hace").files.includes("api.txt"), "el front trabaja viendo lo que hizo el backend");
    assert.equal(git(root, "rev-parse", "--abbrev-ref", "HEAD").stdout.trim(), "feature/f1");
    assert.ok(existsSync(join(root, "api.txt")) && existsSync(join(root, "ui.txt")), "la rama del front tiene las dos cosas");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("en cadena sin elegir: si la carpeta quedó en la rama de una sesión, la nueva la continúa y lo dice", { timeout: 120000 }, async () => {
  const root = project();
  try {
    writeFileSync(join(root, "team.yaml"), team("backend", "api.txt"));
    installTeam(root, team("front", "ui.txt"));
    const seen = [];
    const engine = engineFor(root, seen);
    await engine.start("Construí la API de usuarios", { id: "b2" });
    const f = await engine.start("Hacé la pantalla", { id: "f2", team: "front" });
    assert.equal(f.continuesFrom?.id, "b2");
    const events = readFileSync(join(root, ".opensoma", "runs", "f2", "events.jsonl"), "utf8");
    assert.match(events, /"type":"run_started"[^\n]*"continuesFrom":"b2"/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
