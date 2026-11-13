import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseTeamYaml, TeamSpecError } from "../src/team/spec.mjs";
import { acquireBuildLock, buildTeam } from "../src/team/build.mjs";

const PACK = resolve(import.meta.dirname, "fixtures", "dev-content");

const TEAM = `
version: 1
name: demo
roles:
  analista:
    tool: claude-code
    base: functional-analyst
    skills: [functional-analyst-openspec]
    produces: [spec]
  dev:
    tool: opencode
    base: feature-executor
    replicas: 2
    consumes: [spec]
    produces: [code]
  reviewer:
    tool: cursor
    base: code-reviewer
    consumes: [code]
    produces: [review]
flow:
  - analista -> dev
  - dev -> reviewer
  - reviewer -> dev: { when: changes_requested }
gates:
  - after: analista
`;

test("valida y normaliza un equipo correcto", () => {
  const t = parseTeamYaml(TEAM);
  assert.equal(t.roles.length, 3);
  assert.equal(t.roles.find((r) => r.id === "dev").access, "write");
  assert.equal(t.roles.find((r) => r.id === "reviewer").access, "read-only");
  assert.deepEqual(t.flow[2], { from: "reviewer", to: "dev", when: "changes_requested" });
  assert.equal(t.limits.maxAttemptsPerTask, 3);
});

test("junta todos los problemas en un solo error", () => {
  const bad = `
version: 2
roles:
  Dev:
    tool: vscode
  qa:
    tool: cursor
    consumes: [nada]
flow:
  - qa -> fantasma
gates:
  - after: nadie
`;
  try {
    parseTeamYaml(bad);
    assert.fail("debió fallar");
  } catch (err) {
    assert.ok(err instanceof TeamSpecError);
    const all = err.problems.join("\n");
    assert.match(all, /version debe ser 1/);
    assert.match(all, /name es obligatorio/);
    assert.match(all, /roles\.Dev: el id debe ser kebab-case/);
    assert.match(all, /flow\[0\]: el rol "fantasma" no existe/);
    assert.match(all, /gates\[0\]: el rol "nadie" no existe/);
    assert.match(all, /roles\.qa\.consumes: nadie produce "nada"/);
  }
});

const LIB = ".opensoma/library";

function makeProject() {
  const dir = mkdtempSync(join(tmpdir(), "opensoma-team-"));
  cpSync(join(PACK, ".opencode"), join(dir, LIB), { recursive: true });
  writeFileSync(join(dir, "team.yaml"), TEAM);
  return dir;
}

