// Todo agente que no planifica trabaja con las tareas que le asigna la planificación (la etapa dice cuándo); el que no
// tiene, se las pide a quien reparte. Sin ninguna marca de «recibe tareas» (`consumes: [tasks]`).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEngine, planTeam } from "../src/run/engine.mjs";
import { createBoard } from "../src/run/board.mjs";
import { parseTeamYaml } from "../src/team/spec.mjs";

const TEAM = `
version: 1
name: estudio
roles:
  coordinador:
    tool: claude-code
    stage: plan
    produces: [tasks]
  redactor:
    tool: claude-code
    stage: task
    description: Redacta los escritos
    produces: [escrito]
  investigador:
    tool: claude-code
    stage: task
    description: Busca antecedentes
    produces: [antecedentes]
  revisor:
    tool: claude-code
    stage: task
    consumes: [escrito]
    produces: [revision]
  archivista:
    tool: claude-code
    stage: close
    description: Arma la carpeta final
    produces: [carpeta]
flow:
  - coordinador -> redactor
  - coordinador -> investigador
  - redactor -> revisor
  - revisor -> redactor: { when: changes_requested }
limits:
  max_parallel: 1
`;

test("planTeam: todos los de «Por cada tarea» hacen tareas; el que recibe el trabajo de otro va en fila", () => {
  const plan = planTeam(parseTeamYaml(TEAM));
  assert.deepEqual(plan.taskRoles.slice(0, 2).sort(), ["investigador", "redactor"]);
  assert.equal(plan.taskRoles.at(-1), "revisor");
  assert.deepEqual([...plan.chained], ["revisor"]);
  assert.deepEqual(plan.assignable.sort(), ["archivista", "investigador", "redactor", "revisor"]);
  assert.equal(plan.taskProducer, "coordinador");
});

test("quien no tiene tareas se las pide a quien reparte; el de cierre hace las que le dejaron", { timeout: 120000 }, async () => {
  const root = mkdtempSync(join(tmpdir(), "osm-assign-"));
  const sh = (cmd, args) => spawnSync(cmd, args, { cwd: root, encoding: "utf8", windowsHide: true });
  try {
    sh("git", ["init", "-q", "-b", "main"]);
    writeFileSync(join(root, "README.md"), "# demo\n");
    sh("git", ["add", "-A"]);
    sh("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init"]);
    writeFileSync(join(root, "team.yaml"), TEAM);

    const turns = { coordinador: 0 };
    const prompts = [];
    const worked = [];
    const fakeRunStep = async (step) => {
      const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
      const taskId = step.prompt.match(/## Tu tarea: (TASK-\d+)/)?.[1];
      if (step.roleId === "coordinador") {
        turns.coordinador += 1;
        prompts.push(step.prompt);
        const b = createBoard(root);
        // Primera vuelta: solo le da trabajo al redactor; cuando se lo piden, al investigador y al archivista
        if (turns.coordinador === 1) b.createTask({ title: "demanda", description: "la demanda", labels: [`run:${runId}`, "role:redactor"] });
        else {
          b.createTask({ title: "antecedentes", description: "fallos parecidos", labels: [`run:${runId}`, "role:investigador"] });
          b.createTask({ title: "carpeta", description: "la carpeta final", labels: [`run:${runId}`, "role:archivista"] });
        }
      } else {
        worked.push([step.roleId, taskId ?? null]);
        writeFileSync(join(step.cwd, `${step.roleId}-${worked.length}.txt`), "ok\n");
      }
      return { ok: true, text: "RESULTADO: ok", costUsd: 0.01, durationMs: 1, exitCode: 0 };
    };

    const engine = createEngine(root, { runStep: fakeRunStep });
    const state = await engine.start("Preparar la demanda", { id: "a1" });
    assert.equal(state.status, "done", state.reason);

    // La primera vez reparte a quién le toca cada cosa, sin marcas: todos los que no planifican
    assert.match(prompts[0], /`role:redactor` · Por cada tarea — Redacta los escritos/);
    assert.match(prompts[0], /`role:investigador` · Por cada tarea/);
    assert.match(prompts[0], /`role:archivista` · Cierre/);
    assert.match(prompts[0], /`role:revisor` · recibe lo de `redactor`/);
    // El investigador y el archivista no tenían tareas: se las pidieron (el revisor no: recibe las del redactor)
    assert.equal(turns.coordinador, 2);
    const asked = prompts[1].split("### De opensoma")[1] ?? "";
    assert.match(asked, /`role:investigador` \(Por cada tarea\)/);
    assert.match(asked, /`role:archivista` \(Cierre\)/);
    assert.doesNotMatch(asked, /`role:revisor`/);

    // Cada uno trabajó lo suyo; el revisor, lo del redactor; el archivista, la tarea que le dejaron
    const roleOf = (id) => Object.values(state.tasks).find((t) => t.id === id)?.role;
    assert.ok(worked.some(([r, t]) => r === "investigador" && roleOf(t) === "investigador"));
    assert.ok(worked.some(([r, t]) => r === "revisor" && roleOf(t) === "redactor"));
    const board = createBoard(root);
    const carpeta = board.listRunTasks("a1").find((t) => t.title === "carpeta");
    assert.equal(state.closeTasks.archivista, carpeta.id, "usa la tarea que le dejó la planificación");
    assert.equal(board.listRunTasks("a1").find((t) => t.id === carpeta.id).status, "done");
  } finally {
    spawnSync("git", ["worktree", "prune"], { cwd: root });
    rmSync(root, { recursive: true, force: true });
  }
});
