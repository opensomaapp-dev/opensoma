// Integración entre oficinas (`run/integrate.mjs`), con git de verdad: dos oficinas, un remoto y frentes con sus ramas.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { contractFiles, integrate, integrationPlan, lastIntegration } from "../src/run/integrate.mjs";
import { loadRun } from "../src/run/engine.mjs";
import { claimSharedTask, createSharedTask, editSharedTask, finishSharedTask, sharedBoard } from "../src/board/shared.mjs";

const git = (cwd, ...args) => {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", windowsHide: true });
  assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
};
const A = { account: "ana@empresa.test", floor: "PC-OFICINA-A" };
const B = { account: "beto@empresa.test", floor: "PC-OFICINA-B" };
const clean = (base) => rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });

function twoOffices() {
  const base = mkdtempSync(join(tmpdir(), "opensoma-integra-prueba-"));
  const remote = join(base, "remoto.git");
  git(base, "init", "-q", "--bare", "-b", "main", remote);
  const office = (name) => {
    const dir = join(base, name);
    git(base, "clone", "-q", remote, dir);
    for (const [k, v] of [["user.name", name], ["user.email", `${name}@empresa.test`], ["commit.gpgsign", "false"], ["core.autocrlf", "false"]]) git(dir, "config", k, v);
    writeFileSync(join(dir, ".git", "info", "exclude"), ".opensoma/\n");
    return dir;
  };
  const a = office("oficina-a");
  writeFileSync(join(a, "README.md"), "# Turnos\n");
  git(a, "add", "-A");
  git(a, "commit", "-q", "-m", "inicio");
  git(a, "push", "-q", "origin", "HEAD:main");
  const b = office("oficina-b");
  return { base, remote, a, b };
}

/** Una sesión que hizo un frente: su rama con un cambio, y su estado guardado (como lo deja el motor). */
function session(dir, id, files, { push = false } = {}) {
  git(dir, "checkout", "-q", "-b", `feature/${id}`, "origin/main");
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text);
  }
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", `trabajo de ${id}`);
  if (push) git(dir, "push", "-q", "origin", `feature/${id}`);
  git(dir, "checkout", "-q", "main");
  const runDir = join(dir, ".opensoma", "runs", id);
  mkdirSync(runDir, { recursive: true });
  writeFileSync(join(runDir, "state.json"), JSON.stringify({ id, order: id, status: "done", projectRoot: dir, branch: `feature/${id}`, baseBranch: "main", tasks: {} }));
}
/** Un frente terminado en el tablero, hecho por `who` con la sesión `run`. */
function front(dir, input, who, run) {
  if (run === undefined) return createSharedTask(dir, { ...input, by: who }).id;
  // (las dependencias van después de terminarlo: un frente no se toma hasta que cierre el sprint de lo que espera, y
  // acá hace falta el caso de un tablero donde los dos ya estaban hechos al integrar)
  const { dependsOn, ...rest } = input;
  const t = createSharedTask(dir, { ...rest, by: who });
  claimSharedTask(dir, t.id, { by: who, run });
  finishSharedTask(dir, t.id, { by: who });
  if (dependsOn) editSharedTask(dir, t.id, { dependsOn });
  return t.id;
}

test("los archivos que un frente dice que entrega se sacan de su texto", () => {
  assert.deepEqual(contractFiles("La API funcionando y su contrato en specs/turnos/api.md; esquema: db/esquema.sql. Ver https://ejemplo.com/a/b.html y ../fuera/x.md"), ["specs/turnos/api.md", "db/esquema.sql"]);
  assert.deepEqual(contractFiles(null), []);
});

