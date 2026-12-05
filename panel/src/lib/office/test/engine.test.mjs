// Pruebas del motor de la Oficina. Correr con Node 22.6 o más nuevo (o `npm test` en panel):
//   node --test panel/src/lib/office/test/
// Node carga el .ts sin compilar (solo saca los tipos).
import { test } from "node:test";
import assert from "node:assert/strict";
import { applyEvent, boardCounts, chatDoing, meetingOn, chatExcerpt, columnOf, createWorld, layoutRoom, pendingLinks, setChatting, tidyActivity, replayDelay, route, settle, syncRun, tick, shownStatus, zoneBoards, zoneOfDesk, zoneTasks } from "../engine.ts";
import { demoBigRun, demoRun } from "../demo.ts";

const run = () =>
  createWorld({
    id: "r1",
    order: "Alta de clientes\nsegunda línea",
    status: "running",
    roles: [
      { id: "lider", tool: "claude-code" },
      { id: "dev", tool: "codex" },
      { id: "tester", tool: "opencode" },
    ],
    tasks: { "TASK-1": { status: "pending" }, "TASK-2": { status: "done" } },
  });

const at = (s) => new Date(Date.parse("2026-11-05T10:00:00Z") + s * 1000).toISOString();
const runFor = (w, ms) => {
  for (let t = 0; t < ms; t += 50) tick(w, 50, () => 0.5);
};

test("un robot libre que quedó en su puesto marcado como «descansando» igual se va a su base (no queda colgado)", () => {
  const w = run();
  const a = w.actors.find((x) => x.key === "dev");
  const seat = w.desks[a.desk].seat;
  const base = w.room.chargers[a.desk];
  // Como lo dejaba otro movimiento o la puesta al día de una sesión abierta a la mitad: sentado, libre y con idleSince infinito
  Object.assign(a, { x: seat.x, y: seat.y, state: "idle", task: null, step: null, path: [], plan: [], idleSince: Number.POSITIVE_INFINITY });
  runFor(w, 8000);
  assert.ok(Math.hypot(a.x - base.x, a.y - base.y) < 0.3, `llegó a su base (está en ${a.x.toFixed(1)}, ${a.y.toFixed(1)})`);
});

test("createWorld: un personaje y un escritorio por rol, el título es la primera línea de la orden", () => {
  const w = run();
  assert.equal(w.title, "Alta de clientes");
  assert.deepEqual(w.actors.map((a) => [a.key, a.tool]), [["lider", "claude-code"], ["dev", "codex"], ["tester", "opencode"]]);
  assert.equal(w.desks.length, 3);
  // Cada uno arranca en su silla y los escritorios no se pisan
  for (const a of w.actors) assert.deepEqual({ x: a.x, y: a.y }, w.desks[a.desk].seat);
  assert.equal(new Set(w.desks.map((d) => `${d.x},${d.y}`)).size, 3);
  assert.deepEqual(boardCounts(w), { pending: 1, running: 0, done: 1, blocked: 0 });
});

test("step_started / step_finished: trabaja, termina y si falla queda trabado", () => {
  const w = run();
  applyEvent(w, { type: "step_started", step: 1, role: "dev", tool: "cursor", task: "TASK-1", at: at(0) });
  const dev = w.actors.find((a) => a.key === "dev");
  assert.equal(dev.state, "work");
  assert.equal(dev.tool, "cursor");
  assert.equal(dev.task, "TASK-1");
  assert.match(dev.bubble.text, /TASK-1/);
  applyEvent(w, { type: "step_finished", step: 1, role: "dev", task: "TASK-1", ok: false, error: "fallan las pruebas", at: at(5) });
  assert.equal(dev.state, "blocked");
  assert.match(dev.last, /fallan las pruebas/);
  assert.equal(w.feed[0].tone, "bad");
});

test("un rol en dos tareas a la vez: se suma un segundo personaje con su escritorio", () => {
  const w = run();
  applyEvent(w, { type: "step_started", step: 1, role: "dev", tool: "codex", task: "TASK-1" });
  applyEvent(w, { type: "step_started", step: 2, role: "dev", tool: "codex", task: "TASK-2" });
  assert.deepEqual(w.actors.map((a) => a.key), ["lider", "dev", "tester", "dev·2"]);
  applyEvent(w, { type: "activity", step: 2, role: "dev", task: "TASK-2", kind: "tool", text: "Edita web/form.tsx" });
  assert.equal(w.actors[3].last, "Edita web/form.tsx");
  applyEvent(w, { type: "step_finished", step: 2, role: "dev", task: "TASK-2", ok: true });
  assert.equal(w.actors[3].state, "idle");
  assert.equal(w.actors[1].state, "work", "el otro sigue con lo suyo");
});

