// Pruebas de los flujos de la Oficina (docs/es/arquitectura/oficina/FLUJOS.md): "llega este evento → los robots hacen esto". Parte 1: el ciclo de
// una tarea (tomarla del pizarrón, pasarla al siguiente rol, devolverla, terminarla o trabarla) y las copias en
// paralelo. Correr con: node --test "panel/src/lib/office/test/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { applyEvent, createWorld, linkActor, lookShift, pendingLinks, setKitchen, shownStatus, sofaFront, sofaSeat, tick } from "../engine.ts";

const world = () =>
  createWorld({
    id: "r1",
    order: "Alta de clientes",
    status: "running",
    roles: [
      { id: "lider", tool: "claude-code" },
      { id: "dev", tool: "codex" },
      { id: "tester", tool: "opencode" },
      { id: "revisor", tool: "kiro" },
    ],
    tasks: {},
  });

let clock = 0;
const at = () => new Date(Date.parse("2026-11-06T10:00:00Z") + ++clock * 1000).toISOString();
const ev = (w, e) => applyEvent(w, { at: at(), ...e });
/** Avanza la animación hasta que `done()` se cumpla (o falla si no llega en `ms`). */
const until = (w, done, ms = 30000) => {
  for (let t = 0; t < ms; t += 50) {
    if (done()) return;
    tick(w, 50, () => 0.5);
  }
  assert.fail("no llegó a tiempo");
};
const settleAll = (w) => until(w, () => w.actors.every((a) => !a.path.length && !a.plan.length && a.wait <= 0));
const actor = (w, key) => w.actors.find((a) => a.key === key);

/** Una tarea creada (en «Por hacer») y ya en el pizarrón, de `role`. */
const withTask = (w, id = "TASK-1", role = "dev") => {
  ev(w, { type: "task", task: id, title: "API de alta", status: "pending", role });
  return id;
};

test("F5: saca la carpeta de la tarea del archivador, va al pizarrón, la tarjeta pasa a «En curso» recién cuando la toca, y vuelve con la carpeta", () => {
  const w = world();
  const id = withTask(w);
  ev(w, { type: "task", task: id, status: "running" });
  const dev = actor(w, "dev");
  assert.equal(dev.state, "work");
  assert.equal(w.taskInfo[id].holder, "dev");
  // Mientras camina, la tarjeta se sigue viendo en «Por hacer»
  assert.equal(shownStatus(w, id), "pending");
  // Primero saca la carpeta de la tarea del archivador; con ella va al pizarrón
  until(w, () => dev.carrying === id);
  assert.ok(w.cabinet && w.cabinet.by === "dev", "abrió un cajón del archivador");
  assert.equal(shownStatus(w, id), "pending", "todavía no tocó la tarjeta");
  assert.equal(dev.carryKind, "task");
  until(w, () => shownStatus(w, id) === "running");
  assert.ok(w.glow[id], "la tarjeta brilla al moverse");
  settleAll(w);
  assert.equal(dev.carrying, null, "dejó el cubo en su puesto");
  assert.deepEqual({ x: dev.x, y: dev.y }, w.desks[dev.desk].seat);
});

test("F5: opensoma prepara la copia (pantallas cargando) y el paso que arranca no le corta la caminata", () => {
  const w = world();
  const id = withTask(w);
  ev(w, { type: "task", task: id, status: "running" });
  ev(w, { type: "task_phase", task: id, phase: "preparando" });
  const dev = actor(w, "dev");
  assert.equal(dev.phase, "preparando");
  const plan = dev.plan.length + dev.path.length;
  ev(w, { type: "step_started", step: 1, role: "dev", tool: "codex", task: id });
  assert.equal(dev.phase, null);
  assert.ok(dev.plan.length + dev.path.length >= plan - 1, "sigue yendo al pizarrón");
  until(w, () => shownStatus(w, id) === "running");
});

