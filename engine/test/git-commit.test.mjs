import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { commitAll } from "../src/run/git.mjs";

test("commitAll no commitea resultados de compilación ni archivos enormes", () => {
  const dir = mkdtempSync(join(tmpdir(), "osm-git-"));
  const g = (...a) => spawnSync("git", a, { cwd: dir, encoding: "utf8" });
  try {
    g("init", "-q", "-b", "main");
    writeFileSync(join(dir, "README.md"), "x");
    g("add", "-A");
    g("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init");

    // Lo que deja un dev de Maven sin .gitignore en el proyecto (anidado, como un monorepo)
    mkdirSync(join(dir, "svc/src/main/java/app"), { recursive: true });
    mkdirSync(join(dir, "svc/target/classes/app"), { recursive: true });
    writeFileSync(join(dir, "svc/src/main/java/app/UserService.java"), "class UserService {}");
    writeFileSync(join(dir, "svc/target/classes/app/UserService.class"), "binario");
    writeFileSync(join(dir, "svc/target/app.jar"), "jar");
    mkdirSync(join(dir, "web/node_modules/lib"), { recursive: true });
    writeFileSync(join(dir, "web/node_modules/lib/index.js"), "x");
    mkdirSync(join(dir, "svc/.opencode"), { recursive: true });
    writeFileSync(join(dir, "svc/.opencode/agent.md"), "config de herramienta anidada");
    writeFileSync(join(dir, "dump.bin"), Buffer.alloc(6 * 1024 * 1024));

    assert.equal(commitAll(dir, "dev"), true);
    const files = g("show", "--name-only", "--format=", "HEAD").stdout.trim().split("\n");
    assert.deepEqual(files, ["svc/src/main/java/app/UserService.java"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("commitAll guarda el borrado de una caché que ya estaba commiteada (el agente no tiene que usar git rm)", () => {
  const dir = mkdtempSync(join(tmpdir(), "osm-git-rm-"));
  const g = (...a) => spawnSync("git", a, { cwd: dir, encoding: "utf8" });
  try {
    g("init", "-q", "-b", "main");
    // Una caché de Maven que se commiteó antes de excluirla, dentro de un servicio (como dashboard-service)
    const svc = join(dir, "services/dashboard-service");
    mkdirSync(join(svc, ".m2-local/org/x"), { recursive: true });
    for (let i = 0; i < 250; i++) writeFileSync(join(svc, `.m2-local/org/x/lib-${i}.pom`), "pom");
    writeFileSync(join(svc, "pom.xml"), "<project/>");
    g("add", "-A");
    g("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init");

    // El agente borra la caché del disco, la excluye y agrega una nueva sin querer: se guarda el borrado, no lo nuevo
    rmSync(join(svc, ".m2-local"), { recursive: true, force: true });
    writeFileSync(join(svc, ".gitignore"), ".m2-local/\n");
    mkdirSync(join(svc, ".m2-otra"), { recursive: true });
    writeFileSync(join(svc, ".m2-otra/nueva.jar"), "jar");

    assert.equal(commitAll(svc, "dev"), true);
    assert.equal(g("ls-files", "--", "services/dashboard-service/.m2-local").stdout.trim(), "", "ya no está en git");
    assert.equal(g("ls-files", "--", "services/dashboard-service/.m2-otra").stdout.trim(), "", "la caché nueva no entra");
    assert.match(g("ls-files").stdout, /services\/dashboard-service\/\.gitignore/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("commitAll funciona con el .gitignore de soma (no falla por rutas ignoradas)", async () => {
  const { ensureGitignore } = await import("../src/team/build.mjs");
  const dir = mkdtempSync(join(tmpdir(), "osm-git-gi-"));
  const g = (...a) => spawnSync("git", a, { cwd: dir, encoding: "utf8" });
  try {
    g("init", "-q", "-b", "main");
    writeFileSync(join(dir, "README.md"), "x");
    g("add", "-A");
    g("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init");
    // Servicio dentro del repo, con soma iniciado (como services/wa-users-service)
    const svc = join(dir, "services/wa-users-service");
    mkdirSync(join(svc, ".opencode/agents"), { recursive: true });
    mkdirSync(join(svc, "openspec/specs/usuarios"), { recursive: true });
    ensureGitignore(svc);
    for (const f of [".opencode/agents/x.md", "team.yaml", "project.yaml", "AGENTS.md", ".mcp.json", "opencode.json"]) writeFileSync(join(svc, f), "soma");
    writeFileSync(join(svc, "openspec/specs/usuarios/spec.md"), "# spec");

    assert.equal(commitAll(svc, "opensoma(analista)"), true);
    const files = g("show", "--name-only", "--format=", "HEAD").stdout.trim().split("\n").sort();
    assert.deepEqual(files, ["services/wa-users-service/openspec/specs/usuarios/spec.md"], "lo de soma va en .git/info/exclude: no hay .gitignore nuevo");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
