// La cámara de los equipos grandes (`camera.ts`): con un equipo chico no manda; con uno grande se acerca, sigue la
// acción (lo que te necesita primero), sigue al robot tocado, se mueve a mano sin salirse de la sala.
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

// camera.ts y draw.ts se importan entre sí sin extensión: se resuelve con ts-ext.mjs
register("./ts-ext.mjs", import.meta.url);
const { applyEvent, createWorld } = await import("../engine.ts");
const { attachCam, camView, edgeAlerts, fitZoom, focusOn, interest, LEGIBLE, LEGIBLE_MOVIL, lookAt, newCam, panBy, stepCam, zoomAt } = await import("../camera.ts");
const { deskCall, deskScreen, roomBounds: roomBoundsOf, hitOffice, iso, tableStack, viewFor } = await import("../draw.ts");
const { demoBigRun } = await import("../demo.ts");

const team = (n) =>
  createWorld({
    id: "r1",
    order: "Equipo grande",
    status: "running",
    roles: Array.from({ length: n }, (_, i) => ({ id: `rol-${i + 1}`, tool: "codex" })),
    tasks: {},
  });

// Una pantalla de escritorio común (la escena de la Oficina, en píxeles de pantalla)
const W = 1040;
const H = 660;

test("equipo chico: la sala entra legible y la cámara no manda", () => {
  const w = team(6);
  const cam = newCam();
  stepCam(cam, w, W, H, 16);
  assert.equal(cam.on, false);
  assert.ok(fitZoom(w, W, H) >= LEGIBLE * 0.95);
});

test("equipo de 50: la cámara manda, con el zoom legible, y no se sale de la sala", () => {
  const w = team(50);
  const cam = newCam();
  stepCam(cam, w, W, H, 16);
  assert.equal(cam.on, true);
  assert.equal(cam.z, LEGIBLE);
  // Arrastrar muy lejos: queda en el borde de la sala y deja de seguir sola
  panBy(cam, w, 100000, 100000);
  assert.equal(cam.mode, "mano");
  const b = roomBoundsOf(w);
  const v = camView(cam, W, H);
  assert.ok(Math.abs(v.ox - -b.minX * v.s) < 1e-6, "pegada al borde izquierdo");
  assert.ok(Math.abs(v.oy - -b.minY * v.s) < 1e-6, "pegada arriba");
  // El zoom tiene topes: alejar del todo muestra la sala entera
  zoomAt(cam, w, 0.0001);
  assert.ok(Math.abs(cam.z - fitZoom(w, W, H)) < 1e-9);
});

test("seguir la acción: primero lo que te necesita; un robot tocado se sigue mientras camina", () => {
  const w = team(50);
  const cam = newCam();
  stepCam(cam, w, W, H, 16);
  applyEvent(w, { type: "question", from: "rol-40", to: "persona", text: "¿Seguimos?" });
  assert.equal(interest(w)?.key, "rol-40");
  for (let i = 0; i < 300; i++) stepCam(cam, w, W, H, 16);
  assert.equal(cam.focus?.key, "rol-40");
  // Tocaste otro robot: la cámara lo sigue a él
  cam.mode = "robot";
  cam.key = "rol-3";
  for (let i = 0; i < 400; i++) stepCam(cam, w, W, H, 16);
  const a = w.actors.find((x) => x.key === "rol-3");
  const v = camView(cam, W, H);
  const p = { x: (a.x - a.y) * 16, y: (a.x + a.y) * 8 - 24 };
  // Queda en el medio de la pantalla (salvo que esté contra el borde de la sala)
  const sx = v.ox + p.x * v.s;
  const sy = v.oy + p.y * v.s;
  assert.ok(sx > 0 && sx < W && sy > 0 && sy < H, "el robot seguido se ve");
});

