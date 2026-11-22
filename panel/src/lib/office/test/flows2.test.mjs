// Pruebas de los flujos de la Oficina (docs/es/arquitectura/oficina/FLUJOS.md), partes 2 a 5: arranque, planificación, tareas en el pizarrón,
// preguntas, consultas, aprobación, herramientas, verificación, integración, cierre, entrega, despacho, fin,
// indicaciones y tomar el control. "Llega este evento → los robots (y Vos) hacen esto".
import { test } from "node:test";
import assert from "node:assert/strict";
import { setKitchen, acceptCall, callBusy, callSeat, closeCall, declineCall, hangUpCall, onCall, RING_IN_MS, RING_OUT_MS, ambientOf, applyEvent, cardOfActivity, meetingRoomOf, setVisit, VISIT_WAIT_MS, setCards, CARD_FX_MS, cleanerOf, codeMap, coffeeOf, COFFEE_AFTER_MS, createWorld, dockOf, portalOf, fileOfActivity, FILE_LIT_MS, settle, shownStatus, tick, TERM_MAX, toolOut } from "../engine.ts";

const world = (extra = {}) =>
  createWorld({
    id: "r1",
    order: "Alta de clientes",
    status: "running",
    roles: [
      { id: "analista", tool: "claude-code" },
      { id: "lider", tool: "claude-code" },
      { id: "dev", tool: "codex" },
      { id: "tester", tool: "opencode" },
      { id: "documentador", tool: "copilot" },
      { id: "publicador", tool: "claude-code" },
    ],
    tasks: {},
    stages: { plan: ["analista", "lider"], close: ["documentador"], publish: ["publicador"] },
    ...extra,
  });

let clock = 0;
const at = () => new Date(Date.parse("2026-11-07T10:00:00Z") + ++clock * 1000).toISOString();
const ev = (w, e) => applyEvent(w, { at: at(), ...e });
const until = (w, done, ms = 40000) => {
  for (let t = 0; t < ms; t += 50) {
    if (done()) return;
    tick(w, 50, () => 0.5);
  }
  assert.fail("no llegó a tiempo");
};
const run = (w, ms) => {
  for (let t = 0; t < ms; t += 50) tick(w, 50, () => 0.5);
};
const actor = (w, key) => w.actors.find((a) => a.key === key);
const near = (a, p, d = 0.05) => Math.abs(a.x - p.x) < d && Math.abs(a.y - p.y) < d;

test("F1: Vos entra saludando, deja la orden (con especificación y lo anterior) en la mesa y se queda adentro", () => {
  const w = world();
  ev(w, { type: "run_started", order: "Alta de clientes\nmás detalle", spec: { kind: "notion" }, continuesFrom: { id: "x" } });
  assert.equal(w.boss.busy, true);
  assert.equal(w.boss.inside, false, "todavía afuera: primero abre la puerta");
  until(w, () => w.boss.anim === 8);
  assert.ok(w.boss.inside, "entró por la puerta y saluda");
  until(w, () => w.table.cubes.length === 3);
  assert.deepEqual(w.table.cubes, ["order", "spec", "prev"]);
  assert.ok(w.table.titleUntil > w.t, "el título de la orden flota sobre la mesa");
  until(w, () => !w.boss.busy);
  run(w, 20000);
  assert.equal(w.boss.inside, true, "no se va: se queda en la oficina");
  assert.equal(w.boss.doorOpen, false, "con la puerta cerrada");
  // Las revisiones de PRs también van a la mesa
  ev(w, { type: "pr_review_loaded", prs: [2] });
  assert.ok(w.table.cubes.includes("prs"));
});

test("Vos entra por su puerta una sola vez: la abre, cruza el marco, la cierra y ya no sale", () => {
  const w = world();
  const doorway = { x: w.room.door.x, y: 0.35 };
  assert.ok(!w.boss.inside && !w.boss.doorOpen, "al empezar: afuera, puerta cerrada");
  ev(w, { type: "run_started", order: "Alta de clientes" });
  run(w, 100);
  assert.ok(w.boss.doorOpen && !w.boss.inside, "primero se abre la puerta, todavía no se lo ve");
  until(w, () => w.boss.inside);
  assert.ok(near(w.boss, doorway, 0.3), "aparece en el marco de la puerta, no en el medio de la sala");
  until(w, () => !w.boss.doorOpen);
  // De ahí en más está siempre adentro, haga lo que haga, y la puerta no se vuelve a abrir
  let left = false;
  let opened = false;
  for (let t = 0; t < 240000; t += 50) {
    tick(w, 50, () => (t % 5) / 5);
    left ||= !w.boss.inside;
    opened ||= w.boss.doorOpen;
  }
  assert.equal(left, false, "no salió");
  assert.equal(opened, false, "la puerta no se volvió a abrir");
});

test("Con una consulta, Vos espera en su lugar; al responderla sigue adentro (ya no se va)", () => {
  const w = world();
  ev(w, { type: "step_started", step: 1, role: "dev", tool: "codex", task: null });
  w.questions = 1;
  until(w, () => w.boss.inside);
  run(w, 8000);
  assert.ok(w.boss.inside, "espera adentro");
  w.questions = 0;
  run(w, 30000);
  assert.ok(w.boss.inside, "respondida la consulta, sigue en la oficina");
});

test("F2: quien planifica trabaja en su computadora (la mesa es solo de Vos)", () => {
  const w = world();
  ev(w, { type: "step_started", step: 1, role: "analista", tool: "claude-code", task: null });
  const a = actor(w, "analista");
  assert.equal(a.meeting, null, "no va a la mesa");
  until(w, () => near(a, w.desks[a.desk].seat));
  assert.equal(a.state, "work");
});

test("F2: «nada pendiente» → globito en quien armó las tareas", () => {
  const w = world();
  ev(w, { type: "step_started", step: 1, role: "lider", tool: "claude-code", task: null });
  ev(w, { type: "run_status", status: "running", reason: "lider dijo «nada pendiente», pero el trabajo lo hizo esta sesión" });
  assert.match(actor(w, "lider").bubble.text, /revise/);
});

test("F3: quien arma las tareas trabaja en su puesto y las tarjetas aparecen solas en el pizarrón", () => {
  const w = world();
  ev(w, { type: "step_started", step: 1, role: "lider", tool: "claude-code", task: null });
  const lider = actor(w, "lider");
  until(w, () => near(lider, w.desks[lider.desk].seat));
  for (const id of ["T-1", "T-2", "T-3"]) ev(w, { type: "task", task: id, title: id, status: "pending", role: "dev" });
  for (const id of ["T-1", "T-2", "T-3"]) assert.equal(shownStatus(w, id), "pending", "aparece de una");
  until(w, () => !lider.path.length && !lider.plan.length);
  assert.equal(lider.state, "work", "trabaja en su computadora");
});

