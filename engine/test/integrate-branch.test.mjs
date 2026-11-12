import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEngine, integrateRef } from "../src/run/engine.mjs";
import { createBoard } from "../src/run/board.mjs";

// El equipo de release junta ramas (las de los PRs abiertos) en la de la sesión. El merge lo hace opensoma: los pasos de
// los agentes tienen prohibido commitear, así que al rol le llega la rama integrada o los conflictos marcados.

const TEAM = `
version: 1
name: release
roles:
  release-manager:
    tool: claude-code
    produces: [tasks]
  integrador:
    tool: claude-code
    consumes: [tasks]
    produces: [code]
flow:
  - release-manager -> integrador
`;

function repo() {
  const root = mkdtempSync(join(tmpdir(), "osm-integrar-"));
  const sh = (args) => spawnSync("git", args, { cwd: root, encoding: "utf8", windowsHide: true });
  const commit = (msg) => {
    sh(["add", "-A"]);
    sh(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", msg]);
  };
  sh(["init", "-q", "-b", "main"]);
  writeFileSync(join(root, "CHANGELOG.md"), "# Cambios\n");
  commit("init");
  return { root, sh, commit };
}

test("etiqueta integrar:<rama>", () => {
  assert.equal(integrateRef(["run:x", "role:integrador", "integrar:opensoma/20261030-821a"]), "opensoma/20261030-821a");
  assert.equal(integrateRef(["run:x", "role:integrador"]), null);
});

test("pausa entre roles de entrega: después de abrir el PR de la release, se espera la aprobación para mergear", { timeout: 120000 }, async () => {
  const { root } = repo();
  try {
    const team = `${TEAM}  - publicador -> lanzador
gates:
  - after: publicador
`.replace(
      "flow:",
      `  publicador:
    tool: claude-code
    stage: publish
    access: write
    produces: [pr]
  lanzador:
    tool: claude-code
    stage: publish
    access: write
    produces: [release]
flow:`,
    );
    writeFileSync(join(root, "team.yaml"), team);
    const ran = [];
    const prompts = {};
    const engine = createEngine(root, {
      runStep: async (step) => {
        const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
        ran.push(step.roleId);
        prompts[step.roleId] = step.prompt;
        if (step.roleId === "release-manager") createBoard(root).createTask({ title: "Notas", description: "x", labels: [`run:${runId}`, "role:integrador"] });
        if (step.roleId === "integrador") writeFileSync(join(step.cwd, "CHANGELOG.md"), "# Cambios\n## 0.1.0\n");
        return { ok: true, text: step.roleId === "publicador" ? "ENTREGABLE: https://x/pull/20\nRESULTADO: ok" : "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      },
    });
    let state = await engine.start("Release 0.1.0", { id: "g1" });
    assert.equal(state.status, "waiting_approval", state.reason);
    assert.equal(state.gate.key, "publicador");
    assert.ok(!ran.includes("lanzador"), "no mergea sin aprobación");
    state = await engine.approve("g1");
    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(ran.slice(-2), ["publicador", "lanzador"]);
    // El lanzador sabe que la persona ya aprobó: no vuelve a preguntar
    assert.match(prompts.lanzador, /La persona ya aprobó en la app lo que entregó publicador/);
    assert.doesNotMatch(prompts.publicador, /La persona ya aprobó en la app/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

for (const conflict of [false, true]) {
  test(`una tarea integra una rama ${conflict ? "con conflictos: el rol los resuelve y opensoma cierra el merge" : "sin conflictos: el rol solo comprueba"}`, { timeout: 120000 }, async () => {
    const { root, sh, commit } = repo();
    try {
      sh(["checkout", "-q", "-b", "pr-7"]);
      writeFileSync(join(root, "CHANGELOG.md"), "# Cambios\n- agente\n");
      writeFileSync(join(root, "agente.py"), "x = 1\n");
      commit("pr 7");
      sh(["checkout", "-q", "main"]);
      if (conflict) {
        writeFileSync(join(root, "CHANGELOG.md"), "# Cambios\n- servicios\n");
        commit("main avanza");
      }
      writeFileSync(join(root, "team.yaml"), TEAM);
      let feedback = "";
      const state = await createEngine(root, {
        runStep: async (step) => {
          const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
          if (step.roleId === "release-manager") {
            createBoard(root).createTask({ title: "Integrar PR #7", description: "x", labels: [`run:${runId}`, "role:integrador", "integrar:pr-7"] });
          } else {
            feedback = step.prompt;
            if (conflict) writeFileSync(join(step.cwd, "CHANGELOG.md"), "# Cambios\n- servicios\n- agente\n");
          }
          return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
        },
      }).start("Release 0.1.0", { id: conflict ? "i2" : "i1" });

      assert.equal(state.status, "done", state.reason);
      assert.match(readFileSync(join(root, "agente.py"), "utf8"), /x = 1/, "lo de la rama quedó en la de la sesión");
      if (conflict) {
        assert.match(feedback, /quedaron conflictos marcados[\s\S]*CHANGELOG\.md/);
        const log = sh(["log", "-1", "--format=%P"]).stdout.trim().split(" ");
        assert.equal(log.length, 2, "el merge quedó cerrado (commit con dos padres)");
        assert.doesNotMatch(readFileSync(join(root, "CHANGELOG.md"), "utf8"), /<<<<<<<|>>>>>>>/);
      } else {
        assert.match(feedback, /Integré `pr-7` en la rama de la sesión sin conflictos/);
      }
      const ev = readFileSync(join(root, ".opensoma", "runs", state.id, "events.jsonl"), "utf8");
      assert.match(ev, /"type":"branch_integrated"/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}
