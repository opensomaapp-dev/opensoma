import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEngine, runsDir } from "../src/run/engine.mjs";
import { parseTeamYaml } from "../src/team/spec.mjs";
import { answerQuestion, askPerson, listQuestions, markUsed, openQuestionFor, pendingQuestions } from "../src/run/questions.mjs";

const TEAM = (extra = "") => `
version: 1
name: consultas
${extra}
roles:
  redactor:
    tool: claude-code
    access: write
    produces: [doc]
`;

function project(team) {
  const root = mkdtempSync(join(tmpdir(), "osm-consulta-"));
  const sh = (cmd, args) => spawnSync(cmd, args, { cwd: root, encoding: "utf8", windowsHide: true });
  sh("git", ["init", "-q", "-b", "main"]);
  writeFileSync(join(root, "README.md"), "# demo\n");
  sh("git", ["add", "-A"]);
  sh("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init"]);
  writeFileSync(join(root, "team.yaml"), team);
  return root;
}

const events = (root, id) =>
  readFileSync(join(runsDir(root), id, "events.jsonl"), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));

test("un agente le pregunta a la persona: esa parte espera, la persona responde y el agente sigue con la respuesta", async () => {
  const root = project(TEAM());
  try {
    const prompts = [];
    const runStep = async (step) => {
      prompts.push(step.prompt);
      const answered = step.prompt.includes("persona (respuesta a tu consulta)");
      if (answered) writeFileSync(join(step.cwd, "carta.md"), "Estimado cliente…\n");
      return { ok: true, text: answered ? "Listo.\nRESULTADO: ok" : "¿La carta va con membrete de la empresa?\nPARA: persona\nRESULTADO: pregunta", costUsd: 0, durationMs: 1, exitCode: 0 };
    };
    const engine = createEngine(root, { runStep });
    const running = engine.start("Escribir la carta al cliente", { id: "c1" });

    // La persona ve la consulta pendiente (panel o celular) y responde
    let pending = [];
    for (let i = 0; i < 100 && !pending.length; i++) {
      await new Promise((r) => setTimeout(r, 50));
      pending = pendingQuestions(root, ["c1"]);
    }
    assert.equal(pending.length, 1);
    assert.equal(pending[0].from, "redactor");
    assert.match(pending[0].question, /membrete/);
    assert.doesNotMatch(pending[0].question, /PARA:|RESULTADO:/);
    answerQuestion(root, "c1", pending[0].id, "Sí, con el membrete nuevo.", "celular");
    assert.throws(() => answerQuestion(root, "c1", pending[0].id, "otra"), /ya tiene respuesta/);

    const state = await running;
    assert.equal(state.status, "done", state.reason);
    assert.match(prompts[0], /`persona`/, "el agente sabe que puede preguntarle a la persona");
    assert.match(prompts[1], /Sí, con el membrete nuevo\./);
    assert.deepEqual(pendingQuestions(root, ["c1"]), []);
    const ev = events(root, "c1");
    assert.ok(ev.some((e) => e.type === "person_question" && e.from === "redactor"));
    assert.ok(ev.some((e) => e.type === "person_answer" && e.via === "celular"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("al retomar un paso que esperaba la respuesta no se vuelve a preguntar: se usa la consulta de ese paso", async () => {
  const root = mkdtempSync(join(tmpdir(), "osm-consulta-"));
  try {
    const q = askPerson(root, "r1", { from: "dev", label: "dev-TASK-1", question: "¿Qué color?" });
    assert.equal(openQuestionFor(root, "r1", { from: "dev", label: "dev-TASK-1" }).id, q.id);
    assert.equal(openQuestionFor(root, "r1", { from: "dev", label: "otro" }), null);
    answerQuestion(root, "r1", q.id, "Azul");
    assert.equal(openQuestionFor(root, "r1", { from: "dev", label: "dev-TASK-1" }).answer, "Azul");
    markUsed(root, "r1", q.id);
    assert.equal(openQuestionFor(root, "r1", { from: "dev", label: "dev-TASK-1" }), null, "una respuesta ya usada no se repite");
    assert.equal(listQuestions(root, "r1").length, 1);
    assert.throws(() => answerQuestion(root, "r1", "../../x", "hola"), /inválida/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("limits.ask_person: false — el equipo decide solo; 'persona' no puede ser el id de un rol", async () => {
  assert.equal(parseTeamYaml(TEAM()).limits.askPerson, true);
  assert.equal(parseTeamYaml(TEAM("limits:\n  ask_person: false")).limits.askPerson, false);
  assert.throws(() => parseTeamYaml(TEAM().replace("  redactor:", "  persona:")), /reservado/);

  const root = project(TEAM("limits:\n  ask_person: false"));
  try {
    const prompts = [];
    const runStep = async (step) => {
      prompts.push(step.prompt);
      const told = step.prompt.includes('No podés consultar a "persona"');
      return { ok: true, text: told ? "Decido yo: sin membrete.\nRESULTADO: ok" : "¿Membrete?\nPARA: persona\nRESULTADO: pregunta", costUsd: 0, durationMs: 1, exitCode: 0 };
    };
    const state = await createEngine(root, { runStep }).start("Carta", { id: "c2" });
    assert.equal(state.status, "done", state.reason);
    assert.doesNotMatch(prompts[0], /`persona`/);
    assert.equal(listQuestions(root, "c2").length, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
