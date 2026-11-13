import { test } from "node:test";
import assert from "node:assert/strict";
import { PER_AGENT_MCP, secretsOutOfScope, serverSecrets, withoutSecrets } from "../src/lib/secret-scope.mjs";

const team = {
  mcp: [
    { name: "notion", auth: "oauth", url: "https://mcp.notion.com/mcp" },
    { name: "github", env: { GITHUB_TOKEN: "${GITHUB_TOKEN}" } },
    { name: "sentry", url: "https://sentry.io/mcp?org=${SENTRY_ORG}", headers: { Authorization: "Bearer ${SENTRY_TOKEN}" } },
    { name: "jira", env: { ATLASSIAN_TOKEN: "${ATLASSIAN_TOKEN}", SENTRY_ORG: "${SENTRY_ORG}" } },
    { name: "context7" },
  ],
};
const analista = { id: "analista", mcp: ["notion"] };
const dev = { id: "dev", mcp: ["github", "sentry"] };
const tester = { id: "tester", mcp: [] };

test("las variables de un servidor: su entorno, sus encabezados, su dirección y el token de su login", () => {
  assert.deepEqual([...serverSecrets(team.mcp[0])], ["OPENSOMA_OAUTH_NOTION"]);
  assert.deepEqual([...serverSecrets(team.mcp[1])], ["GITHUB_TOKEN"]);
  assert.deepEqual([...serverSecrets(team.mcp[2])].sort(), ["SENTRY_ORG", "SENTRY_TOKEN"]);
  assert.deepEqual([...serverSecrets(team.mcp[4])], []);
});

test("a cada agente no le llegan las claves de las integraciones de los otros roles", () => {
  assert.deepEqual(secretsOutOfScope(team, analista, "claude-code"), ["ATLASSIAN_TOKEN", "GITHUB_TOKEN", "SENTRY_ORG", "SENTRY_TOKEN"]);
  // El dev tiene sentry: SENTRY_ORG se queda aunque también la use jira (que no es suya)
  assert.deepEqual(secretsOutOfScope(team, dev, "codex"), ["ATLASSIAN_TOKEN", "OPENSOMA_OAUTH_NOTION"]);
  assert.deepEqual(secretsOutOfScope(team, tester, "kiro"), ["ATLASSIAN_TOKEN", "GITHUB_TOKEN", "OPENSOMA_OAUTH_NOTION", "SENTRY_ORG", "SENTRY_TOKEN"], "sin integraciones: ninguna");
  assert.deepEqual(secretsOutOfScope({ mcp: [] }, dev, "claude-code"), []);
  assert.deepEqual(secretsOutOfScope({}, null, "claude-code"), []);
});

test("las herramientas que cargan los MCP de todo el equipo reciben todas (si no, el servidor ajeno falla al conectar)", () => {
  for (const tool of ["opencode", "cursor", "copilot", "gemini", "una-del-catalogo"]) {
    assert.equal(PER_AGENT_MCP.has(tool), false);
    assert.deepEqual(secretsOutOfScope(team, analista, tool), [], tool);
  }
});

test("el entorno del agente sale sin esas variables y con todo lo demás (las claves de las herramientas y de los modelos)", () => {
  const env = { PATH: "/bin", ANTHROPIC_API_KEY: "sk-x", OPENROUTER_API_KEY: "or-x", GITHUB_TOKEN: "gh", SENTRY_TOKEN: "s", SENTRY_ORG: "o", ATLASSIAN_TOKEN: "a", OPENSOMA_OAUTH_NOTION: "n" };
  const out = withoutSecrets(env, secretsOutOfScope(team, analista, "claude-code"));
  assert.deepEqual(out, { PATH: "/bin", ANTHROPIC_API_KEY: "sk-x", OPENROUTER_API_KEY: "or-x", OPENSOMA_OAUTH_NOTION: "n" });
  assert.equal(env.GITHUB_TOKEN, "gh", "el entorno del motor no se toca: el próximo rol las necesita");
  assert.equal(withoutSecrets(env, []), env, "sin nada para sacar, el mismo entorno");
  assert.equal(withoutSecrets(env, null), env);
  // En Windows los nombres no distinguen mayúsculas
  assert.deepEqual(withoutSecrets({ Github_Token: "gh", Path: "x" }, ["GITHUB_TOKEN"]), { Path: "x" });
});
