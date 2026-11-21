// Pedidos entre oficinas (`board/shared.mjs` y `board/requests.mjs`), con git de verdad: dos oficinas y un remoto.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { answerRequest, cancelRequest, claimSharedTask, createSharedTask, finishSharedTask, holdRequest, removeSharedTask, sharedBoard } from "../src/board/shared.mjs";
import { answerText, deliverRequests, requestFromOffice, watchRequests } from "../src/board/requests.mjs";
import { askPerson, readQuestion } from "../src/run/questions.mjs";
import { listMemory } from "../src/memory/store.mjs";

const git = (cwd, ...args) => {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", windowsHide: true });
  assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
};
function twoOffices() {
  const base = mkdtempSync(join(tmpdir(), "opensoma-pedidos-"));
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
  writeFileSync(join(a, "README.md"), "# App\n");
  git(a, "add", "-A");
  git(a, "commit", "-q", "-m", "inicio");
  git(a, "push", "-q", "origin", "HEAD:main");
  return { base, a, b: office("oficina-b") };
}
const A = { account: "ana@empresa.test", floor: "PC-A" };
const B = { account: "beto@empresa.test", floor: "PC-B" };
const clean = (base) => rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
/** Una sesión de la oficina `root` con una consulta a la persona sin responder. */
function sessionWaiting(root, runId = "20261118-ab12") {
  mkdirSync(join(root, ".opensoma", "runs", runId), { recursive: true });
  writeFileSync(join(root, ".opensoma", "runs", runId, "events.jsonl"), "");
  return { runId, q: askPerson(root, runId, { from: "dev", task: "TASK-4", label: "task-4-dev", question: "Necesito lo que arma la otra oficina para seguir" }) };
}
const events = (root, runId) =>
  readFileSync(join(root, ".opensoma", "runs", runId, "events.jsonl"), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));

test("un pedido a otra oficina: lo responde, y la consulta que frenaba a la sesión se contesta sola", () => {
  const { base, a, b } = twoOffices();
  try {
    const { runId, q } = sessionWaiting(a);
    const r = requestFromOffice(a, { text: "El listado de estados que usan ustedes", to: "PC-B", by: A, run: runId, question: q.id });
    assert.deepEqual([r.id, r.status, r.to, r.task, r.role], ["R-1", "open", "PC-B", "TASK-4", "dev"]);
    // La otra oficina lo ve en el mismo tablero
    const seen = sharedBoard(b).requests;
    assert.deepEqual(seen.map((x) => [x.id, x.from.floor, x.status]), [["R-1", "PC-A", "open"]]);
    // Quien pidió no se responde solo, y un pedido para esta misma PC no tiene sentido
    assert.throws(() => answerRequest(a, "R-1", { text: "yo mismo", by: A }), /la oficina a la que se lo pediste/);
    assert.throws(() => requestFromOffice(a, { text: "algo para mí", to: "PC-A", by: A }), /otra oficina/);
    answerRequest(b, "R-1", { text: "pendiente, en-curso y hecho", files: ["docs/estados.md", "../fuera.txt"], by: B });
    // Todavía no se entregó: la consulta sigue sin respuesta hasta que la oficina A mira el tablero
    assert.equal(readQuestion(a, runId, q.id).answer, null);
    const board = sharedBoard(a);
    assert.deepEqual(board.requests[0].answer.files, ["docs/estados.md"], "solo archivos del proyecto");
    const delivered = deliverRequests(a, board, A);
    assert.deepEqual(delivered.map((d) => [d.id, d.kind, d.run]), [["R-1", "answered", runId]]);
    const answered = readQuestion(a, runId, q.id);
    assert.equal(answered.via, "otra-oficina");
    assert.match(answered.answer, /Respuesta de PC-B al pedido R-1/);
    assert.match(answered.answer, /pendiente, en-curso y hecho/);
    assert.match(answered.answer, /docs\/estados\.md/);
    // Queda en la memoria del proyecto y en los eventos de la sesión (lo que muestra la Oficina)
    assert.ok(listMemory(a).some((m) => /Pedido R-1 a PC-B/.test(m.texto) && m.rol === "dev"));
    assert.deepEqual(events(a, runId).map((e) => [e.type, e.request]), [["office_request", "R-1"], ["office_answer", "R-1"]]);
    // Una sola vez: volver a mirar el tablero no entrega de nuevo
    assert.deepEqual(deliverRequests(a, sharedBoard(a), A), []);
    // Y queda en el registro del tablero, para la línea de tiempo de todas las PCs
    assert.deepEqual(sharedBoard(b).insight.timeline.map((e) => e.kind).filter((k) => k.startsWith("request")), ["request_answered", "requested"]);
  } finally {
    clean(base);
  }
});

