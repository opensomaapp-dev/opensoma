// Pruebas de la lectura de la sesión de la Oficina (source.ts), la que comparten el panel y el celular.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

// source.ts importa el motor sin extensión: se resuelve con ts-ext.mjs
register("./ts-ext.mjs", import.meta.url);
const { startOffice, forgetOffices, liveDelay } = await import("../source.ts");
// Cada prueba arranca sin la oficina guardada de la anterior (todas usan la sesión "r1")
beforeEach(() => forgetOffices());

const run = {
  state: { id: "r1", order: "Alta de clientes", status: "running", tasks: { "TASK-1": { status: "running", title: "API", role: "dev" } }, teamSnapshot: { roles: [{ id: "dev", tool: "codex" }] } },
  events: [{ type: "step_started", step: 1, role: "dev", task: "TASK-1", at: "2026-11-06T10:00:00Z" }],
  next: 1,
};

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** Espera a que se cumpla `cond` (con la PC cargada los tiempos se estiran: no se espera un tiempo fijo). */
async function until(cond, max = 5000) {
  const end = Date.now() + max;
  while (!cond()) {
    if (Date.now() > end) throw new Error("no pasó a tiempo");
    await wait(10);
  }
}

test("en vivo: arma la oficina con lo que ya pasó y vuelve a leer desde el último evento, cada `pollMs`", async () => {
  const reads = [];
  let last = null;
  const stop = startOffice(
    { kind: "vivo", runId: "r1" },
    async (id, since) => {
      reads.push([id, since]);
      return since === 0 ? run : { ...run, events: [], next: 1 };
    },
    (u) => (last = u),
    { pollMs: 20 },
  );
  await until(() => reads.length >= 3);
  stop();
  assert.equal(last.error, null);
  assert.equal(last.world.title, "Alta de clientes");
  assert.equal(last.world.actors[0].state, "work");
  assert.deepEqual(reads[0], ["r1", 0]);
  assert.ok(reads.length >= 3, "siguió leyendo");
  assert.ok(reads.slice(1).every(([, since]) => since === 1), "solo lo nuevo");
  // Frenada, no lee más
  const n = reads.length;
  await wait(60);
  assert.equal(reads.length, n);
});

test("en vivo, lo nuevo se anima: el estado de la sesión se aplica después de sus eventos (no antes)", async () => {
  const first = {
    state: { id: "r1", order: "Alta", status: "running", tasks: { "TASK-1": { status: "pending", title: "API", role: "dev" } }, teamSnapshot: { roles: [{ id: "dev", tool: "codex" }], runLevel: ["lider"] } },
    events: [{ type: "task", task: "TASK-1", title: "API", status: "pending", role: "dev", at: "2026-11-06T10:00:00Z" }],
    next: 1,
  };
  // La segunda lectura trae el evento «pasó a En curso» y el estado ya con la tarea en curso
  const second = { ...first, state: { ...first.state, tasks: { "TASK-1": { status: "running", title: "API", role: "dev" } } }, events: [{ type: "task", task: "TASK-1", status: "running", at: "2026-11-06T10:00:05Z" }], next: 2 };
  let last = null;
  let n = 0;
  const stop = startOffice({ kind: "vivo", runId: "r1" }, async () => (n++ === 0 ? first : { ...second, events: n === 2 ? second.events : [] }), (u) => (last = u), { pollMs: 10 });
  await until(() => last?.world?.tasks["TASK-1"] === "running");
  stop();
  const w = last.world;
  assert.deepEqual(w.stages.plan, ["lider"], "quiénes planifican, del equipo de la sesión");
  assert.equal(w.tasks["TASK-1"], "running");
  const dev = w.actors.find((a) => a.key === "dev");
  // Si el estado se hubiera aplicado antes, la tarea ya estaría «En curso» y el robot no habría salido a buscarla
  assert.equal(dev.state, "work");
  assert.ok(dev.plan.length || dev.path.length || dev.carrying, "salió a buscar su tarjeta");
});

