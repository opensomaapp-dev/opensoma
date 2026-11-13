// Con qué cuenta está cada herramienta (opensoma la muestra para ver de dónde salen los créditos)
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.OPENSOMA_HOME = mkdtempSync(join(tmpdir(), "soma-home-"));
const { codexAccount } = await import("../src/run/runners.mjs");
const { catalogAccount } = await import("../src/run/doctor.mjs");

test("Codex: correo y plan salen de la parte pública del id_token", () => {
  const dir = mkdtempSync(join(tmpdir(), "codex-"));
  const payload = Buffer.from(JSON.stringify({ email: "alguien@ejemplo.com", "https://api.openai.com/auth": { chatgpt_plan_type: "plus" } })).toString("base64url");
  writeFileSync(join(dir, "auth.json"), JSON.stringify({ tokens: { id_token: `x.${payload}.firma`, access_token: "secreto" } }));
  const prev = process.env.CODEX_HOME;
  process.env.CODEX_HOME = dir;
  try {
    assert.deepEqual(codexAccount(), { email: "alguien@ejemplo.com", plan: "plus" });
    writeFileSync(join(dir, "auth.json"), "{ roto");
    assert.equal(codexAccount(), null);
  } finally {
    if (prev === undefined) delete process.env.CODEX_HOME;
    else process.env.CODEX_HOME = prev;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("catálogo: la cuenta sale de la salida de la herramienta, de un archivo o de una clave cargada", () => {
  // La "herramienta" es node, que imprime lo mismo que `kilo profile`
  const script = ["-e", "console.log('Name: Alguien\\nEmail: alguien@ejemplo.com\\nTeam: Personal')"];
  const fromOutput = { account: { args: script, pattern: "^\\s*Email:\\s*(\\S+)" } };
  assert.equal(catalogAccount(fromOutput, process.execPath), "alguien@ejemplo.com");

  const dir = mkdtempSync(join(tmpdir(), "cuenta-"));
  try {
    const file = join(dir, "google_accounts.json");
    writeFileSync(file, JSON.stringify({ active: "otra@ejemplo.com", old: [] }));
    assert.equal(catalogAccount({ account: { secret: "SOMA_PRUEBA_SIN_CLAVE", file, key: "active" } }, process.execPath), "otra@ejemplo.com");
    // Con la clave cargada, manda la clave (es lo que usa opensoma al correr la herramienta)
    process.env.SOMA_PRUEBA_CON_CLAVE = "x";
    assert.equal(catalogAccount({ account: { secret: "SOMA_PRUEBA_CON_CLAVE", file, key: "active" } }, process.execPath), "clave de API");
    // Sin datos: no se sabe (no es un error)
    assert.equal(catalogAccount({ account: { file: join(dir, "no-existe.json"), key: "active" } }, process.execPath), null);
    assert.equal(catalogAccount({}, process.execPath), null);
  } finally {
    delete process.env.SOMA_PRUEBA_CON_CLAVE;
    rmSync(dir, { recursive: true, force: true });
    rmSync(process.env.OPENSOMA_HOME, { recursive: true, force: true });
  }
});

test("otra cuenta en la herramienta: no hereda la sesión vencida, el límite ni los créditos de la anterior", async () => {
  const { noteAccount } = await import("../src/run/accounts.mjs");
  const { authFailures, exhaustedTools, markAuthFailure, markExhausted } = await import("../src/run/limits.mjs");
  const { planUsage, recordUsage } = await import("../src/run/usage.mjs");
  const later = Date.now() + 86_400_000;
  // Lo que le pasó a la primera cuenta
  noteAccount("kiro", "vieja@ejemplo.com");
  markAuthFailure("kiro", "sesión vencida");
  markExhausted("kiro", later, "monthly usage limit");
  markExhausted("opencode@openrouter/x:free", later, "free-models-per-day");
  markExhausted("cursor", later, "sin uso");
  recordUsage("kiro", { credits: 86.9 });
  assert.equal(noteAccount("kiro", "vieja@ejemplo.com"), false, "la misma cuenta: queda todo como estaba");
  assert.ok(authFailures().kiro);
  assert.ok(exhaustedTools().kiro);
  assert.equal(noteAccount("kiro", null), false, "si no se sabe la cuenta, no se toca nada");

  assert.equal(noteAccount("kiro", "nueva@ejemplo.com"), true);
  assert.equal(authFailures().kiro, undefined);
  assert.equal(exhaustedTools().kiro, undefined);
  assert.equal(planUsage().kiro, undefined, "los créditos del mes eran de la anterior");
  assert.ok(exhaustedTools().cursor, "las otras herramientas no se tocan");
  assert.ok(exhaustedTools()["opencode@openrouter/x:free"]);
  // Los límites por modelo también son de la cuenta
  noteAccount("opencode", "a@ejemplo.com");
  markExhausted("opencode@openrouter/x:free", later, "free-models-per-day");
  noteAccount("opencode", "b@ejemplo.com");
  assert.equal(exhaustedTools()["opencode@openrouter/x:free"], undefined);
});

test("catálogo: la cuenta de una herramienta lenta se recuerda unos minutos (Qoder)", () => {
  const slow = (email) => ({ id: "lenta-de-prueba", account: { args: ["-e", `console.log('Email: ${email}')`], pattern: "^\\s*Email:\\s*(\\S+)", timeoutMs: 30_000, cacheMinutes: 10 } });
  assert.equal(catalogAccount(slow("primera@ejemplo.com"), process.execPath), "primera@ejemplo.com");
  // Dentro de los 10 minutos no se vuelve a preguntar (aunque ahora diría otra)
  assert.equal(catalogAccount(slow("segunda@ejemplo.com"), process.execPath), "primera@ejemplo.com");
  // Sin cacheMinutes se pregunta siempre
  const fresh = slow("tercera@ejemplo.com");
  delete fresh.account.cacheMinutes;
  assert.equal(catalogAccount(fresh, process.execPath), "tercera@ejemplo.com");
});