test("F9: quien pregunta se queda en su puesto hasta que le contestan (la pregunta va por el tubo; nadie va a la mesa)", () => {
  const w = world();
  ev(w, { type: "step_started", step: 1, role: "dev", tool: "codex", task: "T-1" });
  const dev = actor(w, "dev");
  until(w, () => !dev.path.length && !dev.plan.length);
  const home = { x: dev.x, y: dev.y };
  ev(w, { type: "question", from: "dev", to: "lider", task: "T-1", text: "¿El DNI lleva puntos?" });
  const lider = actor(w, "lider");
  assert.equal(dev.meeting, null);
  assert.equal(lider.meeting, null);
  assert.match(dev.bubble.text, /DNI/);
  assert.ok(!dev.path.length && !dev.plan.length, "no sale caminando al puesto del otro");
  assert.equal(w.tubes.at(-1).carry, "question", "la pregunta viaja por el tubo");
  until(w, () => /Dejame ver/.test(lider.bubble?.text ?? ""));
  assert.ok(near(dev, home), "sigue en su puesto");
  // Su paso termina y la respuesta todavía no llegó: no se va a cargar, la espera en su puesto
  ev(w, { type: "step_finished", step: 1, role: "dev", ok: true });
  for (let i = 0; i < 400; i++) tick(w, 50);
  assert.ok(near(dev, home, 0.3), "espera la respuesta en su puesto, sin irse a la base de carga");
  ev(w, { type: "answer", from: "lider", to: "dev", task: "T-1", text: "Sin puntos" });
  assert.match(lider.bubble.text, /Sin puntos/);
});

test("F9: un arbitraje lo decide el líder en su puesto", () => {
  const w = world();
  ev(w, { type: "question", from: "opensoma", to: "lider", task: "T-1", text: "tester y dev no se ponen de acuerdo en T-1: ¿qué hace falta?" });
  for (const k of ["lider", "dev", "tester"]) assert.equal(actor(w, k).meeting, null);
  assert.match(actor(w, "lider").bubble.text, /Decido/);
});

test("F10: la consulta va a tu puerta; tu respuesta la lleva Vos y el robot baja la mano", () => {
  const w = world();
  ev(w, { type: "person_question", id: "q1", from: "dev", task: null, text: "¿Pasaportes?" });
  const dev = actor(w, "dev");
  assert.equal(dev.asking, 1);
  assert.equal(w.questions, 1);
  assert.ok(dev.plan.length, "camina a tu puerta");
  run(w, 8000);
  ev(w, { type: "person_answer", id: "q1", to: "dev", text: "Sí" });
  assert.equal(dev.asking, 0);
  assert.equal(w.boss.busy, true);
  until(w, () => w.boss.carrying === "answer");
  until(w, () => /Gracias/.test(dev.bubble?.text ?? ""));
  assert.equal(w.boss.carrying, null);
});

test("F16: te espera en la sala de reuniones con el paquete; aprobás (pulgar) o pedís cambios (vuelve con el cubo naranja)", () => {
  const w = world();
  ev(w, { type: "gate", key: "final", message: "Revisá la entrega" });
  const who = w.actors.find((a) => a.state === "door");
  assert.ok(who);
  assert.equal(who.role, "publicador", "sin un rol en la clave, la espera quien entrega");
  assert.equal(who.carryKind, "package");
  until(w, () => who.room && near(who, who.room));
  // (Vos va junto a la pantalla)
  until(w, () => near(w.boss, meetingRoomOf(w).host));
  ev(w, { type: "gate_resolved", key: "final", decision: "rejected", feedback: "Falta el manual" });
  until(w, () => w.boss.anim === 6);
  assert.equal(who.carryKind, "back");
  until(w, () => near(who, w.desks[who.desk].seat) && who.carrying === null);
  ev(w, { type: "gate", key: "final", message: "Otra vez" });
  ev(w, { type: "gate_resolved", key: "final", decision: "approved" });
  until(w, () => w.boss.anim === 5);
});

test("F11: cada motivo de cambio de herramienta anima la plaquita; el rescate lo trae el dron; sin cupo duerme en su base", () => {
  const w = world();
  ev(w, { type: "step_started", step: 1, role: "dev", tool: "codex", task: "T-1" });
  const dev = actor(w, "dev");
  ev(w, { type: "tool_limit", tool: "codex", role: "dev", task: "T-1", next: "claude-code" });
  assert.equal(dev.toolFx.kind, "limite");
  // (El globito es corto; el texto entero queda en el Diario)
  assert.match(dev.bubble.text, /^Sin cupo en codex: sigo con/);
  assert.match(w.feed[0].text, /Sin cupo en codex: sigo con claude-code/);
  ev(w, { type: "tool_no_session", tool: "codex", role: "dev", task: "T-1", next: "cursor" });
  assert.equal(dev.toolFx.kind, "sesion");
  ev(w, { type: "tool_rescue", role: "dev", task: "T-1", next: "kiro" });
  assert.equal(dev.toolFx.kind, "rescate");
  assert.equal(w.drone.carry, "chip");
  ev(w, { type: "escalated", role: "dev", task: "T-1", from: "codex", to: "claude-code" });
  assert.equal(dev.toolFx.kind, "escalar");
  ev(w, { type: "role_changed", role: "dev", tool: "cursor", model: "gpt-5" });
  assert.equal(dev.toolFx.kind, "vos");
  assert.equal(dev.tool, "cursor");
  ev(w, { type: "waiting_limit", role: "dev", task: "T-1", until: "2026-11-07T15:30:00Z" });
  assert.equal(dev.state, "sleep");
  assert.equal(dev.sleepUntil, "2026-11-07T15:30:00Z");
  until(w, () => near(dev, dev.meeting));
  assert.ok(w.room.chargers.some((c) => near(dev, c)), "duerme en su base de carga");
  ev(w, { type: "step_started", step: 2, role: "dev", tool: "claude-code", task: "T-1" });
  assert.equal(dev.sleepUntil, null);
  assert.equal(dev.meeting, null);
});

test("F6: los globitos de actividad, uno cada tanto y sin repetir", () => {
  const w = world();
  ev(w, { type: "step_started", step: 1, role: "dev", tool: "codex", task: "T-1" });
  const dev = actor(w, "dev");
  run(w, 9000);
  ev(w, { type: "activity", step: 1, role: "dev", task: "T-1", text: "Lee alta.ts" });
  assert.equal(dev.bubble.text, "Lee alta.ts");
  ev(w, { type: "activity", step: 1, role: "dev", task: "T-1", text: "Edita alta.ts" });
  assert.equal(dev.bubble.text, "Lee alta.ts", "muy seguido: no cambia el globito");
  assert.equal(dev.last, "Edita alta.ts", "pero sí lo último que hizo");
});

test("F12: lleva el cubo al rack mientras se verifica; la verificación final: el dron da una vuelta", () => {
  const w = world();
  ev(w, { type: "task", task: "T-1", status: "pending", role: "dev" });
  ev(w, { type: "step_started", step: 1, role: "dev", tool: "codex", task: "T-1" });
  ev(w, { type: "step_finished", step: 1, role: "dev", task: "T-1", ok: true });
  run(w, 3000);
  ev(w, { type: "verify_started", task: "T-1", command: "npm test" });
  const dev = actor(w, "dev");
  assert.ok(dev.meeting, "va al rack");
  until(w, () => near(dev, dev.meeting));
  ev(w, { type: "verify", task: "T-1", ok: true });
  assert.equal(w.taskInfo["T-1"].verified, true);
  assert.equal(dev.meeting, null);
  // Pasó: deja el cubo en el rack y, sin otra cosa que hacer, se va a su base de carga (no a sentarse)
  until(w, () => near(dev, w.room.chargers[w.actors.indexOf(dev)]));
  assert.equal(dev.carrying, null);
  ev(w, { type: "verify_started", task: null, command: "npm test" });
  assert.notEqual(w.lap, null);
  ev(w, { type: "verify", task: null, ok: true });
  assert.equal(w.lap, null);
});

