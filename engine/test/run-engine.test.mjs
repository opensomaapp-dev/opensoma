import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { createEngine, planTeam } from "../src/run/engine.mjs";
import { createBoard } from "../src/run/board.mjs";
import { parseTeamYaml } from "../src/team/spec.mjs";
import { resolveExecutable, runCli } from "../src/lib/workflow-tools.mjs";
import { planCloseTasks } from "./fixtures/plan-tasks.mjs";

const TEAM = `
version: 1
name: prueba
workspace: worktrees   # este test cubre el modo opcional con copias aisladas y devs en paralelo
roles:
  analista:
    tool: claude-code
    produces: [spec]
    access: write
  tech-lead:
    tool: claude-code
    consumes: [spec]
    produces: [tasks]
  dev:
    tool: opencode
    replicas: 2
    consumes: [tasks]
    produces: [code]
  reviewer:
    tool: claude-code
    consumes: [code]
    produces: [review]
flow:
  - analista -> tech-lead
  - tech-lead -> dev
  - dev -> reviewer
  - reviewer -> dev: { when: changes_requested }
gates:
  - after: analista
limits:
  max_attempts_per_task: 3
`;

// El tablero es nativo de opensoma: no hace falta instalar nada
const hasBacklog = true;

test("planTeam separa nivel corrida y pipeline por tarea", () => {
  const plan = planTeam(parseTeamYaml(TEAM));
  assert.deepEqual(plan.runLevel, ["analista", "tech-lead"]);
  assert.equal(plan.taskRole, "dev");
  assert.equal(plan.taskProducer, "tech-lead");
  assert.deepEqual([...plan.pipeline].sort(), ["dev", "reviewer"]);
});

test("corrida completa: aprobación, tareas en paralelo, vuelta del reviewer y merge", { skip: !hasBacklog && "backlog no instalado", timeout: 180000 }, async () => {
  const root = mkdtempSync(join(tmpdir(), "osm-run-"));
  const sh = (cmd, args) => spawnSync(cmd, args, { cwd: root, encoding: "utf8", windowsHide: true });
  try {
    sh("git", ["init", "-q", "-b", "main"]);
    writeFileSync(join(root, "README.md"), "# demo\n");
    sh("git", ["add", "-A"]);
    sh("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init"]);
    writeFileSync(join(root, "team.yaml"), TEAM);

    const reviews = {};
    const fakeRunStep = async (step) => {
      const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
      const taskId = step.prompt.match(/## Tu tarea: (TASK-\d+)/)?.[1];
      let text = "RESULTADO: ok";
      step.onActivity?.({ kind: "tool", text: `write ${step.cwd}\\archivo.txt` });
      if (step.roleId === "analista") writeFileSync(join(step.cwd, "spec.md"), "# spec\n");
      if (step.roleId === "tech-lead") {
        const b = createBoard(root);
        for (const t of ["Suma", "Resta"]) {
          b.createTask({ title: t, description: `Implementar ${t}`, labels: [`run:${runId}`, "role:dev"], acceptance: ["anda"] });
        }
        // Pasó en una corrida real: un agente crea una tarea para alguien de planificación. No debe ejecutarse (los
        // que planifican no hacen tareas del tablero)
        b.createTask({ title: "Revisión extra", description: "creada por error", labels: [`run:${runId}`, "role:analista"] });
        planCloseTasks(root, runId, step.prompt);
      }
      if (step.roleId === "dev") {
        const fixed = step.prompt.includes("## Devoluciones");
        writeFileSync(join(step.cwd, `${taskId}.txt`), fixed ? "corregido\n" : "primera versión\n");
      }
      if (step.roleId === "reviewer") {
        assert.match(step.prompt, /```diff/, "el reviewer recibe el diff");
        reviews[taskId] = (reviews[taskId] ?? 0) + 1;
        text = reviews[taskId] === 1 ? "Falta manejar negativos.\nRESULTADO: changes_requested" : "Bien.\nRESULTADO: ok";
      }
      return { ok: true, text, costUsd: 0.01, durationMs: 1, exitCode: 0 };
    };

    const engine = createEngine(root, { runStep: fakeRunStep });
    let state = await engine.start("Agregar suma y resta", { id: "t1" });
    assert.equal(state.status, "waiting_approval");
    assert.equal(state.gate.key, "analista");

    state = await engine.approve("t1");
    assert.equal(state.status, "done", state.reason);

    const tasks = Object.values(state.tasks);
    assert.equal(tasks.length, 2);
    assert.ok(tasks.every((t) => t.status === "done"));
    assert.deepEqual(Object.values(reviews), [2, 2]);

    // La rama de integración tiene el spec y el código corregido; main no se tocó
    const integ = state.integrationDir;
    // trim: con core.autocrlf el merge puede traer CRLF
    assert.equal(readFileSync(join(integ, "spec.md"), "utf8").trim(), "# spec");
    for (const t of tasks) assert.equal(readFileSync(join(integ, `${t.id}.txt`), "utf8").trim(), "corregido");
    assert.equal(existsSync(join(root, "spec.md")), false);
    assert.equal(sh("git", ["rev-parse", "--abbrev-ref", "HEAD"]).stdout.trim(), "main");

    const board = createBoard(root).listRunTasks("t1");
    assert.ok(board.filter((t) => t.labels.includes("role:dev")).every((t) => t.status === "done"));
    assert.equal(board.find((t) => t.title === "Revisión extra").status, "todo", "la tarea para alguien de planificación no se ejecuta");
    assert.ok(Math.abs(state.costUsd - state.steps.length * 0.01) < 1e-9);

    // Eventos para el panel en vivo
    const events = readFileSync(join(root, ".opensoma/runs/t1/events.jsonl"), "utf8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l));
    const types = new Set(events.map((e) => e.type));
    for (const t of ["run_started", "step_started", "activity", "step_finished", "gate", "gate_resolved", "task", "handoff", "run_status"]) {
      assert.ok(types.has(t), `falta el evento ${t}`);
    }
    const act = events.find((e) => e.type === "activity");
    assert.equal(act.text, "write archivo.txt", "las rutas se muestran relativas al worktree");
    assert.equal(events.filter((e) => e.type === "handoff").length, 2);
    const stepIds = events.filter((e) => e.type === "step_started").map((e) => e.step);
    assert.equal(new Set(stepIds).size, stepIds.length, "cada paso tiene un número único aunque corran en paralelo");
    assert.equal(events.at(-1).status, "done");
    assert.ok(state.teamSnapshot.roles.some((r) => r.id === "reviewer"));
  } finally {
    spawnSync("git", ["worktree", "prune"], { cwd: root });
    rmSync(join(dirname(root), `${basename(root)}-opensoma`), { recursive: true, force: true });
    rmSync(root, { recursive: true, force: true });
  }
});
