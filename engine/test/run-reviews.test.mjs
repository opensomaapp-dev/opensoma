import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEngine } from "../src/run/engine.mjs";
import { createBoard } from "../src/run/board.mjs";
import { said, testExcerpt } from "../src/run/prompts.mjs";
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
async function run({ reviewer, dev, techLead, tester, team = TEAM, labels = [], devLines = null, devWrites = null, verify = null }) {
  const root = mkdtempSync(join(tmpdir(), "osm-rev-"));
  const sh = (args) => spawnSync("git", args, { cwd: root, encoding: "utf8", windowsHide: true });
  sh(["init", "-q", "-b", "main"]);
  writeFileSync(join(root, "README.md"), "# demo\n");
  sh(["add", "-A"]);
  sh(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init"]);
  writeFileSync(join(root, "team.yaml"), team);
  const seen = { dev: [], reviewer: [], techLead: [], tester: [], tools: [], plan: [] };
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
          } else {
            seen.plan.push(step.prompt);
            createBoard(root).createTask({ title: "Alta de usuario", description: "x", labels: [`run:${runId}`, "role:dev", ...labels] });
          }
        } else if (step.roleId === "dev") {
          seen.dev.push(step.prompt);
          const extra = devLines?.(seen.dev.length) ?? 0;
          writeFileSync(join(step.cwd, "UserService.java"), `class UserService { int v = ${seen.dev.length}; }\n${Array.from({ length: extra }, (_, i) => `// ${seen.dev.length}-${i}\n`).join("")}`);
          devWrites?.(step.cwd, seen.dev.length);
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
      ...(verify ? { runVerify: async () => verify(seen) } : {}),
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

test("una devolución no repite todo el recorrido: quien ya aprobó no revisa de nuevo un arreglo chico, y quien devolvió ve solo lo que cambió", opts, async () => {
  const back = { tester: () => "Probado.\nRESULTADO: ok", reviewer: (_, n) => (n === 1 ? "1. Falta validar el email.\nRESULTADO: changes_requested" : "Resuelto.\nRESULTADO: ok"), team: TEAM_CHAIN };
  const small = await run(back);
  assert.equal(small.state.status, "done", small.state.reason);
  assert.equal(small.seen.dev.length, 2);
  assert.equal(small.seen.tester.length, 1, "el tester ya la había aprobado: no la prueba otra vez");
  assert.equal(small.seen.reviewer.length, 2);
  assert.match(small.seen.reviewer[1], /## Lo que cambió desde tu devolución/);
  assert.match(small.seen.reviewer[1], /int v = 2/);
  assert.doesNotMatch(small.seen.reviewer[1], /## Cambios hechos en esta tarea hasta ahora/);
  assert.match(small.seen.reviewer[0], /## Cambios hechos en esta tarea hasta ahora/);
  // Un arreglo grande ya es otro trabajo: vuelve a pasar por todos
  const big = await run({ ...back, devLines: (n) => (n === 2 ? 300 : 0) });
  assert.equal(big.state.status, "done", big.state.reason);
  assert.equal(big.seen.tester.length, 2, "con 300 líneas nuevas el tester la prueba de nuevo");
  // …pero ve solo lo que cambió desde que la aprobó, no la tarea entera otra vez
  assert.match(big.seen.tester[1], /## Lo que cambió desde que la aprobaste/);
  assert.match(big.seen.tester[1], /no revises ni pruebes la tarea entera de nuevo/);
  assert.doesNotMatch(big.seen.tester[1], /## Cambios hechos en esta tarea hasta ahora|## Lo que cambió desde tu devolución/);
  // Y quien devolvió sabe que es quien mira el arreglo: le toca avisar si rompió algo de alrededor
  assert.match(small.seen.reviewer[1], /Sos quien mira este arreglo[\s\S]*no haya roto ni sacado algo que estaba bien/);
});

test("después de una devolución, quien ya aprobó vuelve a mirar solo si el arreglo tocó algo que nadie pidió; los archivos que escribe un programa no cuentan", opts, async () => {
  const names = (_, n) =>
    n === 1
      ? "Revisé el alta completa.\n\n1. `UserService.java`: falta validar el email antes de guardar y el mensaje de error no dice qué campo falló.\n2. `UserService.java`: el método mezcla la validación con el guardado; separalos.\n\nRESULTADO: changes_requested"
      : "Resuelto.\nRESULTADO: ok";
  const base = { tester: () => "Probado.\nRESULTADO: ok", reviewer: names, team: TEAM_CHAIN };
  // Arreglo mediano, todo en el archivo que nombró el revisor: lo mira el revisor, el tester no repite
  const asked = await run({ ...base, devLines: (n) => (n === 2 ? 300 : 0) });
  assert.equal(asked.state.status, "done", asked.state.reason);
  assert.equal(asked.seen.tester.length, 1, "300 líneas en el archivo pedido: el tester no la prueba de nuevo");
  assert.equal(asked.seen.reviewer.length, 2);
  // Rehacer el archivo ya es otro trabajo, lo haya pedido quien lo haya pedido
  const rewrite = await run({ ...base, devLines: (n) => (n === 2 ? 700 : 0) });
  assert.equal(rewrite.seen.tester.length, 2, "700 líneas: vuelve a pasar por el tester");
  // El arreglo tocó además un archivo que nadie pidió: el tester lo ve de nuevo
  const beyond = await run({
    ...base,
    devWrites: (cwd, n) => n === 2 && writeFileSync(join(cwd, "Billing.java"), Array.from({ length: 300 }, (_, i) => `// cobro ${i}\n`).join("")),
  });
  assert.equal(beyond.state.status, "done", beyond.state.reason);
  assert.equal(beyond.seen.tester.length, 2, "tocó Billing.java, que nadie pidió");
  assert.match(beyond.seen.tester[1], /## Lo que cambió desde que la aprobaste[\s\S]*Billing\.java/);
  // Un arreglo chico que mueve cientos de líneas de las versiones de las dependencias sigue siendo chico
  const lock = await run({
    ...base,
    reviewer: (_, n) => (n === 1 ? "1. Subí la dependencia vulnerable.\nRESULTADO: changes_requested" : "Resuelto.\nRESULTADO: ok"),
    devWrites: (cwd, n) => n === 2 && writeFileSync(join(cwd, "pnpm-lock.yaml"), Array.from({ length: 900 }, (_, i) => `  paquete-${i}: 1.0.${i}\n`).join("")),
  });
  assert.equal(lock.state.status, "done", lock.state.reason);
  assert.equal(lock.seen.tester.length, 1, "pnpm-lock.yaml lo escribe un programa: no cuenta");
});

test("un revisor «solo cuando hace falta» revisa las tareas que quien planificó marcó para él; sin marcas, todas", opts, async () => {
  const { changedLines, reviewMarks } = await import("../src/run/engine.mjs");
  assert.equal(changedLines("--- a/x\n+++ b/x\n@@ -1 +1,2 @@\n-uno\n+dos\n+tres\n igual\n"), 3);
  assert.deepEqual(reviewMarks(["run:x", "revisa:reviewer"]), ["reviewer"]);
  assert.deepEqual(reviewMarks(["revisa:nadie"]), ["nadie"]);
  assert.equal(reviewMarks(["run:x", "role:dev"]), null);
  const team = TEAM.replace("    description: Revisa calidad", "    description: Revisa calidad\n    when_needed: true");
  assert.notEqual(team, TEAM);
  const ok = { reviewer: () => "Bien.\nRESULTADO: ok", team };
  // A quien planifica se le explica cómo marcar
  const none = await run({ ...ok, labels: ["revisa:nadie"] });
  assert.equal(none.state.status, "done", none.state.reason);
  assert.match(none.seen.plan[0], /`reviewer` \*\*no revisa todas las tareas\*\*[\s\S]*`revisa:<agente>`[\s\S]*`revisa:nadie`/);
  assert.equal(none.seen.reviewer.length, 0, "la tarea no era para él");
  const marked = await run({ ...ok, labels: ["revisa:reviewer"] });
  assert.equal(marked.seen.reviewer.length, 1);
  // Quien planificó no marcó nada: nadie se queda sin revisión
  const plain = await run(ok);
  assert.equal(plain.state.status, "done", plain.state.reason);
  assert.equal(plain.seen.reviewer.length, 1);
  // Y un equipo que no lo pide no recibe la explicación
  const usual = await run({ reviewer: () => "Bien.\nRESULTADO: ok", labels: ["revisa:nadie"] });
  assert.doesNotMatch(usual.seen.plan[0], /revisa:/);
  assert.equal(usual.seen.reviewer.length, 1, "sin la opción, la etiqueta no saltea a nadie");
});

test("la verificación del proyecto corre apenas el dev entrega: si falla vuelve a él sin que nadie más gaste un paso, y quien revisa sabe que ya pasó", opts, async () => {
  const team = TEAM_CHAIN.replace("name: devoluciones", 'name: devoluciones\nverify: "node check.mjs"');
  assert.notEqual(team, TEAM_CHAIN);
  const calls = [];
  const { state, seen } = await run({
    team,
    tester: () => "Probado.\nRESULTADO: ok",
    reviewer: () => "Bien.\nRESULTADO: ok",
    // Falla con lo primero que entrega el dev (las dos veces: no es un test inestable) y pasa con su corrección
    verify: (now) => {
      calls.push({ dev: now.dev.length, tester: now.tester.length });
      const ok = now.dev.length >= 2;
      return { ok, exitCode: ok ? 0 : 1, output: ok ? "todo bien" : "FAILED tests/test_alta.py::test_email - assert 1 == 2", durationMs: 1, timedOut: false };
    },
  });
  assert.equal(state.status, "done", state.reason);
  assert.deepEqual(calls.slice(0, 2), [{ dev: 1, tester: 0 }, { dev: 1, tester: 0 }], "se verifica antes de que el tester la vea");
  assert.equal(seen.dev.length, 2);
  assert.match(seen.dev[1], /verificación del proyecto[\s\S]*`node check\.mjs` falla[\s\S]*test_email/);
  assert.equal(seen.tester.length, 1, "el tester la ve una sola vez, ya verificada");
  assert.equal(seen.reviewer.length, 1);
  assert.match(seen.tester[0], /\*\*ya la corrió\*\* sobre este mismo trabajo[\s\S]*\*\*pasó\*\*/);
  assert.match(seen.reviewer[0], /\*\*ya la corrió\*\*/);
  assert.doesNotMatch(seen.dev[0], /ya la corrió/);
  // Dos que fallaron, la que pasó y la verificación final de la sesión: al integrar la tarea no se repite
  assert.equal(calls.length, 4, "al integrar no se repite: es el mismo trabajo sobre lo mismo");
});

/**
 * Una devolución **como las escriben los agentes de verdad** (así fueron las de Aurora): primero cuentan largo lo que
 * miraron, el pedido numerado va al final, con el PARA en negrita en el medio y las sugerencias después. Las pruebas
 * de una línea («Falta X.») no ven lo que se pierde cuando el motor recorta.
 */
function realReturn(points, { story = 6000 } = {}) {
  const told = [];
  for (let i = 0; told.join("\n").length < story; i++) told.push(`Revisé el archivo ${i} contra los criterios de aceptación, corrí lo que pude y comparé el resultado con lo que pide la especificación, punto por punto.`);
  return [
    "## Qué hice",
    "",
    ...told,
    "",
    "## Cambios a aplicar",
    "",
    "**PARA: dev**",
    "",
    ...points,
    "",
    "En cada caso corregí el archivo y su prueba.",
    "",
    "## Sugerencias (no bloquean)",
    "",
    "- Renombrar la variable.",
    "- Sumar un comentario.",
    "- Ordenar los imports.",
    "",
    "RESULTADO: changes_requested",
  ].join("\n");
}
const POINTS = Array.from({ length: 9 }, (_, i) => `${i + 1}. \`Archivo${i + 1}.java\` — falta validar el campo-${i + 1}: agregalo.`);
const hasAll = (text, where) => {
  for (const pt of POINTS) assert.ok(String(text).includes(pt), `${where}: se perdió «${pt}»`);
};

test("una devolución larga, como las de verdad, le llega entera a quien corrige y a quien la verifica después", opts, async () => {
  const { state, seen } = await run({
    reviewer: (_, n) => (n === 1 ? realReturn(POINTS) : "Resuelto.\nRESULTADO: ok"),
  });
  assert.equal(state.status, "done", state.reason);
  hasAll(seen.dev[1], "el dev");
  // Quien devolvió vuelve con su propio pedido: antes se guardaban las primeras 4000 letras (el relato, sin el pedido)
  hasAll(seen.reviewer[1].split("En la ronda 1 pediste:")[1], "el revisor, al verificar");
});

test("con una devolución larga, quien decide cuando no hay acuerdo ve todo lo que se pidió", opts, async () => {
  const { state, seen } = await run({
    reviewer: (prompt) => (prompt.includes("Decisión del líder técnico") ? "Con la decisión, está bien.\nRESULTADO: ok" : realReturn(POINTS)),
  });
  assert.equal(state.status, "done", state.reason);
  assert.equal(seen.techLead.length, 1);
  hasAll(seen.techLead[0], "el líder técnico");
  // Y en la vuelta siguiente, de la ronda anterior le queda al dev lo que se pedía, no la primera línea del relato
  const before = seen.dev[2].split("Lo que ya te había pedido antes:")[1]?.split("Pedido de ahora:")[0] ?? "";
  assert.match(before, /Ronda 1: [\s\S]*Archivo1\.java/);
});

test("lo que dijo un agente no se corta por el principio ni por el final: si es larguísimo, se saltea el medio y se avisa", () => {
  assert.equal(said("  corto  "), "corto");
  const long = `EMPIEZA ${"x".repeat(30000)} TERMINA`;
  const out = said(long);
  assert.ok(out.startsWith("EMPIEZA") && out.endsWith("TERMINA"));
  assert.match(out, /se saltean \d+ caracteres del medio/);
  assert.ok(out.length < 12200);
});
