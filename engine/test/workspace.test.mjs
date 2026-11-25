import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as versions from "../src/run/workspace/versions.mjs";
import { chooseKind } from "../src/run/workspace/index.mjs";
import { createEngine } from "../src/run/engine.mjs";
import { createBoard } from "../src/run/board.mjs";
import { resolveExecutable, runCli } from "../src/lib/workflow-tools.mjs";
import { planCloseTasks } from "./fixtures/plan-tasks.mjs";

// El tablero es nativo de opensoma: no hace falta instalar nada
const hasBacklog = true;

test("versiones sin git: guardar, ver qué cambió, diff y volver atrás", () => {
  const root = mkdtempSync(join(tmpdir(), "osm-ver-"));
  try {
    writeFileSync(join(root, "escrito.md"), "# Demanda\n\nHechos:\n- uno\n");
    mkdirSync(join(root, ".opensoma"), { recursive: true });
    writeFileSync(join(root, "team.yaml"), "no cuenta");
    const v1 = versions.save(root, "inicio");
    assert.equal(v1.changed, true);
    assert.equal(versions.save(root, "sin cambios").changed, false, "sin cambios no hay versión nueva");

    writeFileSync(join(root, "escrito.md"), "# Demanda\n\nHechos:\n- uno\n- dos\n");
    writeFileSync(join(root, "anexo.md"), "Prueba A\n");
    assert.deepEqual(versions.changes(root, v1.id), [
      { path: "anexo.md", status: "nuevo" },
      { path: "escrito.md", status: "cambiado" },
    ]);
    const d = versions.diff(root, v1.id);
    assert.match(d, /diff --git a\/escrito\.md b\/escrito\.md\n--- a\/escrito\.md\n\+\+\+ b\/escrito\.md\n@@ -2,3 \+2,4 @@[\s\S]*\+- dos/);
    assert.match(d, /diff --git a\/anexo\.md b\/anexo\.md\nnuevo archivo\n--- \/dev\/null\n\+\+\+ b\/anexo\.md\n@@ -0,0 \+1,1 @@\n\+Prueba A/);
    assert.deepEqual(versions.numstat(root, v1.id), [
      { path: "anexo.md", status: "nuevo", added: 1, removed: 0 },
      { path: "escrito.md", status: "cambiado", added: 1, removed: 0 },
    ]);

    const v2 = versions.save(root, "paso del abogado");
    assert.equal(v2.changed, true);
    assert.deepEqual(versions.changesBetween(root, v1.id, v2.id).sort(), ["anexo.md", "escrito.md"]);
    // Entre dos versiones guardadas (lo que hizo un paso), aunque la carpeta haya cambiado después
    writeFileSync(join(root, "escrito.md"), "otra cosa\n");
    assert.match(versions.diff(root, v1.id, { to: v2.id }), /\+- dos/);
    assert.doesNotMatch(versions.diff(root, v1.id, { to: v2.id }), /otra cosa/);

    versions.restore(root, v1.id);
    assert.equal(readFileSync(join(root, "escrito.md"), "utf8"), "# Demanda\n\nHechos:\n- uno\n");
    assert.equal(existsSync(join(root, "anexo.md")), false, "lo que no estaba se borra");
    assert.equal(readFileSync(join(root, "team.yaml"), "utf8"), "no cuenta", "la config no se toca");
    assert.equal(versions.head(root), v1.id);
    assert.deepEqual(versions.list(root).map((v) => v.message), ["inicio", "paso del abogado"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("lineDiff: muestra solo lo cambiado con contexto", () => {
  const a = Array.from({ length: 20 }, (_, i) => `línea ${i}`).join("\n");
  const b = a.replace("línea 10", "línea diez");
  const d = versions.lineDiff(a, b);
  assert.match(d, /^@@ -8,7 \+8,7 @@\n línea 7\n[\s\S]*-línea 10\n\+línea diez/, "bloque con números de línea, como git");
  assert.doesNotMatch(d, /línea 2\n/, "lejos del cambio no se muestra");
});

test("chooseKind: carpeta sin git → carpeta; se puede forzar", () => {
  const root = mkdtempSync(join(tmpdir(), "osm-kind-"));
  try {
    assert.equal(chooseKind(root), "carpeta");
    assert.equal(chooseKind(root, "git"), "git");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

const TEAM = `
version: 1
name: estudio
verify: "node check.mjs"
roles:
  coordinador:
    tool: claude-code
    produces: [tasks]
  abogado:
    tool: claude-code
    access: write
    consumes: [tasks]
    produces: [escrito]
    replicas: 2
  revisor:
    tool: cursor
    consumes: [escrito]
    produces: [revision]
  entrega:
    tool: claude-code
    stage: close
    access: write
    produces: [carpeta]
flow:
  - coordinador -> abogado
  - abogado -> revisor
  - revisor -> abogado: { when: changes_requested }
`;

test("un equipo sin git (estudio jurídico) trabaja en la carpeta, con versiones por paso", { skip: !hasBacklog && "backlog no instalado", timeout: 120000 }, async () => {
  const root = mkdtempSync(join(tmpdir(), "osm-nogit-"));
  try {
    writeFileSync(join(root, "team.yaml"), TEAM);
    writeFileSync(join(root, "caso.md"), "# Caso 1234\n");
    let reviews = 0;
    const state = await createEngine(root, {
      runStep: async (step) => {
        const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
        let text = "RESULTADO: ok";
        if (step.roleId === "coordinador") {
          createBoard(root).createTask({ title: "Redactar demanda", description: "x", labels: [`run:${runId}`, "role:abogado"] });
          planCloseTasks(root, runId, step.prompt);
        }
        if (step.roleId === "abogado") writeFileSync(join(step.cwd, "demanda.md"), reviews ? "# Demanda\nCon pruebas\n" : "# Demanda\n");
        if (step.roleId === "revisor") {
          reviews += 1;
          if (reviews === 1) text = "Faltan las pruebas.\nRESULTADO: changes_requested";
          else assert.match(step.prompt, /demanda\.md/, "el revisor ve qué cambió (sin git)");
        }
        if (step.roleId === "entrega") writeFileSync(join(step.cwd, "indice.md"), "- demanda.md\n");
        return { ok: true, text, costUsd: 0, durationMs: 1 };
      },
      runVerify: async () => ({ ok: true, exitCode: 0, output: "ok", durationMs: 1, timedOut: false }),
    }).start("Preparar la demanda del caso 1234", { id: "j1" });

    assert.equal(state.status, "done", state.reason);
    assert.equal(state.versioning, "carpeta");
    assert.equal(state.parallel, 1, "sin git, de a una tarea (aunque el rol tenga réplicas)");
    assert.equal(state.integrationDir, root);
    assert.equal(readFileSync(join(root, "demanda.md"), "utf8"), "# Demanda\nCon pruebas\n");
    assert.ok(existsSync(join(root, "indice.md")));
    assert.equal(existsSync(join(root, ".git")), false, "nunca crea un repositorio");
    // Una versión por paso que cambió algo, más la del inicio
    const msgs = versions.list(root).map((v) => v.message);
    assert.equal(msgs[0], "inicio");
    assert.ok(msgs.some((m) => /^abogado: /.test(m)) && msgs.some((m) => /^entrega: /.test(m)));
    assert.match(readFileSync(state.report, "utf8"), /se ve en la sesión → \*\*Revisión\*\*/);

    // Deshacer toda la corrida
    versions.restore(root, state.startSha);
    assert.equal(existsSync(join(root, "demanda.md")), false);
    assert.equal(readFileSync(join(root, "caso.md"), "utf8"), "# Caso 1234\n");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
