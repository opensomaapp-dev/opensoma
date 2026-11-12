import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { roleCards, skillCard } from "../src/team/cards.mjs";

const TEAM = `version: 1
name: cartas
versioning: carpeta
failover: off
mcp:
  notion:
    url: https://mcp.notion.com/mcp
  archivos:
    command: npx
    args: ["-y", "servidor"]
roles:
  dev:
    tool: claude-code
    model: sonnet
    stage: task
    access: write
    description: Escribe el código.
    skills: [revisar]
    mcp: [notion, archivos]
    fallback: [codex]
  tester:
    tool: codex
    stage: task
    access: read-only
`;

test("cartas: cada rol con su arma y respaldo, sus poderes (skills con nombre y descripción) y sus objetos (integraciones)", () => {
  const root = mkdtempSync(join(tmpdir(), "osm-cartas-"));
  try {
    writeFileSync(join(root, "team.yaml"), TEAM);
    const skill = join(root, ".opensoma", "library", "skills", "revisar");
    mkdirSync(skill, { recursive: true });
    writeFileSync(join(skill, "SKILL.md"), "---\nname: Revisión de código\ndescription: >\n  Revisa los cambios antes de entregar\n  y marca lo que falta.\n---\n\n# Revisar\n\nPasos…\n");
    mkdirSync(join(root, ".opensoma", "runs", "r1"), { recursive: true });
    writeFileSync(join(root, ".opensoma", "runs", "r1", "state.json"), JSON.stringify({ id: "r1", status: "done", order: "x" }));

    const { team, roles } = roleCards(root, "r1");
    assert.equal(team, "cartas");
    assert.deepEqual(Object.keys(roles), ["dev", "tester"]);
    const dev = roles.dev;
    assert.equal(dev.tool, "claude-code");
    assert.equal(dev.model, "sonnet");
    assert.deepEqual(dev.fallback, ["codex"]);
    assert.equal(dev.access, "write");
    assert.equal(dev.description, "Escribe el código.");
    assert.deepEqual(dev.skills, [{ id: "revisar", name: "Revisión de código", description: "Revisa los cambios antes de entregar y marca lo que falta." }]);
    // La del catálogo trae su nombre y para qué sirve; la hecha a mano, su id
    assert.deepEqual(dev.mcp.map((m) => [m.id, m.title, m.remote]), [
      ["notion", "Notion", true],
      ["archivos", "archivos", false],
    ]);
    assert.ok(dev.mcp[0].description.length > 10);
    assert.equal(dev.mcp[1].description, "");
    // Sin skills ni integraciones, y sin respaldo (failover: off)
    assert.deepEqual(roles.tester.skills, []);
    assert.deepEqual(roles.tester.mcp, []);
    assert.deepEqual(roles.tester.fallback, []);
    assert.throws(() => roleCards(root, "no-existe"), /No existe/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("cartas: una skill sin cabecera usa su id y su primer párrafo; una descripción larga se corta", () => {
  assert.deepEqual(skillCard("x", "# Título\n\nHace una cosa\nútil.\n\nOtro párrafo."), { name: "x", description: "Hace una cosa útil." });
  assert.deepEqual(skillCard("x", null), { name: "x", description: "" });
  assert.deepEqual(skillCard("x", '---\nname: "Con comillas"\ndescription: Una línea\nlicense: MIT\n---\n'), { name: "Con comillas", description: "Una línea" });
  const largo = skillCard("x", `---\ndescription: ${"a".repeat(400)}\n---\n`).description;
  assert.equal(largo.length, 238);
  assert.ok(largo.endsWith("…"));
});