test("handoff: camina por los pasillos hasta el otro escritorio, entrega la carpeta y vuelve", () => {
  const w = run();
  const lider = w.actors[0];
  const home = { x: lider.x, y: lider.y };
  applyEvent(w, { type: "handoff", task: "TASK-1", from: "lider", to: "dev", when: "ok", attempt: 1, text: "" });
  assert.equal(lider.carrying, "TASK-1");
  runFor(w, 400);
  assert.notDeepEqual({ x: lider.x, y: lider.y }, home, "se movió");
  runFor(w, 7500);
  assert.equal(lider.carrying, null);
  // Mientras la devolución sigue sin corregir, vuelve a su puesto y se queda: el hilo no llega a un puesto vacío
  runFor(w, 16000);
  assert.deepEqual({ x: lider.x, y: lider.y }, home, "espera en su puesto a que la corrijan");
  // Corregida, ya no tiene nada que hacer: va a su base de carga; cuando le toca, vuelve a su puesto
  applyEvent(w, { type: "step_started", step: 8, role: "dev", tool: "codex", task: "TASK-1" });
  applyEvent(w, { type: "step_finished", step: 8, role: "dev", task: "TASK-1", ok: true });
  runFor(w, 20000);
  assert.deepEqual({ x: lider.x, y: lider.y }, w.room.chargers[0], "en su base de carga");
  applyEvent(w, { type: "step_started", step: 9, role: "lider", tool: "claude-code", task: null });
  runFor(w, 12000);
  assert.deepEqual({ x: lider.x, y: lider.y }, home);
  assert.equal(lider.facing, "back", "sentado frente a su monitor");
});

test("route: va por los pasillos sin atravesar puestos ni muebles, en tramos rectos", () => {
  const w = createWorld({ id: "r", roles: ["a", "b", "c", "d", "e", "f"].map((id) => ({ id })) });
  const from = w.desks[0].seat;
  const to = w.desks[5].seat;
  const path = route(w, from, to);
  assert.deepEqual(path.at(-1), to);
  const boxes = [...w.room.furniture.map((f) => f.box), ...w.desks.map((d) => ({ x: d.x, y: d.y, w: 2, h: 2 }))];
  let p = from;
  for (const q of path) {
    // Tramos rectos (en la grilla), salvo un ajuste chiquito al salir o llegar
    assert.ok(Math.abs(p.x - q.x) < 1e-6 || Math.abs(p.y - q.y) < 1e-6 || Math.hypot(p.x - q.x, p.y - q.y) < 0.8, "tramo recto");
    for (let i = 1; i < 20; i++) {
      const x = p.x + ((q.x - p.x) * i) / 20;
      const y = p.y + ((q.y - p.y) * i) / 20;
      assert.ok(!boxes.some((b) => x > b.x + 0.01 && x < b.x + b.w - 0.01 && y > b.y + 0.01 && y < b.y + b.h - 0.01), `pasa por (${x}, ${y})`);
    }
    p = q;
  }
});

test("layoutRoom: la sala crece con el equipo y nada se pisa", () => {
  for (const n of [1, 3, 6, 12, 30]) {
    const { room, desks } = layoutRoom(n);
    assert.equal(desks.length, n);
    assert.equal(room.chargers.length, n);
    for (const d of desks) assert.ok(d.x >= 2 && d.y >= 4 && d.x + 2 <= room.gx && d.seat.y < room.gy, `puesto dentro de la sala (${n})`);
    const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    const boxes = [...room.furniture.map((f) => f.box), ...desks.map((d) => ({ x: d.x, y: d.y, w: 2, h: 2 }))];
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) assert.ok(!overlap(boxes[i], boxes[j]), `se pisan ${i} y ${j} (${n})`);
    for (const c of room.chargers) assert.ok(!boxes.some((b) => c.x > b.x && c.x < b.x + b.w && c.y > b.y && c.y < b.y + b.h), "base de carga libre");
  }
  assert.ok(layoutRoom(30).room.gx > layoutRoom(3).room.gx, "más ancha con más equipo");
});

test("layoutRoom: por zonas, cada zona tiene su tablero en la pared y nada se pisa en las paredes", () => {
  const groups = (spec) => spec.flatMap(([k, n]) => Array(n).fill(k));
  for (const keys of [groups([["plan", 2], ["dev", 6], ["tester", 3], ["revisor", 2], ["cierre", 1]]), groups([["plan", 3], ["redactor", 30], ["datos", 4], ["legal", 2], ["estilo", 2], ["cierre", 2]]), groups([["plan", 1], ["a", 2], ["b", 2], ["c", 2], ["d", 2], ["e", 2], ["f", 2], ["cierre", 1]])]) {
    const { room } = layoutRoom(keys.length, keys);
    assert.ok(room.zones?.length);
    for (const z of room.zones) assert.equal(room.wall.filter((it) => it.kind === "zoneboard" && it.zone === z.key).length, 1, `${z.label} tiene un tablero`);
    // El avance por zona y el cartel de noticias, en lo libre de la pared derecha
    assert.equal(room.wall.filter((it) => it.kind === "progress").length, 1, "avance por zona");
    assert.equal(room.wall.filter((it) => it.kind === "ticker").length, 1, "cartel de noticias");
    // El cartel va más alto en la pared: puede quedar arriba del avance, pero no pisar otro cartel
    for (const [side, high] of [["L", false], ["R", false], ["R", true]]) {
      const items = room.wall.filter((it) => it.wall === side && (it.kind === "ticker") === high).sort((a, b) => a.from - b.from);
      const len = side === "L" ? room.gy : room.gx;
      for (let i = 0; i < items.length; i++) {
        assert.ok(items[i].from >= 0.5 && items[i].from + items[i].len <= len - 0.3, `${items[i].kind} dentro de la pared ${side}`);
        if (i) assert.ok(items[i].from >= items[i - 1].from + items[i - 1].len, `${items[i - 1].kind} y ${items[i].kind} se pisan en la pared ${side}`);
      }
    }
  }
});

