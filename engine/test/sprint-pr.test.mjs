// Un PR por sprint (`board/sprint.mjs`, `openSprintPr`), los ítems que entregan su rama sin PR (`deliverItem`) y de
// dónde parte la sesión de un ítem: lo del último sprint más lo que ya entregaron los ítems de los que depende
// (`itemBase`, y el motor que lo junta al arrancar). Con git de verdad: dos oficinas y un remoto.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { claimSharedTask, closeSharedSprint, createSharedTask, finishSharedTask, sharedBoard } from "../src/board/shared.mjs";
import { openSprintPr, prOf } from "../src/board/sprint.mjs";
import { deliverItem, itemBase } from "../src/run/project-task.mjs";
import { createEngine } from "../src/run/engine.mjs";
import { listTasks } from "../src/board/store.mjs";

const git = (cwd, ...args) => {
  const r = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args], { cwd, encoding: "utf8", windowsHide: true });
  assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
};
const A = { account: "ana@empresa.test", floor: "PC-OFICINA-A" };
const B = { account: "beto@empresa.test", floor: "PC-OFICINA-B" };
const clean = (base) => rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });

function twoOffices() {
  const base = mkdtempSync(join(tmpdir(), "opensoma-sprint-pr-"));
  const remote = join(base, "remoto.git");
  git(base, "init", "-q", "--bare", "-b", "main", remote);
  const office = (name) => {
    const dir = join(base, name);
    git(base, "clone", "-q", remote, dir);
    return dir;
  };
  const a = office("oficina-a");
  writeFileSync(join(a, "README.md"), "# Proyecto\n");
  git(a, "add", "-A");
  git(a, "commit", "-q", "-m", "inicio");
  git(a, "push", "-q", "origin", "HEAD:main");
  return { base, remote, a, b: office("oficina-b") };
}
/** Una rama de sesión con un archivo, subida al remoto (lo que hace `deliverItem` al terminar). */
function delivered(dir, run, file, { push = true } = {}) {
  git(dir, "checkout", "-q", "-b", `feature/${run}`, "origin/main");
  writeFileSync(join(dir, file), `${file}\n`);
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", `${run}: ${file}`);
  if (push) git(dir, "push", "-q", "origin", `feature/${run}`);
  git(dir, "checkout", "-q", "--detach", "origin/main");
}

test("prOf: el link y el número del PR, de lo que contesta gh", () => {
  assert.deepEqual(prOf("Creating pull request…\nhttps://github.com/yo/app/pull/14\n"), { url: "https://github.com/yo/app/pull/14", number: 14 });
  assert.equal(prOf("algo salió mal"), null);
});

test("de dónde parte un ítem: lo del último sprint si su PR no se mergeó, más las ramas que ya entregaron sus dependencias", () => {
  const { base, a, b } = twoOffices();
  try {
    createSharedTask(a, { title: "Contrato de eventos", by: A });
    createSharedTask(a, { title: "Publicador", dependsOn: ["P-1"], by: A });
    createSharedTask(a, { title: "Consumidor", dependsOn: ["P-3"], by: A });
    createSharedTask(a, { title: "Esquema", by: A });
    // P-1 se terminó en A y entregó su rama: P-2 (en B) se puede tomar ya, sin cerrar el sprint, y parte de esa rama
    delivered(a, "20261120-aaaa", "contrato.json");
    claimSharedTask(a, "P-1", { by: A, run: "20261120-aaaa" });
    finishSharedTask(a, "P-1", { by: A });
    let from = itemBase(b, "P-2");
    assert.deepEqual([from.ref, from.branch, from.merges], ["origin/main", "main", [{ id: "P-1", ref: "origin/feature/20261120-aaaa", label: "feature/20261120-aaaa" }]]);
    assert.equal(claimSharedTask(b, "P-2", { by: B }).status, "doing");

    // Se cerró el sprint 1 con su rama (el PR todavía no se mergeó): se parte de ahí, que ya trae P-1
    git(a, "push", "-q", "origin", "feature/20261120-aaaa:sprint/1");
    closeSharedSprint(a, { by: A, branch: "sprint/1" });
    from = itemBase(b, "P-2");
    assert.deepEqual([from.ref, from.branch, from.merges], ["origin/sprint/1", "sprint/1", []]);
    assert.match(from.label, /sprint 1/);
    // La persona mergeó el PR del sprint: se vuelve a partir de main
    git(a, "push", "-q", "origin", "origin/sprint/1:refs/heads/main");
    from = itemBase(b, "P-2");
    assert.deepEqual([from.ref, from.merges], ["origin/main", []]);

    // Terminado en otra PC sin entregar su rama: no se puede partir de ahí, y se dice qué PC tiene que entregarlo
    delivered(a, "20261120-bbbb", "esquema.sql", { push: false });
    claimSharedTask(a, "P-4", { by: A, run: "20261120-bbbb" });
    finishSharedTask(a, "P-4", { by: A });
    createSharedTask(a, { title: "Migraciones", dependsOn: ["P-4"], by: A });
    assert.throws(() => itemBase(b, "P-5"), /P-4 \(PC-OFICINA-A\) está terminado pero su rama no se entregó/);
    // …en la PC que lo hizo, su rama está: sí se puede
    assert.deepEqual(itemBase(a, "P-5").merges, [{ id: "P-4", ref: "feature/20261120-bbbb", label: "feature/20261120-bbbb" }]);
  } finally {
    clean(base);
  }
});

