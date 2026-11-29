// El Vos que contesta en Meet (`board/meet-answer.mjs`): con el tablero, con lo que sabe esta PC y con la IA.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { answerMeet, meetAnswerPrompt, officeContext, readMeetAnswer, sessionsSummary } from "../src/board/meet-answer.mjs";
import { createTask } from "../src/board/store.mjs";

function project() {
  const root = mkdtempSync(join(tmpdir(), "opensoma-meet-"));
  const run = (id, status, order, tasks, at) => {
    mkdirSync(join(root, ".opensoma", "runs", id), { recursive: true });
    writeFileSync(join(root, ".opensoma", "runs", id, "state.json"), JSON.stringify({ id, status, order, tasks, updatedAt: at }));
  };
  run("20261120-aaaa", "done", "Alta de clientes\nmás detalle", { "TASK-1": { status: "done" }, "TASK-2": { status: "done" } }, "2026-11-20T10:00:00Z");
  run("20261121-bbbb", "running", "Validar pasaportes", { "TASK-3": { status: "done" }, "TASK-4": { status: "running" } }, "2026-11-21T10:00:00Z");
  createTask(root, { title: "API de alta", labels: [] });
  return root;
}
const clean = (root) => rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
const prefs = { defaultTool: "claude-code", defaultModel: null };

test("lo que la oficina sabe de sí misma: sus sesiones (la más nueva primero) y las tareas del equipo", () => {
  const root = project();
  try {
    assert.deepEqual(sessionsSummary(root).map((s) => [s.id, s.status, s.done, s.total, s.order]), [
      ["20261121-bbbb", "running", 1, 2, "Validar pasaportes"],
      ["20261120-aaaa", "done", 2, 2, "Alta de clientes"],
    ]);
    const text = officeContext(root).join("\n");
    assert.match(text, /20261121-bbbb \[trabajando\] 1 de 2 tareas hechas: Validar pasaportes/);
    assert.match(text, /TASK-1 \[sin empezar\] API de alta/);
    assert.deepEqual(sessionsSummary(join(root, "no-existe")), []);
  } finally {
    clean(root);
  }
});

test("cómo viene: lo contesta sin IA, con lo que tiene esta PC (no hay tablero compartido)", async () => {
  const root = project();
  try {
    let called = 0;
    const r = await answerMeet(root, { text: "¿Cómo vienen?", floor: "PC-A", prefs, runStep: async () => (called++, { ok: true, text: "" }) });
    assert.equal(r.kind, "tablero");
    assert.match(r.text, /PC-A: 0 de 1 tareas hechas/);
    assert.match(r.text, /Sesión 20261121-bbbb: trabajando \(1 de 2 tareas\) — Validar pasaportes/);
    assert.equal(called, 0, "no gastó una herramienta para eso");
  } finally {
    clean(root);
  }
});

test("otra pregunta: la contesta la IA, de solo lectura, con la charla y lo de la oficina a la vista; si no sabe, lo dice", async () => {
  const root = project();
  try {
    let step = null;
    const r = await answerMeet(root, {
      text: "¿Dónde quedó el contrato de alta?",
      history: [{ mine: false, text: "Hola" }, { mine: true, text: "Decime" }],
      floor: "PC-A",
      prefs,
      runStep: async (s) => ((step = s), { ok: true, text: 'Lo busqué.\nRESPUESTA: {"texto": "Está en docs/api.md, en la sección Alta."}' }),
    });
    assert.deepEqual(r, { text: "Está en docs/api.md, en la sección Alta.", kind: "ia" });
    assert.deepEqual([step.access, step.cwd, step.tool, step.mcp], ["read-only", root, "claude-code", []]);
    assert.match(step.prompt, /Lo que te preguntan ahora[\s\S]*¿Dónde quedó el contrato de alta\?/);
    assert.match(step.prompt, /Quien pregunta: Hola[\s\S]*PC-A: Decime/);
    assert.match(step.prompt, /Las sesiones de esta oficina[\s\S]*Validar pasaportes/);
    assert.match(step.prompt, /No inventes/);
    // No supo, la herramienta falló o no hay con qué: se dice, sin inventar
    for (const runStep of [async () => ({ ok: true, text: "no sé" }), async () => ({ ok: false, text: "" }), async () => Promise.reject(new Error("se cortó"))]) {
      const no = await answerMeet(root, { text: "¿Qué puerto usa?", floor: "PC-A", prefs, runStep });
      assert.equal(no.kind, "no");
      assert.match(no.text, /lo contesta la persona de esta oficina/);
    }
    assert.equal((await answerMeet(root, { text: " ", floor: "PC-A", prefs })).kind, "no");
  } finally {
    clean(root);
  }
});

test("la respuesta de la IA se lee de su última línea RESPUESTA, y el pedido lleva los frentes si hay tablero", () => {
  assert.equal(readMeetAnswer('bla\nRESPUESTA: {"texto": "Listo"}'), "Listo");
  assert.equal(readMeetAnswer('RESPUESTA: {"texto": "viejo"}\nmás\nRESPUESTA: {"texto": "nuevo"}'), "nuevo");
  for (const bad of ["", "RESPUESTA: {roto", 'RESPUESTA: {"texto": ""}', 'RESPUESTA: {"otro": 1}']) assert.equal(readMeetAnswer(bad), null);
  const p = meetAnswerPrompt({ text: "¿Y el front?", floor: "PC-A", fronts: [{ id: "P-2", status: "doing", title: "Frontend", deliverables: "apps/web" }], status: { project: { done: 1, doing: 2, todo: 3, total: 6, deadline: "2026-12-04", daysLeft: 12 }, fronts: [] } });
  assert.match(p, /P-2 \[en curso\] Frontend — entrega: apps\/web/);
  assert.match(p, /Fecha objetivo: 2026-12-04 \(faltan 12 días\)/);
});
