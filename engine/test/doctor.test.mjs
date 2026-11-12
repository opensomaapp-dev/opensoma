import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runDoctor } from "../src/run/doctor.mjs";

function project(teamYaml, { dirty = false } = {}) {
  const root = mkdtempSync(join(tmpdir(), "osm-doctor-"));
  const sh = (args) => spawnSync("git", args, { cwd: root, encoding: "utf8", windowsHide: true });
  sh(["init", "-q", "-b", "main"]);
  writeFileSync(join(root, "README.md"), "# demo\n");
  sh(["add", "-A"]);
  sh(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init"]);
  writeFileSync(join(root, "team.yaml"), teamYaml);
  if (dirty) writeFileSync(join(root, "Nuevo.java"), "class Nuevo {}\n");
  return root;
}

// Sin respaldo (failover: off) para no consultar las sesiones de otras herramientas instaladas en la PC
const BASE = "version: 1\nname: demo\nfailover: off\nroles:\n  dev:\n    tool: opencode\n    access: write\n";

test("doctor: sin modelos locales no revisa Ollama (son opcionales)", async () => {
  const root = project(BASE);
  try {
    const r = await runDoctor(root);
    assert.ok(r.sections.some((s) => s.title === "Proyecto"));
    assert.ok(!r.sections.some((s) => s.title === "Modelos locales"), "no aparece si el equipo no usa modelos locales");
    const proj = r.sections.find((s) => s.title === "Proyecto").checks;
    assert.ok(proj.some((c) => c.status === "ok" && /Equipo demo/.test(c.label)));
    // El remoto de git es cosa del agente que publica, no del doctor (opensoma no asume git)
    assert.ok(!proj.some((c) => /remoto origin/i.test(c.label)));
    assert.ok(proj.some((c) => c.status === "ok" && /^Git$/.test(c.label)), "el proyecto de prueba es un repositorio: se usa git");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("doctor: cambios sin guardar no son un problema (opensoma los guarda); servidor de modelos locales caído sí", async () => {
  const yaml = `${BASE}  doc:
    tool: opencode
    model: ollama/qwen3:8b
ollama:
  url: http://127.0.0.1:9
`;
  const root = project(yaml, { dirty: true });
  try {
    const r = await runDoctor(root);
    const proj = r.sections.find((s) => s.title === "Proyecto").checks;
    assert.ok(proj.some((c) => c.status === "ok" && /punto de partida/.test(c.detail ?? "")), "se informa, no frena");
    assert.ok(!proj.some((c) => /git add|git commit|git restore/.test(`${c.detail} ${c.fix}`)), "no se le piden comandos de git");
    const local = r.sections.find((s) => s.title === "Modelos locales");
    assert.ok(local, "con un rol en modelo local sí se revisa");
    assert.equal(local.checks[0].status, "error");
    assert.match(local.checks[0].fix, /modelo pago/);
    assert.ok(r.errors >= 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("doctor + wrapper: proyecto nuevo sin pom.xml no es error; con pom.xml y sin mvnw sí (con cómo generarlo)", async () => {
  const yaml = `${BASE}verify: ./mvnw -q -B verify\n`;
  const nuevo = project(yaml);
  const conPom = project(yaml);
  try {
    writeFileSync(join(conPom, "pom.xml"), "<project/>");
    const a = (await runDoctor(nuevo)).sections.find((s) => s.title === "Proyecto").checks.find((c) => /mvnw|pom\.xml/.test(c.label));
    assert.notEqual(a.status, "error");
    const b = (await runDoctor(conPom)).sections.find((s) => s.title === "Proyecto").checks.find((c) => /wrapper/.test(c.label));
    assert.equal(b.status, "error");
    assert.match(b.fix, /mvn -N wrapper:wrapper/);
  } finally {
    rmSync(nuevo, { recursive: true, force: true });
    rmSync(conPom, { recursive: true, force: true });
  }
});

test("verify: ./mvnw y ./gradlew funcionan en Windows (cmd) sin cambiar el team.yaml", async () => {
  const { shellCommand } = await import("../src/run/verify.mjs");
  assert.equal(shellCommand("./mvnw -q -B verify", "win32"), "mvnw -q -B verify");
  assert.equal(shellCommand("cd api && ./gradlew test", "win32"), "cd api && gradlew test");
  assert.equal(shellCommand("./mvnw -q -B verify", "linux"), "./mvnw -q -B verify");
  assert.equal(shellCommand("./scripts/check.sh", "win32"), "./scripts/check.sh");
});
