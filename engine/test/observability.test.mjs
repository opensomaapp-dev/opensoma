import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { collectConsumption, extractConsumption, headline, previousRange, summarize, toolFromLog, trend, trendByWeek, weekOf } from "../src/run/observability.mjs";

// Muestras con la forma real de cada herramienta (sacadas de sus salidas)
const L = (...objs) => ["$ C:\\npm\\tool.cmd run", "", "--- stdout ---", ...objs.map((o) => JSON.stringify(o)), "--- stderr ---"].join("\n");

test("Claude Code: tokens por modelo (incluidos los auxiliares), costo a precio de API y si es plan o clave", () => {
  const text = L(
    { type: "system", subtype: "init", apiKeySource: "none", model: "claude-sonnet-5" },
    {
      type: "result",
      total_cost_usd: 0.071823,
      duration_api_ms: 5981,
      usage: { input_tokens: 4, cache_creation_input_tokens: 14350, cache_read_input_tokens: 58220, output_tokens: 174, output_tokens_details: { thinking_tokens: 20 } },
      modelUsage: {
        "claude-haiku-4-5": { inputTokens: 966, outputTokens: 13, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: 0.001031 },
        "claude-sonnet-5": { inputTokens: 4, outputTokens: 174, cacheReadInputTokens: 58220, cacheCreationInputTokens: 14350, thinkingTokens: 20, costUSD: 0.070792 },
      },
    },
  );
  const c = extractConsumption("claude-code", text);
  assert.deepEqual(c.tokens, { input: 970, cacheRead: 58220, cacheWrite: 14350, output: 187, reasoning: 20, total: 73727 });
  assert.equal(c.model, "claude-sonnet-5", "el modelo principal (el que más escribió)");
  assert.equal(c.models.length, 2);
  assert.deepEqual([c.costUsd, c.costKind, c.auth], [0.071823, "equivalente-api", "plan"]);
  const api = extractConsumption("claude-code", text.replace('"apiKeySource":"none"', '"apiKeySource":"ANTHROPIC_API_KEY"'));
  assert.deepEqual([api.auth, api.costKind], ["api", "real"], "con clave de API el costo es real");
});

test("Codex: la entrada incluye la caché (se separa para no contarla dos veces); sin costo ni modelo", () => {
  const c = extractConsumption("codex", L({ type: "thread.started" }, { type: "turn.completed", usage: { input_tokens: 170457, cached_input_tokens: 132992, cache_write_input_tokens: 0, output_tokens: 765, reasoning_output_tokens: 24 } }));
  assert.deepEqual(c.tokens, { input: 37465, cacheRead: 132992, cacheWrite: 0, output: 765, reasoning: 24, total: 171222 });
  assert.equal(c.costUsd, null);
  assert.equal(c.model, null);
});

test("Cursor: tokens con la caché aparte; en auto no dice el modelo; trabaja con el plan", () => {
  const c = extractConsumption(
    "cursor",
    L({ type: "system", subtype: "init", apiKeySource: "login", model: "Auto" }, { type: "result", duration_api_ms: 112156, usage: { inputTokens: 22197, outputTokens: 1771, cacheReadTokens: 132992, cacheWriteTokens: 0 } }),
  );
  assert.deepEqual(c.tokens, { input: 22197, cacheRead: 132992, cacheWrite: 0, output: 1771, reasoning: 0, total: 156960 });
  assert.deepEqual([c.model, c.auth, c.costUsd, c.apiDurationMs], ["auto", "plan", null, 112156]);
});

test("OpenCode: suma cada vuelta, el razonamiento va aparte y el costo lo calcula él (0 = gratis)", () => {
  const step = (input, output, reasoning, read, cost) => ({ type: "step_finish", part: { type: "step-finish", tokens: { total: input + output + reasoning + read, input, output, reasoning, cache: { write: 0, read } }, cost } });
  const free = extractConsumption("opencode", L(step(905, 48, 0, 94144, 0), step(2243, 37, 21, 95072, 0)));
  assert.deepEqual(free.tokens, { input: 3148, cacheRead: 189216, cacheWrite: 0, output: 85, reasoning: 21, total: 192470 });
  assert.deepEqual([free.costUsd, free.costKind], [0, "gratis"]);
  const paid = extractConsumption("opencode", L(step(1000, 100, 0, 0, 0.0123), step(500, 50, 0, 0, 0.002)));
  assert.equal(paid.costKind, "calculado");
  assert.ok(Math.abs(paid.costUsd - 0.0143) < 1e-9);
  assert.deepEqual([extractConsumption("ollama", L(step(10, 1, 0, 0, 0))).costKind, extractConsumption("ollama", "").auth], ["gratis", "local"]);
});