test("todavía no está: el pedido espera a un frente y se responde solo cuando ese frente termina", () => {
  const { base, a, b } = twoOffices();
  try {
    const { runId, q } = sessionWaiting(a);
    const front = createSharedTask(b, { title: "Catálogo de estados", deliverables: "El catálogo en docs/estados.md", by: B });
    claimSharedTask(b, front.id, { by: B, run: "20261118-cd34" });
    requestFromOffice(a, { text: "El catálogo de estados", by: A, run: runId, question: q.id });
    assert.throws(() => holdRequest(a, "R-1", { front: front.id, by: A }), /la oficina a la que se lo pediste/);
    holdRequest(b, "R-1", { front: front.id, text: "lo terminamos hoy", by: B });
    assert.deepEqual(deliverRequests(a, sharedBoard(a), A).map((d) => [d.id, d.kind]), [["R-1", "waiting"]]);
    assert.equal(readQuestion(a, runId, q.id).answer, null, "la sesión sigue esperando");
    assert.deepEqual(deliverRequests(a, sharedBoard(a), A), [], "el aviso de la espera va una sola vez");
    // El frente termina: el pedido se responde solo, con lo que entregó y dónde está
    finishSharedTask(b, front.id, { by: B, note: "con los 3 estados", run: "20261118-cd34" });
    const r = sharedBoard(a).requests[0];
    assert.deepEqual([r.status, r.answer.auto, r.answer.front, r.answer.by.floor, r.answer.files], ["answered", true, front.id, "PC-B", ["docs/estados.md"]]);
    assert.match(answerText(r), /P-1 «Catálogo de estados» ya está terminado/);
    assert.match(answerText(r), /rama feature\/20261118-cd34/);
    // La sesión lo recibe sola mientras espera (lo que hace `waitAnswer` en cada vuelta)
    watchRequests(a, runId, { everyMs: 0, floor: "PC-A" })();
    assert.match(readQuestion(a, runId, q.id).answer, /con los 3 estados/);
    assert.deepEqual(events(a, runId).map((e) => e.type), ["office_request", "office_waiting", "office_answer"]);
  } finally {
    clean(base);
  }
});

test("retirar un pedido, y un frente que se quita deja abiertos los pedidos que lo esperaban", () => {
  const { base, a, b } = twoOffices();
  try {
    const front = createSharedTask(b, { title: "Algo que se va a cancelar", by: B });
    requestFromOffice(a, { text: "Lo que salga de ese frente", by: A });
    holdRequest(b, "R-1", { front: front.id, by: B });
    removeSharedTask(b, front.id, { by: B });
    assert.deepEqual(sharedBoard(a).requests.map((r) => [r.status, r.waitingFor]), [["open", null]]);
    assert.throws(() => cancelRequest(b, "R-1", { by: B }), /lo retira esa PC/);
    cancelRequest(a, "R-1", { by: A });
    assert.deepEqual(sharedBoard(b).requests, []);
    // Sin sesión atada no hay nada que entregar ni carpeta de más
    assert.equal(existsSync(join(a, ".opensoma", "runs")), false);
  } finally {
    clean(base);
  }
});

