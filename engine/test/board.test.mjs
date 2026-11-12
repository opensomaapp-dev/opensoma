import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTask, editTask, formatTask, getTask, listTasks, normalizeStatus } from "../src/board/store.mjs";
import { handleMessage } from "../src/board/mcp-server.mjs";
import { importBacklog } from "../src/board/import-backlog.mjs";
import { boardServer } from "../src/run/board.mjs";

const tmp = (p) => mkdtempSync(join(tmpdir(), p));

test("tablero: crear, listar con 'lista' según dependencias, editar y leer", () => {
  const root = tmp("osm-board-");
  try {
    const a = createTask(root, { title: "Base", labels: ["run:r1", "role:dev"], acceptance: ["compila"] });
    const b = createTask(root, { title: "Alta", labels: ["run:r1", "role:dev"], dependsOn: [a.id], description: "Alta de usuarios" });
    assert.deepEqual([a.id, b.id], ["TASK-1", "TASK-2"]);
    let list = listTasks(root, { label: "run:r1" });
    assert.deepEqual(list.map((t) => [t.id, t.ready]), [["TASK-1", true], ["TASK-2", false]]);
    editTask(root, a.id, { status: "In Progress" });
    assert.equal(getTask(root, a.id).status, "doing", "acepta los nombres de Backlog.md");
    editTask(root, a.id, { status: "done", check: [1], note: "listo\ncon dos líneas" });
    list = listTasks(root, { label: "run:r1" });
    assert.equal(list[1].ready, true, "con la dependencia hecha, la otra queda lista");
    const t = getTask(root, a.id);
    assert.equal(t.acceptance[0].done, true);
    assert.equal(t.notes[0].text, "listo\ncon dos líneas", "las notas de varias líneas se conservan");
    assert.match(formatTask(root, getTask(root, b.id)), /TASK-2 — Alta\nEstado: Pendiente[\s\S]*Depende de: TASK-1[\s\S]*Alta de usuarios/);
    assert.throws(() => editTask(root, a.id, { check: [5] }), /no tiene el criterio 5/);
    assert.throws(() => normalizeStatus("archivada"), /Estado desconocido/);
    // Archivo legible
    assert.match(readFileSync(join(root, ".opensoma/board/tasks/TASK-2.md"), "utf8"), /title: Alta[\s\S]*## Descripción\n\nAlta de usuarios/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("tablero: estados con el vocabulario del equipo (board.yaml)", () => {
  const root = tmp("osm-board-");
  try {
    mkdirSync(join(root, ".opensoma/board"), { recursive: true });
    writeFileSync(join(root, ".opensoma/board/board.yaml"), "statuses:\n  todo: Borrador\n  doing: En redacción\n  done: Presentado\n");
    const t = createTask(root, { title: "Demanda" });
    assert.match(formatTask(root, t), /Estado: Borrador/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("MCP: initialize, lista de herramientas, crear, marcar criterios y no cambiar estados", () => {
  const root = tmp("osm-mcp-");
  try {
    const init = handleMessage(root, { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } });
    assert.equal(init.result.protocolVersion, "2025-03-26");
    assert.equal(init.result.serverInfo.name, "opensoma");
    assert.equal(handleMessage(root, { jsonrpc: "2.0", method: "notifications/initialized" }), null);
    const tools = handleMessage(root, { jsonrpc: "2.0", id: 2, method: "tools/list" }).result.tools.map((t) => t.name);
    assert.deepEqual(tools, ["task_create", "task_list", "task_view", "task_edit", "spec_list", "spec_read", "spec_write", "mapa", "buscar", "simbolos", "recordar", "memoria", "donde_se_usa"]);
    const call = (name, args, id = 3) => handleMessage(root, { jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } }).result;
    assert.match(call("task_create", { title: "Redactar", labels: ["run:j1"], acceptance: ["Hechos", "Pruebas"] }).content[0].text, /Creada TASK-1/);
    assert.match(call("task_edit", { id: "TASK-1", check: [2], note: "pruebas listadas" }).content[0].text, /\[x\] #2 Pruebas/);
    const denied = call("task_edit", { id: "TASK-1", status: "done" });
    assert.equal(denied.isError, true);
    assert.match(denied.content[0].text, /lo mueve el orquestador/);
    assert.match(call("task_list", { label: "run:j1" }).content[0].text, /TASK-1 \[Pendiente\] Redactar/);
    assert.equal(call("task_view", { id: "TASK-9" }).isError, true);
    assert.equal(handleMessage(root, { jsonrpc: "2.0", id: 9, method: "resources/list" }).error.code, -32601);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("MCP por stdio, como lo arranca una herramienta (varias tareas a la vez sin pisarse)", async () => {
  const root = tmp("osm-mcp-io-");
  try {
    const run = () =>
      new Promise((resolve, reject) => {
        const s = boardServer(root);
        const p = spawn(s.command, s.args, { stdio: ["pipe", "pipe", "inherit"] });
        let out = "";
        p.stdout.on("data", (d) => (out += d));
        p.on("error", reject);
        p.on("close", () => resolve(out.trim().split("\n").map((l) => JSON.parse(l))));
        const msgs = [
          { jsonrpc: "2.0", id: 1, method: "initialize", params: {} },
          { jsonrpc: "2.0", method: "notifications/initialized" },
          ...Array.from({ length: 5 }, (_, i) => ({ jsonrpc: "2.0", id: 10 + i, method: "tools/call", params: { name: "task_create", arguments: { title: `T${i}` } } })),
        ];
        p.stdin.end(msgs.map((m) => JSON.stringify(m)).join("\n") + "\n");
      });
    // Dos herramientas a la vez creando tareas
    const [a, b] = await Promise.all([run(), run()]);
    assert.equal(a[0].result.serverInfo.name, "opensoma");
    assert.equal(a.length + b.length, 12, "respuesta por cada pedido (las notificaciones no responden)");
    const ids = listTasks(root).map((t) => t.id);
    assert.equal(ids.length, 10);
    assert.equal(new Set(ids).size, 10, "ningún número repetido");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("importar un tablero de Backlog.md conserva números, estados, criterios y dependencias", () => {
  const root = tmp("osm-imp-");
  try {
    mkdirSync(join(root, "backlog/tasks"), { recursive: true });
    writeFileSync(
      join(root, "backlog/tasks/task-1 - Base.md"),
      "---\nid: task-1\ntitle: Base\nstatus: Done\nlabels: [run:x]\ndependencies: []\ncreated_date: '2026-10-01 10:00'\n---\n\n## Description\n\n<!-- SECTION:DESCRIPTION:BEGIN -->\nCrear la base\n<!-- SECTION:DESCRIPTION:END -->\n\n## Acceptance Criteria\n<!-- AC:BEGIN -->\n- [x] #1 Compila\n- [ ] #2 Tiene tests\n<!-- AC:END -->\n",
    );
    writeFileSync(join(root, "backlog/tasks/task-3 - Alta.md"), "---\nid: TASK-3\ntitle: Alta\nstatus: In Progress\ndependencies: [task-1]\n---\n\n## Description\n\nAlta\n");
    const r = importBacklog(root);
    assert.deepEqual(r.imported.sort(), ["TASK-1", "TASK-3"]);
    const t1 = getTask(root, "TASK-1");
    assert.equal(t1.status, "done");
    assert.deepEqual(t1.acceptance, [{ text: "Compila", done: true }, { text: "Tiene tests", done: false }]);
    assert.equal(t1.description, "Crear la base");
    const t3 = getTask(root, "TASK-3");
    assert.equal(t3.status, "doing");
    assert.deepEqual(t3.dependsOn, ["TASK-1"]);
    assert.deepEqual(importBacklog(root).skipped.sort(), ["TASK-1", "TASK-3"], "la segunda vez no pisa nada");
    assert.equal(createTask(root, { title: "Nueva" }).id, "TASK-4", "sigue la numeración");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("tablero: una tarea sin descripción se lee con descripción vacía", () => {
  const root = tmp("osm-board-");
  try {
    const t = createTask(root, { title: "Sin texto" });
    assert.equal(getTask(root, t.id).description, "");
    assert.match(readFileSync(join(root, `.opensoma/board/tasks/${t.id}.md`), "utf8"), /\(sin descripción\)/, "el archivo sigue siendo legible");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// Corrida real 20261019-f9a2: el tech lead escribió la descripción con sus propios títulos (## Outcome, ## Technical
// work…). Se leía hasta el primer "## ": el dev recibía la tarea sin descripción y, al pasarla a "en curso", se perdía.
test("tablero: una descripción con títulos propios se lee completa y no se pierde al reescribir la tarea", () => {
  const root = mkdtempSync(join(tmpdir(), "osm-board-desc-"));
  try {
    const description = ["## Objetivo", "Escrito de contestación completo.", "", "## Alcance", "- Hechos", "- Derecho", "", "## Notas", "una nota del que la escribió"].join("\n");
    const id = createTask(root, { title: "Contestación", description, acceptance: ["Cita los artículos"] }).id;
    assert.equal(getTask(root, id).description, description, "se lee completa, incluso con su propio ## Notas");
    editTask(root, id, { status: "doing" });
    editTask(root, id, { note: "empecé" });
    const t = getTask(root, id);
    assert.equal(t.description, description, "sigue igual después de reescribir la tarea");
    assert.deepEqual(t.notes.map((n) => n.text), ["empecé"], "las notas de opensoma no se mezclan con la descripción");
    assert.match(formatTask(root, t), /## Objetivo[\s\S]*## Alcance[\s\S]*- Derecho/, "el agente la recibe entera");
    // Sin descripción sigue andando igual
    const empty = createTask(root, { title: "Sin nada" }).id;
    editTask(root, empty, { note: "hola" });
    assert.deepEqual([getTask(root, empty).description, getTask(root, empty).notes.length], ["", 1]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
