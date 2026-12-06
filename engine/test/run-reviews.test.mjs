import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEngine } from "../src/run/engine.mjs";
import { createBoard } from "../src/run/board.mjs";
import { testExcerpt } from "../src/run/prompts.mjs";
import { resolveExecutable, runCli } from "../src/lib/workflow-tools.mjs";

// El tablero es nativo de opensoma: no hace falta instalar nada
const hasBacklog = true;
const opts = { skip: !hasBacklog && "backlog no instalado", timeout: 180000 };

const TEAM = `
version: 1
name: devoluciones
roles:
  tech-lead:
    tool: claude-code
    description: Parte el trabajo en tareas
    produces: [tasks]
  dev:
    tool: claude-code
    description: Implementa
    consumes: [tasks]
    produces: [code]
  reviewer:
    tool: claude-code
    description: Revisa calidad
    consumes: [code]
    produces: [review]
flow:
  - tech-lead -> dev
  - dev -> reviewer
  - reviewer -> dev: { when: changes_requested }
# (sin persona: así se prueba lo que pasa cuando algo se traba; por defecto, la sesión le pregunta a la persona)
limits:
  ask_person: false
  max_attempts_per_task: 3
`;

/** Corre el equipo con un dev y un reviewer de mentira; devuelve qué recibió cada uno. */
async function run({ reviewer, dev, techLead, tester, team = TEAM }) {
  const root = mkdtempSync(join(tmpdir(), "osm-rev-"));
  const sh = (args) => spawnSync("git", args, { cwd: root, encoding: "utf8", windowsHide: true });
  sh(["init", "-q", "-b", "main"]);
  writeFileSync(join(root, "README.md"), "# demo\n");
  sh(["add", "-A"]);
  sh(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init"]);
  writeFileSync(join(root, "team.yaml"), team);
  const seen = { dev: [], reviewer: [], techLead: [], tester: [], tools: [] };
  try {
    const state = await createEngine(root, {
      runStep: async (step) => {
        const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
        let text = "RESULTADO: ok";
        seen.tools.push(`${step.roleId}@${step.tool}`);
        if (step.roleId === "tech-lead") {
          if (step.prompt.includes("## Pregunta") || step.prompt.includes("decisión para")) {
            seen.techLead.push(step.prompt);
            text = techLead?.(step.prompt) ?? "Que el dev agregue solo la validación de email; el resto queda como mejora.\nRESULTADO: ok";
          } else createBoard(root).createTask({ title: "Alta de usuario", description: "x", labels: [`run:${runId}`, "role:dev"] });
        } else if (step.roleId === "dev") {
          seen.dev.push(step.prompt);
          writeFileSync(join(step.cwd, "UserService.java"), `class UserService { int v = ${seen.dev.length}; }\n`);
          text = dev?.(step.prompt, seen.dev.length) ?? "Listo.\nRESULTADO: ok";
        } else if (step.roleId === "reviewer") {
          seen.reviewer.push(step.prompt);
          text = reviewer(step.prompt, seen.reviewer.length);
        } else if (step.roleId === "tester") {
          seen.tester.push(step.prompt);
          text = tester(step.prompt, seen.tester.length);
        }
        return { ok: true, text, costUsd: 0, durationMs: 1 };
      },
    }).start("usuarios", { id: "v1" });
    return { state, seen };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("devoluciones con historial: el dev sabe la ronda y el revisor verifica su pedido anterior", opts, async () => {
  const { state, seen } = await run({
    reviewer: (_, n) => (n === 1 ? "1. Falta validar el email en UserService.\nRESULTADO: changes_requested" : "Resuelto.\nRESULTADO: ok"),
    dev: (_, n) => (n === 2 ? "Agregué la validación de email.\n## Puntos que no cambié y por qué\n- Ninguno.\nRESULTADO: ok" : "Listo.\nRESULTADO: ok"),
  });
  assert.equal(state.status, "done", state.reason);
  // El dev recibe la ronda y el pedido, y se le invita a explicar si no está de acuerdo
  assert.match(seen.dev[1], /Devolución 1 de 2/);
  assert.match(seen.dev[1], /Falta validar el email/);
  assert.match(seen.dev[1], /Puntos que no cambié y por qué/);
  // El revisor vuelve con su pedido anterior y la respuesta del dev: verifica, no revisa de cero
  assert.match(seen.reviewer[1], /En la ronda 1 pediste:[\s\S]*Falta validar el email/);
  assert.match(seen.reviewer[1], /Respuesta de dev:[\s\S]*Agregué la validación de email/);
  assert.match(seen.reviewer[1], /No agregues pedidos nuevos/);
  // Cómo pedir cambios: numerados y lo opcional aparte
  assert.match(seen.reviewer[0], /Sugerencias \(no bloquean\)/);
});

test("sin acuerdo después de todas las vueltas, decide el tech lead y hay una última vuelta", opts, async () => {
  const { state, seen } = await run({
    // El revisor insiste dos veces y, con la decisión del tech lead, aprueba
    reviewer: (prompt) => (prompt.includes("Decisión del líder técnico") ? "Con la decisión, está bien.\nRESULTADO: ok" : "Falta X.\nRESULTADO: changes_requested"),
  });
  assert.equal(state.status, "done", state.reason);
  assert.equal(seen.techLead.length, 1, "el tech lead decidió una vez");
  assert.match(seen.techLead[0], /no se ponen de acuerdo/);
  assert.match(seen.techLead[0], /Ronda 1: reviewer pidió/);
  assert.match(seen.dev.at(-1), /Decisión del líder técnico[\s\S]*solo la validación de email/);
});

test("si después de la decisión sigue sin acuerdo, la tarea se traba", opts, async () => {
  const { state, seen } = await run({ reviewer: () => "Falta X.\nRESULTADO: changes_requested" });
  assert.equal(state.status, "blocked");
  assert.equal(seen.techLead.length, 1, "se arbitra una sola vez");
  assert.match(state.reason, /máximo de 3 vueltas/);
});

test("quien entrega con ok diciendo que el trabajo quedó incompleto no pasa a revisión: se le pide que termine", opts, async () => {
  const { state, seen } = await run({
    // Como el dev (Codex) de Aurora en TASK-26: avanza un poco, dice que quedó incompleto y entrega igual
    dev: (prompt, n) => (n === 1 ? "Agregué el verificador.\nEl trabajo quedó **incompleto**: falta la evidencia.\nRESULTADO: ok" : "Completé la evidencia y los tres controles pasan.\nRESULTADO: ok"),
    reviewer: () => "Está bien.\nRESULTADO: ok",
  });
  assert.equal(state.status, "done", state.reason);
  assert.equal(seen.dev.length, 2);
  assert.match(seen.dev[1], /Terminá el trabajo: lo entregaste incompleto/);
  assert.equal(seen.reviewer.length, 1, "quien revisa lo ve una sola vez, ya terminado");
  assert.doesNotMatch(seen.reviewer[0], /Devolución|En la ronda/);
});

test("que quien revisa diga que una tarea sigue incompleta no es eso: no se le pide nada", async () => {
  const { declaresIncomplete } = await import("../src/run/engine.mjs");
  assert.equal(declaresIncomplete("**Decisión: TASK-26 sigue incompleta.** Los tres pedidos son necesarios."), false);
  assert.equal(declaresIncomplete("La entrega está incompleta: falta el anexo."), false);
  assert.equal(declaresIncomplete("Listo, quedó completo."), false);
  assert.equal(declaresIncomplete("El trabajo quedó incompleto; no marqué criterios."), true);
  assert.equal(declaresIncomplete("The work is still incomplete."), true);
  assert.equal(declaresIncomplete("No pude terminar la prueba sin conexión."), true);
});

test("el dev le pregunta al reviewer, que responde viendo lo que lleva hecho", opts, async () => {
  const { state, seen } = await run({
    reviewer: (prompt) => (prompt.includes("## Pregunta") ? "Sí, ese enfoque está bien.\nRESULTADO: ok" : "OK.\nRESULTADO: ok"),
    dev: (prompt, n) =>
      n === 1 ? "¿Te parece bien validar el email con una anotación?\nPARA: reviewer\nRESULTADO: pregunta" : "Listo.\nRESULTADO: ok",
  });
  assert.equal(state.status, "done", state.reason);
  const answer = seen.reviewer.find((p) => p.includes("## Pregunta"));
  assert.ok(answer, "el reviewer recibió la consulta");
  assert.match(answer, /Lo que lleva hecho dev en TASK-1[\s\S]*UserService/);
  assert.match(seen.dev[1], /Sí, ese enfoque está bien/);
  // El dev ve a quién puede consultar y qué hace cada uno
  assert.match(seen.dev[0], /`reviewer` — Revisa calidad/);
});

test("de la salida de los tests se pasa solo lo que sirve para corregir", () => {
  const out = ["Tests run: 12, Failures: 1", "[ERROR] UserServiceTest.alta:45 expected:<201> but was:<500>", ...Array.from({ length: 500 }, (_, i) => `[INFO] ruido ${i}`), "BUILD FAILURE"].join("\n");
  const ex = testExcerpt(out);
  assert.match(ex, /expected:<201> but was:<500>/);
  assert.match(ex, /BUILD FAILURE/);
  assert.ok(ex.split("\n").length < 60);
});

// Con dos que revisan (tester y revisor), cada uno tiene sus vueltas. Pasó en Aurora: el tester devolvió tres veces,
// decidió el líder técnico, y la primera devolución del revisor de código ya fue a la persona.
const TEAM_CHAIN = TEAM.replace(
  "flow:\n  - tech-lead -> dev\n  - dev -> reviewer\n",
  "  tester:\n    tool: claude-code\n    description: Prueba\n    consumes: [code]\n    produces: [tests]\nflow:\n  - tech-lead -> dev\n  - dev -> tester\n  - tester -> reviewer\n  - tester -> dev: { when: changes_requested }\n",
);

test("cada revisor tiene sus propias vueltas: después de que el tester agotó las suyas, la primera devolución del revisor vuelve al dev (no a la persona)", opts, async () => {
  assert.match(TEAM_CHAIN, /dev -> tester/);
  let decided = false;
  const { state, seen } = await run({
    team: TEAM_CHAIN,
    // El tester insiste hasta que decide el líder técnico; desde ahí, aprueba
    tester: (prompt) => {
      decided ||= prompt.includes("Decisión del líder técnico");
      return decided ? "Con la decisión, pasa.\nRESULTADO: ok" : "Falla la prueba.\nRESULTADO: changes_requested";
    },
    // El revisor devuelve una sola vez
    reviewer: (_, n) => (n === 1 ? "1. Falta validar el email.\nRESULTADO: changes_requested" : "Resuelto.\nRESULTADO: ok"),
  });
  assert.equal(state.status, "done", state.reason);
  assert.equal(seen.techLead.length, 1, "el líder decidió una vez, por el tester");
  assert.equal(seen.reviewer.length, 2, "el revisor devolvió una vez y después aprobó");
  assert.match(seen.dev.at(-1), /Devolución 1 de 2[\s\S]*Falta validar el email/);
});

test("quien revisa usa otra herramienta que quien lo hizo, si el equipo lo pide (y si no, la suya)", opts, async () => {
  const ok = { reviewer: () => "Bien.\nRESULTADO: ok" };
  const asked = TEAM.replace("  ask_person: false", "  ask_person: false\n  review_other_tool: true");
  // Sin pedirlo, cada rol trabaja con la herramienta que le eligió la persona
  const plain = await run(ok);
  assert.equal(plain.state.status, "done", plain.state.reason);
  assert.deepEqual(plain.seen.tools.filter((t) => !t.startsWith("tech-lead")), ["dev@claude-code", "reviewer@claude-code"]);
  // Pidiéndolo: la tarea la hizo claude-code, así que el revisor (que también es claude-code) va con la siguiente de su cadena
  const other = await run({ ...ok, team: asked });
  assert.equal(other.state.status, "done", other.state.reason);
  const rev = other.seen.tools.find((t) => t.startsWith("reviewer@"));
  assert.ok(rev && rev !== "reviewer@claude-code", `el revisor usó ${rev}`);
  assert.ok(other.seen.tools.includes("dev@claude-code"), "quien hace la tarea sigue con la suya");
  // Si el revisor no tiene otra herramienta (sin respaldo), revisa con la misma: no se frena por esto
  const alone = await run({ ...ok, team: asked.replace("version: 1", "version: 1\nfailover: off") });
  assert.equal(alone.state.status, "done", alone.state.reason);
  assert.ok(alone.seen.tools.includes("reviewer@claude-code"));
});

test("con qué herramienta se hizo una tarea: el último paso bueno de su dueño", async () => {
  const { authorTool } = await import("../src/run/engine.mjs");
  const state = {
    tasks: { "TASK-1": { role: "dev" } },
    steps: [
      { task: "TASK-1", role: "dev", tool: "codex", ok: true },
      { task: "TASK-1", role: "tester", tool: "cursor", ok: true },
      { task: "TASK-1", role: "dev", tool: "copilot", ok: false },
      { task: "TASK-2", role: "dev", tool: "claude-code", ok: true },
    ],
  };
  assert.equal(authorTool(state, "TASK-1", "tester"), "codex", "ni el paso que falló ni el de otra tarea");
  assert.equal(authorTool(state, "TASK-1", "dev"), null, "el dueño no se revisa a sí mismo");
  assert.equal(authorTool(state, "TASK-9", "tester"), null);
});