test("si no se puede leer la sesión, avisa el error (sin mundo)", async () => {
  let last = null;
  const stop = startOffice({ kind: "vivo", runId: "r1" }, async () => Promise.reject(new Error("Sin conexión a internet")), (u) => (last = u));
  await until(() => last?.error);
  stop();
  assert.equal(last.world, null);
  assert.equal(last.error, "Sin conexión a internet");
});

test("en vivo, una sesión recién lanzada (sin estado todavía) se espera en vez de dar error", async () => {
  const seen = [];
  let n = 0;
  const stop = startOffice({ kind: "vivo", runId: "r1" }, async () => (n++ < 2 ? { state: null, events: [], next: 0 } : run), (u) => seen.push(u), { pollMs: 10 });
  await until(() => seen.at(-1)?.world);
  stop();
  assert.ok(seen.some((u) => u.waiting && !u.error && !u.world), "avisa que espera");
  assert.ok(seen.every((u) => !u.error), "sin error");
  assert.equal(seen.at(-1).world.title, "Alta de clientes");
});

test("si la sesión no pudo arrancar, lo dice", async () => {
  let last = null;
  const stop = startOffice({ kind: "vivo", runId: "r1" }, async () => ({ state: null, events: [], next: 0, startFailed: "no encontré codex" }), (u) => (last = u), { pollMs: 10 });
  await until(() => last?.error);
  stop();
  assert.match(last.error, /no pudo arrancar: no encontré codex/);
});

test("en vivo, al abrir con la sesión recién lanzada se anima lo del último minuto (Vos entra con la orden)", async () => {
  const now = Date.now();
  const iso = (ago) => new Date(now - ago).toISOString();
  const fresh = {
    state: { id: "r1", order: "Alta", status: "running", tasks: {}, teamSnapshot: { roles: [{ id: "analista", tool: "codex" }], runLevel: ["analista"] } },
    events: [
      { type: "run_started", order: "Alta", at: iso(5000) },
      { type: "step_started", step: 1, role: "analista", task: null, at: iso(4000) },
    ],
    next: 2,
  };
  let last = null;
  const stop = startOffice({ kind: "vivo", runId: "r1" }, async (id, since) => (since === 0 ? fresh : { ...fresh, events: [] }), (u) => (last = u), { pollMs: 1000 });
  await until(() => last?.world?.boss.busy);
  stop();
  assert.equal(last.world.boss.busy, true, "Vos entra con la orden");
  assert.deepEqual(last.world.table.cubes, [], "la orden todavía no está en la mesa");

  // Una sesión vieja se abre como está, sin animar
  forgetOffices();
  const old = { ...fresh, events: fresh.events.map((e) => ({ ...e, at: iso(10 * 60_000) })) };
  const stop2 = startOffice({ kind: "vivo", runId: "r1" }, async (id, since) => (since === 0 ? old : { ...old, events: [] }), (u) => (last = u), { pollMs: 1000 });
  last = null;
  await until(() => last?.world);
  stop2();
  assert.equal(last.world.boss.busy, false);
  assert.deepEqual(last.world.table.cubes, ["order"]);
});

test("en vivo, una sesión que ya venía corriendo se abre al día: lo de hace más de unos segundos no se repite", async () => {
  const now = Date.now();
  const iso = (ago) => new Date(now - ago).toISOString();
  // Empezó hace 10 minutos; hace 30 s un agente arrancó un paso (ya pasó: no se anima), y nada en los últimos segundos
  const running = {
    state: { id: "r1", order: "Alta", status: "running", tasks: {}, teamSnapshot: { roles: [{ id: "analista", tool: "codex" }], runLevel: ["analista"] } },
    events: [
      { type: "run_started", order: "Alta", at: iso(10 * 60_000) },
      { type: "step_started", step: 1, role: "analista", task: null, at: iso(30_000) },
    ],
    next: 2,
  };
  let last = null;
  const stop = startOffice({ kind: "vivo", runId: "r1" }, async (id, since) => (since === 0 ? running : { ...running, events: [] }), (u) => (last = u), { pollMs: 1000 });
  await until(() => last?.world);
  stop();
  assert.equal(last.world.boss.busy, false, "Vos no vuelve a entrar con la orden");
  assert.deepEqual(last.world.table.cubes, ["order"], "la orden ya está donde quedó");
  assert.equal(last.world.actors.find((x) => x.role === "analista").state, "work", "el paso de hace 30 s ya está aplicado, sin esperar su animación");
});

