// Los repositorios de opensoma (`repos/opensoma-repos.mjs`): lo que opensoma comparte va en un repositorio de git
// aparte del trabajo, privado. Con git de verdad: dos oficinas, el remoto del trabajo y el de opensoma.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { OfflineError, createSharedTask, sharedBoard } from "../src/board/shared.mjs";
import { sharedProject, workRepo } from "../src/lib/shared-project.mjs";
import { syncMemory } from "../src/memory/shared.mjs";
import { bringRun, listPublished, publishRun } from "../src/run/relay.mjs";
import { projectLink } from "../src/repos/link.mjs";
import { addRepo, assertPrivate, linkProject, listRepos, probeRepo, projectRepoAuto, projectRepoStatus, removeRepo, repoProjects, unlinkProject, visibility, PRIVACY_CHECK_MS } from "../src/repos/opensoma-repos.mjs";

const git = (cwd, ...args) => {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", windowsHide: true });
  assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
};
// La carpeta de opensoma de las pruebas (la misma regla que usa el motor: nunca la de la persona)
const HOME = process.env.OPENSOMA_HOME || join(tmpdir(), `opensoma-test-${process.pid}`);
const registry = () => JSON.parse(readFileSync(join(HOME, "repositorios.json"), "utf8"));
const setRegistry = (change) => writeFileSync(join(HOME, "repositorios.json"), JSON.stringify({ repos: registry().repos.map((r) => ({ ...r, ...change })) }));
const clean = (base) => {
  rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  rmSync(HOME, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
};

/** Dos oficinas con el mismo proyecto (su remoto de trabajo) y un repositorio aparte para lo de opensoma. */
function company() {
  const base = mkdtempSync(join(tmpdir(), "opensoma-repos-"));
  const work = join(base, "trabajo.git");
  const soma = join(base, "opensoma.git");
  git(base, "init", "-q", "--bare", "-b", "main", work);
  git(base, "init", "-q", "--bare", "-b", "main", soma);
  const office = (name) => {
    const dir = join(base, name);
    git(base, "clone", "-q", work, dir);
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
  return { base, work, soma, a, b: office("oficina-b") };
}
/** Corre algo como en una PC que **no** conectó ningún repositorio de opensoma (las oficinas de la prueba comparten la carpeta de opensoma). */
function withoutRepos(run) {
  const file = join(HOME, "repositorios.json");
  const saved = readFileSync(file, "utf8");
  writeFileSync(file, JSON.stringify({ repos: [] }));
  try {
    return run();
  } finally {
    writeFileSync(file, saved);
  }
}
/**
 * Deja el remoto de una oficina como una dirección de servidor (que es como se reconoce el mismo proyecto en otra PC),
 * sin salir a la red: git la cambia por la carpeta de la prueba.
 */
function served(dir, work) {
  git(dir, "config", `url.${work}.insteadOf`, "https://git.empresa.test/equipo/app.git");
  git(dir, "remote", "set-url", "origin", "https://git.empresa.test/equipo/app.git");
}
const A = { account: "ana@empresa.test", floor: "PC-OFICINA-A" };
const B = { account: "beto@empresa.test", floor: "PC-OFICINA-B" };
const refs = (repo) => git(repo, "for-each-ref", "--format=%(refname)").split(/\r?\n/).filter(Boolean);

test("la prueba de conexión: llega, es privado, escribe, rechaza la subida que pisa y borra lo que dejó", () => {
  const { base, soma } = company();
  try {
    const ok = probeRepo(soma);
    assert.deepEqual(ok.steps.map((s) => [s.id, s.ok]), [["llega", true], ["privado", true], ["escribe", true], ["arbitra", true], ["borra", true]]);
    assert.equal(ok.ok, true);
    // El repositorio estaba vacío y sigue vacío: conectar no deja ni una rama ni un archivo
    assert.deepEqual(refs(soma), [], "no deja nada de la prueba");
    // Con algo adentro, igual
    git(soma, "update-ref", "refs/heads/main", git(soma, "commit-tree", "4b825dc642cb6eb9a060e54bf8d69288fbee4904", "-m", "inicio"));
    assert.equal(probeRepo(soma).ok, true);
    assert.deepEqual(refs(soma), ["refs/heads/main"]);

    const missing = probeRepo(join(base, "no-existe.git"));
    assert.deepEqual([missing.ok, missing.steps.map((s) => [s.id, s.ok])], [false, [["llega", false]]], "si no llega, no sigue");
    assert.ok(missing.steps[0].detail);

    // Una dirección con la clave escrita no se prueba ni se guarda
    assert.throws(() => probeRepo("https://ana:ghp_clavesecreta@git.empresa.test/equipo/opensoma.git"), /trae una clave escrita/);
    assert.throws(() => addRepo({ url: "  " }), /Falta la dirección/);
  } finally {
    clean(base);
  }
});

test("un repositorio que cualquiera puede leer sin cuenta es público: no se conecta", () => {
  const url = "https://git.empresa.test/equipo/opensoma.git";
  const asked = [];
  const anyone = (u) => (asked.push(u), { ok: true, err: "" });
  assert.equal(visibility(url, { anonymous: anyone }), "public");
  assert.deepEqual(asked, [url]);
  assert.equal(visibility(url, { anonymous: () => ({ ok: false, err: "fatal: could not read Username for 'https://git.empresa.test': terminal prompts disabled" }) }), "private");
  assert.equal(visibility(url, { anonymous: () => ({ ok: false, err: "remote: Repository not found." }) }), "private");
  assert.equal(visibility(url, { anonymous: () => ({ ok: false, err: "fatal: unable to access: Could not resolve host: git.empresa.test" }) }), "unknown", "sin red no se sabe");
  assert.equal(visibility("C:\\repos\\opensoma.git", { anonymous: anyone }), "local", "una carpeta la protege quien da acceso a la carpeta");
});

test("lo de opensoma va a su repositorio y en el del trabajo no queda nada; las dos oficinas ven el mismo backlog", () => {
  const { base, work, soma, a, b } = company();
  try {
    const added = addRepo({ url: soma, name: "Desarrollo" });
    assert.equal(added.ok, true);
    assert.deepEqual(listRepos().map((r) => [r.id, r.name, r.visibility]), [[added.repo.id, "Desarrollo", "local"]]);
    assert.doesNotMatch(JSON.stringify(registry()), /clave|token|password/i);

    // La primera oficina anota el proyecto; la segunda lo elige de la lista
    assert.deepEqual(repoProjects(added.repo.id), []);
    const first = linkProject(a, added.repo.id, { name: "App de turnos", by: A.account });
    assert.equal(first.created, true);
    const listed = repoProjects(added.repo.id);
    assert.deepEqual(listed.map((p) => [p.id, p.name, p.by]), [[first.link.project, "App de turnos", A.account]]);
    const second = linkProject(b, added.repo.id, { project: first.link.project });
    assert.deepEqual([second.created, second.link.project], [false, first.link.project]);
    assert.throws(() => linkProject(b, added.repo.id, { project: "0123456789abcdef" }), /no está en el repositorio de opensoma/);

    // La misma identidad en las dos PCs, aunque el remoto del trabajo sea una carpeta
    assert.equal(workRepo(a), null);
    assert.deepEqual(sharedProject(a), sharedProject(b));
    assert.match(sharedProject(a).repo, /App de turnos$/);
    assert.deepEqual(projectLink(a), first.link);

    const t1 = createSharedTask(a, { title: "Backend de turnos", by: A });
    const t2 = createSharedTask(b, { title: "Pruebas de punta a punta", by: B });
    assert.deepEqual([t1.id, t2.id], ["P-1", "P-2"]);
    assert.deepEqual(sharedBoard(a).tasks.map((t) => t.title), ["Backend de turnos", "Pruebas de punta a punta"]);
    assert.equal(sharedBoard(b).shared, true);

    const pid = first.link.project;
    assert.deepEqual(refs(soma).sort(), [`refs/heads/opensoma/${pid}/tablero`, "refs/heads/opensoma/proyectos"].sort());
    assert.deepEqual(refs(work), ["refs/heads/main"], "en el repositorio del trabajo no queda nada de opensoma");

    // La memoria compartida va por el mismo camino
    syncMemory(a, { by: A, force: true });
    assert.deepEqual(refs(work), ["refs/heads/main"]);

    const status = projectRepoStatus(a);
    assert.deepEqual([status.connected, status.link.project, status.repos.length], [true, pid, 1]);

    // Desconectar la carpeta no borra el proyecto del repositorio
    unlinkProject(b);
    assert.equal(projectLink(b), null);
    assert.equal(repoProjects(added.repo.id).length, 1);

    // Sacar el repositorio de la PC: el proyecto que lo usaba avisa qué falta
    removeRepo(added.repo.id);
    assert.deepEqual(listRepos(), []);
    assert.match(sharedBoard(a).error, /no está conectado en esta PC/);
  } finally {
    clean(base);
  }
});

test("un proyecto sin remoto (su trabajo no está en git) también comparte su backlog", () => {
  const { base, soma } = company();
  try {
    const folder = join(base, "documentos");
    mkdirSync(folder);
    writeFileSync(join(folder, "plan.md"), "# Plan\n");
    assert.equal(sharedBoard(folder).shared, false, "sin repositorio de opensoma ni remoto no hay dónde compartir");
    const { repo } = addRepo({ url: soma });
    linkProject(folder, repo.id, { name: "Documentación" });
    createSharedTask(folder, { title: "Manual de usuario", by: A });
    const board = sharedBoard(folder);
    assert.deepEqual([board.shared, board.offline, board.tasks.map((t) => t.title)], [true, false, ["Manual de usuario"]]);
    assert.equal(existsSync(join(folder, ".git")), false, "no le arma un repositorio a la carpeta");
  } finally {
    clean(base);
  }
});

test("al conectar un proyecto que ya compartía su backlog por su remoto, el backlog se lleva al repositorio de opensoma", () => {
  const { base, work, soma, a, b } = company();
  try {
    createSharedTask(a, { title: "Lo que ya estaba", by: A });
    assert.ok(refs(work).includes("refs/opensoma/tablero"));
    const { repo } = addRepo({ url: soma });
    const first = linkProject(a, repo.id, { name: "App" });
    assert.deepEqual(first.moved, ["tablero"]);
    assert.deepEqual(sharedBoard(a).tasks.map((t) => [t.id, t.title]), [["P-1", "Lo que ya estaba"]]);
    // La otra oficina no vuelve a llevar nada: ya está
    const second = linkProject(b, repo.id, { project: first.link.project });
    assert.deepEqual(second.moved, []);
    createSharedTask(b, { title: "Lo nuevo", by: B });
    assert.deepEqual(sharedBoard(a).tasks.map((t) => t.id), ["P-1", "P-2"], "la numeración sigue");
  } finally {
    clean(base);
  }
});

test("la PC que todavía no conectó el repositorio se entera de que el backlog se mudó: no escribe en el viejo y lo que hizo se sube al conectarlo", () => {
  const { base, work, soma, a, b } = company();
  try {
    served(a, work);
    served(b, work);
    createSharedTask(a, { title: "Lo que ya estaba", by: A });
    assert.equal(sharedBoard(b).tasks.length, 1, "las dos compartían por el remoto del trabajo");
    const oldTip = git(work, "rev-parse", "refs/opensoma/tablero");
    const { repo } = addRepo({ url: soma });
    const first = linkProject(a, repo.id, { name: "App", by: "ana@empresa.test" });
    assert.ok(refs(work).includes("refs/opensoma/mudado"), "queda el aviso en el remoto del trabajo");
    createSharedTask(a, { title: "Lo nuevo de A", by: A });

    // La PC de B no conectó el repositorio: ve lo último que tenía, con el aviso, y no como una falla
    withoutRepos(() => {
      const seen = sharedBoard(b);
      assert.equal(seen.offline, true);
      assert.match(seen.error, /ahora está en el repositorio de opensoma «.*opensoma\.git».*lo conectó ana@empresa\.test.*Conectá ese repositorio/);
      assert.deepEqual(seen.tasks.map((t) => t.title), ["Lo que ya estaba"]);
      assert.deepEqual(projectRepoStatus(b).movedTo?.by, "ana@empresa.test", "la Configuración lo puede mostrar sin ir a la red");
      // Lo que B hace mientras tanto queda en su cola: el backlog viejo no se toca
      createSharedTask(b, { title: "Lo de B sin conectar", by: B });
      assert.equal(git(work, "rev-parse", "refs/opensoma/tablero"), oldTip, "nadie escribió en el backlog viejo");
      assert.ok(sharedBoard(b).tasks.some((t) => t.title === "Lo de B sin conectar"), "B lo sigue viendo en su PC");
    });

    // B conecta el repositorio en su PC, y nada más: el proyecto lo usa solo, como el mismo proyecto que anotó A, y
    // su cola se sube al lugar nuevo
    assert.equal(projectLink(b), null);
    sharedBoard(b);
    assert.equal(projectLink(b)?.project, first.link.project, "se conectó solo, al mismo proyecto");
    assert.equal(repo.id, projectLink(b).repo);
    assert.equal(projectRepoStatus(b).movedTo, null);
    const after = sharedBoard(b);
    assert.equal(after.offline, false);
    assert.deepEqual(after.tasks.map((t) => t.title).sort(), ["Lo de B sin conectar", "Lo nuevo de A", "Lo que ya estaba"]);
    assert.deepEqual(sharedBoard(a).tasks.map((t) => t.title).sort(), ["Lo de B sin conectar", "Lo nuevo de A", "Lo que ya estaba"]);
    assert.equal(git(work, "rev-list", "--count", "refs/opensoma/mudado"), "1", "el aviso se deja una sola vez");
  } finally {
    clean(base);
  }
});

test("con un repositorio de opensoma conectado en la PC, cada proyecto lo usa solo: nada que configurar", () => {
  const { base, work, soma, a, b } = company();
  try {
    served(a, work);
    served(b, work);
    // Sin ningún repositorio conectado, como siempre: por el remoto del trabajo
    createSharedTask(a, { title: "Lo que ya estaba", by: A });
    assert.ok(refs(work).includes("refs/opensoma/tablero"));
    assert.equal(projectLink(a), null);

    // Se conecta el repositorio de la compañía en el inicio, y nada más
    const { repo } = addRepo({ url: soma });
    createSharedTask(a, { title: "Lo nuevo", by: A });
    const link = projectLink(a);
    assert.equal(link?.repo, repo.id, "el proyecto quedó conectado solo");
    // Lo que ya compartía se llevó con su historia, y lo nuevo fue al repositorio de opensoma, no al del trabajo
    assert.deepEqual(sharedBoard(a).tasks.map((t) => [t.id, t.title]), [["P-1", "Lo que ya estaba"], ["P-2", "Lo nuevo"]]);
    assert.ok(refs(soma).includes(`refs/heads/opensoma/${link.project}/tablero`));
    assert.equal(git(work, "show", "refs/opensoma/tablero:tablero.json").includes("Lo nuevo"), false, "en el del trabajo no se escribió más");

    // La otra oficina: es el mismo proyecto (por su repositorio de trabajo), sin elegir nada
    assert.deepEqual(sharedBoard(b).tasks.map((t) => t.id), ["P-1", "P-2"]);
    assert.equal(projectLink(b)?.project, link.project);
    assert.equal(repoProjects(repo.id).length, 1, "no se anotó dos veces");
    assert.equal(sharedProject(a).id, sharedProject(b).id);

    // Mirar si el proyecto ya comparte (la copia de la PC) no conecta nada: solo lo que va a la red
    const c = join(base, "oficina-c");
    git(base, "clone", "-q", work, c);
    assert.equal(projectRepoStatus(c).link, null);
    assert.equal(projectLink(c), null);
    // Abrir su Configuración sí lo conecta, solo y como el mismo proyecto: la pantalla no pide nada
    served(c, work);
    const opened = projectRepoAuto(c);
    assert.equal(opened.link?.project, link.project);
    assert.equal(opened.off, false);
    assert.equal(opened.pending, null);

    // Si la persona lo desconecta en la Configuración, no se vuelve a conectar solo
    unlinkProject(b);
    sharedBoard(b);
    assert.equal(projectLink(b), null);
    const off = projectRepoAuto(b);
    assert.equal(off.link, null);
    assert.equal(off.off, true, "la pantalla lo muestra desconectado, sin conectarlo de nuevo");
    // Y volver a conectarlo lo deja como antes
    assert.equal(projectRepoAuto(b, { again: true }).link?.project, link.project);
    assert.equal(repoProjects(repo.id).length, 1);
  } finally {
    clean(base);
  }
});

test("un proyecto sin remoto en una PC con el repositorio conectado también lo usa; sin ninguno conectado no comparte nada", () => {
  const { base, soma } = company();
  try {
    const solo = join(base, "solo");
    mkdirSync(solo);
    git(solo, "init", "-q");
    git(solo, "config", "user.name", "solo");
    git(solo, "config", "user.email", "solo@empresa.test");
    // Una sola PC, sin nada conectado: no hay backlog compartido ni edificio, y no es una falla del proyecto
    const alone = sharedBoard(solo);
    assert.equal(alone.shared, false);
    assert.equal(projectLink(solo), null);

    const { repo } = addRepo({ url: soma });
    createSharedTask(solo, { title: "Uno", by: A });
    assert.equal(projectLink(solo)?.repo, repo.id);
    assert.deepEqual(sharedBoard(solo).tasks.map((t) => t.title), ["Uno"]);
  } finally {
    clean(base);
  }
});

test("si no se llega al repositorio de opensoma, no se escribe en el del trabajo: queda en la cola y sube cuando vuelve", () => {
  const { base, work, soma, a } = company();
  try {
    addRepo({ url: soma });
    const away = `${soma}-fuera`;
    renameSync(soma, away);
    createSharedTask(a, { title: "Sin servidor", by: A });
    assert.equal(projectLink(a), null);
    assert.deepEqual(refs(work).filter((r) => r.includes("opensoma")), [], "no cae al repositorio del trabajo");
    const seen = sharedBoard(a);
    assert.equal(seen.offline, true);
    assert.deepEqual(seen.tasks.map((t) => t.title), ["Sin servidor"]);
    renameSync(away, soma);
  } finally {
    clean(base);
  }
});

test("un proyecto que nunca compartió por su remoto no deja ningún aviso ahí", () => {
  const { base, work, soma, a } = company();
  try {
    const { repo } = addRepo({ url: soma });
    linkProject(a, repo.id, { name: "App" });
    createSharedTask(a, { title: "Uno", by: A });
    assert.deepEqual(refs(work).filter((r) => r.includes("opensoma")), []);
  } finally {
    clean(base);
  }
});

test("publicar una sesión con el proyecto conectado: la rama va al trabajo y el relevo al repositorio de opensoma", () => {
  const { base, work, soma, a, b } = company();
  const run = (root, id) => {
    git(root, "checkout", "-q", "-b", `feature/${id}`);
    writeFileSync(join(root, `${id}.txt`), "trabajo\n");
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", `dev: ${id}`);
    git(root, "checkout", "-q", "main");
    const dir = join(root, ".opensoma", "runs", id);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "state.json"), JSON.stringify({ id, order: "Hacer algo", projectRoot: root, versioning: "git", team: "scrum", branch: `feature/${id}`, status: "done", tasks: {}, createdAt: "2026-12-01T10:00:00.000Z", updatedAt: "2026-12-01T11:00:00.000Z" }));
    writeFileSync(join(dir, "ENTREGA.md"), "# Entrega\n\nQuedó hecho.\n");
  };
  try {
    for (const dir of [a, b]) writeFileSync(join(dir, ".git", "info", "exclude"), ".opensoma/\n");
    // Una que se publicó antes de conectar: quedó en el remoto del trabajo
    run(a, "20261201-vieja");
    publishRun(a, "20261201-vieja", { by: A });
    const { repo } = addRepo({ url: soma });
    const first = linkProject(a, repo.id, { name: "App" });
    linkProject(b, repo.id, { project: first.link.project });

    run(a, "20261202-nueva");
    publishRun(a, "20261202-nueva", { by: A });
    assert.ok(refs(work).includes("refs/heads/feature/20261202-nueva"), "la rama es trabajo: va a su repositorio");
    assert.ok(!refs(work).some((r) => r.includes("sesiones/20261202-nueva")), "el relevo no queda en el del trabajo");
    assert.ok(refs(soma).includes(`refs/heads/opensoma/${first.link.project}/sesiones/20261202-nueva`));

    // La otra oficina ve las dos (la nueva y la de antes de conectar) y las puede traer
    assert.deepEqual(listPublished(b).map((p) => p.id).sort(), ["20261201-vieja", "20261202-nueva"]);
    assert.equal(bringRun(b, "20261202-nueva").branch, "feature/20261202-nueva");
    assert.match(readFileSync(join(b, ".opensoma", "runs", "20261202-nueva", "ENTREGA.md"), "utf8"), /Quedó hecho/);
    assert.equal(bringRun(b, "20261201-vieja").already, false);

    // Si el repositorio de opensoma quedó público, el relevo no se sube
    setRegistry({ visibility: "public", checkedAt: new Date().toISOString() });
    run(a, "20261203-publico");
    assert.throws(() => publishRun(a, "20261203-publico", { by: A }), /quedó público/);
    assert.ok(!refs(soma).some((r) => r.endsWith("20261203-publico")));
  } finally {
    clean(base);
  }
});

