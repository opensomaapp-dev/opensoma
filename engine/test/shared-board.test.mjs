// El tablero del proyecto compartido entre PCs (`board/shared.mjs`), con git de verdad: dos oficinas y un remoto.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BOARD_REF, claimSharedTask, createSharedTask, editSharedTask, finishSharedTask, releaseSharedTask, removeSharedTask, reopenSharedTask, sharedBoard, withProgram } from "../src/board/shared.mjs";

const git = (cwd, ...args) => {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", windowsHide: true });
  assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
};

function twoOffices() {
  const base = mkdtempSync(join(tmpdir(), "opensoma-tablero-"));
  const remote = join(base, "remoto.git");
  git(base, "init", "-q", "--bare", "-b", "main", remote);
  const office = (name) => {
    const dir = join(base, name);
    git(base, "clone", "-q", remote, dir);
    git(dir, "config", "user.name", name);
    git(dir, "config", "user.email", `${name}@empresa.test`);
    git(dir, "config", "commit.gpgsign", "false");
    return dir;
  };
  const a = office("oficina-a");
  writeFileSync(join(a, "README.md"), "# App\n");
  git(a, "add", "-A");
  git(a, "commit", "-q", "-m", "inicio");
  git(a, "push", "-q", "origin", "HEAD:main");
  return { base, remote, a, b: office("oficina-b") };
}
const A = { account: "ana@empresa.test", floor: "PC-OFICINA-A" };
const B = { account: "beto@empresa.test", floor: "PC-OFICINA-B" };
const clean = (base) => rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
const byId = (root) => Object.fromEntries(sharedBoard(root).tasks.map((t) => [t.id, t]));

test("lo que crea una oficina lo ve la otra; se toma, se termina y queda quién hizo cada cosa", () => {
  const { base, remote, a, b } = twoOffices();
  try {
    assert.deepEqual(sharedBoard(a), { tasks: [], offline: false, error: null, shared: true }, "vacío hasta la primera tarea");
    const t1 = createSharedTask(a, { title: "Backend de turnos", description: "API con las tres reglas", by: A });
    const t2 = createSharedTask(b, { title: "Pruebas de punta a punta", by: B });
    assert.deepEqual([t1.id, t2.id], ["P-1", "P-2"], "la numeración no choca entre PCs");
    assert.deepEqual(sharedBoard(a).tasks.map((t) => [t.id, t.title, t.status]), [["P-1", "Backend de turnos", "todo"], ["P-2", "Pruebas de punta a punta", "todo"]]);
    assert.deepEqual(byId(b)["P-1"].createdBy, A);

    claimSharedTask(a, "P-1", { by: A, run: "20261114-ab12" });
    const taken = byId(b)["P-1"];
    assert.equal(taken.status, "doing");
    assert.deepEqual({ account: taken.claim.account, floor: taken.claim.floor, run: taken.claim.run }, { ...A, run: "20261114-ab12" });
    // La otra oficina no la puede tomar, soltar, terminar ni quitar
    assert.throws(() => claimSharedTask(b, "P-1", { by: B }), /ya la tomó PC-OFICINA-A/);
    assert.throws(() => releaseSharedTask(b, "P-1", { by: B }), /solo esa PC la suelta/);
    assert.throws(() => finishSharedTask(b, "P-1", { by: B }), /la termina esa PC/);
    assert.throws(() => removeSharedTask(b, "P-1", { by: B }), /no se quita/);
    // La misma PC puede volver a tomarla (ej. con otra sesión) sin perder desde cuándo la tiene
    const again = claimSharedTask(a, "P-1", { by: A });
    assert.equal(again.claim.at, taken.claim.at);
    assert.equal(again.claim.run, "20261114-ab12");

    finishSharedTask(a, "P-1", { by: A, note: "Quedó en la rama feature/20261114-ab12" });
    const done = byId(b)["P-1"];
    assert.deepEqual([done.status, done.doneBy.floor, done.note], ["done", "PC-OFICINA-A", "Quedó en la rama feature/20261114-ab12"]);
    assert.throws(() => claimSharedTask(b, "P-1", { by: B }), /ya está terminada/);
    reopenSharedTask(b, "P-1");
    assert.deepEqual([byId(a)["P-1"].status, byId(a)["P-1"].claim], ["todo", null]);

    editSharedTask(b, "P-2", { title: "Pruebas E2E de la API", description: "Sobre el stack levantado" });
    assert.equal(byId(a)["P-2"].title, "Pruebas E2E de la API");
    claimSharedTask(b, "P-2", { by: B });
    releaseSharedTask(b, "P-2", { by: B });
    assert.equal(byId(a)["P-2"].status, "todo");
    removeSharedTask(a, "P-2", { by: A });
    assert.deepEqual(Object.keys(byId(b)), ["P-1"]);
    // Una tarea nueva no reutiliza el número de la que se quitó
    assert.equal(createSharedTask(b, { title: "Documentación", by: B }).id, "P-3");

    // En el remoto: su referencia propia, ninguna rama; y la carpeta de cada oficina, intacta
    assert.deepEqual(git(remote, "branch", "--format=%(refname:short)").split("\n"), ["main"]);
    assert.match(git(remote, "show-ref"), new RegExp(BOARD_REF));
    for (const dir of [a, b]) assert.equal(git(dir, "status", "--porcelain"), "");
    // Cada cambio es un commit con lo que se hizo
    assert.match(git(remote, "log", "--format=%s", BOARD_REF), /PC-OFICINA-A toma P-1/);
  } finally {
    clean(base);
  }
});

