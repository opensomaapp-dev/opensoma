import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applySecrets, deleteSecret, hasSecret, listSecrets, loadSecrets, setSecret } from "../src/lib/secrets.mjs";

test("claves: se guardan protegidas, se listan sin valor y se leen para la corrida", () => {
  const home = mkdtempSync(join(tmpdir(), "osm-secrets-"));
  const project = mkdtempSync(join(tmpdir(), "osm-secrets-p-"));
  const prev = process.env.OPENSOMA_HOME;
  process.env.OPENSOMA_HOME = home;
  try {
    setSecret("OPENROUTER_API_KEY", "  sk-or-1234567890abcd  ");
    const raw = readFileSync(join(home, "secrets.json"), "utf8");
    if (process.platform === "win32") {
      assert.doesNotMatch(raw, /sk-or-1234567890abcd/, "el valor no queda en texto plano");
      assert.match(raw, /"protection": "dpapi"/);
    } else {
      // macOS / Linux (por ahora): archivo que solo puede leer el usuario, como las claves de ssh
      assert.equal(statSync(join(home, "secrets.json")).mode & 0o777, 0o600);
    }

    // .env viejo del proyecto: se sigue leyendo, pero lo guardado en opensoma manda
    mkdirSync(join(project, ".opensoma"), { recursive: true });
    writeFileSync(join(project, ".opensoma", ".env"), "NOTION_TOKEN=secret_viejo\nOPENROUTER_API_KEY=otro\n");
    assert.deepEqual(listSecrets(project).map((s) => [s.name, s.source, s.last4]), [
      ["NOTION_TOKEN", "proyecto", "iejo"],
      ["OPENROUTER_API_KEY", "opensoma", "abcd"],
    ]);
    assert.deepEqual(loadSecrets(project), { NOTION_TOKEN: "secret_viejo", OPENROUTER_API_KEY: "sk-or-1234567890abcd" });
    assert.equal(hasSecret("NOTION_TOKEN", project), true);
    assert.equal(hasSecret("NOTION_TOKEN"), false, "sin el proyecto no está");

    // A las herramientas: sin pisar lo que ya define el sistema
    process.env.NOTION_TOKEN = "del_sistema";
    applySecrets(project);
    assert.equal(process.env.NOTION_TOKEN, "del_sistema");
    assert.equal(process.env.OPENROUTER_API_KEY, "sk-or-1234567890abcd");

    assert.equal(deleteSecret("OPENROUTER_API_KEY"), true);
    assert.equal(loadSecrets().OPENROUTER_API_KEY, undefined);
    assert.throws(() => setSecret("mal nombre", "x"), /inválido/);
    assert.throws(() => setSecret("BIEN", "a\nb"), /saltos de línea/);
  } finally {
    delete process.env.NOTION_TOKEN;
    delete process.env.OPENROUTER_API_KEY;
    if (prev === undefined) delete process.env.OPENSOMA_HOME;
    else process.env.OPENSOMA_HOME = prev;
    rmSync(home, { recursive: true, force: true });
    rmSync(project, { recursive: true, force: true });
  }
});

test("claves: pasar una del .env viejo al almacén y saber cuáles pide el equipo", async () => {
  const { migrateLegacySecret, secretsNeededBy } = await import("../src/lib/secrets.mjs");
  const home = mkdtempSync(join(tmpdir(), "osm-secrets-"));
  const project = mkdtempSync(join(tmpdir(), "osm-secrets-p-"));
  const prev = process.env.OPENSOMA_HOME;
  process.env.OPENSOMA_HOME = home;
  try {
    mkdirSync(join(project, ".opensoma"), { recursive: true });
    writeFileSync(join(project, ".opensoma", ".env"), "NOTION_TOKEN=secret_abc\nOTRA=1\n");
    migrateLegacySecret(project, "NOTION_TOKEN");
    assert.equal(readFileSync(join(project, ".opensoma", ".env"), "utf8").includes("NOTION_TOKEN"), false, "sale del archivo");
    assert.deepEqual(listSecrets(project).map((s) => [s.name, s.source]), [["NOTION_TOKEN", "opensoma"], ["OTRA", "proyecto"]]);
    const team = {
      mcp: [
        { name: "notion", env: { NOTION_TOKEN: "${NOTION_TOKEN}" } },
        { name: "jira", headers: { Authorization: "Bearer ${OPENSOMA_OAUTH_JIRA}", "X-Org": "${JIRA_ORG}" } },
      ],
      roles: [{ id: "analista", mcp: ["notion", "jira"] }, { id: "dev", mcp: [] }],
    };
    assert.deepEqual(secretsNeededBy(team), [
      { name: "NOTION_TOKEN", tools: ["notion"], roles: ["analista"] },
      { name: "JIRA_ORG", tools: ["jira"], roles: ["analista"] },
    ]);
  } finally {
    if (prev === undefined) delete process.env.OPENSOMA_HOME;
    else process.env.OPENSOMA_HOME = prev;
    rmSync(home, { recursive: true, force: true });
    rmSync(project, { recursive: true, force: true });
  }
});

test("claves: un rol con modelo de OpenRouter pide OPENROUTER_API_KEY", async () => {
  const { keyForModel, secretsNeededBy } = await import("../src/lib/secrets.mjs");
  assert.deepEqual(keyForModel("openrouter/poolside/laguna-s-2.1:free"), { name: "OPENROUTER_API_KEY", provider: "OpenRouter" });
  assert.equal(keyForModel("ollama/qwen3:4b"), null);
  assert.deepEqual(
    secretsNeededBy({ mcp: [], roles: [{ id: "dev", mcp: [], model: "openrouter/x:free" }, { id: "doc", mcp: [], model: "openrouter/y" }, { id: "tl", mcp: [], model: null }] }),
    [{ name: "OPENROUTER_API_KEY", tools: ["OpenRouter"], roles: ["dev", "doc"] }],
  );
});
