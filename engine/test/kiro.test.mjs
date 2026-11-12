import { test } from "node:test";
import assert from "node:assert/strict";
import { compileTeam } from "../src/team/adapters.mjs";
import { parseTeamYaml, toolChain } from "../src/team/spec.mjs";
import { createKiroActivity, parseKiro } from "../src/run/runners.mjs";
import { detectUsageLimit } from "../src/run/limits.mjs";

const TEAM = `
version: 1
name: kiro
mcp:
  notion:
    url: https://mcp.notion.com/mcp
    auth: oauth
  github:
    command: npx
    args: ["-y", "@modelcontextprotocol/server-github"]
    env:
      GITHUB_TOKEN: \${GITHUB_TOKEN}
roles:
  analista:
    tool: kiro
    model: auto
    access: write
    mcp: [notion, github]
    produces: [spec]
  arquitecto:
    tool: kiro
    model: claude-sonnet-4.5
    access: read-only
    produces: [arch]
    consumes: [spec]
flow:
  - analista -> arquitecto
`;

const ctx = { baseBody: () => null, skillContent: () => null, ruleContent: () => null, binding: () => null, globalRules: () => [] };

test("Kiro: un agente por rol con su MCP adentro, solo lectura de verdad y secretos como referencia", () => {
  const team = parseTeamYaml(TEAM);
  const { files } = compileTeam(team, ctx);
  const read = (p) => JSON.parse(files.find((f) => f.path === p).content);
  const analista = read(".kiro/agents/team-analista.json");
  const arquitecto = read(".kiro/agents/team-arquitecto.json");

  assert.equal(analista.name, "team-analista");
  assert.deepEqual(analista.tools, ["read", "write", "shell", "@opensoma", "@notion", "@github"]);
  assert.deepEqual(analista.allowedTools, analista.tools);
  assert.equal(analista.model, undefined, "auto = el de Kiro");
  assert.equal(arquitecto.model, "claude-sonnet-4.5");
  assert.deepEqual(arquitecto.tools, ["read", "@opensoma"], "solo lectura: ni write ni shell");

  // Secretos: nunca el valor, siempre ${VAR} (Kiro CLI los toma del entorno)
  assert.equal(analista.mcpServers.github.env.GITHUB_TOKEN, "${GITHUB_TOKEN}");
  assert.equal(analista.mcpServers.notion.headers.Authorization, "Bearer ${OPENSOMA_OAUTH_NOTION}");
  assert.deepEqual(analista.mcpServers.opensoma.args.slice(-1), ["mcp"], "el tablero de opensoma, en la carpeta del proyecto");
  assert.match(analista.prompt, /analista/);
});

test("Kiro y Copilot van al final de la cadena de respaldo (pocos créditos)", () => {
  const team = parseTeamYaml("version: 1\nname: x\nroles:\n  dev:\n    tool: claude-code\n");
  assert.deepEqual(toolChain(team, team.roles[0]), ["claude-code", "codex", "cursor", "opencode", "kiro", "copilot"]);
});

test("Kiro: se lee el texto final, si anduvo y los créditos gastados", () => {
  const out = [
    '{"type":"runStarted","data":{"engine":"v2"}}',
    '{"type":"sessionUpdate","data":{"update":{"sessionUpdate":"agent_message_chunk","content":{"type":"text","text":"Listo"}}}}',
    '{"type":"metadata","data":{"meteringUsage":[{"value":0.05,"unit":"credit"},{"value":0.03,"unit":"credit"}]}}',
    '{"type":"runFinished","data":{"status":"success","stopReason":"end_turn","finalText":"Hice el spec.\\n\\nRESULTADO: ok"}}',
  ].join("\n");
  const r = parseKiro(out);
  assert.equal(r.isError, false);
  assert.equal(r.text, "Hice el spec.\n\nRESULTADO: ok");
  assert.ok(Math.abs(r.credits - 0.08) < 1e-9);

  const bad = parseKiro('{"type":"runFinished","data":{"status":"error","stopReason":"credits","finalText":"You are out of credits for this month"}}');
  assert.equal(bad.isError, true);
  assert.ok(detectUsageLimit({ ok: false, error: bad.error }), "sin créditos se reconoce como plan agotado");
});

test("Kiro: cada herramienta aparece una sola vez en la actividad", () => {
  const act = createKiroActivity();
  const ev = (k, id, title) => ({ type: "sessionUpdate", data: { update: { sessionUpdate: k, toolCallId: id, title } } });
  const got = [ev("tool_call", "a", "Reading spec.md:1"), ev("tool_call_update", "a", "Reading spec.md:1"), ev("tool_call", "b", "Running: @backlog/task_list")]
    .flatMap(act)
    .map((x) => x.text);
  assert.deepEqual(got, ["Reading spec.md:1", "@backlog/task_list"]);
});

test("Kiro: runError del servicio (límite mensual, throttling) se lee y pasa al respaldo", () => {
  const ev = (message) =>
    [
      '{"type":"runStarted","data":{"payloadSchema":"acp","acpProtocolVersion":1,"engine":"v2"}}',
      JSON.stringify({ type: "runError", data: { sessionId: "s", stage: "prompt", message } }),
    ].join("\n");
  const monthly = parseKiro(ev("Internal error (code -32603): Encountered an error in the response stream: The monthly usage limit has been reached (request_id: 1e25)"));
  assert.equal(monthly.isError, true);
  assert.match(monthly.error, /^Kiro: Encountered an error .*monthly usage limit has been reached/);
  assert.ok(detectUsageLimit({ ok: false, error: monthly.error }), "límite mensual = plan agotado → failover");

  const throttled = parseKiro(ev("Internal error (code -32603): Encountered an error in the response stream: The request was throttled by the service (request_id: 33f9)"));
  assert.ok(detectUsageLimit({ ok: false, error: throttled.error }), "throttling → failover, no reintentar en Kiro");

  const act = createKiroActivity();
  assert.match(act(JSON.parse(ev("The monthly usage limit has been reached").split("\n")[1]))[0].text, /^Kiro: The monthly usage limit/);
});
