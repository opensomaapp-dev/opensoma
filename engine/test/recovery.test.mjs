import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEngine, loadRun } from "../src/run/engine.mjs";
import { createBoard } from "../src/run/board.mjs";
import { addGuidance, diagnoseRun, skipTask } from "../src/run/recovery.mjs";

// Una sesión frenada nunca se pierde: se diagnostica por qué y se destraba (indicación, saltear, otra herramienta).
// Equipo agnóstico: una coordinadora que arma las tareas y una redactora que las hace (podría ser cualquier área).

const TEAM = `
version: 1
name: estudio
roles:
  coordinadora:
    tool: claude-code
    produces: [tasks]
  redactora:
    tool: claude-code
    consumes: [tasks]
    produces: [code]
flow:
  - coordinadora -> redactora
# (sin persona: así se prueba lo que pasa cuando algo se traba; por defecto, la sesión le pregunta a la persona)
limits:
  ask_person: false
`;

function setup() {
  const root = mkdtempSync(join(tmpdir(), "osm-rec-"));
  const home = mkdtempSync(join(tmpdir(), "osm-rec-home-"));
  process.env.OPENSOMA_HOME = home;
  const sh = (args) => spawnSync("git", args, { cwd: root, encoding: "utf8", windowsHide: true });
  sh(["init", "-q", "-b", "main"]);
  writeFileSync(join(root, "README.md"), "# demo\n");
  sh(["add", "-A"]);
  sh(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init"]);
  writeFileSync(join(root, "team.yaml"), TEAM);
  return {
    root,
    cleanup() {
      delete process.env.OPENSOMA_HOME;
      rmSync(root, { recursive: true, force: true });
      rmSync(home, { recursive: true, force: true });
    },
  };
}

const ok = (text = "RESULTADO: ok") => ({ ok: true, text, costUsd: 0, durationMs: 1 });

test("un rol de planificación se bloquea: el diagnóstico lo dice, la persona le da la indicación y la sesión sigue", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    const prompts = [];
    const runStep = async (step) => {
      prompts.push(step.prompt);
      // Quien coordina decide sobre un trabado: sin decisión, sigue como antes (sin persona, se frena)
      if (/^# Sesión \S+ — \S+ se trabó/m.test(step.prompt)) return ok();
      const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
      if (step.roleId === "coordinadora" && !/el cliente es ACME/.test(step.prompt)) return ok("No sé para qué cliente es el escrito.\nRESULTADO: bloqueado");
      if (step.roleId === "coordinadora") {
        createBoard(root).createTask({ title: "Escrito para ACME", description: "x", labels: [`run:${runId}`, "role:redactora"] });
        return ok();
      }
      writeFileSync(join(step.cwd, "escrito.md"), "Escrito\n");
      return ok();
    };
    const engine = createEngine(root, { runStep, availableTools: () => ({ "claude-code": "x" }) });
    const first = await engine.start("Preparar el escrito", { id: "r1" });
    assert.equal(first.status, "blocked");

    const d = diagnoseRun(root, "r1");
    assert.equal(d.kind, "bloqueado");
    assert.equal(d.role, "coordinadora");
    assert.equal(d.stage, "planificacion");
    assert.ok(d.actions.includes("guide") && d.actions.includes("change_tool"));

    addGuidance(root, "r1", "el cliente es ACME S.A.");
    const state = await engine.resume("r1");
    assert.equal(state.status, "done", state.reason);
    assert.match(prompts.at(-2), /persona \(al retomar\)[\s\S]*el cliente es ACME/, "la indicación le llega a la coordinadora");
    assert.equal(diagnoseRun(root, "r1"), null, "terminó bien: nada que diagnosticar");
  } finally {
    cleanup();
  }
});

