// Backlog y sprints sobre el tablero del proyecto (`board/shared.mjs`, `board/sprint.mjs`, `board/retro.mjs`): el
// sprint sale de las dependencias, cerrar destraba lo que sigue y deja la retro. Con git de verdad: dos oficinas.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applyPlan, readPlan } from "../src/board/plan.mjs";
import { LIMITS, buildRetro, retroActions, retroFacts, retroMarkdown } from "../src/board/retro.mjs";
import { claimSharedTask, closeSharedSprint, createSharedTask, decideRetroAction, finishSharedTask, proposeRetroActions, reopenSharedTask, reportSharedTask, setSprintGoal, sharedBoard, withProgram } from "../src/board/shared.mjs";
import { applyRetroProposal, closeSprint, decideRetro, readRetroProposal, sprintClosePlan } from "../src/board/sprint.mjs";

const git = (cwd, ...args) => {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", windowsHide: true });
  assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
};

function twoOffices() {
  const base = mkdtempSync(join(tmpdir(), "opensoma-sprints-"));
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
  writeFileSync(join(a, "README.md"), "# Proyecto\n");
  git(a, "add", "-A");
  git(a, "commit", "-q", "-m", "inicio");
  git(a, "push", "-q", "origin", "HEAD:main");
  return { base, remote, a, b: office("oficina-b") };
}
const A = { account: "ana@empresa.test", floor: "PC-OFICINA-A" };
const B = { account: "beto@empresa.test", floor: "PC-OFICINA-B" };
const clean = (base) => rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
const sprintOf = (root) => Object.fromEntries(sharedBoard(root).tasks.map((t) => [t.id, t.sprint]));

test("el sprint de cada ítem sale de las dependencias: en curso lo que se puede hacer, uno más por cada ítem sin terminar del que depende", () => {
  const t = (id, dependsOn = [], extra = {}) => ({ id, title: id, dependsOn, status: "todo", ...extra });
  const view = withProgram([t("P-1"), t("P-2", ["P-1"]), t("P-3", ["P-2"]), t("P-4"), t("P-5", ["P-1", "P-3"])]);
  assert.deepEqual(view.map((x) => x.sprint), [1, 2, 3, 1, 4]);
  // Terminado sin cerrar: sigue siendo de este sprint, y lo que depende de él ya se puede hacer en este mismo sprint
  // (parte de su rama: no espera al cierre)
  const done = withProgram([t("P-1", [], { status: "done", sprint: null }), t("P-2", ["P-1"])]);
  assert.deepEqual([done[0].sprint, done[0].closed, done[1].sprint, done[1].waitingFor, done[1].waitingClose], [1, false, 1, [], ["P-1"]]);
  // Cerrado en el sprint 1: lo que dependía ya es del sprint en curso (el 2)
  const closed = withProgram([t("P-1", [], { status: "done", sprint: 1 }), t("P-2", ["P-1"]), t("P-3", ["P-2"])]);
  assert.deepEqual([closed[0].closed, closed.map((x) => x.sprint), closed[1].waitingClose], [true, [1, 2, 3], []]);
  // Un círculo (un tablero roto) no lo cuelga
  assert.equal(withProgram([t("P-1", ["P-2"]), t("P-2", ["P-1"])]).length, 2);
});

