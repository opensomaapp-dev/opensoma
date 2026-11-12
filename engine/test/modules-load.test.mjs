import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";

// Todos los módulos del CLI tienen que cargar: un error de sintaxis en uno rompe el comando `opensoma` entero
// aunque ningún otro test lo use (pasó con src/commands/run.mjs).
function modules(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? modules(join(dir, e.name)) : e.name.endsWith(".mjs") ? [join(dir, e.name)] : [],
  );
}

for (const file of modules(join(process.cwd(), "src"))) {
  test(`carga ${relative(process.cwd(), file)}`, async () => {
    await assert.doesNotReject(import(pathToFileURL(file).href));
  });
}