test("avisos al borde: quien te necesita fuera de cuadro tiene su flecha en el borde, apuntando hacia él", () => {
  const w = team(50);
  const cam = newCam();
  stepCam(cam, w, W, H, 16);
  applyEvent(w, { type: "person_question", id: "q", from: "rol-50", text: "¿Sigo?" });
  // La cámara mira al otro extremo de la sala (a mano): rol-50 queda fuera de cuadro
  const first = w.actors.find((a) => a.key === "rol-1");
  lookAt(cam, w, { x: (first.x - first.y) * 16, y: (first.x + first.y) * 8 });
  const alerts = edgeAlerts(w, cam);
  assert.equal(alerts.length, 1);
  const [a] = alerts;
  assert.equal(a.key, "rol-50");
  assert.match(a.text, /rol-50 te consulta/);
  // En el borde (dentro de la pantalla) y en la dirección del robot
  assert.ok(a.x >= 0 && a.x <= W && a.y >= 0 && a.y <= H);
  assert.ok(Math.abs(a.x - 34) < 1 || Math.abs(a.x - (W - 34)) < 1 || Math.abs(a.y - 34) < 1 || Math.abs(a.y - (H - 34)) < 1, "pegada al borde");
  // Tocar la flecha (focusOn): la cámara va y lo sigue; ya en cuadro, la flecha desaparece
  attachCam(w, cam);
  focusOn(w, "rol-50");
  assert.equal(cam.mode, "robot");
  for (let i = 0; i < 400; i++) stepCam(cam, w, W, H, 16);
  assert.equal(edgeAlerts(w, cam).length, 0);
  // Con un equipo chico (se ve todo) no hay flechas
  const chico = team(5);
  const c2 = newCam();
  stepCam(c2, chico, W, H, 16);
  assert.deepEqual(edgeAlerts(chico, c2), []);
});

test("celular (apaisado): un equipo de 12 se ve entero como siempre; uno grande usa la cámara", () => {
  const [w, h] = [800, 390];
  const chico = newCam(LEGIBLE_MOVIL);
  stepCam(chico, team(12), w, h, 16);
  assert.equal(chico.on, false);
  const grande = newCam(LEGIBLE_MOVIL);
  stepCam(grande, team(50), w, h, 16);
  assert.equal(grande.on, true);
  assert.equal(grande.z, LEGIBLE_MOVIL);
});

test("tocar el tablero de una zona (en la pared) abre el tablero de esa zona; el pizarrón, el de todas", () => {
  const w = createWorld(demoBigRun().run);
  assert.ok(w.room.zones?.length > 3);
  const v = viewFor(w, W, H);
  const screen = (x, y) => ({ x: v.ox + x * v.s, y: v.oy + y * v.s });
  for (const z of w.room.zones) {
    // El medio de su tablero, colgado en la pared izquierda
    const it = w.room.wall.find((x) => x.kind === "zoneboard" && x.zone === z.key);
    assert.ok(it, `${z.label} tiene tablero en la pared`);
    const p = iso(0, it.from + it.len / 2);
    const q = screen(p.x, p.y - 38);
    assert.deepEqual(hitOffice(w, W, H, q.x, q.y), { kind: "board", zone: z.key }, z.label);
  }
  // Un equipo chico no tiene tableros por zona: el pizarrón sigue siendo uno solo
  const small = team(4);
  assert.equal(small.room.zones, undefined);
});

test("el informe final sobre la mesa se abre tocando la hoja o su cartel, aunque esté el mapa del código", () => {
  const w = team(6);
  w.table.report = true;
  w.files = { "src/a.ts": { by: { "rol-1": { t: 0, write: true } } } };
  const v = viewFor(w, W, H);
  const screen = (x, y) => ({ x: v.ox + x * v.s, y: v.oy + y * v.s });
  const t = w.room.furniture.find((f) => f.kind === "mesa").box;
  const c = iso(t.x + t.w / 2, t.y + t.h / 2);
  // El cartel (`drawLabels`: arriba de todo lo que flota sobre la mesa)
  const bottom = (t.x + t.w + t.y + t.h) * 8;
  const label = screen(c.x, bottom - tableStack(w) - 30);
  assert.deepEqual(hitOffice(w, W, H, label.x, label.y), { kind: "table" }, "el cartel");
  // La hoja (`drawTable`: arriba del mapa del código)
  const sheet = screen(c.x, bottom - tableStack(w) - 10);
  assert.deepEqual(hitOffice(w, W, H, sheet.x, sheet.y), { kind: "table" }, "la hoja");
});