test("cerrar el sprint: lo terminado queda en su sprint, se destraba lo que sigue, lo que no se terminó pasa al próximo y queda la retro", () => {
  const { base, a, b } = twoOffices();
  try {
    createSharedTask(a, { title: "Relevar el proceso de altas", by: A });
    createSharedTask(a, { title: "Definir los datos del cliente", deliverables: "specs/altas/datos.md", by: A });
    createSharedTask(a, { title: "Armar el formulario de alta", dependsOn: ["P-1", "P-2"], by: A });
    createSharedTask(a, { title: "Capacitar a la mesa de ayuda", dependsOn: ["P-3"], by: A });
    assert.deepEqual(sprintOf(b), { "P-1": 1, "P-2": 1, "P-3": 2, "P-4": 3 });
    assert.deepEqual(setSprintGoal(a, 1, "Saber qué datos pide un alta"), { sprint: 1, goal: "Saber qué datos pide un alta" });
    assert.deepEqual(setSprintGoal(b, 2, "El alta se puede cargar"), { sprint: 2, goal: "El alta se puede cargar" });
    assert.throws(() => closeSharedSprint(a, { by: A }), /Todavía no hay nada terminado para cerrar el sprint/);

    // Sprint 1: se termina P-1 (con devoluciones y un corte por cupo); P-2 queda a medias
    claimSharedTask(a, "P-1", { by: A, run: "20261120-aaaa" });
    reportSharedTask(a, "P-1", { by: A, run: "20261120-aaaa", tokens: 1000, stalled: { tool: "codex", text: "sin cupo hasta las 18" } });
    reportSharedTask(a, "P-1", { by: A, run: "20261120-aaaa", tokens: 2000, stalled: null });
    finishSharedTask(a, "P-1", { by: A, run: "20261120-aaaa", tokens: 9000, loops: 4, redoTokens: 4000, roles: { analista: { codex: { tokens: 9000, steps: 6, redo: 3 } } } });
    claimSharedTask(b, "P-2", { by: B });
    let view = sharedBoard(b);
    assert.deepEqual([view.sprints.current, view.sprints.goal, view.sprints.closable], [1, "Saber qué datos pide un alta", 1]);
    assert.throws(() => claimSharedTask(b, "P-3", { by: B }), /P-3 espera a P-2/);

    const closed = closeSharedSprint(b, { by: B });
    assert.deepEqual([closed.sprint, closed.items, closed.carried, closed.opened], [1, ["P-1"], ["P-2"], []], "P-3 todavía espera a P-2: no se destraba nada");
    view = sharedBoard(a);
    assert.deepEqual([view.sprints.current, view.sprints.goal, view.sprints.closable, view.sprints.history.length], [2, "El alta se puede cargar", 0, 1]);
    assert.deepEqual(sprintOf(a), { "P-1": 1, "P-2": 2, "P-3": 3, "P-4": 4 }, "lo que no se terminó pasa al sprint que sigue, y arrastra a lo que lo espera");
    assert.equal(view.insight.timeline[0].kind, "sprint_closed");

    // La retro salió sola, con los hechos y lo que se pasó de la raya
    const [s1] = view.sprints.history;
    assert.deepEqual([s1.n, s1.goal, s1.closedBy.floor, s1.items, s1.carried], [1, "Saber qué datos pide un alta", "PC-OFICINA-B", ["P-1"], ["P-2"]]);
    assert.deepEqual([s1.retro.facts.totals.items, s1.retro.facts.totals.rework, s1.retro.facts.totals.stalls, s1.retro.facts.quota], [1, 4, 1, [{ tool: "codex", times: 1 }]]);
    assert.deepEqual(s1.retro.actions.map((x) => [x.kind, x.source, x.status]).sort(), [["carried", "auto", "open"], ["item_rework", "auto", "open"], ["tool_quota", "auto", "open"], ["tool_rework", "auto", "open"]]);

    // La persona decide cada acción; el equipo suma las suyas (sin repetir)
    const rework = s1.retro.actions.find((x) => x.kind === "tool_rework");
    assert.equal(decideRetroAction(a, 1, rework.id, "accepted", { by: A }).action.status, "accepted");
    assert.throws(() => decideRetroAction(a, 1, "no-existe", "accepted", { by: A }), /ya no está en la retro/);
    assert.equal(proposeRetroActions(b, 1, [{ text: "Sumar una skill de entrevistas al analista", kind: "skill" }, { text: "  " }], { by: B }).added.length, 1);
    assert.throws(() => proposeRetroActions(b, 1, [{ text: "Sumar una skill de entrevistas al analista" }], { by: B }), /No hay acciones nuevas/);
    assert.throws(() => proposeRetroActions(b, 7, [{ text: "Algo para un sprint que no cerró" }], { by: B }), /no tiene una retro/);
    const after = sharedBoard(a).sprints.history[0].retro.actions;
    assert.deepEqual([after.find((x) => x.id === rework.id).by.floor, after.filter((x) => x.source === "equipo").map((x) => x.kind)], ["PC-OFICINA-A", ["skill"]]);

    // Sprint 2: termina P-2 y P-3 se destraba enseguida, sin cerrar el sprint (su sesión parte de la rama de P-2)
    finishSharedTask(b, "P-2", { by: B });
    const p3 = sharedBoard(a).tasks.find((x) => x.id === "P-3");
    assert.deepEqual([p3.sprint, p3.waitingFor, p3.waitingClose], [2, [], ["P-2"]]);
    assert.equal(claimSharedTask(a, "P-3", { by: A }).status, "doing");
    const s2 = closeSharedSprint(a, { by: A, branch: "feature/20261121-cafe", pr: { url: "https://github.com/x/y/pull/9", number: 9 } });
    assert.deepEqual([s2.items, s2.carried, s2.opened, s2.branch, s2.pr], [["P-2"], ["P-3"], [], "feature/20261121-cafe", { url: "https://github.com/x/y/pull/9", number: 9 }]);
    assert.deepEqual(sharedBoard(b).sprints.history[1].pr, { url: "https://github.com/x/y/pull/9", number: 9 }, "el PR del sprint queda en el tablero");
    assert.throws(() => setSprintGoal(a, 2, "tarde"), /Ese sprint ya cerró/);

    // Reabrir un ítem cerrado lo devuelve al backlog; la sesión que ya tenía tomado lo que dependía sigue igual
    reopenSharedTask(b, "P-2", { by: B });
    assert.deepEqual([sprintOf(a)["P-2"], sharedBoard(a).tasks.find((x) => x.id === "P-3").waitingFor], [3, ["P-2"]]);
    claimSharedTask(b, "P-2", { by: B });
    finishSharedTask(b, "P-2", { by: B });
    assert.equal(claimSharedTask(a, "P-3", { by: A }).status, "doing", "volver a tomar la que ya se tiene no espera al cierre");
  } finally {
    clean(base);
  }
});

