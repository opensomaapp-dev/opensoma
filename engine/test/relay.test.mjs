// Relevo entre PCs (`run/relay.mjs`): publicar una sesión terminada y traerla en otra PC, con git de verdad.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadRun } from "../src/run/engine.mjs";
import { bringRun, listPublished, publishRun, RELAY_REFS } from "../src/run/relay.mjs";

const git = (cwd, ...args) => {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", windowsHide: true });
  assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
};

/** Un remoto (carpeta sin copia de trabajo) y dos PCs que lo clonaron, cada una con su identidad. */
function twoOffices() {
  const base = mkdtempSync(join(tmpdir(), "opensoma-relevo-"));
  const remote = join(base, "remoto.git");
  git(base, "init", "-q", "--bare", "-b", "main", remote);
  const office = (name) => {
    const dir = join(base, name);
    git(base, "clone", "-q", remote, dir);
    git(dir, "config", "user.name", name);
    git(dir, "config", "user.email", `${name}@empresa.test`);
    git(dir, "config", "commit.gpgsign", "false");
    // Como en un proyecto preparado por opensoma: lo suyo no entra en git
    writeFileSync(join(dir, ".git", "info", "exclude"), ".opensoma/\n");
    return dir;
  };
  const a = office("oficina-a");
  writeFileSync(join(a, "README.md"), "# App\n");
  git(a, "add", "-A");
  git(a, "commit", "-q", "-m", "inicio");
  git(a, "push", "-q", "origin", "HEAD:main");
  const b = office("oficina-b");
  return { base, remote, a, b };
}

/** Una sesión terminada en una PC: su rama con trabajo, su estado y su informe (como los deja el motor). */
function finishedRun(root, id, { status = "done", branch = `feature/${id}`, file = "backend.txt" } = {}) {
  if (branch.startsWith("feature/")) {
    git(root, "checkout", "-q", "-b", branch);
    writeFileSync(join(root, file), `trabajo de ${id}\n`);
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", `dev-backend: ${id}`);
    git(root, "checkout", "-q", "main");
  }
  const dir = join(root, ".opensoma", "runs", id);
  mkdirSync(dir, { recursive: true });
  const state = {
    id,
    order: "Implementar el alta de clientes\ncon validación de documento",
    projectRoot: root,
    versioning: "git",
    team: "backend-java",
    branch,
    status,
    tasks: { "TASK-1": { status: "done" }, "TASK-2": { status: "done" }, "TASK-3": { status: "pending" } },
    teamSnapshot: { roles: [{ id: "dev-backend", tool: "codex" }] },
    createdAt: "2026-11-13T10:00:00.000Z",
    updatedAt: "2026-11-13T11:30:00.000Z",
  };
  writeFileSync(join(dir, "state.json"), JSON.stringify(state));
  writeFileSync(join(dir, "ENTREGA.md"), "# Entrega\n\nQuedó el alta de clientes con sus pruebas.\n");
  return state;
}

