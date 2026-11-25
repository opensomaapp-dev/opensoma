import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEngine, planTeam } from "../src/run/engine.mjs";
import { createBoard } from "../src/run/board.mjs";
import { parseTeamYaml } from "../src/team/spec.mjs";
import { resolveExecutable, runCli } from "../src/lib/workflow-tools.mjs";
import { planCloseTasks } from "./fixtures/plan-tasks.mjs";

// Proyecto completo: 3 servicios + UI. Dos devs de backend a la vez, uno de frontend, un reviewer para todos.
const TEAM = `
version: 1
name: plataforma
roles:
  tech-lead:
    tool: claude-code
    produces: [tasks]
  dev-backend:
    tool: claude-code
    description: Servicios Java en services/
    replicas: 2
    consumes: [tasks]
    produces: [code]
  dev-frontend:
    tool: cursor
    description: UI React en ui/
    consumes: [tasks]
    produces: [code]
  reviewer:
    tool: claude-code
    consumes: [code]
    produces: [review]
flow:
  - tech-lead -> dev-backend
  - tech-lead -> dev-frontend
  - dev-backend -> reviewer
  - dev-frontend -> reviewer
  - reviewer -> dev-backend: { when: changes_requested }
  - reviewer -> dev-frontend: { when: changes_requested }
limits:
  max_parallel: 3
`;

// El tablero es nativo de opensoma: no hace falta instalar nada
const hasBacklog = true;

test("planTeam reconoce varios devs especializados", () => {
  const plan = planTeam(parseTeamYaml(TEAM));
  // Todos los de «Por cada tarea» hacen tareas; el reviewer, además, recibe las de los dos
  assert.deepEqual(plan.taskRoles, ["dev-backend", "dev-frontend", "reviewer"]);
  assert.deepEqual([...plan.chained], ["reviewer"]);
  assert.deepEqual([...plan.pipeline], ["dev-backend", "dev-frontend", "reviewer"]);
  assert.deepEqual(plan.runLevel, ["tech-lead"]);
});

const opts = { skip: !hasBacklog && "backlog no instalado", timeout: 180000 };
test("varios devs en paralelo: cada tarea a su especialista, devolución al que la hizo y todo en el proyecto", opts, () => scenario(""));
test("varios devs en paralelo con el proyecto en una subcarpeta del repo (monorepo)", opts, () => scenario("wa-users-service"));

async function scenario(sub) {
  const repo = mkdtempSync(join(tmpdir(), "osm-multi-"));
  const root = sub ? join(repo, sub) : repo;
  mkdirSync(root, { recursive: true });
  const work = mkdtempSync(join(tmpdir(), "osm-work-"));
  process.env.OPENSOMA_WORK_DIR = work;
  const sh = (cmd, args) => spawnSync(cmd, args, { cwd: root, encoding: "utf8", windowsHide: true });
  try {
    spawnSync("git", ["init", "-q", "-b", "main"], { cwd: repo });
    writeFileSync(join(root, "README.md"), "# demo\n");
    sh("git", ["add", "-A"]);
    sh("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init"]);
    writeFileSync(join(root, "team.yaml"), TEAM);

    const who = {};
    const reviews = {};
    let running = 0;
    let maxRunning = 0;
    let techLeadPrompt = "";
    const fakeRunStep = async (step) => {
      const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
      const taskId = step.prompt.match(/## Tu tarea: (TASK-\d+)/)?.[1];
      let text = "RESULTADO: ok";
      if (step.roleId === "tech-lead") {
        techLeadPrompt = step.prompt;
        const b = createBoard(root);
        for (const [title, role] of [["users", "dev-backend"], ["orders", "dev-backend"], ["payments", "dev-backend"], ["ui", "dev-frontend"]]) {
          b.createTask({ title, description: title, labels: [`run:${runId}`, `role:${role}`] });
        }
        planCloseTasks(root, runId, step.prompt);
      } else if (step.roleId.startsWith("dev-")) {
        running += 1;
        maxRunning = Math.max(maxRunning, running);
        await new Promise((r) => setTimeout(r, 150));
        (who[taskId] ??= []).push(step.roleId);
        assert.notEqual(step.cwd, root, "con varios devs a la vez cada uno trabaja en su copia");
        if (sub) assert.ok(step.cwd.endsWith(sub), "la copia abre en la misma subcarpeta del proyecto");
        assert.ok(existsSync(join(step.cwd, "README.md")), "la copia tiene el proyecto");
        writeFileSync(join(step.cwd, `${taskId}.txt`), `${step.roleId}\n`);
        running -= 1;
      } else if (step.roleId === "reviewer") {
        reviews[taskId] = (reviews[taskId] ?? 0) + 1;
        if (reviews[taskId] === 1) text = "Falta validar.\nRESULTADO: changes_requested";
      }
      return { ok: true, text, costUsd: 0.01, durationMs: 1, exitCode: 0 };
    };

    const engine = createEngine(root, { runStep: fakeRunStep });
    const state = await engine.start("Plataforma con 3 servicios y UI", { id: "m1" });
    assert.equal(state.status, "done", state.reason);
    assert.equal(state.parallel, 3);

    // El tech lead sabe a quién asignar cada tarea
    assert.match(techLeadPrompt, /`role:dev-backend` · Por cada tarea — Servicios Java en services\//);
    assert.match(techLeadPrompt, /`role:dev-frontend` · Por cada tarea — UI React en ui\//);
    assert.match(techLeadPrompt, /`role:reviewer` · recibe lo de `dev-backend`, `dev-frontend`/);

    // Trabajaron a la vez, sin pasarse del tope
    assert.ok(maxRunning >= 2, `hubo ${maxRunning} devs a la vez`);
    assert.ok(maxRunning <= 3);

    const tasks = Object.values(state.tasks);
    assert.equal(tasks.length, 4);
    for (const t of tasks) {
      assert.equal(t.status, "done");
      // La devolución del reviewer volvió al mismo dev que hizo la tarea
      assert.deepEqual(who[t.id], [t.role, t.role]);
      // Todo quedó en la carpeta del proyecto
      assert.equal(readFileSync(join(root, `${t.id}.txt`), "utf8").trim(), t.role);
    }
    assert.equal(tasks.filter((t) => t.role === "dev-frontend").length, 1);

    // No quedan copias temporales ni ramas de tareas
    const leftovers = existsSync(work) ? readdirSync(work, { recursive: true }).filter((p) => String(p).includes("m1")) : [];
    assert.deepEqual(leftovers, []);
    // Solo queda la rama de la corrida (sin ramas de tareas) y main quedó intacta
    const branches = sh("git", ["branch", "--list", "feature/*"]).stdout.trim();
    assert.equal(branches, "* feature/m1");
    assert.equal(sh("git", ["rev-parse", "--abbrev-ref", "HEAD"]).stdout.trim(), "feature/m1");
    assert.equal(sh("git", ["rev-list", "--count", "main"]).stdout.trim(), "1", "main sin commits del equipo");
  } finally {
    delete process.env.OPENSOMA_WORK_DIR;
    spawnSync("git", ["worktree", "prune"], { cwd: repo });
    rmSync(work, { recursive: true, force: true });
    rmSync(repo, { recursive: true, force: true });
  }
}
