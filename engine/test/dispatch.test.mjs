import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEngine } from "../src/run/engine.mjs";
import { createBoard } from "../src/run/board.mjs";
import { getTask } from "../src/board/store.mjs";
import { requestChanges } from "../src/run/review.mjs";
import { parseTeamYaml } from "../src/team/spec.mjs";
import {
  dispatchPrompt,
  dispatcherAgent,
  parseRouteAnswer,
  readDispatch,
  readRouteCheck,
  routeCheckPrompt,
  routeFromLabels,
  routeLabel,
  validateRoute,
} from "../src/run/dispatch.mjs";

// Equipo de software
const SOFTWARE = `
version: 1
name: software
verify: "npm test"
roles:
  tech-lead:
    tool: claude-code
    description: Parte el trabajo en tareas
    produces: [tasks]
  dev:
    tool: claude-code
    description: Implementa la funcionalidad
    access: write
    consumes: [tasks]
    produces: [code]
  tester:
    tool: codex
    description: Escribe y corre los tests
    access: write
  reviewer:
    tool: cursor
    description: Revisa calidad y arquitectura; devuelve al dev si hay que corregir
  documentador:
    tool: opencode
    description: Documentación del código (javadoc, README, guías)
    stage: close
    access: write
    produces: [docs]
  publicador:
    tool: copilot
    description: Abre el pull request
    stage: publish
    access: write
    produces: [entrega]
flow:
  - tech-lead -> dev
  - dev -> tester
  - tester -> reviewer
  - { "reviewer -> dev": { when: changes_requested } }
`;

// Equipo que no es de software: un estudio jurídico
const LEGAL = `
version: 1
name: estudio
versioning: carpeta
roles:
  analista:
    tool: claude-code
    description: Lee el caso y arma los puntos a cubrir
    produces: [tasks]
  redactor:
    tool: claude-code
    description: Redacta escritos judiciales (demandas, contestaciones)
    access: write
    consumes: [tasks]
  revisor-legal:
    tool: cursor
    description: Controla citas legales, plazos y argumentos
  traductor:
    tool: codex
    description: Traduce escritos al inglés y corrige estilo y ortografía
    stage: close
    access: write
flow:
  - analista -> redactor
  - redactor -> revisor-legal
  - { "revisor-legal -> redactor": { when: changes_requested } }
`;

const team = (yaml) => parseTeamYaml(yaml);
const route = (roles, motivo = "") => `Listo.\nRUTA: ${JSON.stringify({ roles, motivo })}`;