test("layoutRoom: sin zonas, todas las bases en una fila (ninguna queda tapada atrás)", () => {
  for (let n = 1; n < 13; n++) {
    const { room } = layoutRoom(n);
    assert.equal(new Set(room.chargers.map((c) => c.y)).size, 1, `una sola fila de bases con ${n}`);
    for (const c of room.chargers) assert.ok(c.x > 1 && c.x < room.gx - 1, `base dentro de la sala (${n})`);
  }
});

test("equipo grande: la sala se arma por zonas (planificación, cada grupo que trabaja, cierre) sin pisarse", () => {
  const { run: input } = demoBigRun();
  const w = createWorld(input);
  const zones = w.room.zones;
  assert.ok(zones, "hay zonas");
  // De atrás hacia adelante: planificación primero, el cierre al final, los grupos en el orden del equipo
  assert.equal(zones[0].label, "Planificación");
  assert.equal(zones.at(-1).label, "Cierre y entrega");
  assert.deepEqual(zones.slice(1, 5).map((z) => z.label), ["Dev backend", "Dev frontend", "Dev datos", "Dev mobile"]);
  const cross = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  for (let i = 0; i < zones.length; i++) for (let j = i + 1; j < zones.length; j++) assert.ok(!cross(zones[i], zones[j]), `se pisan ${zones[i].label} y ${zones[j].label}`);
  // Las zonas chicas comparten franja: la sala queda más o menos cuadrada (no una tira larga)
  assert.ok(w.room.gy < w.room.gx * 1.3, `sala ${w.room.gx} × ${w.room.gy}`);
  // Cada robot está en la zona de su etapa, y su base de carga en el pasillo de su zona
  const inside = (z, p) => p.x >= z.x0 && p.x < z.x1 && p.y >= z.y0 && p.y < z.y1;
  const zoneOf = (a) => zones.find((z) => inside(z, w.desks[a.desk]));
  for (const a of w.actors) {
    const z = zoneOf(a);
    assert.ok(z, `${a.key} tiene zona`);
    if (input.stages.plan.includes(a.role)) assert.equal(z.kind, "plan");
    else if (input.stages.close.includes(a.role) || input.stages.publish.includes(a.role)) assert.equal(z.kind, "cierre");
    else assert.equal(z.kind, "trabajo");
    const c = w.room.chargers[a.desk];
    assert.ok(inside(z, c) && c.y > w.desks[a.desk].seat.y, `la base de ${a.key} está en el pasillo de su zona`);
  }
  // Nada se pisa y desde cualquier puesto se llega al pizarrón
  const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const boxes = [...w.room.furniture.map((f) => f.box), ...w.desks.map((d) => ({ x: d.x, y: d.y, w: 2, h: 2 }))];
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) assert.ok(!overlap(boxes[i], boxes[j]), `se pisan ${i} y ${j}`);
  for (const d of w.desks) assert.ok(route(w, d.seat, w.room.board).length > 0, "hay camino al pizarrón");
  // Un equipo chico queda como siempre (sin zonas)
  assert.equal(run().room.zones, undefined);
});