test("F13: al integrar, el cubo va al rack; si se juntaron las dos versiones, lo dice", () => {
  const w = world();
  ev(w, { type: "task", task: "T-1", status: "pending", role: "dev" });
  ev(w, { type: "step_started", step: 1, role: "dev", tool: "codex", task: "T-1" });
  ev(w, { type: "step_finished", step: 1, role: "dev", task: "T-1", ok: true });
  run(w, 3000);
  ev(w, { type: "task_phase", task: "T-1", phase: "integrando" });
  const dev = actor(w, "dev");
  assert.ok(dev.meeting);
  ev(w, { type: "merge_combined", task: "T-1", role: "dev", files: ["README.md"] });
  assert.match(dev.bubble.text, /dos versiones/);
  // Hecha: del rack al pizarrón
  ev(w, { type: "task", task: "T-1", status: "done" });
  assert.equal(dev.meeting, null);
  until(w, () => shownStatus(w, "T-1") === "done");
});

test("F15: quien cierra recorre los puestos juntando los cubos; su tarjeta de cierre pasa a «Hechas»", () => {
  const w = world();
  ev(w, { type: "task", task: "T-1", status: "pending", role: "dev" });
  ev(w, { type: "step_started", step: 1, role: "dev", tool: "codex", task: "T-1" });
  ev(w, { type: "step_finished", step: 1, role: "dev", task: "T-1", ok: true });
  run(w, 4000);
  ev(w, { type: "close_task", role: "documentador", task: "T-9", created: true });
  assert.equal(w.tasks["T-9"], "running");
  assert.equal(w.boardNote.text, "Cierre");
  ev(w, { type: "step_started", step: 2, role: "documentador", tool: "copilot", task: null });
  const doc = actor(w, "documentador");
  assert.ok(doc.plan.some((p) => p.kind === "collect"), "pasa a juntar");
  until(w, () => /Te paso lo mío/.test(actor(w, "dev").bubble?.text ?? ""));
  ev(w, { type: "close_task_done", role: "documentador", task: "T-9" });
  assert.equal(w.tasks["T-9"], "done");
});

test("F17: la entrega sale por la ventana; si no aplica lo dice; si vuelve con cambios, entra por la ventana", () => {
  const w = world();
  ev(w, { type: "deliverable", role: "publicador", value: "https://github.com/x/y/pull/42" });
  const pub = actor(w, "publicador");
  assert.match(w.delivered.text, /pull\/42/);
  until(w, () => w.flight?.out === true);
  until(w, () => w.delivered.until !== Number.POSITIVE_INFINITY, 20000);
  ev(w, { type: "delivery_skipped", role: "publicador", reason: "El proyecto no usa git" });
  assert.match(pub.bubble.text, /no aplica/);
  ev(w, { type: "handoff", task: null, from: "publicador", to: "dev", when: "changes_requested", text: "Faltan pruebas" });
  assert.equal(w.flight.out, false);
  assert.equal(w.drone.carry, "back");
});

test("F4: el dron escanea el pedido en el pizarrón y aparece la ruta", () => {
  const w = world();
  ev(w, { type: "dispatch_started", task: "T-7" });
  assert.equal(w.drone.carry, null);
  assert.match(w.boardNote.text, /T-7/);
  ev(w, { type: "dispatch", task: "T-7", route: ["dev", "tester"], added: ["revisor"], reason: "cambio chico" });
  assert.equal(w.boardNote.text, "T-7: dev → tester (+revisor)");
});

test("F18: el informe a la mesa; terminó bien → Vos festeja; se trabó → el «!» en quien la frenó; retomada → luces", () => {
  const w = world();
  ev(w, { type: "report", path: "ENTREGA.md" });
  assert.equal(w.table.report, true);
  ev(w, { type: "run_status", status: "done" });
  until(w, () => w.boss.anim === 7);
  const v = world();
  ev(v, { type: "step_started", step: 1, role: "dev", tool: "codex", task: "T-1" });
  ev(v, { type: "step_finished", step: 1, role: "dev", task: "T-1", ok: false });
  ev(v, { type: "run_status", status: "failed", reason: "Falló la herramienta" });
  assert.equal(actor(v, "dev").state, "blocked");
  run(v, 2000);
  ev(v, { type: "run_status", status: "running", reason: "retomada" });
  assert.equal(v.entrance, v.t);
});

test("F20: tu indicación: Vos le deja una nota y el robot la lee", () => {
  const w = world();
  ev(w, { type: "guidance", to: "dev, tester", text: "Usá la librería de fechas del proyecto\nmás" });
  assert.equal(w.boss.busy, true);
  until(w, () => /Nota: Usá la librería/.test(actor(w, "dev").bubble?.text ?? ""));
});

test("F21: tomás el control: Vos va al puesto y el robot se corre; al devolverlo, vuelve el robot", () => {
  const w = world();
  ev(w, { type: "step_started", step: 1, role: "dev", tool: "codex", task: "T-1" });
  const dev = actor(w, "dev");
  run(w, 3000);
  ev(w, { type: "step_handoff", step: 1, role: "dev", task: "T-1" });
  assert.equal(dev.aside, true);
  assert.equal(w.boss.at, "dev");
  until(w, () => near(w.boss, w.desks[dev.desk].seat));
  ev(w, { type: "step_returned", step: 1, role: "dev", task: "T-1" });
  until(w, () => !w.boss.busy);
  assert.equal(dev.aside, false);
  until(w, () => near(dev, w.desks[dev.desk].seat));
});

test("de una (al abrir en vivo): la mesa con la orden, nadie caminando, Vos en el puesto si tenías el control", () => {
  const w = world();
  const evs = [
    { type: "run_started", order: "Alta" },
    { type: "step_started", step: 1, role: "lider", tool: "claude-code", task: null },
    { type: "question", from: "lider", to: "analista", text: "?" },
    { type: "step_started", step: 2, role: "dev", tool: "codex", task: "T-1" },
    { type: "step_handoff", step: 2, role: "dev", task: "T-1" },
  ];
  for (const e of evs) applyEvent(w, { at: at(), ...e }, { instant: true });
  settle(w);
  assert.deepEqual(w.table.cubes, ["order"]);
  assert.ok(w.actors.every((a) => !a.path.length && !a.plan.length));
  assert.equal(actor(w, "lider").meeting, null, "planifica en su puesto");
  assert.equal(actor(w, "analista").meeting, null, "las preguntas de antes no dejan a nadie en la mesa");
  assert.equal(w.boss.busy, true);
  assert.ok(near(w.boss, w.desks[actor(w, "dev").desk].seat));
});

