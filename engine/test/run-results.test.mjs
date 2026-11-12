import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEngine } from "../src/run/engine.mjs";
import { createBoard } from "../src/run/board.mjs";
import { resolveExecutable, runCli } from "../src/lib/workflow-tools.mjs";

// El tablero es nativo de opensoma: no hace falta instalar nada
const hasBacklog = true;
const opts = { skip: !hasBacklog && "backlog no instalado", timeout: 120000 };

const TEAM = `
version: 1
name: resultados
roles:
  tech-lead:
    tool: claude-code
    produces: [tasks]
  dev:
    tool: claude-code
    consumes: [tasks]
    produces: [code]
  tester:
    tool: cursor
    consumes: [code]
    produces: [tests]
flow:
  - tech-lead -> dev
  - dev -> tester
`;

async function run(testerAnswers) {
  const root = mkdtempSync(join(tmpdir(), "osm-res-"));
  const sh = (args) => spawnSync("git", args, { cwd: root, encoding: "utf8", windowsHide: true });
  sh(["init", "-q", "-b", "main"]);
  writeFileSync(join(root, "README.md"), "# demo\n");
  sh(["add", "-A"]);
  sh(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init"]);
  writeFileSync(join(root, "team.yaml"), TEAM);
  const prompts = [];
  let i = 0;
  try {
    const state = await createEngine(root, {
      runStep: async (step) => {
        const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
        let text = "RESULTADO: ok";
        if (step.roleId === "tech-lead") createBoard(root).createTask({ title: "Bootstrap", description: "x", labels: [`run:${runId}`, "role:dev"] });
        if (step.roleId === "dev") writeFileSync(join(step.cwd, "App.java"), "class App {}\n");
        if (step.roleId === "tester") {
          prompts.push(step.prompt);
          text = testerAnswers[Math.min(i++, testerAnswers.length - 1)];
        }
        return { ok: true, text, costUsd: 0, durationMs: 1 };
      },
    }).start("x", { id: "r1" });
    return { state, prompts };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("Cursor pega texto después del resultado ('RESULTADO: okSuite…'): se lee ok", opts, async () => {
  const { state } = await run(["## Resumen\nTodo en verde.\n\nRESULTADO: okSuite de tests del bootstrap lista y en verde."]);
  assert.equal(state.status, "done", state.reason);
});

test("una respuesta que no es válida se le pregunta una vez más antes de trabar la tarea", opts, async () => {
  const { state, prompts } = await run(["Listo.\nRESULTADO: listo", "RESULTADO: ok"]);
  assert.equal(state.status, "done", state.reason);
  assert.equal(prompts.length, 2);
  assert.match(prompts[1], /no es una respuesta válida[\s\S]*`RESULTADO: ok`/);
});

test("si insiste con una respuesta inválida, la tarea se traba (y la corrida frena antes del cierre)", opts, async () => {
  const { state } = await run(["RESULTADO: listo"]);
  assert.equal(state.status, "blocked");
  assert.match(state.reason, /respondió "listo"/);
});
