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
  const { renderRoleInstructions, skillChecklist } = await import("../src/team/render.mjs");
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
  const ctx = { skills: ["error-contract", "otra"], rules: [], skillRef: (s) => s, skillChecklist: (s) => (s === "error-contract" ? skill : "# nada") };
  const body = renderRoleInstructions(team, role, ctx);
  assert.match(body, /## Lo esencial de tus skills[\s\S]*### error-contract \(error-contract\)\n\n- \[ \] Un solo formato de error\n- \[ \] Sin stacktrace/);
  assert.doesNotMatch(body, /### otra/);
  // La que tiene su checklist a la vista no se manda a cargar (los agentes abrían todas en cada paso); la otra, sí
  assert.match(body, /Antes de trabajar, cargá y seguí estas skills:\n\n- otra\n\n/);
  assert.match(body, /Ya lo tenés acá: no hace falta abrir la skill/);
  assert.match(body, /No vuelques salidas largas/);
  assert.doesNotMatch(renderRoleInstructions(team, role, { ...ctx, rulesAsPaths: true }), /Lo esencial de tus skills/, "modelos locales: instrucciones cortas");
});

test("skillUsage: en Claude Code las skills del agente vienen precargadas (cuentan como leídas)", () => {
  const assigned = new Map([["dev-backend", ["backend-java-feature", "error-contract"]]]);
  const u = skillUsage([{ role: "dev-backend", ok: true, tool: "claude-code", skills: [] }], assigned);
  assert.equal(u[0].pct, 100);
  assert.equal(u[0].preloaded, 1);
  assert.match(skillUsageMarkdown(u).join("\n"), /\| dev-backend \| 1 \(1 en Claude Code\) \| 2 de 2 \(100%\)/);
});
