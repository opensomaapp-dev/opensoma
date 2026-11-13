// Juntar un mismo proyecto en todas las PCs de la cuenta (`lib/floors-project.ts`, la pantalla «Pisos»).
import { test } from "node:test";
import assert from "node:assert/strict";
import { floorsOfProject } from "../floors-project.ts";

const project = (over = {}) => ({
  id: "local-1",
  name: "app",
  shared: { id: "aaaa", repo: "github.com/empresa/app" },
  consumption: { tokens: 1000, calls: 4, failed: 0, byTool: [{ tool: "claude-code", tokens: 700, calls: 3 }, { tool: "codex", tokens: 300, calls: 1 }] },
  sessions: { total: 2, active: 0, done: 2, withProblems: 0, teams: ["backend"] },
  tasks: { done: 5, total: 5 },
  attention: [],
  current: [],
  lastAt: "2026-11-13T12:00:00.000Z",
  ...over,
});
const running = (status = "running") => ({ id: "20261113-ab12", title: "Alta de clientes", team: "backend", status, startedAt: "2026-11-13T12:00:00.000Z", tasksDone: 1, tasksTotal: 4, working: ["dev-backend"] });
const mine = { pc: null, name: "Esta PC", online: true, openProject: null, items: [project()] };

test("de cada PC se toma su copia de este proyecto (por la identidad compartida) y se suma todo", () => {
  const s = floorsOfProject("aaaa", [
    mine,
    {
      pc: "PCB1",
      name: "Oficina B",
      online: true,
      openProject: "otra-cosa",
      items: [
        project({ id: "b-otro", shared: { id: "zzzz", repo: "github.com/empresa/otro" }, consumption: { tokens: 9999, calls: 9, failed: 0, byTool: [] } }),
        project({ id: "b-app", current: [running("waiting_approval")], attention: [{ kind: "aprobacion", run: "20261113-ab12", title: "Alta", text: "Espera", at: "2026-11-13T12:00:00.000Z" }], tasks: { done: 1, total: 4 }, consumption: { tokens: 500, calls: 2, failed: 0, byTool: [{ tool: "codex", tokens: 500, calls: 2 }] } }),
      ],
    },
    { pc: "PCC1", name: "Oficina C", online: true, openProject: "contabilidad", items: [project({ shared: { id: "zzzz", repo: "x" } })] },
    { pc: "PCD1", name: "Oficina D", online: false, openProject: null, items: null },
  ]);
  assert.deepEqual(s.withProject.map((r) => r.name), ["Esta PC", "Oficina B"], "esta PC primero");
  assert.equal(s.withProject[1].project.id, "b-app", "su copia de este proyecto, no el otro");
  assert.deepEqual(s.others.map((r) => r.name), ["Oficina C", "Oficina D"], "las que no lo tienen: primero las conectadas");
  assert.deepEqual(s.totals, { floors: 2, working: 1, activeSessions: 1, waitingApproval: 1, attention: 1, tokens: 1500, tasksDone: 6, tasksTotal: 9 });
  assert.deepEqual(s.byTool, [{ tool: "codex", tokens: 800, calls: 3 }, { tool: "claude-code", tokens: 700, calls: 3 }], "el consumo por herramienta, sumado y ordenado");
});

test("entre las PCs con el proyecto, después de esta van las que están trabajando", () => {
  const s = floorsOfProject("aaaa", [
    { pc: "PCZ1", name: "Zeta", online: true, openProject: null, items: [project()] },
    { pc: "PCA1", name: "Alfa", online: true, openProject: null, items: [project({ current: [running()] })] },
    mine,
  ]);
  assert.deepEqual(s.withProject.map((r) => r.name), ["Esta PC", "Alfa", "Zeta"]);
});

test("un proyecto sin repositorio remoto solo muestra esta PC", () => {
  const s = floorsOfProject(null, [{ ...mine, items: [project({ shared: null })] }, { pc: "PCB1", name: "Oficina B", online: true, openProject: "app", items: [project({ shared: null })] }]);
  assert.deepEqual(s.withProject.map((r) => r.name), ["Esta PC"]);
  assert.deepEqual(s.others.map((r) => r.name), ["Oficina B"]);
});

test("una PC con un opensoma anterior (no informa la identidad) se avisa como desactualizada", () => {
  const viejo = project();
  delete viejo.shared;
  const s = floorsOfProject("aaaa", [mine, { pc: "PCV1", name: "Vieja", online: true, openProject: "app", items: [viejo] }, { pc: "PCN1", name: "Nueva sin él", online: true, openProject: null, items: [project({ shared: null })] }]);
  const by = Object.fromEntries(s.others.map((r) => [r.name, r.outdated]));
  assert.deepEqual(by, { Vieja: true, "Nueva sin él": false });
});

test("una PC que no se pudo leer queda con su error y no rompe la suma", () => {
  const s = floorsOfProject("aaaa", [mine, { pc: "PCE1", name: "Con error", online: true, openProject: null, items: null, error: "No se pudo vincular" }]);
  assert.equal(s.others[0].error, "No se pudo vincular");
  assert.equal(s.totals.floors, 1);
  // Sin el resumen de esta PC (todavía cargando o falló) tampoco se rompe
  const vacio = floorsOfProject("aaaa", [{ ...mine, items: null }]);
  assert.deepEqual([vacio.withProject.length, vacio.others.length, vacio.totals.tokens], [0, 1, 0]);
});
