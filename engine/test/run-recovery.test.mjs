import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEngine } from "../src/run/engine.mjs";
import { createBoard } from "../src/run/board.mjs";
import { editTask } from "../src/board/store.mjs";
import { resolveExecutable, runCli } from "../src/lib/workflow-tools.mjs";
import { planCloseTasks } from "./fixtures/plan-tasks.mjs";

// Lo que pasó en una corrida real: dos devs a la vez tocan el mismo archivo (conflicto al integrar)
// y una tarea depende de otra que se traba.
const TEAM = (extra = "") => `
version: 1
name: recuperacion
roles:
  tech-lead:
    tool: claude-code
    produces: [tasks]
  dev:
    tool: claude-code
    replicas: 2
    consumes: [tasks]
    produces: [code]
  documentador:
    tool: claude-code
    stage: close
    access: write
flow:
  - tech-lead -> dev
# (sin persona: así se prueba lo que pasa cuando algo se traba; por defecto, la sesión le pregunta a la persona)
limits:
  ask_person: false
  max_parallel: 2
${extra}`;

// El tablero es nativo de opensoma: no hace falta instalar nada
const hasBacklog = true;
const opts = { skip: !hasBacklog && "backlog no instalado", timeout: 180000 };

function setup(team) {
  const root = mkdtempSync(join(tmpdir(), "osm-rec-"));
  const work = mkdtempSync(join(tmpdir(), "osm-rec-work-"));
  process.env.OPENSOMA_WORK_DIR = work;
  const sh = (args) => spawnSync("git", args, { cwd: root, encoding: "utf8", windowsHide: true });
  sh(["init", "-q", "-b", "main"]);
  writeFileSync(join(root, "AuditService.java"), "class AuditService {\n}\n");
  sh(["add", "-A"]);
  sh(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init"]);
  writeFileSync(join(root, "team.yaml"), team);
  return {
    root,
    cleanup() {
      delete process.env.OPENSOMA_WORK_DIR;
      spawnSync("git", ["worktree", "prune"], { cwd: root });
      rmSync(work, { recursive: true, force: true });
      rmSync(root, { recursive: true, force: true });
    },
  };
}

test("conflicto al integrar: vuelve al dev, lo resuelve y la tarea se integra", opts, async () => {
  const { root, cleanup } = setup(TEAM());
  try {
    let conflictSeen = null;
    const fakeRunStep = async (step) => {
      const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
      const taskId = step.prompt.match(/## Tu tarea: (TASK-\d+)/)?.[1];
      if (step.roleId === "tech-lead") {
        const b = createBoard(root);
        b.createTask({ title: "Auditar altas", description: "x", labels: [`run:${runId}`, "role:dev"] });
        b.createTask({ title: "Auditar bajas", description: "x", labels: [`run:${runId}`, "role:dev"] });
        planCloseTasks(root, runId, step.prompt);
      } else if (step.roleId === "dev") {
        const file = join(step.cwd, "AuditService.java");
        if (step.prompt.includes("conflictos marcados")) {
          // El dev resuelve: conserva lo de los dos
          conflictSeen = readFileSync(file, "utf8");
          const lines = conflictSeen.split("\n").filter((l) => /void /.test(l));
          writeFileSync(file, `class AuditService {\n${[...new Set(lines)].join("\n")}\n}\n`);
        } else {
          await new Promise((r) => setTimeout(r, 100));
          // Los dos devs cambian la misma línea del mismo archivo
          writeFileSync(file, `class AuditService {\n  void ${taskId === "TASK-1" ? "alta" : "baja"}() {}\n}\n`);
        }
      }
      return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1, exitCode: 0 };
    };
    const state = await createEngine(root, { runStep: fakeRunStep }).start("auditoría", { id: "c1" });
    assert.equal(state.status, "done", state.reason);
    assert.ok(Object.values(state.tasks).every((t) => t.status === "done"));
    assert.match(conflictSeen ?? "", /<<<<<<<[\s\S]*>>>>>>>/, "el dev recibió el conflicto marcado");
    const final = readFileSync(join(root, "AuditService.java"), "utf8");
    assert.match(final, /void alta/);
    assert.match(final, /void baja/);
    assert.doesNotMatch(final, /<<<<<<<|>>>>>>>/);
  } finally {
    cleanup();
  }
});

test("conflicto solo de juntar las dos versiones de un documento: el dev lo resuelve y no se repite la revisión", opts, async () => {
  const team = TEAM()
    .replace("  documentador:", "  reviewer:\n    tool: claude-code\n    consumes: [code]\n    access: read-only\n  documentador:")
    .replace("  - tech-lead -> dev\n", "  - tech-lead -> dev\n  - dev -> reviewer\n");
  const { root, cleanup } = setup(team);
  try {
    writeFileSync(join(root, "NOTAS.md"), "# Notas\n");
    spawnSync("git", ["add", "-A"], { cwd: root });
    spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "notas"], { cwd: root });
    const reviews = {};
    const fakeRunStep = async (step) => {
      const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
      const taskId = step.prompt.match(/## Tu tarea: (TASK-\d+)/)?.[1];
      if (step.roleId === "tech-lead") {
        const b = createBoard(root);
        b.createTask({ title: "Sección altas", description: "x", labels: [`run:${runId}`, "role:dev"] });
        b.createTask({ title: "Sección bajas", description: "x", labels: [`run:${runId}`, "role:dev"] });
        planCloseTasks(root, runId, step.prompt);
      } else if (step.roleId === "dev") {
        const file = join(step.cwd, "NOTAS.md");
        if (step.prompt.includes("conflictos marcados")) {
          // Junta las dos secciones, sin tocar nada más
          const keep = readFileSync(file, "utf8").split("\n").filter((l) => l.startsWith("- "));
          writeFileSync(file, `# Notas\n${keep.join("\n")}\n`);
        } else {
          await new Promise((r) => setTimeout(r, 100));
          writeFileSync(file, `# Notas\n- ${taskId === "TASK-1" ? "altas" : "bajas"}\n`);
        }
      } else if (step.roleId === "reviewer") {
        reviews[taskId] = (reviews[taskId] ?? 0) + 1;
      }
      return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1, exitCode: 0 };
    };
    const state = await createEngine(root, { runStep: fakeRunStep }).start("notas", { id: "c2" });
    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(Object.values(reviews), [1, 1], "cada tarea se revisó una sola vez");
    const ev = readFileSync(join(root, ".opensoma", "runs", "c2", "events.jsonl"), "utf8");
    assert.match(ev, /"type":"merge_combined"/);
    const final = readFileSync(join(root, "NOTAS.md"), "utf8");
    assert.match(final, /- altas/);
    assert.match(final, /- bajas/);
  } finally {
    cleanup();
  }
});