test("si el repositorio de opensoma quedó público no se sube nada más: queda en la cola y la sesión sigue", () => {
  const { base, soma, a } = company();
  try {
    const { repo } = addRepo({ url: soma });
    linkProject(a, repo.id, { name: "App" });
    createSharedTask(a, { title: "Antes", by: A });
    const tip = git(soma, "rev-parse", `refs/heads/opensoma/${projectLink(a).project}/tablero`);

    // Se vuelve a mirar pasado el plazo, sin cuenta: ahora cualquiera lo lee
    setRegistry({ url: "https://git.empresa.test/equipo/opensoma.git" });
    const later = Date.now() + PRIVACY_CHECK_MS + 1000;
    assert.throws(() => assertPrivate(repo.id, { now: later, anonymous: () => ({ ok: true, err: "" }) }), (err) => err instanceof OfflineError && /quedó público/.test(err.message));
    assert.equal(registry().repos[0].visibility, "public");
    // Sin red no se cambia lo último que se vio
    setRegistry({ visibility: "private", checkedAt: null });
    assertPrivate(repo.id, { now: later, anonymous: () => ({ ok: false, err: "Could not resolve host: git.empresa.test" }) });
    assert.equal(registry().repos[0].visibility, "private");

    // Público y recién mirado: lo que se hace queda sin subir, no se pierde ni tira
    setRegistry({ url: soma, visibility: "public", checkedAt: new Date().toISOString() });
    createSharedTask(a, { title: "Después", by: A });
    const board = sharedBoard(a);
    assert.deepEqual([board.offline, board.queued], [true, 1]);
    assert.match(board.error, /quedó público/);
    assert.deepEqual(board.tasks.map((t) => [t.title, Boolean(t.pending)]), [["Antes", false], ["Después", true]]);
    assert.equal(git(soma, "rev-parse", `refs/heads/opensoma/${projectLink(a).project}/tablero`), tip, "al repositorio no llegó nada");

    // Vuelve a ser privado: la cola se sube sola
    setRegistry({ visibility: "local" });
    const back = sharedBoard(a);
    assert.deepEqual([back.offline, back.queued, back.tasks.map((t) => t.title)], [false, 0, ["Antes", "Después"]]);
  } finally {
    clean(base);
  }
});
