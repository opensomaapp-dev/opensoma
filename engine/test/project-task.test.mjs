// Una sesión atada a una tarea del tablero del proyecto (`run/project-task.mjs`): al terminar, la da por hecha.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cleanProjectTask, createEngine, loadRun } from "../src/run/engine.mjs";
import { closeProjectTask, effortOf, projectTaskEvents, projectTaskFromEnv, workOf } from "../src/run/project-task.mjs";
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
    budgetUsd: null,
    budgetTokens: null,
    doneAt: null,
    error: null,
  });
  const before = process.env.OPENSOMA_RUN_PROJECT_TASK;
  try {
    process.env.OPENSOMA_RUN_PROJECT_TASK = JSON.stringify({ id: "P-3", title: "Pruebas", by: A, budgetUsd: "4.567" });
    assert.deepEqual(projectTaskFromEnv(), { id: "P-3", title: "Pruebas", by: A, budgetUsd: 4.57, budgetTokens: null, doneAt: null, error: null });
    assert.equal(cleanProjectTask({ id: "P-3", budgetUsd: -1 }).budgetUsd, null);
    // El tope en tokens: un entero mayor que cero
    assert.equal(cleanProjectTask({ id: "P-3", budgetTokens: "2500000.4" }).budgetTokens, 2500000);
    for (const bad of [0, -5, "mucho", null]) assert.equal(cleanProjectTask({ id: "P-3", budgetTokens: bad }).budgetTokens, null);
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
    const state = session(root, { costUsd: 1.5, steps: [{ tool: "claude-code", costUsd: 0.5 }, { tool: "codex", costUsd: 0.25 }, { tool: "claude-code", costUsd: 0.75 }] });
    assert.deepEqual(closeProjectTask(root, state, { finish }), { task: "P-1", ok: true, error: null });
    assert.deepEqual(calls, [[root, "P-1", { by: A, note: `Sesión ${RUN} · rama feature/${RUN}`, run: RUN, usd: 1.5, tools: { "claude-code": 1.25, codex: 0.25 }, tokens: 0, toolTokens: {}, loops: 0 }]], "con el nombre de la PC que la tomó, dónde quedó el trabajo y lo que gastó");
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
      assert.equal(closeProjectTask(root, session(root, extra), { finish, report: () => assert.fail("sin gasto no hay nada que informar") }), null);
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

test("la sesión de un frente arranca de lo último de la rama principal del repositorio, no de la rama donde quedó la carpeta", { timeout: 120000 }, async () => {
  const base = temp();
  const git = (cwd, ...args) => {
    const r = spawnSync("git", args, { cwd, encoding: "utf8", windowsHide: true });
    assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
    return r.stdout.trim();
  };
  try {
    const remote = join(base, "remoto.git");
    git(base, "init", "-q", "--bare", "-b", "main", remote);
    const office = (name) => {
      const dir = join(base, name);
      git(base, "clone", "-q", remote, dir);
      for (const [k, v] of [["user.name", name], ["user.email", `${name}@empresa.test`], ["commit.gpgsign", "false"]]) git(dir, "config", k, v);
      writeFileSync(join(dir, ".git", "info", "exclude"), "team.yaml\n.opensoma/\n");
      writeFileSync(join(dir, "team.yaml"), ["version: 1", "name: prueba", "roles:", "  analista:", "    tool: claude-code", "    produces: [spec]", "    access: write", ""].join("\n"));
      return dir;
    };
    const a = office("oficina-a");
    writeFileSync(join(a, "README.md"), "# demo\n");
    git(a, "add", "-A");
    git(a, "commit", "-qm", "inicio");
    git(a, "push", "-q", "origin", "HEAD:main");
    const b = office("oficina-b");
    // La oficina B quedó parada en la rama de una sesión vieja, con trabajo que no es de este frente…
    git(b, "checkout", "-q", "-b", "feature/vieja");
    writeFileSync(join(b, "viejo.txt"), "de otra sesión\n");
    git(b, "add", "-A");
    git(b, "commit", "-qm", "trabajo viejo");
    // …y mientras tanto la oficina A entregó su contrato a la rama principal
    writeFileSync(join(a, "contrato.md"), "# contrato\n");
    git(a, "add", "-A");
    git(a, "commit", "-qm", "contrato");
    git(a, "push", "-q", "origin", "HEAD:main");
    // Algo sin guardar en la carpeta viaja a la rama de la sesión
    writeFileSync(join(b, "nota.txt"), "sin guardar\n");

    const engine = createEngine(b, { runStep: async () => ({ ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1, exitCode: 0 }) });
    const state = await engine.start("Frente nuevo", { id: "t-fresca", projectTask: { id: "P-2", title: "Frontend", by: A } });
    assert.equal(state.baseBranch, "main");
    assert.equal(git(b, "rev-parse", "--abbrev-ref", "HEAD"), "feature/t-fresca");
    assert.ok(existsSync(join(b, "contrato.md")), "tiene lo que entregó la otra oficina");
    assert.ok(!existsSync(join(b, "viejo.txt")), "no arrastra la rama de la sesión vieja");
    assert.equal(git(b, "show", "HEAD:nota.txt"), "sin guardar", "lo que había sin guardar quedó como punto de partida");
    assert.equal(state.continuesFrom ?? null, null);
    // Sin seguimiento de la rama principal: un push de la sesión no puede caer ahí
    assert.equal(spawnSync("git", ["config", "branch.feature/t-fresca.merge"], { cwd: b, encoding: "utf8", windowsHide: true }).stdout.trim(), "");

    // Una sesión que no es de un frente sigue como siempre: desde donde está la carpeta
    git(b, "checkout", "-q", "feature/vieja");
    const other = await createEngine(b, { runStep: async () => ({ ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1, exitCode: 0 }) }).start("Otra cosa", { id: "t-comun" });
    assert.equal(other.baseBranch, "feature/vieja");
    assert.ok(existsSync(join(b, "viejo.txt")));
  } finally {
    clean(base);
  }
});

test("la sesión nueva de un ítem sigue desde la sesión de ese ítem cuyo estado se dañó: su rama y lo que tenían hecho sus tareas", { timeout: 120000 }, async () => {
  const base = temp();
  const git = (cwd, ...args) => {
    const r = spawnSync("git", args, { cwd, encoding: "utf8", windowsHide: true });
    assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
    return r.stdout.trim();
  };
  try {
    const remote = join(base, "remoto.git");
    git(base, "init", "-q", "--bare", "-b", "main", remote);
    const dir = join(base, "oficina");
    git(base, "clone", "-q", remote, dir);
    for (const [k, v] of [["user.name", "ana"], ["user.email", "ana@empresa.test"], ["commit.gpgsign", "false"]]) git(dir, "config", k, v);
    writeFileSync(join(dir, ".git", "info", "exclude"), "team.yaml\n.opensoma/\n");
    writeFileSync(join(dir, "team.yaml"), ["version: 1", "name: prueba", "roles:", "  analista:", "    tool: claude-code", "    produces: [spec]", "    access: write", ""].join("\n"));
    writeFileSync(join(dir, "README.md"), "# demo\n");
    git(dir, "add", "-A");
    git(dir, "commit", "-qm", "inicio");
    git(dir, "push", "-q", "origin", "HEAD:main");

    // La sesión que se cortó: integró algo en su rama y tenía una tarea en curso en la suya
    const LOST = "20261213-aaaa";
    git(dir, "checkout", "-q", "-b", `feature/${LOST}`);
    writeFileSync(join(dir, "integrado.txt"), "lo que ya había integrado\n");
    git(dir, "add", "-A");
    git(dir, "commit", "-qm", "Merge TASK-1");
    git(dir, "checkout", "-q", "-b", `feature/${LOST}-task-4`);
    writeFileSync(join(dir, "tarea4.txt"), "lo que tenía hecho la tarea 4\n");
    git(dir, "add", "-A");
    git(dir, "commit", "-qm", "dev: TASK-4");
    git(dir, "checkout", "-q", `feature/${LOST}`);
    const lostDir = join(dir, ".opensoma", "runs", LOST);
    mkdirSync(lostDir, { recursive: true });
    writeFileSync(join(lostDir, "state.json"), "");
    writeFileSync(join(lostDir, "launch.json"), JSON.stringify({ args: ["run", "Tarea P-2 del proyecto: el alta de clientes"], env: { OPENSOMA_RUN_ID: LOST, OPENSOMA_RUN_PROJECT_TASK: JSON.stringify({ id: "P-2", title: "Alta", by: A }) } }));
    writeFileSync(
      join(lostDir, "events.jsonl"),
      [{ type: "task", task: "TASK-1", title: "Base del servicio", status: "done" }, { type: "task", task: "TASK-4", title: "Reglas del documento", status: "running" }].map((e) => JSON.stringify(e)).join("\n") + "\n",
    );

    const runStep = async () => ({ ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1, exitCode: 0 });
    const state = await createEngine(dir, { runStep }).start("Tarea P-2 del proyecto: el alta de clientes", { id: "t-sigue", projectTask: { id: "P-2", title: "Alta", by: A } });
    assert.equal(state.baseBranch, "main", "la base sigue siendo la rama principal");
    assert.equal(git(dir, "rev-parse", "--abbrev-ref", "HEAD"), "feature/t-sigue");
    assert.ok(existsSync(join(dir, "integrado.txt")), "trae lo que la sesión cortada había integrado");
    assert.ok(existsSync(join(dir, "tarea4.txt")), "y lo que tenía hecho la tarea en curso");
    assert.equal(state.continuesFrom.id, LOST);
    assert.match(state.continuesFrom.report, /TASK-4: Reglas del documento \(running\)/);
    assert.match(state.continuesFrom.report, /planificá solo lo que falta/);

    // La sesión de otro ítem no la toma: parte de la rama principal
    const other = await createEngine(dir, { runStep }).start("Otro ítem", { id: "t-otro", projectTask: { id: "P-3", title: "Otro", by: A } });
    assert.equal(other.continuesFrom ?? null, null);
    assert.ok(!existsSync(join(dir, "integrado.txt")));
  } finally {
    clean(base);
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

test("una sesión que no terminó informa igual lo que lleva gastado; sin conexión, terminar queda en la cola", () => {
  const root = temp();
  try {
    const reports = [];
    const report = (...args) => reports.push(args);
    assert.equal(closeProjectTask(root, session(root, { status: "stopped", costUsd: 0.8, steps: [{ tool: "codex", costUsd: 0.8 }] }), { finish: () => assert.fail("no terminó"), report }), null);
    assert.deepEqual(reports, [[root, "P-1", { by: A, run: RUN, usd: 0.8, tools: { codex: 0.8 }, tokens: 0, toolTokens: {}, loops: 0 }]]);
    // El tablero devolvió el cambio como pendiente (no había conexión): la sesión lo da por hecho igual
    assert.deepEqual(closeProjectTask(root, session(root), { finish: () => ({ id: "P-1", pending: true }) }), { task: "P-1", ok: true, error: null, queued: true });
  } finally {
    clean(root);
  }
});

test("si la sesión queda esperando cupo, el frente lo dice; cuando vuelve a trabajar, se saca", () => {
  const reports = [];
  const onEvent = projectTaskEvents("/proyecto", { report: (...args) => reports.push(args) });
  const state = { id: RUN, costUsd: 2, steps: [{ tool: "codex" }], projectTask: cleanProjectTask({ id: "P-1", title: "Backend", by: A }) };
  onEvent(state, { type: "step_started" });
  // Un límite momentáneo (se reintenta en minutos) no cuenta
  onEvent(state, { type: "waiting_limit", role: "dev", tools: ["codex"], until: "2026-11-15T18:00:00.000Z", retry: 1 });
  assert.equal(reports.length, 0);
  onEvent(state, { type: "waiting_limit", role: "dev", tools: ["codex", "cursor"], until: "2026-11-15T18:00:00.000Z" });
  onEvent(state, { type: "waiting_limit", role: "dev", tools: ["codex", "cursor"], until: "2026-11-15T18:00:00.000Z" });
  assert.equal(reports.length, 1, "una sola vez");
  assert.deepEqual([reports[0][1], reports[0][2].usd, reports[0][2].stalled.tool], ["P-1", 2, "codex, cursor"]);
  assert.match(reports[0][2].stalled.text, /^dev sin cupo hasta las \d\d:\d\d$/);
  onEvent(state, { type: "step_started" });
  assert.deepEqual(reports[1][2].stalled, null);
  // Esperando a una persona: una consulta se contesta en el mismo proceso; una aprobación, en uno nuevo
  onEvent(state, { type: "person_question", text: "¿Qué base usamos?" });
  onEvent(state, { type: "person_question", text: "¿Y qué puerto?" });
  assert.deepEqual([reports.length, reports[2][2].waiting], [3, { text: "espera una respuesta" }], "una sola vez");
  onEvent(state, { type: "step_started" });
  assert.deepEqual([reports[3][2].waiting, "stalled" in reports[3][2]], [null, false]);
  onEvent(state, { type: "gate", key: "plan", message: "Aprobá el plan" });
  assert.deepEqual(reports[4][2].waiting, { text: "espera una aprobación" });
  const later = projectTaskEvents("/proyecto", { report: (...args) => reports.push(args) });
  later(state, { type: "gate_resolved", key: "plan", decision: "approved" });
  later(state, { type: "step_started" });
  assert.deepEqual([reports.length, reports[5][2].waiting], [6, null], "el proceso que retoma saca el aviso, y una sola vez");
  // Una sesión sin tarea del proyecto no avisa nada
  projectTaskEvents("/proyecto", { report: () => assert.fail("no") })({ id: RUN, projectTask: null }, { type: "waiting_limit", until: "x" });
});

test("el tope de gasto del frente frena la sesión antes del paso siguiente, y quien lanzó el motor ve sus eventos", { timeout: 120000 }, async () => {
  const root = temp();
  const sh = (...args) => spawnSync("git", args, { cwd: root, encoding: "utf8", windowsHide: true });
  try {
    sh("init", "-q", "-b", "main");
    writeFileSync(join(root, "README.md"), "# demo\n");
    sh("add", "-A");
    sh("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init");
    writeFileSync(
      join(root, "team.yaml"),
      ["version: 1", "name: prueba", "roles:", "  analista:", "    tool: claude-code", "    produces: [spec]", "    access: write", "  tech-lead:", "    tool: claude-code", "    consumes: [spec]", "    produces: [tasks]", "  dev:", "    tool: opencode", "    consumes: [tasks]", "    produces: [code]", "flow:", "  - analista -> tech-lead", "  - tech-lead -> dev", ""].join("\n"),
    );
    const ran = [];
    const seen = [];
    const engine = createEngine(root, {
      runStep: async (step) => {
        ran.push(step.roleId);
        return { ok: true, text: "RESULTADO: ok", costUsd: 0.01, durationMs: 1, exitCode: 0 };
      },
      onEvent: (state, event) => seen.push(event.type),
    });
    const state = await engine.start("Agregar suma", { id: "t-tope", projectTask: { id: "P-1", title: "Backend", by: A, budgetUsd: 0.01 } });
    assert.deepEqual(ran, ["analista"], "el paso siguiente ya no arranca");
    assert.equal(state.status, "stopped");
    assert.match(state.reason, /se alcanzó el tope de gasto de P-1 \(USD 0\.01; la sesión lleva USD 0\.01\)/);
    assert.ok(seen.includes("run_started") && seen.includes("step_started"));
  } finally {
    clean(root);
  }
});

test("la sesión le informa al tablero sus tokens, por herramienta, aunque ninguna diga cuánto costó", () => {
  const root = temp();
  try {
    const reports = [];
    const report = (...args) => reports.push(args);
    // Codex y Cursor no informan dólares: antes este frente quedaba en cero y no se informaba nada
    const state = {
      id: RUN,
      status: "stopped",
      costUsd: 0,
      tokens: 1_900_000,
      tasks: {},
      steps: [
        { tool: "codex", costUsd: null, tokens: 1_200_000 },
        { tool: "cursor", costUsd: null, tokens: 500_000 },
        { tool: "codex", costUsd: null, tokens: 200_000 },
        { tool: "kiro", costUsd: null, tokens: 0 },
      ],
      projectTask: { id: "P-1", title: "Backend", by: A, doneAt: null },
    };
    assert.equal(closeProjectTask(root, state, { report }), null, "no terminó: no se da por hecha");
    assert.deepEqual(reports, [[root, "P-1", { by: A, run: RUN, usd: 0, tools: { codex: 0, cursor: 0, kiro: 0 }, tokens: 1_900_000, toolTokens: { codex: 1_400_000, cursor: 500_000 }, loops: 0 }]]);
  } finally {
    clean(root);
  }
});

test("el tope en tokens frena la sesión de un frente, con cualquier herramienta", { timeout: 60000 }, async () => {
  const root = temp();
  const sh = (...args) => spawnSync("git", args, { cwd: root, encoding: "utf8", windowsHide: true });
  try {
    sh("init", "-q", "-b", "main");
    writeFileSync(join(root, "README.md"), "# demo\n");
    sh("add", "-A");
    sh("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init");
    // Un equipo entero con Codex: no informa dólares, así que el tope en dólares no lo frenaba nunca
    writeFileSync(
      join(root, "team.yaml"),
      ["version: 1", "name: prueba", "roles:", "  analista:", "    tool: codex", "    produces: [spec]", "    access: write", "  tech-lead:", "    tool: codex", "    consumes: [spec]", "    produces: [tasks]", "  dev:", "    tool: codex", "    consumes: [tasks]", "    produces: [code]", "flow:", "  - analista -> tech-lead", "  - tech-lead -> dev", ""].join("\n"),
    );
    const ran = [];
    const engine = createEngine(root, {
      runStep: async (step) => {
        ran.push(step.roleId);
        // Lo que deja Codex en su salida: cuánto usó, sin costo
        mkdirSync(join(step.logFile, ".."), { recursive: true });
        writeFileSync(step.logFile, JSON.stringify({ type: "turn.completed", usage: { input_tokens: 900, cached_input_tokens: 0, output_tokens: 300 } }) + "\n");
        return { ok: true, text: "RESULTADO: ok", costUsd: null, durationMs: 1, exitCode: 0 };
      },
    });
    const state = await engine.start("Agregar suma", { id: "t-tokens", projectTask: { id: "P-1", title: "Backend", by: A, budgetTokens: 1000 } });
    assert.deepEqual(ran, ["analista"], "el paso siguiente ya no arranca");
    const saved = loadRun(root, "t-tokens");
    assert.equal(saved.steps.find((s) => s.role === "analista").tokens, 1200, "los tokens del paso salen de su salida");
    assert.equal(saved.tokens, 1200);
    assert.equal(state.costUsd, 0, "en dólares no hay nada que medir");
    assert.equal(state.status, "stopped");
    assert.match(state.reason, /se alcanzó el tope de consumo de P-1 \(1\.000 tokens; la sesión lleva 1\.200\)/);
  } finally {
    clean(root);
  }
});

test("el tope de tokens del equipo detiene la sesión, también sin tablero del proyecto, y se explica cómo seguir", { timeout: 60000 }, async () => {
  const root = temp();
  const sh = (...args) => spawnSync("git", args, { cwd: root, encoding: "utf8", windowsHide: true });
  try {
    sh("init", "-q", "-b", "main");
    writeFileSync(join(root, "README.md"), "# demo\n");
    sh("add", "-A");
    sh("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init");
    writeFileSync(
      join(root, "team.yaml"),
      ["version: 1", "name: prueba", "roles:", "  analista:", "    tool: codex", "    produces: [spec]", "    access: write", "  tech-lead:", "    tool: codex", "    consumes: [spec]", "    produces: [tasks]", "flow:", "  - analista -> tech-lead", "limits:", "  max_tokens: 1000", ""].join("\n"),
    );
    const ran = [];
    const engine = createEngine(root, {
      runStep: async (step) => {
        ran.push(step.roleId);
        mkdirSync(join(step.logFile, ".."), { recursive: true });
        writeFileSync(step.logFile, JSON.stringify({ type: "turn.completed", usage: { input_tokens: 900, cached_input_tokens: 0, output_tokens: 300 } }) + "\n");
        return { ok: true, text: "RESULTADO: ok", costUsd: null, durationMs: 1, exitCode: 0 };
      },
    });
    const state = await engine.start("Agregar suma", { id: "t-tope" });
    assert.deepEqual(ran, ["analista"], "el paso siguiente ya no arranca");
    assert.equal(state.status, "stopped");
    assert.match(state.reason, /se alcanzó el tope de 1\.000 tokens de esta sesión \(limits\.max_tokens; lleva 1\.200\)/);
    const { diagnoseRun } = await import("../src/run/recovery.mjs");
    const why = diagnoseRun(root, "t-tope");
    assert.equal(why.kind, "presupuesto");
    assert.match(why.title, /tope de consumo de la sesión/);
  } finally {
    clean(root);
  }
});

test("la sesión informa cuánto de su consumo fue repetir, por rol y herramienta, y qué archivos tocó", () => {
  const steps = [
    { role: "dev", tool: "codex", task: "T-1", tokens: 100 },
    { role: "revisor", tool: "claude-code", task: "T-1", tokens: 40 },
    // El revisor la devolvió: el dev y el revisor trabajan la misma tarea otra vez
    { role: "dev", tool: "codex", task: "T-1", tokens: 60 },
    { role: "revisor", tool: "claude-code", task: "T-1", tokens: 30 },
    { role: "dev", tool: "cursor", task: "T-2", tokens: 80 },
    { tool: "codex", tokens: 5 },
  ];
  assert.deepEqual(effortOf({ steps }), {
    redoTokens: 90,
    roles: { dev: { codex: { tokens: 160, steps: 2, redo: 1 }, cursor: { tokens: 80, steps: 1, redo: 0 } }, revisor: { "claude-code": { tokens: 70, steps: 2, redo: 1 } } },
  });
  const root = temp();
  try {
    const reports = [];
    const state = { id: RUN, status: "stopped", tokens: 315, steps, tasks: {}, projectTask: cleanProjectTask({ id: "P-1", title: "Backend", by: A }) };
    closeProjectTask(root, state, { report: (...args) => reports.push(args), work: () => ({ files: ["src/a.ts"], uses: ["src/b.ts"], more: false }) });
    assert.deepEqual([reports[0][2].redoTokens, reports[0][2].roles.dev.cursor.tokens, reports[0][2].work], [90, 80, { files: ["src/a.ts"], uses: ["src/b.ts"], more: false }]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("con git de verdad: lo que tocó la sesión son los archivos que cambió su rama desde donde arrancó, sin la configuración de las herramientas", () => {
  const root = temp();
  const sh = (...args) => {
    const r = spawnSync("git", args, { cwd: root, encoding: "utf8", windowsHide: true });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  try {
    sh("init", "-q", "-b", "main");
    sh("config", "user.name", "Prueba");
    sh("config", "user.email", "prueba@empresa.test");
    sh("config", "commit.gpgsign", "false");
    mkdirSync(join(root, "src"), { recursive: true });
    writeFileSync(join(root, "src", "total.js"), "export function total(items) {\n  return items.length;\n}\n");
    writeFileSync(join(root, "src", "carrito.js"), "import { total } from './total.js';\nexport const ver = (items) => total(items);\n");
    sh("add", "-A");
    sh("commit", "-q", "-m", "inicio");
    const startSha = sh("rev-parse", "HEAD");
    sh("checkout", "-q", "-b", `feature/${RUN}`);
    writeFileSync(join(root, "src", "total.js"), "export function total(items) {\n  return items.reduce((a, i) => a + i.precio, 0);\n}\n");
    writeFileSync(join(root, "src", "nuevo.js"), "export const nuevo = 1;\n");
    mkdirSync(join(root, ".claude"), { recursive: true });
    writeFileSync(join(root, ".claude", "x.md"), "config\n");
    mkdirSync(join(root, "specs"), { recursive: true });
    writeFileSync(join(root, "specs", "plan.md"), "# plan\n");
    sh("add", "-A", "-f");
    sh("commit", "-q", "-m", "dev: total con precios");
    sh("checkout", "-q", "main");
    const work = workOf(root, { startSha, branch: `feature/${RUN}`, mode: "worktree" });
    assert.deepEqual([work.files, work.more], [["src/nuevo.js", "src/total.js"], false]);
    assert.ok(Array.isArray(work.uses));
    // Sin rama, o trabajando en la carpeta del proyecto: no se sabe
    assert.equal(workOf(root, { startSha, branch: null }), null);
    assert.equal(workOf(root, { startSha, branch: "no-existe", mode: "worktree" }), null);
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