test("FR: con la sesión detenida todos se quedan quietos donde están (no se van a cargar); al retomar siguen desde ahí", () => {
  const w = world();
  ev(w, { type: "step_started", step: 1, role: "dev", tool: "codex", task: null });
  const dev = actor(w, "dev");
  until(w, () => near(dev, w.desks[dev.desk].seat));
  ev(w, { type: "step_finished", step: 1, role: "dev", task: null, ok: false, cut: true });
  ev(w, { type: "run_status", status: "stopped" });
  run(w, 20000);
  assert.ok(near(dev, w.desks[dev.desk].seat), "sigue en su puesto");
  assert.equal(dev.path.length + dev.plan.length, 0, "no camina");
  // Retomada: vuelve a trabajar ahí mismo
  ev(w, { type: "run_status", status: "running" });
  ev(w, { type: "step_started", step: 2, role: "dev", tool: "codex", task: null });
  assert.ok(near(dev, w.desks[dev.desk].seat));
  assert.equal(dev.state, "work");
});

test("Terminal de cada robot: guarda sus acciones y pasos (también lo de antes de abrir la Oficina), con un tope", () => {
  const w = world();
  applyEvent(w, { type: "step_started", step: 1, role: "dev", tool: "codex", task: "T-1", at: "2026-11-07T10:00:00Z" }, { instant: true });
  applyEvent(w, { type: "activity", step: 1, role: "dev", task: "T-1", kind: "tool", text: "Lee src/a.ts", at: "2026-11-07T10:00:01Z" }, { instant: true });
  ev(w, { type: "activity", step: 1, role: "dev", task: "T-1", kind: "text", text: "Voy a sumar la validación" });
  ev(w, { type: "step_finished", step: 1, role: "dev", task: "T-1", ok: true });
  const term = actor(w, "dev").term;
  assert.deepEqual(
    term.map((l) => l.kind),
    ["start", "tool", "text", "ok"],
  );
  assert.equal(term[0].text, "T-1 · codex");
  assert.equal(term[1].text, "Lee src/a.ts", "lo que pasó antes de abrir (sin animar) también queda");
  for (let i = 0; i < 100; i++) ev(w, { type: "activity", step: 2, role: "dev", task: "T-1", kind: "tool", text: `acción ${i}` });
  assert.equal(actor(w, "dev").term.length, TERM_MAX);
  assert.equal(actor(w, "dev").term.at(-1).text, "acción 99");
});

test("luz de ambiente: el color dice cómo va la sesión, de lo más urgente a lo menos", () => {
  const w = world();
  assert.equal(ambientOf(w).mood, "calm");
  w.actors[0].state = "work";
  assert.equal(ambientOf(w).mood, "work");
  w.actors[1].state = "sleep";
  assert.equal(ambientOf(w).mood, "quota");
  w.questions = 1;
  assert.equal(ambientOf(w).mood, "you");
  assert.equal(ambientOf(w).pulse, true);
  w.status = "stopped";
  assert.equal(ambientOf(w).mood, "stop");
  w.status = "failed";
  assert.equal(ambientOf(w).mood, "fail");
  w.status = "done";
  assert.equal(ambientOf(w).mood, "done");
});

test("fin de nivel: el resultado sale de la oficina y de su consumo, con estrellas", async () => {
  const { levelResult } = await import("../stats.ts");
  const w = world();
  w.tasks = { T1: "done", T2: "done", T3: "done" };
  for (const id of Object.keys(w.tasks)) w.taskInfo[id] = { title: id, role: "dev", verified: true, log: [], workers: ["dev"], returns: 0, skipped: false, holder: null };
  w.feed.push({ at: "2026-01-01T10:00:00Z", text: "a", tone: "info", role: null }, { at: "2026-01-01T10:12:00Z", text: "b", tone: "ok", role: null });
  let r = levelResult(w, null);
  assert.equal(r.done, 3);
  assert.equal(r.stars, 3);
  assert.equal(r.durationMs, 12 * 60_000);
  assert.deepEqual(r.mvp, { role: "dev", count: 3, unit: "tareas" });
  assert.equal(r.tokens, null);
  // Una corrección: dos estrellas; una salteada: una
  w.taskInfo.T2.returns = 1;
  assert.equal(levelResult(w, null).stars, 2);
  w.taskInfo.T3.skipped = true;
  r = levelResult(w, null);
  assert.equal(r.stars, 1);
  assert.equal(r.done, 2);
  assert.equal(r.skipped, 1);
});

test("mapa del código: saca el archivo de lo que hace cada herramienta", () => {
  assert.deepEqual(fileOfActivity("Edit C:\\proy\\src\\a.ts"), { path: "C:/proy/src/a.ts", write: true });
  assert.deepEqual(fileOfActivity("edita src/clientes/alta.ts"), { path: "src/clientes/alta.ts", write: true });
  assert.deepEqual(fileOfActivity("Read /home/x/docs/guia.md"), { path: "/home/x/docs/guia.md", write: false });
  assert.deepEqual(fileOfActivity("Lee README.md"), { path: "README.md", write: false });
  assert.equal(fileOfActivity("$ npm test"), null);
  assert.equal(fileOfActivity("mcp.board_list"), null);
  assert.equal(fileOfActivity("WebFetch https://example.com/app.js"), null);
  assert.equal(fileOfActivity("Lee la norma de pasaportes"), null);
});

test("mapa del código: se ilumina lo que se toca y dos que cambian el mismo archivo son un conflicto", () => {
  const w = world();
  const act = (role, text, opts) => applyEvent(w, { type: "activity", role, step: 1, task: null, kind: "tool", text }, opts);
  // Lo de antes de abrir la oficina: está, pero apagado
  act("dev", "Lee C:\\proy\\src\\viejo.ts", { instant: true });
  act("dev", "Edit C:\\proy\\src\\a.ts");
  let map = codeMap(w);
  assert.deepEqual(map.map((b) => b.path), ["a.ts", "viejo.ts"]);
  assert.equal(map[0].lit, true);
  assert.equal(map[0].write, true);
  assert.equal(map[1].lit, false);
  assert.equal(map[0].clash, false);
  // Otro robot (otra herramienta, con ruta relativa) cambia el mismo archivo: es uno solo, y hay conflicto
  act("tester", "edita src/a.ts");
  map = codeMap(w);
  assert.deepEqual(map.map((b) => b.path), ["src/a.ts", "src/viejo.ts"]);
  assert.equal(map[0].clash, true);
  // Pasa el tiempo: se apaga
  w.t += FILE_LIT_MS + 1;
  assert.equal(codeMap(w)[0].lit, false);
});

test("panel de consumo: la reserva se vacía sin cupo y se llena cuando vuelve a trabajar", () => {
  const w = world();
  applyEvent(w, { type: "tool_limit", tool: "codex", role: "dev", task: null, until: "", message: "Sin cupo", next: "claude-code" });
  assert.ok(toolOut(w, "codex"));
  assert.equal(toolOut(w, "claude-code"), null);
  applyEvent(w, { type: "step_started", step: 9, role: "dev", tool: "codex", task: null, label: "x" });
  assert.equal(toolOut(w, "codex"), null);
  applyEvent(w, { type: "waiting_limit", role: "dev", task: null, tools: ["opencode"], until: "" });
  assert.ok(toolOut(w, "opencode"));
});