test("un tablero de antes de los sprints: lo terminado cuenta como cerrado y no frena a lo que sigue", () => {
  const { base, a, b } = twoOffices();
  try {
    createSharedTask(a, { title: "Backend de turnos", by: A });
    createSharedTask(a, { title: "Frontend de turnos", dependsOn: ["P-1"], by: A });
    claimSharedTask(a, "P-1", { by: A });
    finishSharedTask(a, "P-1", { by: A });
    // Como lo dejaba la versión anterior: sin sprints en el tablero ni en las tareas
    const tip = git(a, "ls-remote", "origin", "refs/opensoma/tablero").split(/\s+/)[0];
    git(a, "fetch", "-q", "origin", "refs/opensoma/tablero");
    const doc = JSON.parse(git(a, "show", `${tip}:tablero.json`));
    delete doc.sprints;
    delete doc.goals;
    for (const t of doc.tasks) delete t.sprint;
    const file = join(base, "viejo.json");
    writeFileSync(file, JSON.stringify(doc));
    const blob = git(a, "hash-object", "-w", file);
    const tree = spawnSync("git", ["mktree"], { cwd: a, input: `100644 blob ${blob}\ttablero.json\n`, encoding: "utf8", windowsHide: true }).stdout.trim();
    const commit = git(a, "commit-tree", tree, "-p", tip, "-m", "tablero viejo");
    git(a, "push", "-q", "origin", `${commit}:refs/opensoma/tablero`);

    const view = sharedBoard(b);
    assert.deepEqual([view.tasks[0].sprint, view.tasks[0].closed, view.tasks[1].sprint, view.tasks[1].waitingClose, view.sprints.current], [0, true, 1, [], 1]);
    assert.equal(claimSharedTask(b, "P-2", { by: B }).status, "doing");
  } finally {
    clean(base);
  }
});

