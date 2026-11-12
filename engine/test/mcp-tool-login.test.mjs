import { test } from "node:test";
import assert from "node:assert/strict";
import { parseTeamYaml } from "../src/team/spec.mjs";
import { acceptedTools, needsToolLogin, parseLoginStatus } from "../src/lib/mcp-tool-login.mjs";
import { withOAuthHeader } from "../src/lib/mcp-oauth.mjs";
import { claudeMcpServer, codexServer } from "../src/run/runners.mjs";

// Figma solo registra clientes OAuth de su lista (a opensoma le responde 403): cada herramienta inicia sesión por su
// cuenta y opensoma solo les pasa la dirección del servidor.

const team = (auth) => `version: 1
name: ux
mcp:
  figma:
    url: https://mcp.figma.com/mcp
${auth ? `    auth: ${auth}\n` : ""}roles:
  disenador:
    tool: claude-code
    mcp: [figma]
    description: Diseña
`;

test("auth: tool se acepta, y Figma va siempre con el login de cada herramienta aunque diga oauth", () => {
  assert.equal(parseTeamYaml(team("tool")).mcp[0].auth, "tool");
  assert.equal(parseTeamYaml(team("oauth")).mcp[0].auth, "tool", "team.yaml de antes o de un pack con oauth");
  assert.equal(parseTeamYaml(team(null)).mcp[0].auth, null);
  assert.throws(() => parseTeamYaml(team("otra")), /auth solo puede ser/);
  assert.equal(needsToolLogin("https://mcp.figma.com/mcp"), true);
  assert.equal(needsToolLogin("https://mcp.notion.com/mcp"), false);
  assert.deepEqual(acceptedTools("https://mcp.figma.com/mcp"), ["claude-code", "cursor", "codex"]);
});

test("con auth: tool los pasos reciben solo la dirección (sin token de opensoma)", () => {
  const [m] = parseTeamYaml(team("tool")).mcp;
  assert.deepEqual(withOAuthHeader(m), m);
  assert.deepEqual(claudeMcpServer(m), { type: "http", url: "https://mcp.figma.com/mcp" });
  assert.deepEqual(codexServer(m), { url: "https://mcp.figma.com/mcp" });
});

test("estado del login de cada herramienta, leído de su salida", () => {
  // claude mcp get figma
  assert.equal(parseLoginStatus("claude-code", "figma", "figma:\n  Scope: Local config\n  Status: ! Needs authentication\n"), "login");
  assert.equal(parseLoginStatus("claude-code", "figma", "figma:\n  Status: ✓ Connected\n"), "connected");
  assert.equal(parseLoginStatus("claude-code", "figma", 'No MCP server named "figma". Configured servers: x'), "login");
  // cursor-agent mcp list
  assert.equal(parseLoginStatus("cursor", "figma", "figma: requires_authentication"), "login");
  assert.equal(parseLoginStatus("cursor", "figma", "figma: not loaded (needs approval)"), "login");
  assert.equal(parseLoginStatus("cursor", "figma", "figma: ready"), "connected");
  assert.equal(parseLoginStatus("cursor", "figma", "No MCP servers configured"), "login");
  // codex mcp list
  const codex = (auth) => `Name   Url                        Bearer Token Env Var  Status   Auth\nfigma  https://mcp.figma.com/mcp  -                     enabled  ${auth}`;
  assert.equal(parseLoginStatus("codex", "figma", codex("Not logged in")), "login");
  assert.equal(parseLoginStatus("codex", "figma", codex("OAuth")), "connected");
});
