import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEngine } from "../src/run/engine.mjs";
import { createBoard } from "../src/run/board.mjs";
import { failingTests, verifySummary } from "../src/run/prompts.mjs";
import { resolveExecutable, runCli } from "../src/lib/workflow-tools.mjs";
import { planCloseTasks } from "./fixtures/plan-tasks.mjs";

// El tablero es nativo de opensoma: no hace falta instalar nada
const hasBacklog = true;
const opts = { skip: !hasBacklog && "backlog no instalado", timeout: 120000 };

const TEAM = `
version: 1
name: verificacion
verify: "node check.mjs"
roles:
  tech-lead:
    tool: claude-code
    produces: [tasks]
  dev:
    tool: claude-code
    consumes: [tasks]
    produces: [code]
  devops:
    tool: claude-code
    stage: close
    access: write
    produces: [deploy]
flow:
  - tech-lead -> dev
`;

const SUREFIRE = [
  "[ERROR] Tests run: 29, Failures: 1, Errors: 0, Skipped: 0",
  "com.bank.users.user.controller.UserStatusIntegrationTest.persistsAllowedTransition(UserStatus, UserStatus)[2] -- Time elapsed: 0.035 s <<< FAILURE!",
  "java.lang.AssertionError: Expecting actual to be strictly after",
  "[ERROR] Failures: ",
  "[ERROR]   UserStatusIntegrationTest.persistsAllowedTransition:101 ",
  "[ERROR] -> [Help 1]",
].join("\n");

test("failingTests: Surefire, Gradle y pytest", () => {
  assert.deepEqual(failingTests(SUREFIRE), ["UserStatusIntegrationTest.persistsAllowedTransition"]);
  assert.deepEqual(failingTests("UserServiceTest > creaUsuario() FAILED"), ["UserServiceTest > creaUsuario()"]);
  assert.deepEqual(failingTests("FAILED tests/test_users.py::test_alta - assert 1 == 2"), ["tests/test_users.py::test_alta"]);
  assert.match(verifySummary(SUREFIRE), /^Fallan: UserStatusIntegrationTest\.persistsAllowedTransition/);
});

async function run({ verify, onStep }) {
  const root = mkdtempSync(join(tmpdir(), "osm-vf-"));
  const sh = (args) => spawnSync("git", args, { cwd: root, encoding: "utf8", windowsHide: true });
  sh(["init", "-q", "-b", "main"]);
  writeFileSync(join(root, "README.md"), "# demo\n");
  sh(["add", "-A"]);
  sh(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init"]);
  writeFileSync(join(root, "team.yaml"), TEAM);
  const steps = [];
  try {
    const state = await createEngine(root, {
      runStep: async (step) => {
        const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
        steps.push({ role: step.roleId, prompt: step.prompt });
        if (step.roleId === "tech-lead") {
          createBoard(root).createTask({ title: "Alta", description: "x", labels: [`run:${runId}`, "role:dev"] });
          planCloseTasks(root, runId, step.prompt);
        }
        if (step.roleId === "dev" && !step.prompt.includes("verificación final")) writeFileSync(join(step.cwd, "App.java"), "class App {}\n");
        onStep?.(step);
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      },
      runVerify: async (cwd) => verify(cwd),
    }).start("x", { id: "v1" });
    const report = state.report && existsSync(state.report) ? readFileSync(state.report, "utf8") : "";
    return { state, steps, report };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const ok = { ok: true, exitCode: 0, output: "BUILD SUCCESS", durationMs: 1, timedOut: false };
const fail = { ok: false, exitCode: 1, output: SUREFIRE, durationMs: 1, timedOut: false };

test("un test inestable (falla y pasa al repetir) no frena ni vuelve al dev: queda en el informe", opts, async () => {
  let n = 0;
  const { state, steps, report } = await run({ verify: () => (++n === 1 ? fail : ok) });
  assert.equal(state.status, "done", state.reason);
  assert.equal(steps.filter((s) => s.role === "dev").length, 1, "el dev no recibe una devolución por un test inestable");
  assert.deepEqual(state.flakyTests, ["UserStatusIntegrationTest.persistsAllowedTransition"]);
  assert.match(report, /Tests inestables[\s\S]*UserStatusIntegrationTest\.persistsAllowedTransition/);
});

test("la verificación final falla: la corrige un dev sobre lo integrado y la corrida termina", opts, async () => {
  let fixed = false;
  let integrated = false;
  const { state, steps, report } = await run({
    // Pasa al integrar la tarea; después del cierre falla hasta que el dev la corrige
    verify: () => {
      if (!integrated) {
        integrated = true;
        return ok;
      }
      return fixed ? ok : fail;
    },
    onStep: (step) => {
      if (step.roleId === "dev" && step.prompt.includes("verificación final")) fixed = true;
    },
  });
  assert.equal(state.status, "done", state.reason);
  assert.equal(state.finalFixes, 1);
  const fix = steps.find((s) => s.role === "dev" && s.prompt.includes("verificación final"));
  assert.ok(fix, "el dev recibió la corrección");
  assert.match(fix.prompt, /Tests que fallan: `UserStatusIntegrationTest\.persistsAllowedTransition`/);
  assert.match(fix.prompt, /hacelo determinístico: no lo borres ni lo desactives/);
  assert.match(report, /La verificación final falló y el equipo la corrigió \(1 corrección/);
});

test("si después de las correcciones sigue fallando, frena mostrando qué test falla (no la cola de Maven)", opts, async () => {
  let integrated = false;
  const { state } = await run({
    verify: () => {
      if (!integrated) {
        integrated = true;
        return ok;
      }
      return fail;
    },
  });
  assert.equal(state.status, "blocked");
  assert.match(state.reason, /después de 3 corrección\(es\):\nFallan: UserStatusIntegrationTest\.persistsAllowedTransition/);
});
