import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEngine, loadRun } from "../src/run/engine.mjs";
import { createBoard } from "../src/run/board.mjs";
import { getTask } from "../src/board/store.mjs";
import { requestChanges, reviewText } from "../src/run/review.mjs";
import { planCloseTasks } from "./fixtures/plan-tasks.mjs";

const TEAM = `
version: 1
name: con-revision
versioning: carpeta
roles:
  tech-lead:
    tool: claude-code
    produces: [tasks]
  dev:
    tool: claude-code
    access: write
    consumes: [tasks]
    produces: [code]
  documentador:
    tool: claude-code
    stage: close
    access: write
    produces: [docs]
  publicador:
    tool: codex
    stage: publish
    access: write
    produces: [entrega]
flow:
  - tech-lead -> dev
`;

const COMMENT = { file: "App.java", line: 1, side: "new", code: "class App {}", text: "Renombrá la clase a Aplicacion\ny agregá un comentario" };

function project() {
  const root = mkdtempSync(join(tmpdir(), "osm-review-"));
  writeFileSync(join(root, "README.md"), "# demo\n");
  writeFileSync(join(root, "team.yaml"), TEAM);
  return root;
}

/** Pasos falsos: el TL crea una tarea, el dev escribe, el resto responde ok. `hook` corre antes de responder. */
function engineFor(root, order, prompts, hook = () => {}) {
  return createEngine(root, {
    runStep: async (step) => {
      const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
      order.push(step.roleId);
      prompts.push(step.prompt);
      if (step.roleId === "tech-lead") {
        createBoard(root).createTask({ title: "Alta", description: "x", labels: [`run:${runId}`, "role:dev"] });
        planCloseTasks(root, runId, step.prompt);
      }
      if (step.roleId === "dev") writeFileSync(join(step.cwd, "App.java"), "class App {}\n");
      hook(step, runId);
      return { ok: true, text: step.roleId === "publicador" ? "ENTREGABLE: entrega.zip\nRESULTADO: ok" : "RESULTADO: ok", costUsd: 0, durationMs: 1 };
    },
  });
}

test("texto de la revisión: archivo, línea, código y pedido", () => {
  const t = reviewText([COMMENT, { file: "README.md", line: null, text: "Explicá cómo correrlo" }], { task: "TASK-1" });
  assert.match(t, /revisó el trabajo de TASK-1/);
  assert.match(t, /### 1\. App\.java:1\n\n```\nclass App \{\}\n```\n\nRenombrá la clase/);
  assert.match(t, /### 2\. README\.md\n\nExplicá cómo correrlo/);
});

test("pedir cambios a una corrida terminada: tarea nueva para el dev, se retoma y se vuelve a cerrar y entregar", { timeout: 120_000 }, async () => {
  const root = project();
  try {
    const order = [];
    const prompts = [];
    const engine = engineFor(root, order, prompts);
    let state = await engine.start("Alta de usuarios", { id: "rv1" });
    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(order, ["tech-lead", "dev", "documentador", "publicador"]);

    const r = requestChanges(root, "rv1", { task: "TASK-1", comments: [COMMENT, { file: " ", text: "vacío: se ignora" }] });
    assert.deepEqual({ ...r, taskId: undefined }, { taskId: undefined, role: "dev", route: null, alive: false });
    const t = getTask(root, r.taskId);
    assert.equal(t.title, "Correcciones de la revisión de TASK-1");
    assert.deepEqual(t.labels, ["run:rv1", "role:dev", "revision", "despachar"], "sin ruta elegida: la decide el despachador");
    assert.deepEqual(t.acceptance.map((a) => a.text), ["App.java:1: Renombrá la clase a Aplicacion"]);

    state = await engine.resume("rv1");
    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(order.slice(4), ["despachador", "dev", "documentador", "publicador"], "sin ruta clara, el dev corrige; cierre y entrega se repiten");
    assert.match(prompts[5], /Renombrá la clase a Aplicacion/, "el dev recibe los comentarios");
    assert.equal(state.tasks[r.taskId].status, "done");
    assert.equal(getTask(root, r.taskId).status, "done");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("pedir cambios mientras la corrida está en el cierre: el motor los toma solo antes de terminar", { timeout: 120_000 }, async () => {
  const root = project();
  try {
    const order = [];
    const prompts = [];
    let asked = null;
    const engine = engineFor(root, order, prompts, (step, runId) => {
      if (step.roleId === "documentador" && !asked) asked = requestChanges(root, runId, { comments: [{ file: "App.java", line: 1, text: "Falta el paquete" }] });
    });
    const state = await engine.start("Alta", { id: "rv2" });
    assert.equal(asked.alive, true, "la corrida estaba trabajando");
    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(order, ["tech-lead", "dev", "documentador", "publicador", "despachador", "dev", "documentador", "publicador"]);
    assert.match(getTask(root, asked.taskId).title, /^Correcciones de la revisión$/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("pedir cambios: sin comentarios, tarea desconocida o que se está haciendo → error claro", async () => {
  const root = project();
  try {
    const engine = engineFor(root, [], []);
    await engine.start("Alta", { id: "rv3" });
    assert.throws(() => requestChanges(root, "rv3", { comments: [] }), /al menos un comentario/);
    assert.throws(() => requestChanges(root, "rv3", { task: "TASK-9", comments: [COMMENT] }), /no tiene la tarea TASK-9/);
    // Simular TASK-1 en curso
    const p = join(root, ".opensoma", "runs", "rv3", "state.json");
    const s = loadRun(root, "rv3");
    s.tasks["TASK-1"].status = "running";
    writeFileSync(p, JSON.stringify(s));
    assert.throws(() => requestChanges(root, "rv3", { task: "TASK-1", comments: [COMMENT] }), /se está haciendo ahora/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("comentario sobre un lugar con nombre (celda, párrafo, página): la tarea dice dónde", () => {
  const t = reviewText([{ file: "liquidacion.xlsx", line: null, anchor: "Liquidación!C12", text: "El SAC está mal calculado" }]);
  assert.match(t, /### 1\. liquidacion\.xlsx \(Liquidación!C12\)/);
});
