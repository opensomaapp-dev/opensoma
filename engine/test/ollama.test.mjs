import { test } from "node:test";
import assert from "node:assert/strict";
import { compileTeam, ollamaModels } from "../src/team/adapters.mjs";
import { parseTeamYaml, toolChain } from "../src/team/spec.mjs";

const ctx = { baseBody: () => null, skillContent: () => null, ruleContent: () => null, binding: () => null, globalRules: () => [] };

const TEAM = `
version: 1
name: local
ollama:
  url: http://192.168.0.20:11434/
  model: qwen3:8b
roles:
  documentador:
    tool: opencode
    model: ollama/qwen3:4b
    access: write
  tech-lead:
    tool: codex
    model: ollama/gpt-oss:20b
  arquitecto:
    tool: claude-code
    model: ollama
  dev:
    tool: claude-code
`;

test("modelos locales: OpenCode, Codex y Claude Code con modelos de Ollama, sin respaldo (no se agotan)", () => {
  const team = parseTeamYaml(TEAM);
  assert.deepEqual(team.ollama, { url: "http://192.168.0.20:11434", model: "qwen3:8b" });
  const [doc, tl, arq, dev] = team.roles;
  assert.equal(doc.model, "ollama/qwen3:4b");
  assert.equal(tl.model, "ollama/gpt-oss:20b");
  assert.equal(arq.model, "ollama/qwen3:8b", "model: ollama = el modelo de Ollama del equipo");
  assert.deepEqual(toolChain(team, doc), ["opencode"]);
  assert.deepEqual(toolChain(team, tl), ["codex"]);
  assert.equal(toolChain(team, dev).length > 1, true, "con modelo pago sí tiene respaldo");
  // Solo OpenCode necesita el proveedor en su config (Codex y Claude Code lo reciben en cada paso)
  assert.deepEqual(ollamaModels(team).sort(), ["qwen3:4b", "qwen3:8b"]);
});

test("tool: ollama (formato anterior) = OpenCode con modelo local", () => {
  const t = parseTeamYaml("version: 1\nname: x\nollama:\n  model: qwen3:4b\nroles:\n  doc:\n    tool: ollama\n  rev:\n    tool: ollama\n    model: qwen3:8b\n");
  assert.equal(t.roles[0].tool, "opencode");
  assert.equal(t.roles[0].model, "ollama/qwen3:4b");
  assert.equal(t.roles[1].model, "ollama/qwen3:8b");
  assert.equal(t.ollama.url, "http://localhost:11434");
});

test("modelos locales: OpenCode con el proveedor ollama apuntando al servidor; Claude sin el modelo en el agente", () => {
  const team = parseTeamYaml(TEAM);
  const { files, merges } = compileTeam(team, ctx);
  assert.ok(files.some((f) => f.path === ".opencode/agents/team-documentador.md"));
  assert.ok(files.some((f) => f.path === ".codex/agents/team-tech-lead.md"), "Codex: instrucciones del rol");
  const arq = files.find((f) => f.path === ".claude/agents/team-arquitecto.md").content;
  assert.doesNotMatch(arq, /^model:/m, "el modelo local se le pasa en cada paso");
  const cfg = merges
    .filter((m) => m.path === "opencode.json")
    .reduce((doc, m) => m.apply(doc), { provider: { ollama: { models: { "llama3.2:3b": { name: "llama3.2:3b" } } } } });
  assert.equal(cfg.provider.ollama.npm, "@ai-sdk/openai-compatible");
  assert.equal(cfg.provider.ollama.options.baseURL, "http://192.168.0.20:11434/v1");
  assert.equal(cfg.provider.ollama.options.headerTimeout, 1800000, "sin el corte de 5 minutos de OpenCode");
  assert.deepEqual(Object.keys(cfg.provider.ollama.models).sort(), ["llama3.2:3b", "qwen3:4b", "qwen3:8b"], "conserva los modelos que ya tenía");
});

test("modelos locales: sin modelo no se puede, y Cursor/Kiro no pueden usarlos", () => {
  assert.throws(() => parseTeamYaml("version: 1\nname: x\nroles:\n  doc:\n    tool: ollama\n"), /elegí el modelo local/);
  assert.throws(() => parseTeamYaml("version: 1\nname: x\nroles:\n  doc:\n    tool: cursor\n    model: ollama/qwen3:8b\n"), /cursor no puede usar modelos de Ollama/);
  assert.throws(() => parseTeamYaml("version: 1\nname: x\nroles:\n  doc:\n    tool: kiro\n    model: ollama/qwen3:8b\n"), /kiro no puede/);
  assert.throws(() => parseTeamYaml("version: 1\nname: x\nollama:\n  url: localhost\nroles:\n  doc:\n    tool: claude-code\n"), /ollama.url/);
});

test("modelos locales: agente liviano (reglas por archivo), solo sus skills y la tarea adjunta", async () => {
  const team = parseTeamYaml("version: 1\nname: x\nroles:\n  doc:\n    tool: opencode\n    model: ollama/qwen3:8b\n    skills: [doc-skill]\n    access: write\n  dev:\n    tool: opencode\n    skills: [doc-skill]\n");
  const c2 = { ...ctx, skillContent: () => "---\nname: doc-skill\n---\nx", ruleContent: () => "# Regla larga\n" + "texto ".repeat(500), globalRules: () => ["stack.md"] };
  const { files } = compileTeam(team, c2);
  const doc = files.find((f) => f.path === ".opencode/agents/team-doc.md").content;
  const dev = files.find((f) => f.path === ".opencode/agents/team-dev.md").content;
  assert.match(doc, /`\.opensoma\/library\/rules\/stack\.md`/);
  assert.doesNotMatch(doc, /texto texto/, "la regla no va entera al modelo local");
  assert.match(dev, /texto texto/, "con modelo pago sí va entera");
  assert.match(doc, /skill:\n\s+"\*": deny\n\s+doc-skill: allow/, "solo ve sus skills");
  const { runStep } = await import("../src/run/runners.mjs");
  assert.equal(typeof runStep, "function");
});

test("OpenCode con equipo: se apagan los agentes del framework y la regla training-bindings; sin opencode.json no se crea", () => {
  const team = parseTeamYaml("version: 1\nname: x\nfailover: off\nroles:\n  doc:\n    tool: claude-code\n");
  const { merges } = compileTeam(team, ctx);
  const doc = {
    instructions: [".opencode/rules/core.md", ".opencode/rules/training-bindings.md"],
    agent: { plan: { tools: { skill: true } }, build: {}, "functional-analyst": { mode: "primary" }, documenter: { mode: "primary" } },
  };
  const out = merges.filter((m) => m.path === "opencode.json").reduce((d, m) => m.apply(d), doc);
  assert.deepEqual(out.instructions, [".opencode/rules/core.md"]);
  assert.equal(out.agent["functional-analyst"].disable, true);
  assert.equal(out.agent.documenter.disable, true);
  assert.equal(out.agent.plan.disable, undefined, "los agentes propios de OpenCode quedan");
  assert.equal(merges.filter((m) => m.path === "opencode.json").reduce((d, m) => (d === undefined ? d : m.apply(d)), null), undefined);
});