test("tubos de luz: una consulta entre roles va siempre por la cápsula del techo (quien pregunta no deja su puesto)", () => {
  const w = world();
  const dev = w.actors.find((a) => a.role === "dev");
  const lider = w.actors.find((a) => a.role === "lider");
  settle(w);
  applyEvent(w, { type: "question", from: "dev", to: "lider", task: "T-1", text: "¿Uno?" });
  assert.equal(w.tubes.length, 1);
  assert.equal(w.tubes[0].carry, "question");
  assert.equal(dev.plan.length + dev.path.length, 0, "no camina");
  // Llega: el líder avisa y el tubo se apaga después
  for (let i = 0; i < 200 && !w.tubes[0]?.arrived; i++) tick(w, 16);
  assert.match(lider.bubble.text, /Dejame ver/);
  for (let i = 0; i < 60; i++) tick(w, 16);
  assert.equal(w.tubes.length, 0);
  // Ocupado en otra tarea: por el tubo
  dev.state = "work";
  dev.task = "T-9";
  applyEvent(w, { type: "question", from: "dev", to: "lider", task: "T-1", text: "¿Tres?" });
  assert.equal(w.tubes.length, 1);
});

test("robot de limpieza: al cerrarse una tarea quedan papelitos, los barre (chispas al pizarrón) y vuelve a su base", () => {
  const w = world();
  // Antes de nada, duerme en su base y el piso está limpio
  assert.equal(cleanerOf(w).mode, "dock");
  assert.equal(w.scraps?.length ?? 0, 0);
  applyEvent(w, { type: "close_task", task: "C-1", role: "documentador" });
  applyEvent(w, { type: "close_task_done", task: "C-1", role: "documentador" });
  const n = w.scraps.length;
  assert.ok(n >= 4, "quedaron papelitos");
  // Sale de su base
  tick(w, 50);
  assert.equal(w.cleaner.mode, "go");
  // Barre: cada papelito se va como una chispa
  let sparks = 0;
  for (let i = 0; i < 1200 && w.scraps.length; i++) {
    tick(w, 50);
    sparks = Math.max(sparks, w.sparks?.length ?? 0);
  }
  assert.equal(w.scraps.length, 0, "barrió todo");
  assert.ok(sparks > 0, "salieron chispas");
  // Festeja y vuelve a dormir a su base
  for (let i = 0; i < 1200 && w.cleaner.mode !== "dock"; i++) tick(w, 50);
  assert.equal(w.cleaner.mode, "dock");
  assert.ok(Math.hypot(w.cleaner.x - dockOf(w).x, w.cleaner.y - dockOf(w).y) < 0.05);
  assert.equal(w.sparks.length, 0);
});

test("robot de limpieza: lo que pasó antes de abrir no deja papelitos, y al reacomodar el piso queda limpio", () => {
  const w = world();
  applyEvent(w, { type: "close_task", task: "C-1", role: "documentador" }, { instant: true });
  applyEvent(w, { type: "close_task_done", task: "C-1", role: "documentador" }, { instant: true });
  assert.equal(w.scraps?.length ?? 0, 0);
  applyEvent(w, { type: "close_task_done", task: "C-2", role: "documentador" });
  assert.ok(w.scraps.length > 0);
  tick(w, 500);
  settle(w);
  assert.equal(w.scraps.length, 0);
  assert.equal(cleanerOf(w).mode, "dock");
});

test("teletransportador: una copia en paralelo llega por ahí y camina a su puesto; al armar lo que ya pasó, ya está en su puesto", () => {
  const w = world();
  ev(w, { type: "step_started", step: 1, role: "dev", tool: "codex", task: "T-1" });
  ev(w, { type: "step_started", step: 2, role: "dev", tool: "codex", task: "T-2" });
  const copy = actor(w, "dev·2");
  assert.ok(near(copy, portalOf(w), 0.3), "aparece en el teletransportador");
  until(w, () => near(copy, w.desks[copy.desk].seat));
  // Sin animar (lo que ya pasó): directo en su puesto
  const w2 = world();
  applyEvent(w2, { type: "step_started", step: 1, role: "dev", tool: "codex", task: "T-1" }, { instant: true });
  applyEvent(w2, { type: "step_started", step: 2, role: "dev", tool: "codex", task: "T-2" }, { instant: true });
  const c2 = actor(w2, "dev·2");
  assert.ok(near(c2, w2.desks[c2.desk].seat));
});

test("teletransportador: con una herramienta de respaldo, el robot va, se teletransporta y vuelve con la nueva", () => {
  const w = world();
  ev(w, { type: "step_started", step: 1, role: "dev", tool: "codex", task: null });
  const dev = actor(w, "dev");
  until(w, () => !dev.path.length && !dev.plan.length);
  ev(w, { type: "tool_limit", role: "dev", tool: "codex", next: "claude-code", task: null, until: "" });
  until(w, () => dev.beam != null);
  assert.ok(near(dev, portalOf(w), 0.3), "se teletransporta en el teletransportador");
  until(w, () => /Volví con claude-code/.test(dev.bubble?.text ?? ""));
  until(w, () => near(dev, w.desks[dev.desk].seat) && !dev.plan.length && !dev.path.length);
  // Sin herramienta que siga, no va a ningún lado
  ev(w, { type: "tool_failed", role: "dev", tool: "claude-code", task: null });
  assert.equal(dev.plan.length + dev.path.length, 0);
});

test("quien te hizo una consulta se queda en la sala de reuniones hasta que le llega la respuesta (no baja por un café ni a descansar)", () => {
  const w = world();
  setKitchen(w, true);
  ev(w, { type: "step_started", step: 1, role: "dev", tool: "codex", task: null });
  ev(w, { type: "person_question", id: "q1", from: "dev", task: null, text: "¿Pasaportes?" });
  const dev = actor(w, "dev");
  until(w, () => dev.room && !dev.path.length && !dev.plan.length && near(dev, dev.room));
  // El paso termina (el agente queda sin trabajo, esperándote): pasa mucho rato y no se mueve de su silla
  ev(w, { type: "step_finished", step: 1, role: "dev", task: null, ok: true });
  let left = false;
  for (let t = 0; t < COFFEE_AFTER_MS + 180000; t += 50) {
    tick(w, 50, () => (t % 7) / 7);
    left ||= !dev.room || dev.path.length > 0 || !near(dev, dev.room);
  }
  assert.equal(left, false, "no dejó la sala");
  assert.equal(dev.coffeeAt, undefined, "ni fue por un café");
  // Llega tu respuesta: recién ahí se levanta y vuelve a lo suyo
  ev(w, { type: "person_answer", to: "dev", id: "q1", text: "Sí, con el país de emisión" });
  until(w, () => !dev.room, 60000);
});

test("un paso que empieza mientras el robot iba a descansar a su base: igual vuelve a su puesto a trabajar", () => {
  const w = world();
  const a = actor(w, "analista");
  // Sin trabajo un rato: sale hacia su base de carga
  until(w, () => a.path.length > 0 || a.plan.length > 0, 15000);
  // A mitad de camino le toca su paso
  run(w, 400);
  assert.ok(a.path.length > 0, "todavía va caminando a su base");
  ev(w, { type: "step_started", step: 1, role: "analista", tool: "kiro", task: null, label: "Planificar" });
  until(w, () => near(a, w.desks[a.desk].seat) && !a.path.length);
  assert.equal(a.state, "work");
});

