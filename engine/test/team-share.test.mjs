import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { parse as parseYaml } from "yaml";
import { exportTeam, importTeam, readBundle } from "../src/team/share.mjs";
import { parseTeamYaml } from "../src/team/spec.mjs";

const TEAM = `
version: 1
name: backend-java
mcp:
  github:
    command: npx
    args: ["-y", "@modelcontextprotocol/server-github"]
    env:
      GITHUB_TOKEN: ghp_estoEsUnSecretoDeVerdad
  notion:
    url: https://mcp.notion.com/mcp
    auth: oauth
roles:
  tech-lead:
    tool: claude-code
    base: tech-lead
    produces: [tasks]
    mcp: [notion]
  dev-backend:
    tool: opencode
    base: feature-executor
    description: Servicios Java
    replicas: 2
    skills: [mi-skill]
    consumes: [tasks]
    produces: [code]
    mcp: [github]
flow:
  - tech-lead -> dev-backend
`;

function put(root, rel, content) {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), content);
}

test("exportar e importar un equipo con sus skills y rules, sin secretos", () => {
  const a = mkdtempSync(join(tmpdir(), "osm-share-a-"));
  const b = mkdtempSync(join(tmpdir(), "osm-share-b-"));
  try {
    put(a, "team.yaml", TEAM);
    put(a, ".opensoma/library/skills/mi-skill/SKILL.md", "# mi skill\n");
    put(a, ".opensoma/library/skills/mi-skill/references/guia.md", "guía\n");
    put(a, ".opensoma/library/skills/java-spring/SKILL.md", "# spring\n");
    put(a, ".opensoma/library/rules/java-style.md", "usar records\n");
    // Lo que el pack de Java le asignó al agente base feature-executor
    put(a, ".opensoma/library/training-bindings.json", JSON.stringify({ active: { "feature-executor": { pack: "java", skills: ["java-spring"], rules: ["java-style.md"] } } }));

    const { bundle, warnings } = exportTeam(a);
    assert.equal(bundle.name, "backend-java");

    // Ningún secreto viaja
    const text = JSON.stringify(bundle);
    assert.equal(text.includes("ghp_estoEsUnSecretoDeVerdad"), false);
    assert.ok(warnings.some((w) => w.includes("GITHUB_TOKEN")));

    // Lo heredado del pack queda asignado directo al rol, con sus archivos
    const dev = parseYaml(bundle.team).roles["dev-backend"];
    assert.deepEqual(dev.skills.sort(), ["java-spring", "mi-skill"]);
    assert.deepEqual(dev.rules, ["java-style.md"]);
    assert.equal(dev.inherit, false);
    assert.equal(bundle.skills["mi-skill"]["references/guia.md"], "guía\n");
    assert.equal(bundle.rules["java-style.md"], "usar records\n");

    // En la otra PC: la rule ya existe distinta → se deja la del usuario
    put(b, ".opensoma/library/rules/java-style.md", "mi versión\n");
    put(b, "team.yaml", "version: 1\nname: viejo\nroles:\n  dev:\n    tool: claude-code\n");
    const r = importTeam(b, JSON.stringify(bundle));
    assert.deepEqual(r.roles, ["tech-lead", "dev-backend"]);
    assert.ok(r.backup && existsSync(join(b, r.backup)), "guarda el equipo anterior");
    assert.equal(readFileSync(join(b, ".opensoma/library/skills/java-spring/SKILL.md"), "utf8"), "# spring\n");
    assert.equal(readFileSync(join(b, ".opensoma/library/skills/mi-skill/references/guia.md"), "utf8"), "guía\n");
    assert.equal(readFileSync(join(b, ".opensoma/library/rules/java-style.md"), "utf8"), "mi versión\n");
    assert.deepEqual(r.kept, [".opensoma/library/rules/java-style.md"]);
    assert.ok(r.warnings.some((w) => w.includes("GITHUB_TOKEN")));
    assert.ok(r.warnings.some((w) => w.includes("Conectá notion")));
    const imported = parseTeamYaml(readFileSync(join(b, "team.yaml"), "utf8"));
    assert.equal(imported.roles.find((x) => x.id === "dev-backend").replicas, 2);

    // Con reemplazar, usa la del equipo
    importTeam(b, bundle, { overwrite: true });
    assert.equal(readFileSync(join(b, ".opensoma/library/rules/java-style.md"), "utf8"), "usar records\n");
  } finally {
    rmSync(a, { recursive: true, force: true });
    rmSync(b, { recursive: true, force: true });
  }
});

test("solo el equipo: sin skills ni rules", () => {
  const a = mkdtempSync(join(tmpdir(), "osm-share-c-"));
  try {
    put(a, "team.yaml", TEAM);
    const { bundle } = exportTeam(a, { withAssets: false });
    assert.deepEqual(bundle.skills, {});
    assert.deepEqual(parseYaml(bundle.team).roles["dev-backend"].skills, ["mi-skill"]);
  } finally {
    rmSync(a, { recursive: true, force: true });
  }
});

test("un archivo malicioso no puede escribir fuera del proyecto", () => {
  const b = mkdtempSync(join(tmpdir(), "osm-share-d-"));
  try {
    const evil = { format: "opensoma-team", version: 1, team: TEAM, skills: { "ok-skill": { "../../../../../fuera.md": "x" } } };
    assert.throws(() => importTeam(b, evil), /Ruta inválida/);
    assert.throws(() => importTeam(b, { ...evil, skills: { "../x": { "SKILL.md": "x" } } }), /skill inválido/);
    assert.throws(() => readBundle("{no json"), /no es un equipo/);
    assert.throws(() => readBundle({ format: "otro" }), /no es un equipo/);
    assert.equal(readdirSync(b).length, 0, "no escribió nada");
  } finally {
    rmSync(b, { recursive: true, force: true });
  }
});
