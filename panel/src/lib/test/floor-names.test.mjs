// Cómo se nombra una PC en las pantallas (`lib/floor-names.ts`): por su equipo por defecto, para leer, y su nombre de red.
import { test } from "node:test";
import assert from "node:assert/strict";
import { floorLabel, floorTeam, rememberFloorTeams, teamTitle } from "../floor-names.ts";
import { floorsOfProject } from "../floors-project.ts";

test("una PC se nombra por su equipo por defecto, legible, con su nombre de red entre paréntesis", () => {
  assert.equal(teamTitle("backend-java"), "Backend Java");
  assert.equal(teamTitle("qa_e2e"), "Qa E2e");
  assert.equal(floorLabel("DESKTOP-A"), "DESKTOP-A", "sin equipo conocido, su nombre solo");
  rememberFloorTeams([
    { name: "DESKTOP-A", team: "backend-java" },
    { name: "thinkpad", team: null },
    { name: null, team: "release" },
  ]);
  assert.equal(floorLabel("DESKTOP-A"), "Backend Java (DESKTOP-A)");
  assert.equal(floorTeam("DESKTOP-A"), "Backend Java");
  assert.equal(floorLabel("thinkpad"), "thinkpad");
  assert.equal(floorLabel(null), "");
  // Cambió su equipo por defecto, o dejó de tenerlo
  rememberFloorTeams([{ name: "DESKTOP-A", team: "release" }]);
  assert.equal(floorLabel("DESKTOP-A"), "Release (DESKTOP-A)");
  rememberFloorTeams([{ name: "DESKTOP-A", team: null }]);
  assert.equal(floorLabel("DESKTOP-A"), "DESKTOP-A");
});

test("el equipo de cada piso: el de este proyecto en esa PC; si no lo tiene, el de su proyecto abierto", () => {
  const overview = (over = {}) => ({ name: "turnos", shared: { id: "s1", repo: "r" }, current: [], attention: [], consumption: { tokens: 0, calls: 0, failed: 0, byTool: [] }, sessions: { total: 0, active: 0 }, tasks: { done: 0, total: 0 }, ...over });
  const s = floorsOfProject("s1", [
    { pc: null, name: "Esta PC", online: true, openProject: null, items: [overview({ defaultTeam: "backend-java" })] },
    { pc: "a", name: "DESKTOP-A", online: true, openProject: "turnos", openTeam: "release", items: [overview({ defaultTeam: "qa-e2e" })] },
    { pc: "b", name: "thinkpad", online: true, openProject: "otro", openTeam: "seguridad", items: [] },
  ]);
  assert.deepEqual(
    [...s.withProject, ...s.others].map((r) => [r.name, r.team]),
    [
      ["Esta PC", "backend-java"],
      ["DESKTOP-A", "qa-e2e"],
      ["thinkpad", "seguridad"],
    ],
  );
});
