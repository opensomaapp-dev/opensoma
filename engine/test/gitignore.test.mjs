import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { SOMA_GITIGNORE, ensureGitignore, trackedSomaFiles } from "../src/team/build.mjs";

function repo() {
  const root = mkdtempSync(join(tmpdir(), "osm-gi-"));
  spawnSync("git", ["init", "-q", "-b", "main"], { cwd: root });
  return root;
}
const put = (root, rel, text = "x\n") => {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), text);
};

// Nada de soma ni de los agentes viaja con el repositorio, tampoco su nombre: las exclusiones van en .git/info/exclude
// (local) y el .gitignore del proyecto queda como lo dejó la persona.
test("soma y los agentes quedan afuera sin tocar el .gitignore del proyecto; adentro, el producto", () => {
  const root = repo();
  try {
    put(root, ".gitignore", "target/\n\n# opensoma: secretos y registros de corridas\n.opensoma/.env\n.opensoma/runs/\n");
    assert.equal(ensureGitignore(root), true, "saca del .gitignore lo que había dejado una versión vieja");
    assert.equal(ensureGitignore(root), false, "no se duplica");
    const gi = readFileSync(join(root, ".gitignore"), "utf8");
    assert.equal(gi, "target/\n", "queda solo lo de la persona");
    const ex = readFileSync(join(root, ".git", "info", "exclude"), "utf8");
    assert.equal(ex.match(/>>> opensoma/g).length, 1);

    for (const f of [".opensoma/runs/r/state.json", ".opencode/agents/x.md", ".claude/agents/team-dev.md", ".claude/skills/s/SKILL.md",
      ".cursor/agents/team-reviewer.md", ".cursor/skills/s/SKILL.md", ".cursor/mcp.json", ".mcp.json", "opencode.json", "AGENTS.md",
      "team.yaml", "project.yaml", "backlog/tasks/task-1.md", ".opensoma/packs/java/PACK.json"]) put(root, f);
    for (const f of ["src/main/java/App.java", "pom.xml", "openspec/specs/users/spec.md", "specs/x/spec.md", "README.md", ".claude/settings.json"]) put(root, f);
    // Notas de trabajo de los roles: quedan en la PC
    for (const f of ["delivery/README.md", "docs/evidence/task-1.md"]) put(root, f);

    const st = spawnSync("git", ["status", "--porcelain", "--untracked-files=all"], { cwd: root, encoding: "utf8" }).stdout;
    const visible = st.split("\n").filter(Boolean).map((l) => l.slice(3)).sort();
    assert.deepEqual(visible, [".claude/settings.json", ".gitignore", "README.md", "openspec/specs/users/spec.md", "pom.xml", "specs/x/spec.md", "src/main/java/App.java"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("guardia: todo archivo que genera opensoma, para cualquier herramienta, queda en el .gitignore y fuera de los commits", async () => {
  const { compileTeam } = await import("../src/team/adapters.mjs");
  const { parseTeamYaml, TOOLS } = await import("../src/team/spec.mjs");
  const { commitAll } = await import("../src/run/git.mjs");
  // Un rol por cada herramienta que puede tener un rol (las seis propias y las del catálogo), con skill e integración
  const tools = TOOLS.filter((t) => t !== "ollama");
  const roles = tools.map((t, i) => `  r${i}: { tool: ${t}, mcp: [notion], skills: [s1]${i === 0 ? ", produces: [tasks]" : ""} }`).join("\n");
  const team = parseTeamYaml(`version: 1\nname: todo\nmcp:\n  notion: { url: "https://mcp.notion.com/mcp" }\nroles:\n${roles}\n`);
  const ctx = {
    baseBody: () => null,
    skillContent: (s) => `---\nname: ${s}\n---\nx`,
    skillFiles: () => [],
    ruleContent: () => null,
    binding: () => null,
    globalRules: () => [],
  };
  const { files, merges } = compileTeam(team, ctx);
  const generated = [...new Set([...files.map((f) => f.path), ...merges.map((m) => m.path)])];
  assert.ok(generated.some((p) => p.startsWith(".github/agents/")) && generated.some((p) => p.startsWith(".github/skills/")), "Copilot genera agentes y skills");

  const root = repo();
  try {
    for (const p of generated) put(root, p);
    put(root, ".github/workflows/ci.yml", "on: push\n");
    put(root, "src/app.js");
    // Sin .gitignore: igual quedan fuera del commit del trabajo de los agentes
    spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "init"], { cwd: root });
    commitAll(root, "trabajo");
    const committed = spawnSync("git", ["show", "--name-only", "--format=", "HEAD"], { cwd: root, encoding: "utf8" }).stdout.split("\n").filter(Boolean);
    const leaked = committed.filter((p) => generated.includes(p));
    assert.deepEqual(leaked, [], `entraron al commit: ${leaked.join(", ")}`);
    assert.ok(committed.includes(".github/workflows/ci.yml") && committed.includes("src/app.js"), "lo del proyecto sí entra");
    // Sin git (versiones propias de opensoma): tampoco son parte del trabajo
    const { scan } = await import("../src/run/workspace/versions.mjs");
    const scanned = Object.keys(scan(root));
    const inVersions = scanned.filter((p) => generated.includes(p));
    assert.deepEqual(inVersions, [], `entran en las versiones sin git: ${inVersions.join(", ")}`);
    assert.ok(scanned.includes(".github/workflows/ci.yml"), "lo del proyecto sí");
    // Con el .gitignore de opensoma: git los ignora a todos
    ensureGitignore(root);
    const check = spawnSync("git", ["check-ignore", "--no-index", "--stdin"], { cwd: root, encoding: "utf8", input: generated.join("\n") });
    const ignored = new Set(check.stdout.split(/\r?\n/).filter(Boolean));
    const missing = generated.filter((p) => !ignored.has(p));
    assert.deepEqual(missing, [], `no están en el .gitignore: ${missing.join(", ")}`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("lo de los agentes que ya estaba commiteado sale del repositorio (queda en la carpeta); lo del proyecto no se toca", async () => {
  const { untrackSomaFiles } = await import("../src/team/build.mjs");
  const root = repo();
  try {
    put(root, ".github/agents/team-dev.agent.md");
    put(root, ".github/skills/java/SKILL.md");
    put(root, ".github/workflows/ci.yml");
    put(root, "pom.xml");
    spawnSync("git", ["add", "-A"], { cwd: root });
    spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init"], { cwd: root });
    ensureGitignore(root);

    assert.equal(untrackSomaFiles(root), 2);
    const tracked = spawnSync("git", ["ls-files"], { cwd: root, encoding: "utf8" }).stdout.split("\n").filter(Boolean).sort();
    assert.deepEqual(tracked, [".github/workflows/ci.yml", "pom.xml"]);
    assert.ok(readFileSync(join(root, ".github/agents/team-dev.agent.md"), "utf8"), "sigue en la carpeta");
    assert.equal(spawnSync("git", ["status", "--porcelain"], { cwd: root, encoding: "utf8" }).stdout.trim(), "", "nada pendiente: quedaron ignorados");
    assert.doesNotMatch(spawnSync("git", ["log", "-1", "--format=%an %ae %s"], { cwd: root, encoding: "utf8" }).stdout, /opensoma/i, "sin rastros de la herramienta");
    assert.equal(untrackSomaFiles(root), 0, "la segunda vez no hay nada");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("detecta soma ya commiteado (proyectos de antes del .gitignore)", () => {
  const root = repo();
  try {
    put(root, ".opencode/agents/x.md");
    put(root, "team.yaml");
    put(root, "pom.xml");
    spawnSync("git", ["add", "-A"], { cwd: root });
    spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init"], { cwd: root });
    assert.deepEqual(trackedSomaFiles(root).sort(), [".opencode/agents/x.md", "team.yaml"]);
    assert.ok(SOMA_GITIGNORE.includes("backlog/"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
