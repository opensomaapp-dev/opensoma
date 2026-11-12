import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEngine } from "../src/run/engine.mjs";
import { authFailures, clearAuthFailure } from "../src/run/limits.mjs";

const TEAM = `
version: 1
name: sesion
versioning: carpeta
roles:
  redactor:
    tool: claude-code
    fallback: [codex]
    access: write
    produces: [texto]
`;

test("sesión vencida: se anota para la bienvenida y se borra cuando la herramienta vuelve a andar", { timeout: 60_000 }, async () => {
  const root = mkdtempSync(join(tmpdir(), "osm-auth-"));
  try {
    writeFileSync(join(root, "team.yaml"), TEAM);
    clearAuthFailure("claude-code");
    let expired = true;
    const tools = [];
    const engine = createEngine(root, {
      runStep: async (step) => {
        tools.push(step.tool);
        if (step.tool === "claude-code" && expired) return { ok: false, text: "", error: "Failed to authenticate: OAuth session expired and could not be refreshed", costUsd: 0, durationMs: 1 };
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      },
    });
    let s = await engine.start("Redactar", { id: "au1" });
    assert.equal(s.status, "done", s.reason);
    assert.deepEqual(tools, ["claude-code", "codex"], "sigue con el respaldo");
    assert.match(authFailures()["claude-code"]?.message ?? "", /OAuth session expired/);

    expired = false;
    s = await engine.start("Redactar otra vez", { id: "au2" });
    assert.equal(s.status, "done", s.reason);
    assert.equal(authFailures()["claude-code"], undefined, "con un paso bien, deja de figurar como vencida");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