test("F5: una rama con conflictos llega con el dron y las pantallas los muestran", () => {
  const w = world();
  const id = withTask(w);
  ev(w, { type: "task", task: id, status: "running" });
  ev(w, { type: "branch_integrated", task: id, ref: "origin/feature-x", conflicts: ["a.ts", "b.ts"] });
  const dev = actor(w, "dev");
  assert.equal(dev.phase, "conflicto");
  assert.equal(w.drone?.carry, "branch");
  until(w, () => w.drone === null);
  assert.match(dev.bubble.text, /2 conflicto/);
  // Sigue mostrando los conflictos hasta que termina su paso
  ev(w, { type: "step_started", step: 1, role: "dev", tool: "codex", task: id });
  assert.equal(dev.phase, "conflicto");
  ev(w, { type: "step_finished", step: 1, role: "dev", task: id, ok: true });
  assert.equal(dev.phase, null);
});

test("F7: cuando sigue otro rol en la misma tarea, el que terminó le lleva el cubo", () => {
  const w = world();
  const id = withTask(w);
  ev(w, { type: "task", task: id, status: "running" });
  ev(w, { type: "step_started", step: 1, role: "dev", tool: "codex", task: id });
  settleAll(w);
  ev(w, { type: "step_finished", step: 1, role: "dev", task: id, ok: true });
  ev(w, { type: "step_started", step: 2, role: "tester", tool: "opencode", task: id });
  const dev = actor(w, "dev");
  const tester = actor(w, "tester");
  assert.equal(w.taskInfo[id].holder, "tester");
  assert.equal(dev.carrying, id);
  assert.equal(dev.carryKind, "task");
  until(w, () => /Recibí TASK-1/.test(tester.bubble?.text ?? ""));
  assert.equal(dev.carrying, null);
  settleAll(w);
  // Sin nada más que hacer no vuelve a sentarse (parecería que trabaja): va directo a su base de carga
  assert.deepEqual({ x: dev.x, y: dev.y }, w.room.chargers[w.actors.indexOf(dev)], "fue a su base");
});

test("F8: una devolución es naranja, suma la vuelta (en el puesto y en la tarjeta) y dice por qué", () => {
  const w = world();
  const id = withTask(w);
  ev(w, { type: "task", task: id, status: "running" });
  ev(w, { type: "step_started", step: 1, role: "dev", tool: "codex", task: id });
  ev(w, { type: "step_finished", step: 1, role: "dev", task: id, ok: true });
  ev(w, { type: "step_started", step: 2, role: "revisor", tool: "kiro", task: id });
  settleAll(w);
  ev(w, { type: "step_finished", step: 2, role: "revisor", task: id, ok: true });
  ev(w, { type: "handoff", task: id, from: "revisor", to: "dev", when: "changes_requested", attempt: 1, text: "Faltan validaciones del DNI\nY otra cosa" });
  const revisor = actor(w, "revisor");
  const dev = actor(w, "dev");
  assert.equal(w.taskInfo[id].returns, 1);
  assert.equal(w.taskInfo[id].holder, "dev");
  assert.equal(revisor.carryKind, "back");
  assert.match(revisor.bubble.text, /Faltan validaciones del DNI/);
  assert.equal(w.deskNote[dev.desk].text, "Vuelta 2");
  assert.match(w.feed[0].text, /revisor le devuelve TASK-1 a dev: Faltan validaciones/);
  until(w, () => /devolución/.test(dev.bubble?.text ?? ""));
  // El dev arranca de nuevo: el cubo ya lo tiene él (no hay otro pase)
  ev(w, { type: "step_started", step: 3, role: "dev", tool: "codex", task: id });
  assert.equal(revisor.carrying, null);
});

test("F8: si devuelve la verificación (que no es un robot), lo trae el dron desde el rack", () => {
  const w = world();
  const id = withTask(w);
  ev(w, { type: "task", task: id, status: "running" });
  ev(w, { type: "step_started", step: 1, role: "dev", tool: "codex", task: id });
  settleAll(w);
  const before = w.actors.length;
  ev(w, { type: "handoff", task: id, from: "verificación", to: "dev", when: "tests_fallan", attempt: 1, text: "3 pruebas fallan" });
  assert.equal(w.actors.length, before, "no aparece un robot «verificación»");
  assert.equal(w.drone.carry, "back");
  assert.deepEqual(w.drone.from, w.room.rack);
  until(w, () => w.drone === null);
  assert.match(actor(w, "dev").bubble.text, /3 pruebas fallan/);
});

