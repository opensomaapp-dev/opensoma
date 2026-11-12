import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEngine } from "../src/run/engine.mjs";
import { createBoard } from "../src/run/board.mjs";
import { getTask } from "../src/board/store.mjs";
import { addCodeComment, readCodeComments, sendCodeComments, updateCodeComment } from "../src/run/code-review.mjs";

const TEAM = `
version: 1
name: editor
versioning: carpeta
roles:
  tech-lead:
    tool: claude-code
    produces: [tasks]
  dev:
    tool: claude-code
    access: write
    consumes: [tasks]
    produces: [code]
flow:
  - tech-lead -> dev
`;

test("comentarios del editor: borradores, se editan y se quitan; sin texto no se guardan", () => {
  const root = mkdtempSync(join(tmpdir(), "osm-codecomments-"));
  try {
    assert.throws(() => addCodeComment(root, { file: "App.java", text: "  " }), /Escribí el comentario/);
    assert.throws(() => addCodeComment(root, { file: "../fuera.txt", text: "x" }), /Archivo inválido/);
    const a = addCodeComment(root, { file: "src\\App.java", line: 3, endLine: 5, excerpt: "class App {}", text: "Renombrala" });
    assert.equal(a.file, "src/App.java");
    assert.deepEqual([a.line, a.endLine, a.status], [3, 5, "borrador"]);
    const b = addCodeComment(root, { file: "README.md", text: "Explicá cómo correrlo" });
    assert.equal(b.line, null, "sin línea: todo el archivo");
    updateCodeComment(root, a.id, { text: "Renombrala a Aplicacion" });
    assert.equal(readCodeComments(root).comments[0].text, "Renombrala a Aplicacion");
    updateCodeComment(root, b.id, { remove: true });
    assert.equal(readCodeComments(root).comments.length, 1);
    assert.throws(() => sendCodeComments(root, "nada"), /No existe|corrida/i);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("enviar al equipo: una tarea por archivo para el que trabaja por tarea, y al retomar la sesión la hace", { timeout: 120_000 }, async () => {
  const root = mkdtempSync(join(tmpdir(), "osm-codecomments-"));
  writeFileSync(join(root, "README.md"), "# demo\n");
  writeFileSync(join(root, "team.yaml"), TEAM);
  try {
    const order = [];
    const prompts = [];
    const engine = createEngine(root, {
      runStep: async (step) => {
        const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
        order.push(step.roleId);
        prompts.push(step.prompt);
        if (step.roleId === "tech-lead" && order.length === 1) createBoard(root).createTask({ title: "Alta", description: "x", labels: [`run:${runId}`, "role:dev"] });
        if (step.roleId === "dev") writeFileSync(join(step.cwd, "App.java"), "class App {}\n");
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      },
    });
    let state = await engine.start("Alta de usuarios", { id: "ed1" });
    assert.equal(state.status, "done", state.reason);

    assert.throws(() => sendCodeComments(root, "ed1"), /No hay comentarios/);
    addCodeComment(root, { file: "App.java", line: 1, excerpt: "class App {}", text: "Renombrá la clase a Aplicacion" });
    addCodeComment(root, { file: "App.java", line: 1, endLine: 1, text: "Y agregale un comentario" });
    addCodeComment(root, { file: "docs/uso.md", text: "Escribí cómo se usa" });
    const r = sendCodeComments(root, "ed1");
    assert.equal(r.tasks.length, 2, "una tarea por archivo");
    assert.deepEqual(r.tasks.map((t) => [t.file, t.role, t.comments]), [["App.java", "dev", 2], ["docs/uso.md", "dev", 1]]);
    const t = getTask(root, r.tasks[0].taskId);
    assert.equal(t.title, "Cambios pedidos en el editor: App.java");
    assert.deepEqual(t.labels, ["run:ed1", "role:dev", "revision", "despachar"]);
    assert.match(t.description, /App\.java:1[\s\S]*class App \{\}[\s\S]*Renombrá la clase/);
    assert.match(getTask(root, r.tasks[1].taskId).description, /no existe todavía/);
    const sent = readCodeComments(root).comments;
    assert.ok(sent.every((c) => c.status === "enviado" && c.run === "ed1" && c.task));
    assert.throws(() => updateCodeComment(root, sent[0].id, { text: "otro" }), /Ya se envió/);

    state = await engine.resume("ed1");
    assert.equal(state.status, "done", state.reason);
    assert.ok(prompts.slice(2).some((p) => /Renombrá la clase a Aplicacion/.test(p)), "el dev recibe los comentarios");
    assert.equal(getTask(root, r.tasks[0].taskId).status, "done");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
