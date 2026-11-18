import { test } from "node:test";
import assert from "node:assert/strict";
import { compileTeam } from "../src/team/adapters.mjs";
import { parseTeamYaml } from "../src/team/spec.mjs";
import { buildCaches, codexActivity, codexSandboxArgs, codexServer, parseCodex, toToml } from "../src/run/runners.mjs";
import { mkdirSync as mkdirSync2, mkdtempSync as mkdtempSync2, rmSync as rmSync2 } from "node:fs";
import { tmpdir as tmpdir2 } from "node:os";
import { basename as basename2, join as join2 } from "node:path";
import { parseCodexModels } from "../src/lib/tool-models.mjs";
import { detectUsageLimit } from "../src/run/limits.mjs";

const SKILL = "---\nname: java-api\n---\nUsá DTOs.";
const ctx = {
  baseBody: () => null,
  skillContent: (s) => (s === "java-api" ? SKILL : null),
  skillFiles: (s) => (s === "java-api" ? [{ rel: "SKILL.md", content: SKILL }, { rel: "guia.md", content: "guía" }] : []),
  ruleContent: () => null,
  binding: () => null,
  globalRules: () => [],
};

test("Codex: instrucciones del rol en .codex/agents y skills en .agents/skills", () => {
  const team = parseTeamYaml("version: 1\nname: x\nroles:\n  dev:\n    tool: codex\n    skills: [java-api]\n    access: write\n");
  const { files } = compileTeam(team, ctx);
  const agent = files.find((f) => f.path === ".codex/agents/team-dev.md");
  assert.ok(agent);
  assert.match(agent.content, /\.agents\/skills\/java-api\/SKILL\.md/);
  assert.ok(files.some((f) => f.path === ".agents/skills/java-api/SKILL.md"));
  assert.ok(files.some((f) => f.path === ".agents/skills/java-api/guia.md"), "la skill entera");
});

test("Codex: MCP en TOML sin secretos en la línea de comandos", () => {
  const env = {};
  const http = codexServer(
    { name: "notion", url: "https://mcp.notion.com/mcp", headers: { Authorization: "Bearer ${OPENSOMA_OAUTH_NOTION}", "X-Team": "${TEAM_ID}", "X-Lit": "a" } },
    env,
  );
  assert.deepEqual(http, {
    url: "https://mcp.notion.com/mcp",
    bearer_token_env_var: "OPENSOMA_OAUTH_NOTION",
    http_headers: { "X-Lit": "a" },
    env_http_headers: { "X-Team": "TEAM_ID" },
  });
  process.env.SOMA_TEST_GH = "secreto";
  const stdio = codexServer({ name: "gh", command: "npx", args: ["gh-mcp"], env: { GITHUB_TOKEN: "${SOMA_TEST_GH}", MODE: "ro" } }, env);
  assert.deepEqual(stdio, { command: "npx", args: ["gh-mcp"], env: { MODE: "ro" }, env_vars: ["GITHUB_TOKEN"] });
  assert.equal(env.GITHUB_TOKEN, "secreto", "va por el entorno del proceso");
  assert.doesNotMatch(toToml(stdio), /secreto/);
  assert.equal(toToml({ command: "backlog", args: ["mcp", "--cwd", "C:\\p"] }), '{ "command" = "backlog", "args" = ["mcp", "--cwd", "C:\\\\p"] }');
});

test("Codex: texto final, errores y actividad en vivo", () => {
  const out = [
    '{"type":"thread.started","thread_id":"x"}',
    '{"type":"item.completed","item":{"id":"i0","type":"agent_message","text":"Listo, creé el controller."}}',
    '{"type":"item.completed","item":{"id":"i1","type":"agent_message","text":"RESULTADO: ok"}}',
    '{"type":"turn.completed","usage":{"input_tokens":10,"output_tokens":2}}',
  ].join("\n");
  const r = parseCodex(out);
  assert.equal(r.isError, false);
  assert.match(r.text, /creé el controller\.\nRESULTADO: ok$/);
  const bad = parseCodex(JSON.stringify({ type: "turn.failed", error: { message: "You've hit your usage limit. Try again at 5:32 PM." } }));
  assert.equal(bad.isError, true);
  assert.ok(detectUsageLimit({ ok: false, error: bad.error }), "se detecta el límite del plan");
  const command = '"C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -Command "mvn -q test"';
  assert.deepEqual(codexActivity({ type: "item.started", item: { type: "command_execution", command } }), [{ kind: "tool", text: "$ mvn -q test" }]);
  assert.deepEqual(codexActivity({ type: "item.completed", item: { type: "file_change", changes: [{ path: "src/A.java", kind: "add" }] } }), [
    { kind: "tool", text: "crea src/A.java" },
  ]);
});