test("dos oficinas toman la misma tarea a la vez: gana la primera que sube, y la otra se entera", () => {
  const { base, a, b } = twoOffices();
  try {
    createSharedTask(a, { title: "Integración de pagos", by: A });
    // B ya bajó el tablero y está por subir su «la tomo»; justo antes, A la toma y sube
    let attempts = 0;
    assert.throws(
      () =>
        claimSharedTask(b, "P-1", { by: B }, {
          beforePush: (n) => {
            attempts = n;
            if (n === 1) claimSharedTask(a, "P-1", { by: A });
          },
        }),
      /ya la tomó PC-OFICINA-A/,
    );
    assert.equal(attempts, 1, "al reintentar sobre lo nuevo, la encuentra tomada (no llega a subir de nuevo)");
    assert.equal(byId(b)["P-1"].claim.floor, "PC-OFICINA-A");
  } finally {
    clean(base);
  }
});

test("dos oficinas cambian tareas distintas a la vez: las dos quedan, ninguna pisa a la otra", () => {
  const { base, a, b } = twoOffices();
  try {
    createSharedTask(a, { title: "Backend", by: A });
    createSharedTask(a, { title: "Frontend", by: A });
    let attempts = 0;
    claimSharedTask(b, "P-2", { by: B }, {
      beforePush: (n) => {
        attempts = n;
        if (n === 1) claimSharedTask(a, "P-1", { by: A });
      },
    });
    assert.equal(attempts, 2, "la primera subida se rechazó y se volvió a aplicar sobre lo nuevo");
    const now = byId(a);
    assert.deepEqual([now["P-1"].claim.floor, now["P-2"].claim.floor], ["PC-OFICINA-A", "PC-OFICINA-B"]);
    // Lo mismo al crear: los dos números quedan distintos
    let created;
    const mine = createSharedTask(b, { title: "Infraestructura", by: B }, { beforePush: (n) => n === 1 && (created = createSharedTask(a, { title: "Documentación", by: A })) });
    assert.deepEqual([created.id, mine.id], ["P-3", "P-4"]);
    assert.deepEqual(sharedBoard(a).tasks.map((t) => t.title), ["Backend", "Frontend", "Documentación", "Infraestructura"]);
  } finally {
    clean(base);
  }
});