test("F14: la tarea hecha la lleva al pizarrón el último que la tuvo (la tarjeta cambia cuando llega)", () => {
  const w = world();
  const id = withTask(w);
  ev(w, { type: "task", task: id, status: "running" });
  ev(w, { type: "step_started", step: 1, role: "dev", tool: "codex", task: id });
  ev(w, { type: "step_finished", step: 1, role: "dev", task: id, ok: true });
  ev(w, { type: "step_started", step: 2, role: "tester", tool: "opencode", task: id });
  settleAll(w);
  ev(w, { type: "step_finished", step: 2, role: "tester", task: id, ok: true });
  ev(w, { type: "task", task: id, status: "done" });
  const tester = actor(w, "tester");
  assert.equal(tester.carryKind, "done");
  assert.equal(shownStatus(w, id), "running", "todavía no llegó");
  until(w, () => shownStatus(w, id) === "done");
  assert.equal(w.glow[id].color, "#4ade80");
  until(w, () => /¡TASK-1 hecha!/.test(tester.bubble?.text ?? ""));
});

test("F14: con una tarjeta en «Hechas», Vos ya no va al pizarrón; a una «Trabada» sí: la lee un ratito (globito «cargando»)", () => {
  const w = world();
  const id = withTask(w);
  ev(w, { type: "task", task: id, status: "running" });
  ev(w, { type: "step_started", step: 1, role: "dev", tool: "codex", task: id });
  settleAll(w);
  ev(w, { type: "step_finished", step: 1, role: "dev", task: id, ok: true });
  ev(w, { type: "task", task: id, status: "done" });
  until(w, () => shownStatus(w, id) === "done");
  // Hecha: la tarjeta llega y brilla, pero Vos no cruza la oficina por cada tarea
  let read = false;
  for (let t = 0; t < 15000; t += 50) {
    tick(w, 50, () => 0.5);
    read ||= Boolean(w.boss.reading) || w.boss.plan.some((p) => p.kind === "read");
  }
  assert.equal(read, false, "no fue a leerla");

  // Trabada: a esa sí la viene a leer
  const id2 = "TASK-2";
  ev(w, { type: "task", task: id2, title: "Otra", status: "pending", role: "dev" });
  settleAll(w);
  ev(w, { type: "task", task: id2, status: "blocked", reason: "no compila" });
  until(w, () => w.boss.reading?.task === id2);
  assert.equal(w.boss.reading.status, "blocked");
  assert.ok(Math.abs(w.boss.y - w.room.board.y) < 1, "frente al pizarrón");
  until(w, () => !w.boss.busy);
  assert.equal(w.boss.reading, null);
  assert.ok(w.boss.inside, "y sigue adentro");
});

test("F14: trabada → la tarjeta en rojo y quien la tenía con su «!» diciendo por qué; salteada → gris", () => {
  const w = world();
  const id = withTask(w);
  ev(w, { type: "task", task: id, status: "running" });
  ev(w, { type: "step_started", step: 1, role: "dev", tool: "codex", task: id });
  ev(w, { type: "step_finished", step: 1, role: "dev", task: id, ok: true });
  ev(w, { type: "task", task: id, status: "blocked", reason: "Se llegó al tope de vueltas\ndetalle" });
  const dev = actor(w, "dev");
  assert.equal(shownStatus(w, id), "blocked");
  assert.equal(dev.state, "blocked");
  // (El globito es corto; el motivo entero queda en el Diario)
  assert.match(dev.bubble.text, /^Trabada: Se llegó al tope/);
  // La salteás desde «Cómo seguir»: cuenta como hecha, pero marcada
  ev(w, { type: "task", task: id, status: "done", reason: "Ya no hace falta" });
  assert.equal(w.taskInfo[id].skipped, true);
  assert.match(w.feed[0].text, /se salteó/);
});