test("junta en una rama los frentes terminados, en el orden del programa: lo de esta PC y lo que publicó la otra", () => {
  const { base, remote, a, b } = twoOffices();
  try {
    // El backend lo hace A (su rama queda en A, sin publicar); el frontend, B, que publica su rama
    session(a, "20261114-aaaa", { "api/turnos.js": "export const turnos = [];\n", "specs/turnos/api.md": "# API\n" });
    session(b, "20261114-bbbb", { "web/index.html": "<h1>Turnos</h1>\n" }, { push: true });
    const p1 = front(a, { title: "Backend de turnos", deliverables: "La API y su contrato en specs/turnos/api.md y specs/turnos/errores.md" }, A, "20261114-aaaa");
    const p2 = front(b, { title: "Frontend de turnos", dependsOn: [p1] }, B, "20261114-bbbb");
    front(a, { title: "Documentación", dependsOn: [p2] }, A); // todavía sin hacer
    front(a, { title: "Decisión de arquitectura" }, A, null); // terminada a mano, sin sesión

    const plan = integrationPlan(a);
    assert.deepEqual(plan.fronts.map((f) => [f.id, f.source]), [["P-1", "local"], ["P-4", "none"], ["P-2", "remote"], ["P-3", "pending"]], "en el orden del programa, con de dónde sale cada rama");
    assert.deepEqual([plan.ready, plan.pending], [2, 1]);
    // Desde B, lo de A no está: A no publicó su sesión
    assert.equal(integrationPlan(b).fronts.find((f) => f.id === "P-1").source, "unpublished");

    const before = git(a, "status", "--porcelain");
    const r = integrate(a, { by: A });
    assert.equal(r.ok, true);
    assert.deepEqual(r.merged.map((m) => [m.front, m.already]), [["P-1", false], ["P-2", false]]);
    assert.deepEqual(r.skipped.map((s) => [s.front, s.why]).sort(), [["P-3", "pending"], ["P-4", "none"]]);
    assert.deepEqual(r.missingContracts, [{ front: "P-1", file: "specs/turnos/errores.md" }], "el contrato que el frente dijo que entregaba y no está");
    // El frontend depende del backend y trabajó sin tener su contrato (partió de la rama principal, antes de que existiera)
    assert.deepEqual(r.contractIssues, [{ front: "P-2", from: "P-1", file: "specs/turnos/api.md", kind: "unseen" }]);
    assert.match(readFileSync(join(a, ".opensoma", "runs", r.run, "ENTREGA.md"), "utf8"), /Contratos para revisar[\s\S]*P-2 trabajó sin tenerlo/);
    // La rama nueva tiene lo de los dos frentes; la carpeta del proyecto no se tocó
    assert.match(r.branch, /^feature\/\d{8}-[0-9a-f]{4}$/);
    const files = git(a, "ls-tree", "-r", "--name-only", r.branch).split("\n");
    for (const f of ["README.md", "api/turnos.js", "web/index.html", "specs/turnos/api.md"]) assert.ok(files.includes(f), f);
    assert.equal(git(a, "status", "--porcelain"), before);
    assert.equal(git(a, "rev-parse", "--abbrev-ref", "HEAD"), "main");
    assert.equal(git(a, "worktree", "list").split("\n").length, 1, "la copia de trabajo temporal no queda");
    assert.deepEqual(git(remote, "branch", "--format=%(refname:short)").split("\n").sort(), ["feature/20261114-bbbb", "main"], "no publica nada por su cuenta");
    // Queda como una sesión terminada: otra puede partir de ella, y se puede publicar
    const run = loadRun(a, r.run);
    assert.deepEqual([run.status, run.branch, run.integration.fronts], ["done", r.branch, ["P-1", "P-2"]]);
    assert.match(readFileSync(join(a, ".opensoma", "runs", r.run, "ENTREGA.md"), "utf8"), /P-2 Frontend de turnos/);
    assert.equal(lastIntegration(a).run, r.run);
  } finally {
    clean(base);
  }
});

test("si dos frentes chocan, no queda ninguna rama y el choque vuelve al tablero como tarea para la PC dueña", () => {
  const { base, a, b } = twoOffices();
  try {
    session(a, "20261114-aaaa", { "config.json": '{ "puerto": 3000 }\n' });
    session(b, "20261114-bbbb", { "config.json": '{ "puerto": 8080 }\n' }, { push: true });
    front(a, { title: "Backend" }, A, "20261114-aaaa");
    front(b, { title: "Frontend" }, B, "20261114-bbbb");
    const branches = git(a, "branch", "--format=%(refname:short)");
    const r = integrate(a, { by: A });
    assert.equal(r.ok, false);
    assert.deepEqual([r.conflict.front, r.conflict.with, r.conflict.files, r.run, r.branch], ["P-2", ["P-1"], ["config.json"], null, null]);
    assert.equal(git(a, "branch", "--format=%(refname:short)"), branches, "sin rama a medias");
    assert.equal(git(a, "worktree", "list").split("\n").length, 1);
    assert.equal(existsSync(join(a, "config.json")), false, "la carpeta del proyecto no se tocó");
    const task = sharedBoard(b).tasks.find((t) => t.id === r.conflict.task);
    assert.deepEqual([task.title, task.assignedTo, task.status], ["Resolver el choque de P-2 al integrar", "PC-OFICINA-B", "todo"]);
    assert.match(task.description, /config\.json/);
    assert.equal(lastIntegration(a).ok, false);
  } finally {
    clean(base);
  }
});

