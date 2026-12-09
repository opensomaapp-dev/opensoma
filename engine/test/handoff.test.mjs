import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { commandLine, interactiveCommand, readHandoff, sessionFrom, stepDirOf, writeControl } from "../src/run/handoff.mjs";

const tmp = (p) => mkdtempSync(join(tmpdir(), p));
const isWin = process.platform === "win32";

test("sesión de cada herramienta en su salida JSON", () => {
  assert.equal(sessionFrom({ type: "system", subtype: "init", session_id: "c-1" }), "c-1");
  assert.equal(sessionFrom({ type: "thread.started", thread_id: "th-2" }), "th-2");
  assert.equal(sessionFrom({ type: "step_start", part: { sessionID: "ses_3" } }), "ses_3");
  assert.equal(sessionFrom({ type: "item.completed" }), null);
});

test("comando interactivo con los mismos permisos y MCP del paso", () => {
  const step = { tool: "claude-code", agent: "team-dev", cwd: "C:/p", access: "write" };
  const claude = interactiveCommand(step, "claude", ["-p", "msg", "--agent", "team-dev", "--mcp-config", "m.json", "--strict-mcp-config", "--add-dir", "d", "--session-id", "x", "--dangerously-skip-permissions"], "s-1");
  assert.deepEqual(claude.args, ["--resume", "s-1", "--agent", "team-dev", "--mcp-config", "m.json", "--add-dir", "d", "--strict-mcp-config", "--dangerously-skip-permissions"]);

  const codex = interactiveCommand({ ...step, tool: "codex" }, "codex", ["exec", "--json", "--cd", "C:/p", "--sandbox", "workspace-write", "-c", 'approval_policy="never"', "-c", "mcp_servers.opensoma={ x = 1 }", "msg"], "th-2");
  assert.deepEqual(codex.args, ["resume", "th-2", "--cd", "C:/p", "--sandbox", "workspace-write", "-c", "mcp_servers.opensoma={ x = 1 }"], "interactivo: la persona aprueba (sin approval_policy=never)");

  assert.deepEqual(interactiveCommand({ ...step, tool: "opencode" }, "opencode", ["run", "m", "--dir", "C:/p"], "ses_3").args, ["C:/p", "--session", "ses_3"]);
  assert.equal(interactiveCommand({ ...step, tool: "desconocida" }, "x", [], "1"), null);
  assert.equal(commandLine({ exe: "codex", args: ["resume", "th 2", "it's"] }, "linux"), "codex resume 'th 2' 'it'\\''s'");
  assert.equal(commandLine({ exe: "codex", args: ["a&b"] }, "win32"), 'codex ^^^"a^^^&b^^^"', "en Windows, cada argumento escapado para cmd");
});

test("carpeta del paso N", () => {
  const run = tmp("osm-ho-");
  try {
    mkdirSync(join(run, "steps", "003-dev-TASK-1"), { recursive: true });
    assert.match(stepDirOf(run, 3), /003-dev-TASK-1$/);
    assert.equal(stepDirOf(run, 4), null);
  } finally {
    rmSync(run, { recursive: true, force: true });
  }
});

// Codex falso: la primera vez queda trabajando (hasta que lo cortan); al retomar cierra el paso.
const FAKE = `
import { appendFileSync } from "node:fs";
const args = process.argv.slice(2);
appendFileSync(process.env.FAKE_LOG, JSON.stringify(args) + "\\n");
const out = (o) => process.stdout.write(JSON.stringify(o) + "\\n");
if (args[0] === "exec" && args[1] === "resume") {
  out({ type: "item.completed", item: { type: "agent_message", text: "Terminado con la persona\\nRESULTADO: ok" } });
  out({ type: "turn.completed", usage: { input_tokens: 1 } });
} else {
  out({ type: "thread.started", thread_id: "th-42" });
  setInterval(() => {}, 1000);
}
`;

test("tomar el control: corta la herramienta, espera a la persona, retoma la sesión y cierra el paso", { timeout: 60_000 }, async () => {
  const base = tmp("osm-ho-run-");
  const bin = join(base, "bin");
  const stepDir = join(base, "steps", "001-dev");
  const log = join(base, "calls.jsonl");
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, "fake-codex.mjs"), FAKE);
  if (isWin) writeFileSync(join(bin, "codex.cmd"), `@"${process.execPath}" "%~dp0fake-codex.mjs" %*\r\n`);
  else writeFileSync(join(bin, "codex"), `#!/bin/sh\nexec "${process.execPath}" "$(dirname "$0")/fake-codex.mjs" "$@"\n`, { mode: 0o755 });
  const prev = { PATH: process.env.PATH, FAKE_LOG: process.env.FAKE_LOG, POLL: process.env.OPENSOMA_HANDOFF_POLL_MS };
  process.env.PATH = `${bin}${delimiter}${process.env.PATH}`;
  process.env.FAKE_LOG = log;
  process.env.OPENSOMA_HANDOFF_POLL_MS = "100";
  try {
    const { runStep } = await import(`../src/run/runners.mjs?handoff=${Date.now()}`);
    const events = [];
    const running = runStep({
      tool: "codex",
      agent: "team-dev",
      roleId: "dev",
      prompt: "Hacé la tarea",
      promptFile: join(stepDir, "prompt.md"),
      cwd: base,
      boardRoot: base,
      model: null,
      access: "write",
      budgetUsd: null,
      timeoutMs: 50_000,
      logFile: join(stepDir, "output.log"),
      stepDir,
      onHandoff: (h) => events.push(h.status),
    });
    const until = async (cond) => {
      for (let i = 0; i < 300 && !cond(); i++) await new Promise((r) => setTimeout(r, 50));
      assert.ok(cond(), "no pasó a tiempo");
    };
    await until(() => existsSync(log));
    writeControl(stepDir, "takeover");
    await until(() => readHandoff(stepDir)?.status === "persona");
    const h = readHandoff(stepDir);
    assert.equal(h.sessionId, "th-42");
    assert.deepEqual(h.command.args.slice(0, 2), ["resume", "th-42"]);
    writeControl(stepDir, "return");
    const res = await running;
    assert.equal(res.ok, true, res.error);
    assert.match(res.text, /RESULTADO: ok/);
    assert.deepEqual(events, ["persona", "devuelto"]);
    assert.equal(readHandoff(stepDir).status, "devuelto");
    const calls = readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[1].slice(0, 3), ["exec", "resume", "th-42"]);
    assert.ok(calls[1].includes('sandbox_mode="workspace-write"'));
    assert.match(calls[1].at(-1), /tomó el control/);
  } finally {
    process.env.PATH = prev.PATH;
    for (const [k, v] of [["FAKE_LOG", prev.FAKE_LOG], ["OPENSOMA_HANDOFF_POLL_MS", prev.POLL]]) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    rmSync(base, { recursive: true, force: true });
  }
});