test("la oficina contesta sola: responde lo que ya tiene, deja en espera lo que va a entregar un frente, y lo dudoso queda para la persona", async () => {
  const { autoAnswerRequests, readAutoAnswer, setAutoAnswer, autoAnswerPrompt } = await import("../src/board/request-auto.mjs");
  const { base, a, b } = twoOffices();
  try {
    writeFileSync(join(b, "estados.md"), "pendiente, en-curso, hecho\n");
    const front = createSharedTask(b, { title: "Catálogo de errores", by: B });
    claimSharedTask(b, front.id, { by: B, run: "20261118-cd34" });
    requestFromOffice(a, { text: "El listado de estados", to: "PC-B", by: A });
    requestFromOffice(a, { text: "El catálogo de errores", by: A });
    requestFromOffice(a, { text: "Algo que nadie sabe", to: "PC-B", by: A });
    requestFromOffice(a, { text: "Esto es para otra oficina", to: "PC-C", by: A });
    const asked = [];
    // La IA de mentira: contesta según lo que le piden
    const runStep = async (step) => {
      asked.push([step.access, step.cwd === b, /Los frentes de esta oficina/.test(step.prompt), /P-1 \[en curso\] Catálogo de errores/.test(step.prompt)]);
      if (/listado de estados/.test(step.prompt)) return { ok: true, text: 'Lo encontré.\nRESPUESTA: {"estado": "tiene", "texto": "Son tres", "archivos": ["estados.md", "no-existe.md", "../afuera.md"]}' };
      if (/catálogo de errores/.test(step.prompt)) return { ok: true, text: 'RESPUESTA: {"estado": "espera", "frente": "P-1", "texto": "falta terminarlo"}' };
      return { ok: true, text: "No sé de qué hablan." };
    };
    const prefs = { defaultTool: "codex", defaultModel: null };
    const done = await autoAnswerRequests(b, { by: B, runStep, prefs });
    assert.deepEqual(done, [{ id: "R-1", kind: "tiene" }, { id: "R-2", kind: "espera" }, { id: "R-3", kind: "no" }], "el que es para otra oficina no se toca");
    assert.deepEqual(asked, [[...["read-only", true, true, true]], ["read-only", true, true, true], ["read-only", true, true, true]]);
    const reqs = Object.fromEntries(sharedBoard(a).requests.map((r) => [r.id, r]));
    assert.deepEqual([reqs["R-1"].status, reqs["R-1"].answer.auto, reqs["R-1"].answer.front, reqs["R-1"].answer.files], ["answered", true, null, ["estados.md"]], "solo los archivos que existen en el proyecto");
    assert.match(answerText(reqs["R-1"]), /no la revisó una persona/);
    assert.deepEqual([reqs["R-2"].status, reqs["R-2"].waitingFor], ["waiting", "P-1"]);
    assert.deepEqual([reqs["R-3"].status, reqs["R-4"].status], ["open", "open"]);
    // Una sola vez por pedido: no vuelve a gastar en lo que ya intentó
    assert.deepEqual(await autoAnswerRequests(b, { by: B, runStep, prefs }), []);
    assert.equal(asked.length, 3);
    // Apagado en esta PC, no contesta nada
    requestFromOffice(a, { text: "Otro listado de estados", to: "PC-B", by: A });
    setAutoAnswer(b, false);
    assert.deepEqual(await autoAnswerRequests(b, { by: B, runStep, prefs }), []);
    // Lo que no cierra con el tablero no se acepta
    const fronts = [{ id: "P-1", status: "doing" }, { id: "P-2", status: "done" }];
    assert.deepEqual(readAutoAnswer('RESPUESTA: {"estado": "espera", "frente": "P-2"}', fronts), { kind: "no" }, "un frente terminado no es una espera");
    assert.deepEqual(readAutoAnswer('RESPUESTA: {"estado": "espera", "frente": "P-9"}', fronts), { kind: "no" });
    assert.deepEqual(readAutoAnswer('RESPUESTA: {"estado": "tiene", "texto": ""}', fronts), { kind: "no" });
    assert.deepEqual(readAutoAnswer("RESPUESTA: {roto", fronts), { kind: "no" });
    assert.match(autoAnswerPrompt({ request: { id: "R-9", text: "x", from: { floor: "PC-A" } }, fronts: [], floor: "PC-B" }), /no tiene frentes/);
  } finally {
    clean(base);
  }
});