test("F12: si la Oficina se pone al día en medio de la verificación, quien tiene la tarea ya está esperando en el rack", () => {
  const w = world();
  ev(w, { type: "task", task: "T-1", status: "running", role: "dev" });
  ev(w, { type: "step_started", step: 1, role: "dev", tool: "codex", task: "T-1" });
  ev(w, { type: "step_finished", step: 1, role: "dev", task: "T-1", ok: true });
  // Llega de golpe (sin animar), como al abrir la Oficina mientras corren los tests
  applyEvent(w, { at: at(), type: "verify_started", task: "T-1", command: "npm test" }, { instant: true });
  const dev = actor(w, "dev");
  assert.ok(dev.meeting, "su lugar es el rack");
  assert.ok(near(dev, dev.meeting), "ya está ahí");
  run(w, 20000);
  assert.ok(near(dev, dev.meeting), "y ahí espera mientras dura");
  ev(w, { type: "verify", task: "T-1", ok: true });
  until(w, () => near(dev, w.room.chargers[w.actors.indexOf(dev)]));
});

test("cartas: una skill o una integración en la actividad muestra su carta sobre el robot (con su nombre si se conoce el mazo)", () => {
  // Sin mazo: solo lo que se nombra sin dudas, con su id
  assert.deepEqual(cardOfActivity("Skill code-review"), { kind: "poder", id: "code-review", name: "code-review" });
  assert.deepEqual(cardOfActivity("Read D:\\proy\\.claude\\skills\\unit-tests\\SKILL.md"), { kind: "poder", id: "unit-tests", name: "unit-tests" });
  assert.deepEqual(cardOfActivity("$ cat .agents/skills/unit-tests/SKILL.md"), { kind: "poder", id: "unit-tests", name: "unit-tests" });
  assert.deepEqual(cardOfActivity("mcp__notion__search alta"), { kind: "objeto", id: "notion", name: "notion" });
  // El tablero de opensoma no es una carta; un archivo o un comando cualquiera, tampoco
  assert.equal(cardOfActivity("mcp__opensoma__board_list"), null);
  assert.equal(cardOfActivity("notion.search alta"), null);
  assert.equal(cardOfActivity("Edita src/skills.ts"), null);
  assert.equal(cardOfActivity("$ npm test"), null);
  // Con el mazo: su nombre, las formas de Codex y OpenCode, y nada de lo que el rol no tiene
  const deck = { skills: [{ id: "java--code-review", name: "Revisión de código" }], mcp: [{ id: "notion-docs", name: "Notion" }] };
  assert.deepEqual(cardOfActivity("Skill code-review", deck), { kind: "poder", id: "java--code-review", name: "Revisión de código" });
  assert.deepEqual(cardOfActivity("notion-docs.search alta", deck), { kind: "objeto", id: "notion-docs", name: "Notion" });
  assert.deepEqual(cardOfActivity("notion_docs_search alta", deck), { kind: "objeto", id: "notion-docs", name: "Notion" });
  assert.deepEqual(cardOfActivity("mcp__notion_docs__search alta", deck), { kind: "objeto", id: "notion-docs", name: "Notion" });
  assert.equal(cardOfActivity("mcp__otro__x", deck), null);

  const w = world();
  setCards(w, { dev: deck });
  ev(w, { type: "step_started", step: 1, role: "dev", tool: "codex", task: null });
  const dev = actor(w, "dev");
  ev(w, { type: "activity", step: 1, role: "dev", task: null, kind: "tool", text: "notion-docs.search alta" });
  assert.equal(dev.cardFx?.name, "Notion");
  const t0 = dev.cardFx.t;
  // La misma enseguida no vuelve a saltar; otra, sí. El texto del agente no cuenta
  run(w, 500);
  ev(w, { type: "activity", step: 1, role: "dev", task: null, kind: "tool", text: "notion-docs.fetch página" });
  assert.equal(dev.cardFx.t, t0);
  ev(w, { type: "activity", step: 1, role: "dev", task: null, kind: "text", text: "Skill code-review" });
  assert.equal(dev.cardFx.kind, "objeto");
  ev(w, { type: "activity", step: 1, role: "dev", task: null, kind: "tool", text: "Skill code-review" });
  assert.equal(dev.cardFx.name, "Revisión de código");
  assert.ok(CARD_FX_MS > 1000);
  // Lo de antes de abrir la Oficina no hace saltar cartas
  const w2 = world();
  applyEvent(w2, { type: "step_started", step: 1, role: "dev", tool: "codex", task: null }, { instant: true });
  applyEvent(w2, { type: "activity", step: 1, role: "dev", task: null, kind: "tool", text: "Skill code-review" }, { instant: true });
  assert.equal(actor(w2, "dev").cardFx ?? null, null);
});

test("la videollamada con otra oficina: suena, se ve su Vos en la pantalla de la sala, y si nadie responde en un rato se corta (sin volver a llamar por el mismo pedido)", () => {
  const w = world();
  const look = { body: "a", hair: "corto", topColor: "#112233" };
  setVisit(w, { key: "R-1", from: "PC-A", hue: 200, text: "¿Cómo vienen?", look });
  assert.deepEqual(w.visit.look, look, "vestido como lo vistieron allá");
  assert.equal(w.visit.stage, "ringing");
  assert.equal(w.visit.dir, "in");
  assert.ok(w.visit.with.length >= 1, "a la sala va quien lidera");
  until(w, () => w.visit?.stage === "seated");
  assert.match(w.visit.say.text, /Te hablo desde PC-A/);
  // Un mensaje nuevo de la charla: se ve en su globo (lo de la otra oficina, sobre la pantalla; lo tuyo, en tu Vos)
  setVisit(w, { key: "R-1", from: "PC-A", hue: 200, text: "¿Cómo vienen?", look, last: { text: "¿Y la fecha?", mine: false } });
  assert.equal(w.visit.say.text, "¿Y la fecha?");
  setVisit(w, { key: "R-1", from: "PC-A", hue: 200, text: "¿Cómo vienen?", look, last: { text: "La vemos hoy", mine: true } });
  assert.equal(w.boss.say.text, "La vemos hoy");
  // Nadie respondió: se corta, y el pedido sigue esperando
  until(w, () => w.visit?.stage === "leaving", VISIT_WAIT_MS + 20000);
  assert.match(w.visit.say.text, /Les dejo el pedido/);
  until(w, () => w.visit === null);
  assert.ok(w.actors.every((a) => !a.room), "cada uno vuelve a lo suyo");
  // El mismo pedido, todavía sin responder (la pantalla lo vuelve a poner en cada lectura): no vuelve a llamar
  setVisit(w, { key: "R-1", from: "PC-A", hue: 200, text: "¿Cómo vienen?", look });
  assert.equal(w.visit, null);
  // Una llamada que hacés vos, y se responde: se dicen la respuesta y se corta
  setVisit(w, { key: "R-2", from: "PC-B", hue: 100, text: "El contrato", dir: "out" });
  assert.equal(w.visit.dir, "out");
  assert.equal(w.visit.look, null);
  until(w, () => w.visit?.stage === "seated");
  setVisit(w, null, "Está en docs/api.md");
  assert.equal(w.visit.stage, "answered");
  assert.match(w.visit.say.text, /Acá va: Está en docs\/api.md/);
  until(w, () => w.visit === null);
  // Te piden algo mientras esperás otra respuesta: la que te piden va primero
  setVisit(w, { key: "R-3", from: "PC-B", hue: 100, text: "Otra cosa", dir: "out" });
  setVisit(w, { key: "R-4", from: "PC-A", hue: 200, text: "Urgente", dir: "in" });
  assert.equal(w.visit.key, "R-4");
  setVisit(w, { key: "R-3", from: "PC-B", hue: 100, text: "Otra cosa", dir: "out" });
  assert.equal(w.visit.key, "R-4", "no la pisa la que esperás");
});

