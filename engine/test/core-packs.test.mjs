import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { ensureCorePacks, coreTeamYaml, corePacks } from "../src/lib/core-packs.mjs";
import { runInit } from "../src/runner/init.mjs";
import { listTeams, loadTeam, installPackTeamIfMissing, defaultTeamName } from "../src/team/build.mjs";
import { planTeam } from "../src/run/engine.mjs";
import { saveConnections } from "../src/lib/connections.mjs";

// El equipo scrum viene con opensoma: está en cada proyecto y se pone al día solo.

async function project() {
  const root = mkdtempSync(join(tmpdir(), "osm-core-"));
  const home = mkdtempSync(join(tmpdir(), "osm-core-home-"));
  process.env.OPENSOMA_HOME = home;
  spawnSync("git", ["init", "-q"], { cwd: root, windowsHide: true });
  const cwd = process.cwd();
  const log = console.log;
  console.log = () => {};
  try {
    process.chdir(root);
    await runInit({});
  } finally {
    process.chdir(cwd);
    console.log = log;
  }
  return { root, cleanup: () => (delete process.env.OPENSOMA_HOME, rmSync(root, { recursive: true, force: true }), rmSync(home, { recursive: true, force: true })) };
}

test("opensoma trae el equipo scrum: PACK.json, equipo, y cada agente con sus skills y reglas", () => {
  const packs = corePacks();
  assert.deepEqual(packs.map((p) => p.name), ["scrum"]);
  const root = packs[0].root;
  const bindings = JSON.parse(readFileSync(join(root, "agent-bindings.json"), "utf8")).bindings;
  for (const [agent, b] of Object.entries(bindings)) {
    assert.ok(existsSync(join(root, ".opensoma", "agents", `${agent}.md`)), agent);
    for (const s of b.skills) assert.ok(existsSync(join(root, ".opensoma", "skills", s, "SKILL.md")), `${agent}: skill ${s}`);
    for (const r of b.rules) assert.ok(existsSync(join(root, ".opensoma", "rules", r)), `${agent}: regla ${r}`);
  }
});

test("un proyecto recién preparado ya tiene el equipo scrum, con su recorrido de vuelta, y no se reescribe si no cambió nada", async () => {
  const { root, cleanup } = await project();
  try {
    assert.deepEqual(listTeams(root).map((t) => t.name), ["scrum"]);
    const team = loadTeam(root, "scrum");
    assert.deepEqual(planTeam(team).runLevel, ["product-owner", "analista", "scrum-master"]);
    assert.ok(team.flow.some((e) => e.from === "scrum-master" && e.to === "product-owner" && e.when === "changes_requested"));
    assert.ok(existsSync(join(root, ".opensoma", "library", "packs", "scrum", "skills")));
    assert.deepEqual(ensureCorePacks(root), [], "al día: no hace nada");
  } finally {
    cleanup();
  }
});

test("un equipo scrum guardado mal (sin el camino de vuelta, con las instrucciones pegadas) se arregla solo y conserva la herramienta de cada rol", async () => {
  const { root, cleanup } = await project();
  try {
    const file = join(root, "team.yaml");
    const saved = parseYaml(readFileSync(file, "utf8"));
    saved.flow = ["product-owner -> analista", "analista -> scrum-master"];
    saved.roles.analista.tool = "cursor";
    saved.roles.analista.model = "auto";
    saved.roles.analista.prompt = "instrucciones viejas pegadas";
    saved.limits = { max_steps: 14, max_cost_usd: 25 };
    const { stringify } = await import("yaml");
    writeFileSync(file, stringify(saved));
    const changed = ensureCorePacks(root);
    assert.deepEqual(changed.map((c) => [c.team, c.action]), [["scrum", "updated"]]);
    const team = loadTeam(root, "scrum");
    assert.ok(team.flow.some((e) => e.from === "scrum-master" && e.when === "changes_requested"), "vuelve el camino de vuelta");
    const analista = team.roles.find((r) => r.id === "analista");
    assert.equal(analista.tool, "cursor");
    assert.equal(analista.model, "auto");
    assert.doesNotMatch(readFileSync(file, "utf8"), /instrucciones viejas/);
    // Los límites del equipo son los de opensoma (el tope viejo de 14 pasos no vuelve); el tope de costo es de la PC
    assert.equal(team.limits.maxSteps, 30);
    assert.equal(team.limits.stepMinutes, 45);
    assert.equal(team.limits.maxCostUsd, 25);
  } finally {
    cleanup();
  }
});

test("las fuentes del proyecto (conexiones remotas) les llegan a los tres roles sin que nadie los tilde", async () => {
  const { root, cleanup } = await project();
  try {
    saveConnections(root, { notion: { url: "https://mcp.notion.com/mcp", auth: "oauth" }, context7: { command: "npx", args: ["-y", "x"] } });
    assert.equal(ensureCorePacks(root).length, 1);
    const team = loadTeam(root, "scrum");
    for (const r of team.roles) assert.deepEqual(r.mcp, ["notion"], r.id);
    assert.deepEqual(ensureCorePacks(root), []);
  } finally {
    cleanup();
  }
});

test("con solo el equipo de opensoma, el equipo del primer pack que se importa queda por defecto y scrum sigue instalado", async () => {
  const { root, cleanup } = await project();
  try {
    const dir = join(root, ".opensoma", "library", "teams");
    writeFileSync(join(dir, "dev.yaml"), "version: 1\nname: dev\nroles:\n  dev:\n    tool: claude-code\n    stage: task\n    access: write\n    produces: [code]\n");
    assert.equal(installPackTeamIfMissing(root, ["dev"]), "dev");
    assert.equal(defaultTeamName(root), "dev");
    assert.deepEqual(listTeams(root).map((t) => t.name).sort(), ["dev", "scrum"]);
    assert.deepEqual(ensureCorePacks(root), [], "scrum, ya como uno más, sigue al día");
  } finally {
    cleanup();
  }
});

test("coreTeamYaml: el respaldo no repite la herramienta del rol", () => {
  const pack = "# Equipo\nversion: 1\nname: x\nroles:\n  a:\n    tool: codex\n    fallback: [claude-code, cursor]\n    stage: plan\n";
  const out = parseYaml(coreTeamYaml(pack, { roles: { a: { tool: "cursor" } } }));
  assert.equal(out.roles.a.tool, "cursor");
  assert.deepEqual(out.roles.a.fallback, ["claude-code"]);
});

test("importar un archivo viejo del pack scrum no pisa el que trae opensoma", async () => {
  const { root, cleanup } = await project();
  const { installPackDir } = await import("../src/lib/pack-install.mjs");
  const { cpSync } = await import("node:fs");
  const old = mkdtempSync(join(tmpdir(), "osm-core-old-"));
  try {
    cpSync(corePacks()[0].root, join(old, "scrum"), { recursive: true });
    writeFileSync(join(old, "scrum", ".opensoma", "rules", "scrum-core.md"), "# viejo\n");
    const said = [];
    installPackDir(root, join(old, "scrum"), { log: (l) => said.push(l) });
    assert.match(said.join("\n"), /ya viene con opensoma/);
    assert.doesNotMatch(readFileSync(join(root, ".opensoma", "library", "packs", "scrum", "rules", "scrum-core.md"), "utf8"), /^# viejo/);
  } finally {
    cleanup();
    rmSync(old, { recursive: true, force: true });
  }
});