test("copias en paralelo: aparecen con destello, se desvanecen al terminar y se reusan sin agrandar la sala", () => {
  const w = world();
  withTask(w, "TASK-1");
  withTask(w, "TASK-2");
  ev(w, { type: "task", task: "TASK-1", status: "running" });
  ev(w, { type: "step_started", step: 1, role: "dev", tool: "codex", task: "TASK-1" });
  ev(w, { type: "task", task: "TASK-2", status: "running" });
  const copy = actor(w, "dev·2");
  assert.ok(copy, "el dev ocupado: aparece una copia");
  assert.notEqual(copy.spawn, null);
  const desks = w.desks.length;
  ev(w, { type: "step_started", step: 2, role: "dev", tool: "codex", task: "TASK-2" });
  settleAll(w);
  ev(w, { type: "step_finished", step: 2, role: "dev", task: "TASK-2", ok: true });
  until(w, () => copy.away);
  // Otra tarea a la vez: vuelve la misma copia (no se suma otro puesto)
  withTask(w, "TASK-3");
  ev(w, { type: "task", task: "TASK-3", status: "running" });
  assert.equal(copy.away, false);
  assert.equal(w.taskInfo["TASK-3"].holder, "dev·2");
  assert.equal(w.desks.length, desks);
});

test("aplicado de una (al abrir una sesión con historia): nada camina y las copias que terminaron no están", () => {
  const w = world();
  const evs = [
    { type: "task", task: "TASK-1", status: "pending", role: "dev" },
    { type: "task", task: "TASK-2", status: "pending", role: "dev" },
    { type: "task", task: "TASK-1", status: "running" },
    { type: "step_started", step: 1, role: "dev", tool: "codex", task: "TASK-1" },
    { type: "task", task: "TASK-2", status: "running" },
    { type: "step_started", step: 2, role: "dev", tool: "codex", task: "TASK-2" },
    { type: "step_finished", step: 2, role: "dev", task: "TASK-2", ok: true },
    { type: "handoff", task: "TASK-1", from: "verificación", to: "dev", text: "falla" },
  ];
  for (const e of evs) applyEvent(w, { at: at(), ...e }, { instant: true });
  assert.ok(w.actors.every((a) => !a.path.length && !a.plan.length));
  assert.equal(w.drone, null);
  assert.deepEqual(w.held, {});
  assert.equal(actor(w, "dev·2").away, true);
  assert.equal(w.taskInfo["TASK-1"].returns, 1, "las vueltas se cuentan igual");
});

test("Rato libre: sin nada para él, Vos pasa el rato en la cocina, de un lugar a otro, y no sale de la oficina aunque entreguen una tarea", () => {
  const w = world();
  // (su rato libre es en la cocina)
  setKitchen(w, true);
  const id = withTask(w);
  ev(w, { type: "task", task: id, status: "running" });
  ev(w, { type: "step_started", step: 1, role: "dev", tool: "codex", task: id });
  // (con un azar que siempre dice «sí»: lo primero es un café)
  const go = (done, ms = 120000) => {
    for (let t = 0; t < ms; t += 50) {
      if (done()) return;
      tick(w, 50, () => 0);
    }
    assert.fail("no llegó a tiempo");
  };
  go(() => w.boss.inside);
  assert.ok(w.t < 5000, "entra apenas empieza: ya no espera afuera");
  go(() => w.boss.lounge?.seated);
  assert.ok(w.boss.cup, "se hizo un café");
  const seat = sofaSeat(w);
  assert.ok(Math.abs(w.boss.x - seat.x) < 0.01 && Math.abs(w.boss.y - seat.y) < 0.01, "en su lugar de la cocina");

  // Un agente entrega la tarea: Vos sigue con lo suyo (no va al pizarrón)
  settleAll(w);
  ev(w, { type: "step_finished", step: 1, role: "dev", task: id, ok: true });
  ev(w, { type: "task", task: id, status: "done" });
  // Pasan varios minutos: cambia de lugar varias veces y nunca sale
  const spots = new Set();
  let left = false;
  let read = false;
  for (let t = 0; t < 300000; t += 50) {
    tick(w, 50, () => (t % 7) / 7);
    if (w.boss.lounge?.spot !== undefined) spots.add(w.boss.lounge.spot);
    left ||= !w.boss.inside;
    read ||= Boolean(w.boss.reading);
  }
  assert.equal(left, false, "no salió de la oficina");
  assert.equal(read, false, "ni fue al pizarrón por la tarea hecha");
  assert.ok(spots.size >= 3, `anduvo por varios lugares de la cocina (${spots.size})`);
});

