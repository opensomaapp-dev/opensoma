const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createBoardWatch } = require("../lib/board-watch.cjs");
const { noticesFor } = require("../lib/run-watch.cjs");

const req = (id, over = {}) => ({ id, text: `pedido ${id}`, from: { floor: "PC-A" }, to: null, run: null, status: "open", waitingFor: null, hold: null, answer: null, ...over });
const board = (requests) => ({ shared: true, floor: "PC-B", requests });

test("pedidos entre oficinas: avisa lo que le piden a esta PC y lo que pasa con lo que pidió, una sola vez", () => {
  const w = createBoardWatch({ floor: "PC-B" });
  // Al abrir opensoma: lo que le piden y sigue sin responder se avisa; lo suyo que ya estaba respondido, no
  const first = w.tick(
    board([
      req("R-1", { to: "PC-B" }),
      req("R-2", { to: "PC-C" }),
      req("R-3", { from: { floor: "PC-B" }, status: "answered", answer: { text: "de antes", by: { floor: "PC-A" } } }),
      req("R-4", { status: "answered", answer: { text: "ya está", by: { floor: "PC-B" } } }),
    ]),
  );
  assert.deepEqual(first.map((n) => [n.key, n.title, n.body]), [["tablero:pedido:R-1", "PC-A le pide algo a esta oficina", "pedido R-1"]], "ni el que es para otra oficina, ni lo ya respondido");
  assert.deepEqual(w.tick(board([req("R-1", { to: "PC-B" })])), [], "una sola vez");
  // Uno nuevo para cualquiera, y lo que pidió esta PC (sin sesión): lo dejan en espera y después lo responden
  const mine = (over) => req("R-5", { from: { floor: "PC-B" }, to: "PC-A", ...over });
  assert.deepEqual(w.tick(board([req("R-6"), mine({})])).map((n) => n.key), ["tablero:pedido:R-6"]);
  assert.deepEqual(w.tick(board([mine({ status: "waiting", waitingFor: "P-3", hold: { text: "falta poco" } })])).map((n) => [n.title, n.body]), [["Tu pedido R-5 espera a P-3", "falta poco"]]);
  assert.deepEqual(w.tick(board([mine({ status: "answered", answer: { text: "acá está", by: { floor: "PC-A" } } })])).map((n) => [n.title, n.body]), [["PC-A respondió tu pedido R-5", "acá está"]]);
  // El que va atado a una sesión avisa por la sesión, no por acá
  assert.deepEqual(w.tick(board([req("R-7", { from: { floor: "PC-B" }, run: "20261118-ab12", status: "answered", answer: { text: "x", by: { floor: "PC-A" } } })])), []);
  // Un opensoma anterior (sin pedidos) o un proyecto sin tablero compartido: nada
  assert.deepEqual(w.tick({ shared: true }), []);
  assert.deepEqual(w.tick({ shared: false, requests: [req("R-9", { to: "PC-B" })] }), []);
  assert.deepEqual(w.tick(null), []);
});

test("un pedido atado a una sesión avisa por ella: que quedó en espera y que llegó", () => {
  const n = noticesFor("20261118-ab12", [
    { type: "office_request", request: "R-1", to: "PC-B", role: "dev" },
    { type: "office_waiting", request: "R-1", from: "PC-B", front: "P-3", role: "dev", text: "lo entrega P-3" },
    { type: "office_answer", request: "R-1", from: "PC-B", front: "P-3", role: "dev", text: "docs/estados.md" },
  ]);
  assert.deepEqual(n.map((x) => [x.key, x.title, x.body]), [
    ["20261118-ab12:espera:R-1:P-3", "PC-B todavía no lo tiene: dev sigue esperando", "lo entrega P-3"],
    ["20261118-ab12:entrega:R-1", "PC-B entregó lo que necesitaba dev", "docs/estados.md"],
  ]);
});

test("cuando esta PC empieza a ayudar a otra oficina, se avisa una vez", () => {
  const w = createBoardWatch({ floor: "PC-B" });
  const help = (status, helper) => ({ id: "A-1", item: "P-3", task: "TASK-4", title: "Tests", status, owner: { floor: "PC-A" }, helper });
  assert.deepEqual(w.tick({ shared: true, floor: "PC-B", requests: [], helps: [help("open", null)] }), []);
  assert.deepEqual(w.tick({ shared: true, floor: "PC-B", requests: [], helps: [help("doing", { floor: "PC-B" })] }).map((n) => [n.key, n.title, n.body]), [["tablero:ayuda:A-1", "Esta oficina ayuda a PC-A", "TASK-4: Tests (P-3)"]]);
  assert.deepEqual(w.tick({ shared: true, floor: "PC-B", requests: [], helps: [help("doing", { floor: "PC-B" })] }), [], "una sola vez");
  // La que toma otra PC no es de esta
  assert.deepEqual(createBoardWatch({ floor: "PC-C" }).tick({ shared: true, floor: "PC-C", requests: [], helps: [help("doing", { floor: "PC-B" })] }), []);
});