test("en vivo, si se juntan eventos la cola se apura para mostrar lo de ahora (con pocos, va a su ritmo)", () => {
  assert.equal(liveDelay(300, 0), 300);
  assert.equal(liveDelay(300, 2), 300, "con uno o dos en espera se ve cada cosa");
  assert.equal(liveDelay(300, 4), 140);
  assert.equal(liveDelay(300, 9), 45, "con muchos, casi de corrido");
  assert.equal(liveDelay(30, 9), 30, "nunca más lento que lo que tocaba");
  // Una tanda de 12 eventos se pone al día en menos de un segundo y medio (con la espera fija de 300 ms eran 3,6 s)
  let total = 0;
  for (let n = 12; n > 0; n--) total += liveDelay(300, n);
  assert.ok(total < 1500, String(total));
});

test("en vivo, al salir y volver la oficina sigue como estaba (cada robot donde estaba) y lee solo lo nuevo", async () => {
  const reads = [];
  let last = null;
  const reader = async (id, since) => {
    reads.push(since);
    return since === 0 ? run : { ...run, events: [], next: 1 };
  };
  const stop = startOffice({ kind: "vivo", runId: "r1" }, reader, (u) => (last = u), { pollMs: 1000 });
  await until(() => last?.world);
  const w = last.world;
  const dev = w.actors.find((a) => a.key === "dev");
  // Se movió a otro lado mientras mirabas
  dev.x = 3.25;
  dev.y = 4.5;
  stop();

  reads.length = 0;
  last = null;
  const stop2 = startOffice({ kind: "vivo", runId: "r1" }, reader, (u) => (last = u), { pollMs: 1000 });
  await until(() => last?.world);
  stop2();
  assert.equal(last.world, w, "la misma oficina");
  assert.equal(dev.x, 3.25);
  assert.equal(dev.y, 4.5);
  assert.deepEqual(reads, [1], "solo lo que pasó después");
});

test("si la sesión guardada no es la misma (otro proyecto con el mismo id), se arma de cero", async () => {
  let last = null;
  const stop = startOffice({ kind: "vivo", runId: "r1" }, async () => run, (u) => (last = u), { pollMs: 1000 });
  await until(() => last?.world);
  const w = last.world;
  stop();
  const other = { ...run, state: { ...run.state, order: "Otra cosa" } };
  last = null;
  const stop2 = startOffice({ kind: "vivo", runId: "r1" }, async () => other, (u) => (last = u), { pollMs: 1000 });
  await until(() => last?.world);
  stop2();
  assert.notEqual(last.world, w);
  assert.equal(last.world.title, "Otra cosa");
});

test("el pizarrón tiene también las tareas del cierre (closeTaskInfo), como el tablero de la sesión", async () => {
  const withClose = { ...run, state: { ...run.state, closeTaskInfo: { "TASK-7": { id: "TASK-7", role: "devops", title: "Dockerfile", status: "pending" } } } };
  let last = null;
  const stop = startOffice({ kind: "vivo", runId: "r1" }, async () => withClose, (u) => (last = u), { pollMs: 1000 });
  await until(() => last?.world);
  stop();
  assert.equal(last.world.tasks["TASK-1"], "running");
  assert.equal(last.world.tasks["TASK-7"], "pending");
  assert.equal(last.world.taskInfo["TASK-7"].role, "devops");
  assert.equal(last.world.taskInfo["TASK-7"].title, "Dockerfile");
});