test("genera la config de las tres herramientas", () => {
  const dir = makeProject();
  try {
    const r = buildTeam(dir, { frameworkPackRoot: PACK });
    assert.deepEqual(r.conflicts, []);

    const claude = readFileSync(join(dir, ".claude/agents/team-analista.md"), "utf8");
    assert.match(claude, /^---\nname: team-analista\n/);
    assert.match(claude, /skills:\n {2}- functional-analyst-openspec/);
    assert.match(claude, /Protocolo de equipo/);
    assert.match(claude, /aprobación humana/);
    assert.ok(existsSync(join(dir, ".claude/skills/functional-analyst-openspec/SKILL.md")));
    assert.match(JSON.parse(readFileSync(join(dir, ".mcp.json"), "utf8")).mcpServers.opensoma.args.join(" "), /opensoma.mjs mcp/);

    const oc = readFileSync(join(dir, ".opencode/agents/team-dev.md"), "utf8");
    assert.match(oc, /mode: all/);
    assert.match(oc, /Recibís trabajo de: `analista`, `reviewer`/);

    // Cursor: subagente propio (.cursor/agents) de solo lectura, con modelo automático
    const cursor = readFileSync(join(dir, ".cursor/agents/team-reviewer.md"), "utf8");
    assert.match(cursor, /name: team-reviewer/);
    assert.match(cursor, /model: inherit/);
    assert.match(cursor, /readonly: true/);
    assert.match(cursor, /solo lectura/);
    assert.equal(existsSync(join(dir, ".cursor/rules/team-reviewer.mdc")), false, "ya no se generan reglas .mdc");
    assert.ok(JSON.parse(readFileSync(join(dir, ".cursor/mcp.json"), "utf8")).mcpServers.opensoma);

    // La plantilla del framework queda en la biblioteca; en .opencode/ solo los agentes del equipo y sus skills
    assert.ok(existsSync(join(dir, LIB, "agents/feature-executor.md")));
    assert.equal(existsSync(join(dir, ".opencode/agents/feature-executor.md")), false);
    assert.ok(JSON.parse(readFileSync(join(dir, "opencode.json"), "utf8")).mcp.opensoma, "el tablero para OpenCode");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("los agentes de Kiro que Kiro reescribe sola (migración con .bak) no frenan la sesión: se vuelven a generar", () => {
  const dir = makeProject();
  try {
    writeFileSync(join(dir, "team.yaml"), TEAM.replace("tool: claude-code", "tool: kiro"));
    buildTeam(dir, { frameworkPackRoot: PACK });
    const agent = join(dir, ".kiro/agents/team-analista.json");
    const original = readFileSync(agent, "utf8");
    // Lo que hace Kiro al actualizarse: agrega campos, reordena y deja el original como .bak
    const migrated = { ...JSON.parse(original), permissions: {}, kiroUpgrade: { from: 1 } };
    writeFileSync(`${agent}.bak`, original);
    writeFileSync(agent, JSON.stringify(migrated));
    const again = buildTeam(dir, { frameworkPackRoot: PACK });
    assert.deepEqual(again.conflicts, [], "no es una edición de la persona");
    assert.equal(readFileSync(agent, "utf8"), original, "se vuelve a generar");
    // Un agente de otra herramienta editado a mano sigue protegido
    writeFileSync(join(dir, ".opencode/agents/team-dev.md"), "mi versión");
    assert.ok(buildTeam(dir, { frameworkPackRoot: PACK, backupConflicts: false }).conflicts.some((c) => c.includes("team-dev.md")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("no pisa archivos editados a mano y borra lo que ya no corresponde", () => {
  const dir = makeProject();
  try {
    buildTeam(dir, { frameworkPackRoot: PACK });
    const second = buildTeam(dir, { frameworkPackRoot: PACK });
    assert.deepEqual(second.written, []);

    const edited = join(dir, ".opencode/agents/team-dev.md");
    writeFileSync(edited, "mi versión");
    const third = buildTeam(dir, { frameworkPackRoot: PACK, backupConflicts: false });
    assert.equal(readFileSync(edited, "utf8"), "mi versión");
    assert.ok(third.conflicts.some((c) => c.includes("team-dev.md")));

    const forced = buildTeam(dir, { frameworkPackRoot: PACK, force: true });
    assert.ok(forced.written.includes(".opencode/agents/team-dev.md"));

    // Sacar al reviewer: su regla de Cursor se borra
    writeFileSync(
      join(dir, "team.yaml"),
      TEAM.replace(/ {2}reviewer:[\s\S]*?produces: \[review\]\n/, "").replace(/ {2}- dev -> reviewer\n {2}- reviewer -> dev: \{ when: changes_requested \}\n/, ""),
    );
    const fourth = buildTeam(dir, { frameworkPackRoot: PACK });
    assert.ok(fourth.removed.includes(".cursor/agents/team-reviewer.md"));
    assert.equal(existsSync(join(dir, ".cursor/agents/team-reviewer.md")), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("cada rol hereda del pack solo las skills y rules de su agente base", () => {
  const dir = makeProject();
  try {
    // Simula un training pack Java instalado (opensoma add java.zip)
    mkdirSync(join(dir, LIB, "skills/java-feature"), { recursive: true });
    writeFileSync(join(dir, LIB, "skills/java-feature/SKILL.md"), "# java feature");
    mkdirSync(join(dir, LIB, "skills/java-review"), { recursive: true });
    writeFileSync(join(dir, LIB, "skills/java-review/SKILL.md"), "# java review");
    writeFileSync(join(dir, LIB, "rules/stack.md"), "# Stack\nSpring Boot 3");
    writeFileSync(join(dir, LIB, "rules/review-java.md"), "# Review\nMirar N+1");
    writeFileSync(
      join(dir, LIB, "training-bindings.json"),
      JSON.stringify({
        active: {
          "feature-executor": { pack: "java", skills: ["java-feature"], rules: ["stack.md"] },
          "code-reviewer": { pack: "java", skills: ["java-review"], rules: ["review-java.md"] },
        },
      }),
    );
    buildTeam(dir, { frameworkPackRoot: PACK });

    const dev = readFileSync(join(dir, ".opencode/agents/team-dev.md"), "utf8");
    assert.match(dev, /`java-feature`/);
    assert.doesNotMatch(dev, /java-review/);
    // OpenCode recibe sus rules en el agente, como las demás herramientas (y solo sus skills en .opencode/skills)
    assert.match(dev, /### stack\.md[\s\S]*Spring Boot 3/);
    assert.ok(existsSync(join(dir, ".opencode/skills/java-feature/SKILL.md")));

    const reviewer = readFileSync(join(dir, ".cursor/agents/team-reviewer.md"), "utf8");
    assert.match(reviewer, /### review-java\.md[\s\S]*Mirar N\+1/);
    assert.match(reviewer, /### core\.md/, "las rules del framework son para todos");
    assert.doesNotMatch(reviewer, /### stack\.md/, "stack es del dev, no del reviewer");
    assert.doesNotMatch(reviewer, /### training-bindings\.md/);

    const analista = readFileSync(join(dir, ".claude/agents/team-analista.md"), "utf8");
    assert.doesNotMatch(analista, /Spring Boot/, "el analista no recibe rules del stack");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("las herramientas MCP llegan solo a los roles asignados y sin escribir secretos", () => {
  const dir = makeProject();
  try {
    writeFileSync(
      join(dir, "team.yaml"),
      `
version: 1
name: demo
mcp:
  notion:
    command: npx
    args: ["-y", "@notionhq/notion-mcp-server"]
    env: { NOTION_TOKEN: "\${NOTION_TOKEN}" }
roles:
  analista: { tool: claude-code, mcp: [notion], produces: [spec] }
  dev: { tool: opencode, consumes: [spec], produces: [code] }
  qa: { tool: opencode, mcp: [notion], consumes: [code], produces: [qa] }
  reviewer: { tool: cursor, mcp: [notion], consumes: [code], produces: [review] }
`,
    );
    process.env.NOTION_TOKEN = "secreto-que-no-debe-aparecer";
    buildTeam(dir, { frameworkPackRoot: PACK });

    const claudeMcp = JSON.parse(readFileSync(join(dir, ".mcp.json"), "utf8")).mcpServers;
    assert.deepEqual(claudeMcp.notion.env, { NOTION_TOKEN: "${NOTION_TOKEN}" });
    assert.match(readFileSync(join(dir, ".claude/agents/team-analista.md"), "utf8"), /mcpServers:\n {2}- opensoma\n {2}- notion/);

    const oc = JSON.parse(readFileSync(join(dir, "opencode.json"), "utf8")).mcp.notion;
    assert.deepEqual(oc.environment, { NOTION_TOKEN: "{env:NOTION_TOKEN}" });
    assert.deepEqual(oc.command, ["npx", "-y", "@notionhq/notion-mcp-server"]);
    assert.match(readFileSync(join(dir, ".opencode/agents/team-dev.md"), "utf8"), /notion_\*: false/, "dev no tiene Notion");
    assert.doesNotMatch(readFileSync(join(dir, ".opencode/agents/team-qa.md"), "utf8"), /notion_\*: false/);

    const cursor = JSON.parse(readFileSync(join(dir, ".cursor/mcp.json"), "utf8")).mcpServers.notion;
    assert.deepEqual(cursor.env, { NOTION_TOKEN: "${env:NOTION_TOKEN}" });

    for (const f of [".mcp.json", "opencode.json", ".cursor/mcp.json"]) {
      assert.doesNotMatch(readFileSync(join(dir, f), "utf8"), /secreto-que-no-debe-aparecer/);
    }
    // Los secretos (.opensoma) no van a git: con git, en .git/info/exclude (local); sin git, no hace falta nada
    if (existsSync(join(dir, ".git"))) assert.match(readFileSync(join(dir, ".git", "info", "exclude"), "utf8"), /^\.opensoma\/$/m);
    else assert.ok(!existsSync(join(dir, ".gitignore")), "sin git no se crea un .gitignore");
  } finally {
    delete process.env.NOTION_TOKEN;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("un archivo del usuario con el mismo nombre no se pisa", () => {
  const dir = makeProject();
  try {
    mkdirSync(join(dir, ".claude/agents"), { recursive: true });
    writeFileSync(join(dir, ".claude/agents/team-analista.md"), "del usuario");
    const r = buildTeam(dir, { frameworkPackRoot: PACK, backupConflicts: false });
    assert.ok(r.conflicts.some((c) => c.includes("no lo generó opensoma")));
    assert.equal(readFileSync(join(dir, ".claude/agents/team-analista.md"), "utf8"), "del usuario");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("proyecto viejo con la biblioteca en .opencode/: team build la pasa a .opensoma/library", () => {
  const dir = mkdtempSync(join(tmpdir(), "opensoma-team-legacy-"));
  try {
    cpSync(join(PACK, ".opencode"), join(dir, ".opencode"), { recursive: true });
    writeFileSync(join(dir, ".opencode/training-bindings.json"), "{}");
    writeFileSync(
      join(dir, "opencode.json"),
      JSON.stringify({ instructions: [".opencode/rules/core.md", "docs/propio.md"], agent: { planner: { mode: "primary" }, plan: {} }, mcp: { propio: { type: "local" } } }),
    );
    writeFileSync(join(dir, "team.yaml"), TEAM);
    buildTeam(dir, { frameworkPackRoot: PACK });
    assert.ok(existsSync(join(dir, LIB, "agents/feature-executor.md")), "plantillas a la biblioteca");
    assert.ok(existsSync(join(dir, LIB, "training-bindings.json")));
    assert.equal(existsSync(join(dir, ".opencode/agents/feature-executor.md")), false);
    assert.ok(existsSync(join(dir, ".opencode/agents/team-dev.md")), "en .opencode quedan los agentes del equipo");
    const cfg = JSON.parse(readFileSync(join(dir, "opencode.json"), "utf8"));
    assert.deepEqual(cfg.instructions, ["docs/propio.md"], "lo del usuario se conserva");
    assert.equal(cfg.agent.planner, undefined);
    assert.ok(cfg.agent.plan && cfg.mcp.propio && cfg.mcp.opensoma);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("un rol desactivado (enabled: false) queda en el team.yaml, pero el equipo trabaja sin él y el recorrido se reconecta", async () => {
  const { parseTeamYaml } = await import("../src/team/spec.mjs");
  const { planTeam } = await import("../src/run/engine.mjs");
  const t = parseTeamYaml(`version: 1
name: x
roles:
  analista: { tool: cursor, stage: plan, produces: [spec] }
  arquitecto: { tool: cursor, stage: plan, enabled: false, produces: [spec] }
  tech-lead: { tool: codex, stage: plan, produces: [tasks], consumes: [spec] }
  dev: { tool: claude-code, consumes: [tasks], produces: [code] }
  reviewer: { tool: cursor, enabled: false, consumes: [code] }
  documentador: { tool: cursor, stage: close }
flow:
  - analista -> arquitecto
  - arquitecto -> tech-lead
  - tech-lead -> dev
  - dev -> reviewer
  - reviewer -> dev: { when: changes_requested }
gates:
  - after: arquitecto
`);
  assert.deepEqual(t.roles.map((r) => r.id), ["analista", "tech-lead", "dev", "documentador"]);
  assert.deepEqual(t.disabledRoles, ["arquitecto", "reviewer"]);
  assert.deepEqual(t.flow.map((e) => `${e.from}->${e.to}${e.when ? `:${e.when}` : ""}`), ["tech-lead->dev", "analista->tech-lead"]);
  assert.deepEqual(t.gates, [], "la aprobación después del arquitecto se va con él");
  const plan = planTeam(t);
  assert.equal(plan.taskRole, "dev");
  assert.ok(!plan.byId.has("reviewer"));
  // Si se desactiva el que crea las tareas, las crea quien lo precedía
  const t2 = parseTeamYaml(`version: 1
name: y
roles:
  analista: { tool: cursor, stage: plan, produces: [spec] }
  tech-lead: { tool: codex, stage: plan, enabled: false, produces: [tasks], consumes: [spec] }
  dev: { tool: claude-code, consumes: [tasks], produces: [code] }
flow:
  - analista -> tech-lead
  - tech-lead -> dev
`);
  assert.deepEqual(t2.roles.find((r) => r.id === "analista").produces, ["spec", "tasks"]);
  assert.deepEqual(t2.flow.map((e) => `${e.from}->${e.to}`), ["analista->dev"]);
  assert.throws(() => parseTeamYaml("version: 1\nname: z\nroles:\n  a: { tool: cursor, enabled: false }\n"), /todos los roles están desactivados/);
});

test("en la app y las sesiones nada frena: lo ajeno o editado se copia a .opensoma/respaldo y se regenera", () => {
  const dir = makeProject();
  try {
    buildTeam(dir, { frameworkPackRoot: PACK });
    const agent = join(dir, ".opencode/agents/team-dev.md");
    const generated = readFileSync(agent, "utf8");
    writeFileSync(agent, "mi versión");
    // Un agente que escribió otra versión de opensoma sin anotarlo en el registro
    const lockPath = join(dir, ".opensoma/team.lock.json");
    const lock = JSON.parse(readFileSync(lockPath, "utf8"));
    delete lock.files[".opencode/agents/team-dev.md"];
    writeFileSync(lockPath, JSON.stringify(lock));
    const r = buildTeam(dir, { frameworkPackRoot: PACK });
    assert.deepEqual(r.conflicts, []);
    assert.ok(r.backedUp.includes(".opencode/agents/team-dev.md"));
    assert.equal(readFileSync(agent, "utf8"), generated, "se vuelve a generar");
    assert.equal(readFileSync(join(dir, r.backupDir, ".opencode/agents/team-dev.md"), "utf8"), "mi versión", "y no se pierde");
    // Ya quedó anotado: el próximo armado no copia nada
    assert.deepEqual(buildTeam(dir, { frameworkPackRoot: PACK }).backedUp, []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("dos armados no se pisan: el candado espera, se suelta y uno abandonado no traba", () => {
  const dir = makeProject();
  try {
    acquireBuildLock(dir)();
    // Lo tiene otro proceso vivo (el panel, opensoma): se espera y, pasado el tiempo, se sigue igual (una sesión nunca
    // queda colgada)
    mkdirSync(join(dir, ".opensoma"), { recursive: true });
    writeFileSync(join(dir, ".opensoma/build.lock"), String(process.ppid));
    const t = Date.now();
    acquireBuildLock(dir, { waitMs: 300 })();
    assert.ok(Date.now() - t >= 250);
    // Un candado de un proceso que ya no existe se toma enseguida
    writeFileSync(join(dir, ".opensoma/build.lock"), "999999");
    const t2 = Date.now();
    buildTeam(dir, { frameworkPackRoot: PACK });
    assert.ok(Date.now() - t2 < 30_000);
    assert.ok(!existsSync(join(dir, ".opensoma/build.lock")), "se suelta al terminar");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