test("la llamada de un puesto: con una consulta o una devolución pendiente entre dos agentes, cada uno ve al otro", () => {
  const w = createWorld({ id: "r", roles: [{ id: "lider" }, { id: "dev" }, { id: "tester" }] });
  const of = (role) => w.actors.find((a) => a.role === role);
  assert.equal(deskCall(w, null, of("dev")), null, "sin nada pendiente no hay llamada");
  applyEvent(w, { type: "question", from: "tester", to: "dev", task: "TASK-1", text: "¿Acepta pasaporte?" });
  const recibe = deskCall(w, null, of("dev"));
  assert.deepEqual({ kind: recibe.kind, incoming: recibe.incoming, done: recibe.done, face: recibe.face }, { kind: "question", incoming: true, done: false, face: null });
  assert.equal(deskCall(w, null, of("tester")).incoming, false, "quien preguntó ve al que le pregunta");
  assert.equal(deskCall(w, null, of("lider")), null, "los demás, nada");
  // Una devolución, igual; y lo que no viene de un agente (la verificación, opensoma) no es una llamada
  applyEvent(w, { type: "handoff", task: "TASK-2", from: "tester", to: "lider", when: "changes_requested", attempt: 1, text: "Falta validar" });
  assert.equal(deskCall(w, null, of("lider")).kind, "return");
  const solo = createWorld({ id: "r2", roles: [{ id: "dev" }] });
  applyEvent(solo, { type: "handoff", task: "TASK-1", from: "verificación", to: "dev", when: "tests_fallan", attempt: 1, text: "Fallan 2" });
  assert.equal(deskCall(solo, null, solo.actors[0]), null);
  // Al responderse queda un momento como resuelta y después se va
  applyEvent(w, { type: "answer", from: "dev", to: "tester", task: "TASK-1", text: "Sí" });
  assert.equal(deskCall(w, null, of("dev")).done, true);
});

test("tocar a un agente abre su ficha; tocar su puesto, su consola (unida al puesto, no al robot)", () => {
  const w = createWorld({ id: "r", roles: [{ id: "lider" }, { id: "dev" }] });
  const W = 1280;
  const H = 720;
  const dev = w.actors.find((a) => a.role === "dev");
  dev.away = false;
  const d = w.desks[dev.desk];
  // El robot, lejos de su puesto (en el pasillo de adelante)
  Object.assign(dev, { x: d.x + 1, y: d.y + 3.4 });
  const v = viewFor(w, W, H);
  const at = (p, up = 0) => ({ x: v.ox + p.x * v.s, y: v.oy + (p.y - up) * v.s });
  const robot = at(iso(dev.x, dev.y), 20);
  assert.deepEqual(hitOffice(w, W, H, robot.x, robot.y), { kind: "actor", key: dev.key }, "el robot: su ficha");
  const paneles = at(iso(d.x + 1, d.y + 1.15), 20);
  assert.deepEqual(hitOffice(w, W, H, paneles.x, paneles.y), { kind: "desk", key: dev.key }, "sus paneles: su consola");
  // El haz de la consola sale de los paneles del puesto, esté donde esté el robot
  const antes = deskScreen(w, dev.key, W, H);
  assert.ok(Math.abs(antes.x - paneles.x) < 1 && Math.abs(antes.y - paneles.y) < 1);
  Object.assign(dev, { x: d.x + 6, y: d.y + 6 });
  assert.deepEqual(deskScreen(w, dev.key, W, H), antes, "el robot caminó: la consola sigue en su puesto");
  // Parado delante de sus paneles, gana el robot
  Object.assign(dev, d.seat);
  const sentado = at(iso(dev.x, dev.y), 20);
  assert.deepEqual(hitOffice(w, W, H, sentado.x, sentado.y), { kind: "actor", key: dev.key });
  dev.away = true;
  assert.equal(deskScreen(w, dev.key, W, H), null, "si no está en la oficina, no hay consola");
});

test("cámara libre (la oficina clara): con un equipo chico igual manda, arranca viendo la sala entera y se puede acercar y mover", async () => {
  const { setKitchen } = await import("../engine.ts");
  const w = team(5);
  setKitchen(w, true);
  const cam = newCam();
  attachCam(w, cam);
  stepCam(cam, w, 1200, 700, 16);
  assert.equal(cam.on, false, "sin pedirla, una sala chica no la usa");
  cam.free = true;
  stepCam(cam, w, 1200, 700, 16);
  assert.equal(cam.on, true);
  assert.equal(cam.mode, "mano", "no se mueve sola: la lleva quien mira");
  const fit = fitZoom(w, 1200, 700);
  assert.ok(Math.abs(cam.z - fit) < 1e-9, "arranca con la sala entera");
  // Entra hasta la punta de adelante del piso (donde está la cocina)
  const b = roomBoundsOf(w);
  assert.ok(b.maxY >= iso(w.room.gx, w.room.gy).y);
  // Se acerca con la rueda y, ya acercada, se puede mover
  zoomAt(cam, w, 2, 600, 350);
  assert.ok(cam.z > fit * 1.9);
  const cx = cam.cx;
  panBy(cam, w, -200, 0);
  assert.ok(cam.cx > cx);
  // Y vuelve a alejarse hasta verla toda, no más
  zoomAt(cam, w, 0.01);
  assert.ok(cam.z <= fit + 1e-9 && cam.z > fit * 0.5);
  // Al volver a la oficina de siempre, deja de mandar
  cam.free = false;
  stepCam(cam, w, 1200, 700, 16);
  assert.equal(cam.on, false);
});
