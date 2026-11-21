import { test } from "node:test";
import assert from "node:assert/strict";
import { skillsReadIn } from "../src/run/skill-read.mjs";
import { skillUsage, skillUsageMarkdown } from "../src/run/skill-usage.mjs";

const lines = (...evs) => evs.map((e) => (typeof e === "string" ? e : JSON.stringify(e))).join("\n");

test("skillsReadIn: Claude Code — Read de un SKILL.md y la herramienta Skill cuentan", () => {
  const out = lines(
    "$ claude -p ...",
    { type: "system", subtype: "init", skills: ["error-contract", "java-code-style", "api-versioning"] },
    { type: "assistant", message: { content: [{ type: "tool_use", name: "Read", input: { file_path: "C:\\p\\.claude\\skills\\error-contract\\SKILL.md" } }] } },
    { type: "assistant", message: { content: [{ type: "tool_use", name: "Skill", input: { skill: "java-code-style" } }] } },
  );
  assert.deepEqual(skillsReadIn(out), ["error-contract", "java-code-style"]);
});

test("skillsReadIn: listados, resultados y texto del agente NO cuentan como lectura", () => {
  const out = lines(
    // Glob que lista todas las skills: es un resultado, no una lectura
    { type: "assistant", message: { content: [{ type: "tool_use", name: "Glob", input: { pattern: ".claude/skills/*/SKILL.md" } }] } },
    {
      type: "user",
      message: { content: [{ type: "tool_result", content: ".claude/skills/a/SKILL.md\n.claude/skills/b/SKILL.md" }] },
      tool_use_result: { filenames: [".claude/skills/a/SKILL.md", ".claude/skills/b/SKILL.md"] },
    },
    // El agente nombra una skill en su texto
    { type: "assistant", message: { content: [{ type: "text", text: "Sigo .claude/skills/api-versioning/SKILL.md" }] } },
    // Codex: el mensaje final y la salida de un comando
    { type: "item.completed", item: { type: "agent_message", text: "leí .agents/skills/x/SKILL.md" } },
    { type: "item.completed", item: { type: "command_execution", command: "ls .agents/skills", aggregated_output: ".agents/skills/y/SKILL.md" } },
    { type: "result", result: "skills/z/SKILL.md" },
  );
  assert.deepEqual(skillsReadIn(out), []);
});

test("skillsReadIn: Codex, Cursor, Kiro y OpenCode", () => {
  const out = lines(
    {
      type: "item.started",
      item: { type: "command_execution", command: '"C:\\WINDOWS\\powershell.exe" -Command "Get-Content -Raw .agents\\skills\\backend-java-test\\SKILL.md"' },
    },
    { type: "tool_call", subtype: "started", tool_call: { readToolCall: { args: { path: "/p/.cursor/skills/backend-java-review/SKILL.md" } } } },
    { type: "tool_call", subtype: "completed", tool_call: { readToolCall: { args: { path: "/p/.cursor/skills/no-cuenta/SKILL.md" }, result: { success: {} } } } },
    {
      type: "sessionUpdate",
      data: {
        update: {
          sessionUpdate: "tool_call",
          title: "Reading backend-java-document",
          locations: [{ path: "C:\\p\\.kiro\\skills\\backend-java-document\\SKILL.md" }],
          rawOutput: { items: [{ Text: ".kiro/skills/otra/SKILL.md" }] },
        },
      },
    },
    { type: "tool_use", part: { tool: "skill", state: { input: { name: "api-collections" }, output: "…" } } },
  );
  assert.deepEqual(skillsReadIn(out), ["api-collections", "backend-java-document", "backend-java-review", "backend-java-test"]);
});

// Salida real de GitHub Copilot: abre la skill con su herramienta nativa "skill" (toolName / name + arguments)
test("skillsReadIn: GitHub Copilot con su herramienta skill", () => {
  const out = [
    { type: "assistant.message", data: { content: "", toolRequests: [{ toolCallId: "c1", name: "skill", arguments: { skill: "estilo-informe" }, type: "function" }] } },
    { type: "tool.execution_start", data: { toolCallId: "c1", toolName: "skill", arguments: { skill: "estilo-informe" } } },
    { type: "tool.execution_complete", data: { toolCallId: "c1", result: { content: 'Skill "otra-skill" loaded successfully.' } } },
  ]
    .map((e) => JSON.stringify(e))
    .join("\n");
  assert.deepEqual(skillsReadIn(out), ["estilo-informe"]);
});