test("equipo grande: el tótem de cada zona tiene su lugar libre, sea cual sea el equipo", () => {
  // Equipos de cualquier área y tamaño: zonas chicas que comparten franja, una sola zona enorme con el pasillo lleno
  // (dos y tres filas de puestos completas), y roles que no son de software
  const teams = [
    [["plan", 2], ["t:abogado", 5], ["t:paralegal", 3], ["t:perito", 1], ["cierre", 2]],
    [["plan", 1], ["t:redactor", 32], ["cierre", 1]],
    [["t:analista", 48]],
    [["plan", 3], ["t:dev", 13], ["t:tester", 16], ["t:revisor", 7], ["cierre", 4]],
    [["t:a", 1], ["t:b", 1], ["t:c", 1], ["t:d", 1], ["t:e", 1], ["t:f", 1], ["t:g", 1], ["t:h", 1], ["t:i", 1], ["t:j", 1], ["t:k", 1], ["t:l", 1], ["t:m", 1]],
  ];
  for (const team of teams) {
    const keys = team.flatMap(([k, n]) => Array(n).fill(k));
    const { room, desks } = layoutRoom(keys.length, keys);
    const name = team.map(([k, n]) => `${k}×${n}`).join(" ");
    assert.ok(room.zones, `hay zonas (${name})`);
    const boxes = [...room.furniture.map((f) => f.box), ...desks.map((d) => ({ x: d.x - 0.2, y: d.y - 0.2, w: 2.4, h: 2.4 }))];
    for (const z of room.zones) {
      const s = z.sign;
      assert.ok(s, `${z.label} tiene tótem`);
      assert.ok(s.x > z.x0 && s.x < z.x1 && s.y >= z.yc && s.y < z.y1, `el tótem de ${z.label} está en su pasillo (${name})`);
      for (const c of room.chargers) assert.ok(Math.hypot(c.x - s.x, c.y - s.y) >= 1, `una base pisa el tótem de ${z.label} (${name})`);
      assert.ok(!boxes.some((b) => s.x > b.x && s.x < b.x + b.w && s.y > b.y && s.y < b.y + b.h), `el tótem de ${z.label} pisa un puesto o un mueble (${name})`);
      for (const o of room.zones) if (o !== z) assert.ok(Math.hypot(o.sign.x - s.x, o.sign.y - s.y) >= 2, `dos tótems juntos (${name})`);
    }
    // Las bases siguen todas dentro del pasillo de su zona
    keys.forEach((k, i) => {
      const z = room.zones.find((q) => q.key === k);
      const c = room.chargers[i];
      assert.ok(c.x > z.x0 && c.x < z.x1 && c.y >= z.yc && c.y < z.y1, `base ${i} en el pasillo de ${z.label} (${name})`);
    });
  }
});

test("equipo grande: un pase a otra zona va por el tubo de luz, no caminando", () => {
  const { run: input } = demoBigRun();
  const w = createWorld(input);
  runFor(w, 500);
  applyEvent(w, { type: "step_started", step: 1, role: "dev-backend-1", tool: "codex", task: "TASK-1" });
  runFor(w, 6000);
  applyEvent(w, { type: "step_finished", step: 1, role: "dev-backend-1", task: "TASK-1", ok: true });
  for (let i = 0; i < 2; i++) {
    const before = (w.tubes ?? []).length;
    applyEvent(w, { type: "step_started", step: 2 + i, role: "tester-1", tool: "opencode", task: "TASK-1" });
    assert.equal((w.tubes ?? []).length, before + 1, "el cubo sale por el tubo");
    applyEvent(w, { type: "step_finished", step: 2 + i, role: "tester-1", task: "TASK-1", ok: true });
    applyEvent(w, { type: "step_started", step: 10 + i, role: "dev-backend-1", tool: "codex", task: "TASK-1" });
    applyEvent(w, { type: "step_finished", step: 10 + i, role: "dev-backend-1", task: "TASK-1", ok: true });
  }
});

test("una consulta contestada con la sesión detenida no deja el aviso prendido: manda lo que dice el servidor", () => {
  const w = run();
  applyEvent(w, { type: "person_question", id: "q", from: "dev", task: "TASK-1", text: "¿Pasaporte?" });
  const dev = w.actors[1];
  assert.equal(w.questions, 1);
  // La persona la contestó con la sesión frenada: no hay evento de respuesta, pero ya no espera nada
  syncRun(w, { id: w.id, pendingQuestions: 0 });
  assert.equal(w.questions, 0);
  assert.equal(dev.asking, 0, "nadie queda con la mano levantada");
  // Sin ese dato (un servidor de antes), sigue lo que cuentan los eventos
  applyEvent(w, { type: "person_question", id: "q2", from: "dev", task: "TASK-1", text: "¿Y esto?" });
  syncRun(w, { id: w.id });
  assert.equal(w.questions, 1);
});

test("consultas y aprobación: levanta la mano, te espera en la sala de reuniones y vuelve al aprobar", () => {
  const w = run();
  applyEvent(w, { type: "person_question", id: "q", from: "dev", task: "TASK-1", text: "¿Pasaporte?" });
  const dev = w.actors[1];
  assert.equal(dev.asking, 1);
  assert.equal(w.questions, 1);
  applyEvent(w, { type: "person_answer", id: "q", to: "dev", task: "TASK-1", via: "panel", text: "sí" });
  assert.equal(dev.asking, 0);
  assert.equal(w.questions, 0);

  applyEvent(w, { type: "gate", key: "tester", message: "Revisá la entrega" }, { instant: true });
  const tester = w.actors[2];
  assert.equal(w.gate.role, "tester");
  assert.equal(tester.state, "door");
  assert.ok(tester.room, "te espera en la sala de reuniones");
  assert.deepEqual({ x: tester.x, y: tester.y }, tester.room, "sentado en la sala");
  assert.equal(meetingOn(w), true, "Vos va junto a la pantalla");
  applyEvent(w, { type: "gate_resolved", key: "tester", decision: "approved" }, { instant: true });
  assert.equal(w.gate, null);
  assert.equal(tester.room, null, "se levanta de la sala");
  assert.deepEqual({ x: tester.x, y: tester.y }, w.desks[tester.desk].seat);
});

