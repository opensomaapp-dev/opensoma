// Pruebas de las cartas de logro de la Oficina (`achievements` en stats.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { achievements, RARITIES } from "../stats.ts";
import { applyEvent, createWorld } from "../engine.ts";
import { demoRun } from "../demo.ts";

const world = () =>
  createWorld({
    id: "r1",
    order: "Alta de clientes",
    status: "running",
    roles: [
      { id: "lider", tool: "claude-code" },
      { id: "dev", tool: "codex" },
      { id: "revisor", tool: "kiro" },
      { id: "publicador", tool: "claude-code" },
    ],
    tasks: {},
    stages: { plan: ["lider"], close: [], publish: ["publicador"] },
  });
let clock = 0;
const ev = (w, e) => applyEvent(w, { at: new Date(Date.parse("2026-11-07T10:00:00Z") + ++clock * 1000).toISOString(), ...e }, { instant: true });
const has = (list, id, role) => list.find((a) => a.id === id && a.role === role);

test("logros: salen de lo que pasó de verdad (tareas, devoluciones, consultas, respaldo, cartas, entrega), con su rareza", () => {
  const w = world();
  assert.deepEqual(achievements(w, null), [], "sin nada hecho, ninguno");
  ev(w, { type: "task", task: "T-1", title: "API", status: "pending", role: "dev" });
  ev(w, { type: "task", task: "T-2", title: "Pantalla", status: "pending", role: "dev" });
  ev(w, { type: "step_started", step: 1, role: "dev", tool: "codex", task: "T-1" });
  // Usa tres cartas distintas (una, dos veces): maestro de cartas
  for (const text of ["Skill pruebas", "mcp__notion__buscar", "Skill pruebas", "Read .claude/skills/api/SKILL.md"]) ev(w, { type: "activity", step: 1, role: "dev", task: "T-1", kind: "tool", text });
  ev(w, { type: "question", from: "dev", to: "lider", task: "T-1", text: "¿Con pasaporte?" });
  ev(w, { type: "answer", from: "lider", to: "dev", task: "T-1", text: "Sí" });
  ev(w, { type: "tool_limit", role: "dev", tool: "codex", next: "claude-code", task: "T-1", until: "" });
  ev(w, { type: "step_finished", step: 1, role: "dev", task: "T-1", ok: true });
  // El revisor devuelve T-1 dos veces; la verificación (que no es un agente) también devuelve, y no cuenta para nadie
  ev(w, { type: "handoff", from: "revisor", to: "dev", task: "T-1", text: "Falta validar" });
  ev(w, { type: "handoff", from: "revisor", to: "dev", task: "T-1", text: "Falta una prueba" });
  ev(w, { type: "handoff", from: "verificación", to: "dev", task: "T-1", text: "Fallan las pruebas" });
  ev(w, { type: "task", task: "T-1", title: "API", status: "done", role: "dev" });
  let list = achievements(w, null);
  assert.equal(has(list, "a-la-primera", "dev"), undefined, "T-1 volvió y T-2 no está hecha");
  ev(w, { type: "task", task: "T-2", title: "Pantalla", status: "done", role: "dev" });
  ev(w, { type: "deliverable", role: "publicador", value: "PR #1" });
  list = achievements(w, null);
  assert.equal(has(list, "a-la-primera", "dev"), undefined, "una de sus tareas volvió");
  assert.deepEqual(has(list, "ojo-de-halcon", "revisor"), { id: "ojo-de-halcon", role: "revisor", rarity: "rara", n: 2 });
  assert.equal(has(list, "ojo-de-halcon", "verificación"), undefined);
  assert.deepEqual(has(list, "maestro-de-cartas", "dev"), { id: "maestro-de-cartas", role: "dev", rarity: "rara", n: 3 });
  assert.equal(has(list, "pregunta-a-tiempo", "dev").rarity, "comun");
  assert.equal(has(list, "buen-companero", "lider").n, 1);
  assert.equal(has(list, "segunda-vida", "dev").rarity, "rara");
  assert.equal(has(list, "entrega", "publicador").rarity, "epica");
  assert.equal(has(list, "nivel-perfecto", null), undefined, "hubo devoluciones");
  // Primero las más raras
  const order = list.map((a) => RARITIES.indexOf(a.rarity));
  assert.deepEqual(order, [...order].sort((a, b) => b - a));
  // Con el consumo de verdad: quien menos gasta por paso (hacen falta dos roles con dos pasos)
  const stats = { real: true, tokens: 0, calls: 0, failed: 0, byRole: [{ role: "dev", tokens: 9000, steps: 3 }, { role: "revisor", tokens: 2000, steps: 2 }, { role: "lider", tokens: 10, steps: 1 }] };
  assert.deepEqual(has(achievements(w, stats), "ahorrador", "revisor"), { id: "ahorrador", role: "revisor", rarity: "rara", n: 1000 });
  assert.equal(has(achievements(w, { ...stats, real: false }), "ahorrador", "revisor"), undefined, "con números inventados, no");
});

test("logros: una sesión limpia da «A la primera» y, terminada con tres estrellas, la legendaria del equipo", () => {
  const w = world();
  for (const id of ["T-1", "T-2"]) {
    ev(w, { type: "task", task: id, title: id, status: "pending", role: "dev" });
    ev(w, { type: "task", task: id, title: id, status: "done", role: "dev" });
  }
  let list = achievements(w, null);
  assert.deepEqual(has(list, "a-la-primera", "dev"), { id: "a-la-primera", role: "dev", rarity: "rara", n: 2 });
  assert.equal(has(list, "nivel-perfecto", null), undefined, "todavía no terminó");
  ev(w, { type: "run_status", status: "done", reason: "" });
  list = achievements(w, null);
  assert.deepEqual(list[0], { id: "nivel-perfecto", role: null, rarity: "legendaria", n: 2 });
});

test("logros: la demo reparte cartas a varios agentes", () => {
  const { run, events } = demoRun();
  const w = createWorld(run);
  for (const e of events) applyEvent(w, e, { instant: true });
  const list = achievements(w, null);
  assert.ok(list.length >= 5, `${list.length} logros`);
  assert.ok(new Set(list.map((a) => a.role)).size >= 4, "de varios agentes");
  assert.ok(has(list, "entrega", "publicador"));
});