test("Kilo y MiMo (variantes de OpenCode) se miden igual: antes sus pasos sumaban cero", () => {
  const step = (input, read) => ({ type: "step_finish", part: { type: "step-finish", tokens: { input, output: 5, reasoning: 0, cache: { write: 0, read } }, cost: 0 } });
  for (const tool of ["kilocode", "mimo"]) {
    const c = extractConsumption(tool, L(step(5957, 80832), step(106, 86784)));
    assert.equal(c.hasTokens, true, tool);
    assert.deepEqual([c.tokens.input, c.tokens.cacheRead], [6063, 167616], tool);
  }
  assert.equal(toolFromLog("$ C:\\npm\\kilo.cmd run hola"), "kilocode");
  assert.equal(toolFromLog("$ C:\\Users\\x\\.mimocode\\bin\\mimo.exe run hola"), "mimo");
});

test("Antigravity: tokens del evento final (la caché y el pensamiento aparte); antes sus pasos sumaban cero", () => {
  const c = extractConsumption(
    "antigravity",
    L(
      { event: "step_update", step_update: { state: "DONE", step_type: "agent_response", usage: { input_tokens: 13562, output_tokens: 270 } } },
      { event: "result", result: { status: "SUCCESS", duration_seconds: 139.5, usage: { input_tokens: 85426, output_tokens: 7341, thinking_tokens: 4940, cache_read_tokens: 603412, total_tokens: 92767 } } },
    ),
  );
  assert.equal(c.hasTokens, true);
  assert.deepEqual([c.tokens.input, c.tokens.cacheRead, c.tokens.output, c.tokens.reasoning], [85426, 603412, 7341, 4940]);
  assert.equal(c.tokens.total, 85426 + 603412 + 7341 + 4940);
  assert.equal(c.apiDurationMs, 139500);
});

test("Copilot: tokens por modelo (la entrada incluye la caché), solicitudes premium, AIU, modelo de auto y líneas", () => {
  const c = extractConsumption(
    "copilot",
    L(
      { type: "session.auto_mode_resolved", data: { chosenModel: "gpt-6-luna" } },
      {
        type: "session.usage_checkpoint",
        data: {
          totalNanoAiu: 792731500,
          totalPremiumRequests: 1,
          providerModelMetrics: [
            {
              modelId: "gpt-6-luna",
              metrics: { usage: { inputTokens: 271147, outputTokens: 3199, cacheReadTokens: 239694, cacheWriteTokens: 31423, reasoningTokens: 1769 }, tokenDetails: { input: { tokenCount: 30 } } },
            },
          ],
        },
      },
      { type: "result", usage: { premiumRequests: 1, totalApiDurationMs: 53732, codeChanges: { linesAdded: 12, linesRemoved: 3 } } },
    ),
  );
  assert.deepEqual(c.tokens, { input: 30, cacheRead: 239694, cacheWrite: 31423, output: 3199, reasoning: 1769, total: 274346 });
  assert.equal(c.model, "gpt-6-luna");
  assert.deepEqual(c.credits, [
    { unit: "solicitudes premium", amount: 1 },
    { unit: "AIU (créditos de IA de Copilot)", amount: 0.7927315 },
  ]);
  assert.deepEqual([c.costUsd, c.apiDurationMs, c.lines], [null, 53732, { added: 12, removed: 3 }]);
});

test("Kiro: solo créditos y uso del contexto (sin tokens)", () => {
  const c = extractConsumption("kiro", L({ type: "metadata", data: { contextUsagePercentage: 1.45 } }, { type: "metadata", data: { contextUsagePercentage: 1.47, meteringUsage: [{ value: 0.06, unit: "credit" }, { value: 0.034, unit: "credit" }], turnDurationMs: 3727 } }));
  assert.equal(c.hasTokens, false);
  assert.deepEqual(c.credits, [{ unit: "créditos de Kiro", amount: 0.094 }]);
  assert.deepEqual([c.contextPct, c.apiDurationMs], [1.47, 3727]);
});

