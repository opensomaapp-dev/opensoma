// Una sesión atada a una tarea del tablero del proyecto (`run/project-task.mjs`): al terminar, la da por hecha.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cleanProjectTask, loadRun } from "../src/run/engine.mjs";
import { closeProjectTask, projectTaskFromEnv } from "../src/run/project-task.mjs";
import { claimSharedTask, createSharedTask, sharedBoard } from "../src/board/shared.mjs";

const A = { account: "ana@empresa.test", floor: "PC-OFICINA-A" };
const RUN = "20261114-ab12";

/** Una sesión guardada en `root`, como la deja el motor. */
function session(root, extra = {}) {
  const dir = join(root, ".opensoma", "runs", RUN);
  mkdirSync(dir, { recursive: true });
  const state = { id: RUN, projectRoot: root, status: "done", branch: `feature/${RUN}`, baseBranch: "main", tasks: { "TASK-1": { status: "done" } }, projectTask: cleanProjectTask({ id: "P-1", title: "Backend de turnos", by: A }), ...extra };
  writeFileSync(join(dir, "state.json"), JSON.stringify(state));
  return state;
}
const events = (root) =>
  readFileSync(join(root, ".opensoma", "runs", RUN, "events.jsonl"), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));
const temp = () => mkdtempSync(join(tmpdir(), "opensoma-tarea-"));
const clean = (dir) => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });

test("la tarea que llega al lanzar la sesión se guarda saneada (viene de una variable de entorno)", () => {
  assert.equal(cleanProjectTask(null), null);
  assert.equal(cleanProjectTask({ id: "TASK-1", title: "x" }), null, "solo tareas del tablero del proyecto");
  assert.equal(cleanProjectTask({ id: "P-1; rm -rf" }), null);
  assert.deepEqual(cleanProjectTask({ id: "P-12", title: " Backend\nde turnos ", by: { account: "a".repeat(300), floor: 7, otra: "x" }, doneAt: "ayer" }), {
    id: "P-12",
    title: "Backend de turnos",
    by: { account: "a".repeat(200), floor: "7" },
    doneAt: null,
    error: null,
  });
  const before = process.env.OPENSOMA_RUN_PROJECT_TASK;
  try {
    process.env.OPENSOMA_RUN_PROJECT_TASK = JSON.stringify({ id: "P-3", title: "Pruebas", by: A });
    assert.deepEqual(projectTaskFromEnv(), { id: "P-3", title: "Pruebas", by: A, doneAt: null, error: null });
    process.env.OPENSOMA_RUN_PROJECT_TASK = "{no es json";
    assert.equal(projectTaskFromEnv(), null);
    delete process.env.OPENSOMA_RUN_PROJECT_TASK;
    assert.equal(projectTaskFromEnv(), null);
  } finally {
    if (before === undefined) delete process.env.OPENSOMA_RUN_PROJECT_TASK;
    else process.env.OPENSOMA_RUN_PROJECT_TASK = before;
  }
});

test("al terminar, la sesión da su tarea por hecha una sola vez y deja cómo salió", () => {
  const root = temp();
  try {
    const calls = [];
    const finish = (...args) => calls.push(args);
    const state = session(root);
    assert.deepEqual(closeProjectTask(root, state, { finish }), { task: "P-1", ok: true, error: null });
    assert.deepEqual(calls, [[root, "P-1", { by: A, note: `Sesión ${RUN} · rama feature/${RUN}` }]], "con el nombre de la PC que la tomó y dónde quedó el trabajo");
    const saved = loadRun(root, RUN);
    assert.ok(saved.projectTask.doneAt);
    assert.deepEqual(events(root).map((e) => [e.type, e.task, e.ok]), [["project_task", "P-1", true]]);
    // Otra vuelta (la sesión se retomó y volvió a terminar): ya está marcada
    assert.equal(closeProjectTask(root, saved, { finish }), null);
    assert.equal(calls.length, 1);
  } finally {
    clean(root);
  }
});

test("no se marca si la sesión no terminó, le quedaron tareas o no está atada a ninguna", () => {
  const root = temp();
  try {
    const finish = () => assert.fail("no tenía que marcarla");
    for (const extra of [{ status: "blocked" }, { status: "waiting_approval" }, { tasks: { "TASK-1": { status: "done" }, "TASK-2": { status: "blocked" } } }, { projectTask: null }]) {
      assert.equal(closeProjectTask(root, session(root, extra), { finish }), null);
    }
  } finally {
    clean(root);
  }
});

test("si no se pudo (sin conexión, la tomó otra PC), queda dicho en la sesión y se reintenta la próxima vez", () => {
  const root = temp();
  try {
    const state = session(root);
    const failed = closeProjectTask(root, state, {
      finish: () => {
        throw new Error("No se pudo llegar al repositorio remoto:\nfatal: unable to access");
      },
    });
    assert.deepEqual(failed, { task: "P-1", ok: false, error: "No se pudo llegar al repositorio remoto:" });
    const saved = loadRun(root, RUN);
    assert.equal(saved.projectTask.doneAt, null);
    assert.match(saved.projectTask.error, /repositorio remoto/);
    assert.equal(events(root).at(-1).ok, false);
    // Vuelve la conexión y la sesión termina de nuevo: ahora sí
    assert.equal(closeProjectTask(root, saved, { finish: () => {} }).ok, true);
    assert.equal(loadRun(root, RUN).projectTask.error, null);
  } finally {
    clean(root);
  }
});

test("con git de verdad: la tarea tomada al lanzar queda terminada en el tablero que ven las otras PCs", () => {
  const base = temp();
  const git = (cwd, ...args) => {
    const r = spawnSync("git", args, { cwd, encoding: "utf8", windowsHide: true });
    assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
  };
  try {
    const remote = join(base, "remoto.git");
    git(base, "init", "-q", "--bare", "-b", "main", remote);
    const office = (name) => {
      const dir = join(base, name);
      git(base, "clone", "-q", remote, dir);
      git(dir, "config", "user.name", name);
      git(dir, "config", "user.email", `${name}@empresa.test`);
      git(dir, "config", "commit.gpgsign", "false");
      return dir;
    };
    const a = office("oficina-a");
    const b = office("oficina-b");
    createSharedTask(b, { title: "Backend de turnos", by: { account: "beto@empresa.test", floor: "PC-OFICINA-B" } });
    // Lo que hace el panel al lanzar: toma la tarea con el id de la sesión
    const task = claimSharedTask(a, "P-1", { by: A, run: RUN });
    const state = session(a, { projectTask: cleanProjectTask({ id: task.id, title: task.title, by: task.claim }) });
    assert.equal(closeProjectTask(a, state).ok, true);
    const seen = sharedBoard(b).tasks[0];
    assert.deepEqual([seen.status, seen.doneBy.floor, seen.claim.run, seen.note], ["done", "PC-OFICINA-A", RUN, `Sesión ${RUN} · rama feature/${RUN}`]);
  } finally {
    clean(base);
  }
});
