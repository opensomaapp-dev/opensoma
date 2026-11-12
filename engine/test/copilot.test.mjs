import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { compileTeam } from "../src/team/adapters.mjs";
import { parseTeamYaml, toolChain } from "../src/team/spec.mjs";
import { copilotActivity, copilotServer, parseCopilot } from "../src/run/runners.mjs";
import { interactiveCommand } from "../src/run/handoff.mjs";
import { detectUsageLimit } from "../src/run/limits.mjs";

const isWin = process.platform === "win32";
const SKILL = "---\nname: java-api\n---\nUsá DTOs.";
const ctx = {
  baseBody: () => null,
  skillContent: (s) => (s === "java-api" ? SKILL : null),
  skillFiles: (s) => (s === "java-api" ? [{ rel: "SKILL.md", content: SKILL }] : []),
  ruleContent: () => null,
  binding: () => null,
  globalRules: () => [],
};

// Eventos como los de Copilot CLI 1.0.95 (--output-format json), recortados
const OUT = [
  { type: "session.mcp_server_status_changed", data: { serverName: "opensoma", status: "connected" } },
  { type: "assistant.message", data: { content: "", toolRequests: [{ name: "opensoma-task_create" }] } },
  { type: "tool.execution_start", data: { toolName: "opensoma-task_create", toolTitle: "task_create", arguments: { title: "Prueba" } } },
  { type: "tool.execution_start", data: { toolName: "powershell", arguments: { command: "npm test" } } },
  { type: "assistant.message", data: { content: "Voy a revisar", phase: "commentary" } },
  { type: "assistant.message", data: { content: "Listo.\nRESULTADO: ok", phase: "final_answer" } },
  { type: "result", sessionId: "e66cf670-76cf-42f7-901b-94c987046147", exitCode: 0, usage: { premiumRequests: 1 } },
].map((e) => JSON.stringify(e)).join("\n");

test("Copilot: texto final, si anduvo y los premium requests usados", () => {
  assert.deepEqual(parseCopilot(OUT), { text: "Listo.\nRESULTADO: ok", costUsd: null, credits: 1, isError: false, error: undefined });
  const cut = parseCopilot(OUT.split("\n").slice(0, -1).join("\n"));
  assert.equal(cut.isError, true, "sin el evento result no terminó");
  assert.match(cut.error, /sin completar/);
});

test("Copilot: actividad en vivo (herramientas y mensajes)", () => {
  const evs = OUT.split("\n").map((l) => JSON.parse(l));
  const acts = evs.flatMap((e) => copilotActivity(e));
  assert.deepEqual(acts.filter((a) => a.kind === "tool").map((a) => a.text), ["task_create Prueba", "powershell npm test"]);
  assert.ok(acts.some((a) => a.kind === "text" && /Voy a revisar/.test(a.text)));
});

test("Copilot: agentes en .github/agents y skills en .github/skills; va al final del respaldo", () => {
  const team = parseTeamYaml("version: 1\nname: x\nroles:\n  dev:\n    tool: copilot\n    skills: [java-api]\n    access: write\n");
  const { files } = compileTeam(team, ctx);
  const agent = files.find((f) => f.path === ".github/agents/team-dev.agent.md");
  assert.ok(agent, "agente propio de Copilot");
  assert.match(agent.content, /^---\nname: team-dev\ndescription: /);
  assert.match(agent.content, /\.github\/skills\/java-api\/SKILL\.md/);
  assert.ok(files.some((f) => f.path === ".github/skills/java-api/SKILL.md"));
  const other = parseTeamYaml("version: 1\nname: x\nroles:\n  dev:\n    tool: codex\n");
  assert.equal(toolChain(other, other.roles[0]).at(-1), "copilot");
});

test("Copilot: MCP del rol sin secretos en disco; se queda sin créditos → respaldo", () => {
  assert.deepEqual(copilotServer({ name: "n", command: "npx", args: ["x"], env: { TOKEN: "${TOKEN}", OTRO: "${B}" }, headers: {} }), {
    type: "local",
    command: "npx",
    args: ["x"],
    env: { OTRO: "${B}" },
    tools: ["*"],
  });
  assert.ok(detectUsageLimit({ ok: false, error: "You have exceeded your premium requests allowance" }));
});