test("eventos desconocidos o incompletos no rompen nada", () => {
  const w = run();
  const before = w.version;
  applyEvent(w, { type: "algo_nuevo_del_motor", role: 3 });
  applyEvent(w, { type: "step_started" });
  applyEvent(w, { type: "handoff", from: "lider" });
  applyEvent(w, { type: "activity", role: null });
  assert.equal(w.actors.length, 3);
  assert.ok(w.version >= before);
});

test("run_status done: todos festejan; aplicado de una, quedan en su lugar sin caminar", () => {
  const w = run();
  applyEvent(w, { type: "run_status", status: "done", reason: "" }, { instant: true });
  settle(w);
  assert.ok(w.actors.every((a) => a.state === "party" && !a.path.length));
  runFor(w, 3000);
  assert.ok(w.fx.length > 0, "papelitos");
});

test("una sesión que ya terminó abre con el equipo festejando (y los escritorios se reparten parejo)", () => {
  const roles = ["a", "b", "c", "d", "e"].map((id) => ({ id }));
  const w = createWorld({ id: "r", status: "done", roles });
  settle(w);
  assert.ok(w.actors.every((a) => a.state === "party" && a.y < 5), "frente al pizarrón");
  // 5 roles: 3 arriba y 2 abajo
  assert.deepEqual([...new Set(w.desks.map((d) => d.y))].map((y) => w.desks.filter((d) => d.y === y).length), [3, 2]);
});

test("syncRun: el pizarrón y la aprobación pendiente salen del estado de la sesión", () => {
  const w = run();
  syncRun(w, { id: "r1", tasks: { a: { status: "running" }, b: { status: "blocked" } }, gate: { key: "final", message: "Revisá" } });
  assert.deepEqual(boardCounts(w), { pending: 0, running: 1, done: 0, blocked: 1 });
  assert.equal(w.gate.message, "Revisá");
  syncRun(w, { id: "r1", gate: null });
  assert.equal(w.gate, null);
});

test("replayDelay: comprime el ritmo real con topes", () => {
  assert.equal(replayDelay(at(0), at(1), "step_started"), 250);
  assert.equal(replayDelay(at(0), at(3600), "step_started"), 2200);
  assert.equal(replayDelay(at(0), at(3600), "step_started", 2), 1100);
  assert.equal(replayDelay(undefined, at(5), "activity"), 60);
});

test("la demo se puede reproducir entera y termina festejando", () => {
  const { run: input, events } = demoRun();
  const w = createWorld(input);
  for (const ev of events) {
    applyEvent(w, ev);
    runFor(w, 200);
  }
  assert.equal(w.status, "done");
  assert.deepEqual(boardCounts(w), { pending: 0, running: 0, done: 5, blocked: 0 });
  assert.ok(w.feed.length > 20);
  assert.ok(w.actors.length >= 6);
  // Pasa por los flujos de la tarea: una copia en paralelo, devoluciones (del revisor y de la verificación)
  assert.ok(w.actors.some((a) => a.key === "dev-backend·2"), "el backend trabajó en dos tareas a la vez");
  assert.equal(w.taskInfo["TASK-1"].returns, 2);
  assert.ok(w.actors.every((a) => !/verificación/.test(a.key)), "la verificación no es un robot");
});

test("la demo del equipo grande: unos 50 agentes, sin copias en paralelo, y termina con todo hecho", () => {
  const { run: input, events } = demoBigRun();
  const w = createWorld(input);
  for (const ev of events) {
    applyEvent(w, ev);
    runFor(w, 50);
  }
  assert.equal(w.status, "done");
  assert.ok(input.roles.length >= 45);
  // Quien prueba o revisa toma la siguiente tarea al terminar la anterior: no aparecen copias (la sala no crece de más)
  assert.equal(w.actors.length, input.roles.length);
  const c = boardCounts(w);
  assert.equal(c.done, 24);
  assert.equal(c.pending + c.running + c.blocked, 0);
  assert.ok(Object.values(w.taskInfo).some((i) => i.returns > 0), "hay devoluciones");
  // Los eventos van en orden
  assert.ok(events.every((e, i) => !i || e.at >= events[i - 1].at));
});

