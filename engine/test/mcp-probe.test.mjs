import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { probeMcp } from "../src/lib/mcp-probe.mjs";

/** Servidor MCP mínimo por stdio: responde initialize y tools/list; exige TOKEN_PRUEBA. */
function fakeServer(dir) {
  const file = join(dir, "server.cjs");
  writeFileSync(
    file,
    `
if (process.env.TOKEN_PRUEBA === "mala") { console.error("token inválido"); process.exit(3); }
let buf = "";
process.stdin.on("data", (d) => {
  buf += d; const lines = buf.split("\\n"); buf = lines.pop();
  for (const l of lines) {
    if (!l.trim()) continue;
    const m = JSON.parse(l);
    if (m.method === "initialize") process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: { protocolVersion: "2025-06-18", capabilities: {}, serverInfo: { name: "x", version: "1" } } }) + "\\n");
    if (m.method === "tools/list") process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: { tools: [{ name: "buscar" }, { name: "leer_pagina" }, { name: "quien_soy" }] } }) + "\\n");
    if (m.method === "tools/call") process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: process.env.TOKEN_PRUEBA === "abc" ? { content: [{ type: "text", text: "ok" }] } : { isError: true, content: [{ type: "text", text: "API token is invalid" }] } }) + "\\n");
  }
});
`,
  );
  return { command: process.execPath, args: [file], env: { TOKEN_PRUEBA: "${TOKEN_PRUEBA}" }, headers: {}, url: null, name: "prueba" };
}

test("probeMcp arranca el servidor y lista sus herramientas", async () => {
  const dir = mkdtempSync(join(tmpdir(), "osm-mcp-"));
  try {
    const r = await probeMcp(fakeServer(dir), { ...process.env, TOKEN_PRUEBA: "abc" }, { timeoutMs: 20_000 });
    assert.equal(r.error, null);
    assert.deepEqual(r.tools, ["buscar", "leer_pagina", "quien_soy"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("probeMcp avisa qué secreto falta sin arrancar nada", async () => {
  const dir = mkdtempSync(join(tmpdir(), "osm-mcp-"));
  try {
    const r = await probeMcp(fakeServer(dir), {}, { timeoutMs: 20_000 });
    assert.equal(r.ok, false);
    assert.deepEqual(r.missing, ["TOKEN_PRUEBA"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("probeMcp informa cuando el servidor se cae (credencial mala)", async () => {
  const dir = mkdtempSync(join(tmpdir(), "osm-mcp-"));
  try {
    const r = await probeMcp(fakeServer(dir), { ...process.env, TOKEN_PRUEBA: "mala" }, { timeoutMs: 20_000 });
    assert.equal(r.ok, false);
    assert.match(r.error, /terminó \(código 3\).*token inválido/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("probeMcp detecta un token inválido aunque el servidor arranque", async () => {
  const dir = mkdtempSync(join(tmpdir(), "osm-mcp-"));
  try {
    const ok = await probeMcp(fakeServer(dir), { ...process.env, TOKEN_PRUEBA: "abc" }, { timeoutMs: 20_000, verifyTool: "quien_soy" });
    assert.equal(ok.ok, true);
    const bad = await probeMcp(fakeServer(dir), { ...process.env, TOKEN_PRUEBA: "vencido" }, { timeoutMs: 20_000, verifyTool: "quien_soy" });
    assert.equal(bad.ok, false);
    assert.match(bad.error, /credencial no sirve: API token is invalid/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
