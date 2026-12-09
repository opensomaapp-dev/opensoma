import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync, chmodSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSafeSync } from "../src/lib/spawn-safe.mjs";

const isWin = process.platform === "win32";

/** Un "shim" como los que genera npm: reenvía los argumentos a node, que los imprime como JSON. */
function makeShim(dir) {
  const printer = join(dir, "print-args.cjs");
  writeFileSync(printer, "process.stdout.write(JSON.stringify(process.argv.slice(2)))");
  if (isWin) {
    const shim = join(dir, "shim.cmd");
    writeFileSync(shim, `@"${process.execPath}" "${printer}" %*\r\n`);
    return shim;
  }
  const shim = join(dir, "shim");
  writeFileSync(shim, `#!/bin/sh\nexec "${process.execPath}" "${printer}" "$@"\n`);
  chmodSync(shim, 0o755);
  return shim;
}

test("los metacaracteres de shell llegan literales y no ejecutan nada", () => {
  const dir = mkdtempSync(join(tmpdir(), "opensoma-spawn-"));
  try {
    const shim = makeShim(dir);
    const marker = join(dir, "PWNED");
    const nasty = [
      "mi servicio",
      `a&echo x>"${marker}"`,
      "b|whoami",
      "%PATH%",
      'comillas "dobles"',
      "fin\\",
      "(paréntesis) ^ ! < >",
    ];
    const r = spawnSafeSync(shim, nasty, { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout), nasty);
    assert.equal(existsSync(marker), false, "se ejecutó un comando inyectado");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("un .exe escrito sin extensión (como `docker`) recibe los argumentos tal cual, sin los ^ del escape de los .cmd", { skip: !isWin }, async () => {
  const { copyFileSync } = await import("node:fs");
  const { cmdLine } = await import("../src/lib/spawn-safe.mjs");
  const dir = mkdtempSync(join(tmpdir(), "opensoma-exe-"));
  const path = process.env.PATH;
  try {
    // Un .exe de verdad en el PATH, llamado sin extensión: una copia de node que imprime sus argumentos
    copyFileSync(process.execPath, join(dir, "printer.exe"));
    const printer = join(dir, "print-args.cjs");
    writeFileSync(printer, "process.stdout.write(JSON.stringify(process.argv.slice(2)))");
    process.env.PATH = `${dir};${path}`;
    const args = ["run", "-i", "--rm", "-e", "SONARQUBE_TOKEN", "mi servicio", "a&b", "100%"];
    const r = spawnSafeSync("printer", [printer, ...args], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout), args);
    assert.doesNotMatch(cmdLine("printer", ["run"]), /\^\^/, "un .exe se escapa una sola vez");
  } finally {
    process.env.PATH = path;
    rmSync(dir, { recursive: true, force: true });
  }
});
