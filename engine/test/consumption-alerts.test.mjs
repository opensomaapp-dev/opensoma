import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FACTOR, baselineOf, checkStep, createConsumptionWatch } from "../src/run/consumption-alerts.mjs";

const tk = (total) => ({ input: total, cacheRead: 0, cacheWrite: 0, output: 0, reasoning: 0, total });
const e = (over) => ({ source: "sesion", team: "backend", tokens: tk(100), credits: [], costUsd: null, costKind: null, hasTokens: true, day: "2026-10-20", at: "2026-10-20T10:00:00", tool: "codex", role: "dev", stage: "tarea", rework: false, ok: true, durationMs: 1, ...over });

test("lo de siempre: mediana de las tareas terminadas y de las sesiones del mismo equipo, sin la sesión actual", () => {
  const entries = [];
  for (let i = 1; i <= 5; i++) entries.push(e({ ref: `r${i}`, id: `runs/r${i}/steps/001-dev/output.log`, task: "T1", taskDone: true, tokens: tk(i * 100) }));
  entries.push(e({ ref: "otro", team: "legal", id: "runs/otro/steps/001-x/output.log", task: "T9", taskDone: true, tokens: tk(99999) })); // otro equipo
  entries.push(e({ ref: "actual", id: "runs/actual/steps/001-dev/output.log", task: "T5", tokens: tk(700) }));
  entries.push(e({ ref: "actual", id: "runs/actual/steps/002-dev/output.log", task: "T5", tokens: tk(50) })); // el paso que se revisa
  const b = baselineOf(entries, { runId: "actual", team: "backend", beforeStep: 2 });
  assert.deepEqual([b.task, b.session, b.tasksSeen, b.sessionsSeen], [300, 300, 5, 5]);
  assert.deepEqual([b.sessionTokens, b.taskTokens], [700, { T5: 700 }], "lo ya hecho de la sesión, sin el paso actual");
  assert.equal(baselineOf(entries.slice(0, 3), { runId: "x", team: "backend" }).task, null, "con menos de 5 tareas no hay base");
});

test("avisa una vez: tarea y sesión muy por encima de lo de siempre, y cada salida gigante", () => {
  const base = { task: 100, session: 1000, sessionTokens: 0, taskTokens: {} };
  const sent = new Set();
  const step = (n, tokens, big = []) => checkStep(base, sent, { step: n, role: "dev", task: "T1", tool: "codex", tokens, big });
  assert.deepEqual(step(1, 200), [], "el doble todavía no");
  const a = step(2, 150);
  assert.deepEqual(a.map((x) => [x.kind, x.tokens, x.factor]), [["tarea_cara", 350, 3.5]]);
  assert.match(a[0].text, /T1 ya consumió 350 tokens: 4 veces lo que suele costar una tarea/);
  assert.deepEqual(step(3, 100), [], "la misma tarea no avisa dos veces");
  const s = step(4, 3000, [{ label: "mvn verify", chars: 300 * 1024 }]);
  assert.deepEqual(s.map((x) => x.kind), ["salida_gigante", "sesion_cara"]);
  assert.match(s[0].text, /Un comando le devolvió 300 KB a dev \(mvn verify\)/);
  // El mismo comando (aunque con otra ruta) no vuelve a avisar en la sesión; otro comando sí
  assert.deepEqual(step(5, 0, [{ label: "mvn verify -f C:\\proyecto\\pom.xml", chars: 200 * 1024 }]).map((x) => x.kind), ["salida_gigante"]);
  assert.deepEqual(step(6, 0, [{ label: "mvn verify -f D:\\otro\\pom.xml", chars: 200 * 1024 }]), []);
  assert.deepEqual(step(7, 0, [{ label: "mvn verify -f services/a/pom.xml", chars: 200 * 1024 }]), []);
  assert.deepEqual(step(8, 0, [{ label: "npm test", chars: 200 * 1024 }]).map((x) => x.kind), ["salida_gigante"]);
  assert.equal(FACTOR, 3);
});

test("el vigilante del motor: sin la caché de la observabilidad solo avisa de las salidas gigantes", () => {
  const root = mkdtempSync(join(tmpdir(), "osm-avisos-"));
  try {
    const dir = join(root, ".opensoma", "runs", "r1", "steps", "001-dev");
    mkdirSync(dir, { recursive: true });
    const huge = "x".repeat(200 * 1024);
    writeFileSync(join(dir, "output.log"), `$ codex exec\n${JSON.stringify({ type: "item.completed", item: { type: "command_execution", command: "mvn verify", aggregated_output: huge } })}\n`);
    const w = createConsumptionWatch(root, { runId: "r1", team: "backend" });
    const out = w.afterStep({ step: 1, role: "dev", task: "T1", tool: "codex", logFile: join(dir, "output.log") });
    assert.deepEqual(out.map((x) => x.kind), ["salida_gigante"]);
    assert.deepEqual(w.afterStep({ step: 2, role: "dev", task: "T1", tool: "codex", logFile: join(root, "no-existe.log") }), [], "un registro que no está no rompe nada");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
