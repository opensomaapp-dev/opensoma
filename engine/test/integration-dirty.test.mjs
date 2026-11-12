import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEngine } from "../src/run/engine.mjs";
import { createBoard } from "../src/run/board.mjs";
import { commitFiles, dirtyTracked, mergeBlockers, mergeBranch } from "../src/run/git.mjs";

// Lo que pasó en una corrida real: la verificación (mvnw verify) regenera un archivo que está en el repositorio
// (openapi.json). Quedaba sin guardar en la carpeta donde se integra, el merge de la tarea siguiente fallaba con
// "would be overwritten by merge", el motor lo tomaba como conflicto y le devolvía la tarea al dev hasta trabarla.

const GIT_OUTPUT = `Updating 1a2b3c..4d5e6f
error: Your local changes to the following files would be overwritten by merge:
\tservices/wa-users-service/delivery/openapi/openapi.json
\tservices/wa-users-service/delivery/openapi/openapi.yaml
Please commit your changes or stash them before you merge.
error: The following untracked working tree files would be overwritten by merge:
\tservices/wa-users-service/nuevo.txt
Please move or remove them before you merge.
Aborting
Merge with strategy ort failed.`;

test("archivos que frenan un merge sin ser un conflicto (cambios sin guardar y archivos nuevos)", () => {
  assert.deepEqual(mergeBlockers(GIT_OUTPUT), [
    "services/wa-users-service/delivery/openapi/openapi.json",
    "services/wa-users-service/delivery/openapi/openapi.yaml",
    "services/wa-users-service/nuevo.txt",
  ]);
  assert.deepEqual(mergeBlockers("CONFLICT (content): Merge conflict in a.txt\nAutomatic merge failed"), [], "un conflicto real no tiene bloqueos");
  assert.deepEqual(mergeBlockers(""), []);
});

const git = (cwd, ...args) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd, encoding: "utf8", windowsHide: true });

function repo(sub = "svc") {
  const r = mkdtempSync(join(tmpdir(), "osm-integ-"));
  const root = join(r, sub);
  mkdirSync(join(root, "api"), { recursive: true });
  git(r, "init", "-q", "-b", "main");
  writeFileSync(join(root, "README.md"), "# demo\n");
  writeFileSync(join(root, "api", "openapi.json"), "{}\n");
  writeFileSync(join(root, "api", "build-info.txt"), "build 0\n");
  git(r, "add", "-A");
  git(r, "commit", "-qm", "init");
  return { repoDir: r, root };
}

test("git real: el merge informa qué lo frena; guardar solo esos archivos lo destraba", () => {
  const { repoDir, root } = repo();
  try {
    git(root, "checkout", "-q", "-b", "tarea");
    writeFileSync(join(root, "api", "openapi.json"), '{"v":"tarea"}\n');
    git(root, "commit", "-qam", "tarea");
    git(root, "checkout", "-q", "main");
    writeFileSync(join(root, "api", "openapi.json"), '{"v":"tarea"}\n'); // la verificación regeneró lo mismo
    writeFileSync(join(root, "README.md"), "# demo editado\n");
    assert.deepEqual(dirtyTracked(root).sort(), ["svc/README.md", "svc/api/openapi.json"]);

    const m = mergeBranch(root, "tarea", "merge");
    assert.equal(m.ok, false);
    assert.deepEqual(m.blockers, ["svc/api/openapi.json"]);
    assert.equal(commitFiles(root, m.blockers, "guardar"), true);
    assert.deepEqual(dirtyTracked(root), ["svc/README.md"], "solo se guardó lo que frenaba");
    assert.equal(mergeBranch(root, "tarea", "merge").ok, true);
    assert.equal(commitFiles(root, [".opensoma/x.json"], "nada"), false, "la config de soma nunca se guarda así");
  } finally {
    rmSync(repoDir, { recursive: true, force: true });
  }
});

const TEAM = `
version: 1
name: backend
verify: "mvnw verify"
roles:
  tech-lead:
    tool: claude-code
    produces: [tasks]
  dev:
    tool: claude-code
    access: write
    replicas: 2
    consumes: [tasks]
limits:
  max_parallel: 2
`;

/** Como springdoc: el openapi.json sale del código (acá, de los archivos de tareas que hay). */
const regenerate = (dir) => {
  const tasks = readdirSync(dir).filter((f) => /^TASK-\d+\.txt$/.test(f)).sort();
  writeFileSync(join(dir, "api", "openapi.json"), `${JSON.stringify({ endpoints: tasks })}\n`);
};