test("tarea trabada: la corrida frena antes del cierre, y al retomar termina todo", opts, async () => {
  const { root, cleanup } = setup(TEAM());
  try {
    let fixed = false;
    const closed = [];
    const fakeRunStep = async (step) => {
      if (/^# Sesión \S+ — \S+ se trabó/m.test(step.prompt)) return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1, exitCode: 0 };
      const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
      const taskId = step.prompt.match(/## Tu tarea: (TASK-\d+)/)?.[1];
      let text = "RESULTADO: ok";
      if (step.roleId === "tech-lead") {
        const b = createBoard(root);
        const t1 = b.createTask({ title: "UserService", description: "x", labels: [`run:${runId}`, "role:dev"] });
        b.createTask({ title: "UserController", description: "x", labels: [`run:${runId}`, "role:dev"], dependsOn: [t1] });
        planCloseTasks(root, runId, step.prompt);
      } else if (step.roleId === "dev") {
        if (taskId === "TASK-1" && !fixed) text = "Falta una definición.\nRESULTADO: bloqueado";
        else writeFileSync(join(step.cwd, `${taskId}.txt`), "ok\n");
      } else if (step.roleId === "documentador") {
        closed.push(step.prompt);
      }
      return { ok: true, text, costUsd: 0, durationMs: 1, exitCode: 0 };
    };
    const engine = createEngine(root, { runStep: fakeRunStep });
    let state = await engine.start("usuarios", { id: "b1" });

    // No dice "Listo" ni pasa al cierre con trabajo sin terminar
    assert.equal(state.status, "blocked");
    assert.match(state.reason, /TASK-1 UserService — bloqueada/);
    assert.match(state.reason, /TASK-2 UserController — sin empezar/);
    assert.equal(closed.length, 0, "el documentador no documenta trabajo a medias");

    // Retomar: el dev recibe por qué se trabó, termina, y sigue la dependiente y el cierre
    fixed = true;
    state = await engine.resume("b1");
    assert.equal(state.status, "done", state.reason);
    assert.ok(Object.values(state.tasks).every((t) => t.status === "done"));
    assert.equal(closed.length, 1);
    assert.match(closed[0], /TASK-2 — UserController/);
  } finally {
    cleanup();
  }
});

test("una corrida vieja que terminó 'done' con tareas pendientes se puede retomar", opts, async () => {
  const { root, cleanup } = setup(TEAM());
  try {
    let block = true;
    const closed = [];
    const fakeRunStep = async (step) => {
      if (/^# Sesión \S+ — \S+ se trabó/m.test(step.prompt)) return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1, exitCode: 0 };
      const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
      const taskId = step.prompt.match(/## Tu tarea: (TASK-\d+)/)?.[1];
      let text = "RESULTADO: ok";
      if (step.roleId === "tech-lead") {
        createBoard(root).createTask({ title: "A", description: "x", labels: [`run:${runId}`, "role:dev"] });
        planCloseTasks(root, runId, step.prompt);
      } else if (step.roleId === "dev") {
        if (block) text = "RESULTADO: bloqueado";
        else writeFileSync(join(step.cwd, `${taskId}.txt`), "ok\n");
      } else if (step.roleId === "documentador") closed.push(1);
      return { ok: true, text, costUsd: 0, durationMs: 1, exitCode: 0 };
    };
    const engine = createEngine(root, { runStep: fakeRunStep });
    await engine.start("x", { id: "o1" });
    // Simula el estado que dejaba la versión anterior: "done" con una tarea bloqueada y el cierre hecho
    const p = join(root, ".opensoma/runs/o1/state.json");
    const s = JSON.parse(readFileSync(p, "utf8"));
    Object.assign(s, { status: "done", reason: "Listo.", closeIndex: 1 });
    writeFileSync(p, JSON.stringify(s));

    block = false;
    const state = await engine.resume("o1");
    assert.equal(state.status, "done", state.reason);
    assert.equal(Object.values(state.tasks)[0].status, "done");
    assert.equal(closed.length, 1, "el cierre se rehace sobre el trabajo completo");
  } finally {
    cleanup();
  }
});

test("una tarea que depende de otra que esta etapa no va a correr (la del cierre) no frena la sesión para siempre", opts, async () => {
  const { root, cleanup } = setup(TEAM());
  try {
    const fakeRunStep = async (step) => {
      const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
      const taskId = step.prompt.match(/## Tu tarea: (TASK-\d+)/)?.[1];
      if (step.roleId === "tech-lead") {
        const b = createBoard(root);
        // El tablero quedó al revés: el trabajo depende de la tarea del documentador (que corre al final) y de una sin rol
        const docs = b.createTask({ title: "Documentar", description: "x", labels: [`run:${runId}`, "role:documentador"] });
        const loose = b.createTask({ title: "Sin rol", description: "x", labels: [`run:${runId}`] });
        const t = b.createTask({ title: "Ingesta", description: "x", labels: [`run:${runId}`, "role:dev"], dependsOn: [docs, loose] });
        b.createTask({ title: "API", description: "x", labels: [`run:${runId}`, "role:dev"], dependsOn: [t] });
      } else if (step.roleId === "dev") writeFileSync(join(step.cwd, `${taskId}.txt`), "ok\n");
      return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1, exitCode: 0 };
    };
    const engine = createEngine(root, { runStep: fakeRunStep });
    const state = await engine.start("ingesta", { id: "d1" });
    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(Object.values(state.tasks).map((t) => [t.title, t.status]), [["Ingesta", "done"], ["API", "done"]]);
    // Queda avisado qué dependencias no se esperaron (y la que sí era de esta etapa se respetó: API fue después)
    const events = readFileSync(join(root, ".opensoma", "runs", "d1", "events.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
    const ignored = events.filter((e) => e.type === "task_deps_ignored");
    assert.deepEqual(ignored.map((e) => [e.task, e.deps]), [["TASK-3", ["TASK-1", "TASK-2"]]]);
    const started = events.filter((e) => e.type === "task" && e.status === "running").map((e) => e.task);
    assert.deepEqual(started, ["TASK-3", "TASK-4"]);
  } finally {
    cleanup();
  }
});

test("dos tareas que se esperan entre sí: se suelta la primera en vez de quedar frenadas", opts, async () => {
  const { root, cleanup } = setup(TEAM());
  try {
    const fakeRunStep = async (step) => {
      const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
      const taskId = step.prompt.match(/## Tu tarea: (TASK-\d+)/)?.[1];
      if (step.roleId === "tech-lead") {
        const b = createBoard(root);
        const a = b.createTask({ title: "A", description: "x", labels: [`run:${runId}`, "role:dev"] });
        const c = b.createTask({ title: "B", description: "x", labels: [`run:${runId}`, "role:dev"], dependsOn: [a] });
        editTask(root, a, { dependsOn: [c] });
      } else if (step.roleId === "dev") writeFileSync(join(step.cwd, `${taskId}.txt`), "ok\n");
      return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1, exitCode: 0 };
    };
    const engine = createEngine(root, { runStep: fakeRunStep });
    const state = await engine.start("ronda", { id: "d2" });
    assert.equal(state.status, "done", state.reason);
    assert.ok(Object.values(state.tasks).every((t) => t.status === "done"));
  } finally {
    cleanup();
  }
});