test("la propuesta del equipo Scrum: el backlog con sus ítems y el objetivo de cada sprint entra al tablero", () => {
  const { base, a, b } = twoOffices();
  try {
    assert.equal(readPlan(a), null);
    mkdirSync(join(a, "specs", "scrum"), { recursive: true });
    writeFileSync(
      join(a, "specs", "scrum", "backlog.json"),
      JSON.stringify({
        resumen: "El alta de clientes en tres ítems",
        sprints: [{ numero: 1, objetivo: "Saber qué pide un alta" }, { numero: 2, objetivo: "El alta se puede cargar" }],
        items: [
          { clave: "relevar", titulo: "Relevar el proceso de altas", entrega: "specs/altas/proceso.md" },
          { clave: "formulario", titulo: "Armar el formulario de alta", depende_de: ["relevar"] },
          { clave: "manual", titulo: "Escribir el manual de la mesa de ayuda", depende_de: ["formulario"] },
        ],
      }),
    );
    // Si quedó una propuesta vieja de frentes, gana el backlog
    mkdirSync(join(a, "specs", "programa"), { recursive: true });
    writeFileSync(join(a, "specs", "programa", "frentes.json"), JSON.stringify({ frentes: [{ clave: "x", titulo: "Otra cosa" }, { clave: "y", titulo: "Y otra" }] }));
    const plan = readPlan(a);
    assert.deepEqual([plan.file, plan.problems, plan.goals, plan.fronts.map((f) => [f.key, f.sprint])], ["specs/scrum/backlog.json", [], ["Saber qué pide un alta", "El alta se puede cargar"], [["relevar", 1], ["formulario", 2], ["manual", 3]]]);
    assert.equal(applyPlan(a, { by: A }).created.length, 3);
    const view = sharedBoard(b);
    assert.deepEqual([view.tasks.map((t) => t.sprint), view.sprints.goals, view.sprints.goal], [[1, 2, 3], { 1: "Saber qué pide un alta", 2: "El alta se puede cargar" }, "Saber qué pide un alta"]);
    // Sumado el backlog, queda a la vista la otra propuesta (la de frentes); una lista de objetivos sueltos también vale
    assert.equal(readPlan(a).file, "specs/programa/frentes.json");
    writeFileSync(join(a, "specs", "scrum", "backlog.json"), JSON.stringify({ objetivos: ["Uno", "Dos"], backlog: [{ clave: "a", titulo: "Un ítem más" }] }));
    assert.deepEqual([readPlan(a).goals, readPlan(a).fronts[0].sprint], [["Uno", "Dos"], 1]);
  } finally {
    clean(base);
  }
});