test("Café: si lo necesitan (una aprobación), entra a esperar, no a tomar café", () => {
  const w = world();
  ev(w, { type: "gate", key: "plan", message: "Revisá el plan" });
  for (let t = 0; t < 120000; t += 50) tick(w, 50, () => 0);
  assert.ok(w.boss.inside, "entra porque lo necesitan");
  assert.equal(w.boss.lounge ?? null, null, "pero no a tomar café");
});

test("copias en paralelo: la consulta sale del puesto de la copia que tiene la tarea, y la tarea sigue con ella", () => {
  const w = world();
  withTask(w, "TASK-1");
  withTask(w, "TASK-2");
  ev(w, { type: "task", task: "TASK-1", status: "running" });
  ev(w, { type: "step_started", step: 1, role: "dev", tool: "codex", task: "TASK-1" });
  ev(w, { type: "task", task: "TASK-2", status: "running" });
  ev(w, { type: "step_started", step: 2, role: "dev", tool: "codex", task: "TASK-2" });
  const copy = actor(w, "dev·2");
  settleAll(w);
  // La copia (TASK-2) le consulta al líder: su paso termina y espera la respuesta en SU puesto
  ev(w, { type: "step_finished", step: 2, role: "dev", task: "TASK-2", ok: true, outcome: "pregunta" });
  ev(w, { type: "question", from: "dev", to: "lider", task: "TASK-2", text: "¿Qué nombre lleva?" });
  const link = pendingLinks(w).find((l) => l.kind === "question");
  assert.deepEqual([link.fromKey, link.toKey], ["dev·2", "lider"], "la consulta es de la copia, no del primer dev");
  assert.equal(linkActor(w, link, "from").desk, copy.desk);
  for (let t = 0; t < 6000; t += 50) tick(w, 50, () => 0.5);
  assert.equal(copy.away, false, "espera la respuesta: no se desvanece");
  // Le contestan y sigue con la tarea: la retoma la misma copia, en su puesto (antes la tomaba el primer dev libre)
  ev(w, { type: "answer", from: "lider", to: "dev", task: "TASK-2", text: "clientes" });
  ev(w, { type: "step_finished", step: 1, role: "dev", task: "TASK-1", ok: true });
  ev(w, { type: "step_started", step: 3, role: "dev", tool: "codex", task: "TASK-2" });
  assert.equal(w.actors.find((a) => a.step === 3).key, "dev·2");
  // Una devolución de esa tarea también le llega a ella
  ev(w, { type: "step_finished", step: 3, role: "dev", task: "TASK-2", ok: true });
  ev(w, { type: "handoff", from: "revisor", to: "dev", task: "TASK-2", text: "falta un caso" });
  assert.equal(pendingLinks(w).find((l) => l.kind === "return").toKey, "dev·2");
});