test("el tablero de cada zona: la zona que tiene la tarea la cuenta en su columna; las que la pasaron, como hecha", () => {
  // Equipo chico: sin zonas, queda el pizarrón de siempre
  assert.equal(zoneBoards(run()), null);
  const { run: input, events } = demoBigRun();
  const w = createWorld(input);
  const sum = (b) => [...b.values()].reduce((s, x) => s + x.pending + x.running + x.blocked, 0);
  let checked = 0;
  for (const ev of events) {
    applyEvent(w, ev);
    runFor(w, 50);
    const boards = zoneBoards(w);
    // Lo que está en curso, por hacer o trabado está en una sola zona: la del robot que la tiene (o la de su rol)
    const c = boardCounts(w);
    assert.ok(sum(boards) <= c.pending + c.running + c.blocked);
    for (const [id, info] of Object.entries(w.taskInfo)) {
      if (shownStatus(w, id) !== "running" || !info.holder) continue;
      const a = w.actors.find((x) => x.key === info.holder);
      const z = zoneOfDesk(w, a.desk);
      assert.ok(boards.get(z.key).running > 0, `${id} en curso cuenta en ${z.label}`);
      checked++;
    }
  }
  assert.ok(checked > 0, "se vio alguna tarea en curso");
  // Al final, todas hechas: cada zona que trabajó cuenta las suyas y no queda nada pendiente en ninguna
  const boards = zoneBoards(w);
  assert.equal(sum(boards), 0);
  assert.equal(boards.get("t:dev-backend").done + boards.get("t:dev-frontend").done + boards.get("t:dev-datos").done + boards.get("t:dev-mobile").done, 24);
  assert.ok(boards.get("t:tester").done > 0 && boards.get("t:revisor").done > 0);
});

test("el tablero de cada zona sigue a la tarea: la tiene quien la trabaja, al volver atrás deja de estar hecha y trabada va a su responsable", () => {
  const { run: input } = demoBigRun();
  const w = createWorld(input);
  runFor(w, 500);
  const where = () => Object.fromEntries([...zoneTasks(w, true)].filter(([, c]) => c["TASK-1"]).map(([z, c]) => [z, c["TASK-1"]]));
  applyEvent(w, { type: "task", task: "TASK-1", status: "running" });
  applyEvent(w, { type: "step_started", step: 1, role: "dev-backend-1", tool: "codex", task: "TASK-1" });
  runFor(w, 6000);
  assert.deepEqual(where(), { "t:dev-backend": "running" });
  applyEvent(w, { type: "step_finished", step: 1, role: "dev-backend-1", task: "TASK-1", ok: true });
  applyEvent(w, { type: "step_started", step: 2, role: "tester-1", tool: "opencode", task: "TASK-1" });
  runFor(w, 6000);
  assert.deepEqual(where(), { "t:dev-backend": "done", "t:tester": "running" }, "la prueba el tester: la del dev, hecha");
  // El tester se la devuelve al dev: vuelve a estar en curso en su zona y el tester todavía no la terminó
  applyEvent(w, { type: "step_finished", step: 2, role: "tester-1", task: "TASK-1", ok: true });
  applyEvent(w, { type: "step_started", step: 3, role: "dev-backend-1", tool: "codex", task: "TASK-1" });
  runFor(w, 6000);
  assert.deepEqual(where(), { "t:dev-backend": "running" }, "devuelta: solo en la zona del dev");
  // Se traba (la verificación no pasa): en la zona de su responsable, aunque el cubo haya quedado en otro
  applyEvent(w, { type: "step_finished", step: 3, role: "dev-backend-1", task: "TASK-1", ok: true });
  applyEvent(w, { type: "step_started", step: 4, role: "tester-1", tool: "opencode", task: "TASK-1" });
  runFor(w, 6000);
  applyEvent(w, { type: "step_finished", step: 4, role: "tester-1", task: "TASK-1", ok: true });
  applyEvent(w, { type: "task", task: "TASK-1", status: "blocked" });
  runFor(w, 3000);
  assert.deepEqual(where(), { "t:dev-backend": "blocked" }, "trabada: en la zona del dev");
});

test("el pizarrón de tareas: cada tarea con título, responsable, verificación e historial", () => {
  const w = run();
  syncRun(w, { id: "r1", tasks: { "TASK-1": { status: "pending", title: "API de alta", role: "dev" } } });
  assert.equal(w.taskInfo["TASK-1"].title, "API de alta");
  assert.equal(w.taskInfo["TASK-1"].role, "dev");
  applyEvent(w, { type: "task", task: "TASK-1", title: "API de alta", status: "running", at: at(1) });
  applyEvent(w, { type: "step_started", step: 1, role: "dev", tool: "codex", task: "TASK-1", at: at(2) });
  applyEvent(w, { type: "verify", task: "TASK-1", ok: false, at: at(3) });
  applyEvent(w, { type: "step_started", step: 2, role: "tester", tool: "opencode", task: "TASK-2", at: at(4) });
  const info = w.taskInfo["TASK-1"];
  assert.equal(info.verified, false);
  assert.equal(columnOf(w.tasks["TASK-1"]), "running");
  // El historial es solo de esa tarea, lo más nuevo primero
  assert.match(info.log[0].text, /verificación falló/);
  assert.ok(info.log.some((f) => /En curso/.test(f.text)));
  assert.ok(!info.log.some((f) => /TASK-2/.test(f.text)));
  assert.equal(columnOf("algo_raro"), "pending");
  // Quiénes trabajaron (para mostrar sus robots), sin repetir y en orden de llegada
  applyEvent(w, { type: "step_started", step: 3, role: "tester", tool: "opencode", task: "TASK-1", at: at(5) });
  applyEvent(w, { type: "step_started", step: 4, role: "dev", tool: "codex", task: "TASK-1", at: at(6) });
  assert.deepEqual(info.workers, ["dev", "tester"]);
  assert.deepEqual(w.taskInfo["TASK-2"].workers, ["tester"]);
});