test("llamada entrante con aviso en la pantalla: suena hasta que la persona atiende; si la deja o no hace nada, se corta y el pedido sigue esperando", () => {
  // La pantalla tiene el aviso de llamada entrante: la llamada no se atiende sola
  const w = world();
  w.callsAsk = true;
  setVisit(w, { key: "R-1", from: "PC-A", hue: 200, text: "¿Cómo vienen?" });
  assert.equal(w.visit.ask, true);
  run(w, 6000);
  assert.equal(w.visit.stage, "ringing", "sigue sonando: nadie atendió");
  assert.equal(acceptCall(w), true);
  assert.equal(w.visit.stage, "seated");
  assert.match(w.visit.say.text, /Te hablo desde PC-A/);
  assert.equal(acceptCall(w), false, "ya está atendida");
  setVisit(w, null, "Vamos bien");
  until(w, () => w.visit === null);
  // La deja para después: se corta y no vuelve a sonar por el mismo pedido
  setVisit(w, { key: "R-2", from: "PC-A", hue: 200, text: "Otra" });
  assert.equal(declineCall(w), true);
  assert.deepEqual([w.visit.stage, w.visit.unanswered], ["leaving", "declined"]);
  // …y se despide avisando: a la otra oficina se le dice que intente más tarde
  assert.match(w.boss.say.text, /Ahora no puedo atender/);
  assert.match(w.visit.say.text, /intento más tarde/);
  until(w, () => w.visit === null);
  setVisit(w, { key: "R-2", from: "PC-A", hue: 200, text: "Otra" });
  assert.equal(w.visit, null);
  // Nadie hace nada: queda como perdida
  setVisit(w, { key: "R-3", from: "PC-B", hue: 100, text: "Una más" });
  until(w, () => w.visit?.stage === "leaving", RING_IN_MS + 5000);
  assert.equal(w.visit.unanswered, "missed");
  // La que hacés vos no espera a nadie de esta pantalla: la atiende la otra oficina
  until(w, () => w.visit === null);
  setVisit(w, { key: "R-4", from: "PC-B", hue: 100, text: "El contrato", dir: "out" });
  assert.equal(Boolean(w.visit.ask), false);
  until(w, () => w.visit?.stage === "seated");
});


test("la otra oficina corta una llamada tuya: acá se avisa que intentes más tarde, se corta y no se la vuelve a llamar sola", () => {
  const w = world();
  w.callsAsk = true;
  setVisit(w, { key: "R-9", from: "QA", hue: 150, text: "¿Nos pasan los datos?", dir: "out" });
  until(w, () => w.visit?.stage === "seated");
  // Llega, en la charla del pedido, que no pudieron atender (el mensaje `busy` que deja quien corta)
  setVisit(w, { key: "R-9", from: "QA", hue: 150, text: "¿Nos pasan los datos?", dir: "out", last: { text: "Ahora no puedo atender: intentá más tarde.", mine: false, busy: true } });
  assert.deepEqual([w.visit.stage, w.visit.unanswered], ["leaving", "busy"]);
  assert.match(w.visit.say.text, /No pueden atender ahora: intentá más tarde/);
  assert.match(w.boss.say.text, /pruebo más tarde/);
  until(w, () => w.visit === null);
  assert.ok(w.actors.every((a) => !a.room), "los que estaban en la sala vuelven a lo suyo");
  // El pedido sigue abierto (la pantalla lo vuelve a poner en cada lectura): no se la vuelve a llamar
  setVisit(w, { key: "R-9", from: "QA", hue: 150, text: "¿Nos pasan los datos?", dir: "out", last: { text: "Ahora no puedo atender: intentá más tarde.", mine: false, busy: true } });
  assert.equal(w.visit, null);
  // Uno que ya estaba cortado cuando se abrió la pantalla: tampoco suena
  const w2 = world();
  setVisit(w2, { key: "R-8", from: "QA", hue: 150, text: "Otra", dir: "out", last: { text: "Ahora no puedo", mine: false, busy: true } });
  assert.equal(w2.visit ?? null, null);
  // Sin una llamada tuya en curso, no hace nada (ni corta una que te hacen a vos)
  assert.equal(callBusy(w2), false);
  setVisit(w2, { key: "R-7", from: "PC-A", hue: 200, text: "Hola" });
  assert.equal(callBusy(w2), false);
  assert.equal(w2.visit.stage, "ringing");
  // En la demo y en las repeticiones llega como evento
  const w3 = world();
  setVisit(w3, { key: "v3", from: "QA", hue: 150, text: "Datos", dir: "out" });
  applyEvent(w3, { type: "office_visit_busy", id: "v3", from: "QA", at: "2026-11-21T10:00:00Z" });
  assert.equal(w3.visit.unanswered, "busy");
});

test("quien llama corta antes de que atiendan: la llamada se corta sin despedida y no vuelve a sonar sola por ese pedido", () => {
  const w = world();
  setVisit(w, { key: "R-5", from: "Diseño", hue: 300, text: "¿Tienen el logo?", dir: "out" });
  assert.equal(w.visit.stage, "ringing");
  assert.equal(hangUpCall(w), true);
  assert.equal(w.visit.stage, "leaving");
  assert.equal(w.visit.say, null, "sin despedida: no llegaron a hablar");
  until(w, () => w.visit === null);
  assert.ok(w.actors.every((a) => !a.room), "los que iban a la sala vuelven a lo suyo");
  setVisit(w, { key: "R-5", from: "Diseño", hue: 300, text: "¿Tienen el logo?", dir: "out" });
  assert.equal(w.visit, null);
  // No corta una llamada que te hacen a vos (esa se corta con el botón del aviso), ni hace nada sin llamada
  assert.equal(hangUpCall(w), false);
  setVisit(w, { key: "R-6", from: "PC-A", hue: 200, text: "Hola" });
  assert.equal(hangUpCall(w), false);
  assert.equal(w.visit.stage, "ringing");
});