test("Codex: modelos del catálogo de la cuenta (sin los ocultos, en su orden)", () => {
  const out = JSON.stringify({
    models: [
      { slug: "b", display_name: "B", priority: 2, visibility: "list" },
      { slug: "x", priority: 1, visibility: "hide" },
      { slug: "a", display_name: "A", description: "rápido", priority: 1, visibility: "list" },
    ],
  });
  assert.deepEqual(parseCodexModels(out).map((m) => [m.id, m.label]), [["a", "A — rápido"], ["b", "B"]]);
});

test("Codex: la entrega (publicar, PR) corre sin sandbox; el resto sigue con el suyo", () => {
  // Corrida real: el pr-publisher en Codex no podía hacer fetch ni push ("FETCH_HEAD: Permission denied") con el
  // proyecto en una subcarpeta del repositorio, y en Windows el sandbox tampoco deja a git abrir sus canales.
  assert.deepEqual(codexSandboxArgs({ access: "write", delivery: true }, true), ["--sandbox", "danger-full-access", "-c", 'approval_policy="never"']);
  assert.deepEqual(codexSandboxArgs({ access: "write" }, true, []), [
    "--sandbox", "workspace-write", "-c", 'approval_policy="never"', "-c", 'windows.sandbox="unelevated"', "-c", "sandbox_workspace_write.network_access=true",
  ]);
  // Corrida real: Maven no pudo bajar una dependencia nueva («AccessDeniedException: …\.m2\repository») y la tarea
  // quedó trabada. Quien escribe puede escribir también en las carpetas de descargas de las herramientas de armado
  assert.deepEqual(codexSandboxArgs({ access: "write" }, false, ["/home/ana/.m2", "/home/ana/.npm"]).slice(-4), ["--add-dir", "/home/ana/.m2", "--add-dir", "/home/ana/.npm"]);
  assert.equal(codexSandboxArgs({ access: "read-only" }, false, ["/home/ana/.m2"]).includes("--add-dir"), false, "solo lectura no gana carpetas");
  assert.equal(codexSandboxArgs({ access: "write", delivery: true }, false, ["/home/ana/.m2"]).includes("--add-dir"), false, "sin sandbox no hace falta");
  assert.equal(codexSandboxArgs({ access: "write" }, true, ["C:\Users\ana\.m2"]).includes("--add-dir"), false, "en Windows no: su sandbox se cuelga preparando carpetas grandes");
  const home = mkdtempSync2(join2(tmpdir2(), "osm-caches-"));
  try {
    mkdirSync2(join2(home, ".m2"));
    mkdirSync2(join2(home, "local", "npm-cache"), { recursive: true });
    assert.deepEqual(buildCaches(home, { LOCALAPPDATA: join2(home, "local") }).map((d) => basename2(d)), [".m2", "npm-cache"], "solo las que existen");
  } finally {
    rmSync2(home, { recursive: true, force: true });
  }
  assert.deepEqual(codexSandboxArgs({ access: "read-only", delivery: true }, false), ["--sandbox", "read-only", "-c", 'approval_policy="never"'], "una entrega de solo lectura no gana permisos");
  // Contenedores: el sandbox no deja llegar a Docker
  assert.deepEqual(codexSandboxArgs({ access: "write", hostAccess: true }, true), ["--sandbox", "danger-full-access", "-c", 'approval_policy="never"']);
  assert.equal(codexSandboxArgs({ access: "read-only", hostAccess: true }, true)[1], "read-only", "solo lectura sigue con sandbox");
});

test("needsHostAccess: el equipo trabaja con contenedores (lo dice el equipo, no un lenguaje)", async () => {
  const { needsHostAccess } = await import("../src/run/engine.mjs");
  const docker = { verify: { command: "docker compose up -d --build --wait" } };
  const maven = { verify: { command: "./mvnw -q -B verify" } };
  assert.equal(needsHostAccess(docker, { id: "ingeniero-plataforma", access: "write" }), true);
  assert.equal(needsHostAccess(docker, { id: "lider-plataforma", access: "read-only" }), false, "solo lectura no");
  assert.equal(needsHostAccess(maven, { id: "dev-backend", access: "write", description: "Implementa el servicio" }), false);
  assert.equal(needsHostAccess(maven, { id: "devops", access: "write", area: "devops" }), true);
  assert.equal(needsHostAccess(maven, { id: "x", access: "write", description: "Arma el docker-compose del stack" }), true);
  assert.equal(needsHostAccess({}, { id: "redactora", access: "write", description: "Redacta los escritos" }), false, "un estudio jurídico no");
});