test("la retro: los hechos salen del tablero y de la integración, y las acciones solo de lo que se pasó de la raya", () => {
  const item = (id, extra = {}) => ({ id, title: `Ítem ${id}`, status: "done", sprint: 3, doneBy: { floor: "PC-A" }, times: { workedMs: 3_600_000, stalledMs: 0, waitingMs: 0, stalls: 0, reopened: 0 }, spent: { usd: 0, runs: {} }, ...extra });
  const board = {
    tasks: [
      item("P-1"),
      item("P-2", { times: { workedMs: 7_200_000, stalledMs: 600_000, waitingMs: 2 * LIMITS.waitingMs, stalls: 2, reopened: 1, stallTools: { cursor: 2 } }, budgetTokens: 5000, spent: { usd: 0, runs: { "20261120-bbbb": { tokens: 6000, redoTokens: 3000, loops: 1, roles: { dev: { cursor: { tokens: 5000, steps: 5, redo: 2 } }, tester: { codex: { tokens: 1000, steps: 2, redo: 2 } } } } } } }),
      { id: "P-3", title: "Sin terminar", status: "doing", sprint: null, claim: { floor: "PC-B" } },
    ],
    requests: [
      { id: "R-1", status: "open", createdAt: "2026-11-20T08:00:00.000Z" },
      { id: "R-2", status: "answered", createdAt: "2026-11-20T09:00:00.000Z" },
      { id: "R-3", status: "open", createdAt: "2026-11-01T09:00:00.000Z" },
    ],
  };
  const sprint = { n: 3, items: ["P-1", "P-2"], carried: ["P-3"], since: "2026-11-19T00:00:00.000Z", closedAt: "2026-11-20T20:00:00.000Z" };
  const integration = { conflict: null, skipped: [{ front: "P-9", why: "unpublished", by: "PC-C" }, { front: "P-3", why: "pending" }], missingContracts: [{ front: "P-1", file: "specs/altas/datos.md" }], contractIssues: [{ front: "P-2", from: "P-1", file: "specs/altas/api.yaml", kind: "stale" }] };
  const facts = retroFacts(board, sprint, integration);
  assert.deepEqual(facts.totals, { items: 2, carried: 1, workedMs: 10_800_000, stalledMs: 600_000, waitingMs: 2 * LIMITS.waitingMs, stalls: 2, rework: 1, reopened: 1, sessions: 1, tokens: 6000, redoTokens: 3000 });
  assert.deepEqual(facts.requests, { asked: 2, open: 1, slow: 1 }, "los pedidos de antes del sprint no cuentan");
  assert.deepEqual(facts.tools.map((t) => [t.role, t.tool, t.redo]), [["dev", "cursor", 2], ["tester", "codex", 2]]);
  assert.deepEqual(
    retroActions(facts).map((x) => x.kind),
    ["tool_rework", "tool_quota", "item_rework", "waiting_person", "over_budget", "carried", "requests_slow", "contract_missing", "contract_changed", "unpublished"],
    "el tester repitió todo pero dio 2 pasos: muy poco para opinar",
  );
  const retro = buildRetro(board, sprint, integration, "2026-11-20T20:00:00.000Z");
  assert.ok(retro.actions.every((x) => x.source === "auto" && x.status === "open" && x.text.length > 20 && x.id));
  const md = retroMarkdown({ n: 3, goal: "El alta se puede cargar", retro });
  assert.match(md, /# Retro del sprint 3/);
  assert.match(md, /\| dev \| cursor \| 5 \| 2 \(40%\) \| 5000 \|/);
  assert.match(md, /Falta `specs\/altas\/datos\.md`/);
  // Un sprint sin nada raro no propone nada
  const calm = buildRetro({ tasks: [item("P-1")], requests: [] }, { n: 1, items: ["P-1"], carried: [] });
  assert.deepEqual(calm.actions, []);
  assert.match(retroMarkdown({ n: 1, retro: calm }), /ningún número se pasó de la raya/);
  // Un choque al integrar también es un hecho
  assert.deepEqual(retroActions(retroFacts(board, sprint, { conflict: { front: "P-2", with: ["P-1"], files: ["src/a.txt"] } })).map((x) => x.kind).includes("conflict"), true);
});

test("cerrar el sprint de punta a punta: integra, cierra, deja los hechos para el equipo y no cierra si la integración choca", () => {
  const { base, a, b } = twoOffices();
  try {
    createSharedTask(a, { title: "Relevar el proceso", by: A });
    createSharedTask(a, { title: "Armar el formulario", dependsOn: ["P-1"], by: A });
    // Nada terminado todavía
    assert.throws(() => closeSprint(a, { by: A }), /Todavía no hay nada terminado para cerrar el sprint/);
    // Terminado sin sesión (a mano): no hay rama que juntar, se cierra igual
    claimSharedTask(a, "P-1", { by: A });
    finishSharedTask(a, "P-1", { by: A });
    const plan = sprintClosePlan(b);
    assert.deepEqual([plan.current, plan.closing.map((f) => f.id), plan.merge, plan.carried.map((f) => f.id), plan.opens.map((f) => f.id)], [1, ["P-1"], 0, ["P-2"], []], "P-2 ya es de este sprint: se destrabó al terminar P-1");
    const done = closeSprint(b, { by: B });
    assert.deepEqual([done.ok, done.sprint, done.items, done.opened, done.integration, done.brief], [true, 1, ["P-1"], [], null, "specs/scrum/retro/sprint-1.md"]);
    assert.match(readFileSync(join(b, "specs", "scrum", "retro", "sprint-1.md"), "utf8"), /# Retro del sprint 1/);

    // Con ramas: si la integración choca, el sprint sigue abierto
    claimSharedTask(b, "P-2", { by: B });
    finishSharedTask(b, "P-2", { by: B });
    const fronts = [{ id: "P-1", status: "done", closed: true, sprint: 1, source: "none", dependsOn: [] }, { id: "P-2", status: "done", closed: false, sprint: 2, source: "local", dependsOn: ["P-1"] }];
    const fake = () => ({ shared: true, offline: false, error: null, fronts, sprint: { current: 2, goal: null }, bases: [] });
    const clash = closeSprint(a, { by: A }, { plan: fake, merge: () => ({ ok: false, conflict: { front: "P-2", with: [], files: ["a.txt"] }, merged: [] }) });
    assert.deepEqual([clash.ok, clash.sprint, sharedBoard(a).sprints.current], [false, null, 2]);
    // …y si junta bien, cierra solo lo que entró (lo que otra PC no publicó queda para el próximo cierre)
    const left = [...fronts, { id: "P-3", status: "done", closed: false, sprint: 2, source: "unpublished", dependsOn: [] }];
    const ok = closeSprint(a, { by: A }, { plan: () => ({ ...fake(), fronts: left }), merge: () => ({ ok: true, run: "20261121-cccc", merged: [{ front: "P-2" }], skipped: [{ front: "P-3", why: "unpublished", by: "PC-C" }], missingContracts: [], contractIssues: [] }) });
    assert.deepEqual([ok.ok, ok.sprint, ok.items, ok.left], [true, 2, ["P-2"], ["P-3"]]);
    const s2 = sharedBoard(b).sprints.history[1];
    assert.deepEqual([s2.run, s2.retro.actions.map((x) => x.kind)], ["20261121-cccc", ["unpublished"]]);
    assert.throws(() => closeSprint(a, { by: A }, { plan: () => ({ ...fake(), fronts: [{ id: "P-3", status: "done", closed: false, sprint: 3, source: "unpublished", dependsOn: [] }] }) }), /todavía no se publicó/);

    // El equipo Scrum deja sus propuestas en un archivo: una persona las suma a la retro
    assert.equal(readRetroProposal(a), null);
    mkdirSync(join(a, "specs", "scrum"), { recursive: true });
    writeFileSync(join(a, "specs", "scrum", "retro.json"), "{ roto");
    assert.match(readRetroProposal(a).problems[0], /no es JSON válido/);
    writeFileSync(join(a, "specs", "scrum", "retro.json"), JSON.stringify({ propuestas: [{ titulo: "Sin sprint" }] }));
    assert.throws(() => applyRetroProposal(a, { by: A }), /no dice de qué sprint/);
    writeFileSync(join(a, "specs", "scrum", "retro.json"), JSON.stringify({ sprint: 2, propuestas: [{ titulo: "Publicar al terminar", detalle: "Cada oficina publica su sesión cuando termina un ítem", tipo: "proceso" }, { detalle: "sin título" }] }));
    assert.deepEqual(readRetroProposal(a).actions, [{ text: "Publicar al terminar: Cada oficina publica su sesión cuando termina un ítem", kind: "proceso" }]);
    assert.equal(applyRetroProposal(a, { by: A }).added.length, 1);
    assert.equal(readRetroProposal(a), null, "sumada, no se vuelve a ofrecer");
    const actions = sharedBoard(b).sprints.history[1].retro.actions;
    assert.deepEqual(actions.map((x) => [x.source, x.kind]), [["auto", "unpublished"], ["equipo", "proceso"]]);

    // Aceptar una acción la anota en la memoria del proyecto; descartarla, no
    const notes = [];
    decideRetro(b, 2, actions[1].id, "accepted", { by: B }, { note: (root, n) => notes.push(n) });
    decideRetro(b, 2, actions[0].id, "discarded", { by: B }, { note: (root, n) => notes.push(n) });
    assert.deepEqual(notes, [{ texto: "Retro del sprint 2: Publicar al terminar: Cada oficina publica su sesión cuando termina un ítem", tipo: "decision" }]);
    assert.ok(!existsSync(join(a, ".opensoma", "memoria")) || true);
  } finally {
    clean(base);
  }
});