test("copias en paralelo: al abrir una sesión con historia, la devolución queda en el puesto del robot que corrige (pasó: el hilo iba a un puesto y el robot estaba en otro)", () => {
  // Dos dev y dos tester en paralelo; el tester·2 devuelve TASK-2, que es de la copia dev·2
  const history = [
    { type: "step_started", step: 1, role: "dev", tool: "codex", task: "TASK-1" },
    { type: "step_started", step: 2, role: "dev", tool: "codex", task: "TASK-2" },
    { type: "step_finished", step: 1, role: "dev", task: "TASK-1", ok: true },
    { type: "step_finished", step: 2, role: "dev", task: "TASK-2", ok: true },
    { type: "step_started", step: 3, role: "tester", tool: "opencode", task: "TASK-1" },
    { type: "step_started", step: 4, role: "tester", tool: "opencode", task: "TASK-2" },
    { type: "step_finished", step: 4, role: "tester", task: "TASK-2", ok: true },
    { type: "handoff", from: "tester", to: "dev", task: "TASK-2", text: "falla una prueba" },
  ];
  const w = world();
  withTask(w, "TASK-1");
  withTask(w, "TASK-2");
  // Sin animar, como al abrir el juego con la sesión ya empezada: las copias se desvanecen al terminar su paso
  for (const e of history) applyEvent(w, { at: at(), ...e }, { instant: true });
  const link = pendingLinks(w).find((l) => l.kind === "return");
  assert.deepEqual([link.fromKey, link.toKey], ["tester·2", "dev·2"], "es de las copias que trabajaron esa tarea, aunque ya no estén");
  // Y si la corrige otro robot del rol (la copia quedó con otra tarea), el hilo se va con él
  ev(w, { type: "step_started", step: 5, role: "dev", tool: "codex", task: "TASK-3" });
  assert.equal(actor(w, "dev·2").step, null, "TASK-3 la toma el primero, que estaba libre");
  actor(w, "dev·2").state = "work";
  actor(w, "dev·2").task = "TASK-9";
  w.taskInfo["TASK-2"].holder = null;
  ev(w, { type: "step_started", step: 6, role: "dev", tool: "codex", task: "TASK-2" });
  const fixer = w.actors.find((a) => a.step === 6);
  assert.equal(link.toKey, fixer.key, "el hilo llega al puesto de quien corrige");
  assert.equal(linkActor(w, link, "to").desk, fixer.desk);
});

test("le cambiás la herramienta a un agente: va al ascensor y vuelve con otro aspecto; con la del principio, vuelve a ser el de antes", () => {
  const w = world();
  ev(w, { type: "step_started", step: 1, role: "dev", tool: "codex" });
  ev(w, { type: "step_finished", step: 1, role: "dev", ok: true });
  settleAll(w);
  const dev = actor(w, "dev");
  assert.equal(lookShift(w, "dev"), 0);
  ev(w, { type: "role_changed", role: "dev", tool: "claude-code", model: null });
  assert.equal(dev.tool, "claude-code");
  assert.ok(dev.plan.some((p) => p.kind === "beam") || dev.path.length, "sale hacia el ascensor");
  assert.equal(lookShift(w, "dev"), 0, "hasta que no entra al ascensor sigue siendo el mismo");
  settleAll(w);
  assert.ok(lookShift(w, "dev") > 0, "volvió otro: otro modelo y otro color");
  assert.equal(lookShift(w, "lider"), 0, "los demás no cambian");
  // Volver a la del principio lo deja como era
  ev(w, { type: "role_changed", role: "dev", tool: "codex", model: null });
  settleAll(w);
  assert.equal(lookShift(w, "dev"), 0);
  // Al armar lo que ya pasó (sin animar) el cambio queda hecho de una
  const w2 = world();
  applyEvent(w2, { at: at(), type: "step_started", step: 1, role: "dev", tool: "codex" }, { instant: true });
  applyEvent(w2, { at: at(), type: "role_changed", role: "dev", tool: "cursor", model: null }, { instant: true });
  assert.ok(lookShift(w2, "dev") > 0);
});

test("F22: un pedido a otra oficina — Vos se lleva el pedido, el puesto dice que espera y de dónde llegó", () => {
  const w = world();
  withTask(w, "TASK-1");
  ev(w, { type: "task", task: "TASK-1", status: "running" });
  ev(w, { type: "step_started", step: 1, role: "dev", tool: "codex", task: "TASK-1" });
  settleAll(w);
  const dev = actor(w, "dev");
  ev(w, { type: "office_request", request: "R-1", to: "PC-B", role: "dev", task: "TASK-1", text: "El catálogo de estados" });
  assert.match(w.deskNote[dev.desk].text, /PC-B/);
  assert.ok(w.boss.plan.some((p) => p.kind === "pick" && p.carry === "note"), "Vos va a buscar el pedido");
  ev(w, { type: "office_waiting", request: "R-1", from: "PC-B", front: "P-3", role: "dev", task: "TASK-1" });
  assert.match(w.deskNote[dev.desk].text, /P-3/);
  assert.equal(w.deskNote[dev.desk].tone, "warn");
  ev(w, { type: "office_answer", request: "R-1", from: "PC-B", front: "P-3", role: "dev", task: "TASK-1", text: "docs/estados.md" });
  assert.equal(w.deskNote[dev.desk].tone, "ok");
  assert.deepEqual(w.feed.slice(0, 3).map((f) => f.tone), ["ok", "warn", "info"], "queda en el diario");
  // Al armar lo que ya pasó no camina nadie
  const w2 = world();
  applyEvent(w2, { at: at(), type: "office_request", request: "R-1", to: "PC-B", role: "dev", text: "algo" }, { instant: true });
  assert.equal(w2.boss.plan.length, 0);
});

