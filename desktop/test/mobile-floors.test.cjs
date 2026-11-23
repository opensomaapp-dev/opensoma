// La pantalla Pisos del celular arma el edificio con `mobile/app/src/lib/floors.ts` (TypeScript sin nada de React
// Native: node lo carga tal cual). Se prueba acá porque la app del celular no tiene su propio corredor de pruebas.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const load = () => import(pathToFileURL(path.join(__dirname, "..", "..", "mobile", "app", "src", "lib", "floors.ts")).href);
const project = (id, shared, current = [], attention = []) => ({ id, name: "turnos", shared: shared ? { id: shared, repo: "github.com/acme/turnos" } : null, current, attention });
const run = (id, status, extra = {}) => ({ id, title: `Sesión ${id}`, team: "construccion", status, startedAt: "2026-11-15T10:00:00.000Z", tasksDone: 1, tasksRunning: 1, tasksTotal: 4, working: [], ...extra });

test("el edificio del celular: un piso por PC vinculada, el mismo proyecto reconocido por su repositorio", async () => {
  const { buildLevels, pickProject } = await load();
  const sources = [
    { pc: "pc-linux", name: "PC-LINUX", online: true, items: [project("x9", "otro-repo"), project("b2", "repo-1", [run("r2", "waiting_approval")])], health: { version: "1.4.0" } },
    { pc: "pc-a", name: "PC-A", online: true, items: [project("a1", "repo-1", [run("r1", "running", { roles: [{ id: "dev", tool: "codex" }] })])], health: { version: "1.4.0" } },
    { pc: "pc-vieja", name: "PC-VIEJA", online: true, items: [project("c3", null)] },
    { pc: "pc-off", name: "PC-OFF", online: false, items: null, error: "La PC no está conectada" },
  ];
  // El proyecto de la PC que se mira: el elegido en el celular; sin elegir, el que tiene trabajo
  const mine = pickProject(sources[1].items, "a1");
  assert.equal(mine.id, "a1");
  assert.equal(pickProject([project("z", "r"), project("y", "r", [run("r9", "running")])], null).id, "y");
  assert.equal(pickProject(null, "a1"), null);

  const tasks = [
    { id: "P-1", title: "Backend", status: "doing", claim: { floor: "PC-A", run: "r1" } },
    { id: "P-2", title: "Frontend", status: "doing", claim: { floor: "PC-LINUX", run: "r2" } },
    { id: "P-3", title: "Pruebas", status: "todo", waitingFor: ["P-1"] },
  ];
  const levels = buildLevels("pc-a", mine, sources, tasks);
  assert.deepEqual(levels.map((l) => [l.number, l.name, l.state, l.project?.id ?? null, l.tasks.map((t) => t.id), l.version]), [
    [1, "PC-A", "working", "a1", ["P-1"], "1.4.0"],
    [2, "PC-LINUX", "waiting", "b2", ["P-2"], "1.4.0"],
    [3, "PC-VIEJA", "none", null, [], null],
    [4, "PC-OFF", "offline", null, [], null],
  ]);
  assert.equal(levels[3].error, "La PC no está conectada");
  // Sin repositorio remoto el proyecto no se reconoce en otra PC: se ve solo en la que se mira
  const local = buildLevels("pc-vieja", sources[2].items[0], sources, []);
  assert.deepEqual(local.map((l) => [l.name, l.state]), [["PC-VIEJA", "idle"], ["PC-A", "none"], ["PC-LINUX", "none"], ["PC-OFF", "offline"]]);
});

