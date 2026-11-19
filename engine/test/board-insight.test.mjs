// La marcha del proyecto (`board/insight.mjs`): cuentas sobre el tablero, sin red ni archivos.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ATTENTION_MS, boardInsight } from "../src/board/insight.mjs";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.parse("2026-11-16T15:00:00");
const ago = (ms) => new Date(NOW - ms).toISOString();
const dayPlus = (days) => {
  const d = new Date(NOW + days * DAY);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const task = (id, over = {}) => ({ id, title: `Frente ${id}`, status: "todo", dependsOn: [], createdAt: ago(10 * DAY), createdBy: { account: "ana", floor: "PC-A" }, claim: null, doneAt: null, doneBy: null, spent: null, stalled: null, waiting: null, times: null, updatedAt: ago(10 * DAY), ...over });

test("un tablero vacío (o ninguno) no rompe nada", () => {
  for (const board of [null, { tasks: [] }]) {
    const i = boardInsight(board, NOW);
    assert.deepEqual([i.fronts, i.timeline, i.attention, i.progress.total, i.progress.etaAt, i.progress.late], [[], [], 0, 0, null, null]);
    assert.equal(i.progress.series.length, 14);
  }
});

test("la salud de cada frente: en qué está, hace cuánto, y cuáles piden que los miren", () => {
  const board = {
    tasks: [
      task("P-1", { status: "done", doneAt: ago(2 * DAY), doneBy: { floor: "PC-A" }, times: { workedMs: 5 * HOUR, reopened: 1 }, spent: { runs: { r1: { loops: 2 }, r2: { loops: 1 } } } }),
      task("P-2", { status: "doing", claim: { floor: "PC-A", at: ago(3 * HOUR) }, stalled: { tool: "codex", text: "dev sin cupo hasta las 18:00", at: ago(2 * HOUR) }, times: { workedMs: HOUR, stalledMs: HOUR, stalls: 1 } }),
      task("P-3", { status: "doing", claim: { floor: "PC-B", at: ago(HOUR) }, waiting: { text: "espera una aprobación", at: ago(10 * 60_000) } }),
      task("P-4", { status: "doing", claim: { floor: "PC-B", at: ago(30 * HOUR) } }),
      task("P-5", { status: "doing", claim: { floor: "PC-C", at: ago(HOUR) }, budgetTokens: 1000, spent: { tokens: 1500, runs: {} } }),
      task("P-6", { dependsOn: ["P-2"] }),
      task("P-7", { dependsOn: ["P-1"], assignedTo: "PC-C" }),
      task("P-8", { createdAt: ago(HOUR) }),
    ],
  };
  const i = boardInsight(board, NOW);
  const f = Object.fromEntries(i.fronts.map((x) => [x.id, x]));
  assert.deepEqual(
    Object.fromEntries(i.fronts.map((x) => [x.id, [x.state, x.attention]])),
    { "P-1": ["done", false], "P-2": ["quota", true], "P-3": ["person", false], "P-4": ["doing", true], "P-5": ["cap", true], "P-6": ["blocked", false], "P-7": ["ready", true], "P-8": ["ready", false] },
  );
  // Sin cupo hace dos horas: lo que ya traía acumulado, más lo que lleva frenada ahora
  assert.deepEqual([f["P-2"].ageMs, f["P-2"].stalledMs, f["P-2"].workedMs, f["P-2"].stalls, f["P-2"].detail], [2 * HOUR, 3 * HOUR, 4 * HOUR, 1, "dev sin cupo hasta las 18:00"]);
  assert.deepEqual([f["P-3"].waitingMs, f["P-3"].detail, f["P-3"].floor], [10 * 60_000, "espera una aprobación", "PC-B"]);
  assert.ok(f["P-3"].ageMs < ATTENTION_MS.person, "diez minutos esperando todavía no es para avisar");
  assert.deepEqual([f["P-1"].rework, f["P-1"].reopened, f["P-1"].workedMs], [3, 1, 5 * HOUR]);
  assert.deepEqual(f["P-6"].waitingFor, ["P-2"]);
  // Listo desde que terminó aquello de lo que dependía (hace dos días), no desde que se creó
  assert.deepEqual([f["P-7"].ageMs, f["P-7"].floor], [2 * DAY, "PC-C"]);
  assert.equal(i.attention, 4);
  assert.deepEqual(i.fronts.slice(0, 4).map((x) => x.attention), [true, true, true, true], "primero los que piden que los miren");
  assert.equal(i.fronts.at(-1).id, "P-1", "los terminados, al final");
});

test("el avance: el ritmo de los últimos días, cuándo termina a ese ritmo y si llega a la fecha", () => {
  const tasks = [
    task("P-1", { status: "done", doneAt: ago(6 * DAY), times: { startedAt: ago(9 * DAY) } }),
    task("P-2", { status: "done", doneAt: ago(3 * DAY) }),
    task("P-3", { status: "done", doneAt: ago(1 * DAY) }),
    task("P-4", { status: "done", doneAt: ago(HOUR) }),
    task("P-5", { status: "doing", claim: { floor: "PC-A", at: ago(HOUR) } }),
    task("P-6"),
    task("P-7"),
    task("P-8"),
  ];
  // 4 terminados en 7 días: quedan 4, a ese ritmo son 7 días más
  const onTime = boardInsight({ tasks, deadline: dayPlus(10) }, NOW).progress;
  assert.deepEqual([onTime.total, onTime.done, onTime.doing, onTime.todo, onTime.perDay, onTime.daysLeft, onTime.late], [8, 4, 1, 3, 0.57, 10, false]);
  assert.equal(Math.round((Date.parse(onTime.etaAt) - NOW) / DAY), 7);
  assert.deepEqual(onTime.series.slice(-2).map((s) => s.done), [3, 4], "los terminados acumulados, día por día");
  const late = boardInsight({ tasks, deadline: dayPlus(3) }, NOW).progress;
  assert.deepEqual([late.daysLeft, late.late], [3, true]);
  // La fecha ya pasó y falta trabajo: no llega, aunque no haya ritmo que medir
  assert.equal(boardInsight({ tasks: [task("P-1")], deadline: dayPlus(-1) }, NOW).progress.late, true);
  // Sin nada terminado en esos días no hay ritmo: no se inventa una fecha
  const still = boardInsight({ tasks: [task("P-1"), task("P-2", { status: "doing", claim: { floor: "PC-A", at: ago(HOUR) } })], deadline: dayPlus(5) }, NOW).progress;
  assert.deepEqual([still.perDay, still.etaAt, still.late], [0, null, null]);
  // Un proyecto que arrancó ayer no espera una semana para tener ritmo: se mide desde que arrancó
  const young = boardInsight({ tasks: [task("P-1", { status: "done", doneAt: ago(HOUR), times: { startedAt: ago(DAY) } }), task("P-2")] }, NOW).progress;
  assert.deepEqual([young.perDay, young.deadline, young.late], [1, null, null]);
  // Todo terminado: llegó, y la fecha es la del último
  const all = boardInsight({ tasks: tasks.slice(0, 4), deadline: dayPlus(-1) }, NOW).progress;
  assert.deepEqual([all.late, all.etaAt], [false, ago(HOUR)]);
});

test("la línea de tiempo: lo más nuevo primero; un tablero de antes del registro se deduce de las fechas de sus frentes", () => {
  const tasks = [task("P-1", { status: "done", createdAt: ago(5 * DAY), claim: { floor: "PC-A", account: "ana", at: ago(4 * DAY) }, doneAt: ago(3 * DAY), doneBy: { floor: "PC-A", account: "ana" } }), task("P-2", { createdAt: ago(HOUR) })];
  const old = boardInsight({ tasks }, NOW).timeline;
  assert.deepEqual(old.map((e) => [e.kind, e.id]), [["created", "P-2"], ["finished", "P-1"], ["claimed", "P-1"], ["created", "P-1"]]);
  // Con registro: manda el registro, y de lo deducido queda solo lo anterior a su primer evento
  const log = [{ at: ago(2 * DAY), kind: "reopened", id: "P-1", title: "Frente P-1", floor: "PC-B", account: "beto" }, { at: ago(HOUR), kind: "created", id: "P-2", title: "Frente P-2", floor: "PC-A", account: "ana" }];
  const mixed = boardInsight({ tasks, log }, NOW).timeline;
  assert.deepEqual(mixed.map((e) => [e.kind, e.id]), [["created", "P-2"], ["reopened", "P-1"], ["finished", "P-1"], ["claimed", "P-1"], ["created", "P-1"]]);
});

test("choques entre frentes: los que tocaron el mismo archivo, o uno cambió lo que el otro usa; lo ya integrado no se avisa", () => {
  const work = (files, uses = []) => ({ run: "r", at: ago(HOUR), files, uses, more: false });
  const tasks = [
    task("P-1", { status: "doing", claim: { floor: "PC-A", at: ago(HOUR) }, work: work(["src/pagos/Cobro.java", "src/comun/Dinero.java", "README.md"], ["src/carrito/Total.java"]) }),
    task("P-2", { status: "doing", claim: { floor: "PC-B", at: ago(HOUR) }, work: work(["src/carrito/Total.java", "src/comun/Dinero.java"], ["src/pagos/Cobro.java"]) }),
    task("P-3", { status: "done", doneBy: { floor: "PC-C" }, doneAt: ago(HOUR), work: work(["docs/guia.md"]) }),
    task("P-4", { work: null }),
  ];
  const { clashes } = boardInsight({ tasks }, NOW);
  assert.equal(clashes.length, 1, "solo el par que se pisa");
  const c = clashes[0];
  assert.deepEqual([c.a, c.b, c.aFloor, c.bFloor, c.same, c.sameCount], ["P-1", "P-2", "PC-A", "PC-B", ["src/comun/Dinero.java"], 1]);
  // P-2 cambió Total.java y P-1 lo usa; P-1 cambió Cobro.java y P-2 lo usa. Lo que cambiaron los dos ya está en `same`
  assert.deepEqual(c.uses.map((u) => [u.file, u.changedBy, u.dependsOn]).sort(), [["src/carrito/Total.java", "P-2", "P-1"], ["src/pagos/Cobro.java", "P-1", "P-2"]]);
  assert.equal(c.usesCount, 2);
  // Ya se integraron los dos: no hay choque que avisar. Con uno solo integrado, sigue
  const both = tasks.map((t) => (t.work ? { ...t, integratedAt: ago(HOUR) } : t));
  assert.deepEqual(boardInsight({ tasks: both }, NOW).clashes, []);
  assert.equal(boardInsight({ tasks: [{ ...tasks[0], integratedAt: ago(HOUR) }, ...tasks.slice(1)] }, NOW).clashes.length, 1);
  // Muchos archivos en común: se muestran algunos y se dice cuántos son
  const many = Array.from({ length: 20 }, (_, i) => `src/f${i}.ts`);
  const big = boardInsight({ tasks: [task("P-1", { work: work(many) }), task("P-2", { work: work(many) })] }, NOW).clashes[0];
  assert.deepEqual([big.same.length, big.sameCount], [8, 20]);
});

test("eficiencia: lo que cuesta un frente terminado, cuánto se fue en repetir y cuánto usa cada herramienta en cada rol", () => {
  const tasks = [
    task("P-1", { status: "done", doneAt: ago(HOUR), spent: { tokens: 1_000_000, runs: { r1: { tokens: 1_000_000, redoTokens: 250_000, roles: { dev: { codex: { tokens: 600_000, steps: 3, redo: 1 } }, revisor: { "claude-code": { tokens: 400_000, steps: 2, redo: 1 } } } } } } }),
    task("P-2", { status: "done", doneAt: ago(HOUR), spent: { tokens: 500_000, runs: { r2: { tokens: 300_000, redoTokens: 0, roles: { dev: { cursor: { tokens: 300_000, steps: 3, redo: 0 } } } }, r3: { tokens: 200_000, roles: { dev: { codex: { tokens: 200_000, steps: 1, redo: 0 }, kiro: { tokens: 0, steps: 2, redo: 1 } } } } } } }),
    task("P-3", { status: "doing", claim: { floor: "PC-A", at: ago(HOUR) }, spent: { tokens: 100_000, runs: { r4: { tokens: 100_000, redoTokens: 50_000 } } } }),
    task("P-4", { status: "done", doneAt: ago(HOUR) }),
  ];
  const e = boardInsight({ tasks }, NOW).efficiency;
  // El promedio es de los frentes terminados que informaron consumo (P-4 se terminó a mano: no cuenta)
  assert.deepEqual([e.tokens, e.redoTokens, e.redoShare, e.doneFronts, e.perDone], [1_600_000, 300_000, 0.1875, 2, 750_000]);
  assert.deepEqual(e.fronts.map((f) => [f.id, f.redoTokens, f.redoShare]), [["P-1", 250_000, 0.25], ["P-3", 50_000, 0.5]], "primero el que más repitió");
  assert.deepEqual(e.roles.map((r) => r.role), ["dev", "revisor"]);
  assert.deepEqual(e.roles[0].tools.map((t) => [t.tool, t.tokens, t.steps, t.redo, t.perStep, t.redoShare]), [["codex", 800_000, 4, 1, 200_000, 0.25], ["cursor", 300_000, 3, 0, 100_000, 0], ["kiro", 0, 2, 1, null, 0.5]]);
  // Sin nada informado: en cero, sin romper
  assert.deepEqual(boardInsight({ tasks: [task("P-1")] }, NOW).efficiency, { tokens: 0, redoTokens: 0, redoShare: 0, doneFronts: 0, perDone: null, fronts: [], roles: [] });
});

test("el cierre: cuánto duró, cuánto se trabajó y cuánto se usó, en total, por PC y por frente", () => {
  const vacio = boardInsight({ tasks: [] }, NOW).summary;
  assert.deepEqual([vacio.finished, vacio.startedAt, vacio.elapsedMs, vacio.sessions, vacio.rows], [false, null, 0, 0, []]);
  const tasks = [
    task("P-1", { status: "done", doneAt: ago(2 * DAY), doneBy: { floor: "PC-A" }, times: { startedAt: ago(5 * DAY), workedMs: 5 * HOUR, stalledMs: HOUR, reopened: 1 }, spent: { runs: { r1: { floor: "PC-A", usd: 1.5, tokens: 1000, loops: 2, redoTokens: 200 }, r2: { floor: "PC-B", usd: 0, tokens: 500, loops: 1 } } } }),
    task("P-2", { status: "doing", claim: { floor: "PC-B", at: ago(3 * HOUR) }, times: { workedMs: HOUR, waitingMs: 30 * 60_000 }, spent: { runs: { r3: { floor: "PC-B", usd: 0, tokens: 300 } } } }),
    task("P-3"),
  ];
  const s = boardInsight({ tasks }, NOW).summary;
  assert.deepEqual([s.finished, s.endedAt, s.fronts, s.done, s.sessions, s.tokens, s.usd, s.redoTokens, s.rework, s.reopened], [false, null, 3, 1, 3, 1800, 1.5, 200, 3, 1]);
  assert.equal(s.startedAt, ago(5 * DAY));
  assert.equal(s.elapsedMs, 5 * DAY, "a medias: del comienzo hasta ahora");
  assert.deepEqual([s.workedMs, s.stalledMs, s.waitingMs], [5 * HOUR + HOUR + 3 * HOUR, HOUR, 30 * 60_000], "lo que está en curso suma hasta ahora");
  // Por PC: las sesiones y los tokens, a la que corrió cada sesión; el tiempo del frente, a la que lo tiene o lo terminó
  assert.deepEqual(s.offices, [
    { floor: "PC-A", fronts: 1, done: 1, workedMs: 5 * HOUR, sessions: 1, tokens: 1000, usd: 1.5 },
    { floor: "PC-B", fronts: 1, done: 0, workedMs: 4 * HOUR, sessions: 2, tokens: 800, usd: 0 },
  ]);
  // Por frente: solo los que alguien tomó
  assert.deepEqual(
    s.rows.map((r) => [r.id, r.floor, r.workedMs, r.haltedMs, r.sessions, r.tokens, r.rework]),
    [
      ["P-1", "PC-A", 5 * HOUR, HOUR, 2, 1500, 3],
      ["P-2", "PC-B", 4 * HOUR, 30 * 60_000, 1, 300, 0],
    ],
  );
  // Terminado: queda fijo, de cuando se tomó el primero a cuando terminó el último
  const fin = boardInsight({ tasks: [tasks[0], task("P-2", { status: "done", doneAt: ago(DAY), doneBy: { floor: "PC-B" }, times: { startedAt: ago(4 * DAY), workedMs: 2 * HOUR } })] }, NOW).summary;
  assert.deepEqual([fin.finished, fin.endedAt, fin.elapsedMs, fin.workedMs], [true, ago(DAY), 4 * DAY, 7 * HOUR]);
});