test("«¿cómo vienen?» lo contesta la oficina con su tablero: con la IA, y también si la IA no sabe o no hay ninguna", async () => {
  const { autoAnswerRequests, autoAnswerPrompt, officeStatus, statusAnswer, STATUS_QUESTION } = await import("../src/board/request-auto.mjs");
  const { base, a, b } = twoOffices();
  try {
    const front = createSharedTask(b, { title: "Backend de turnos", by: B });
    claimSharedTask(b, front.id, { by: B, run: "20261118-cd34" });
    requestFromOffice(a, { text: "¿Cómo vienen con el desarrollo? ¿Llegan con el tiempo?", to: "PC-B", by: A });
    requestFromOffice(a, { text: "El contrato de la API de turnos", to: "PC-B", by: A });
    // La IA ve cómo viene la oficina, pero contesta que no sabe: la pregunta por la marcha se responde con el tablero
    const prompts = [];
    const runStep = async (step) => {
      prompts.push(step.prompt);
      return { ok: true, text: 'RESPUESTA: {"estado": "no"}' };
    };
    const done = await autoAnswerRequests(b, { by: B, runStep, prefs: { defaultTool: "codex", defaultModel: null } });
    assert.deepEqual(done, [{ id: "R-1", kind: "tablero" }, { id: "R-2", kind: "no" }], "lo otro sigue para la persona");
    assert.match(prompts[0], /Cómo viene el proyecto/);
    assert.match(prompts[0], /P-1 Backend de turnos: en curso/);
    const r1 = sharedBoard(a).requests.find((r) => r.id === "R-1");
    assert.equal(r1.status, "answered");
    assert.equal(r1.answer.auto, true);
    assert.match(r1.answer.text, /PC-B: 0 de 1 frentes terminados/);
    assert.match(r1.answer.text, /P-1 Backend de turnos: en curso/);
    // Sin ninguna IA que pueda contestar, igual
    requestFromOffice(a, { text: "¿En qué están? ¿Van a tiempo?", to: "PC-B", by: A });
    assert.deepEqual(await autoAnswerRequests(b, { by: B, runStep: async () => assert.fail("sin IA no se corre nada"), prefs: { defaultTool: null } }), [{ id: "R-3", kind: "tablero" }]);
    // En inglés si se lo preguntan en inglés, y con la fecha objetivo
    const board = { tasks: [{ id: "P-1", title: "API", status: "doing", claim: { floor: "PC-B" } }], insight: { progress: { total: 2, done: 1, doing: 1, todo: 0, deadline: "2026-12-04", daysLeft: 14, late: false }, fronts: [{ id: "P-1", state: "doing" }] } };
    assert.match(statusAnswer({ text: "How is it going, are you on time?" }, board, "PC-B"), /Target date 2026-12-04 \(14 days left\): at this pace it makes the date/);
    assert.match(statusAnswer({ text: "¿Llegan a tiempo?" }, board, "PC-B"), /faltan 14 días\): a este ritmo llega a la fecha/);
    assert.deepEqual(officeStatus(board, "PC-B").fronts, [{ id: "P-1", title: "API", status: "doing", state: "doing" }]);
    assert.match(autoAnswerPrompt({ request: { id: "R-9", text: "x" }, fronts: [], floor: "PC-B", status: officeStatus(board, "PC-B") }), /A este ritmo: llega a la fecha/);
    // Lo que no pregunta por la marcha no se contesta con el tablero
    for (const t of ["¿Qué formato de fecha usan en la API?", "Necesito el status code del login", "Pasame el contrato de turnos"]) assert.equal(STATUS_QUESTION.test(t), false, t);
    for (const t of ["¿Cómo van con el desarrollo?", "¿Llegan con el tiempo?", "Any progress on the API?"]) assert.equal(STATUS_QUESTION.test(t), true, t);
  } finally {
    clean(base);
  }
});