test("herramienta a partir del comando del registro", () => {
  assert.equal(toolFromLog("$ C:\\Users\\x\\.local\\bin\\claude.exe -p --output-format stream-json"), "claude-code");
  assert.equal(toolFromLog("$ C:\\npm\\codex.cmd exec --json"), "codex");
  assert.equal(toolFromLog("$ C:\\Users\\x\\AppData\\Local\\cursor-agent\\agent.cmd -p"), "cursor");
  assert.equal(toolFromLog("$ C:\\npm\\opencode.cmd run --model ollama/qwen3:4b hola"), "ollama");
  assert.equal(toolFromLog("$ kiro-cli chat"), "kiro");
  assert.equal(toolFromLog("$ copilot -p hola"), "copilot");
  assert.equal(toolFromLog("hola"), null);
});

test("proyecto: junta sesiones, chats y arquitecto; resume por día, herramienta y rol; cobertura de cada dato", () => {
  const root = mkdtempSync(join(tmpdir(), "osm-obs-"));
  try {
    const step = join(root, ".opensoma", "runs", "r1", "steps", "001-dev");
    mkdirSync(step, { recursive: true });
    writeFileSync(join(step, "output.log"), L({ type: "turn.completed", usage: { input_tokens: 1000, cached_input_tokens: 800, output_tokens: 50 } }));
    writeFileSync(
      join(root, ".opensoma", "runs", "r1", "events.jsonl"),
      [
        { at: "2026-10-01T10:00:00Z", type: "step_started", step: 1, role: "dev", task: "TASK-1", tool: "codex", model: null },
        { at: "2026-10-01T10:05:00Z", type: "step_finished", step: 1, ok: true, durationMs: 300000 },
      ]
        .map((e) => JSON.stringify(e))
        .join("\n"),
    );
    writeFileSync(join(root, ".opensoma", "runs", "r1", "state.json"), JSON.stringify({ order: "Alta de usuarios", team: "backend" }));
    const chat = join(root, ".opensoma", "chats", "c1", ".pasos", "001");
    mkdirSync(chat, { recursive: true });
    writeFileSync(join(root, ".opensoma", "chats", "c1", "conversacion.json"), JSON.stringify({ tool: "kiro", messages: [{ from: "persona", text: "hola" }] }));
    writeFileSync(join(chat, "output.log"), L({ type: "metadata", data: { meteringUsage: [{ value: 0.5 }] } }));

    const entries = collectConsumption(root);
    assert.equal(entries.length, 2);
    const dev = entries.find((e) => e.source === "sesion");
    assert.deepEqual([dev.role, dev.task, dev.tool, dev.team, dev.refLabel, dev.day], ["dev", "TASK-1", "codex", "backend", "Alta de usuarios", "2026-10-01"]);
    assert.equal(dev.tokens.total, 1050);
    const s = summarize(entries);
    assert.equal(s.calls, 2);
    assert.deepEqual(s.credits, [{ unit: "créditos de Kiro", amount: 0.5 }]);
    assert.deepEqual(s.coverage, { tokens: 0.5, cost: 0, model: 0 });
    assert.equal(s.cacheHitRate, 0.8);
    assert.deepEqual(s.byTool.map((g) => g.key), ["codex", "kiro"]);
    assert.deepEqual(summarize(entries, { from: "2026-10-02" }).calls, entries.filter((e) => e.day >= "2026-10-02").length, "filtra por días");
    // La segunda vez sale de la caché (mismo resultado)
    assert.deepEqual(collectConsumption(root).map((e) => e.tokens.total), entries.map((e) => e.tokens.total));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("el proyecto con sus sesiones: consumo por sesión (con sus chats con roles) y por equipo", () => {
  const tk = (total) => ({ input: total, cacheRead: 0, cacheWrite: 0, output: 0, reasoning: 0, total });
  const e = (over) => ({ tokens: tk(10), credits: [], costUsd: null, costKind: null, hasTokens: true, model: null, day: "2026-10-20", tool: "cursor", role: "x", ok: true, durationMs: 1000, ...over });
  const s = summarize([
    e({ source: "sesion", ref: "r1", refLabel: "Diseño", team: "ux", at: "2026-10-20T10:00:00Z", tokens: tk(100) }),
    e({ source: "chat-rol", ref: "r1", refLabel: "Chat con disenador", team: "ux", at: "2026-10-20T11:00:00Z", tokens: tk(5) }),
    e({ source: "sesion", ref: "r2", refLabel: "Auth API", team: "backend", at: "2026-10-20T12:00:00Z", tokens: tk(50) }),
    e({ source: "chat", ref: "c1", refLabel: "Chat suelto", team: null, at: "2026-10-20T13:00:00Z", tokens: tk(7) }),
  ]);
  assert.deepEqual(s.bySession.map((g) => [g.key, g.label, g.team, g.tokens.total]), [["r2", "Auth API", "backend", 50], ["r1", "Diseño", "ux", 105]]);
  assert.deepEqual(s.byTeam.map((g) => [g.key, g.tokens.total]), [["ux", 105], ["backend", 50]]);
  assert.equal(s.tokens.total, 162, "el total sigue siendo todo el proyecto");
});

test("rendimiento: etapa de cada paso, retrabajo y lo que cuesta una tarea terminada (cualquier área)", () => {
  const root = mkdtempSync(join(tmpdir(), "osm-obs-perf-"));
  try {
    const run = join(root, ".opensoma", "runs", "r1");
    // plan (analista) → TASK-1: dev, revisor devuelve, dev corrige, revisor aprueba → cierre (documentador)
    const steps = [
      [1, "analista", null, 100],
      [2, "dev", "TASK-1", 1000],
      [3, "revisor", "TASK-1", 200],
      [4, "dev", "TASK-1", 600],
      [5, "revisor", "TASK-1", 150],
      [6, "documentador", null, 300],
    ];
    const events = [{ at: "2026-10-01T09:59:00Z", type: "task", task: "TASK-1", title: "Alta de usuarios", status: "pending" }];
    for (const [n, role, task, tokens] of steps) {
      const dir = join(run, "steps", `00${n}-${role}`);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "output.log"), L({ type: "turn.completed", usage: { input_tokens: tokens, cached_input_tokens: 0, output_tokens: 0 } }));
      events.push({ at: `2026-10-01T10:0${n}:00Z`, type: "step_started", step: n, role, task, tool: "codex", model: null, fallback: n === 4 });
      events.push({ at: `2026-10-01T10:0${n}:30Z`, type: "step_finished", step: n, ok: n !== 3, durationMs: 60000 });
    }
    events.push({ at: "2026-10-01T10:06:00Z", type: "task", task: "TASK-1", title: "Alta de usuarios", status: "done" });
    writeFileSync(join(run, "events.jsonl"), events.map((e) => JSON.stringify(e)).join("\n"));
    writeFileSync(join(run, "state.json"), JSON.stringify({ order: "Alta", team: "backend" }));

    const entries = collectConsumption(root);
    const byStep = Object.fromEntries(entries.map((e) => [e.id.match(/00(\d)-/)[1], e]));
    assert.deepEqual([1, 2, 3, 4, 5, 6].map((n) => byStep[n].stage), ["plan", "tarea", "tarea", "tarea", "tarea", "cierre"]);
    assert.deepEqual([1, 2, 3, 4, 5, 6].map((n) => byStep[n].rework), [false, false, false, true, true, false], "repetir el rol en la misma tarea es retrabajo");
    assert.equal(byStep[2].taskTitle, "Alta de usuarios");

    const p = summarize(entries).performance;
    assert.equal(p.steps, 6);
    assert.equal(p.tasksDone, 1);
    assert.deepEqual([p.perDone.tokens, p.perDone.steps, p.perDone.durationMs], [1950, 4, 240000]);
    assert.deepEqual(p.byStage.map((g) => [g.key, g.tokens]), [["plan", 100], ["tarea", 1950], ["cierre", 300]]);
    assert.deepEqual([p.rework.steps, p.rework.tokens], [2, 750]);
    assert.ok(Math.abs(p.rework.share - 750 / 2350) < 1e-9);
    assert.deepEqual(p.tasks.map((x) => [x.task, x.title, x.done, x.steps, x.reworkSteps, x.failed]), [["TASK-1", "Alta de usuarios", true, 4, 2, 1]]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("rendimiento por herramienta y por rol: errores, tiempo por paso, respaldos y tokens por paso", () => {
  const tk = (total) => ({ input: total, cacheRead: 0, cacheWrite: 0, output: 0, reasoning: 0, total });
  const e = (over) => ({ source: "sesion", ref: "r1", refLabel: "S", team: "t", tokens: tk(100), credits: [], costUsd: null, costKind: null, hasTokens: true, model: null, day: "2026-10-20", at: "2026-10-20T10:00:00Z", role: "dev", task: "T1", stage: "tarea", rework: false, fallback: false, ok: true, durationMs: 60000, ...over });
  const s = summarize([
    e({ tool: "opencode", ok: false, durationMs: 120000 }),
    e({ tool: "opencode", tokens: tk(300) }),
    e({ tool: "cursor", fallback: true, rework: true, role: "revisor" }),
    e({ tool: "kiro", hasTokens: false, tokens: tk(0), role: "revisor" }),
    e({ source: "chat", tool: "cursor", role: null, task: null, stage: null }), // un chat no es trabajo de una tarea
  ]);
  const tool = Object.fromEntries(s.performance.byTool.map((g) => [g.key, g]));
  assert.deepEqual([tool.opencode.steps, tool.opencode.failed, tool.opencode.errorRate, tool.opencode.avgMs, tool.opencode.tokensPerStep], [2, 1, 0.5, 90000, 200]);
  assert.deepEqual([tool.cursor.steps, tool.cursor.fallback, tool.cursor.rework], [1, 1, 1], "el chat no cuenta");
  assert.equal(tool.kiro.tokensPerStep, null, "sin tokens informados no se inventa un promedio");
  const role = Object.fromEntries(s.performance.byRole.map((g) => [g.key, g]));
  assert.deepEqual([role.dev.steps, role.revisor.steps, role.revisor.rework], [2, 2, 1]);
});

test("tendencia por semana: tarea terminada, retrabajo, relecturas en la misma sesión y salidas gigantes", () => {
  const tk = (total) => ({ input: total, cacheRead: 0, cacheWrite: 0, output: 0, reasoning: 0, total });
  const e = (day, over) => ({ source: "sesion", ref: "r1", refLabel: "S", team: "t", tokens: tk(100), credits: [], costUsd: null, costKind: null, hasTokens: true, model: null, tool: "codex", role: "dev", task: "T1", stage: "tarea", rework: false, fallback: false, ok: true, durationMs: 1000, bigOutputs: [], day, at: `${day}T10:00:00`, ...over });
  const entries = [
    // semana del 19/10: T1 terminada con retrabajo (300 de 400) y una salida gigante
    e("2026-10-20", { taskDone: true, bigOutputs: [{ label: "mvn verify", chars: 200000 }] }),
    e("2026-10-21", { taskDone: true, rework: true, tokens: tk(300) }),
    // semana del 26/10: T2 terminada, sin retrabajo
    e("2026-10-27", { task: "T2", taskDone: true, tokens: tk(150) }),
    e("2026-10-28", { source: "chat", task: null, stage: null, tokens: tk(50) }),
  ];
  const reads = [
    { run: "r1", path: "spec.md", kind: "read", at: "2026-10-20T10:00:00" },
    { run: "r1", path: "SPEC.md", kind: "read", at: "2026-10-21T10:00:00" }, // la misma, otra vez: relectura
    { run: "r2", path: "spec.md", kind: "read", at: "2026-10-27T10:00:00" }, // otra sesión: no es relectura
    { run: "r2", path: "", kind: "search", at: "2026-10-27T11:00:00" },
  ];
  assert.equal(weekOf("2026-10-25"), "2026-10-19", "domingo es de la semana del lunes anterior");
  const w = trendByWeek(entries, { reads });
  assert.deepEqual(w.map((x) => [x.week, x.tasksDone, x.tokensPerDone, x.reworkShare, x.rereadShare, x.bigOutputs, x.tokens]), [
    ["2026-10-19", 1, 400, 0.75, 0.5, 1, 400],
    ["2026-10-26", 1, 150, 0, 0, 0, 200],
  ]);
  assert.deepEqual(trendByWeek(entries, { from: "2026-10-26", reads }).map((x) => x.week), ["2026-10-26"], "respeta el período");
  // Con dos semanas, por semana; si todo cae en una semana, por día (un proyecto que recién empieza igual ve cómo viene)
  assert.equal(trend(entries, { reads }).unit, "semana");
  const oneWeek = trend(entries, { from: "2026-10-26", reads });
  assert.deepEqual([oneWeek.unit, oneWeek.rows.map((x) => x.week)], ["dia", ["2026-10-27", "2026-10-28"]]);
});

test("comparar con el período anterior del mismo largo", () => {
  assert.deepEqual(previousRange("2026-10-06", "2026-11-04"), { from: "2026-09-06", to: "2026-10-05", days: 30 });
  assert.deepEqual(previousRange("2026-11-01", null, "2026-11-04"), { from: "2026-10-28", to: "2026-10-31", days: 4 }, "sin fin: hasta hoy");
  assert.equal(previousRange(null, null), null, "todo el historial: no hay con qué comparar");
  const tk = (total) => ({ input: total, cacheRead: 0, cacheWrite: 0, output: 0, reasoning: 0, total });
  const s = summarize([{ source: "sesion", ref: "r", tokens: tk(10), credits: [{ unit: "créditos de Kiro", amount: 2 }], costUsd: null, costKind: null, hasTokens: true, day: "2026-10-01", at: "2026-10-01T10:00:00", tool: "kiro", role: "x", task: "T", taskDone: true, stage: "tarea", rework: false, ok: false, durationMs: 1 }]);
  assert.deepEqual(headline(s), { calls: 1, tokens: 10, cacheHitRate: 0, aiTimeMs: 1, failed: 1, credits: { "créditos de Kiro": 2 }, tasksDone: 1, tokensPerDone: 10, reworkShare: 0 });
});

test("salidas gigantes: se detectan con cualquier herramienta y se resumen por comando y rol", async () => {
  const { bigOutputs, summarize, BIG_OUTPUT_CHARS } = await import("../src/run/observability.mjs");
  const huge = "x".repeat(BIG_OUTPUT_CHARS + 10);
  const log = [
    "$ codex exec …",
    // Codex
    JSON.stringify({ type: "item.completed", item: { type: "command_execution", command: "python scripts/verify.py", aggregated_output: huge } }),
    // Claude Code: la herramienta se anuncia antes y la salida llega después con su id
    JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", id: "t1", name: "Bash", input: { command: "mvn -q verify" } }] } }),
    JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t1", content: huge }] } }),
    // OpenCode / Kilo
    JSON.stringify({ type: "tool_use", part: { tool: "bash", state: { input: { command: "npm test" }, output: huge } } }),
    // Una salida chica no cuenta
    JSON.stringify({ type: "item.completed", item: { type: "command_execution", command: "git status", aggregated_output: "ok" } }),
  ].join("\n");
  const found = bigOutputs(log);
  assert.deepEqual(found.map((b) => b.label).sort(), ["mvn -q verify", "npm test", "python scripts/verify.py"]);
  const entry = (role, outs) => ({ tokens: { input: 0, cacheRead: 0, cacheWrite: 0, output: 0, reasoning: 0, total: 0 }, credits: [], day: "2026-10-30", role, tool: "codex", id: role, bigOutputs: outs });
  const s = summarize([entry("tester", found), entry("dev", [found[0]])]);
  assert.equal(s.bigOutputs.outputs, 4);
  assert.equal(s.bigOutputs.calls, 2);
  const top = s.bigOutputs.top.find((g) => g.label === found[0].label.replace(/(?:\.{0,2}\/)?[\w.-]+(?:\/[\w.-]+)+/g, (m) => m.split("/").pop()));
  assert.equal(top.count, 2);
  assert.deepEqual(top.roles.sort(), ["dev", "tester"]);
});