test("cerrar el sprint abre un solo PR: sube la rama como sprint/<n> y la abre contra main; sin gh, deja el link", () => {
  const { base, a } = twoOffices();
  try {
    delivered(a, "20261121-cccc", "todo.txt", { push: false });
    const calls = [];
    const cli = (cwd, args) => {
      calls.push(args);
      return args[1] === "create" ? { ok: true, out: "https://github.com/yo/app/pull/7", err: "" } : { ok: false, out: "", err: "" };
    };
    const integration = { branch: "feature/20261121-cccc", base: "origin/main", run: null, merged: [{ front: "P-1", title: "Contrato", by: "PC-OFICINA-A" }, { front: "P-2", title: "Publicador", by: "PC-OFICINA-B" }] };
    const r = openSprintPr(a, { n: 3, goal: "El canal transporta mensajes", integration }, { cli });
    assert.deepEqual([r.branch, r.pr, r.error], ["sprint/3", { url: "https://github.com/yo/app/pull/7", number: 7 }, null]);
    assert.equal(git(a, "ls-remote", "origin", "refs/heads/sprint/3").split(/\s+/)[0], git(a, "rev-parse", "feature/20261121-cccc"));
    const create = calls.find((c) => c[1] === "create");
    assert.deepEqual(create.slice(0, 8), ["pr", "create", "--base", "main", "--head", "sprint/3", "--title", "Sprint 3: El canal transporta mensajes"]);

    // Sin gh (o sin sesión): la rama igual queda subida, y no hay PR
    const none = openSprintPr(a, { n: 3, integration }, { cli: () => ({ ok: false, out: "", err: "no está instalada la herramienta de GitHub (gh)" }) });
    assert.deepEqual([none.branch, none.pr, none.error], ["sprint/3", null, "no está instalada la herramienta de GitHub (gh)"]);
  } finally {
    clean(base);
  }
});

test("entregar un ítem publica su rama (sin PR); una sesión que no es de un ítem, o que no terminó, no entrega", () => {
  const got = [];
  const publish = (root, id, opts) => (got.push([id, opts.by.floor]), { branch: `feature/${id}` });
  const done = { id: "20261122-dddd", status: "done", projectTask: { id: "P-2" }, tasks: { "TASK-1": { status: "done" } } };
  assert.deepEqual(deliverItem("/x", done, { publish }), { ok: true, branch: "feature/20261122-dddd" });
  assert.equal(got.length, 1);
  assert.equal(deliverItem("/x", { ...done, projectTask: null }, { publish }), null);
  assert.equal(deliverItem("/x", { ...done, status: "blocked" }, { publish }), null);
  assert.equal(deliverItem("/x", { ...done, tasks: { "TASK-1": { status: "blocked" } } }, { publish }), null);
  assert.deepEqual(deliverItem("/x", done, { publish: () => { throw new Error("sin red\nmás"); } }), { ok: false, error: "sin red" });
});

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