test("detener la sesión corta el paso en curso: al retomar, ese robot no queda trabajando en su puesto", () => {
  const w = run();
  applyEvent(w, { type: "step_started", step: 20, role: "tester", tool: "opencode", task: "TASK-1", at: at(1) });
  applyEvent(w, { type: "run_status", status: "stopped", reason: "La detuviste vos", at: at(2) });
  const tester = w.actors.find((a) => a.role === "tester");
  assert.equal(tester.state, "idle");
  assert.equal(tester.step, null);
  // Al retomar, opensoma rehace el paso con el mismo número pero puede ser otro rol: el tester sigue libre
  applyEvent(w, { type: "run_status", status: "running", reason: "retomada", at: at(3) });
  applyEvent(w, { type: "step_started", step: 20, role: "dev", tool: "codex", task: "TASK-1", at: at(4) });
  assert.equal(tester.state, "idle");
  assert.equal(w.actors.find((a) => a.role === "dev").state, "work");
});

test("verificaciones: el rack recuerda de qué tarea, quién, el comando, cuánto tardó y el final de la salida", () => {
  const w = run();
  syncRun(w, { id: "r1", tasks: { "TASK-1": { status: "running", title: "API de alta", role: "dev" } } });
  applyEvent(w, { type: "verify_started", task: "TASK-1", command: "npm test", at: at(1) });
  assert.deepEqual(w.verifs[0], { task: "TASK-1", command: "npm test", by: "dev", at: at(1), ok: null, ms: null, output: null });
  applyEvent(w, { type: "verify", task: "TASK-1", ok: false, command: "npm test", output: `${"x".repeat(5000)}\n2 fallaron`, durationMs: 9000, at: at(10) });
  assert.equal(w.verifs.length, 1);
  assert.equal(w.verifs[0].ok, false);
  assert.equal(w.verifs[0].ms, 9000);
  assert.ok(w.verifs[0].output.length <= 2001 && w.verifs[0].output.endsWith("2 fallaron"));
  // Una que no se vio empezar (la Oficina se abrió en el medio) igual queda; la final no tiene tarea
  applyEvent(w, { type: "verify", task: null, ok: true, command: "npm test", output: "", durationMs: 3000, at: at(20) });
  assert.deepEqual(w.verifs.map((v) => [v.task, v.ok, v.output]), [[null, true, null], ["TASK-1", false, w.verifs[1].output]]);
  // Hay un tope (el mundo se guarda en el navegador)
  for (let i = 0; i < 30; i++) applyEvent(w, { type: "verify", task: "TASK-1", ok: true, at: at(30 + i) });
  assert.equal(w.verifs.length, 20);
});

test("chat: al escribirle, el agente va a su puesto a trabajar; al responder, vuelve a quedar libre", () => {
  const w = run();
  const dev = w.actors[1];
  runFor(w, 15000); // sin trabajo: se fue a su base de carga
  assert.notDeepEqual({ x: dev.x, y: dev.y }, w.desks[dev.desk].seat);
  setChatting(w, "dev", true);
  assert.equal(dev.state, "work");
  runFor(w, 12000);
  assert.deepEqual({ x: dev.x, y: dev.y }, w.desks[dev.desk].seat, "en su puesto");
  setChatting(w, "dev", false);
  assert.equal(dev.state, "idle");
  // Si mientras tanto la sesión le dio un paso, al terminar el chat sigue trabajando en eso
  setChatting(w, "dev", true);
  applyEvent(w, { type: "step_started", step: 7, role: "dev", tool: "codex", task: "TASK-1" });
  setChatting(w, "dev", false);
  assert.equal(dev.state, "work");
});


