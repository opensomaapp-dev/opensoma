import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as versions from "../src/run/workspace/versions.mjs";
import { planCloseTasks } from "./fixtures/plan-tasks.mjs";
import {
  addComment,
  createEntry,
  listDir,
  diffRows,
  fileKind,
  readRevision,
  revisionFile,
  revisionFiles,
  safeRel,
  saveEdit,
  sendRevision,
  setReviewed,
  updateComment,
} from "../src/run/revision.mjs";

const TEAM = `version: 1
name: estudio
versioning: carpeta
roles:
  analista:
    tool: claude-code
    stage: plan
    produces: [tasks]
  redactor:
    tool: claude-code
    stage: task
    consumes: [tasks]
  revisor:
    tool: cursor
    stage: task
    access: read-only
flow:
  - analista -> redactor
  - redactor -> revisor
`;

/** Proyecto sin git con una corrida: el redactor escribió la demanda (TASK-1) y se borró un borrador viejo. */
function folderRun() {
  const root = mkdtempSync(join(tmpdir(), "osm-rev-"));
  writeFileSync(join(root, "team.yaml"), TEAM);
  mkdirSync(join(root, "casos"), { recursive: true });
  writeFileSync(join(root, "casos", "hechos.md"), "# Hechos\n\nIngresó en 2019.\n");
  writeFileSync(join(root, "viejo.txt"), "borrar\n");
  const v0 = versions.save(root, "inicio", { force: true });
  writeFileSync(join(root, "casos", "hechos.md"), "# Hechos\n\nIngresó el 01/03/2019.\n\nLo despidieron sin causa.\n");
  writeFileSync(join(root, "casos", "demanda.md"), "# Demanda\n\n## Hechos\n\nEl actor ingresó...\n");
  rmSync(join(root, "viejo.txt"));
  const v1 = versions.save(root, "TASK-1", { force: true });
  const id = "20261011-test";
  mkdirSync(join(root, ".opensoma", "runs", id), { recursive: true });
  const state = {
    id,
    status: "waiting_approval",
    createdAt: new Date(Date.now() + 60_000).toISOString(),
    versioning: "carpeta",
    integrationDir: root,
    startSha: v0.id ?? v0,
    tasks: { "TASK-1": { id: "TASK-1", title: "Demanda", role: "redactor", status: "done", startSha: v0.id ?? v0, endSha: v1.id ?? v1 } },
  };
  writeFileSync(join(root, ".opensoma", "runs", id, "state.json"), JSON.stringify(state));
  return { root, id };
}

test("tipo de archivo según la extensión (y binario si tiene bytes nulos)", () => {
  assert.equal(fileKind("casos/demanda.md"), "markdown");
  assert.equal(fileKind("src/App.java"), "code");
  assert.equal(fileKind("liquidacion.xlsx"), "office");
  assert.equal(fileKind("escrito.pdf"), "office");
  assert.equal(fileKind("logo.png"), "image");
  assert.equal(fileKind("aviso.eml"), "email");
  assert.equal(fileKind("Dockerfile"), "code");
  assert.equal(fileKind("datos.bin", Buffer.from([1, 0, 2])), "binary");
  assert.equal(fileKind("notas"), "text");
});

test("rutas: nunca se sale de la carpeta del trabajo", () => {
  assert.equal(safeRel("C:/p", "casos\\demanda.md"), "casos/demanda.md");
  assert.throws(() => safeRel("C:/p", "../secreto.txt"), /inválida/);
  // Solo en Windows "C:/…" es una ruta absoluta; en Linux es un nombre más, dentro de la carpeta
  if (process.platform === "win32") assert.throws(() => safeRel("C:/p", "C:/Windows/win.ini"), /inválida/);
  assert.throws(() => safeRel("/p", "a/../../etc/passwd"), /inválida/);
  assert.throws(() => safeRel("C:/p", ""), /inválida/);
});