test("la planta baja del celular: el tablero del proyecto en números, lo que se puede empezar y lo frenado", async () => {
  const { boardSummary, versionsOf } = await load();
  const board = {
    shared: true,
    offline: false,
    costs: { usd: 3.5 },
    tasks: [
      { id: "P-1", title: "Backend", status: "done" },
      { id: "P-2", title: "Frontend", status: "doing", claim: { floor: "PC-A", run: "r" }, stalled: { text: "dev sin cupo hasta las 18:00" } },
      { id: "P-3", title: "Pruebas", status: "todo", waitingFor: ["P-2"] },
      { id: "P-4", title: "Docs", status: "todo", waitingFor: [] },
    ],
  };
  const g = boardSummary(board);
  assert.deepEqual([g.todo, g.doing.map((t) => t.id), g.done, g.ready.map((t) => t.id), g.stalled.map((t) => t.id), g.usd], [2, ["P-2"], 1, ["P-4"], ["P-2"], 3.5]);
  assert.deepEqual(boardSummary(null), { todo: 0, doing: [], done: 0, ready: [], stalled: [], usd: 0, tokens: 0 });
  assert.deepEqual(boardSummary({ shared: false, offline: false, tasks: board.tasks }).todo, 0, "sin repositorio remoto no hay tablero");
  assert.deepEqual(versionsOf([{ version: "1.4.0" }, { version: null }, { version: "1.3.9" }, { version: "1.4.0" }]), ["1.3.9", "1.4.0"]);
});

test("el consumo en el celular se dice en tokens; en dólares solo si es lo único que hay", async () => {
  const { boardSummary, spentText, tokensText } = await load();
  assert.deepEqual([tokensText(1_500_000), tokensText(320_000), tokensText(950)], ["1,5 M", "320 mil", "950"]);
  // Un frente hecho con herramientas que no informan su costo: antes no decía nada
  assert.equal(spentText({ id: "P-1", title: "Backend", status: "doing", spent: { usd: 0, tokens: 1_500_000 }, budgetTokens: 2_000_000 }), "usó 1,5 M de 2 M tokens");
  assert.equal(spentText({ id: "P-1", title: "Backend", status: "doing", spent: { usd: 0, tokens: 400_000 } }), "usó 400 mil tokens");
  // Lo que informa una PC con un opensoma anterior: solo dólares
  assert.equal(spentText({ id: "P-2", title: "Pantallas", status: "doing", spent: { usd: 2.5 }, budgetUsd: 5 }), "gastó USD 2.50 de 5.00");
  assert.equal(spentText({ id: "P-3", title: "Nada", status: "todo" }), "");
  assert.equal(boardSummary({ shared: true, offline: false, tasks: [], costs: { usd: 3, tokens: 2_100_000 } }).tokens, 2_100_000);
});