test("una tarea queda bloqueada: se puede saltear y la sesión llega a la entrega (el informe lo dice)", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    const runStep = async (step) => {
      // Quien coordina decide sobre un trabado: sin decisión, sigue como antes (sin persona, se frena)
      if (/^# Sesión \S+ — \S+ se trabó/m.test(step.prompt)) return ok();
      const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
      if (step.roleId === "coordinadora") {
        const b = createBoard(root);
        b.createTask({ title: "Escrito A", description: "x", labels: [`run:${runId}`, "role:redactora"] });
        b.createTask({ title: "Escrito B", description: "x", labels: [`run:${runId}`, "role:redactora"] });
        return ok();
      }
      if (/Escrito B/.test(step.prompt.split("## Las otras tareas")[0])) return ok("Falta el poder firmado.\nRESULTADO: bloqueado");
      writeFileSync(join(step.cwd, "a.md"), "A\n");
      return ok();
    };
    const engine = createEngine(root, { runStep, availableTools: () => ({ "claude-code": "x" }) });
    const first = await engine.start("Preparar los escritos", { id: "r2" });
    assert.equal(first.status, "blocked", first.reason);

    const d = diagnoseRun(root, "r2");
    assert.equal(d.kind, "tareas");
    assert.equal(d.tasks.length, 1);
    assert.equal(d.tasks[0].title, "Escrito B");
    assert.equal(d.tasks[0].owner, "redactora");
    assert.ok(d.actions.includes("skip_task"));

    skipTask(root, "r2", d.tasks[0].id, "lo presento a mano");
    const state = await engine.resume("r2");
    assert.equal(state.status, "done", state.reason);
    assert.ok(loadRun(root, "r2").tasks[d.tasks[0].id].skipped);
    if (state.report) assert.match(readFileSync(state.report, "utf8"), /salteada/);
  } finally {
    cleanup();
  }
});

test("indicación a una tarea bloqueada: le llega a quien la trabaja", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    const prompts = [];
    const runStep = async (step) => {
      prompts.push(step.prompt);
      // Quien coordina decide sobre un trabado: sin decisión, sigue como antes (sin persona, se frena)
      if (/^# Sesión \S+ — \S+ se trabó/m.test(step.prompt)) return ok();
      const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
      if (step.roleId === "coordinadora") {
        createBoard(root).createTask({ title: "Escrito", description: "x", labels: [`run:${runId}`, "role:redactora"] });
        return ok();
      }
      if (!/usá la plantilla 3/.test(step.prompt)) return ok("¿Qué plantilla uso?\nRESULTADO: bloqueado");
      writeFileSync(join(step.cwd, "a.md"), "A\n");
      return ok();
    };
    const engine = createEngine(root, { runStep, availableTools: () => ({ "claude-code": "x" }) });
    await engine.start("Escrito", { id: "r3" });
    const d = diagnoseRun(root, "r3");
    addGuidance(root, "r3", "usá la plantilla 3", { task: d.tasks[0].id });
    const state = await engine.resume("r3");
    assert.equal(state.status, "done", state.reason);
    assert.throws(() => addGuidance(root, "r3", "x"), /Escribí/);
  } finally {
    cleanup();
  }
});

test("detenida por la persona: el diagnóstico no la trata como una falla", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    const { stopRun } = await import("../src/run/engine.mjs");
    const engine = createEngine(root, { runStep: async () => ok("Sin datos.\nRESULTADO: bloqueado"), availableTools: () => ({ "claude-code": "x" }) });
    await engine.start("Escrito", { id: "r5" });
    // Una bloqueada se puede detener igual que una que corre: se simula el estado de "trabajando"
    const p = join(root, ".opensoma/runs/r5/state.json");
    writeFileSync(p, JSON.stringify({ ...JSON.parse(readFileSync(p, "utf8")), status: "running", pid: null }));
    await stopRun(root, "r5");
    const d = diagnoseRun(root, "r5");
    assert.equal(d.kind, "detenida");
    assert.ok(d.actions.includes("resume"));
  } finally {
    cleanup();
  }
});

test("«nada pendiente»: el diagnóstico ofrece volver a correr desde quien arma las tareas", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    const engine = createEngine(root, { runStep: async () => ok("Ya está todo.\nRESULTADO: nada_pendiente"), availableTools: () => ({ "claude-code": "x" }) });
    await engine.start("Escrito", { id: "r4" });
    const d = diagnoseRun(root, "r4");
    assert.equal(d.kind, "nada_pendiente");
    assert.equal(d.role, "coordinadora");
    assert.deepEqual(d.actions, ["rerun", "guide", "change_tool"]);
  } finally {
    cleanup();
  }
});
