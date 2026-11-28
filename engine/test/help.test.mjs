// La ayuda entre oficinas (swarming): una sesión de un ítem presta tareas internas a una PC libre, y la PC libre las
// hace partiendo de la rama del ítem. Equipo agnóstico: quien arma el trabajo, quien lo hace y quien lo revisa.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEngine } from "../src/run/engine.mjs";
import { createBoard } from "../src/run/board.mjs";
import { closeHelp, helpConfig, helpTeam, helpTick, isIdle, setHelpConfig, settleHelps, stopRecovered } from "../src/run/help.mjs";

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
  revisora:
    tool: claude-code
    consumes: [code]
    produces: [review]
flow:
  - coordinadora -> redactora
  - redactora -> revisora
  - revisora -> redactora: { when: changes_requested }
`;

const git = (cwd, ...args) => {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", windowsHide: true });
  assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
};

function setup() {
  const root = mkdtempSync(join(tmpdir(), "osm-ayuda-"));
  const home = mkdtempSync(join(tmpdir(), "osm-ayuda-home-"));
  process.env.OPENSOMA_HOME = home;
  git(root, "init", "-q", "-b", "main");
  git(root, "config", "user.name", "t");
  git(root, "config", "user.email", "t@t");
  git(root, "config", "commit.gpgsign", "false");
  writeFileSync(join(root, "README.md"), "# demo\n");
  git(root, "add", "-A");
  git(root, "commit", "-qm", "init");
  writeFileSync(join(root, "team.yaml"), TEAM);
  return {
    root,
    cleanup() {
      delete process.env.OPENSOMA_HOME;
      rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
      rmSync(home, { recursive: true, force: true });
    },
  };
}

const reply = (text) => ({ ok: true, text, costUsd: 0, durationMs: 1, tokens: 100 });
const runIdOf = (step) => step.prompt.match(/^# Sesión (\S+)/m)[1];

test("la sesión de un ítem presta una tarea a una oficina libre, sigue con las demás, junta lo que vuelve y lo revisa su equipo", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    // Lo que hizo la otra oficina: una rama con su trabajo, partiendo de main
    git(root, "checkout", "-q", "-b", "feature/ayuda-pcb");
    writeFileSync(join(root, "tests.md"), "Tests que escribió la otra oficina\n");
    git(root, "add", "tests.md");
    git(root, "commit", "-qm", "ayuda");
    git(root, "checkout", "-q", "main");

    const calls = { lend: [], polls: 0, merged: [], cancel: [] };
    const help = {
      async lend(state, candidates) {
        calls.lend.push(candidates.map((c) => c.id));
        // Hay una sola oficina libre: se presta una
        return calls.lend.length === 1 ? [{ task: candidates[0].id, id: "A-1" }] : [];
      },
      async poll(state, ids) {
        calls.polls += 1;
        return ids.map((id) => (calls.polls < 2 ? { id, status: "doing", floor: "PC-B" } : { id, status: "done", floor: "PC-B", ref: "feature/ayuda-pcb", note: "Quedaron los tests" }));
      },
      async cancel(state, id) {
        calls.cancel.push(id);
        return false;
      },
      async merged(state, id) {
        calls.merged.push(id);
      },
    };
    const prompts = {};
    const engine = createEngine(root, {
      availableTools: () => ({ "claude-code": "x" }),
      help,
      helpEveryMs: 20,
      runStep: async (step) => {
        if (step.roleId === "coordinadora") {
          const b = createBoard(root);
          for (const t of ["Pantalla", "Tests", "Manual"]) b.createTask({ title: t, description: t, labels: [`run:${runIdOf(step)}`, "role:redactora"] });
          return reply("RESULTADO: ok");
        }
        const task = step.prompt.match(/TASK-\d+/)?.[0] ?? "?";
        (prompts[`${step.roleId}:${task}`] ??= []).push(step.prompt);
        if (step.roleId === "redactora") writeFileSync(join(step.cwd, `${task}.md`), `${task}\n`);
        return reply("RESULTADO: ok");
      },
    });
    const state = await engine.start("Armar la pantalla de turnos", { id: "h1", projectTask: { id: "P-3", title: "Turnos", by: { floor: "PC-A" } } });
    assert.equal(state.status, "done", state.reason);
    const lent = Object.values(state.tasks).find((t) => t.helped);
    assert.ok(lent, "una tarea volvió de la otra oficina");
    assert.deepEqual([lent.helped.id, lent.helped.floor, lent.status], ["A-1", "PC-B", "done"]);
    assert.deepEqual(calls.merged, ["A-1"], "queda avisado que se juntó");
    // Lo que hizo la otra oficina quedó en la rama de la sesión, y quien la juntó supo de dónde venía
    assert.ok(existsSync(join(root, "tests.md")));
    assert.match(prompts[`redactora:${lent.id}`].at(-1), /Esta tarea la hizo PC-B[\s\S]*Quedaron los tests/);
    // La revisora la revisó como cualquier otra
    assert.ok(prompts[`revisora:${lent.id}`]?.length);
    // Las otras dos las hizo esta sesión
    assert.equal(Object.values(state.tasks).filter((t) => !t.helped && t.status === "done").length, 2);
    const events = readFileSync(join(root, ".opensoma", "runs", "h1", "events.jsonl"), "utf8");
    assert.match(events, /"type":"help_lent"/);
    assert.match(events, /"type":"help_back"/);
  } finally {
    cleanup();
  }
});

test("lo prestado que nadie tomó lo hace la sesión cuando se queda sin otra cosa (nunca espera a una ayuda que nadie tomó)", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    let lent = false;
    const cancelled = [];
    const help = {
      async lend(state, candidates) {
        if (lent) return [];
        lent = true;
        return [{ task: candidates[0].id, id: "A-7" }];
      },
      async poll(state, ids) {
        return ids.map((id) => ({ id, status: "open" }));
      },
      async cancel(state, id) {
        cancelled.push(id);
        return true;
      },
      async merged() {},
    };
    const engine = createEngine(root, {
      availableTools: () => ({ "claude-code": "x" }),
      help,
      helpEveryMs: 20,
      runStep: async (step) => {
        if (step.roleId === "coordinadora") {
          const b = createBoard(root);
          for (const t of ["Uno", "Dos"]) b.createTask({ title: t, description: t, labels: [`run:${runIdOf(step)}`, "role:redactora"] });
          return reply("RESULTADO: ok");
        }
        if (step.roleId === "redactora") writeFileSync(join(step.cwd, `${step.prompt.match(/TASK-\d+/)[0]}.md`), "x\n");
        return reply("RESULTADO: ok");
      },
    });
    const state = await engine.start("Dos escritos", { id: "h2", projectTask: { id: "P-4", title: "Escritos", by: { floor: "PC-A" } } });
    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(cancelled, ["A-7"]);
    assert.ok(Object.values(state.tasks).every((t) => t.status === "done" && !t.helped));
  } finally {
    cleanup();
  }
});

test("lo prestado que tomó una PC que dejó de dar señales lo recupera la sesión cuando se queda sin otra cosa", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    let lent = false;
    const cancelled = [];
    const events = [];
    const help = {
      async lend(state, candidates) {
        if (lent) return [];
        lent = true;
        return [{ task: candidates[0].id, id: "A-8" }];
      },
      // La tomó PC-B y no avisa más (se cerró opensoma, su sesión espera a alguien que no está)
      async poll(state, ids) {
        return ids.map((id) => ({ id, status: "doing", floor: "PC-B", stale: true }));
      },
      async cancel(state, id, opts) {
        cancelled.push([id, opts?.stale]);
        return true;
      },
      async merged() {},
    };
    const engine = createEngine(root, {
      availableTools: () => ({ "claude-code": "x" }),
      help,
      helpEveryMs: 20,
      onEvent: (_s, e) => events.push(e),
      runStep: async (step) => {
        if (step.roleId === "coordinadora") {
          const b = createBoard(root);
          for (const t of ["Uno", "Dos"]) b.createTask({ title: t, description: t, labels: [`run:${runIdOf(step)}`, "role:redactora"] });
          return reply("RESULTADO: ok");
        }
        if (step.roleId === "redactora") writeFileSync(join(step.cwd, `${step.prompt.match(/TASK-\d+/)[0]}.md`), "x\n");
        return reply("RESULTADO: ok");
      },
    });
    const state = await engine.start("Dos escritos", { id: "h3", projectTask: { id: "P-5", title: "Escritos", by: { floor: "PC-A" } } });
    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(cancelled, [["A-8", true]]);
    assert.ok(Object.values(state.tasks).every((t) => t.status === "done" && !t.helped && !t.lent));
    const back = events.find((e) => e.type === "help_returned");
    assert.equal(back?.floor, "PC-B");
    assert.match(back.reason, /no daba señales/);
  } finally {
    cleanup();
  }
});

test("una sesión que no es de un ítem (o sin la ayuda conectada) no presta nada", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    let asked = 0;
    const help = { lend: async () => (asked++, []), poll: async () => [], cancel: async () => false, merged: async () => {} };
    const engine = createEngine(root, {
      availableTools: () => ({ "claude-code": "x" }),
      help,
      helpEveryMs: 1,
      runStep: async (step) => {
        if (step.roleId === "coordinadora") {
          const b = createBoard(root);
          for (const t of ["Uno", "Dos"]) b.createTask({ title: t, description: t, labels: [`run:${runIdOf(step)}`, "role:redactora"] });
        }
        if (step.roleId === "redactora") writeFileSync(join(step.cwd, `${step.prompt.match(/TASK-\d+/)[0]}.md`), "x\n");
        return reply("RESULTADO: ok");
      },
    });
    const state = await engine.start("Dos escritos", { id: "h3" });
    assert.equal(state.status, "done", state.reason);
    assert.equal(asked, 0);
  } finally {
    cleanup();
  }
});

test("la PC que ayuda hace solo la tarea prestada, partiendo de la rama del ítem, y al terminar la sube y avisa", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    // La rama del ítem en la otra oficina (acá ya está; en la vida real se baja del remoto)
    git(root, "checkout", "-q", "-b", "feature/20261124-dueno");
    writeFileSync(join(root, "pantalla.md"), "Lo que ya hizo la otra oficina\n");
    git(root, "add", "pantalla.md");
    git(root, "commit", "-qm", "pantalla");
    const sha = git(root, "rev-parse", "HEAD");
    git(root, "checkout", "-q", "main");
    const roles = [];
    const alive = [];
    const engine = createEngine(root, {
      availableTools: () => ({ "claude-code": "x" }),
      // Mientras trabaja, avisa que sigue (así la dueña no la recupera)
      help: { alive: async (s) => alive.push(s.help.id) },
      runStep: async (step) => {
        roles.push(step.roleId);
        if (step.roleId === "redactora") {
          assert.ok(existsSync(join(step.cwd, "pantalla.md")), "parte de lo que ya tenía el ítem");
          assert.match(step.prompt, /Escribir los tests de la pantalla/);
          writeFileSync(join(step.cwd, "tests.md"), "tests\n");
        }
        return reply("RESULTADO: ok");
      },
    });
    const help = { id: "A-2", item: "P-3", task: "TASK-4", title: "Tests", text: "Escribir los tests de la pantalla", role: "redactora", owner: "PC-A", base: "feature/20261124-dueno", sha };
    const state = await engine.start("Ayuda a PC-A: TASK-4 de P-3", { id: "h4", help });
    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(roles, ["redactora", "revisora"], "no planifica: hace la tarea y la revisa su equipo");
    assert.equal(state.help.id, "A-2");
    assert.ok(alive.length >= 1 && alive.every((id) => id === "A-2"), "avisa que sigue");
    assert.equal(git(root, "show", `${state.branch}:tests.md`), "tests");
    // Al terminar: sube la rama y le avisa al tablero, una sola vez
    const finished = [];
    const pushed = [];
    const by = { floor: "PC-B" };
    const r = closeHelp(root, state, { by, push: (_root, branch) => (pushed.push(branch), { sha: "abcdef1234" }), finish: (_root, id, args) => finished.push({ id, ...args }) });
    assert.deepEqual(r, { id: "A-2", ok: true, error: null });
    assert.deepEqual(pushed, [state.branch]);
    assert.deepEqual([finished[0].id, finished[0].ok, finished[0].branch, finished[0].sha, finished[0].run, finished[0].by], ["A-2", true, state.branch, "abcdef1234", "h4", by]);
    const again = JSON.parse(readFileSync(join(root, ".opensoma", "runs", "h4", "state.json"), "utf8"));
    assert.equal(closeHelp(root, again, { by, push: () => ({ sha: "x" }), finish: () => assert.fail("no se avisa dos veces") }), null);
  } finally {
    cleanup();
  }
});

test("con qué equipo ayuda: automático (uno con ese rol) o manual (el que elige la persona); si no hay, se le dice qué hacer", () => {
  const { root, cleanup } = setup();
  try {
    assert.deepEqual(helpConfig(root), { on: false, mode: "auto", team: null }, "apagada de entrada");
    const h = { id: "A-1", item: "P-3", task: "TASK-4", role: "redactora", team: "autonomo", packs: [], owner: { floor: "PC-A" } };
    assert.deepEqual(helpTeam(root, h, { on: true, mode: "auto", team: null }), { team: "autonomo" });
    const java = { ...h, role: "dev-java", team: "backend-java", packs: ["java"] };
    assert.match(helpTeam(root, java, { on: true, mode: "auto", team: null }).needs, /rol dev-java[\s\S]*backend-java[\s\S]*pack java[\s\S]*Manual/);
    assert.match(helpTeam(root, h, { on: true, mode: "manual", team: null }).needs, /elegí con qué equipo/);
    assert.deepEqual(helpTeam(root, java, { on: true, mode: "manual", team: "autonomo" }), { team: "autonomo" }, "en manual manda la persona");
    assert.throws(() => setHelpConfig(root, { team: "no-existe" }), /No hay un equipo/);
    assert.deepEqual(setHelpConfig(root, { on: true, mode: "manual", team: "autonomo" }), { on: true, mode: "manual", team: "autonomo" });
  } finally {
    cleanup();
  }
});

test("la PC libre se ofrece, toma una ayuda y devuelve qué lanzar; ocupada o apagada, no", () => {
  const { root, cleanup } = setup();
  try {
    const by = { floor: "PC-B", account: null };
    const tasks = [
      { id: "P-1", title: "De la tercera", status: "doing", claim: { floor: "PC-C" }, dependsOn: [] },
      { id: "P-2", title: "Lo que sigue", status: "todo", dependsOn: ["P-1"] },
      { id: "P-3", title: "De otra", status: "doing", claim: { floor: "PC-A" }, dependsOn: [] },
    ];
    // Lo terminado sin cerrar ya destraba lo que sigue: con P-1 terminado, PC-B puede tomar P-2 y no está libre
    assert.equal(isIdle(root, { tasks: tasks.map((t) => (t.id === "P-1" ? { ...t, status: "done", sprint: null } : t)) }, "PC-B", { active: () => null }), false);
    const open = { id: "A-1", item: "P-3", task: "TASK-4", title: "Tests", text: "Escribir tests", role: "redactora", team: "autonomo", packs: [], owner: { floor: "PC-A", run: "20261124-aaaa" }, status: "open", base: "feature/20261124-aaaa", sha: "abcdef1234" };
    const board = { shared: true, offline: false, tasks, helps: [open], helpers: {} };
    const offers = [];
    const taken = [];
    const deps = { board: () => board, offer: (_r, a) => offers.push(a.idle), take: (_r, id, a) => (taken.push([id, a.run]), open), active: () => null };
    assert.deepEqual(helpTick(root, { by, run: "20261124-bbbb" }, deps), { idle: false }, "apagada: no se ofrece");
    assert.deepEqual(offers, []);
    setHelpConfig(root, { on: true });
    // P-2 espera a P-1, que no terminó: no hay nada que tomar, está libre
    assert.equal(isIdle(root, board, "PC-B", { active: () => null }), true);
    const r = helpTick(root, { by, run: "20261124-bbbb" }, deps);
    assert.deepEqual(offers, [true]);
    assert.deepEqual(taken, [["A-1", "20261124-bbbb"]]);
    assert.equal(r.launch.run, "20261124-bbbb");
    assert.equal(r.launch.team, "autonomo");
    assert.deepEqual([r.launch.help.id, r.launch.help.owner, r.launch.help.sha], ["A-1", "PC-A", "abcdef1234"]);
    assert.match(r.launch.order, /Ayuda a PC-A: TASK-4 de P-3/);
    // Con una sesión trabajando no está libre (y deja de ofrecerse)
    board.helpers = { "PC-B": { idle: true } };
    assert.deepEqual(helpTick(root, { by, run: "20261124-xxxx" }, { ...deps, active: () => ({ id: "otra" }) }), { idle: false });
    assert.deepEqual(offers, [true, false]);
  } finally {
    cleanup();
  }
});

test("una ayuda que esta PC tomó y nunca arrancó vuelve a la dueña (no la espera para siempre)", () => {
  const { root, cleanup } = setup();
  try {
    const dir = join(root, ".opensoma", "runs", "20261124-cccc");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "cli.log"), "$ opensoma run Ayuda\n  ✗ No se pudo bajar la rama feature/x de la otra oficina\n");
    const old = new Date(Date.now() - 10 * 60_000).toISOString();
    const fresh = new Date().toISOString();
    const helps = [
      { id: "A-1", status: "doing", helper: { floor: "PC-B", run: "20261124-cccc", at: old } },
      { id: "A-2", status: "doing", helper: { floor: "PC-B", run: "20261124-dddd", at: fresh } },
      { id: "A-3", status: "doing", helper: { floor: "PC-C", run: "20261124-eeee", at: old } },
    ];
    const finished = [];
    settleHelps(root, { helps }, { floor: "PC-B" }, { finish: (_r, id, a) => finished.push([id, a.ok, a.note]) });
    assert.deepEqual(finished, [["A-1", false, "la sesión de ayuda no arrancó: No se pudo bajar la rama feature/x de la otra oficina"]], "la recién tomada todavía puede arrancar; la de otra PC no es de esta");
  } finally {
    cleanup();
  }
});

test("una ayuda que la dueña recuperó: la sesión de esta PC se detiene y no se intenta entregar", async () => {
  const { root, cleanup } = setup();
  try {
    const write = (id, status, helpId) => {
      const dir = join(root, ".opensoma", "runs", id);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "state.json"), JSON.stringify({ id, status, help: { id: helpId } }));
    };
    write("20261124-ffff", "running", "A-4");
    write("20261124-gggg", "blocked", "A-5");
    const helps = [
      { id: "A-4", status: "cancelled", owner: { floor: "PC-A" }, helper: { floor: "PC-B", run: "20261124-ffff" } },
      { id: "A-5", status: "cancelled", owner: { floor: "PC-A" }, helper: { floor: "PC-B", run: "20261124-gggg" } },
      { id: "A-6", status: "cancelled", owner: { floor: "PC-A" }, helper: { floor: "PC-C", run: "20261124-hhhh" } },
    ];
    const stopped = [];
    const stopping = stopRecovered(root, { helps }, { floor: "PC-B" }, { stop: async (_r, id) => stopped.push(id) });
    await Promise.all(stopping);
    assert.deepEqual(stopped, ["20261124-ffff"], "solo se detiene la que sigue trabajando");
    for (const id of ["20261124-ffff", "20261124-gggg"]) {
      const s = JSON.parse(readFileSync(join(root, ".opensoma", "runs", id, "state.json"), "utf8"));
      assert.ok(s.helpClosed && s.helpRecovered, id);
    }
    assert.deepEqual(stopRecovered(root, { helps }, { floor: "PC-B" }, { stop: () => assert.fail("una vez") }), []);
  } finally {
    cleanup();
  }
});