test("la sala no cambia de escena en medio de la sesión: con copias en paralelo sigue con la disposición con la que arrancó", () => {
  // Un equipo de 11: una sala común. Con tres copias pasaría de 12 puestos, y antes ahí se rearmaba entera por zonas
  const roles = ["lider", "arq", "d1", "d2", "d3", "d4", "d5", "d6", "tester", "revisor", "pub"].map((id) => ({ id, tool: "codex" }));
  const w = createWorld({ id: "r1", order: "x", status: "running", roles, tasks: {}, stages: { plan: ["lider", "arq"], close: ["pub"], publish: [] } });
  assert.equal(w.room.zones, undefined, "arranca sin zonas");
  const before = { gx: w.room.gx, desks: w.desks.slice(0, 8).map((d) => [d.x, d.y]), board: w.room.board.x, door: w.room.door.x };
  for (let i = 1; i <= 4; i++) {
    ev(w, { type: "task", task: `TASK-${i}`, title: "t", status: "pending", role: "d1" });
    ev(w, { type: "task", task: `TASK-${i}`, status: "running" });
    ev(w, { type: "step_started", step: i, role: "d1", tool: "codex", task: `TASK-${i}` });
  }
  assert.ok(w.desks.length >= 14, `aparecieron copias (${w.desks.length} puestos)`);
  assert.equal(w.room.zones, undefined, "sigue sin zonas");
  assert.deepEqual({ gx: w.room.gx, desks: w.desks.slice(0, 8).map((d) => [d.x, d.y]), board: w.room.board.x, door: w.room.door.x }, before, "los puestos, el pizarrón y la puerta no se mueven");
  assert.equal(w.room.chargers.length, w.desks.length, "cada puesto nuevo tiene su base de carga");
  // Un equipo que ya arranca grande sigue yendo por zonas
  const big = createWorld({ id: "r2", order: "x", status: "running", roles: Array.from({ length: 14 }, (_, i) => ({ id: `r${i}`, tool: "codex" })), tasks: {}, stages: { plan: ["r0"], close: ["r13"], publish: [] } });
  assert.ok(big.room.zones?.length, "el equipo grande arranca por zonas");
  // Un mundo guardado antes (sin la disposición): al sumar un puesto se queda con la sala que tenía
  const old = createWorld({ id: "r3", order: "x", status: "running", roles, tasks: {} });
  delete old.layout;
  for (let i = 1; i <= 4; i++) {
    ev(old, { type: "task", task: `TASK-${i}`, title: "t", status: "pending", role: "d1" });
    ev(old, { type: "task", task: `TASK-${i}`, status: "running" });
    ev(old, { type: "step_started", step: i, role: "d1", tool: "codex", task: `TASK-${i}` });
  }
  assert.equal(old.room.zones, undefined);
});