test("sin llegar al remoto se lee la última copia; cambiar algo avisa por qué no se puede", () => {
  const { base, remote, a } = twoOffices();
  try {
    createSharedTask(a, { title: "Backend", by: A });
    // Se corta la conexión: el remoto deja de estar
    git(a, "remote", "set-url", "origin", join(base, "no-existe.git"));
    const offline = sharedBoard(a);
    assert.equal(offline.offline, true);
    assert.deepEqual(offline.tasks.map((t) => t.title), ["Backend"], "la última copia");
    assert.match(offline.error, /No se pudo llegar al repositorio remoto/);
    assert.throws(() => claimSharedTask(a, "P-1", { by: A }), /No se pudo llegar al repositorio remoto/);
    // Vuelve la conexión
    git(a, "remote", "set-url", "origin", remote);
    assert.equal(claimSharedTask(a, "P-1", { by: A }).status, "doing");
  } finally {
    clean(base);
  }
});

test("lo que no corresponde se rechaza con un mensaje claro; un tablero roto en el remoto no rompe nada", () => {
  const { base, a, b } = twoOffices();
  try {
    assert.throws(() => createSharedTask(a, { title: "  ", by: A }), /Escribí un título/);
    assert.throws(() => claimSharedTask(a, "P-9", { by: A }), /ya no está en el tablero/);
    assert.throws(() => claimSharedTask(a, "../../x", { by: A }), /Tarea inválida/);
    createSharedTask(a, { title: "Backend", by: A });
    assert.throws(() => claimSharedTask(a, "P-1", { by: { account: "x@y.z" } }), /No se sabe qué PC/);
    assert.throws(() => releaseSharedTask(a, "P-1", { by: A }), /no está en curso/);
    assert.throws(() => reopenSharedTask(a, "P-1"), /no está terminada/);
    // Una PC que ya no está dejó una tarea tomada: otra la suelta a la fuerza
    claimSharedTask(a, "P-1", { by: A });
    assert.equal(releaseSharedTask(b, "P-1", { by: B, force: true }).status, "todo");
    // Un proyecto sin remoto no tiene tablero compartido
    const solo = join(base, "sin-remoto");
    mkdirSync(solo);
    git(solo, "init", "-q", "-b", "main");
    const none = sharedBoard(solo);
    assert.deepEqual([none.shared, none.tasks.length], [false, 0]);
    assert.match(none.error, /no tiene un repositorio remoto/);
    // Alguien sube basura a la referencia: se lee como vacío y la próxima tarea arranca de nuevo, sin romperse
    const blob = spawnSync("git", ["hash-object", "-w", "--stdin"], { cwd: a, input: "esto no es JSON", encoding: "utf8", windowsHide: true }).stdout.trim();
    const tree = spawnSync("git", ["mktree"], { cwd: a, input: `100644 blob ${blob}\ttablero.json\n`, encoding: "utf8", windowsHide: true }).stdout.trim();
    git(a, "push", "-q", "-f", "origin", `${git(a, "commit-tree", tree, "-m", "roto")}:${BOARD_REF}`);
    assert.deepEqual(sharedBoard(b).tasks, []);
    assert.equal(createSharedTask(b, { title: "De nuevo", by: B }).id, "P-1");
  } finally {
    clean(base);
  }
});

// ── Frentes (etapa 4): dependencias, a qué PC le toca y el orden de integración

