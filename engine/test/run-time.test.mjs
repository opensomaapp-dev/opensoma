import { test } from "node:test";
import assert from "node:assert/strict";
import { workingMs } from "../src/run/run-time.mjs";

const at = (hhmm) => `2026-10-19T${hhmm}:00.000Z`;
const MIN = 60_000;

test("tiempo trabajado: las pausas (detenida, esperando aprobación) no cuentan", () => {
  const events = [
    { type: "run_started", at: at("10:00") },
    { type: "step_started", at: at("10:01") },
    { type: "run_status", status: "stopped", at: at("10:30") }, // 30 min
    { type: "run_status", status: "running", at: at("12:00") }, // la persona la retoma 90 min después
    { type: "gate", at: at("12:10") }, // 10 min
    { type: "gate_resolved", at: at("13:00") },
    { type: "run_status", status: "blocked", at: at("13:20") }, // 20 min
    { type: "run_status", status: "running", at: at("14:00") },
    { type: "run_status", status: "done", at: at("14:05") }, // 5 min
  ];
  assert.equal(workingMs(events), 65 * MIN);
});

test("en curso: el último tramo llega hasta ahora; si el proceso se cortó, hasta el último evento", () => {
  const events = [
    { type: "run_started", at: at("10:00") },
    { type: "activity", at: at("10:20") },
  ];
  assert.equal(workingMs(events, { live: true, now: Date.parse(at("10:45")) }), 45 * MIN);
  assert.equal(workingMs(events, { live: false, now: Date.parse(at("23:00")) }), 20 * MIN);
  assert.equal(workingMs([]), 0);
});

test("estados repetidos no duplican tiempo", () => {
  const events = [
    { type: "run_started", at: at("10:00") },
    { type: "run_status", status: "running", at: at("10:05") }, // ya estaba trabajando
    { type: "run_status", status: "stopped", at: at("10:10") },
    { type: "run_status", status: "stopped", at: at("10:20") }, // ya estaba pausada
  ];
  assert.equal(workingMs(events), 10 * MIN);
});
