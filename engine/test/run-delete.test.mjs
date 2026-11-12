import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTask, listTasks } from "../src/board/store.mjs";
import { deleteRun } from "../src/run/engine.mjs";

const git = (cwd, ...args) => spawnSync("git", args, { cwd, encoding: "utf8" });

function fakeRun(root, id, extra = {}) {
  const dir = join(root, ".opensoma", "runs", id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "state.json"), JSON.stringify({ id, status: "done", tasks: {}, branch: `feature/${id}`, baseBranch: "main", worktrees: null, ...extra }));
  return dir;
}

test("eliminar una sesión: borra su carpeta y sus tareas, deja las de otras sesiones y la rama", () => {
  const root = mkdtempSync(join(tmpdir(), "osm-del-"));
  try {
    git(root, "init", "-q", "-b", "main");
    writeFileSync(join(root, "a.txt"), "a");
    git(root, "add", ".");
    git(root, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "x");
    git(root, "branch", "feature/r1");
    git(root, "branch", "feature/r1-task-1");
    const dir = fakeRun(root, "r1");
    fakeRun(root, "r2");
    createTask(root, { title: "De r1", labels: ["run:r1"] });
    createTask(root, { title: "De r2", labels: ["run:r2"] });

    const r = deleteRun(root, "r1");
    assert.equal(r.tasks, 1);
    assert.deepEqual(r.branches, []);
    assert.equal(existsSync(dir), false);
    assert.deepEqual(listTasks(root).map((t) => t.title), ["De r2"]);
    assert.match(git(root, "branch").stdout, /feature\/r1/, "sin pedirlo, la rama queda");
    assert.equal(existsSync(join(root, ".opensoma", "runs", "r2")), true);

    fakeRun(root, "r1");
    const again = deleteRun(root, "r1", { deleteBranch: true });
    assert.deepEqual(again.branches.sort(), ["feature/r1", "feature/r1-task-1"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("eliminar una sesión que está trabajando: hay que detenerla antes", () => {
  const root = mkdtempSync(join(tmpdir(), "osm-del-"));
  try {
    fakeRun(root, "r1", { status: "running", pid: process.ppid });
    assert.throws(() => deleteRun(root, "r1"), /detenela/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