test("skillUsage: por rol, leídas y nunca leídas; solo pasos que terminaron bien", () => {
  const assigned = new Map([
    ["dev-backend", ["backend-java-feature", "error-contract", "java-code-style"]],
    ["tester", ["backend-java-test"]],
    ["documentador", ["api-collections"]],
  ]);
  const steps = [
    { role: "dev-backend", ok: true, skills: ["backend-java-feature"] },
    { role: "dev-backend", ok: true, skills: ["backend-java-feature", "error-contract", "otra-cosa"] },
    { role: "dev-backend", ok: false, skills: ["java-code-style"] }, // falló: no cuenta
    { role: "tester", ok: true, skills: [] },
    { role: "analista", ok: true, skills: [] }, // sin skills asignadas en el mapa: no aparece
  ];
  const u = skillUsage(steps, assigned);
  assert.deepEqual(u.map((x) => x.role), ["dev-backend", "tester"]);
  const dev = u[0];
  assert.deepEqual(dev.read, ["backend-java-feature", "error-contract"]);
  assert.deepEqual(dev.neverRead, ["java-code-style"]);
  assert.deepEqual(dev.extra, ["otra-cosa"]);
  assert.equal(dev.pct, 67);
  assert.equal(dev.avgPerStep, 1.5);
  assert.equal(u[1].pct, 0);
  const md = skillUsageMarkdown(u).join("\n");
  assert.match(md, /## Uso de skills/);
  assert.match(md, /\| dev-backend \| 2 \| 2 de 3 \(67%\)/);
  assert.match(md, /\| tester \| 1 \| 0 de 1 \(0%\) \| backend-java-test \|/);
});

test("instrucciones del agente: el checklist de cada skill va siempre a la vista (no en modo liviano)", async () => {
  const { renderRoleInstructions, skillChecklist, skillOnlyWhen } = await import("../src/team/render.mjs");
  const skill = [
    "---",
    "name: error-contract",
    "---",
    "# Contrato",
    "### Debug Checklist",
    "- [ ] esto es diagnóstico, no cuenta",
    "## Checklist",
    "",
    "- [ ] Un solo formato de error",
    "- [x] Sin stacktrace",
    "texto suelto que no es ítem",
    "## Otra sección",
    "- [ ] no es del checklist",
  ].join("\n");
  assert.deepEqual(skillChecklist(skill), ["- [ ] Un solo formato de error", "- [ ] Sin stacktrace"]);
  assert.deepEqual(skillChecklist("# sin checklist"), []);

  const team = { name: "t", flow: [], gates: [] };
  const role = { id: "dev", consumes: [], produces: [], access: "write", prompt: "" };
  // La primera es la skill principal del rol (su forma de trabajo); las otras son temas
  const ctx = { skills: ["principal", "error-contract", "otra"], rules: [], skillRef: (s) => s, skillChecklist: (s) => (s === "otra" ? "# nada" : skill) };
  const body = renderRoleInstructions(team, role, ctx);
  // Todas las skills se mandan a abrir, enteras y siempre (con el checklist solo a la vista dejaron de abrirlas: un
  // documentador entregó un README y nada más; el código salía sin el formato de la skill de estilo)
  assert.match(body, /## Tus skills: abrilas todas, enteras, antes de empezar \(siempre\)\n\n[\s\S]*obligatorio en cada paso[\s\S]*\n- principal — \*\*la principal\*\*[^\n]*todo lo que tenés que entregar[^\n]*\n- error-contract\n- otra\n/);
  assert.doesNotMatch(body, /no hace falta abrir la skill/);
  // El checklist de cada una sigue a la vista, como lo que tiene que quedar cumplido (no como reemplazo)
  assert.match(body, /## Lo que tiene que quedar cumplido[\s\S]*no reemplaza leer la skill[\s\S]*### principal \(la principal\)\n\n- \[ \] Un solo formato de error[\s\S]*### error-contract\n\n- \[ \] Un solo formato de error\n- \[ \] Sin stacktrace/);
  assert.doesNotMatch(body, /### otra/, "sin checklist no tiene sección, pero igual se manda a abrir");
  assert.ok(body.indexOf("Tus skills: abrilas") < body.indexOf("Lo que tiene que quedar cumplido"), "primero abrirlas");
  // Una sola skill: no hace falta decir cuál es la principal
  const solo = renderRoleInstructions(team, role, { ...ctx, skills: ["principal"] });
  assert.match(solo, /\n- principal\n/);
  // Sin ningún checklist: se mandan a abrir igual, sin la sección de checklists
  const plain = renderRoleInstructions(team, role, { ...ctx, skills: ["otra"] });
  assert.match(plain, /## Tus skills: abrilas todas[\s\S]*\n- otra\n/);
  assert.doesNotMatch(plain, /Lo que tiene que quedar cumplido/);
  // Una skill de un tema (lo dice su encabezado, `only-when`) no se abre en cada paso: va aparte, con cuándo aplica
  const temaSkill = "---\nname: pagos\nmetadata:\n  only-when: la tarea es del módulo de pagos\n---\n# Pagos\n\n## Checklist\n\n- [ ] Idempotencia\n";
  assert.equal(skillOnlyWhen(temaSkill), "la tarea es del módulo de pagos");
  assert.equal(skillOnlyWhen(skill), null);
  const tema = renderRoleInstructions(team, role, { ...ctx, skills: ["principal", "error-contract", "pagos"], skillChecklist: (s) => (s === "pagos" ? temaSkill : skill) });
  assert.match(tema, /abrilas todas, enteras[\s\S]*\n- principal[^\n]*\n- error-contract\n\nSi no podés abrir/);
  assert.match(tema, /## Skills de un tema: abrilas cuando tu trabajo sea de ese tema\n\n[\s\S]*Ante la duda, abrila\.\n\n- pagos — cuando la tarea es del módulo de pagos\n/);
  assert.match(tema, /### pagos \(solo cuando la tarea es del módulo de pagos\)\n\n- \[ \] Idempotencia/);
  // (la principal nunca es «de un tema», aunque lo diga)
  assert.doesNotMatch(renderRoleInstructions(team, role, { ...ctx, skills: ["pagos"], skillChecklist: () => temaSkill }), /Skills de un tema/);
  // La herramienta que precarga las skills (ya las tiene enteras) queda como estaba
  const preloaded = renderRoleInstructions(team, role, { ...ctx, skillChecklist: undefined });
  assert.match(preloaded, /Antes de trabajar, cargá y seguí estas skills:\n\n- principal\n- error-contract\n- otra\n/);
  assert.doesNotMatch(preloaded, /abrilas todas/);
  assert.match(body, /No vuelques salidas largas/);
  assert.doesNotMatch(renderRoleInstructions(team, role, { ...ctx, rulesAsPaths: true }), /Lo que tiene que quedar cumplido/, "modelos locales: instrucciones cortas");
});

test("skillUsage: en Claude Code las skills del agente vienen precargadas (cuentan como leídas)", () => {
  const assigned = new Map([["dev-backend", ["backend-java-feature", "error-contract"]]]);
  const u = skillUsage([{ role: "dev-backend", ok: true, tool: "claude-code", skills: [] }], assigned);
  assert.equal(u[0].pct, 100);
  assert.equal(u[0].preloaded, 1);
  assert.match(skillUsageMarkdown(u).join("\n"), /\| dev-backend \| 1 \(1 en Claude Code\) \| 2 de 2 \(100%\)/);
});

test("cierre: el rol tiene que rendir cuentas de cada entregable de su skill principal (no alcanza con una parte)", async () => {
  const { closePrompt } = await import("../src/run/prompts.mjs");
  const base = { run: { id: "r1", order: "x", mode: "project" }, role: { id: "documentador", produces: ["docs"], tool: "opencode" }, cwd: "C:/p", feedback: [], outcomes: [], askable: [], tasks: [], verify: null };
  const p = closePrompt({ ...base, changed: ["src/A.java"] });
  assert.match(p, /## Qué tenés que entregar/);
  assert.match(p, /\*\*todo\*\* lo que pide tu skill principal/);
  // Lo que cambió la sesión es por dónde empezar, no el límite de lo que hay que producir
  assert.match(p, /\*\*no\*\* es el límite de lo que[\s\S]*crealo/);
  assert.match(p, /`## Entregables` con \*\*cada ítem del checklist/);
  assert.match(p, /no puede quedar `pendiente`/);
  assert.ok(p.indexOf("Qué tenés que entregar") < p.indexOf("Cierre obligatorio"), "antes de la línea de resultado");
});