function project(yaml) {
  const root = mkdtempSync(join(tmpdir(), "osm-dispatch-"));
  writeFileSync(join(root, "README.md"), "# demo\n");
  writeFileSync(join(root, "team.yaml"), yaml);
  // Repositorio git: la entrega por pull request necesita git (sin git, opensoma no la lanza)
  const sh = (args) => spawnSync("git", args, { cwd: root, windowsHide: true });
  sh(["init", "-q", "-b", "main"]);
  sh(["add", "-A"]);
  sh(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init"]);
  return root;
}

/**
 * Motor con pasos falsos. `answers.dispatch` / `answers.check`: lo que responde el despachador; `answers[rol]`: una
 * lista de respuestas de ese rol (la última se repite). Anota el orden de los pasos y con qué herramienta.
 */
function engineFor(root, firstTaskRole, answers = {}, steps = []) {
  return createEngine(root, {
    readPreferences: () => ({ defaultTool: "codex", defaultModel: "modelo-por-defecto" }),
    runVerify: async () => ({ ok: true, output: "" }),
    runStep: async (step) => {
      const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
      const check = /¿alcanzó la ruta\?/.test(step.prompt);
      steps.push({ role: check ? "control" : step.roleId, tool: step.tool, model: step.model, agent: step.agent, prompt: step.prompt });
      if (["tech-lead", "analista"].includes(step.roleId)) {
        createBoard(root).createTask({ title: "Trabajo", description: "x", labels: [`run:${runId}`, `role:${firstTaskRole}`] });
      }
      if (step.access === "write") writeFileSync(join(step.cwd, `${step.roleId}.txt`), `${steps.length}\n`);
      let text = "RESULTADO: ok";
      if (step.roleId === "despachador") text = (check ? answers.check : answers.dispatch) ?? "no sé";
      else if (answers[step.roleId]) {
        const list = answers[step.roleId];
        text = list.length > 1 ? list.shift() : list[0];
      }
      return { ok: true, text, costUsd: 0, durationMs: 1 };
    },
  });
}

const order = (steps, from) => steps.slice(from).map((s) => s.role);

// ─── Funciones puras ─────────────────────────────────────────────────────────

test("validar una ruta: solo roles del equipo, sin repetir, y empieza por quien puede modificar", () => {
  const t = team(SOFTWARE);
  assert.deepEqual(validateRoute(["documentador", "documentador", "inventado", "publicador"], t), ["documentador", "publicador"]);
  assert.deepEqual(validateRoute(["reviewer", "dev", "reviewer"], t), ["dev", "reviewer"], "un revisor antes del que hace no tiene qué revisar");
  assert.equal(validateRoute(["reviewer"], t), null, "nadie que pueda hacer el trabajo");
  assert.equal(validateRoute("dev", t), null);
  assert.equal(validateRoute([], t), null);
});

test("leer la respuesta: la última línea RUTA, con o sin formato de Markdown", () => {
  assert.deepEqual(parseRouteAnswer('Pienso…\nRUTA: {"roles":["a"]}\n**RUTA:** `{"roles":["b"],"motivo":"x"}`'), { roles: ["b"], motivo: "x" });
  assert.equal(parseRouteAnswer("RUTA: no es json"), null);
  assert.equal(parseRouteAnswer("nada"), null);
  const t = team(SOFTWARE);
  assert.deepEqual(readDispatch(route(["documentador"], "solo documentación"), t), { roles: ["documentador"], reason: "solo documentación" });
  assert.equal(readDispatch(route(["reviewer"]), t), null, "una ruta inválida no se usa");
  assert.deepEqual(readRouteCheck('RUTA: {"agregar":["tester","tester","documentador","x"],"motivo":"tocó lógica"}', t, ["documentador"]), {
    add: ["tester"],
    reason: "tocó lógica",
  });
  assert.equal(readRouteCheck("RUTA: {}", t, ["dev"]), null);
});

test("etiquetas de la ruta en el tablero", () => {
  assert.equal(routeLabel(["documentador", "publicador"]), "ruta:documentador>publicador");
  assert.deepEqual(routeFromLabels(["run:x", "ruta:a > b"]), ["a", "b"]);
  assert.equal(routeFromLabels(["run:x"]), null);
});

test("con qué IA despacha: la elegida por la persona; si no eligió, la del que planifica", () => {
  const t = team(SOFTWARE);
  assert.deepEqual(dispatcherAgent(t, { defaultTool: "kiro", defaultModel: null }), { tool: "kiro", model: null });
  assert.deepEqual(dispatcherAgent(t, { defaultTool: null, defaultModel: null }), { tool: "claude-code", model: null });
});

test("el prompt es agnóstico: el equipo se describe solo con lo que dice de sí mismo", () => {
  const p = dispatchPrompt({ team: team(LEGAL), request: "Traducí el escrito al inglés", runId: "r1", taskId: "TASK-9" });
  assert.match(p, /^# Sesión r1 — TASK-9/);
  assert.match(p, /`traductor` — Traduce escritos al inglés.*Puede modificar el trabajo/);
  assert.match(p, /`revisor-legal` — Controla citas legales.*Solo lectura/);
  assert.match(p, /Recorrido completo de una tarea hoy: redactor → revisor-legal/);
  assert.match(p, /Traducí el escrito al inglés/);
  assert.doesNotMatch(p, /código|javadoc|tests/i, "nada de software en un equipo legal");
  const sw = dispatchPrompt({ team: team(SOFTWARE), request: "x" });
  assert.match(sw, /verificación del proyecto \(`npm test`\), siempre, el cierre \(documentador\), la entrega \(publicador\)/);
  assert.match(routeCheckPrompt({ team: team(SOFTWARE), request: "x", route: ["documentador"], changes: "+ /** doc */" }), /Solo podés agregar: tech-lead, dev, tester, reviewer, publicador/);
});

// ─── Motor ───────────────────────────────────────────────────────────────────

test("software: un pedido de documentación lo hace el documentador, sin dev ni tester; cierre y entrega se repiten", { timeout: 120_000 }, async () => {
  const root = project(SOFTWARE);
  try {
    const steps = [];
    const engine = engineFor(root, "dev", { dispatch: route(["documentador"], "solo documentación, no cambia comportamiento"), check: 'RUTA: {"agregar":[],"motivo":"solo comentarios"}' }, steps);
    let state = await engine.start("Alta", { id: "d1" });
    assert.equal(state.status, "done", state.reason);
    const before = steps.length;

    const r = requestChanges(root, "d1", { comments: [{ file: "UserService.java", line: 10, text: "Agregá javadoc a la clase" }] });
    assert.equal(r.route, null);
    state = await engine.resume("d1");
    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(order(steps, before), ["despachador", "documentador", "control", "documentador", "publicador"]);

    const dispatchStep = steps[before];
    assert.deepEqual([dispatchStep.tool, dispatchStep.model, dispatchStep.agent], ["codex", "modelo-por-defecto", null], "la IA por defecto, sin agente del equipo");
    const task = state.tasks[r.taskId];
    assert.deepEqual([task.route, task.role, task.status, task.routeReason], [["documentador"], "documentador", "done", "solo documentación, no cambia comportamiento"]);
    const labels = getTask(root, r.taskId).labels;
    assert.ok(labels.includes("ruta:documentador") && !labels.includes("despachar"), labels.join(","));
    assert.ok(state.verify?.ok !== false, "la verificación se corre igual");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("control: si lo hecho se pasó de lo pedido, la misma IA suma roles antes de integrar", { timeout: 120_000 }, async () => {
  const root = project(SOFTWARE);
  try {
    const steps = [];
    const engine = engineFor(root, "dev", { dispatch: route(["documentador"]), check: 'RUTA: {"agregar":["tester"],"motivo":"también cambió la validación"}' }, steps);
    await engine.start("Alta", { id: "d2" });
    const before = steps.length;
    const r = requestChanges(root, "d2", { comments: [{ file: "a.java", text: "Documentá el método" }] });
    const state = await engine.resume("d2");
    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(order(steps, before), ["despachador", "documentador", "control", "tester", "documentador", "publicador"]);
    assert.deepEqual(state.tasks[r.taskId].route, ["documentador", "tester"]);
    assert.ok(getTask(root, r.taskId).labels.includes("ruta:documentador>tester"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("dentro de la ruta, un revisor puede devolverle el trabajo a quien lo hizo", { timeout: 120_000 }, async () => {
  const root = project(SOFTWARE);
  try {
    const steps = [];
    const answers = { dispatch: route(["dev", "reviewer"], "cambio chico de lógica"), check: 'RUTA: {"agregar":[]}' };
    const engine = engineFor(root, "dev", answers, steps);
    await engine.start("Alta", { id: "d3" });
    // Recién en el pedido de la persona el revisor devuelve una vez
    answers.reviewer = ["Falta validar null.\nRESULTADO: changes_requested", "RESULTADO: ok"];
    const before = steps.length;
    requestChanges(root, "d3", { comments: [{ file: "a.java", text: "Validá el email" }] });
    const state = await engine.resume("d3");
    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(order(steps, before), ["despachador", "dev", "reviewer", "dev", "reviewer", "control", "documentador", "publicador"]);
    const reviewerPrompt = steps.slice(before).find((s) => s.role === "reviewer").prompt;
    assert.match(reviewerPrompt, /RESULTADO: changes_requested/, "el revisor sabe que puede devolver");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("si el despachador no responde algo usable, sigue el recorrido completo de siempre", { timeout: 120_000 }, async () => {
  const root = project(SOFTWARE);
  try {
    const steps = [];
    const engine = engineFor(root, "dev", { dispatch: route(["reviewer"]) }, steps);
    await engine.start("Alta", { id: "d4" });
    const before = steps.length;
    const r = requestChanges(root, "d4", { comments: [{ file: "a.java", text: "Cambiá esto" }] });
    const state = await engine.resume("d4");
    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(order(steps, before), ["despachador", "dev", "tester", "reviewer", "documentador", "publicador"]);
    assert.equal(state.tasks[r.taskId].route, undefined);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("ruta elegida por la persona: sin despacho; si la sugirió la IA se controla al final", { timeout: 120_000 }, async () => {
  const root = project(SOFTWARE);
  try {
    const steps = [];
    const engine = engineFor(root, "dev", { check: 'RUTA: {"agregar":[]}' }, steps);
    await engine.start("Alta", { id: "d5" });
    let before = steps.length;
    const mine = requestChanges(root, "d5", { comments: [{ file: "README.md", text: "Corregí el título" }], route: ["documentador"] });
    assert.deepEqual([mine.role, mine.route], ["documentador", ["documentador"]]);
    assert.deepEqual(getTask(root, mine.taskId).labels, ["run:d5", "role:documentador", "revision", "ruta:documentador"]);
    let state = await engine.resume("d5");
    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(order(steps, before), ["documentador", "documentador", "publicador"], "la elección de la persona manda");

    before = steps.length;
    requestChanges(root, "d5", { comments: [{ file: "a.java", text: "Renombrá" }], route: ["dev", "reviewer"], routeBy: "ia" });
    state = await engine.resume("d5");
    assert.deepEqual(order(steps, before), ["dev", "reviewer", "control", "documentador", "publicador"]);

    assert.throws(() => requestChanges(root, "d5", { comments: [{ file: "a", text: "x" }], route: ["reviewer"] }), /tiene que empezar por un rol/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("agnóstico: en un estudio jurídico, una traducción va al traductor sin redactor ni revisor legal", { timeout: 120_000 }, async () => {
  const root = project(LEGAL);
  try {
    const steps = [];
    const engine = engineFor(root, "redactor", { dispatch: route(["traductor"], "es una traducción, no cambia el argumento"), check: 'RUTA: {"agregar":[]}' }, steps);
    let state = await engine.start("Demanda de Pérez", { id: "l1" });
    assert.equal(state.status, "done", state.reason);
    // (el traductor no tenía tareas: se las pidió al analista, que en esta prueba vuelve a repartir al redactor)
    assert.deepEqual(order(steps, 0), ["analista", "analista", "redactor", "revisor-legal", "redactor", "revisor-legal", "traductor"]);
    const before = steps.length;
    requestChanges(root, "l1", { comments: [{ file: "demanda.md", text: "Traducí el petitorio al inglés" }] });
    state = await engine.resume("l1");
    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(order(steps, before), ["despachador", "traductor", "control", "traductor"], "lo hace el traductor (aunque sea de cierre) y el cierre se repite");
    assert.match(steps[before].prompt, /`traductor` — Traduce escritos al inglés/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