test("vigilante: una herramienta que deja de escribir se corta como colgada", { timeout: 60_000 }, async () => {
  const base = tmp("osm-idle-");
  const bin = join(base, "bin");
  mkdirSync(bin, { recursive: true });
  // Arranca, avisa una vez y después no escribe nada más (colgada)
  writeFileSync(join(bin, "fake-codex.mjs"), 'process.stdout.write(JSON.stringify({ type: "thread.started", thread_id: "th-1" }) + "\\n");\nsetInterval(() => {}, 1000);\n');
  if (isWin) writeFileSync(join(bin, "codex.cmd"), `@"${process.execPath}" "%~dp0fake-codex.mjs" %*\r\n`);
  else writeFileSync(join(bin, "codex"), `#!/bin/sh\nexec "${process.execPath}" "$(dirname "$0")/fake-codex.mjs" "$@"\n`, { mode: 0o755 });
  const prevPath = process.env.PATH;
  process.env.PATH = `${bin}${delimiter}${process.env.PATH}`;
  try {
    const { runStep } = await import(`../src/run/runners.mjs?idle=${Date.now()}`);
    const t0 = Date.now();
    const res = await runStep({
      tool: "codex",
      agent: "team-dev",
      roleId: "dev",
      prompt: "x",
      promptFile: join(base, "s", "prompt.md"),
      cwd: base,
      boardRoot: base,
      model: null,
      access: "write",
      budgetUsd: null,
      timeoutMs: 50_000,
      idleMs: 1500,
      logFile: join(base, "s", "output.log"),
    });
    assert.equal(res.ok, false);
    assert.equal(res.idle, true, res.error);
    assert.match(res.error, /colgado/);
    assert.ok(Date.now() - t0 < 20_000, "se cortó por inactividad, no por el tope total");
  } finally {
    process.env.PATH = prevPath;
    rmSync(base, { recursive: true, force: true });
  }
});

test("una herramienta que ya entregó su respuesta y no se cierra: el paso vale, no se da por colgada", { timeout: 60_000 }, async () => {
  const base = tmp("osm-done-");
  const bin = join(base, "bin");
  mkdirSync(bin, { recursive: true });
  // Entrega la respuesta final y el programa queda abierto para siempre (pasó con Cursor en Aurora)
  writeFileSync(
    join(bin, "fake-codex.mjs"),
    'const out = (o) => process.stdout.write(JSON.stringify(o) + "\\n");\n' +
      'out({ type: "thread.started", thread_id: "th-9" });\n' +
      'out({ type: "item.completed", item: { id: "i1", type: "agent_message", text: "Backlog armado.\\nRESULTADO: ok" } });\n' +
      'out({ type: "turn.completed", usage: { input_tokens: 10, output_tokens: 5 } });\n' +
      "setInterval(() => {}, 1000);\n",
  );
  if (isWin) writeFileSync(join(bin, "codex.cmd"), `@"${process.execPath}" "%~dp0fake-codex.mjs" %*\r\n`);
  else writeFileSync(join(bin, "codex"), `#!/bin/sh\nexec "${process.execPath}" "$(dirname "$0")/fake-codex.mjs" "$@"\n`, { mode: 0o755 });
  const prev = { PATH: process.env.PATH, GRACE: process.env.OPENSOMA_DONE_GRACE_MS };
  process.env.PATH = `${bin}${delimiter}${process.env.PATH}`;
  process.env.OPENSOMA_DONE_GRACE_MS = "800";
  try {
    const { runStep } = await import(`../src/run/runners.mjs?done=${Date.now()}`);
    const t0 = Date.now();
    const res = await runStep({
      tool: "codex",
      agent: "team-dev",
      roleId: "dev",
      prompt: "x",
      promptFile: join(base, "s", "prompt.md"),
      cwd: base,
      boardRoot: base,
      model: null,
      access: "write",
      budgetUsd: null,
      timeoutMs: 50_000,
      // Más corto que el tope: si contara como colgada, saltaría esto
      idleMs: 20_000,
      logFile: join(base, "s", "output.log"),
    });
    assert.equal(res.ok, true, res.error);
    assert.equal(res.idle, false);
    assert.equal(res.timedOut, false);
    assert.match(res.text, /RESULTADO: ok/);
    assert.ok(Date.now() - t0 < 15_000, "no esperó a que la dieran por colgada");
  } finally {
    process.env.PATH = prev.PATH;
    if (prev.GRACE === undefined) delete process.env.OPENSOMA_DONE_GRACE_MS;
    else process.env.OPENSOMA_DONE_GRACE_MS = prev.GRACE;
    rmSync(base, { recursive: true, force: true });
  }
});
