import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { deleteTemplate, detectPlaceholders, listTemplates, readTemplate, saveTemplate, templatesForRole } from "../src/lib/templates.mjs";
import { buildTeam } from "../src/team/build.mjs";
import { exportTeam, importTeam } from "../src/team/share.mjs";

const PACK = resolve(import.meta.dirname, "fixtures", "dev-content");
const LIB = ".opensoma/library";

function project(team) {
  const dir = mkdtempSync(join(tmpdir(), "osm-tpl-"));
  cpSync(join(PACK, ".opencode"), join(dir, LIB), { recursive: true });
  if (team) writeFileSync(join(dir, "team.yaml"), team);
  return dir;
}

test("plantillas: guardar, leer, listar, detectar placeholders y borrar", () => {
  const dir = project();
  try {
    const content = "```dockerfile\nFROM ghcr.io/graalvm/native-image:java{{JAVA_VERSION}}\nEXPOSE {{ PORT }}\n```";
    assert.deepEqual(detectPlaceholders(content), ["JAVA_VERSION", "PORT"]);
    saveTemplate(dir, { id: "Dockerfile.native", name: "Dockerfile Native", type: "docker", description: "GraalVM", placeholders: ["JAVA_VERSION", "PORT"], agents: ["devops-engineer"], content });
    const t = readTemplate(dir, "Dockerfile.native");
    assert.equal(t.name, "Dockerfile Native");
    assert.deepEqual(t.agents, ["devops-engineer"]);
    assert.match(t.content, /native-image:java\{\{JAVA_VERSION\}\}/);
    assert.deepEqual(listTemplates(dir).map((x) => x.id), ["Dockerfile.native"]);
    assert.throws(() => saveTemplate(dir, { id: "../fuera", content: "x" }), /inválido/);
    deleteTemplate(dir, "Dockerfile.native");
    assert.deepEqual(listTemplates(dir), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("plantillas: un rol recibe las suyas, las de su agente base y las que usan sus skills", () => {
  const all = [
    { id: "pom.xml", skills: ["backend-java-scaffold"], agents: [], placeholders: [] },
    { id: "Dockerfile", skills: [], agents: ["devops-engineer"], placeholders: [] },
    { id: "otra", skills: [], agents: [], placeholders: [] },
    { id: "del-pack", skills: [], agents: [], placeholders: [] },
  ];
  const ids = (r) => r.map((t) => t.id);
  assert.deepEqual(ids(templatesForRole(all, { base: "feature-executor", skills: ["backend-java-scaffold"] })), ["pom.xml"]);
  assert.deepEqual(ids(templatesForRole(all, { base: "devops-engineer", skills: [] })), ["Dockerfile"]);
  assert.deepEqual(ids(templatesForRole(all, { base: "x", skills: [], own: ["otra"], fromBinding: ["del-pack"] })), ["otra", "del-pack"]);
});

test("plantillas: aparecen en las instrucciones del agente (con ruta y placeholders) y viajan al exportar el equipo", () => {
  const team = "version: 1\nname: demo\nfailover: off\nroles:\n  devops:\n    tool: claude-code\n    base: devops-engineer\n    access: write\n  dev:\n    tool: claude-code\n    templates: [falta]\n";
  const dir = project(team);
  const other = project();
  try {
    saveTemplate(dir, { id: "Dockerfile.native", name: "Dockerfile Native", description: "Dockerfile GraalVM", placeholders: ["JAVA_VERSION"], agents: ["devops-engineer"], content: "FROM x" });
    const r = buildTeam(dir, { frameworkPackRoot: PACK });
    const devops = readFileSync(join(dir, ".claude/agents/team-devops.md"), "utf8");
    assert.match(devops, /## Plantillas[\s\S]*`Dockerfile\.native` — Dockerfile GraalVM · placeholders: `JAVA_VERSION` → `\.opensoma\/library\/templates\/Dockerfile\.native\.md`/);
    assert.doesNotMatch(readFileSync(join(dir, ".claude/agents/team-dev.md"), "utf8"), /## Plantillas/);
    assert.ok(r.warnings.some((w) => /no existe la plantilla .*falta\.md/.test(w)), "avisa si un rol pide una plantilla que no existe");

    const { bundle } = exportTeam(dir, { withAssets: true, frameworkPackRoot: PACK });
    assert.match(bundle.templates["Dockerfile.native"], /FROM x/);
    importTeam(other, bundle);
    assert.ok(existsSync(join(other, LIB, "templates/Dockerfile.native.md")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(other, { recursive: true, force: true });
  }
});