test("una llamada tuya suena hasta que la otra oficina atiende de verdad; si no atienden, se corta y el pedido sigue abierto", () => {
  const w = world();
  const call = { key: "R-10", from: "PC-B", hue: 100, text: "Quiere hablar por videollamada.", dir: "out", wait: true };
  setVisit(w, call);
  assert.equal(w.visit.wait, true);
  run(w, 10000);
  assert.equal(w.visit.stage, "ringing", "todavía no atendieron: sigue llamando");
  // Llega que atendieron (el mensaje `accepted` que deja quien aprieta Atender): recién ahí empieza
  setVisit(w, { ...call, last: { text: "Atendí la llamada.", mine: false, accepted: true } });
  assert.equal(w.visit.stage, "seated");
  assert.match(w.visit.say.text, /Te hablo desde PC-B/, "el aviso de «atendí» no va a un globo");
  // Y después la charla sigue como siempre
  setVisit(w, { ...call, last: { text: "Decime", mine: false } });
  assert.equal(w.visit.say.text, "Decime");
  setVisit(w, null, "Listo");
  until(w, () => w.visit === null);
  // Nadie atiende: se corta sola y no se vuelve a llamar por ese pedido
  const w2 = world();
  const call2 = { ...call, key: "R-11" };
  setVisit(w2, call2);
  until(w2, () => w2.visit?.stage === "leaving", RING_OUT_MS + 5000);
  assert.equal(w2.visit.unanswered, "missed");
  assert.match(w2.boss.say.text, /No atienden/);
  until(w2, () => w2.visit === null);
  setVisit(w2, call2);
  assert.equal(w2.visit, null);
  // Si al abrir la pantalla la otra oficina ya había atendido o escrito, no se queda esperando
  const w3 = world();
  setVisit(w3, { ...call, key: "R-12", last: { text: "Atendí la llamada.", mine: false, accepted: true } });
  assert.equal(Boolean(w3.visit.wait), false);
  until(w3, () => w3.visit?.stage === "seated");
  // En la demo (sin `wait`) la otra oficina atiende sola, como antes
  const w4 = world();
  setVisit(w4, { key: "D-1", from: "Diseño", hue: 300, text: "Hola", dir: "out" });
  until(w4, () => w4.visit?.stage === "seated");
});

test("atender la llamada: Vos va a sentarse a la sala y no la deja hasta que alguien corta con el botón (ni por tiempo, ni por otra cosa que hacer)", () => {
  const w = world();
  setKitchen(w, true);
  w.callsAsk = true;
  ev(w, { type: "step_started", step: 1, role: "dev", tool: "codex", task: null });
  // Vos anda por la cocina, en su rato libre
  until(w, () => w.boss.inside && w.boss.lounge);
  setVisit(w, { key: "R-20", from: "PC-A", hue: 200, text: "Quiere hablar por videollamada." });
  // Mientras suena, sigue en lo suyo: todavía no hay llamada en curso
  run(w, 3000);
  assert.equal(onCall(w), false);
  assert.ok(Math.hypot(w.boss.x - callSeat(w).x, w.boss.y - callSeat(w).y) > 1, "no fue a la sala: nadie atendió");
  // Atiende: deja la cocina y va a sentarse
  assert.equal(acceptCall(w), true);
  assert.equal(w.visit.held, true);
  assert.equal(w.boss.lounge, null);
  const seated = () => !w.boss.path.length && Math.hypot(w.boss.x - callSeat(w).x, w.boss.y - callSeat(w).y) < 0.05;
  until(w, seated);
  // Pasa mucho más que lo que duraba una llamada sin respuesta: sigue ahí, sin charla de relleno
  const said = w.visit.say?.text;
  run(w, VISIT_WAIT_MS + 60000);
  assert.equal(w.visit.stage, "seated", "no se cortó sola");
  assert.ok(seated(), "sigue sentado en la sala");
  assert.ok(!w.visit.say || w.visit.say.text === said, "nadie dijo nada que no se haya escrito");
  // Algo que lo sacaría de la sala (una tarea trabada, que antes iba a leer al pizarrón): queda para después
  ev(w, { type: "task", task: "TASK-9", title: "Otra", status: "pending", role: "dev" });
  ev(w, { type: "task", task: "TASK-9", status: "blocked", reason: "no compila" });
  run(w, 20000);
  assert.ok(seated(), "no dejó la sala");
  assert.equal(w.boss.reading, null);
  assert.ok(w.boss.later?.length, "lo tiene anotado para después");
  // La otra oficina corta: se despiden, y recién ahí va a leer la tarjeta
  assert.equal(closeCall(w, false), true);
  assert.deepEqual([w.visit.stage, w.visit.endedBy], ["leaving", "them"]);
  assert.match(w.visit.say.text, /Corto/);
  until(w, () => w.visit === null);
  until(w, () => w.boss.reading?.task === "TASK-9");
  // No vuelve a sonar sola por el mismo pedido
  setVisit(w, { key: "R-20", from: "PC-A", hue: 200, text: "Quiere hablar por videollamada." });
  assert.equal(w.visit, null);
});

test("cortar la llamada: la corta quien aprieta el botón, de cualquiera de los dos lados, y si llega que la otra oficina cortó también termina", () => {
  // La cortás vos
  const w = world();
  w.callsAsk = true;
  setVisit(w, { key: "R-30", from: "PC-A", hue: 200, text: "Hola" });
  acceptCall(w);
  assert.equal(closeCall(w, true), true);
  assert.equal(w.visit.endedBy, "me");
  assert.match(w.boss.say.text, /Corto/);
  assert.equal(closeCall(w, true), false, "ya estaba cortada");
  // En una que hiciste vos, llega el mensaje de que la otra oficina cortó
  const w2 = world();
  const call = { key: "R-31", from: "PC-B", hue: 100, text: "Hola", dir: "out", wait: true };
  setVisit(w2, call);
  setVisit(w2, { ...call, last: { text: "Atendí la llamada.", mine: false, accepted: true } });
  assert.deepEqual([w2.visit.stage, w2.visit.held], ["seated", true]);
  run(w2, VISIT_WAIT_MS + 30000);
  assert.equal(w2.visit.stage, "seated", "tampoco se corta sola la que hiciste vos");
  setVisit(w2, { ...call, last: { text: "Corté la llamada.", mine: false, ended: true } });
  assert.deepEqual([w2.visit.stage, w2.visit.endedBy], ["leaving", "them"]);
  // Una llamada que no es entre personas (nadie apretó Atender: una pantalla sin el aviso) se sigue cortando por tiempo
  const w3 = world();
  setVisit(w3, { key: "R-32", from: "PC-A", hue: 200, text: "Hola" });
  until(w3, () => w3.visit?.stage === "seated");
  assert.equal(Boolean(w3.visit.held), false);
  until(w3, () => w3.visit?.stage === "leaving", VISIT_WAIT_MS + 20000);
});

test("la respuesta de otro pedido no corta la llamada en curso, y el guion de la demo no cierra ni habla por una llamada que atendió la persona", () => {
  const w = world();
  w.callsAsk = true;
  ev(w, { type: "office_visit", id: "v1", from: "Frontend", text: "Hola" });
  acceptCall(w);
  // Se responde otro pedido (uno que ni llegó a sonar): la llamada sigue
  ev(w, { type: "office_visit_done", id: "v2", from: "Diseño", text: "Listo" });
  assert.deepEqual([w.visit.key, w.visit.stage], ["v1", "seated"]);
  // El guion de la demo: lo de esta oficina no lo dice por la persona, y su «respondido» no la corta
  ev(w, { type: "office_visit_msg", id: "v1", text: "Lo vemos y te digo", mine: true });
  assert.ok(!w.visit.chat?.some((m) => m.mine), "nadie habló por la persona");
  ev(w, { type: "office_visit_msg", id: "v1", text: "Es para el formulario", mine: false });
  assert.equal(w.visit.chat.at(-1).text, "Es para el formulario");
  ev(w, { type: "office_visit_done", id: "v1", from: "Frontend", text: "Un 409" });
  assert.equal(w.visit.stage, "seated", "sigue hasta que alguien corte");
  assert.equal(closeCall(w, true), true);
});
