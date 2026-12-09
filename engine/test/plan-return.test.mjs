import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEngine } from "../src/run/engine.mjs";

// En la planificación, un revisor le devuelve el trabajo a quien lo escribió (`when: changes_requested`): ese rol lo
// corrige y la planificación sigue de ahí. Antes la condición se ofrecía pero no se seguía, y el revisor terminaba
// haciendo consultas que nadie podía resolver (quien responde una consulta no modifica archivos) hasta bloquearse.
// Equipo agnóstico, con la forma del equipo Scrum: quien arma el plan, quien lo detalla y quien lo revisa.

const TEAM = `
version: 1
name: plan
roles:
  product-owner:
    tool: claude-code
    stage: plan
    access: write
    produces: [backlog]
  analista:
    tool: claude-code
    stage: plan
    access: write
    produces: [refinamiento]
    consumes: [backlog]
  scrum-master:
    tool: claude-code
    stage: plan
    access: read-only
    produces: [revision]
    consumes: [backlog, refinamiento]
flow:
  - product-owner -> analista
  - analista -> scrum-master
  - scrum-master -> product-owner: { when: changes_requested }
`;

function setup() {
  const root = mkdtempSync(join(tmpdir(), "osm-planret-"));
  const home = mkdtempSync(join(tmpdir(), "osm-planret-home-"));
  process.env.OPENSOMA_HOME = home;
  const sh = (args) => spawnSync("git", args, { cwd: root, encoding: "utf8", windowsHide: true });
  sh(["init", "-q", "-b", "main"]);
  writeFileSync(join(root, "README.md"), "# demo\n");
  sh(["add", "-A"]);
  sh(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init"]);
  writeFileSync(join(root, "team.yaml"), TEAM);
  return {
    root,
    cleanup() {
      delete process.env.OPENSOMA_HOME;
      rmSync(root, { recursive: true, force: true });
      rmSync(home, { recursive: true, force: true });
    },
  };
}

const reply = (text) => ({ ok: true, text, costUsd: 0, durationMs: 1 });

test("el revisor de la planificación devuelve el plan: lo corrige quien lo escribió, vuelve a pasar por todos y termina", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    const order = [];
    const prompts = {};
    let reviews = 0;
    const runStep = async (step) => {
      order.push(step.roleId);
      (prompts[step.roleId] ??= []).push(step.prompt);
      if (step.roleId === "product-owner") writeFileSync(join(step.cwd, "backlog.md"), `# Backlog ${order.length}\n`);
      if (step.roleId === "scrum-master") {
        reviews += 1;
        if (reviews === 1) return reply("H7 y H9 no tienen criterios de aceptación: agregalos.\nRESULTADO: changes_requested");
      }
      return reply("RESULTADO: ok");
    };
    const engine = createEngine(root, { runStep, availableTools: () => ({ "claude-code": "x" }) });
    const state = await engine.start("Armar el backlog", { id: "p1" });
    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(order, ["product-owner", "analista", "scrum-master", "product-owner", "analista", "scrum-master"]);
    assert.match(prompts["product-owner"][1], /H7 y H9 no tienen criterios de aceptación/, "la devolución le llega a quien escribió el plan");
    // Al revisor, cuando puede consultar, se le dice que una consulta no sirve para pedir cambios
    assert.match(prompts["scrum-master"][0], /RESULTADO: changes_requested/);
    const events = readFileSync(join(root, ".opensoma", "runs", "p1", "events.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
    const back = events.find((e) => e.type === "handoff" && e.from === "scrum-master");
    assert.deepEqual([back.to, back.when, back.attempt], ["product-owner", "changes_requested", 1]);
  } finally {
    cleanup();
  }
});

test("si el revisor devuelve una y otra vez, decide la persona y su decisión le llega a quien escribió el plan (no da vueltas sin fin)", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  const { answerQuestion, listQuestions } = await import("../src/run/questions.mjs");
  const asked = [];
  const timer = setInterval(() => {
    for (const q of listQuestions(root, "p2")) {
      if (q.answer !== null) continue;
      asked.push(q.question);
      answerQuestion(root, "p2", q.id, "Dejalo como está: H7 y H9 se detallan en el sprint que viene");
    }
  }, 50);
  try {
    const order = [];
    const prompts = [];
    const runStep = async (step) => {
      order.push(step.roleId);
      if (step.roleId === "product-owner") prompts.push(step.prompt);
      // El revisor insiste hasta que la persona decide; después aprueba
      if (step.roleId === "scrum-master") return reply(asked.length ? "RESULTADO: ok" : "Sigue faltando lo mismo.\nRESULTADO: changes_requested");
      return reply("RESULTADO: ok");
    };
    const engine = createEngine(root, { runStep, availableTools: () => ({ "claude-code": "x" }) });
    const state = await engine.start("Armar el backlog", { id: "p2" });
    assert.equal(state.status, "done", state.reason);
    assert.equal(asked.length, 1);
    assert.match(asked[0], /le devolvió el trabajo a product-owner 3 veces/);
    assert.equal(order.filter((r) => r === "scrum-master").length, 5, "tres devoluciones, la cuarta va a la persona, y aprueba");
    assert.match(prompts.at(-1), /persona \(decisión: manda sobre lo anterior\)[\s\S]*H7 y H9 se detallan en el sprint que viene/);
  } finally {
    clearInterval(timer);
    cleanup();
  }
});

