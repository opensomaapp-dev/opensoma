import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEngine } from "../src/run/engine.mjs";
import { createBoard } from "../src/run/board.mjs";

// Antes de entregar por git (abrir el PR), opensoma junta lo último de la rama principal del remoto: lo que entregaron
// otras sesiones mientras esta trabajaba. Si quedan conflictos los resuelve el dev, y el PR no llega con conflictos.

const TEAM = `
version: 1
name: entrega
roles:
  lider:
    tool: claude-code
    produces: [tasks]
  dev:
    tool: claude-code
    consumes: [tasks]
    produces: [code]
  publicador:
    tool: claude-code
    stage: publish
    access: write
    produces: [pr]
flow:
  - lider -> dev
  - dev -> publicador
`;

const git = (cwd, args) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd, encoding: "utf8", windowsHide: true });

function setup() {
  const base = mkdtempSync(join(tmpdir(), "osm-base-"));
  const remote = join(base, "remote.git");
  const root = join(base, "proyecto");
  const other = join(base, "otra-pc");
  spawnSync("git", ["init", "-q", "--bare", "-b", "main", remote], { windowsHide: true });
  spawnSync("git", ["init", "-q", "-b", "main", root], { windowsHide: true });
  writeFileSync(join(root, "INDICE.md"), "# Índice\n");
  writeFileSync(join(root, "team.yaml"), TEAM);
  git(root, ["add", "-A"]);
  git(root, ["commit", "-qm", "init"]);
  git(root, ["remote", "add", "origin", remote]);
  git(root, ["push", "-q", "-u", "origin", "main"]);
  spawnSync("git", ["clone", "-q", remote, other], { windowsHide: true });
  // Otra sesión entrega a main algo que toca el mismo archivo
  const otherDelivers = () => {
    writeFileSync(join(other, "INDICE.md"), "# Índice\n- Lo de la otra PC\n");
    git(other, ["commit", "-qam", "otra: entrega"]);
    git(other, ["push", "-q", "origin", "main"]);
  };
  return { base, root, otherDelivers };
}

test("antes de abrir el PR se junta lo último de main: el dev resuelve los conflictos y se entrega sin conflictos", { timeout: 120000 }, async () => {
  const { base, root, otherDelivers } = setup();
  try {
    const ran = [];
    let resolvePrompt = null;
    const engine = createEngine(root, {
      runStep: async (step) => {
        const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
        ran.push(step.label ?? step.roleId);
        if (step.roleId === "lider") createBoard(root).createTask({ title: "Índice", description: "x", labels: [`run:${runId}`, "role:dev"] });
        if (step.roleId === "dev" && /antes de entregar: juntar/.test(step.prompt)) {
          resolvePrompt = step.prompt;
          writeFileSync(join(step.cwd, "INDICE.md"), "# Índice\n- Lo de la otra PC\n- Lo de esta sesión\n");
        } else if (step.roleId === "dev") {
          writeFileSync(join(step.cwd, "INDICE.md"), "# Índice\n- Lo de esta sesión\n");
          otherDelivers();
        }
        if (step.roleId === "publicador") {
          const text = readFileSync(join(step.cwd, "INDICE.md"), "utf8");
          assert.doesNotMatch(text, /<{7}|>{7}/, "lo que se publica no tiene conflictos");
          assert.match(text, /otra PC/);
          assert.match(text, /esta sesión/);
        }
        return { ok: true, text: step.roleId === "publicador" ? "ENTREGABLE: https://x/pull/3\nRESULTADO: ok" : "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      },
    });
    const state = await engine.start("Sumar al índice", { id: "b1" });
    assert.equal(state.status, "done", state.reason);
    assert.ok(resolvePrompt, "el dev recibió los conflictos");
    assert.match(resolvePrompt, /INDICE\.md/);
    assert.match(resolvePrompt, /origin\/main/);
    // La rama de la sesión ya tiene lo de main: el PR se puede mergear
    const dir = state.integrationDir;
    assert.equal(git(dir, ["merge-base", "--is-ancestor", "origin/main", "HEAD"]).status, 0);
    const events = readFileSync(join(root, ".opensoma", "runs", "b1", "events.jsonl"), "utf8");
    assert.match(events, /"type":"base_synced"/);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test("si main no cambió, se entrega sin pasos de más", { timeout: 120000 }, async () => {
  const { base, root } = setup();
  try {
    const roles = [];
    const engine = createEngine(root, {
      runStep: async (step) => {
        const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
        if (/antes de entregar: juntar/.test(step.prompt)) roles.push(step.roleId);
        if (step.roleId === "lider") createBoard(root).createTask({ title: "Índice", description: "x", labels: [`run:${runId}`, "role:dev"] });
        if (step.roleId === "dev") writeFileSync(join(step.cwd, "INDICE.md"), "# Índice\n- Lo de esta sesión\n");
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      },
    });
    const state = await engine.start("Sumar al índice", { id: "b2" });
    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(roles, [], "nadie tuvo que juntar nada");
    const events = readFileSync(join(root, ".opensoma", "runs", "b2", "events.jsonl"), "utf8");
    assert.doesNotMatch(events, /"type":"base_synced"/);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});
