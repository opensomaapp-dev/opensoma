import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { commitAll, ensureRunExcludes, git, mergeBranch, mergeForResolution, onlyCombined } from "../src/run/git.mjs";

// Sesión real (Meridian): dos tareas tocaron el openapi.json que genera la verificación y el merge chocaba siempre;
// otra: un agente creó un repositorio local de Maven dentro del proyecto y `git status` reventó (ENOBUFS).

function repo() {
  const root = mkdtempSync(join(tmpdir(), "osm-gitint-"));
  const sh = (args) => spawnSync("git", args, { cwd: root, encoding: "utf8", windowsHide: true });
  sh(["init", "-q", "-b", "main"]);
  writeFileSync(join(root, "README.md"), "# x\n");
  mkdirSync(join(root, "api"));
  writeFileSync(join(root, "api", "openapi.json"), '{"v":0}\n');
  sh(["add", "-A"]);
  sh(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init"]);
  return { root, sh };
}

const commit = (sh, msg) => {
  sh(["add", "-A"]);
  sh(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", msg]);
};

test("un conflicto solo en archivos que regenera la verificación se resuelve solo; en otro archivo, no", () => {
  const { root, sh } = repo();
  try {
    sh(["checkout", "-q", "-b", "tarea"]);
    writeFileSync(join(root, "api", "openapi.json"), '{"v":"tarea"}\n');
    commit(sh, "tarea");
    sh(["checkout", "-q", "main"]);
    writeFileSync(join(root, "api", "openapi.json"), '{"v":"main"}\n');
    commit(sh, "main");

    assert.equal(mergeBranch(root, "tarea", "merge").ok, false, "sin saber que se regenera: conflicto");
    const r = mergeBranch(root, "tarea", "merge", { regenerable: ["api/openapi.json"] });
    assert.equal(r.ok, true);
    assert.deepEqual(r.autoResolved, ["api/openapi.json"]);
    assert.match(readFileSync(join(root, "api", "openapi.json"), "utf8"), /main/, "queda lo integrado; la verificación lo regenera");
    assert.equal(git(root, ["status", "--porcelain"]).out, "", "merge terminado, sin nada a medias");

    // La tarea trae lo integrado: también se resuelve solo (queda lo integrado)
    writeFileSync(join(root, "README.md"), "# main\n");
    commit(sh, "readme en main");
    sh(["checkout", "-q", "-b", "otra", "main~2"]);
    writeFileSync(join(root, "api", "openapi.json"), '{"v":"otra"}\n');
    writeFileSync(join(root, "README.md"), "# otra\n");
    commit(sh, "otra");
    const s = mergeForResolution(root, "main", "traer", { regenerable: ["api/openapi.json"] });
    assert.equal(s.ok, false, "el README choca de verdad: ese lo resuelve el agente");
    assert.ok(s.conflicts.includes("README.md"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// Sesión real (H9): tres tareas en paralelo sumaron cada una su sección al mismo README y cada conflicto repetía
// dev, tester y revisor. Si el dev solo juntó las dos versiones, no hay nada nuevo que testear ni revisar.
test("conflicto resuelto juntando las dos versiones (sin marcadores, sin perder líneas, sin tocar otra cosa)", () => {
  const { root, sh } = repo();
  try {
    writeFileSync(join(root, "README.md"), "# x\n\n## Uso\n");
    commit(sh, "base");
    sh(["checkout", "-q", "-b", "tarea"]);
    writeFileSync(join(root, "README.md"), "# x\n\n## Uso\n- guardrails\n");
    commit(sh, "tarea");
    sh(["checkout", "-q", "main"]);
    writeFileSync(join(root, "README.md"), "# x\n\n## Uso\n- herramientas MCP\n");
    commit(sh, "main");
    sh(["checkout", "-q", "tarea"]);
    const s = mergeForResolution(root, "main", "traer");
    assert.deepEqual(s.conflicts, ["README.md"]);
    assert.equal(onlyCombined(root, s.conflicts), false, "con los marcadores todavía");

    writeFileSync(join(root, "README.md"), "# x\n\n## Uso\n- guardrails\n");
    assert.equal(onlyCombined(root, s.conflicts), false, "perdió lo de la otra tarea");

    writeFileSync(join(root, "README.md"), "Título\n=======\n\n# x\n\n## Uso\n- herramientas MCP\n- guardrails\n");
    assert.equal(onlyCombined(root, s.conflicts), true, "juntó las dos (un subrayado ======= no es un marcador)");

    writeFileSync(join(root, "otro.py"), "x = 1\n");
    assert.equal(onlyCombined(root, s.conflicts), false, "además tocó otro archivo");
    rmSync(join(root, "otro.py"));

    sh(["add", "README.md"]);
    assert.equal(onlyCombined(root, s.conflicts), false, "con git add ya no se puede comparar: recorrido completo");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("cachés de dependencias dentro del proyecto (ej. .m2-local) no entran en los commits ni ensucian el status", () => {
  const { root } = repo();
  try {
    ensureRunExcludes(root);
    mkdirSync(join(root, ".m2-local", "org", "x"), { recursive: true });
    for (let i = 0; i < 50; i++) writeFileSync(join(root, ".m2-local", "org", "x", `a${i}.pom`), "<project/>\n");
    mkdirSync(join(root, "svc", "node_modules", "y"), { recursive: true });
    writeFileSync(join(root, "svc", "node_modules", "y", "index.js"), "1\n");
    writeFileSync(join(root, "svc", "App.java"), "class App {}\n");
    assert.equal(git(root, ["status", "--porcelain", "-uall"]).out.trim(), "?? svc/App.java");
    assert.equal(commitAll(root, "trabajo"), true);
    assert.deepEqual(git(root, ["show", "--name-only", "--format=", "HEAD"]).out.split("\n").filter(Boolean), ["svc/App.java"]);
    ensureRunExcludes(root);
    const exclude = readFileSync(join(root, ".git", "info", "exclude"), "utf8");
    assert.equal(exclude.split("opensoma: compilados").length, 2, "se anota una sola vez");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