test("la marcha del proyecto en el celular: cuánto va, cuándo termina, si llega y qué frentes mirar", async () => {
  const { durationText, pulseSummary } = await load();
  assert.deepEqual([durationText(20_000), durationText(45 * 60_000), durationText(3 * 3_600_000), durationText(52 * 3_600_000), durationText(48 * 3_600_000)], ["menos de 1 min", "45 min", "3 h", "2 d 4 h", "2 d"]);
  const front = (id, state, attention, ageMs = 2 * 3_600_000) => ({ id, title: `Frente ${id}`, floor: "PC-A", state, ageMs, detail: null, attention });
  const insight = {
    progress: { total: 4, done: 1, doing: 2, todo: 1, perDay: 0.5, etaAt: "2026-12-10T15:00:00", deadline: "2026-12-04", daysLeft: 18, late: true },
    fronts: [front("P-2", "quota", true), front("P-3", "doing", false), front("P-4", "ready", true, 50 * 3_600_000), front("P-1", "done", false)],
    attention: 2,
  };
  const pulse = pulseSummary({ shared: true, offline: false, tasks: [], insight });
  assert.equal(pulse.progress, "1 de 4 ítems terminados");
  // El sprint en curso: una PC con un opensoma anterior no lo manda
  assert.equal(pulse.sprint, null);
  const withSprint = (sprints) => pulseSummary({ shared: true, offline: false, tasks: [], insight, sprints }).sprint;
  assert.equal(withSprint({ current: 2, goal: "El alta se puede cargar", closable: 0 }), "Sprint 2: El alta se puede cargar");
  assert.equal(withSprint({ current: 3, goal: null, closable: 1 }), "Sprint 3 · 1 ítem terminado para cerrar");
  assert.equal(withSprint({ current: 1, goal: "Relevar", closable: 4 }), "Sprint 1: Relevar · 4 ítems terminados para cerrar");
  assert.match(pulse.eta, /^A este ritmo termina el .*10/);
  assert.match(pulse.deadline, /^Fecha objetivo: .*4.*\(faltan 18 días\)$/);
  assert.equal(pulse.late, true);
  assert.deepEqual(pulse.attention.map((f) => [f.id, f.text]), [["P-2", "sin cupo hace 2 h"], ["P-4", "listo hace 2 d 2 h y nadie lo tomó"]]);
  // Una PC de antes de los choques y la eficiencia no los manda: nada que decir
  assert.deepEqual([pulse.clashes, pulse.efficiency], [[], null]);
  const more = pulseSummary({
    shared: true,
    offline: false,
    tasks: [],
    insight: { ...insight, clashes: [{ a: "P-2", b: "P-3", sameCount: 3, usesCount: 1 }, { a: "P-2", b: "P-4", sameCount: 1, usesCount: 0 }, { a: "P-3", b: "P-4", sameCount: 0, usesCount: 2 }], efficiency: { tokens: 4_000_000, redoTokens: 1_000_000, redoShare: 0.25, perDone: 1_500_000 } },
  });
  assert.deepEqual(more.clashes, ["P-2 y P-3 cambiaron los mismos 3 archivos", "P-2 y P-4 cambiaron el mismo archivo", "P-3 y P-4: uno cambió algo que el otro usa (2 archivos)"]);
  assert.equal(more.efficiency, "Un ítem terminado cuesta 1,5 M tokens en promedio. En repetir trabajo se fue el 25 %.");
  // Una PC con un opensoma anterior no manda la marcha; sin frentes tampoco hay nada que decir
  assert.equal(pulseSummary({ shared: true, offline: false, tasks: [] }), null);
  assert.equal(pulseSummary({ shared: true, offline: false, tasks: [], insight: { ...insight, progress: { ...insight.progress, total: 0 } } }), null);
  assert.equal(pulseSummary({ shared: true, offline: false, tasks: [], insight: { ...insight, progress: { ...insight.progress, etaAt: null, deadline: null, late: null } } }).eta, "Todavía no hay ritmo para decir cuándo termina.");
});

test("el cupo de cada PC en el celular: sus herramientas agotadas, la que antes se renueva primero, y dicho en una frase", async () => {
  const { buildLevels, quotaText } = await load();
  const now = new Date(2026, 10, 16, 15, 0).getTime();
  const H = 3_600_000;
  const sources = [
    { pc: "pc-a", name: "PC-A", online: true, items: [project("a1", "repo-1")], health: { version: "1.5.0", sinCupo: { cursor: now + 20 * H, codex: now + 3 * H, kiro: now - 1 } } },
    { pc: "pc-b", name: "PC-B", online: true, items: [project("b1", "repo-1")], health: { version: "1.5.0", sinCupo: {} } },
    { pc: "pc-vieja", name: "PC-VIEJA", online: true, items: [project("c1", "repo-1")], health: { version: "1.4.0" } },
  ];
  const levels = buildLevels("pc-a", sources[0].items[0], sources, [], now);
  const by = Object.fromEntries(levels.map((l) => [l.pc, l.outOfQuota]));
  assert.deepEqual(by["pc-a"], [{ tool: "codex", until: now + 3 * H }, { tool: "cursor", until: now + 20 * H }]);
  assert.deepEqual([by["pc-b"], by["pc-vieja"]], [[], []]);
  assert.match(quotaText(by["pc-a"], now), /^codex hasta las 18:00, cursor hasta el \S+ 11:00$/);
  assert.equal(quotaText([], now), "");
});