test("chat: mientras responde, el robot dice lo que va haciendo; al terminar, cómo empieza su respuesta", () => {
  const w = run();
  const dev = w.actors[1];
  // Sin un chat en curso no dice nada
  chatDoing(w, "dev", "Lee src/app.ts");
  assert.notEqual(dev.bubble?.text, "Lee src/app.ts");
  setChatting(w, "dev", true);
  chatDoing(w, "dev", "Lee src/app.ts");
  assert.equal(dev.bubble?.text, "Lee src/app.ts");
  assert.equal(dev.last, "Lee src/app.ts");
  chatDoing(w, "dev", "ToolSearch select:x");
  assert.equal(dev.last, "Lee src/app.ts", "lo interno de la herramienta no se dice");
  chatDoing(w, "dev", "Read C:\\a\\b\\c\\d\\App.java");
  assert.equal(dev.bubble?.text, "Read d/App.java");
  setChatting(w, "dev", false, "## Listo\n\nEl **login** valida en `auth.ts`:\n\n```ts\nconst x = 1;\n```\n- [ver](http://a.b)");
  assert.equal(dev.bubble?.tone, "ok");
  assert.match(dev.bubble?.text ?? "", /^Listo El login valida en auth\.ts/);
  // Sin respuesta (se cerró el chat): el aviso de siempre
  setChatting(w, "dev", true);
  setChatting(w, "dev", false);
  assert.equal(dev.bubble?.text, "¡Te respondí!");
});

test("tidyActivity: rutas cortas, integraciones legibles y nada interno de la herramienta", () => {
  assert.equal(tidyActivity("Read C:\\Users\\yo\\AppData\\Local\\Temp\\proy\\src\\App.java"), "Read src/App.java");
  assert.equal(tidyActivity("Read /home/yo/proy/docs/LEEME.md"), "Read docs/LEEME.md");
  assert.equal(tidyActivity("Read src/app.ts"), "Read src/app.ts", "una ruta corta queda igual");
  assert.equal(tidyActivity("mcp__opensoma__task_list"), "opensoma · task_list");
  assert.equal(tidyActivity("ToolSearch select:mcp__opensoma__mapa"), null);
  assert.equal(tidyActivity("   "), null);
  assert.equal(tidyActivity("Voy a mirar\nel estado"), "Voy a mirar el estado");
});

test("chatExcerpt: texto plano, de un renglón y cortado", () => {
  assert.equal(chatExcerpt("# Título\n\n1. **uno**\n2. _dos_\n\n| a | b |\n|---|---|\n> cita"), "Título uno dos | a | b | cita");
  assert.equal(chatExcerpt("a".repeat(300), 20).length, 20);
  assert.equal(chatExcerpt("```js\nsolo código\n```"), "");
});

test("consultas y devoluciones pendientes: el hilo y la onda mientras siguen, verde al resolverse y después se van", () => {
  const w = run();
  // Una consulta: queda pendiente y le llega la onda a quien tiene que responder
  applyEvent(w, { type: "question", from: "dev", to: "lider", task: "TASK-1", text: "¿El DNI lleva puntos?", at: at(0) });
  assert.deepEqual(pendingLinks(w).map((l) => [l.kind, l.from, l.to, l.done]), [["question", "dev", "lider", null]]);
  const lider = w.actors.find((a) => a.key === "lider");
  assert.equal(w.ripples[lider.desk].color, "question");
  // A la persona o un arbitraje no son entre puestos
  applyEvent(w, { type: "question", from: "dev", to: "persona", text: "¿Seguimos?", at: at(1) });
  applyEvent(w, { type: "question", from: "opensoma", to: "lider", text: "Decidí", at: at(1) });
  assert.equal(pendingLinks(w).length, 1);
  // La respuesta la resuelve: verde un momento y se va
  applyEvent(w, { type: "answer", from: "lider", to: "dev", text: "Sin puntos", at: at(2) });
  assert.ok(pendingLinks(w)[0].done !== null);
  runFor(w, 2000);
  assert.equal(pendingLinks(w).length, 0);
  assert.deepEqual(w.ripples, {}, "la onda se apagó");

  // Una devolución de la verificación (sale del rack): pendiente hasta que quien corrige termina su paso con esa tarea
  applyEvent(w, { type: "handoff", task: "TASK-1", from: "verificación", to: "dev", attempt: 1, text: "3 pruebas fallan", at: at(3) });
  const [ret] = pendingLinks(w);
  assert.equal(ret.kind, "return");
  assert.equal(ret.from, null, "la verificación no es un robot: el hilo sale del rack");
  assert.equal(ret.round, 2);
  applyEvent(w, { type: "step_finished", step: 3, role: "tester", task: "TASK-1", ok: true, at: at(4) });
  assert.equal(pendingLinks(w)[0].done, null, "terminó otro: sigue pendiente");
  applyEvent(w, { type: "step_finished", step: 4, role: "dev", task: "TASK-1", ok: true, at: at(5) });
  assert.ok(pendingLinks(w)[0].done !== null, "corregida");

  // Al ponerse al día (instant), lo resuelto no se dibuja y no hay ondas
  const v = run();
  applyEvent(v, { type: "handoff", task: "TASK-1", from: "tester", to: "dev", text: "falla", at: at(0) }, { instant: true });
  assert.equal(pendingLinks(v).length, 1);
  assert.deepEqual(v.ripples, {});
  applyEvent(v, { type: "task", task: "TASK-1", status: "done", at: at(1) }, { instant: true });
  assert.equal(pendingLinks(v).length, 0, "la tarea se cerró");
});