test("el programa: a qué espera cada frente, a cuál bloquea y en qué orden se integra", () => {
  const t = (id, status, dependsOn = []) => ({ id, title: id, status, dependsOn });
  const p = Object.fromEntries(withProgram([t("P-1", "done"), t("P-2", "doing", ["P-1"]), t("P-3", "todo", ["P-1", "P-2"]), t("P-4", "todo"), t("P-5", "todo", ["P-3", "P-99"])]).map((x) => [x.id, x]));
  assert.deepEqual(p["P-2"].waitingFor, [], "lo que ya terminó no se espera");
  assert.deepEqual(p["P-3"].waitingFor, ["P-2"]);
  assert.deepEqual(p["P-5"].waitingFor, ["P-3"], "una dependencia que ya no existe no frena");
  assert.deepEqual([p["P-1"].blocks, p["P-2"].blocks, p["P-3"].blocks], [[], ["P-3"], ["P-5"]], "una terminada ya no bloquea a nadie");
  assert.deepEqual([p["P-1"].order, p["P-4"].order, p["P-2"].order, p["P-3"].order, p["P-5"].order], [1, 2, 3, 4, 5], "primero lo que no depende de nada");
  // Un círculo (no debería llegar a guardarse) no cuelga el cálculo
  assert.equal(withProgram([t("P-1", "todo", ["P-2"]), t("P-2", "todo", ["P-1"])]).length, 2);
});

test("un frente no se toma hasta que termine aquello de lo que depende, ni desde una PC que no es la asignada", () => {
  const { base, a, b } = twoOffices();
  try {
    createSharedTask(a, { title: "Backend de turnos", deliverables: "API y contrato OpenAPI", assignedTo: "PC-OFICINA-A", by: A });
    const front = createSharedTask(a, { title: "Frontend de turnos", dependsOn: ["P-1", "P-1", "P-2"], assignedTo: "PC-OFICINA-B", by: A });
    assert.deepEqual([front.dependsOn, front.assignedTo], [["P-1"], "PC-OFICINA-B"], "sin repetir y sin depender de sí misma");
    assert.throws(() => createSharedTask(a, { title: "Pruebas", dependsOn: ["P-9"], by: A }), /P-9 no está en el tablero/);
    assert.throws(() => editSharedTask(a, "P-1", { dependsOn: ["P-2"] }), /P-1 no puede depender de P-2: P-2 ya depende de P-1/);

    const seen = byId(b);
    assert.deepEqual([seen["P-1"].deliverables, seen["P-1"].blocks, seen["P-2"].waitingFor, seen["P-1"].order, seen["P-2"].order], ["API y contrato OpenAPI", ["P-2"], ["P-1"], 1, 2]);
    assert.throws(() => claimSharedTask(b, "P-1", { by: B }), /P-1 está asignada a PC-OFICINA-A/);
    assert.throws(() => claimSharedTask(b, "P-2", { by: B }), /P-2 espera a P-1: tiene que terminar antes/);
    claimSharedTask(a, "P-1", { by: A });
    assert.throws(() => editSharedTask(b, "P-1", { assignedTo: "PC-OFICINA-B" }), /soltala antes de asignarla a otra PC/);
    finishSharedTask(a, "P-1", { by: A });
    assert.equal(claimSharedTask(b, "P-2", { by: B }).status, "doing", "terminado el backend, el frontend arranca");

    // Editar sin tocar el frente no lo borra; quitar una tarea libera a las que la esperaban
    editSharedTask(a, "P-2", { title: "Frontend de turnos (web)" });
    assert.deepEqual(byId(a)["P-2"].dependsOn, ["P-1"]);
    createSharedTask(a, { title: "Pruebas de punta a punta", dependsOn: ["P-1", "P-2"], by: A });
    releaseSharedTask(b, "P-2", { by: B });
    removeSharedTask(a, "P-2", { by: A });
    assert.deepEqual([byId(b)["P-3"].dependsOn, byId(b)["P-3"].waitingFor], [["P-1"], []]);
    editSharedTask(a, "P-3", { assignedTo: null, dependsOn: [] });
    assert.deepEqual([byId(b)["P-3"].assignedTo, byId(b)["P-3"].dependsOn], [null, []]);
  } finally {
    clean(base);
  }
});
