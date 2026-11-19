// Resumen de un proyecto para la pantalla de inicio de opensoma (sesiones, tareas y consumo de los últimos días)
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { attentionOf, dailyRows, projectOverview, workingNow } from "../src/run/projects-overview.mjs";

function run(root, id, state) {
  mkdirSync(join(root, ".opensoma", "runs", id), { recursive: true });
  writeFileSync(join(root, ".opensoma", "runs", id, "state.json"), JSON.stringify(state));
}

test("projectOverview: cuenta sesiones y tareas; una 'running' sin proceso vivo está cortada, no activa", () => {
  const root = mkdtempSync(join(tmpdir(), "soma-resumen-"));
  try {
    run(root, "a", { status: "done", team: "web", order: "Primera\nsegunda línea", createdAt: "2026-10-01T10:00:00Z", tasks: { "TASK-1": { status: "done" }, "TASK-2": { status: "done" } } });
    // El pid 999999 no existe: opensoma se cerró mientras trabajaba
    run(root, "b", { status: "running", pid: 999999, team: "api", order: "Cortada", createdAt: "2026-10-02T10:00:00Z", tasks: { "TASK-3": { status: "running" } } });
    run(root, "c", { status: "waiting_approval", team: "api", order: "Espera", createdAt: "2026-10-03T10:00:00Z", tasks: {} });
    run(root, "d", { status: "running", pid: process.pid, team: "web", order: "Trabaja", createdAt: "2026-10-04T10:00:00Z", tasks: { "TASK-4": { status: "pending" } } });

    const o = projectOverview(root, { days: 7, now: new Date("2026-10-05T12:00:00") });
    assert.equal(o.sessions.total, 4);
    assert.equal(o.sessions.active, 2, "la que espera aprobación y la que trabaja con su proceso vivo");
    assert.equal(o.sessions.withProblems, 1, "la cortada cuenta como detenida");
    assert.deepEqual(o.sessions.teams.sort(), ["api", "web"]);
    assert.equal(o.sessions.last.title, "Trabaja");
    assert.deepEqual(o.tasks, { done: 2, total: 4 });
    // Sin registros de pasos: consumo en cero, con un valor por día del rango
    assert.equal(o.days.length, 7);
    assert.equal(o.days.at(-1), "2026-10-05");
    assert.deepEqual(o.consumption.byDay, [0, 0, 0, 0, 0, 0, 0]);
    assert.equal(o.consumption.tokens, 0);
    assert.deepEqual(o.daily, []);
    // Las que trabajan ahora, con su avance (la que espera aprobación y la que corre con su proceso vivo)
    assert.deepEqual(
      o.current.map((c) => [c.id, c.status, c.tasksDone, c.tasksTotal]),
      [
        ["d", "running", 0, 1],
        ["c", "waiting_approval", 0, 0],
      ],
    );
    // Sesiones con su día, para filtrar por período en la pantalla
    assert.deepEqual(
      o.runs.map((r) => [r.day, r.active]),
      [["2026-10-04", true], ["2026-10-03", true], ["2026-10-02", false], ["2026-10-01", false]],
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("dailyRows: agrupa el consumo por día y herramienta, con tokens por tipo, errores y créditos", () => {
  const tokens = (total, input, output) => ({ total, input, output, cacheRead: 0, cacheWrite: 0, reasoning: 0 });
  const rows = dailyRows([
    { day: "2026-10-02", tool: "codex", tokens: tokens(100, 80, 20), ok: true, durationMs: 1000, credits: [] },
    { day: "2026-10-02", tool: "codex", tokens: tokens(50, 40, 10), ok: false, durationMs: 500, credits: [] },
    { day: "2026-10-01", tool: "kiro", tokens: tokens(0, 0, 0), ok: true, durationMs: 2000, credits: [{ unit: "créditos de Kiro", amount: 1.5 }] },
  ]);
  assert.deepEqual(rows, [
    { d: "2026-10-01", t: "kiro", tok: 0, in: 0, out: 0, cr: 0, cw: 0, calls: 1, fail: 0, ms: 2000, st: 0, rw: 0, cred: { "créditos de Kiro": 1.5 } },
    { d: "2026-10-02", t: "codex", tok: 150, in: 120, out: 30, cr: 0, cw: 0, calls: 2, fail: 1, ms: 1500, st: 0, rw: 0, cred: {} },
  ]);
});

test("workingNow: los pasos que arrancaron y no terminaron (varios en paralelo); si la sesión se detuvo, ninguno", () => {
  const dir = mkdtempSync(join(tmpdir(), "soma-trabajando-"));
  const ev = (o) => JSON.stringify({ at: "2026-10-05T10:00:00Z", ...o });
  try {
    writeFileSync(
      join(dir, "events.jsonl"),
      [
        ev({ type: "step_started", step: 1, role: "lider", tool: "codex", task: null }),
        ev({ type: "step_finished", step: 1, role: "lider" }),
        ev({ type: "step_started", step: 2, role: "dev", tool: "claude-code", task: "TASK-1" }),
        ev({ type: "activity", step: 2, text: "step_started en un texto no cuenta" }),
        ev({ type: "step_started", step: 3, role: "dev", tool: "cursor", task: "TASK-2" }),
      ].join("\n"),
    );
    assert.deepEqual(
      workingNow(dir).map((w) => [w.role, w.tool, w.task]),
      [
        ["dev", "claude-code", "TASK-1"],
        ["dev", "cursor", "TASK-2"],
      ],
    );
    writeFileSync(join(dir, "events.jsonl"), [ev({ type: "step_started", step: 1, role: "dev", tool: "codex" }), ev({ type: "run_status", status: "stopped" })].join("\n"));
    assert.deepEqual(workingNow(dir), []);
    assert.deepEqual(workingNow(join(dir, "no-existe")), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("projectOverview: una carpeta sin sesiones no falla", () => {
  const root = mkdtempSync(join(tmpdir(), "soma-resumen-"));
  try {
    const o = projectOverview(root);
    assert.equal(o.sessions.total, 0);
    assert.equal(o.sessions.last, null);
    // Su equipo por defecto (por él se reconoce a la PC en el celular): sin equipo, nada
    assert.equal(o.defaultTeam, null);
    writeFileSync(join(root, "team.yaml"), ["version: 1", "name: backend", "versioning: carpeta", "roles:", "  dev:", "    tool: claude-code", "    access: write", ""].join("\n"));
    assert.equal(projectOverview(root).defaultTeam, "backend");
    assert.equal(o.days.length, 30);
    assert.equal(o.lastAt, null);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("attentionOf: aprobaciones, consultas sin responder, frenadas recientes y consumo muy alto del último día", () => {
  const root = mkdtempSync(join(tmpdir(), "osm-atencion-"));
  try {
    const now = Date.parse("2026-11-04T12:00:00Z");
    const H = 3_600_000;
    const iso = (ms) => new Date(ms).toISOString();
    const runs = [
      { id: "r-espera", status: "waiting_approval", title: "Alta de usuarios", updatedAt: iso(now - H) },
      { id: "r-error", status: "failed", title: "Login", updatedAt: iso(now - 5 * H) },
      { id: "r-vieja", status: "failed", title: "Vieja", updatedAt: iso(now - 5 * 24 * H) }, // hace 5 días: ya no molesta
      { id: "r-ok", status: "done", title: "Reporte", updatedAt: iso(now - 2 * H) },
    ];
    // Una consulta sin responder y una respondida
    const qdir = join(root, ".opensoma", "runs", "r-ok", "consultas");
    mkdirSync(qdir, { recursive: true });
    writeFileSync(join(qdir, "aaaaaaaaaa.json"), JSON.stringify({ id: "aaaaaaaaaa", run: "r-ok", from: "redactor", question: "¿El informe lleva logo?\nDetalle", at: iso(now - 3 * H) }));
    writeFileSync(join(qdir, "bbbbbbbbbb.json"), JSON.stringify({ id: "bbbbbbbbbb", run: "r-ok", from: "dev", question: "ya está", at: iso(now - 4 * H) }));
    writeFileSync(join(qdir, "bbbbbbbbbb.respuesta.json"), JSON.stringify({ text: "sí", at: iso(now - 4 * H) }));
    // Avisos de consumo: uno de hoy (va), una salida gigante (no) y uno viejo (no)
    writeFileSync(
      join(root, ".opensoma", "runs", "r-ok", "events.jsonl"),
      [
        { type: "consumption_alert", kind: "tarea_cara", text: "T1 ya consumió 9 M", at: iso(now - 2 * H) },
        { type: "consumption_alert", kind: "salida_gigante", text: "mvn verify", at: iso(now - 2 * H) },
        { type: "consumption_alert", kind: "sesion_cara", text: "vieja", at: iso(now - 30 * H) },
      ]
        .map((e) => JSON.stringify(e))
        .join("\n"),
    );
    const a = attentionOf(root, runs, now);
    assert.deepEqual(
      a.map((x) => [x.kind, x.run]),
      [
        ["aprobacion", "r-espera"],
        ["consumo", "r-ok"],
        ["consulta", "r-ok"],
        ["frenada", "r-error"],
      ],
      "las más nuevas primero",
    );
    assert.equal(a.find((x) => x.kind === "consulta").text, "redactor pregunta: ¿El informe lleva logo?");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("dailyRows: separa los tokens de pasos de sesión y los de retrabajo (para comparar proyectos)", () => {
  const tk = (total) => ({ input: total, cacheRead: 0, cacheWrite: 0, output: 0, reasoning: 0, total });
  const rows = dailyRows([
    { day: "2026-11-01", tool: "codex", source: "sesion", rework: false, tokens: tk(100), ok: true, credits: [] },
    { day: "2026-11-01", tool: "codex", source: "sesion", rework: true, tokens: tk(40), ok: true, credits: [] },
    { day: "2026-11-01", tool: "codex", source: "chat", rework: false, tokens: tk(7), ok: true, credits: [] },
  ]);
  assert.deepEqual([rows[0].tok, rows[0].st, rows[0].rw], [147, 140, 40]);
});
