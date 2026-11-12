// Pruebas de la observabilidad de las pantallas de la Oficina (stats.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { demoStats, duration, statsFromObservability, timelineOf } from "../stats.ts";
import { applyEvent, createWorld } from "../engine.ts";
import { demoRun } from "../demo.ts";

test("timelineOf: reparte en tramos parejos y acumula", () => {
  const line = timelineOf(
    [
      { at: 0, tokens: 10 },
      { at: 50, tokens: 5 },
      { at: 100, tokens: 20 },
    ],
    4,
  );
  assert.equal(line.length, 4);
  assert.equal(line.at(-1), 35, "al final, todo");
  for (let i = 1; i < line.length; i++) assert.ok(line[i] >= line[i - 1], "nunca baja");
  assert.deepEqual(timelineOf([]), []);
});

test("statsFromObservability: toma lo que dibuja y aguanta datos faltantes", () => {
  const s = statsFromObservability({
    summary: {
      calls: 4,
      failed: 1,
      aiTimeMs: 120_000,
      cacheHitRate: 0.5,
      tokens: { total: 9000 },
      byTool: [{ key: "codex", calls: 4, tokens: { total: 9000 } }],
      bigOutputs: { outputs: 2, top: [{ label: "npm test", count: 2, chars: 300_000 }] },
      performance: {
        tasks: [{ task: "TASK-1", title: "Alta", tokens: 7000, durationMs: 60_000, steps: 3, reworkSteps: 1, failed: 1, done: true }],
        rework: { steps: 1, share: 0.2 },
        byRole: [
          { key: "dev", steps: 3, failed: 1, avgMs: 20_000, rework: 1, tokens: 7000 },
          { key: "—", steps: 1, tokens: 2000 },
        ],
      },
    },
    calls: [
      { at: "2026-11-05T10:00:00Z", role: "dev", tool: "codex", model: "gpt-5", tokens: { total: 2000 } },
      { at: "2026-11-05T10:10:00Z", role: "dev", tool: "codex", model: "auto", tokens: { total: 7000 } },
    ],
  });
  assert.equal(s.real, true);
  assert.equal(s.tokens, 9000);
  assert.deepEqual(s.byRole.map((r) => r.role), ["dev"], "sin el rol vacío");
  assert.equal(s.tasks[0].rework, 1);
  assert.equal(s.timeline.at(-1), 9000);
  assert.equal(s.bigOutputs.count, 2);
  assert.deepEqual(s.agents.dev, { tool: "codex", model: "gpt-5" }, "«auto» no pisa el modelo conocido");
  const vacio = statsFromObservability({});
  assert.equal(vacio.tokens, 0);
  assert.deepEqual(vacio.tasks, []);
});

test("demoStats: números inventados que crecen a medida que el equipo trabaja", () => {
  const { run, events } = demoRun();
  const w = createWorld(run);
  const antes = demoStats(w);
  for (const ev of events) applyEvent(w, ev, { instant: true });
  const despues = demoStats(w);
  assert.equal(despues.real, false);
  assert.ok(despues.tokens > antes.tokens);
  assert.ok(despues.byRole.length >= 6);
  assert.ok(despues.tasks.some((t) => t.done));
  assert.deepEqual(demoStats(w), despues, "siempre los mismos para lo mismo");
  assert.equal(despues.timeline.at(-1), despues.tokens, "el gráfico termina en el total");
});

test("duration: segundos, minutos y horas", () => {
  assert.equal(duration(35_000), "35 s");
  assert.equal(duration(240_000), "4 min");
  assert.equal(duration(80 * 60_000), "1 h 20 min");
});