test("consultas y devoluciones entre copias: mientras siguen pendientes, los dos robots están en su puesto (pasó: quedaba un puesto vacío con el hilo llegando)", () => {
  const run = (x, ms) => {
    for (let t = 0; t < ms; t += 50) tick(x, 50, () => 0.5);
  };
  const w = world();
  withTask(w, "TASK-1");
  withTask(w, "TASK-2");
  // Dos dev y dos tester en paralelo
  ev(w, { type: "step_started", step: 1, role: "dev", tool: "codex", task: "TASK-1" });
  ev(w, { type: "step_started", step: 2, role: "dev", tool: "codex", task: "TASK-2" });
  settleAll(w);
  ev(w, { type: "step_finished", step: 2, role: "dev", task: "TASK-2", ok: true });
  // La copia terminó y se desvanece
  until(w, () => actor(w, "dev·2").away);
  ev(w, { type: "step_started", step: 3, role: "tester", tool: "opencode", task: "TASK-1" });
  ev(w, { type: "step_started", step: 4, role: "tester", tool: "opencode", task: "TASK-2" });
  settleAll(w);
  ev(w, { type: "step_finished", step: 4, role: "tester", task: "TASK-2", ok: true });
  // El tester·2 le devuelve TASK-2 a quien la hizo: la copia vuelve a su puesto, y quien devolvió no se va
  ev(w, { type: "handoff", from: "tester", to: "dev", task: "TASK-2", text: "falla una prueba" });
  const link = pendingLinks(w).find((l) => l.kind === "return");
  assert.deepEqual([link.fromKey, link.toKey], ["tester·2", "dev·2"]);
  assert.equal(actor(w, "dev·2").away, false, "quien corrige volvió");
  run(w, 20000);
  assert.deepEqual([actor(w, "dev·2").away, actor(w, "tester·2").away], [false, false], "ninguno de los dos se desvanece mientras sigue pendiente");
  const seat = w.desks[actor(w, "dev·2").desk].seat;
  assert.ok(Math.hypot(actor(w, "dev·2").x - seat.x, actor(w, "dev·2").y - seat.y) < 0.3, "y está sentado en su puesto");
  // La corrige y queda resuelta: recién ahí las copias se van
  ev(w, { type: "step_started", step: 5, role: "dev", tool: "codex", task: "TASK-2" });
  assert.equal(actor(w, "dev·2").step, 5, "la corrige la misma copia");
  settleAll(w);
  ev(w, { type: "step_finished", step: 5, role: "dev", task: "TASK-2", ok: true });
  assert.equal(pendingLinks(w).filter((l) => l.done === null).length, 0);
  until(w, () => actor(w, "dev·2").away && actor(w, "tester·2").away);

  // Una consulta: la copia que pregunta y quien contesta se quedan; con la respuesta, la copia que ya no trabaja se va
  const q = world();
  withTask(q, "TASK-1");
  withTask(q, "TASK-2");
  ev(q, { type: "step_started", step: 1, role: "dev", tool: "codex", task: "TASK-1" });
  ev(q, { type: "step_started", step: 2, role: "dev", tool: "codex", task: "TASK-2" });
  settleAll(q);
  ev(q, { type: "question", from: "dev", to: "tester", task: "TASK-2", text: "¿Con qué datos lo probás?" });
  ev(q, { type: "step_finished", step: 2, role: "dev", task: "TASK-2", ok: true });
  run(q, 20000);
  assert.equal(actor(q, "dev·2").away, false, "espera la respuesta en su puesto");
  ev(q, { type: "answer", from: "tester", to: "dev", task: "TASK-2", text: "Con los de la planilla" });
  until(q, () => actor(q, "dev·2").away);

  // Al abrir una sesión con historia (sin animar) queda igual: las dos puntas en su puesto
  const h = world();
  withTask(h, "TASK-1");
  withTask(h, "TASK-2");
  for (const e of [
    { type: "step_started", step: 1, role: "dev", tool: "codex", task: "TASK-1" },
    { type: "step_started", step: 2, role: "dev", tool: "codex", task: "TASK-2" },
    { type: "step_finished", step: 2, role: "dev", task: "TASK-2", ok: true },
    { type: "step_started", step: 3, role: "tester", tool: "opencode", task: "TASK-1" },
    { type: "step_started", step: 4, role: "tester", tool: "opencode", task: "TASK-2" },
    { type: "step_finished", step: 4, role: "tester", task: "TASK-2", ok: true },
    { type: "handoff", from: "tester", to: "dev", task: "TASK-2", text: "falla una prueba" },
  ])
    applyEvent(h, { at: at(), ...e }, { instant: true });
  assert.deepEqual([actor(h, "dev·2").away, actor(h, "tester·2").away], [false, false]);
});
