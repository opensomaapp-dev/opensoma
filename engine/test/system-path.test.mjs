import { test } from "node:test";
import assert from "node:assert/strict";
import { refreshPathFromSystem, savedWindowsPath } from "../src/lib/system-path.mjs";

test("PATH: una carpeta guardada en Windows que el proceso no tenía se suma sin reiniciar", { skip: process.platform !== "win32" }, () => {
  const saved = savedWindowsPath();
  assert.ok(saved.length > 0, "lee el PATH guardado");
  const before = process.env.PATH;
  try {
    // Misma carpeta aunque una tenga barra al final o distinta mayúscula (el PATH real puede tener las dos)
    const norm = (p) => p.toLowerCase().replace(/[\\/]+$/, "");
    const victim = saved[saved.length - 1];
    process.env.PATH = before.split(";").filter((p) => norm(p) !== norm(victim)).join(";");
    const added = refreshPathFromSystem();
    assert.ok(added.some((p) => norm(p) === norm(victim)), "vuelve la carpeta que faltaba");
    assert.deepEqual(refreshPathFromSystem(), [], "la segunda vez no hay nada nuevo");
  } finally {
    process.env.PATH = before;
  }
});
