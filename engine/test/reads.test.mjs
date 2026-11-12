// Lecturas de archivos de los agentes (para ver cuánto se relee): se sacan de la actividad de cada sesión
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { classifyActivity, normalizePath, readsOfRuns, summarizeReads } from "../src/run/reads.mjs";

test("classifyActivity: reconoce las lecturas de cada herramienta y de la consola", () => {
  const paths = (t) => classifyActivity(t).paths;
  assert.deepEqual(paths("read src/a.ts"), ["src/a.ts"]); // Cursor, OpenCode
  assert.deepEqual(paths("Read C:\\proy\\src\\a.ts"), ["C:\\proy\\src\\a.ts"]); // Claude Code
  assert.deepEqual(paths("Viewing file docs\\b.md"), ["docs\\b.md"]); // Copilot
  assert.deepEqual(paths("Reading prompt.md:1, SKILL.md:3"), ["prompt.md", "SKILL.md"]); // Kiro
  // Codex y las consolas: varios comandos, opciones con valor y listas con coma
  assert.deepEqual(paths("$ 'Get-Content -Encoding utf8 specs/a.md,specs/b.md; rg --files specs"), ["specs/a.md", "specs/b.md"]);
  assert.deepEqual(paths("shell cat apps/web/package.json | head -5"), ["apps/web/package.json"]);
  assert.deepEqual(paths("Running command Get-Content -Raw project.yaml; Get-Content -Raw AGENTS.md; gh auth status"), ["project.yaml", "AGENTS.md"]);
  assert.equal(classifyActivity("$ rg -n foo src").kind, "search");
  assert.equal(classifyActivity("grep TODO").kind, "search");
  assert.equal(classifyActivity("edita a.ts").kind, "edit");
  assert.equal(classifyActivity("$ npm test").kind, "other");
  assert.equal(normalizePath("C:\\Proy\\src\\a.ts", "C:/proy"), "src/a.ts");
});

test("summarizeReads: relecturas del proyecto (las instrucciones del rol aparte), por rol y los más leídos", () => {
  const root = mkdtempSync(join(tmpdir(), "soma-lecturas-"));
  try {
    mkdirSync(join(root, ".opensoma", "runs", "r1"), { recursive: true });
    writeFileSync(join(root, "spec.md"), "x".repeat(4000)); // ~1000 tokens por lectura
    const ev = (role, text) => JSON.stringify({ type: "activity", kind: "tool", role, step: 1, text });
    writeFileSync(
      join(root, ".opensoma", "runs", "r1", "events.jsonl"),
      [
        ev("dev", "read spec.md"),
        ev("dev", "read spec.md"),
        ev("revisor", "Read " + join(root, "spec.md")),
        ev("dev", "read .cursor/agents/team-dev.md"),
        ev("dev", "read src/a.ts"),
        ev("revisor", "grep foo"),
        JSON.stringify({ type: "activity", kind: "text", role: "dev", text: "read esto no es una herramienta" }),
      ].join("\n"),
    );
    const s = summarizeReads(readsOfRuns(root, ["r1"]), root);
    assert.equal(s.reads, 4);
    assert.equal(s.files, 2);
    assert.equal(s.rereads, 2);
    assert.equal(s.rereadTokens, 2000);
    assert.equal(s.instructionReads, 1);
    assert.equal(s.searches, 1);
    assert.deepEqual(s.top[0], { path: "spec.md", count: 3, roles: ["dev", "revisor"], runs: 1, size: 4000 });
    assert.deepEqual(
      s.byRole.map((r) => [r.role, r.reads, r.files, r.rereads, r.instructions]),
      [
        ["dev", 3, 2, 1, 1],
        ["revisor", 1, 1, 0, 0],
      ],
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