test("Copilot: tomar el control retoma la sesión con el mismo agente, MCP y solo lectura", () => {
  const step = { tool: "copilot", agent: "team-rev", cwd: "C:/p" };
  const headless = ["-p", "m", "--agent", "team-rev", "--additional-mcp-config", "@C:/r/copilot-mcp.json", "--add-dir", "C:/r", "--allow-all-tools", "--deny-tool", "shell", "--deny-tool", "write", "--session-id", "s1"];
  assert.deepEqual(interactiveCommand(step, "copilot", headless, "s1").args, [
    "--resume", "s1", "--agent", "team-rev", "--additional-mcp-config", "@C:/r/copilot-mcp.json", "--add-dir", "C:/r", "--deny-tool", "shell", "--deny-tool", "write",
  ]);
});

// Copilot falso: anota los argumentos y responde como la CLI real
const FAKE = `
import { appendFileSync } from "node:fs";
appendFileSync(process.env.FAKE_LOG, JSON.stringify(process.argv.slice(2)) + "\\n");
const out = (o) => process.stdout.write(JSON.stringify(o) + "\\n");
out({ type: "assistant.message", data: { content: "Revisado.\\nRESULTADO: ok", phase: "final_answer" } });
out({ type: "result", sessionId: "x", exitCode: 0, usage: { premiumRequests: 1 } });
`;

test("Copilot: un paso de solo lectura corre con su agente, el tablero y sin terminal ni escritura", { timeout: 60_000 }, async () => {
  const base = mkdtempSync(join(tmpdir(), "osm-copilot-"));
  const bin = join(base, "bin");
  const stepDir = join(base, "steps", "001-rev");
  const log = join(base, "calls.jsonl");
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, "fake-copilot.mjs"), FAKE);
  if (isWin) writeFileSync(join(bin, "copilot.cmd"), `@"${process.execPath}" "%~dp0fake-copilot.mjs" %*\r\n`);
  else writeFileSync(join(bin, "copilot"), `#!/bin/sh\nexec "${process.execPath}" "$(dirname "$0")/fake-copilot.mjs" "$@"\n`, { mode: 0o755 });
  const prev = { PATH: process.env.PATH, FAKE_LOG: process.env.FAKE_LOG };
  process.env.PATH = `${bin}${delimiter}${process.env.PATH}`;
  process.env.FAKE_LOG = log;
  try {
    const { runStep } = await import(`../src/run/runners.mjs?copilot=${Date.now()}`);
    const res = await runStep({
      tool: "copilot", agent: "team-rev", roleId: "rev", prompt: "Revisá", promptFile: join(stepDir, "prompt.md"),
      cwd: base, boardRoot: base, model: null, access: "read-only", budgetUsd: null, timeoutMs: 30_000, logFile: join(stepDir, "output.log"),
    });
    assert.equal(res.ok, true, res.error);
    assert.equal(res.credits, 1);
    const args = JSON.parse(readFileSync(log, "utf8").trim().split("\n")[0]);
    const val = (f) => args[args.indexOf(f) + 1];
    assert.equal(val("--agent"), "team-rev");
    assert.ok(args.includes("--allow-all-tools") && args.includes("--no-auto-update"));
    assert.deepEqual(args.filter((a, i) => args[i - 1] === "--deny-tool"), ["shell", "write"]);
    assert.match(val("--session-id"), /^[0-9a-f-]{36}$/, "sesión elegida de antemano (para tomar el control)");
    const mcpFile = val("--additional-mcp-config").slice(1);
    assert.ok(existsSync(mcpFile));
    assert.ok(JSON.parse(readFileSync(mcpFile, "utf8")).mcpServers.opensoma, "el tablero de opensoma");
  } finally {
    process.env.PATH = prev.PATH;
    if (prev.FAKE_LOG === undefined) delete process.env.FAKE_LOG;
    else process.env.FAKE_LOG = prev.FAKE_LOG;
    rmSync(base, { recursive: true, force: true });
  }
});
