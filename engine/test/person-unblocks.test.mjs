import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEngine, loadRun, stopRun } from "../src/run/engine.mjs";
import { createBoard } from "../src/run/board.mjs";
import { answerQuestion, listQuestions } from "../src/run/questions.mjs";

// **Nada frena la sesión si la persona lo puede resolver.** Lo que los agentes no pueden hacer (instalar algo, dar un
// permiso, iniciar sesión en una herramienta, un dato, una decisión) se le pregunta a la persona, y la sesión sigue
// con su respuesta. Equipo agnóstico: quien arma el trabajo, quien lo hace y quien lo revisa.

const TEAM = `
version: 1
name: autonomo
roles:
  coordinadora:
    tool: claude-code
    produces: [tasks]
  redactora:
    tool: claude-code
    consumes: [tasks]
    produces: [code]
  revisora:
    tool: claude-code
    consumes: [code]
    produces: [review]
flow:
  - coordinadora -> redactora
  - redactora -> revisora
  - revisora -> redactora: { when: changes_requested }
`;

function setup() {
  const root = mkdtempSync(join(tmpdir(), "osm-persona-"));
  const home = mkdtempSync(join(tmpdir(), "osm-persona-home-"));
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

/** La persona: contesta lo que le preguntan (como desde el panel o el celular) y anota qué le preguntaron. */
function person(root, runId, reply) {
  const asked = [];
  const timer = setInterval(() => {
    for (const q of listQuestions(root, runId)) {
      if (q.answer !== null) continue;
      asked.push(q.question);
      answerQuestion(root, runId, q.id, reply(q.question, asked.length));
    }
  }, 50);
  return { asked, stop: () => clearInterval(timer) };
}

const reply = (text) => ({ ok: true, text, costUsd: 0, durationMs: 1 });
const runIdOf = (step) => step.prompt.match(/^# Sesión (\S+)/m)[1];

test("un rol que se traba (hay que instalar algo) le pregunta a la persona, y con su respuesta la sesión sigue y termina", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  const p = person(root, "u1", () => "Ya instalé Docker y lo dejé andando");
  try {
    const engine = createEngine(root, {
      availableTools: () => ({ "claude-code": "x" }),
      runStep: async (step) => {
        if (step.roleId === "coordinadora") {
          if (!/Ya instalé Docker/.test(step.prompt)) return reply("Para armar las tareas necesito Docker y no está instalado.\nRESULTADO: bloqueado");
          createBoard(root).createTask({ title: "Escrito", description: "x", labels: [`run:${runIdOf(step)}`, "role:redactora"] });
          return reply("RESULTADO: ok");
        }
        if (step.roleId === "redactora") writeFileSync(join(step.cwd, "escrito.md"), "Escrito\n");
        return reply("RESULTADO: ok");
      },
    });
    const state = await engine.start("Preparar el escrito", { id: "u1" });
    assert.equal(state.status, "done", state.reason);
    assert.equal(p.asked.length, 1);
    assert.match(p.asked[0], /coordinadora no puede seguir solo[\s\S]*necesito Docker/);
  } finally {
    p.stop();
    cleanup();
  }
});

test("ninguna herramienta pudo hacer el paso (sin sesión iniciada): se le pide a la persona, y al responder se reintenta", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  const p = person(root, "u2", () => "listo, ya inicié sesión");
  try {
    let fails = 1;
    const engine = createEngine(root, {
      availableTools: () => ({ "claude-code": "x" }),
      runStep: async (step) => {
        if (step.roleId === "redactora" && fails > 0) {
          fails -= 1;
          return { ok: false, text: "", error: "Not logged in · Please run /login", costUsd: 0, durationMs: 1, exitCode: 1 };
        }
        if (step.roleId === "coordinadora") createBoard(root).createTask({ title: "Escrito", description: "x", labels: [`run:${runIdOf(step)}`, "role:redactora"] });
        if (step.roleId === "redactora") writeFileSync(join(step.cwd, "escrito.md"), "Escrito\n");
        return reply("RESULTADO: ok");
      },
    });
    const state = await engine.start("Preparar el escrito", { id: "u2" });
    assert.equal(state.status, "done", state.reason);
    assert.equal(p.asked.length, 1);
    assert.match(p.asked[0], /redactora no pudo hacer su paso[\s\S]*sesión iniciada/);
  } finally {
    p.stop();
    cleanup();
  }
});

test("muchas consultas entre agentes sin avanzar: decide la persona y el paso sigue (antes se frenaba la sesión)", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  const p = person(root, "u3", () => "Usá la plantilla 3");
  try {
    const engine = createEngine(root, {
      availableTools: () => ({ "claude-code": "x" }),
      runStep: async (step) => {
        if (step.roleId === "coordinadora") {
          createBoard(root).createTask({ title: "Escrito", description: "x", labels: [`run:${runIdOf(step)}`, "role:redactora"] });
          return reply("RESULTADO: ok");
        }
        if (step.roleId === "redactora") {
          if (/Usá la plantilla 3/.test(step.prompt)) {
            writeFileSync(join(step.cwd, "escrito.md"), "Escrito\n");
            return reply("RESULTADO: ok");
          }
          return reply("¿Qué plantilla uso?\nPARA: revisora\nRESULTADO: pregunta");
        }
        // La revisora no sabe (contesta a la consulta sin resolverla) y después aprueba
        return reply(/consulta para revisora/.test(step.prompt) ? "No sé, no está definido.\nRESULTADO: ok" : "RESULTADO: ok");
      },
    });
    const state = await engine.start("Preparar el escrito", { id: "u3" });
    assert.equal(state.status, "done", state.reason);
    assert.equal(p.asked.length, 1);
    assert.match(p.asked[0], /redactora hizo 4 consultas y todavía no puede avanzar[\s\S]*¿Qué plantilla uso\?/);
  } finally {
    p.stop();
    cleanup();
  }
});

test("si la persona detiene la sesión mientras le preguntan, la sesión deja de esperar", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    const engine = createEngine(root, { availableTools: () => ({ "claude-code": "x" }), runStep: async () => reply("Falta un dato.\nRESULTADO: bloqueado") });
    const running = engine.start("Preparar el escrito", { id: "u4" });
    for (let i = 0; i < 200 && !listQuestions(root, "u4").length; i++) await new Promise((r) => setTimeout(r, 50));
    assert.equal(listQuestions(root, "u4").length, 1, "le preguntó a la persona en vez de frenarse");
    assert.equal(loadRun(root, "u4").status, "running", "mientras espera, la sesión sigue viva");
    await stopRun(root, "u4");
    const state = await running;
    assert.notEqual(state.status, "running");
    assert.equal(loadRun(root, "u4").status, "stopped");
  } finally {
    cleanup();
  }
});