test("motor: lo que regenera la verificación se guarda y las tareas siguientes se integran sin trabarse", { timeout: 180_000 }, async () => {
  const { repoDir, root } = repo();
  const work = mkdtempSync(join(tmpdir(), "osm-integ-work-"));
  process.env.OPENSOMA_WORK_DIR = work;
  try {
    writeFileSync(join(root, "team.yaml"), TEAM);
    const devSteps = {};
    let builds = 0;
    const engine = createEngine(root, {
      runVerify: async (dir) => {
        regenerate(dir); // como mvnw verify: regenera archivos que están en el repositorio
        writeFileSync(join(dir, "api", "build-info.txt"), `build ${++builds}\n`);
        return { ok: true, output: "BUILD SUCCESS", durationMs: 5 };
      },
      runStep: async (step) => {
        const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
        const taskId = step.prompt.match(/## Tu tarea: (TASK-\d+)/)?.[1];
        if (step.roleId === "tech-lead") {
          const b = createBoard(root);
          for (const t of ["usuarios", "pedidos", "pagos"]) b.createTask({ title: t, description: t, labels: [`run:${runId}`, "role:dev"] });
        } else if (step.roleId === "dev") {
          devSteps[taskId] = (devSteps[taskId] ?? 0) + 1;
          await new Promise((r) => setTimeout(r, 100));
          writeFileSync(join(step.cwd, `${taskId}.txt`), `${taskId}\n`);
          // El dev también corrió la verificación en su copia: su openapi.json queda en la tarea. Si trajeron lo
          // integrado con conflicto en ese archivo, lo vuelve a generar (resuelve el conflicto).
          regenerate(step.cwd);
        }
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      },
    });
    const state = await engine.start("Tres servicios", { id: "i1" });
    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(Object.values(state.tasks).map((t) => t.status), ["done", "done", "done"]);
    assert.deepEqual(dirtyTracked(root), [], "no queda nada sin guardar en la carpeta del proyecto");
    assert.deepEqual(JSON.parse(readFileSync(join(root, "api", "openapi.json"), "utf8")).endpoints, ["TASK-1.txt", "TASK-2.txt", "TASK-3.txt"]);
    const log = git(root, "log", "--format=%s").stdout;
    assert.match(log, /Archivos que regeneró la verificación \(mvnw verify\)/, "lo que cambió la verificación quedó guardado");
    assert.equal(readFileSync(join(root, "api", "build-info.txt"), "utf8").trim(), `build ${builds}`);
    const events = readFileSync(join(root, ".opensoma", "runs", "i1", "events.jsonl"), "utf8");
    assert.doesNotMatch(events, /"type":"task","task":"TASK-\d","title":"[^"]*","status":"blocked"/);
    assert.ok(existsSync(join(root, "TASK-3.txt")));
  } finally {
    delete process.env.OPENSOMA_WORK_DIR;
    rmSync(repoDir, { recursive: true, force: true });
    rmSync(work, { recursive: true, force: true });
  }
});

test("motor: un cambio sin guardar de otra fuente en la carpeta del proyecto se guarda antes de integrar (no va al dev)", { timeout: 180_000 }, async () => {
  const { repoDir, root } = repo();
  const work = mkdtempSync(join(tmpdir(), "osm-integ-work-"));
  process.env.OPENSOMA_WORK_DIR = work;
  try {
    writeFileSync(join(root, "team.yaml"), TEAM.replace('verify: "mvnw verify"\n', ""));
    let devSteps = 0;
    const engine = createEngine(root, {
      runStep: async (step) => {
        const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
        if (step.roleId === "tech-lead") {
          const b = createBoard(root);
          for (const t of ["uno", "dos"]) b.createTask({ title: t, description: t, labels: [`run:${runId}`, "role:dev"] });
        } else if (step.roleId === "dev") {
          devSteps += 1;
          const taskId = step.prompt.match(/## Tu tarea: (TASK-\d+)/)[1];
          writeFileSync(join(step.cwd, `${taskId}.txt`), `${taskId}\n`);
          if (taskId === "TASK-2") {
            // La tarea cambia el README y, mientras tanto, algo dejó el mismo cambio sin guardar en el proyecto
            writeFileSync(join(step.cwd, "README.md"), "# demo con uso\n");
            writeFileSync(join(root, "README.md"), "# demo con uso\n");
          }
        }
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      },
    });
    const state = await engine.start("Dos tareas", { id: "i2" });
    assert.equal(state.status, "done", state.reason);
    assert.equal(devSteps, 2, "el dev no tuvo que volver a trabajar por algo que no era de su tarea");
    const events = readFileSync(join(root, ".opensoma", "runs", "i2", "events.jsonl"), "utf8");
    assert.match(events, /"type":"integration_unblocked","task":"TASK-2","files":\["svc\/README.md"\],"saved":true/);
    assert.deepEqual(dirtyTracked(root), []);
  } finally {
    delete process.env.OPENSOMA_WORK_DIR;
    rmSync(repoDir, { recursive: true, force: true });
    rmSync(work, { recursive: true, force: true });
  }
});