test("la sesión de un ítem junta al arrancar lo que entregaron sus dependencias; lo que choca lo junta una tarea del dev; y no abre PR", { timeout: 120000 }, async () => {
  const root = mkdtempSync(join(tmpdir(), "opensoma-item-"));
  try {
    git(root, "init", "-q", "-b", "main");
    writeFileSync(join(root, "INDICE.md"), "# Índice\n");
    writeFileSync(join(root, "team.yaml"), TEAM);
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "inicio");
    // Dos ítems de los que depende, entregados: uno suma un archivo, el otro toca el índice que también cambió main
    git(root, "checkout", "-q", "-b", "feature/dep");
    writeFileSync(join(root, "contrato.json"), "{}\n");
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "dep");
    git(root, "checkout", "-q", "-b", "feature/choca", "main");
    writeFileSync(join(root, "INDICE.md"), "# Índice\n- lo de P-2\n");
    git(root, "commit", "-q", "-am", "choca");
    git(root, "checkout", "-q", "main");
    writeFileSync(join(root, "INDICE.md"), "# Índice\n- lo del sprint\n");
    git(root, "commit", "-q", "-am", "sprint");

    const roles = [];
    const engine = createEngine(root, {
      runStep: async (step) => {
        roles.push(step.roleId);
        if (step.roleId === "dev" && existsSync(join(step.cwd, "INDICE.md")) && /<{7}/.test(readFileSync(join(step.cwd, "INDICE.md"), "utf8"))) {
          writeFileSync(join(step.cwd, "INDICE.md"), "# Índice\n- lo del sprint\n- lo de P-2\n");
        }
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      },
    });
    const state = await engine.start("Consumidor del canal", {
      id: "i1",
      projectTask: { id: "P-3", title: "Consumidor" },
      base: { ref: "main", branch: "main", label: "lo del sprint", merges: [{ id: "P-1", ref: "feature/dep", label: "feature/dep" }, { id: "P-2", ref: "feature/choca", label: "feature/choca" }] },
    });
    assert.equal(state.status, "done", state.reason);
    // Lo que no chocó entró al arrancar; lo que chocó, por una tarea del dev
    assert.deepEqual(state.itemBase, { label: "lo del sprint", merged: ["P-1"] });
    assert.deepEqual(state.startConflicts.map((c) => [c.id, c.files]), [["P-2", ["INDICE.md"]]]);
    const joinTask = listTasks(root).find((t) => (t.labels ?? []).includes("integrar:feature/choca"));
    assert.ok(joinTask, "hay una tarea que junta lo de P-2");
    assert.match(state.order, /Antes de empezar: TASK-\d+ \(P-2\) junta/);
    const branch = state.branch;
    assert.equal(git(root, "show", `${branch}:contrato.json`), "{}");
    assert.equal(git(root, "show", `${branch}:INDICE.md`), "# Índice\n- lo del sprint\n- lo de P-2");
    // No abre PR: el rol que lo abre no corre, se entrega con el sprint
    assert.ok(!roles.includes("publicador"), "el publicador no corre en la sesión de un ítem");
    const events = readFileSync(join(root, ".opensoma", "runs", "i1", "events.jsonl"), "utf8");
    assert.match(events, /"type":"delivery_skipped","role":"publicador","reason":"se entrega con el sprint/);
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});

test("el tablero deja de cada sprint su rama y su PR", () => {
  const { base, a, b } = twoOffices();
  try {
    createSharedTask(a, { title: "Algo", by: A });
    claimSharedTask(a, "P-1", { by: A });
    finishSharedTask(a, "P-1", { by: A });
    closeSharedSprint(a, { by: A, branch: "sprint/1", pr: { url: "https://github.com/yo/app/pull/3", number: 3 } });
    const [s1] = sharedBoard(b).sprints.history;
    assert.deepEqual([s1.branch, s1.pr], ["sprint/1", { url: "https://github.com/yo/app/pull/3", number: 3 }]);
  } finally {
    clean(base);
  }
});
