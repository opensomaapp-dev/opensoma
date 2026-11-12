import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { claudeRateLimit, codexRateLimits, codexRateLimitsFrom, planUsage, projectMonth, projectWindow, recordUsage, usageWarnings } from "../src/run/usage.mjs";

test("Claude Code: el último rate_limit_event del paso → ventanas de 5 horas y semana", () => {
  const stdout = [
    '{"type":"system","subtype":"init"}',
    JSON.stringify({
      type: "rate_limit_event",
      rate_limit_info: { status: "allowed", unifiedWindows: { five_hour: { utilization: 0.42, resetsAt: 1790980633 }, seven_day: { utilization: 0.1, resetsAt: 1791567433 } } },
    }),
    JSON.stringify({ type: "rate_limit_event", rate_limit_info: { status: "allowed_warning", rateLimitType: "five_hour", utilization: 0.86, resetsAt: 1790980633 } }),
    '{"type":"result","result":"RESULTADO: ok"}',
  ].join("\n");
  const r = claudeRateLimit(stdout);
  assert.equal(r.status, "allowed_warning");
  assert.deepEqual(r.windows.five_hour, { usedPercent: 86, resetsAt: 1790980633000 });
  assert.equal(claudeRateLimit('{"type":"result"}'), null);
});

test("Codex: rate_limits de la sesión → ventanas y plan", () => {
  const rl = { primary: { used_percent: 12.5, window_minutes: 300, resets_at: 1790980633 }, secondary: { used_percent: 3, window_minutes: 10080, resets_at: 1791567433 }, plan_type: "plus" };
  assert.deepEqual(codexRateLimitsFrom(rl), {
    plan: "plus",
    windows: { five_hour: { usedPercent: 12.5, resetsAt: 1790980633000 }, seven_day: { usedPercent: 3, resetsAt: 1791567433000 } },
  });
  // Lee la sesión más reciente de hoy
  const home = mkdtempSync(join(tmpdir(), "osm-codexhome-"));
  const d = new Date();
  const dir = join(home, "sessions", String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0"));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "rollout-x.jsonl"), `${JSON.stringify({ type: "event_msg", payload: { type: "token_count", rate_limits: rl } })}\n`);
  assert.equal(codexRateLimits(Date.now() - 60_000, home).plan, "plus");
  rmSync(home, { recursive: true, force: true });
});

test("uso guardado: ventana renovada queda sin dato (no 0%), créditos por mes y avisos ≥ 80%", () => {
  // La carpeta de prueba lleva el número de proceso: si Windows lo repite, puede quedar un uso viejo de otra corrida
  rmSync(join(tmpdir(), `opensoma-test-${process.pid}`, "usage.json"), { force: true });
  const now = Date.parse("2026-10-04T12:00:00Z");
  recordUsage("claude-code", { windows: { five_hour: { usedPercent: 85, resetsAt: now + 3_600_000 }, seven_day: { usedPercent: 40, resetsAt: now - 1000 } } }, now);
  recordUsage("kiro", { credits: 1.25 }, now);
  recordUsage("kiro", { credits: 0.5 }, now);
  const u = planUsage(now);
  assert.equal(u["claude-code"].windows.five_hour.usedPercent, 85);
  assert.equal(u["claude-code"].windows.seven_day.usedPercent, null, "la semana ya se renovó: no se sabe cuánto lleva");
  assert.equal(u["claude-code"].windows.seven_day.renewed, true);
  assert.equal(u.kiro.monthCredits, 1.75);
  const warn = usageWarnings(["claude-code", "codex"], now);
  assert.equal(warn.length, 1);
  assert.match(warn[0].message, /claude-code: 85% usado de la ventana de 5 horas/);
});

test("cuándo se termina cada ventana al ritmo actual (y los créditos del mes)", () => {
  const H = 3_600_000;
  const now = Date.parse("2026-11-04T12:00:00Z");
  // Sin muestras: promedio desde que empezó la ventana (60% en 2 h = 30%/h → faltan 80 min, antes de renovarse en 3 h)
  const avg = projectWindow("five_hour", { usedPercent: 60, resetsAt: now + 3 * H }, [], now);
  assert.deepEqual([avg.basis, avg.perHour, avg.beforeReset, avg.exhaustAt - now], ["ventana", 30, true, 80 * 60_000]);
  assert.equal(avg.soon, false);
  // Con muestras recientes: 10%/h → alcanza hasta renovarse
  const rec = projectWindow("five_hour", { usedPercent: 50, resetsAt: now + 3 * H }, [{ at: now - H, used: 40, resetsAt: now + 3 * H }, { at: now, used: 50, resetsAt: now + 3 * H }], now);
  assert.deepEqual([rec.basis, rec.perHour, rec.beforeReset], ["reciente", 10, false]);
  // Las muestras de una ventana anterior no cuentan; recién empezada (< 10 min) no se proyecta
  assert.equal(projectWindow("five_hour", { usedPercent: 5, resetsAt: now + 5 * H - 5 * 60_000 }, [{ at: now - H, used: 90, resetsAt: now - 10 }], now), null);
  assert.equal(projectWindow("five_hour", { usedPercent: 50, resetsAt: null }, [], now), null, "sin renovación conocida no hay proyección");
  // Créditos: 20 en los primeros 10 días de noviembre → ~60 a fin de mes
  assert.equal(projectMonth(20, Date.parse("2026-11-11T00:00:00Z")), 60);
  assert.equal(projectMonth(5, Date.parse("2026-11-01T10:00:00Z")), null, "menos de un día: todavía no");
});

test("el uso guarda muestras de la ventana actual y planUsage trae la proyección", () => {
  rmSync(join(tmpdir(), `opensoma-test-${process.pid}`, "usage.json"), { force: true });
  const H = 3_600_000;
  const now = Date.parse("2026-11-04T12:00:00Z");
  const resetsAt = now + 3 * H;
  recordUsage("codex", { windows: { five_hour: { usedPercent: 20, resetsAt: now - 1000 } } }, now - 2 * H); // ventana anterior
  recordUsage("codex", { windows: { five_hour: { usedPercent: 30, resetsAt } } }, now - H);
  recordUsage("codex", { windows: { five_hour: { usedPercent: 70, resetsAt } } }, now);
  const w = planUsage(now).codex.windows.five_hour;
  assert.deepEqual([w.usedPercent, w.projection.basis, w.projection.perHour, w.projection.beforeReset], [70, "reciente", 40, true]);
  assert.equal(w.projection.exhaustAt - now, 45 * 60_000);
  assert.equal(w.projection.soon, true, "en menos de una hora");
});
