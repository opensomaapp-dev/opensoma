// La ayuda entre oficinas con git de verdad: dos PCs y un remoto. La sesión del ítem presta, la otra PC toma la ayuda,
// la hace partiendo de la rama del ítem (que baja del remoto), la sube y avisa; la dueña la ve volver con su rama.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEngine } from "../src/run/engine.mjs";
import { HELP_STALE_MS, aliveHelp, cancelHelp, claimSharedTask, createSharedTask, finishHelp, lendTask, sharedBoard, takeHelp } from "../src/board/shared.mjs";
import { closeHelp, helpDeps, helpTick, setHelpConfig } from "../src/run/help.mjs";

const TEAM = `
version: 1
name: autonomo
roles:
  coordinadora:
    tool: claude-code
    produces: [tasks]
  redactora:
    tool: claude-code
    consumes: [tasks]
    produces: [code]
flow:
  - coordinadora -> redactora
`;

const git = (cwd, ...args) => {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", windowsHide: true });
  assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
};

function twoOffices() {
  const base = mkdtempSync(join(tmpdir(), "opensoma-ayuda-"));
  const home = mkdtempSync(join(tmpdir(), "opensoma-ayuda-home-"));
  process.env.OPENSOMA_HOME = home;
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
  writeFileSync(join(a, "README.md"), "# App\n");
  git(a, "add", "-A");
  git(a, "commit", "-q", "-m", "inicio");
  git(a, "push", "-q", "origin", "HEAD:main");
  const b = office("oficina-b");
  writeFileSync(join(b, "team.yaml"), TEAM);
  return {
    a,
    b,
    cleanup() {
      delete process.env.OPENSOMA_HOME;
      rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
      rmSync(home, { recursive: true, force: true });
    },
  };
}
const A = { account: "ana@empresa.test", floor: "PC-A" };
const B = { account: "beto@empresa.test", floor: "PC-B" };

test("el tablero: prestar, tomar, terminar y juntar; quién puede cada cosa; lo que gastó la ayuda suma al ítem", () => {
  const { a, b, cleanup } = twoOffices();
  try {
    createSharedTask(a, { title: "Turnos", by: A });
    assert.throws(() => lendTask(a, { by: A, item: "P-1", run: "20261124-aaaa", task: "TASK-2", base: "feature/20261124-aaaa", sha: "abcdef1" }), /no lo está trabajando esta PC/);
    claimSharedTask(a, "P-1", { by: A, run: "20261124-aaaa" });
    const h = lendTask(a, { by: A, item: "P-1", run: "20261124-aaaa", task: "TASK-2", title: "Tests", text: "Escribir tests", role: "dev", team: "backend", packs: ["java"], base: "feature/20261124-aaaa", sha: "abcdef1" });
    assert.deepEqual([h.id, h.status, h.owner.floor], ["A-1", "open", "PC-A"]);
    assert.equal(lendTask(a, { by: A, item: "P-1", run: "20261124-aaaa", task: "TASK-2", base: "feature/20261124-aaaa", sha: "abcdef1" }).id, "A-1", "prestar dos veces la misma no duplica");
    assert.throws(() => takeHelp(a, "A-1", { by: A }), /de esta misma PC/);
    takeHelp(b, "A-1", { by: B, run: "20261124-bbbb" });
    assert.throws(() => takeHelp(b, "A-1", { by: { floor: "PC-C" } }), /ya la tomó PC-B/);
    assert.throws(() => cancelHelp(a, "A-1", { by: A }), /ya la tomó PC-B/, "tomada, sigue la otra PC");
    assert.throws(() => cancelHelp(a, "A-1", { by: A, stale: true }), /ya la tomó PC-B/, "da señales: no se recupera");
    assert.throws(() => aliveHelp(a, "A-1", { by: A }), /la está haciendo PC-B/);
    aliveHelp(b, "A-1", { by: B });
    assert.ok(sharedBoard(a).helps[0].helper.seen, "quien ayuda avisa que sigue");
    assert.throws(() => finishHelp(a, "A-1", { by: A, ok: true, branch: "feature/x" }), /la está haciendo PC-B/);
    finishHelp(b, "A-1", { by: B, ok: true, branch: "feature/20261124-bbbb", sha: "1234567", note: "listo", run: "20261124-bbbb", tokens: 5000 });
    const board = sharedBoard(a);
    assert.deepEqual([board.helps[0].status, board.helps[0].result.branch], ["done", "feature/20261124-bbbb"]);
    assert.equal(board.tasks[0].spent.tokens, 5000, "lo que gastó la ayuda suma al ítem");
    assert.deepEqual(board.costs.offices.map((o) => o.floor), ["PC-B"]);
    // En la línea de tiempo del proyecto (la más nueva primero)
    assert.deepEqual(board.insight.timeline.map((e) => e.kind).filter((k) => k.startsWith("help")), ["help_done", "help_taken", "help_lent"]);
  } finally {
    cleanup();
  }
});