test("sin el camino de vuelta escrito (se perdió al guardar el equipo), el revisor igual le devuelve el trabajo a quien nombra en PARA", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    // Como quedó el team.yaml de Aurora: el mismo equipo, sin `scrum-master -> product-owner: { when: … }`
    writeFileSync(join(root, "team.yaml"), TEAM.replace("  - scrum-master -> product-owner: { when: changes_requested }\n", ""));
    const order = [];
    const prompts = {};
    let reviews = 0;
    const runStep = async (step) => {
      order.push(step.roleId);
      (prompts[step.roleId] ??= []).push(step.prompt);
      if (step.roleId === "scrum-master" && ++reviews === 1) return reply("Faltan las dependencias de E5.\nPARA: product-owner\nRESULTADO: changes_requested");
      return reply("RESULTADO: ok");
    };
    const engine = createEngine(root, { runStep, availableTools: () => ({ "claude-code": "x" }) });
    const state = await engine.start("Armar el backlog", { id: "p3" });
    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(order, ["product-owner", "analista", "scrum-master", "product-owner", "analista", "scrum-master"]);
    assert.match(prompts["scrum-master"][0], /PARA: <rol>` con quién los aplica: `product-owner`, `analista`/);
    assert.match(prompts["product-owner"][1], /Faltan las dependencias de E5/);
    // Sin PARA, va a quien trabajó justo antes
    assert.doesNotMatch(prompts["product-owner"][0], /Si lo que hicieron antes tiene que corregirse/, "el primero no tiene a quién devolver");
  } finally {
    cleanup();
  }
});

test("un backlog que no cierra (dependencia que no existe) vuelve a quien lo escribió antes de seguir, y con varios caminos de vuelta el revisor elige con PARA", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  const { mkdirSync } = await import("node:fs");
  try {
    writeFileSync(join(root, "team.yaml"), TEAM.replace("  - scrum-master -> product-owner: { when: changes_requested }\n", "  - scrum-master -> product-owner: { when: changes_requested }\n  - scrum-master -> analista: { when: changes_requested }\n"));
    const order = [];
    const prompts = {};
    const backlog = (deps) => JSON.stringify({ resumen: "x", sprints: [{ numero: 1, objetivo: "uno" }], items: [{ clave: "a", titulo: "El alta queda hecha", detalle: "d", entrega: "specs/a.md", oficio: "relevamiento", depende_de: deps }] });
    let po = 0;
    let sm = 0;
    const runStep = async (step) => {
      order.push(step.roleId);
      (prompts[step.roleId] ??= []).push(step.prompt);
      if (step.roleId === "product-owner") {
        mkdirSync(join(step.cwd, "specs", "scrum"), { recursive: true });
        writeFileSync(join(step.cwd, "specs", "scrum", "backlog.json"), backlog(++po === 1 ? ["no-existe"] : []));
      }
      if (step.roleId === "scrum-master" && ++sm === 1) return reply("A «a» le falta un criterio.\nPARA: analista\nRESULTADO: changes_requested");
      return reply("RESULTADO: ok");
    };
    const engine = createEngine(root, { runStep, availableTools: () => ({ "claude-code": "x" }) });
    const state = await engine.start("Armar el backlog", { id: "p4" });
    assert.equal(state.status, "done", state.reason);
    // El PO lo corrige antes de que lo vea nadie; después el revisor se lo devuelve al analista (no al PO)
    assert.deepEqual(order, ["product-owner", "product-owner", "analista", "scrum-master", "analista", "scrum-master"]);
    assert.match(prompts["product-owner"][1], /depende de «no-existe», que no está en la propuesta/);
    assert.match(prompts["scrum-master"][0], /con quién los aplica: `product-owner`, `analista`/);
  } finally {
    cleanup();
  }
});

test("después de tres devoluciones no se le pregunta a la persona: quien lo hizo tiene una última vuelta y la planificación sigue (el que revisa no arregla el trabajo de otro)", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  const { listQuestions } = await import("../src/run/questions.mjs");
  try {
    const order = [];
    const po = [];
    const runStep = async (step) => {
      order.push(step.roleId);
      if (step.roleId === "product-owner") po.push(step.prompt);
      // Cada vuelta encuentra una dependencia nueva (como pasó en Aurora) y nunca termina de aprobar
      if (step.roleId === "analista") return reply(`Falta otra dependencia (${order.filter((r) => r === "analista").length}).\nPARA: product-owner\nRESULTADO: changes_requested`);
      return reply("RESULTADO: ok");
    };
    const engine = createEngine(root, { runStep, availableTools: () => ({ "claude-code": "x" }) });
    const state = await engine.start("Armar el backlog", { id: "p5" });
    assert.equal(state.status, "done", state.reason);
    assert.equal(listQuestions(root, "p5").length, 0, "a la persona no le llega ninguna pregunta");
    assert.equal(order.filter((r) => r === "product-owner").length, 5, "el original, tres correcciones y la última vuelta");
    assert.equal(order.filter((r) => r === "analista").length, 5, "cuatro devoluciones y, después de la última vuelta, se sigue");
    assert.match(po.at(-1), /última vuelta[\s\S]*/);
    assert.match(po.at(-1), /Falta otra dependencia \(4\)/);
    assert.doesNotMatch(po.at(-2), /última vuelta/);
    assert.equal(order.at(-1), "scrum-master", "la planificación siguió con el rol siguiente");
  } finally {
    cleanup();
  }
});

test("una herramienta que corta con «bloqueado» sin terminar: se le pide a ella misma que siga, antes de pasar a otra que empieza de cero", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    const calls = [];
    const resumes = [];
    const runStep = async (step) => {
      calls.push([step.roleId, step.tool, /Seguí: eso no es un bloqueo/.test(step.prompt)]);
      // Como Codex en Aurora: leyó cuatro fichas de treinta y cortó
      if (step.roleId === "product-owner" && !/Seguí: eso no es un bloqueo/.test(step.prompt)) {
        return { ...reply("Leí la página principal y cuatro fichas.\nLa lectura de las demás fichas quedó pendiente.\nRESULTADO: bloqueado"), sessionId: "conv-1" };
      }
      if (step.roleId === "product-owner") resumes.push([step.resumeSession ?? null, /## Tu rol|# Sesión/.test(step.prompt)]);
      return reply("RESULTADO: ok");
    };
    // Hay otra herramienta disponible: igual sigue la misma
    const engine = createEngine(root, { runStep, availableTools: () => ({ "claude-code": "x", codex: "y" }) });
    const state = await engine.start("Armar el backlog", { id: "p6" });
    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(calls.slice(0, 2), [
      ["product-owner", "claude-code", false],
      ["product-owner", "claude-code", true],
    ]);
    assert.equal(calls.filter((c) => c[0] === "product-owner").length, 2, "no pasó a otra herramienta");
    // Sigue en su misma conversación (no vuelve a leer todo): solo le llega el pedido de seguir, no el encargo entero
    assert.deepEqual(resumes, [["conv-1", false]]);
  } finally {
    cleanup();
  }
});

test("si la herramienta no puede retomar su conversación, se le pide lo mismo de cero (con el encargo entero)", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    const po = [];
    const runStep = async (step) => {
      if (step.roleId !== "product-owner") return reply("RESULTADO: ok");
      po.push([step.resumeSession ?? null, /Seguí: eso no es un bloqueo/.test(step.prompt), /# Sesión/.test(step.prompt)]);
      if (po.length === 1) return { ...reply("Quedó pendiente.\nRESULTADO: bloqueado"), sessionId: "conv-2" };
      // La conversación ya no existe
      if (step.resumeSession) return { ok: false, text: "", costUsd: 0, durationMs: 1, error: "No conversation found with session ID conv-2" };
      return reply("RESULTADO: ok");
    };
    const engine = createEngine(root, { runStep, availableTools: () => ({ "claude-code": "x" }) });
    const state = await engine.start("Armar el backlog", { id: "p7" });
    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(po, [
      [null, false, true],
      ["conv-2", true, false],
      [null, true, true],
    ]);
  } finally {
    cleanup();
  }
});

test("una herramienta cortada por tiempo mientras trabajaba sigue en su misma conversación, una vez, antes de pasar a otra que empieza de cero", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    const po = [];
    const runStep = async (step) => {
      if (step.roleId !== "product-owner") return reply("RESULTADO: ok");
      po.push([step.tool, step.resumeSession ?? null, /Seguí donde quedaste/.test(step.prompt), /# Sesión/.test(step.prompt)]);
      // Como Claude Code en Aurora: iba por el tercer documento de seis cuando llegó el tope
      if (po.length === 1) return { ok: false, text: "", costUsd: 0, durationMs: 1, timedOut: true, idle: false, sessionId: "conv-7", error: "no terminó en 30 min (seguía trabajando): se cortó por tiempo" };
      return reply("RESULTADO: ok");
    };
    const engine = createEngine(root, { runStep, availableTools: () => ({ "claude-code": "x", codex: "y" }) });
    const state = await engine.start("Armar el backlog", { id: "p8" });
    assert.equal(state.status, "done", state.reason);
    // Sigue la misma, en su conversación, solo con el pedido de seguir (no el encargo entero)
    assert.deepEqual(po, [
      ["claude-code", null, false, true],
      ["claude-code", "conv-7", true, false],
    ]);
  } finally {
    cleanup();
  }
});

test("si después de seguir vuelve a llegar al tope, ahí sí el paso pasa a otra herramienta", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    const po = [];
    const runStep = async (step) => {
      if (step.roleId !== "product-owner") return reply("RESULTADO: ok");
      po.push([step.tool, step.resumeSession ?? null]);
      if (step.tool === "claude-code") return { ok: false, text: "", costUsd: 0, durationMs: 1, timedOut: true, idle: false, sessionId: "conv-8", error: "no terminó" };
      return reply("RESULTADO: ok");
    };
    const engine = createEngine(root, { runStep, availableTools: () => ({ "claude-code": "x", codex: "y" }) });
    const state = await engine.start("Armar el backlog", { id: "p9" });
    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(po, [
      ["claude-code", null],
      ["claude-code", "conv-8"],
      ["codex", null],
    ]);
  } finally {
    cleanup();
  }
});


test("la devolución del plan le llega entera a quien lo escribió, no solo sus últimas líneas", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    const prompts = [];
    const reviewer = [];
    let reviews = 0;
    const points = Array.from({ length: 12 }, (_, i) => `${i + 1}. \`item-${i + 1}\` usa lo de otro ítem y no lo tiene en depende_de: sumalo.`);
    const runStep = async (step) => {
      if (step.roleId === "product-owner") {
        prompts.push(step.prompt);
        writeFileSync(join(step.cwd, "backlog.md"), `# Backlog ${prompts.length}\n`);
      }
      if (step.roleId === "scrum-master") reviewer.push(step.prompt);
      if (step.roleId === "scrum-master" && ++reviews === 1) {
        return reply(
          ["Revisé el backlog.", "", "**PARA: product-owner**", "", ...points, "", "En cada caso actualizá el JSON y el MD.", "", "## Sugerencias (no bloquean)", "", "- Una.", "- Dos.", "", "RESULTADO: changes_requested"].join("\n"),
        );
      }
      return reply("RESULTADO: ok");
    };
    const state = await createEngine(root, { runStep, availableTools: () => ({ "claude-code": "x" }) }).start("Armar el backlog", { id: "p9" });
    assert.equal(state.status, "done", state.reason);
    const asked = prompts[1].split("## Devoluciones y respuestas a tener en cuenta")[1] ?? "";
    for (const p of points) assert.ok(asked.includes(p), `falta: ${p}`);
    assert.match(asked, /Sugerencias \(no bloquean\)/);
    // Quien devolvió vuelve con su pedido y lo comprueba: no alcanza con que el otro diga que lo aplicó
    assert.doesNotMatch(reviewer[0], /pediste:/);
    const mine = reviewer[1].split("pediste:")[1] ?? "";
    for (const p of points) assert.ok(mine.includes(p), `al que devolvió le falta: ${p}`);
    assert.match(mine, /Respuesta de product-owner:[\s\S]*punto por punto/);
    assert.doesNotMatch(asked.split("## Lo que entregás")[0].split("## Cierre")[0], /^\**RESULTADO: changes_requested/m);
  } finally {
    cleanup();
  }
});

