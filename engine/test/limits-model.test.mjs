import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { clearExhausted, detectUsageLimit, exhaustedTools, limitKey } from "../src/run/limits.mjs";

// Lo que devolvió OpenRouter en la prueba real (corrida 20261009-143b)
const OPENROUTER_429 =
  '{"name":"APIError","data":{"message":"[Poolside] poolside/laguna-s-2.1:free is temporarily rate-limited upstream. Please retry shortly, or add your own key to accumulate your rate limits","statusCode":429,"isRetryable":true}}';

test("límite momentáneo de OpenRouter: se espera un par de minutos (no una hora)", () => {
  const now = new Date("2026-10-09T20:00:00Z");
  const lim = detectUsageLimit({ ok: false, error: OPENROUTER_429 }, now);
  assert.equal(lim.transient, true);
  assert.ok(lim.until - now.getTime() <= 5 * 60 * 1000);
  const plan = detectUsageLimit({ ok: false, error: "Claude AI usage limit reached|1790870400" }, now);
  assert.equal(plan.transient, undefined, "un plan agotado con hora de renovación no es momentáneo");
});

// Corrida real 20261018-4d00: cupo diario de modelos gratis agotado. OpenRouter igual dice "isRetryable": true y el
// motor esperaba 2 minutos y reintentaba OpenCode (rehaciendo 16 minutos de trabajo) en vez de pasar al respaldo.
const OPENROUTER_DIARIO = String.raw`{"name":"APIError","data":{"message":"Rate limit exceeded: free-models-per-day. Add 10 credits to unlock 1000 free model requests per day","statusCode":429,"isRetryable":true,"responseHeaders":{"access-control-allow-origin":"*","x-ratelimit-limit":"50","x-ratelimit-remaining":"0","x-ratelimit-reset":"1792454400000"},"responseBody":"{\"error\":{\"message\":\"Rate limit exceeded: free-models-per-day.\",\"code\":429,\"metadata\":{\"headers\":{\"X-RateLimit-Limit\":\"50\",\"X-RateLimit-Remaining\":\"0\",\"X-RateLimit-Reset\":\"1792454400000\"}}}}"}}`;

test("cupo diario de OpenRouter: no es momentáneo, queda sin uso hasta su renovación (y el paso pasa al respaldo)", () => {
  const now = new Date("2026-10-19T03:23:36Z");
  const lim = detectUsageLimit({ ok: false, error: OPENROUTER_DIARIO }, now);
  assert.equal(lim.transient, undefined, "aunque diga isRetryable");
  assert.equal(new Date(lim.until).toISOString(), "2026-10-20T00:00:00.000Z", "la hora que informa X-RateLimit-Reset");
  // Solo el encabezado (escapado dentro del cuerpo) y en segundos también sirve
  const escaped = detectUsageLimit({ ok: false, error: String.raw`429 {\"X-RateLimit-Reset\":\"1792454400\"} too many requests "isRetryable":true` }, now);
  assert.equal(escaped.transient, undefined, "se renueva lejos: no es momentáneo");
  assert.equal(new Date(escaped.until).toISOString(), "2026-10-20T00:00:00.000Z");
  // Un límite momentáneo de verdad sigue siendo momentáneo
  assert.equal(detectUsageLimit({ ok: false, error: OPENROUTER_429 }, now).transient, true);
});

test("qué queda agotado: el modelo de OpenRouter, no toda la herramienta", () => {
  assert.equal(limitKey("opencode", "openrouter/poolside/laguna-s-2.1:free"), "opencode@openrouter/poolside/laguna-s-2.1:free");
  assert.equal(limitKey("opencode", "ollama/qwen3:4b"), "opencode");
  assert.equal(limitKey("claude-code", null), "claude-code");
});

const TEAM = `
version: 1
name: or
versioning: carpeta
roles:
  redactor:
    tool: opencode
    model: openrouter/poolside/laguna-s-2.1:free
    fallback: [codex]
    access: write
    produces: [texto]
`;

async function runWith(answers) {
  const root = mkdtempSync(join(tmpdir(), "osm-limits-"));
  writeFileSync(join(root, "team.yaml"), TEAM);
  const { createEngine } = await import("../src/run/engine.mjs");
  const seen = [];
  let i = 0;
  const engine = createEngine(root, {
    runStep: async (step) => {
      seen.push(`${step.tool}${step.model ? `:${step.model}` : ""}`);
      const a = answers[i++] ?? "ok";
      if (a === "ok") return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      return { ok: false, text: "", error: a, costUsd: 0, durationMs: 1 };
    },
  });
  try {
    const s = await engine.start("Redactar", { id: `lm${Date.now()}` });
    return { s, seen };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("límite momentáneo: reintenta el mismo modelo en vez de pasar al respaldo", { timeout: 60_000 }, async () => {
  process.env.OPENSOMA_TRANSIENT_WAIT_MS = "50";
  const { s, seen } = await runWith([OPENROUTER_429, "ok"]);
  assert.equal(s.status, "done", s.reason);
  assert.deepEqual(seen, ["opencode:openrouter/poolside/laguna-s-2.1:free", "opencode:openrouter/poolside/laguna-s-2.1:free"]);
  assert.deepEqual(Object.keys(exhaustedTools()), [], "no queda nada marcado agotado");
});

test("límite del modelo que sigue: pasa al respaldo y queda agotado ese modelo, no OpenCode", { timeout: 60_000 }, async () => {
  process.env.OPENSOMA_TRANSIENT_WAIT_MS = "50";
  const daily = "Rate limit exceeded: free-models-per-day. Add credits to increase the limit.";
  const { s, seen } = await runWith([daily, "ok"]);
  assert.equal(s.status, "done", s.reason);
  assert.deepEqual(seen, ["opencode:openrouter/poolside/laguna-s-2.1:free", "codex"]);
  assert.deepEqual(Object.keys(exhaustedTools()), ["opencode@openrouter/poolside/laguna-s-2.1:free"]);
  clearExhausted("opencode@openrouter/poolside/laguna-s-2.1:free");
});
