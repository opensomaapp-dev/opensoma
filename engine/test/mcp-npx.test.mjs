// Servidores MCP de npx para Codex: opensoma instala el paquete (fuera del sandbox) y pasa node + su ejecutable
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.OPENSOMA_HOME = mkdtempSync(join(tmpdir(), "soma-home-"));
const { npxPackage, preinstalledNpx } = await import("../src/lib/mcp-npx.mjs");
const { codexServer } = await import("../src/run/runners.mjs");

const server = (command, args) => ({ name: "x", command, args, env: {}, headers: {} });

test("npxPackage: reconoce el paquete, la versión y los argumentos del servidor", () => {
  assert.deepEqual(npxPackage(server("npx", ["-y", "@playwright/mcp@0.0.83", "--headless"])), {
    spec: "@playwright/mcp@0.0.83",
    name: "@playwright/mcp",
    version: "0.0.83",
    rest: ["--headless"],
  });
  assert.deepEqual(npxPackage(server("npx.cmd", ["--yes", "server-x"])), { spec: "server-x", name: "server-x", version: null, rest: [] });
  assert.equal(npxPackage(server("node", ["a.js"])), null);
  assert.equal(npxPackage(server("npx", ["--package", "a", "b"])), null);
  assert.equal(npxPackage({ command: null, url: "https://x" }), null);
});

test("preinstalledNpx: instala una vez y pasa node + el ejecutable del paquete", () => {
  let installs = 0;
  // Instalador de mentira: deja el package.json con su bin, como npm
  const install = (dir, spec) => {
    installs++;
    assert.equal(spec, "@playwright/mcp@0.0.83");
    const pkg = join(dir, "node_modules", "@playwright", "mcp");
    mkdirSync(pkg, { recursive: true });
    writeFileSync(join(pkg, "package.json"), JSON.stringify({ name: "@playwright/mcp", bin: { "playwright-mcp": "cli.js" } }));
    return true;
  };
  const m = server("npx", ["-y", "@playwright/mcp@0.0.83", "--headless", "--isolated"]);
  const out = preinstalledNpx(m, { install });
  assert.equal(out.command, process.execPath);
  assert.match(out.args[0], /node_modules[\\/]@playwright[\\/]mcp[\\/]cli\.js$/);
  assert.deepEqual(out.args.slice(1), ["--headless", "--isolated"]);
  // Versión fija: la segunda vez no se reinstala
  preinstalledNpx(m, { install });
  assert.equal(installs, 1);
  // Codex lo recibe como un servidor común (sin npx)
  assert.equal(codexServer(out).command, process.execPath);
});

test("preinstalledNpx: sin versión fija se refresca cada tanto; si no se puede instalar, queda como estaba", () => {
  let installs = 0;
  const install = (dir) => {
    installs++;
    const pkg = join(dir, "node_modules", "server-x");
    mkdirSync(pkg, { recursive: true });
    writeFileSync(join(pkg, "package.json"), JSON.stringify({ name: "server-x", bin: "bin.js" }));
    return true;
  };
  const m = server("npx", ["-y", "server-x"]);
  const now = Date.now();
  assert.match(preinstalledNpx(m, { install, now }).args[0], /server-x[\\/]bin\.js$/);
  preinstalledNpx(m, { install, now: now + 60_000 });
  assert.equal(installs, 1);
  preinstalledNpx(m, { install, now: now + 8 * 24 * 60 * 60 * 1000 });
  assert.equal(installs, 2);

  const broken = server("npx", ["-y", "no-existe@1.0.0"]);
  assert.deepEqual(preinstalledNpx(broken, { install: () => false }), broken);
  rmSync(process.env.OPENSOMA_HOME, { recursive: true, force: true });
});