test("de punta a punta: la dueña presta, la otra PC baja la rama del ítem, hace la tarea, la sube, y la dueña la ve volver", { timeout: 180000 }, async () => {
  const { a, b, cleanup } = twoOffices();
  try {
    createSharedTask(a, { title: "Turnos", by: A });
    claimSharedTask(a, "P-1", { by: A, run: "20261124-aaaa" });
    // La sesión dueña ya trabajó algo en su rama
    git(a, "checkout", "-q", "-b", "feature/20261124-aaaa");
    writeFileSync(join(a, "pantalla.md"), "pantalla\n");
    git(a, "add", "pantalla.md");
    git(a, "commit", "-q", "-m", "pantalla");
    // Las dos PCs con la ayuda prendida; B se ofrece (terminó lo suyo)
    setHelpConfig(a, { on: true });
    setHelpConfig(b, { on: true });
    assert.deepEqual(helpTick(b, { by: B, run: "20261124-nnnn" }, { active: () => null }), { idle: true });
    assert.ok(sharedBoard(a).helpers["PC-B"], "B figura libre");

    const owner = { id: "20261124-aaaa", team: "autonomo", branch: "feature/20261124-aaaa", projectTask: { id: "P-1", by: A } };
    const deps = helpDeps(a);
    const lent = await deps.lend(owner, [{ id: "TASK-2", title: "Tests", role: "redactora", text: "Escribir los tests" }, { id: "TASK-3", title: "Otra", role: "redactora", text: "x" }]);
    assert.deepEqual(lent, [{ task: "TASK-2", id: "A-1" }], "una oficina libre: una tarea prestada");
    assert.ok(git(a, "ls-remote", "origin", "refs/heads/feature/20261124-aaaa"), "la rama del ítem quedó en el remoto");

    // B la toma y la hace con su equipo (automático: tiene uno con ese rol)
    const tick = helpTick(b, { by: B, run: "20261124-bbbb" }, { active: () => null });
    assert.equal(tick.launch.run, "20261124-bbbb");
    assert.equal(tick.launch.team, "autonomo");
    const engine = createEngine(b, {
      availableTools: () => ({ "claude-code": "x" }),
      runStep: async (step) => {
        assert.equal(step.roleId, "redactora");
        writeFileSync(join(step.cwd, "tests.md"), "tests\n");
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1, tokens: 300 };
      },
    });
    const state = await engine.start(tick.launch.order, { id: tick.launch.run, team: tick.launch.team, help: tick.launch.help });
    assert.equal(state.status, "done", state.reason);
    const closed = closeHelp(b, state, { by: B });
    assert.deepEqual(closed, { id: "A-1", ok: true, error: null });

    // La dueña la ve volver: con la rama en el remoto, para juntarla
    const back = await deps.poll(owner, ["A-1"]);
    assert.deepEqual(back, [{ id: "A-1", status: "done", floor: "PC-B", ref: "origin/feature/20261124-bbbb", note: back[0].note, stale: false }]);
    git(a, "fetch", "-q", "origin");
    assert.equal(git(a, "show", "origin/feature/20261124-bbbb:tests.md"), "tests");
    assert.equal(git(a, "show", "origin/feature/20261124-bbbb:pantalla.md"), "pantalla", "partió de lo que ya tenía el ítem");
    await deps.merged(owner, "A-1");
    assert.equal(sharedBoard(a).helps[0].status, "merged");
  } finally {
    cleanup();
  }
});

test("una ayuda tomada por una PC que dejó de dar señales: la dueña la recupera, y la otra PC ya no la puede entregar", () => {
  const { a, b, cleanup } = twoOffices();
  const realNow = Date.now;
  try {
    createSharedTask(a, { title: "Turnos", by: A });
    claimSharedTask(a, "P-1", { by: A, run: "20261124-aaaa" });
    lendTask(a, { by: A, item: "P-1", run: "20261124-aaaa", task: "TASK-2", base: "feature/20261124-aaaa", sha: "abcdef1" });
    takeHelp(b, "A-1", { by: B, run: "20261124-bbbb" });
    // Pasan más de HELP_STALE_MS sin avisos
    const later = realNow() + HELP_STALE_MS + 60_000;
    Date.now = () => later;
    const h = cancelHelp(a, "A-1", { by: A, stale: true });
    assert.equal(h.status, "cancelled");
    assert.match(h.result.note, /PC-B no daba señales/);
    assert.throws(() => finishHelp(b, "A-1", { by: B, ok: true, branch: "feature/20261124-bbbb", sha: "1234567" }), /ya no está en curso/);
  } finally {
    Date.now = realNow;
    cleanup();
  }
});
