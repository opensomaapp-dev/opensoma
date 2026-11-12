import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { compileTeam } from "../src/team/adapters.mjs";
import { parseTeamYaml } from "../src/team/spec.mjs";
import { secretsNeededBy } from "../src/lib/secrets.mjs";
import { probeMcp } from "../src/lib/mcp-probe.mjs";

// Penpot pide la clave en la dirección (?userToken=…). En team.yaml va como ${PENPOT_MCP_KEY}; cada herramienta la
// completa desde el entorno al arrancar (probado con Claude Code, Cursor, OpenCode y Copilot). Codex no lo hace.

const ctx = {
  baseBody: () => null,
  skillContent: () => null,
  skillFiles: () => [],
  ruleContent: () => null,
  binding: () => null,
  globalRules: () => [],
};

const team = (tool, fallback = "[]") =>
  parseTeamYaml(`version: 1
name: ux
mcp:
  penpot:
    url: https://design.penpot.app/mcp/stream?userToken=\${PENPOT_MCP_KEY}
roles:
  disenador:
    tool: ${tool}
    fallback: ${fallback}
    mcp: [penpot]
    description: Diseña
`);

/** Como team build: todas las mezclas de ese archivo, en orden. */
const merged = (r, path) => r.merges.filter((m) => m.path === path).reduce((doc, m) => m.apply(doc) ?? doc, {});

test("la clave en la dirección queda como variable en la config de cada herramienta, nunca el valor", () => {
  const claude = compileTeam(team("claude-code"), ctx);
  assert.equal(merged(claude, ".mcp.json").mcpServers.penpot.url, "https://design.penpot.app/mcp/stream?userToken=${PENPOT_MCP_KEY}");
  const cursor = compileTeam(team("cursor"), ctx);
  assert.equal(merged(cursor, ".cursor/mcp.json").mcpServers.penpot.url, "https://design.penpot.app/mcp/stream?userToken=${env:PENPOT_MCP_KEY}");
  const opencode = compileTeam(team("opencode"), ctx);
  assert.equal(merged(opencode, "opencode.json").mcp.penpot.url, "https://design.penpot.app/mcp/stream?userToken={env:PENPOT_MCP_KEY}");
  assert.deepEqual(claude.warnings, []);
});

test("Codex no completa la clave en la dirección: team build avisa (también si es de respaldo)", () => {
  assert.match(compileTeam(team("codex"), ctx).warnings.join("\n"), /penpot lleva la clave en la dirección y codex no la completa/);
  assert.match(compileTeam(team("claude-code", "[codex]"), ctx).warnings.join("\n"), /codex no la completa/);
});

test("la clave de la dirección cuenta como clave que hay que cargar", () => {
  const t = team("claude-code");
  assert.deepEqual(secretsNeededBy(t).map((s) => s.name), ["PENPOT_MCP_KEY"]);
});

test("Probar conexión completa la clave en la dirección y no la muestra en los errores", async () => {
  const seen = [];
  const srv = createServer((req, res) => {
    seen.push(req.url);
    res.writeHead(500);
    res.end("falló");
  }).listen(0, "127.0.0.1");
  await new Promise((r) => srv.on("listening", r));
  try {
    const url = `http://127.0.0.1:${srv.address().port}/mcp?userToken=\${PENPOT_MCP_KEY}`;
    const missing = await probeMcp({ name: "penpot", url, headers: {} }, {}, { timeoutMs: 5000 });
    assert.deepEqual(missing.missing, ["PENPOT_MCP_KEY"]);
    const r = await probeMcp({ name: "penpot", url, headers: {} }, { PENPOT_MCP_KEY: "secreto-123" }, { timeoutMs: 5000 });
    assert.equal(r.ok, false);
    assert.ok(seen.some((u) => u.includes("userToken=secreto-123")), "llega con la clave");
    assert.doesNotMatch(r.error, /secreto-123/);
  } finally {
    srv.close();
  }
});

test("Penpot: la prueba falla con un aviso claro si no hay archivo conectado (el servidor responde 'Tool execution failed')", async () => {
  const { credentialError, MCP_CATALOG } = await import("../src/lib/mcp-probe.mjs");
  const text = "Tool execution failed: Error: No Penpot instance connected for user token.";
  assert.match(credentialError({ result: { content: [{ type: "text", text }] } }), /No Penpot instance connected/);
  assert.equal(credentialError({ result: { content: [{ type: "text", text: "Meridian" }] } }), null);
  const v = MCP_CATALOG.find((c) => c.name === "penpot").verifyTool;
  assert.equal(v.name, "execute_code");
  assert.match(v.hint, /Archivo → MCP Server → Conectar/);
});