test("las fuentes de las especificaciones no frenan la integración: quedan las anotaciones de los dos frentes", () => {
  const { base, a, b } = twoOffices();
  try {
    // Cada frente anota en el mismo archivo de dónde salió lo suyo (y hace su código, que no choca)
    session(a, "20261121-aaaa", { "specs/fuentes/origen.md": "# Origen\n\n- Eventos: https://notas.test/eventos\n", "eventos/A.java": "class A {}\n" });
    session(b, "20261121-bbbb", { "specs/fuentes/origen.md": "# Origen\n\n- Usuarios: https://notas.test/usuarios\n", "usuarios/B.java": "class B {}\n" }, { push: true });
    front(a, { title: "Eventos" }, A, "20261121-aaaa");
    front(b, { title: "Usuarios" }, B, "20261121-bbbb");
    const r = integrate(a, { by: A });
    assert.equal(r.ok, true, JSON.stringify(r.conflict));
    assert.deepEqual(r.merged.map((m) => [m.front, m.joined ?? null]), [["P-1", null], ["P-2", ["specs/fuentes/origen.md"]]]);
    const origen = git(a, "show", `${r.branch}:specs/fuentes/origen.md`);
    assert.match(origen, /eventos/);
    assert.match(origen, /usuarios/);
    assert.doesNotMatch(origen, /<<<<<<<|>>>>>>>|=======/, "sin marcas de choque");
    assert.equal(origen.match(/# Origen/g).length, 1, "lo que es igual, una sola vez");
    assert.equal(git(a, "show", `${r.branch}:usuarios/B.java`), "class B {}");
    assert.equal(git(a, "worktree", "list").split("\n").length, 1);
    assert.match(readFileSync(join(a, ".opensoma", "runs", r.run, "ENTREGA.md"), "utf8"), /se juntaron las fuentes/);
    assert.equal(sharedBoard(a).tasks.length, 2, "no se creó ninguna tarea de choque");
  } finally {
    clean(base);
  }
});

test("si además de las fuentes choca otro archivo, se frena como siempre", () => {
  const { base, a, b } = twoOffices();
  try {
    session(a, "20261121-cccc", { "specs/fuentes/origen.md": "- Eventos\n", "config.json": "1\n" });
    session(b, "20261121-dddd", { "specs/fuentes/origen.md": "- Usuarios\n", "config.json": "2\n" }, { push: true });
    front(a, { title: "Eventos" }, A, "20261121-cccc");
    front(b, { title: "Usuarios" }, B, "20261121-dddd");
    const r = integrate(a, { by: A });
    assert.equal(r.ok, false);
    assert.deepEqual(r.conflict.files.sort(), ["config.json", "specs/fuentes/origen.md"]);
    assert.equal(git(a, "worktree", "list").split("\n").length, 1);
  } finally {
    clean(base);
  }
});

test("sin nada terminado con su sesión, o sin remoto, lo dice claro", () => {
  const { base, a } = twoOffices();
  try {
    createSharedTask(a, { title: "Backend", by: A });
    assert.throws(() => integrate(a, { by: A }), /Todavía no hay ningún frente terminado/);
    const solo = join(base, "solo");
    mkdirSync(solo);
    git(solo, "init", "-q");
    assert.equal(integrationPlan(solo).shared, false);
    assert.throws(() => integrate(solo), /no tiene un repositorio remoto/);
  } finally {
    clean(base);
  }
});

test("el choque ya resuelto no vuelve: el frente que lo resolvió trae adentro a los otros, y se integra ese", () => {
  const { base, a, b } = twoOffices();
  try {
    session(a, "20261114-aaaa", { "config.json": '{ "puerto": 3000 }\n' }, { push: true });
    session(b, "20261114-bbbb", { "config.json": '{ "puerto": 8080 }\n' }, { push: true });
    front(a, { title: "Backend" }, A, "20261114-aaaa");
    front(b, { title: "Frontend" }, B, "20261114-bbbb");
    const first = integrate(a, { by: A });
    assert.equal(first.ok, false);
    // B resuelve: una sesión que parte de la suya, trae lo de A y deja el archivo como tiene que quedar
    git(b, "fetch", "-q", "origin");
    git(b, "checkout", "-q", "-b", "feature/20261115-cccc", "feature/20261114-bbbb");
    spawnSync("git", ["merge", "--no-edit", "origin/feature/20261114-aaaa"], { cwd: b, windowsHide: true });
    writeFileSync(join(b, "config.json"), '{ "puerto": 3000, "web": 8080 }\n');
    git(b, "add", "-A");
    git(b, "commit", "-q", "-m", "choque resuelto");
    git(b, "push", "-q", "origin", "feature/20261115-cccc");
    git(b, "checkout", "-q", "main");
    mkdirSync(join(b, ".opensoma", "runs", "20261115-cccc"), { recursive: true });
    writeFileSync(join(b, ".opensoma", "runs", "20261115-cccc", "state.json"), JSON.stringify({ id: "20261115-cccc", order: "resolver", status: "done", projectRoot: b, branch: "feature/20261115-cccc", baseBranch: "main", tasks: {} }));
    claimSharedTask(b, first.conflict.task, { by: B, run: "20261115-cccc" });
    finishSharedTask(b, first.conflict.task, { by: B });

    const r = integrate(a, { by: A });
    assert.equal(r.ok, true, JSON.stringify(r.conflict));
    assert.deepEqual(r.merged.map((m) => [m.front, m.already, m.via ?? null]), [["P-1", true, "P-3"], ["P-2", true, "P-3"], ["P-3", false, null]]);
    assert.equal(git(a, "show", `${r.branch}:config.json`), '{ "puerto": 3000, "web": 8080 }');
  } finally {
    clean(base);
  }
});

test("se puede partir de la integración anterior (o de la sesión que la verificó) en vez de la rama principal", () => {
  const { base, a } = twoOffices();
  try {
    session(a, "20261114-aaaa", { "api/turnos.js": "export const turnos = [];\n" });
    front(a, { title: "Backend" }, A, "20261114-aaaa");
    const first = integrate(a, { by: A });
    assert.equal(first.ok, true);
    assert.deepEqual(integrationPlan(a).bases.map((x) => [x.run, x.integration]), [[first.run, true]]);
    // Una sesión que verificó lo integrado y arregló algo: parte de la integración
    git(a, "checkout", "-q", "-b", "feature/20261115-dddd", first.branch);
    writeFileSync(join(a, "api", "turnos.js"), "export const turnos = [];\nexport const version = 2;\n");
    git(a, "add", "-A");
    git(a, "commit", "-q", "-m", "arreglo al verificar");
    git(a, "checkout", "-q", "main");
    mkdirSync(join(a, ".opensoma", "runs", "20261115-dddd"), { recursive: true });
    writeFileSync(join(a, ".opensoma", "runs", "20261115-dddd", "state.json"), JSON.stringify({ id: "20261115-dddd", order: "verificar", status: "done", projectRoot: a, branch: "feature/20261115-dddd", baseBranch: "main", tasks: {}, continuesFrom: { id: first.run }, updatedAt: "2099-01-01T00:00:00.000Z" }));
    assert.equal(integrationPlan(a).bases[0].run, "20261115-dddd");
    // Después termina otro frente: se integra encima de lo verificado, sin perder el arreglo
    session(a, "20261115-eeee", { "web/index.html": "<h1>Turnos</h1>\n" });
    front(a, { title: "Frontend" }, A, "20261115-eeee");
    const r = integrate(a, { by: A, onto: "20261115-dddd" });
    assert.equal(r.ok, true);
    assert.deepEqual([r.base, r.onto], ["feature/20261115-dddd", "20261115-dddd"]);
    assert.deepEqual(r.merged.map((m) => [m.front, m.already]), [["P-1", true], ["P-2", false]]);
    assert.match(git(a, "show", `${r.branch}:api/turnos.js`), /version = 2/);
    assert.equal(loadRun(a, r.run).continuesFrom.id, "20261115-dddd");
    assert.throws(() => integrate(a, { by: A, onto: "20261114-aaaa" }), /ya no sirve para partir/);
  } finally {
    clean(base);
  }
});
