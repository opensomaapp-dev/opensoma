import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cursorPluginUrls, cursorServer, distinctFromCursorPlugins } from "../src/team/adapters.mjs";

// Caso real: con el plugin "Notion Workspace" instalado en Cursor, Cursor descartaba el servidor de Notion de opensoma
// (misma dirección, pero con el acceso de la persona) y el analista veía Notion "sin autenticar".

test("direcciones de los plugins instalados en Cursor (~/.cursor/plugins/**/mcp.json, con o sin mcpServers)", () => {
  const home = mkdtempSync(join(tmpdir(), "osm-cursor-home-"));
  try {
    const a = join(home, ".cursor", "plugins", "cache", "cursor-public", "notion-workspace", "cf13");
    const b = join(home, ".cursor", "plugins", "local", "figma");
    mkdirSync(a, { recursive: true });
    mkdirSync(b, { recursive: true });
    writeFileSync(join(a, "mcp.json"), JSON.stringify({ notion: { type: "http", url: "https://mcp.notion.com/mcp" } }));
    writeFileSync(join(b, "mcp.json"), JSON.stringify({ mcpServers: { figma: { url: "https://MCP.figma.com/mcp/" }, local: { command: "x" } } }));
    writeFileSync(join(b, "otro.json"), "no es mcp");
    assert.deepEqual([...cursorPluginUrls(home)].sort(), ["https://mcp.figma.com/mcp", "https://mcp.notion.com/mcp"]);
    assert.deepEqual([...cursorPluginUrls(join(home, "no-existe"))], []);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("si un plugin de Cursor ya usa la dirección, la de opensoma lleva un parámetro para que Cursor no la descarte", () => {
  const taken = new Set(["https://mcp.notion.com/mcp"]);
  assert.equal(distinctFromCursorPlugins("https://mcp.notion.com/mcp", taken), "https://mcp.notion.com/mcp?cliente=opensoma");
  assert.equal(distinctFromCursorPlugins("https://mcp.notion.com/mcp/", taken), "https://mcp.notion.com/mcp/?cliente=opensoma");
  assert.equal(distinctFromCursorPlugins("https://mcp.notion.com/mcp?x=1", taken), "https://mcp.notion.com/mcp?x=1&cliente=opensoma");
  assert.equal(distinctFromCursorPlugins("https://mcp.notion.com/mcp?cliente=opensoma", taken), "https://mcp.notion.com/mcp?cliente=opensoma", "una sola vez");
  assert.equal(distinctFromCursorPlugins("https://mcp.linear.app/mcp", taken), "https://mcp.linear.app/mcp", "sin coincidencia queda igual");
  const s = cursorServer({ url: "https://mcp.notion.com/mcp", headers: { Authorization: "Bearer ${OPENSOMA_OAUTH_NOTION}" } }, taken);
  assert.deepEqual(s, { url: "https://mcp.notion.com/mcp?cliente=opensoma", headers: { Authorization: "Bearer ${env:OPENSOMA_OAUTH_NOTION}" } });
});

test("Claude Code en solo lectura puede usar las integraciones de su rol (no solo el tablero)", async () => {
  const { claudeReadOnlyTools } = await import("../src/run/runners.mjs");
  assert.equal(claudeReadOnlyTools({ mcp: [] }), "Read,Glob,Grep,mcp__opensoma");
  assert.equal(claudeReadOnlyTools({ mcp: [{ name: "notion" }, { name: "jira" }] }), "Read,Glob,Grep,mcp__opensoma,mcp__notion,mcp__jira");
});
