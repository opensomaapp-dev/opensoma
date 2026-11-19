// La identidad compartida de un proyecto (`lib/shared-project.mjs`): igual en todas las PCs que tienen el mismo repositorio.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { normalizeRemote, remotesIn, sharedProject } from "../src/lib/shared-project.mjs";

test("la misma dirección escrita de distintas formas es el mismo proyecto", () => {
  const same = [
    "https://github.com/Empresa/App.git",
    "https://github.com/empresa/app",
    "https://github.com/empresa/app/",
    "git@github.com:empresa/app.git",
    "ssh://git@github.com/empresa/app.git",
    "ssh://git@github.com:22/empresa/app",
    "git://github.com/empresa/app.git",
  ];
  for (const u of same) assert.equal(normalizeRemote(u), "github.com/empresa/app", u);
  assert.equal(normalizeRemote("https://gitlab.com/grupo/sub/app.git"), "gitlab.com/grupo/sub/app", "subgrupos");
  assert.notEqual(normalizeRemote("https://github.com/empresa/app"), normalizeRemote("https://github.com/empresa/app2"));
  assert.notEqual(normalizeRemote("https://github.com/empresa/app"), normalizeRemote("https://gitlab.com/empresa/app"));
});

test("la credencial de la dirección nunca queda en la identidad", () => {
  const repo = normalizeRemote("https://usuario:ghp_secreto123@github.com/empresa/app.git");
  assert.equal(repo, "github.com/empresa/app");
  assert.equal(normalizeRemote("https://x-access-token:secreto@github.com/empresa/app"), "github.com/empresa/app");
});

test("una carpeta local no es un proyecto compartible", () => {
  for (const u of ["", "   ", "../otro-repo", "/srv/git/app.git", "C:\\repos\\app.git", "C:/repos/app.git", "file:///srv/git/app.git", "no es una dirección"]) {
    assert.equal(normalizeRemote(u), null, JSON.stringify(u));
  }
});

test("lee los remotos del archivo de configuración de git", () => {
  const cfg = `[core]\n\trepositoryformatversion = 0\n[remote "origin"]\n\turl = https://github.com/empresa/app.git\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n[branch "main"]\n\tremote = origin\n[remote "respaldo"]\n\turl = git@gitlab.com:empresa/app.git\n\turl = git@otro.com:empresa/app.git\n`;
  assert.deepEqual(remotesIn(cfg), { origin: "https://github.com/empresa/app.git", respaldo: "git@gitlab.com:empresa/app.git" });
  assert.deepEqual(remotesIn(""), {});
});

test("dos carpetas distintas con el mismo remoto tienen la misma identidad; sin remoto, ninguna", () => {
  const base = mkdtempSync(join(tmpdir(), "opensoma-compartido-"));
  try {
    const repo = (name, config) => {
      const dir = join(base, name);
      mkdirSync(join(dir, ".git"), { recursive: true });
      if (config !== null) writeFileSync(join(dir, ".git", "config"), config);
      return dir;
    };
    const a = repo("oficina-a", `[remote "origin"]\n\turl = https://token@github.com/Empresa/App.git\n`);
    const b = repo("oficina-b", `[remote "origin"]\n\turl = git@github.com:empresa/app.git\n`);
    const otro = repo("otro", `[remote "origin"]\n\turl = git@github.com:empresa/otra.git\n`);
    const sa = sharedProject(a);
    assert.deepEqual(sa, sharedProject(b));
    assert.equal(sa.repo, "github.com/empresa/app");
    assert.match(sa.id, /^[0-9a-f]{16}$/);
    assert.notEqual(sa.id, sharedProject(otro).id);
    // Sin `origin`: el primero por nombre, no por orden en el archivo
    const sinOrigin = repo("sin-origin", `[remote "zeta"]\n\turl = git@github.com:empresa/zeta.git\n[remote "alfa"]\n\turl = git@github.com:empresa/app.git\n`);
    assert.equal(sharedProject(sinOrigin).id, sa.id);
    assert.equal(sharedProject(repo("sin-remoto", `[core]\n\tbare = false\n`)), null);
    assert.equal(sharedProject(repo("remoto-local", `[remote "origin"]\n\turl = ../otro\n`)), null);
    assert.equal(sharedProject(repo("sin-config", null)), null);
    assert.equal(sharedProject(join(base, "no-existe")), null);
    // Una copia de trabajo (`.git` es un archivo que apunta a la carpeta del repositorio)
    const wt = join(base, "copia");
    mkdirSync(wt, { recursive: true });
    const gitdir = join(a, ".git", "worktrees", "copia");
    mkdirSync(gitdir, { recursive: true });
    writeFileSync(join(gitdir, "commondir"), "../..\n");
    writeFileSync(join(wt, ".git"), `gitdir: ${gitdir}\n`);
    assert.equal(sharedProject(wt).id, sa.id);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});
