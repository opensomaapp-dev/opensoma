import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readPreferences, setDefaultAgent } from "../src/lib/preferences.mjs";

test("agente por defecto: se guarda en la PC, se valida y se puede volver a automático", () => {
  const home = mkdtempSync(join(tmpdir(), "osm-prefs-"));
  const before = process.env.OPENSOMA_HOME;
  process.env.OPENSOMA_HOME = home;
  try {
    assert.deepEqual(readPreferences(), { defaultTool: null, defaultModel: null });
    assert.deepEqual(setDefaultAgent("cursor", "auto"), { defaultTool: "cursor", defaultModel: "auto" });
    assert.deepEqual(readPreferences(), { defaultTool: "cursor", defaultModel: "auto" });
    assert.deepEqual(setDefaultAgent("claude-code", ""), { defaultTool: "claude-code", defaultModel: null }, "sin modelo = el de la herramienta");
    assert.throws(() => setDefaultAgent("ollama"), /desconocida/, "Ollama es para roles, no para chatear");
    assert.throws(() => setDefaultAgent("codex", "a b"), /Modelo inválido/);
    assert.deepEqual(setDefaultAgent(null), { defaultTool: null, defaultModel: null });
  } finally {
    if (before === undefined) delete process.env.OPENSOMA_HOME;
    else process.env.OPENSOMA_HOME = before;
    rmSync(home, { recursive: true, force: true });
  }
});