test("sin git: archivos nuevos, cambiados y borrados de la corrida, con antes y ahora", () => {
  const { root, id } = folderRun();
  try {
    const files = revisionFiles(root, id);
    assert.deepEqual(
      files.map((f) => [f.path, f.status, f.kind]),
      [
        ["casos/demanda.md", "nuevo", "markdown"],
        ["casos/hechos.md", "cambiado", "markdown"],
        ["viejo.txt", "borrado", "text"],
      ],
    );
    const f = revisionFile(root, id, "casos/hechos.md");
    assert.equal(f.before, "# Hechos\n\nIngresó en 2019.\n");
    assert.match(f.after, /sin causa/);
    assert.equal(f.editable, true);
    assert.ok(f.rows.some((r) => r.type === "add" && r.text === "Lo despidieron sin causa." && r.new === 5));
    assert.ok(f.rows.some((r) => r.type === "del" && r.text === "Ingresó en 2019."));
    const gone = revisionFile(root, id, "viejo.txt");
    assert.equal(gone.status, "borrado");
    assert.equal(gone.editable, false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("con git: lo commiteado, lo que se está escribiendo y lo nuevo sin seguimiento", () => {
  const root = mkdtempSync(join(tmpdir(), "osm-rev-git-"));
  const sh = (...a) => spawnSync("git", a, { cwd: root, encoding: "utf8", windowsHide: true });
  try {
    sh("init", "-q", "-b", "main");
    writeFileSync(join(root, "App.java"), "class App {}\n");
    writeFileSync(join(root, "README.md"), "# App\n");
    sh("add", "-A");
    sh("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init");
    const start = sh("rev-parse", "HEAD").stdout.trim();
    writeFileSync(join(root, "App.java"), "class App {\n  void run() {}\n}\n");
    sh("add", "-A");
    sh("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "TASK-1");
    writeFileSync(join(root, "README.md"), "# App\n\nCómo correrla.\n"); // sin commitear
    writeFileSync(join(root, "Nuevo.java"), "class Nuevo {}\n"); // sin seguimiento
    mkdirSync(join(root, ".opensoma", "runs", "r1"), { recursive: true });
    writeFileSync(join(root, ".opensoma", "runs", "r1", "state.json"), JSON.stringify({ id: "r1", status: "done", integrationDir: root, mode: "project", startSha: start, baseBranch: "main", tasks: {} }));
    const files = revisionFiles(root, "r1");
    assert.deepEqual(
      files.map((f) => [f.path, f.status]),
      [
        ["App.java", "cambiado"],
        ["Nuevo.java", "nuevo"],
        ["README.md", "cambiado"],
      ],
    );
    assert.equal(files[0].added, 3);
    const f = revisionFile(root, "r1", "App.java");
    assert.equal(f.before, "class App {}\n");
    assert.equal(f.kind, "code");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("comentarios: borradores que se editan, se borran y se envían como una tarea por archivo al rol que lo hizo", () => {
  const { root, id } = folderRun();
  try {
    const a = addComment(root, id, { file: "casos/demanda.md", line: 3, excerpt: "## Hechos", text: "Falta el telegrama del 20/09" });
    addComment(root, id, { file: "casos/demanda.md", text: "Usá el formato del estudio" });
    const c = addComment(root, id, { file: "casos/hechos.md", line: 5, text: "Aclarar quién lo despidió" });
    assert.throws(() => addComment(root, id, { file: "../x", text: "y" }), /inválida/);
    updateComment(root, id, c.id, { text: "Aclarar quién lo despidió (el encargado)" });
    const tmp = addComment(root, id, { file: "casos/hechos.md", text: "borrar" });
    updateComment(root, id, tmp.id, { remove: true });
    setReviewed(root, id, "casos/hechos.md", true);

    const calls = [];
    const r = sendRevision(root, id, {
      requestChanges: (_root, _id, req) => (calls.push(req), { taskId: `TASK-${calls.length + 1}`, role: req.role, alive: false }),
    });
    assert.equal(r.tasks.length, 2, "una tarea por archivo");
    const demanda = calls.find((x) => x.title.includes("casos/demanda.md"));
    assert.equal(demanda.role, "redactor", "el rol de la tarea que hizo el archivo");
    assert.equal(demanda.comments.length, 2);
    assert.deepEqual(demanda.comments[0], { file: "casos/demanda.md", line: 3, anchor: null, code: "## Hechos", text: "Falta el telegrama del 20/09" });
    const rev = readRevision(root, id);
    assert.ok(rev.comments.every((x) => x.status === "enviado" && x.task));
    assert.ok(rev.reviewed["casos/hechos.md"]);
    assert.throws(() => updateComment(root, id, a.id, { text: "otro" }), /ya se envió/);
    assert.throws(() => sendRevision(root, id), /No hay comentarios/);

    // Cuando la tarea se hace, el comentario queda "respondido"; la persona lo da por resuelto
    const statePath = join(root, ".opensoma", "runs", id, "state.json");
    const st = JSON.parse(readFileSync(statePath, "utf8"));
    st.tasks["TASK-2"] = { id: "TASK-2", role: "redactor", status: "done" };
    writeFileSync(statePath, JSON.stringify(st));
    const answered = readRevision(root, id).comments.filter((x) => x.task === "TASK-2");
    assert.ok(answered.length && answered.every((x) => x.status === "respondido"));
    updateComment(root, id, answered[0].id, { resolved: true });
    assert.equal(readRevision(root, id).comments.find((x) => x.id === answered[0].id).status, "resuelto");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("la persona edita un archivo: queda guardado (versión propia sin git) y anotado para el equipo", () => {
  const { root, id } = folderRun();
  try {
    saveEdit(root, id, "casos/demanda.md", "# Demanda\n\nCorregida a mano.\n");
    assert.equal(readFileSync(join(root, "casos", "demanda.md"), "utf8"), "# Demanda\n\nCorregida a mano.\n");
    assert.ok(versions.list(root).some((v) => v.message === "Edición de la persona: casos/demanda.md"), "queda como versión propia");
    assert.deepEqual(readRevision(root, id).edits.map((e) => e.path), ["casos/demanda.md"]);
    addComment(root, id, { file: "casos/demanda.md", text: "Completá el petitorio" });
    const calls = [];
    sendRevision(root, id, { requestChanges: (_r, _i, req) => (calls.push(req), { taskId: "TASK-9", role: req.role, alive: false }) });
    assert.match(calls[0].intro, /editó casos\/demanda\.md/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("filas del diff: números de línea de antes y de ahora", () => {
  const rows = diffRows("a\nb\nc\n", "a\nB\nc\nd\n");
  assert.deepEqual(
    rows.map((r) => `${r.type}:${r.old ?? "-"}:${r.new ?? "-"}:${r.text}`),
    ["ctx:1:1:a", "del:2:-:b", "add:-:2:B", "ctx:3:3:c", "add:-:4:d"],
  );
  assert.deepEqual(diffRows("x\n", "x\n").map((r) => r.type), ["ctx"], "sin cambios: todo igual");
});

test("una corrección para un rol del medio de la fila empieza ahí: no se rehacen los pasos anteriores", { timeout: 120_000 }, async () => {
  const { createEngine } = await import("../src/run/engine.mjs");
  const { createBoard } = await import("../src/run/board.mjs");
  const root = mkdtempSync(join(tmpdir(), "osm-rev-mid-"));
  try {
    // Los que escriben llevan access: write (si no, el motor no guarda sus pasos y no se sabe quién hizo qué)
    const team = TEAM.replace("    consumes: [tasks]\n", "    consumes: [tasks]\n    access: write\n");
    writeFileSync(join(root, "team.yaml"), team.replace("  revisor:\n", "  corrector:\n    tool: claude-code\n    stage: task\n    access: write\n  revisor:\n").replace("  - redactor -> revisor\n", "  - redactor -> corrector\n  - corrector -> revisor\n"));
    const order = [];
    const engine = createEngine(root, {
      runStep: async (step) => {
        const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
        order.push(step.roleId);
        if (step.roleId === "analista") {
          createBoard(root).createTask({ title: "Demanda", description: "x", labels: [`run:${runId}`, "role:redactor"] });
          planCloseTasks(root, runId, step.prompt);
        }
        if (step.roleId === "redactor") writeFileSync(join(step.cwd, "demanda.md"), "# Demanda\n");
        if (step.roleId === "corrector") writeFileSync(join(step.cwd, "demanda.md"), "# Demanda corregida\n");
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      },
    });
    let state = await engine.start("Demanda de Pérez", { id: "mid1" });
    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(order, ["analista", "redactor", "corrector", "revisor"]);

    // La persona comenta demanda.md: la escribió por último el corrector → la corrección empieza en él
    addComment(root, "mid1", { file: "demanda.md", text: "Falta el petitorio" });
    const sent = sendRevision(root, "mid1");
    assert.equal(sent.tasks[0].role, "corrector");
    state = await engine.resume("mid1");
    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(order.slice(4), ["despachador", "corrector", "revisor"], "sin ruta clara del despachador: sin pasar de nuevo por el redactor");
    assert.equal(state.tasks[sent.tasks[0].taskId].startAt, "corrector");
    assert.equal(readRevision(root, "mid1").comments[0].status, "respondido");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("rondas: el comentario muestra la respuesta del equipo y lo que cambió; la persona responde y la segunda tarea lleva todo", { timeout: 120_000 }, async () => {
  const { createEngine } = await import("../src/run/engine.mjs");
  const { createBoard } = await import("../src/run/board.mjs");
  const { getTask } = await import("../src/board/store.mjs");
  const { taskFileDiff } = await import("../src/run/revision.mjs");
  const root = mkdtempSync(join(tmpdir(), "osm-rev-rondas-"));
  try {
    writeFileSync(join(root, "team.yaml"), TEAM.replace("    consumes: [tasks]\n", "    consumes: [tasks]\n    access: write\n"));
    let fixes = 0;
    const engine = createEngine(root, {
      runStep: async (step) => {
        const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
        if (step.roleId === "analista") {
          createBoard(root).createTask({ title: "Demanda", description: "x", labels: [`run:${runId}`, "role:redactor"] });
          planCloseTasks(root, runId, step.prompt);
        }
        if (step.roleId === "redactor") {
          const fixing = /Correcciones de la revisión/.test(step.prompt);
          if (fixing) fixes++;
          writeFileSync(join(step.cwd, "demanda.md"), fixing ? `# Demanda\n\n## Petitorio\n\nVersión ${fixes}\n` : "# Demanda\n");
          return { ok: true, text: fixing ? `Agregué el petitorio (versión ${fixes}).\nRESULTADO: ok` : "Escribí la demanda.\nRESULTADO: ok", costUsd: 0, durationMs: 1 };
        }
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      },
    });
    await engine.start("Demanda", { id: "r1" });
    const first = addComment(root, "r1", { file: "demanda.md", line: 1, excerpt: "# Demanda", text: "Falta el petitorio" });
    const s1 = sendRevision(root, "r1");
    await engine.resume("r1");

    let c = readRevision(root, "r1").comments.find((x) => x.id === first.id);
    assert.equal(c.status, "respondido");
    assert.equal(c.reply.role, "redactor");
    assert.match(c.reply.text, /Agregué el petitorio \(versión 1\)/);
    const d = taskFileDiff(root, "r1", "demanda.md", s1.tasks[0].taskId);
    assert.ok(d.rows.some((r) => r.type === "add" && r.text === "## Petitorio"), "lo que cambió esa tarea");

    // No convence: la persona responde en el mismo hilo
    assert.throws(() => addComment(root, "r1", { replyTo: "nope", text: "x" }), /No existe/);
    const second = addComment(root, "r1", { replyTo: first.id, text: "El petitorio tiene que pedir intereses y costas" });
    assert.equal(second.round, 2);
    assert.equal(second.file, "demanda.md");
    assert.equal(second.line, 1, "mismo lugar que el comentario original");
    const s2 = sendRevision(root, "r1");
    const t = getTask(root, s2.tasks[0].taskId);
    assert.match(t.description, /Ronda 2 sobre este mismo punto/);
    assert.match(t.description, /Antes se pidió: Falta el petitorio/);
    assert.match(t.description, /redactor respondió: Agregué el petitorio \(versión 1\)/);
    assert.match(t.description, /Ahora la persona pide: El petitorio tiene que pedir intereses y costas/);
    c = readRevision(root, "r1").comments.find((x) => x.id === first.id);
    assert.equal(c.followedUp, true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("proyecto en una subcarpeta del repositorio (monorepo): rutas relativas al proyecto, se lee y se edita", () => {
  const repo = mkdtempSync(join(tmpdir(), "osm-rev-mono-"));
  const sh = (...a) => spawnSync("git", a, { cwd: repo, encoding: "utf8", windowsHide: true });
  try {
    const root = join(repo, "services", "users");
    mkdirSync(root, { recursive: true });
    sh("init", "-q", "-b", "main");
    writeFileSync(join(repo, "README.md"), "# mono\n");
    writeFileSync(join(root, "App.java"), "class App {}\n");
    sh("add", "-A");
    sh("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init");
    const start = sh("rev-parse", "HEAD").stdout.trim();
    writeFileSync(join(root, "App.java"), "class App {\n  void run() {}\n}\n");
    writeFileSync(join(root, "pom.xml"), "<project/>\n");
    writeFileSync(join(repo, "otro.txt"), "fuera del proyecto\n");
    sh("add", "-A");
    sh("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "opensoma(dev): TASK-1 x");
    mkdirSync(join(root, ".opensoma", "runs", "m1"), { recursive: true });
    writeFileSync(join(root, ".opensoma", "runs", "m1", "state.json"), JSON.stringify({ id: "m1", status: "done", integrationDir: root, mode: "project", startSha: start, baseBranch: "main", tasks: {} }));
    const files = revisionFiles(root, "m1");
    assert.deepEqual(files.map((f) => [f.path, f.status]), [["App.java", "cambiado"], ["pom.xml", "nuevo"]], "solo lo del proyecto, con rutas relativas a él");
    const f = revisionFile(root, "m1", "App.java");
    assert.equal(f.before, "class App {}\n");
    assert.match(f.after, /void run/);
    assert.equal(f.editable, true);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test("explorador: lista todo el proyecto (también lo que git ignora), crea archivos y carpetas sin pisar nada", () => {
  const { root, id } = folderRun();
  try {
    writeFileSync(join(root, ".env"), "DB_PASSWORD=x\n");
    const top = listDir(root, id).map((e) => `${e.type}:${e.name}`);
    assert.ok(top.indexOf("dir:casos") < top.indexOf("file:.env"), "carpetas primero");
    assert.ok(top.includes("file:.env") && top.includes("file:team.yaml"));
    assert.deepEqual(listDir(root, id, "casos").map((e) => e.name), ["demanda.md", "hechos.md"]);
    assert.throws(() => listDir(root, id, "../"), /inválida/);
    createEntry(root, id, "notas/borrador.md", "file");
    createEntry(root, id, "anexos", "dir");
    assert.ok(listDir(root, id, "notas").some((e) => e.name === "borrador.md"));
    assert.throws(() => createEntry(root, id, "casos/demanda.md"), /Ya existe/);
    assert.equal(revisionFile(root, id, "team.yaml").status, "igual", "un archivo que la corrida no tocó");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