test("una oficina publica su sesión terminada y otra la trae: misma rama, su informe y lista para partir de ella", () => {
  const { base, remote, a, b } = twoOffices();
  const id = "20261113-ab12";
  try {
    finishedRun(a, id);
    const pub = publishRun(a, id, { by: { account: "ana@empresa.test", floor: "PC-OFICINA-A" } });
    assert.equal(pub.branch, `feature/${id}`);
    const head = git(a, "rev-parse", `feature/${id}`);
    assert.equal(pub.head, head);
    // En el remoto: la rama de la sesión y el relevo en su referencia propia, que NO es una rama
    assert.deepEqual(git(remote, "branch", "--format=%(refname:short)").split("\n").sort(), [`feature/${id}`, "main"], "ninguna rama de opensoma");
    assert.match(git(remote, "show-ref"), new RegExp(`${RELAY_REFS}${id}`));
    assert.equal(git(a, "status", "--porcelain"), "", "publicar no toca la carpeta");
    assert.equal(git(a, "rev-parse", "--abbrev-ref", "HEAD"), "main", "ni cambia de rama");

    // La otra oficina la ve publicada
    const listed = listPublished(b);
    assert.equal(listed.length, 1);
    assert.deepEqual(
      { id: listed[0].id, team: listed[0].team, tasks: listed[0].tasks, by: listed[0].publishedBy, here: listed[0].here, own: listed[0].own },
      { id, team: "backend-java", tasks: { done: 2, total: 3 }, by: { account: "ana@empresa.test", floor: "PC-OFICINA-A" }, here: false, own: false },
    );
    assert.match(listed[0].order, /alta de clientes/);
    // Y en la que la publicó figura como propia
    assert.deepEqual([listPublished(a)[0].here, listPublished(a)[0].own], [true, true]);

    // La trae
    const got = bringRun(b, id);
    assert.deepEqual([got.branch, got.already], [`feature/${id}`, false]);
    assert.equal(git(b, "rev-parse", `feature/${id}`), head, "la misma rama, en el mismo punto");
    assert.equal(git(b, "rev-parse", "--abbrev-ref", "HEAD"), "main", "sin mover la carpeta de rama");
    const state = loadRun(b, id);
    assert.equal(state.status, "done");
    assert.equal(state.branch, `feature/${id}`);
    assert.equal(state.projectRoot, b, "la sesión traída es de esta carpeta");
    assert.deepEqual(state.imported.from, { account: "ana@empresa.test", floor: "PC-OFICINA-A" });
    assert.deepEqual(state.imported.tasks, { done: 2, total: 3 });
    assert.match(state.reason, /PC-OFICINA-A/);
    // La foto del equipo llega con la forma completa que esperan las pantallas, aunque se haya publicado a medias
    assert.deepEqual(state.teamSnapshot.roles.map((r) => [r.id, r.tool, r.access]), [["dev-backend", "codex", "write"]]);
    for (const k of ["flow", "gates", "runLevel", "taskRoles", "pipeline", "close", "publish"]) assert.ok(Array.isArray(state.teamSnapshot[k]), k);
    assert.match(readFileSync(join(b, ".opensoma", "runs", id, "ENTREGA.md"), "utf8"), /alta de clientes con sus pruebas/);
    assert.ok(existsSync(join(b, ".opensoma", "runs", id, "events.jsonl")));
    assert.deepEqual([listPublished(b)[0].here, listPublished(b)[0].own], [true, false], "ya está acá, y no es propia");

    // Una traída no se vuelve a publicar; traerla de nuevo no rompe nada
    assert.throws(() => publishRun(b, id), /vino de otra PC/);
    assert.equal(bringRun(b, id).already, false);
    // En la oficina que la hizo, «traerla» no pisa la suya
    assert.equal(bringRun(a, id).already, true);
    assert.equal(loadRun(a, id).imported, undefined);
  } finally {
    rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});

test("la rama siguió avanzando en el remoto: al traerla de nuevo se adelanta; si esta PC tiene cambios propios, no se pisa", () => {
  const { base, a, b } = twoOffices();
  const id = "20261113-cd34";
  try {
    finishedRun(a, id);
    publishRun(a, id);
    bringRun(b, id);
    // La oficina A sigue trabajando en la rama y la sube
    git(a, "checkout", "-q", `feature/${id}`);
    writeFileSync(join(a, "mas.txt"), "más\n");
    git(a, "add", "-A");
    git(a, "commit", "-q", "-m", "más trabajo");
    git(a, "push", "-q", "origin", `feature/${id}`);
    const tip = git(a, "rev-parse", "HEAD");
    git(a, "checkout", "-q", "main");
    bringRun(b, id);
    assert.equal(git(b, "rev-parse", `feature/${id}`), tip, "adelantada");
    // Ahora B commitea algo propio en esa rama y A vuelve a avanzar: no coincide → no se pisa
    git(b, "checkout", "-q", `feature/${id}`);
    writeFileSync(join(b, "local.txt"), "de B\n");
    git(b, "add", "-A");
    git(b, "commit", "-q", "-m", "cambio de B");
    git(b, "checkout", "-q", "main");
    const mine = git(b, "rev-parse", `feature/${id}`);
    git(a, "checkout", "-q", `feature/${id}`);
    writeFileSync(join(a, "otro.txt"), "otro\n");
    git(a, "add", "-A");
    git(a, "commit", "-q", "-m", "otro");
    git(a, "push", "-q", "origin", `feature/${id}`);
    assert.throws(() => bringRun(b, id), /no se pisa/);
    assert.equal(git(b, "rev-parse", `feature/${id}`), mine, "el trabajo de B queda como estaba");
  } finally {
    rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});

test("solo se publican sesiones terminadas, con rama propia y con un remoto", () => {
  const { base, a } = twoOffices();
  try {
    finishedRun(a, "20261113-ee01", { status: "stopped" });
    assert.throws(() => publishRun(a, "20261113-ee01"), /todavía no terminó/);
    finishedRun(a, "20261113-ee02", { branch: "main" });
    assert.throws(() => publishRun(a, "20261113-ee02"), /sin rama propia/);
    assert.throws(() => publishRun(a, "../../etc"), /Sesión inválida/);
    assert.throws(() => publishRun(a, "20261113-nohay"), /No existe/);
    assert.throws(() => bringRun(a, "20261113-ffff"), /no está publicada/);
    assert.deepEqual(listPublished(a), [], "sin nada publicado");
    // Sin remoto no hay con quién compartir
    const solo = join(base, "sin-remoto");
    mkdirSync(solo);
    git(solo, "init", "-q", "-b", "main");
    assert.throws(() => listPublished(solo), /no tiene un repositorio remoto/);
  } finally {
    rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});

test("un relevo mal formado en el remoto no se trae (lo escribe otra PC: no se confía en su forma)", () => {
  const { base, a, b } = twoOffices();
  const id = "20261113-bad1";
  try {
    // Alguien sube un relevo que apunta a main: traerlo movería una rama que no es de una sesión
    const blob = spawnSync("git", ["hash-object", "-w", "--stdin"], { cwd: a, input: JSON.stringify({ id, branch: "main", head: git(a, "rev-parse", "HEAD") }), encoding: "utf8", windowsHide: true }).stdout.trim();
    const tree = spawnSync("git", ["mktree"], { cwd: a, input: `100644 blob ${blob}\trelevo.json\n`, encoding: "utf8", windowsHide: true }).stdout.trim();
    const commit = git(a, "commit-tree", tree, "-m", "relevo trucho");
    git(a, "push", "-q", "origin", `${commit}:${RELAY_REFS}${id}`);
    assert.deepEqual(listPublished(b), [], "no figura");
    assert.throws(() => bringRun(b, id), /no se puede leer/);
    assert.ok(!existsSync(join(b, ".opensoma", "runs", id, "state.json")));
  } finally {
    rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
