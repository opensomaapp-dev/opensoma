const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { QUIET_MS, createRunWatch, noticesFor } = require("../lib/run-watch.cjs");

function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-watch-"));
  const dir = path.join(root, ".opensoma", "runs", "r-0001");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "events.jsonl");
  fs.writeFileSync(file, "");
  const add = (...evs) => fs.appendFileSync(file, evs.map((e) => JSON.stringify(e) + "\n").join(""));
  return { root, add };
}

test("avisa aprobaciones, fin de corrida y herramienta sin sesión, una sola vez; lo de antes no", () => {
  const { root, add } = setup();
  let clock = Date.parse("2026-10-09T10:00:00Z");
  const at = () => new Date(clock).toISOString();
  try {
    add({ at: at(), type: "gate", key: "viejo", message: "de antes de abrir opensoma" });
    const w = createRunWatch(root, { now: () => clock });
    assert.deepEqual(w.tick(), [], "lo que ya había pasado no se avisa");
    add({ at: at(), type: "gate", key: "plan", message: "Aprobá el plan" });
    add({ at: at(), type: "tool_no_session", tool: "codex", role: "dev", task: null, message: "x", hint: "codex login", next: "cursor" });
    const n = w.tick();
    assert.deepEqual(n.map((x) => x.title), ["Aprobación pendiente", "codex: sin sesión iniciada"]);
    assert.equal(n[0].body, "Aprobá el plan");
    assert.match(n[1].body, /codex login\. Sigue con cursor\./);
    assert.deepEqual(w.tick(), [], "no repite");
    // Línea a medio escribir: se lee cuando se completa
    const file = path.join(root, ".opensoma", "runs", "r-0001", "events.jsonl");
    const line = JSON.stringify({ at: at(), type: "run_status", status: "done", reason: "Listo." });
    fs.appendFileSync(file, line.slice(0, 20));
    assert.deepEqual(w.tick(), []);
    fs.appendFileSync(file, line.slice(20) + "\n");
    assert.deepEqual(w.tick().map((x) => [x.title, x.body]), [["Sesión terminada", "Listo."]]);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("un paso sin novedades hace 10 min avisa (en manos de una persona, no)", () => {
  const { root, add } = setup();
  let clock = Date.parse("2026-10-09T10:00:00Z");
  const at = (ms = clock) => new Date(ms).toISOString();
  try {
    const w = createRunWatch(root, { now: () => clock });
    w.tick();
    add({ at: at(), type: "step_started", step: 1, role: "dev", task: "TASK-1", tool: "codex" });
    add({ at: at(), type: "step_started", step: 2, role: "qa", task: "TASK-2", tool: "codex" });
    add({ at: at(), type: "step_handoff", step: 2, role: "qa", task: "TASK-2", tool: "codex" });
    assert.deepEqual(w.tick(), []);
    clock += QUIET_MS - 1000;
    add({ at: at(clock - 60_000), type: "activity", step: 1, role: "dev", kind: "tool", text: "mvn test" });
    clock += 5 * 60 * 1000;
    assert.deepEqual(w.tick(), [], "hubo actividad hace 6 min");
    clock += 5 * 60 * 1000;
    const n = w.tick();
    assert.equal(n.length, 1);
    assert.match(n[0].title, /^dev: sin novedades hace 11 min$/);
    assert.deepEqual(w.tick(), [], "una sola vez por silencio");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("consulta de un agente a la persona: sale un aviso con la pregunta (y va al celular con el id de la consulta)", () => {
  const { root, add } = setup();
  try {
    const w = createRunWatch(root);
    w.tick();
    add({ at: new Date().toISOString(), type: "person_question", id: "abc123def4", from: "redactor", task: null, text: "¿La carta va con membrete?" });
    const n = w.tick();
    assert.equal(n.length, 1);
    assert.equal(n[0].title, "redactor te hace una consulta");
    assert.equal(n[0].body, "¿La carta va con membrete?");
    assert.equal(n[0].question, "abc123def4");
    assert.equal(n[0].key, "r-0001:consulta:abc123def4");
    assert.deepEqual(w.tick(), [], "una sola vez");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("consumo muy alto: avisa la tarea o la sesión cara (las salidas gigantes quedan en la actividad)", () => {
  const n = noticesFor("r1", [
    { type: "consumption_alert", kind: "tarea_cara", task: "TASK-83", text: "TASK-83 ya consumió 19 M tokens: 5 veces lo de siempre." },
    { type: "consumption_alert", kind: "sesion_cara", task: null, text: "La sesión ya consumió 80 M tokens." },
    { type: "consumption_alert", kind: "salida_gigante", task: "TASK-83", text: "Un comando le devolvió 2 MB" },
  ]);
  assert.deepEqual(n.map((x) => [x.key, x.title]), [
    ["r1:consumo:tarea_cara:TASK-83", "TASK-83: consumo muy alto"],
    ["r1:consumo:sesion_cara:", "Sesión con consumo muy alto"],
  ]);
});
