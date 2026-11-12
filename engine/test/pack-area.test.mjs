import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { applyTrainingBindings, bindingFor, packArea } from "../src/lib/pack-merge.mjs";
import { installPackTeamIfMissing, listPackTeams, packTeamIds, projectContext } from "../src/team/build.mjs";
import { resolveRole } from "../src/team/adapters.mjs";
import { parseTeamYaml } from "../src/team/spec.mjs";

const JAVA = { "feature-executor": { skills: ["java-feature"], rules: ["stack.md"] }, "code-reviewer": { skills: ["java-review"], rules: [] } };
const REACT = { "feature-executor": { skills: ["react-feature"], rules: ["ui.md"] }, "code-reviewer": { skills: ["react-review"], rules: [] } };

test("packs por especialidad: conviven y cada dev recibe los suyos", () => {
  let doc = applyTrainingBindings(null, { packName: "java", bindings: JAVA, source: "java.rar", area: "backend" });
  doc = applyTrainingBindings(doc, { packName: "react", bindings: REACT, source: "react.zip", area: "frontend" });

  assert.deepEqual(bindingFor(doc, "feature-executor", "backend").skills, ["java-feature"]);
  assert.deepEqual(bindingFor(doc, "feature-executor", "frontend").skills, ["react-feature"]);
  // Un rol compartido (sin especialidad) recibe los dos: el reviewer revisa back y front
  assert.deepEqual(bindingFor(doc, "code-reviewer", null).skills, ["java-review", "react-review"]);
  assert.equal(bindingFor(doc, "code-reviewer", null).pack, "java + react");
  // Especialidad sin pack: nada
  assert.equal(bindingFor(doc, "feature-executor", "mobile"), null);
});

test("un pack sin especialidad llega a todos (compatibilidad)", () => {
  const doc = applyTrainingBindings(null, { packName: "java", bindings: JAVA, source: "java.rar" });
  assert.deepEqual(bindingFor(doc, "feature-executor", "frontend").skills, ["java-feature"]);
  // Instalaciones viejas solo con `active`
  assert.deepEqual(bindingFor({ active: { planner: { pack: "x", skills: ["a"], rules: [] } } }, "planner", "backend").skills, ["a"]);
});

test("packArea lee la especialidad de agent-bindings.json o PACK.json", () => {
  assert.equal(packArea({ area: "Backend" }), "backend");
  assert.equal(packArea({}, { area: "frontend" }), "frontend");
  assert.equal(packArea({ area: "../x" }), null);
  assert.equal(packArea({}), null);
});

test("el pack trae su equipo: se instala si no hay uno y cada rol hereda según su especialidad", () => {
  const root = mkdtempSync(join(tmpdir(), "osm-area-"));
  const put = (rel, text) => {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  };
  try {
    for (const s of ["java-feature", "react-feature"]) put(`.opencode/skills/${s}/SKILL.md`, `# ${s}\n`);
    put(".opencode/rules/stack.md", "java 21\n");
    put(".opencode/rules/ui.md", "react\n");
    let doc = applyTrainingBindings(null, { packName: "java", bindings: JAVA, source: "java.rar", area: "backend" });
    doc = applyTrainingBindings(doc, { packName: "react", bindings: REACT, source: "react.zip", area: "frontend" });
    put(".opencode/training-bindings.json", JSON.stringify(doc));
    put(
      ".opencode/teams/backend-java.yaml",
      "version: 1\nname: backend-java\nroles:\n  tech-lead:\n    tool: claude-code\n    produces: [tasks]\n  dev-backend:\n    tool: claude-code\n    base: feature-executor\n    area: backend\n    consumes: [tasks]\n  dev-frontend:\n    tool: cursor\n    base: feature-executor\n    area: frontend\n    consumes: [tasks]\nflow:\n  - tech-lead -> dev-backend\n  - tech-lead -> dev-frontend\n",
    );

    assert.deepEqual(packTeamIds(join(root, ".opencode")), ["backend-java"]);
    assert.equal(listPackTeams(root)[0].name, "backend-java");
    assert.equal(installPackTeamIfMissing(root, ["backend-java"]), "backend-java");
    assert.ok(existsSync(join(root, "team.yaml")));
    // Si ya hay equipo, no se toca
    assert.equal(installPackTeamIfMissing(root, ["backend-java"]), null);

    const team = parseTeamYaml(readFileSync(join(root, "team.yaml"), "utf8"));
    const ctx = projectContext(root, null);
    const back = resolveRole(team.roles.find((r) => r.id === "dev-backend"), ctx);
    const front = resolveRole(team.roles.find((r) => r.id === "dev-frontend"), ctx);
    assert.deepEqual(back.skills, ["java-feature"]);
    assert.deepEqual(back.rules.map((r) => r.name), ["stack.md"]);
    assert.deepEqual(front.skills, ["react-feature"], "el pack de Java no le llega al dev de frontend");
    assert.deepEqual(front.rules.map((r) => r.name), ["ui.md"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("area inválida en team.yaml se rechaza", () => {
  assert.throws(() => parseTeamYaml("version: 1\nname: x\nroles:\n  dev:\n    tool: claude-code\n    area: Back End\n"), /area/);
});

test("equipos de un pack: el orden del PACK.json manda (el primero es el que se instala); si no, por nombre", async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { packTeamIds } = await import("../src/team/build.mjs");
  const root = mkdtempSync(join(tmpdir(), "osm-teams-"));
  mkdirSync(join(root, ".opencode", "teams"), { recursive: true });
  for (const t of ["backend-java-local", "backend-java"]) writeFileSync(join(root, ".opencode", "teams", `${t}.yaml`), "x");
  assert.deepEqual(packTeamIds(join(root, ".opencode")), ["backend-java", "backend-java-local"], "sin la extensión, backend-java va primero");
  writeFileSync(join(root, "PACK.json"), JSON.stringify({ teams: ["backend-java-local", "backend-java"] }));
  assert.deepEqual(packTeamIds(join(root, ".opencode")), ["backend-java-local", "backend-java"]);
  rmSync(root, { recursive: true, force: true });
});