test("el pedido lleva cómo vestiste a tu Vos: su visita se ve igual en la sala de la otra oficina", async () => {
  const { writeOfficeLook } = await import("../src/lib/office-looks.mjs");
  const { base, a } = twoOffices();
  try {
    writeOfficeLook(a, ".vos", { body: "a", hair: "corto", topColor: "#112233", skin: "#EEBD98", raro: "x" });
    const r = requestFromOffice(a, { text: "¿Cómo vienen?", to: "PC-B", by: A });
    assert.deepEqual(r.look, { body: "a", hair: "corto", skin: "#eebd98", topColor: "#112233" });
    assert.deepEqual(sharedBoard(a).requests[0].look, r.look);
  } finally {
    clean(base);
  }
});

test("la charla de la videollamada: las dos oficinas se escriben mensajes en el pedido hasta que se responde", async () => {
  const { sayInRequest } = await import("../src/board/shared.mjs");
  const { base, a, b } = twoOffices();
  try {
    const r = requestFromOffice(a, { text: "El contrato de turnos", to: "PC-B", by: A });
    sayInRequest(b, r.id, { text: "¿Para qué versión de la API?", by: B });
    sayInRequest(a, r.id, { text: "La 2", by: A });
    const msgs = sharedBoard(a).requests[0].messages;
    assert.deepEqual(msgs.map((m) => [m.by.floor, m.text]), [["PC-B", "¿Para qué versión de la API?"], ["PC-A", "La 2"]]);
    assert.ok(msgs.every((m) => m.at), "con la hora");
    assert.ok(msgs.every((m) => !("busy" in m)), "un mensaje común no lleva la marca");
    // Quien recibía la llamada la cortó: su mensaje lleva la marca, y a la otra oficina le llega (su juego corta la llamada)
    sayInRequest(b, r.id, { text: "Ahora no puedo atender: intentá más tarde.", by: B, busy: true });
    assert.deepEqual(sharedBoard(a).requests[0].messages.at(-1).busy, true);
    // Y la de «atendí la llamada»: con ella, en el juego de quien llamó empieza la llamada
    sayInRequest(b, r.id, { text: "Atendí la llamada.", by: B, accepted: true });
    assert.deepEqual([sharedBoard(a).requests[0].messages.at(-1).accepted, "busy" in sharedBoard(a).requests[0].messages.at(-1)], [true, false]);
    // Cortar la llamada: si el pedido era solo la llamada, con eso queda cerrado (y se sabe que se cortó, no que se respondió)
    const hung = requestFromOffice(a, { text: "Quiere hablar por videollamada.", to: "PC-B", by: A });
    sayInRequest(b, hung.id, { text: "Corté la llamada.", by: B, ended: true });
    const closed = sharedBoard(a).requests.find((x) => x.id === hung.id);
    assert.deepEqual([closed.status, closed.answer.hungUp, closed.answer.by.floor, closed.messages.at(-1).ended], ["answered", true, "PC-B", true]);
    // Una tercera oficina no se mete en un pedido que es entre otras dos
    assert.throws(() => sayInRequest(b, r.id, { text: "hola", by: { account: null, floor: "PC-C" } }), /es entre/);
    assert.throws(() => sayInRequest(b, r.id, { text: "   ", by: B }), /Escribí el mensaje/);
    // Respondido, la charla se termina
    answerRequest(b, r.id, { text: "Está en docs/turnos.md", by: B });
    assert.throws(() => sayInRequest(a, r.id, { text: "¡Gracias!", by: A }), /ya tiene respuesta/);
  } finally {
    clean(base);
  }
});
