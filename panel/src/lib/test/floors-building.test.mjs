// El edificio de la pantalla Pisos (`lib/floors-building.ts`): qué muestra cada piso.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildingLevels } from "../floors-building.ts";

const project = (over = {}) => ({
  id: "p1",
  name: "turnos",
  shared: { id: "aaaa", repo: "github.com/empresa/turnos" },
  consumption: { tokens: 0, calls: 0, failed: 0, byTool: [] },
  sessions: { total: 1, active: 0, done: 1, withProblems: 0, teams: [], last: { roles: [{ id: "analista", tool: "codex" }, { id: "dev", tool: "claude-code" }] } },
  tasks: { done: 0, total: 0 },
  attention: [],
  current: [],
  lastAt: null,
  ...over,
});
const row = (pc, name, p, online = true) => ({ pc, name, online, openProject: null, error: null, project: p, outdated: false });
const roles = [{ id: "analista", tool: "codex" }, { id: "dev-backend", tool: "claude-code" }, { id: "tester", tool: "opencode" }];
const session = (over = {}) => ({ id: "20261114-ab12", title: "Backend de turnos", team: "desarrollo", status: "running", startedAt: "", tasksDone: 1, tasksTotal: 4, working: [{ role: "dev-backend", tool: "codex", task: "TASK-2", since: "" }], roles, ...over });
const tasks = [
  { id: "P-1", title: "Backend", status: "doing", claim: { floor: "PC-A" } },
  { id: "P-2", title: "Frontend", status: "doing", claim: { floor: "Oficina B" } },
  { id: "P-3", title: "Pruebas", status: "todo", claim: null },
];

test("cada piso muestra su sesión, su equipo con los que trabajan adelante, y la tarea del proyecto que tiene tomada", () => {
  const [mine, b] = buildingLevels([row(null, "Esta PC", project({ current: [session()] })), row("PCB", "Oficina B", project())], tasks, "PC-A");
  assert.deepEqual([mine.number, mine.mine, mine.state, mine.key], [1, true, "working", "esta"]);
  assert.deepEqual(mine.session, { id: "20261114-ab12", title: "Backend de turnos", team: "desarrollo", status: "running", tasksDone: 1, tasksTotal: 4 });
  assert.deepEqual(mine.robots, [
    { role: "dev-backend", tool: "codex", active: true, task: "TASK-2" },
    { role: "analista", tool: "codex", active: false, task: null },
    { role: "tester", tool: "opencode", active: false, task: null },
  ], "el que trabaja va adelante, con la herramienta con la que está trabajando");
  assert.deepEqual(mine.projectTask, { id: "P-1", title: "Backend" }, "esta PC figura en el tablero con su nombre, no como «Esta PC»");
  // Sin sesión: en reposo, con el equipo de su última sesión descansando
  assert.deepEqual([b.number, b.state, b.session, b.pc, b.project], [2, "idle", null, "PCB", "p1"]);
  assert.deepEqual(b.robots.map((r) => [r.role, r.active]), [["analista", false], ["dev", false]]);
  assert.deepEqual(b.projectTask, { id: "P-2", title: "Frontend" });
});

test("un piso que espera a una persona se marca; uno sin conexión queda apagado", () => {
  const waiting = project({ current: [session({ id: "r1", status: "running" }), session({ id: "r2", status: "waiting_approval", working: [], projectTask: { id: "P-9", title: "Otra" } })] });
  const asked = project({ current: [session({ id: "r3" })], attention: [{ kind: "consulta", run: "r3", title: "x", text: "y", at: "" }] });
  const [w, q, off] = buildingLevels([row(null, "Esta PC", waiting), row("PCB", "B", asked), row("PCC", "C", project({ current: [session()] }), false)], tasks, "PC-A");
  assert.deepEqual([w.state, w.session.id, w.moreSessions], ["waiting", "r2", 1], "de varias en curso, se muestra la que espera");
  assert.deepEqual(w.projectTask, { id: "P-9", title: "Otra" }, "la tarea de la sesión manda sobre la del tablero");
  assert.equal(q.state, "waiting", "una consulta pendiente de la sesión también es esperar a una persona");
  assert.equal(off.state, "offline");
});

test("una PC con un opensoma anterior (sin equipo, y los que trabajan solo con su nombre) muestra al menos a esos", () => {
  const old = project({ sessions: { total: 1, active: 1, done: 0, withProblems: 0, teams: [] }, current: [session({ roles: undefined, working: ["dev-backend", "tester"] })] });
  const [l] = buildingLevels([row("PCB", "B", old)]);
  assert.deepEqual(l.robots, [
    { role: "dev-backend", tool: null, active: true, task: null },
    { role: "tester", tool: null, active: true, task: null },
  ]);
  assert.equal(l.projectTask, null);
});

test("un equipo grande se corta y dice cuántos quedaron afuera", () => {
  const many = Array.from({ length: 14 }, (_, i) => ({ id: `rol-${i}`, tool: "codex" }));
  const [l] = buildingLevels([row(null, "Esta PC", project({ current: [session({ roles: many, working: [{ role: "rol-13", tool: "codex", task: null, since: "" }] })] }))]);
  assert.deepEqual([l.robots.length, l.moreRobots, l.robots[0].role], [10, 4, "rol-13"]);
});
