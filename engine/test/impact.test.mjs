// Qué toca un cambio: lo que cambió la tarea, quién lo usa y qué pruebas están relacionadas
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { changeImpact, formatImpact, parseDiff } from "../src/map/impact.mjs";
import { taskPrompt } from "../src/run/prompts.mjs";

const DIFF = `diff --git a/src/auth/service.ts b/src/auth/service.ts
--- a/src/auth/service.ts
+++ b/src/auth/service.ts
@@ -1,3 +1,4 @@
 export function login(email) {
-  return token(email);
+  const t = token(email);
+  return t;
 }
diff --git a/src/auth/nuevo.ts b/src/auth/nuevo.ts
--- /dev/null
+++ b/src/auth/nuevo.ts
@@ -0,0 +1 @@
+export function refresh() {}
diff --git a/src/viejo.ts b/src/viejo.ts
--- a/src/viejo.ts
+++ /dev/null
@@ -1 +0,0 @@
-export const x = 1;
diff --git a/tests/service.test.ts b/tests/service.test.ts
--- a/tests/service.test.ts
+++ b/tests/service.test.ts
@@ -1 +1 @@
-old
+new
`;

test("parseDiff: archivos cambiados, nuevos y borrados, con las líneas que cambiaron", () => {
  assert.deepEqual(parseDiff(DIFF), [
    { path: "src/auth/service.ts", lines: [2, 3], added: false, deleted: false },
    { path: "src/auth/nuevo.ts", lines: [1], added: true, deleted: false },
    { path: "src/viejo.ts", lines: [], added: false, deleted: true },
    { path: "tests/service.test.ts", lines: [1], added: false, deleted: false },
  ]);
});

test("changeImpact: qué definición cambió, quién la usa (mismo lenguaje) y las pruebas relacionadas", () => {
  const root = mkdtempSync(join(tmpdir(), "soma-impacto-"));
  try {
    mkdirSync(join(root, "src", "auth"), { recursive: true });
    mkdirSync(join(root, "tests"), { recursive: true });
    mkdirSync(join(root, "api"), { recursive: true });
    writeFileSync(join(root, "src", "auth", "service.ts"), "export function login(email) {\n  const t = token(email);\n  return t;\n}\nexport function token(e) {\n  return e;\n}\n");
    writeFileSync(join(root, "src", "auth", "nuevo.ts"), "export function refresh() {}\n");
    writeFileSync(join(root, "src", "app.ts"), "import { login } from './auth/service';\nlogin('a');\n");
    writeFileSync(join(root, "tests", "service.test.ts"), "new\n");
    writeFileSync(join(root, "tests", "app.test.ts"), "import { login } from '../src/auth/service';\nlogin('b');\n");
    // Otro lenguaje con una función que se llama igual: no es un uso
    writeFileSync(join(root, "api", "Login.java"), "class Login {\n  void login() {}\n  void x() { login(); }\n}\n");
    writeFileSync(join(root, "README.md"), "Para entrar usá login.\n");

    const impact = changeImpact(root, DIFF);
    const service = impact.files.find((f) => f.path === "src/auth/service.ts");
    assert.deepEqual(service.changed.map((c) => c.name), ["login"], "solo la definición que contiene las líneas cambiadas");
    assert.deepEqual(service.changed[0].uses.map((u) => `${u.path}:${u.line}`).sort(), ["src/app.ts:1", "src/app.ts:2", "tests/app.test.ts:1", "tests/app.test.ts:2"]);
    assert.deepEqual(impact.files.find((f) => f.path === "src/auth/nuevo.ts").changed.map((c) => c.name), ["refresh"]);
    assert.equal(impact.files.find((f) => f.path === "src/viejo.ts").deleted, true);
    assert.deepEqual(impact.tests, ["tests/app.test.ts", "tests/service.test.ts"]);

    const text = formatImpact(impact).join("\n");
    assert.match(text, /`src\/auth\/service\.ts`: `login` \(1\)/);
    assert.match(text, /`login` lo usan: src\/app\.ts:1,2 · tests\/app\.test\.ts:1,2/);
    assert.match(text, /`src\/viejo\.ts`: borrado/);
    assert.match(text, /Pruebas relacionadas .*tests\/app\.test\.ts/);
    assert.doesNotMatch(text, /Login\.java|README/, "ni otro lenguaje ni documentos");

    // Llega al paso de la tarea
    const prompt = taskPrompt({ run: { id: "r", order: "x", projectRoot: root }, role: { id: "tester", tool: "codex" }, task: { id: "TASK-1" }, taskText: "t", diff: "", impact: formatImpact(impact), feedback: [], outcomes: [], cwd: root, askable: [] });
    assert.match(prompt, /## Qué toca este cambio[\s\S]*`login` lo usan/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
