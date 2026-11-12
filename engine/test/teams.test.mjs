import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildTeam, defaultTeamName, installTeam, listTeams, loadTeam, removeTeam, setDefaultTeam } from "../src/team/build.mjs";
import { createEngine } from "../src/run/engine.mjs";
import { createBoard } from "../src/run/board.mjs";

const team = (name, roles) =>
  [
    `# Equipo ${name} — de prueba`,
    "version: 1",
    `name: ${name}`,
    "versioning: carpeta",
    "roles:",
    ...roles.flatMap(([id, extra]) => [`  ${id}:`, "    tool: claude-code", ...extra.map((l) => `    ${l}`)]),
    roles.length > 1 ? `flow:\n  - ${roles[0][0]} -> ${roles[1][0]}` : "",
    "",
  ].join("\n");

const BACKEND = team("backend", [
  ["lider", ["produces: [tasks]"]],
  ["dev", ["access: write", "consumes: [tasks]"]],
]);
const LEGALES = team("legales", [
  ["abogado", ["produces: [tasks]"]],
  ["dev", ["access: write", "consumes: [tasks]"]],
]);

test("varios equipos: se suman sin reemplazar, con nombres únicos; se elige el por defecto y se quitan los demás", () => {
  const root = mkdtempSync(join(tmpdir(), "osm-teams-"));
  try {
    assert.deepEqual(installTeam(root, BACKEND), { name: "backend", isDefault: true }, "el primero queda por defecto");
    assert.deepEqual(installTeam(root, LEGALES), { name: "legales", isDefault: false });
    assert.deepEqual(installTeam(root, LEGALES), { name: "legales-2", isDefault: false }, "nombre repetido: se numera");
    assert.match(readFileSync(join(root, ".opensoma", "equipos", "legales-2.yaml"), "utf8"), /^name: legales-2$/m);
    assert.deepEqual(listTeams(root).map((t) => [t.name, t.isDefault, t.roles]), [["backend", true, 2], ["legales", false, 2], ["legales-2", false, 2]]);
    assert.equal(listTeams(root)[1].description, "Equipo legales");

    // Los roles de un equipo que no es el por defecto llevan su nombre en el agente
    assert.equal(loadTeam(root).roles[1].agentKey, undefined);
    assert.equal(loadTeam(root, "legales").roles[0].agentKey, "team-legales-abogado");
    assert.equal(loadTeam(root, "backend").name, "backend", "el por defecto también por su nombre");

    // Agentes de todos los equipos, sin pisarse (los dos tienen un "dev")
    buildTeam(root, { installedTools: null });
    assert.ok(existsSync(join(root, ".claude", "agents", "team-dev.md")));
    assert.ok(existsSync(join(root, ".claude", "agents", "team-legales-dev.md")));
    assert.ok(existsSync(join(root, ".claude", "agents", "team-legales-abogado.md")));

    setDefaultTeam(root, "legales");
    assert.equal(defaultTeamName(root), "legales");
    assert.ok(existsSync(join(root, ".opensoma", "equipos", "backend.yaml")), "el que era por defecto queda como uno más");
    assert.ok(!existsSync(join(root, ".opensoma", "equipos", "legales.yaml")));
    removeTeam(root, "legales-2");
    buildTeam(root, { installedTools: null });
    assert.ok(!existsSync(join(root, ".claude", "agents", "team-legales-2-dev.md")), "los agentes del equipo quitado se borran");
    assert.ok(existsSync(join(root, ".claude", "agents", "team-backend-lider.md")));
    assert.deepEqual(listTeams(root).map((t) => t.name), ["legales", "backend"]);

    // El por defecto también se elimina: pasa a serlo otro; el último deja el proyecto sin equipo ni agentes
    assert.deepEqual(removeTeam(root, "legales").promoted, "backend");
    assert.equal(defaultTeamName(root), "backend");
    buildTeam(root, { installedTools: null });
    assert.ok(!existsSync(join(root, ".claude", "agents", "team-legales-abogado.md")));
    assert.ok(existsSync(join(root, ".claude", "agents", "team-dev.md")));
    const last = removeTeam(root, "backend");
    assert.equal(last.promoted, null);
    assert.ok(!existsSync(join(root, "team.yaml")));
    assert.ok(!existsSync(join(root, ".claude", "agents", "team-dev.md")), "sin equipo: se borran los agentes generados");
    assert.deepEqual(listTeams(root), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("una sesión trabaja con el equipo que se eligió (sus agentes, con su nombre) y lo sigue usando al retomarla", { timeout: 120_000 }, async () => {
  const root = mkdtempSync(join(tmpdir(), "osm-teams-"));
  writeFileSync(join(root, "README.md"), "# demo\n");
  try {
    installTeam(root, BACKEND);
    installTeam(root, LEGALES);
    const steps = [];
    const engine = createEngine(root, {
      runStep: async (step) => {
        const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
        steps.push([step.roleId, step.agent]);
        if (step.roleId === "abogado") createBoard(root).createTask({ title: "Demanda", description: "x", labels: [`run:${runId}`, "role:dev"] });
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      },
    });
    const state = await engine.start("Preparar la demanda", { id: "eq1", team: "legales" });
    assert.equal(state.status, "done", state.reason);
    assert.equal(state.team, "legales");
    assert.deepEqual(steps, [["abogado", "team-legales-abogado"], ["dev", "team-legales-dev"]], "los agentes de ese equipo");
    // Terminada, se puede volver a elegir por defecto: la sesión sigue apuntando a su equipo
    setDefaultTeam(root, "legales");
    assert.equal(loadTeam(root, state.team).name, "legales");
    assert.equal(loadTeam(root, "no-existe").name, "legales", "un nombre que no existe cae en el por defecto");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
