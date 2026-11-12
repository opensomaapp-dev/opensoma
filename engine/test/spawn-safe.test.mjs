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