test("al que llega al tope del paso se le dice en qué se le fue el tiempo, con cualquier equipo: sale de su actividad", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  const now = Date.now;
  let skew = 0;
  Date.now = () => now() + skew;
  try {
    const po = [];
    const runStep = async (step) => {
      if (step.roleId !== "product-owner") return reply("RESULTADO: ok");
      po.push(step.prompt);
      if (po.length > 1) return reply("RESULTADO: ok");
      // Como el diseñador en Aurora: un rato de trabajo y después tandas largas de un programa que saca capturas
      const did = (min, kind, text) => {
        step.onActivity({ kind, text });
        skew += min * 60_000;
      };
      did(2, "text", "Empiezo por leer el pedido.");
      did(3, "tool", "Write specs/backlog.md");
      did(9, "tool", "Bash cd C:/trabajo/p8 && node C:/tmp/capturar.mjs tanda 1");
      did(1, "tool", "Edit specs/backlog.md");
      did(9, "tool", "Bash cd C:/trabajo/p8 && node C:/tmp/capturar.mjs tanda 2");
      did(6, "text", "Mientras tanto escribo la documentación, que es larga.");
      return { ok: false, text: "", costUsd: 0, durationMs: 1, timedOut: true, idle: false, sessionId: "conv-9", error: "no terminó en 30 min (seguía trabajando): se cortó por tiempo" };
    };
    const engine = createEngine(root, { runStep, availableTools: () => ({ "claude-code": "x", codex: "y" }) });
    const state = await engine.start("Armar el backlog", { id: "p10" });
    assert.equal(state.status, "done", state.reason);
    assert.equal(po.length, 2);
    assert.match(po[1], /Seguí donde quedaste/);
    assert.match(po[1], /En esto se te fue la mayor parte del tiempo/);
    // Las dos tandas del mismo programa se suman, aunque cambie el número; lo que escribió o dijo no figura
    assert.match(po[1], /- 18 min \(2 veces\): `Bash cd C:\/trabajo\/p8 && node C:\/tmp\/capturar\.mjs tanda 1`/);
    assert.doesNotMatch(po[1], /Write specs|Edit specs|Mientras tanto/);
    assert.match(po[1], /no lo repitas igual/);
  } finally {
    Date.now = now;
    cleanup();
  }
});
