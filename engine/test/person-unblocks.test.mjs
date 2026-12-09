import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEngine, loadRun, stopRun } from "../src/run/engine.mjs";
import { createBoard } from "../src/run/board.mjs";
import { answerQuestion, listQuestions } from "../src/run/questions.mjs";

// **Nada frena la sesión si la persona lo puede resolver.** Lo que los agentes no pueden hacer (instalar algo, dar un
// permiso, iniciar sesión en una herramienta, un dato, una decisión) se le pregunta a la persona, y la sesión sigue
// con su respuesta. Equipo agnóstico: quien arma el trabajo, quien lo hace y quien lo revisa.

const TEAM = `
version: 1
name: autonomo
roles:
  coordinadora:
    tool: claude-code
    produces: [tasks]
  redactora:
    tool: claude-code
    consumes: [tasks]
    produces: [code]
  revisora:
    tool: claude-code
    consumes: [code]
    produces: [review]
flow:
  - coordinadora -> redactora
  - redactora -> revisora
  - revisora -> redactora: { when: changes_requested }
`;

function setup() {
  const root = mkdtempSync(join(tmpdir(), "osm-persona-"));
  const home = mkdtempSync(join(tmpdir(), "osm-persona-home-"));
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

/** La persona: contesta lo que le preguntan (como desde el panel o el celular) y anota qué le preguntaron. */
function person(root, runId, reply) {
  const asked = [];
  const timer = setInterval(() => {
    for (const q of listQuestions(root, runId)) {
      if (q.answer !== null) continue;
      asked.push(q.question);
      answerQuestion(root, runId, q.id, reply(q.question, asked.length));
    }
  }, 50);
  return { asked, stop: () => clearInterval(timer) };
}

const reply = (text) => ({ ok: true, text, costUsd: 0, durationMs: 1 });
const runIdOf = (step) => step.prompt.match(/^# Sesión (\S+)/m)[1];

test("un rol que se traba (hay que instalar algo) le pregunta a la persona, y con su respuesta la sesión sigue y termina", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  const p = person(root, "u1", () => "Ya instalé Docker y lo dejé andando");
  try {
    const engine = createEngine(root, {
      availableTools: () => ({ "claude-code": "x" }),
      runStep: async (step) => {
        if (step.roleId === "coordinadora") {
          if (!/Ya instalé Docker/.test(step.prompt)) return reply("Para armar las tareas necesito Docker y no está instalado.\nRESULTADO: bloqueado");
          createBoard(root).createTask({ title: "Escrito", description: "x", labels: [`run:${runIdOf(step)}`, "role:redactora"] });
          return reply("RESULTADO: ok");
        }
        if (step.roleId === "redactora") writeFileSync(join(step.cwd, "escrito.md"), "Escrito\n");
        return reply("RESULTADO: ok");
      },
    });
    const state = await engine.start("Preparar el escrito", { id: "u1" });
    assert.equal(state.status, "done", state.reason);
    assert.equal(p.asked.length, 1);
    assert.match(p.asked[0], /coordinadora no puede seguir solo[\s\S]*necesito Docker/);
  } finally {
    p.stop();
    cleanup();
  }
});

test("ninguna herramienta pudo hacer el paso (sin sesión iniciada): se le pide a la persona, y al responder se reintenta", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  const p = person(root, "u2", () => "listo, ya inicié sesión");
  try {
    let fails = 1;
    const engine = createEngine(root, {
      availableTools: () => ({ "claude-code": "x" }),
      runStep: async (step) => {
        if (step.roleId === "redactora" && fails > 0) {
          fails -= 1;
          return { ok: false, text: "", error: "Not logged in · Please run /login", costUsd: 0, durationMs: 1, exitCode: 1 };
        }
        if (step.roleId === "coordinadora") createBoard(root).createTask({ title: "Escrito", description: "x", labels: [`run:${runIdOf(step)}`, "role:redactora"] });
        if (step.roleId === "redactora") writeFileSync(join(step.cwd, "escrito.md"), "Escrito\n");
        return reply("RESULTADO: ok");
      },
    });
    const state = await engine.start("Preparar el escrito", { id: "u2" });
    assert.equal(state.status, "done", state.reason);
    assert.equal(p.asked.length, 1);
    assert.match(p.asked[0], /redactora no pudo hacer su paso[\s\S]*sesión iniciada/);
  } finally {
    p.stop();
    cleanup();
  }
});

test("muchas consultas entre agentes sin avanzar: decide quien coordina y, si dice que es de la persona, le pregunta y el paso sigue", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  const p = person(root, "u3", () => "Usá la plantilla 3");
  try {
    const engine = createEngine(root, {
      availableTools: () => ({ "claude-code": "x" }),
      runStep: async (step) => {
        if (step.roleId === "coordinadora" && /^# Sesión \S+ — \S+ se trabó/m.test(step.prompt)) return reply("La plantilla la elige el estudio: no está en ningún lado.\nDECISION: persona\nRESULTADO: ok");
        if (step.roleId === "coordinadora") {
          createBoard(root).createTask({ title: "Escrito", description: "x", labels: [`run:${runIdOf(step)}`, "role:redactora"] });
          return reply("RESULTADO: ok");
        }
        if (step.roleId === "redactora") {
          if (/Usá la plantilla 3/.test(step.prompt)) {
            writeFileSync(join(step.cwd, "escrito.md"), "Escrito\n");
            return reply("RESULTADO: ok");
          }
          return reply("¿Qué plantilla uso?\nPARA: revisora\nRESULTADO: pregunta");
        }
        // La revisora no sabe (contesta a la consulta sin resolverla) y después aprueba
        return reply(/consulta para revisora/.test(step.prompt) ? "No sé, no está definido.\nRESULTADO: ok" : "RESULTADO: ok");
      },
    });
    const state = await engine.start("Preparar el escrito", { id: "u3" });
    assert.equal(state.status, "done", state.reason);
    assert.equal(p.asked.length, 1);
    assert.match(p.asked[0], /redactora hizo 4 consultas y todavía no puede avanzar[\s\S]*¿Qué plantilla uso\?/);
    assert.match(p.asked[0], /La plantilla la elige el estudio/, "le llega lo que dijo quien coordina");
  } finally {
    p.stop();
    cleanup();
  }
});

test("si la persona detiene la sesión mientras le preguntan, la sesión deja de esperar", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    const engine = createEngine(root, { availableTools: () => ({ "claude-code": "x" }), runStep: async () => reply("Falta un dato.\nRESULTADO: bloqueado") });
    const running = engine.start("Preparar el escrito", { id: "u4" });
    for (let i = 0; i < 200 && !listQuestions(root, "u4").length; i++) await new Promise((r) => setTimeout(r, 50));
    assert.equal(listQuestions(root, "u4").length, 1, "le preguntó a la persona en vez de frenarse");
    assert.equal(loadRun(root, "u4").status, "running", "mientras espera, la sesión sigue viva");
    await stopRun(root, "u4");
    const state = await running;
    assert.notEqual(state.status, "running");
    assert.equal(loadRun(root, "u4").status, "stopped");
  } finally {
    cleanup();
  }
});

test("un agente se traba por algo del equipo: decide quien coordina y el paso sigue sin preguntarle a la persona", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  const p = person(root, "u5", () => "no debería preguntarme");
  try {
    const engine = createEngine(root, {
      availableTools: () => ({ "claude-code": "x" }),
      runStep: async (step) => {
        if (step.roleId === "coordinadora" && /^# Sesión \S+ — \S+ se trabó/m.test(step.prompt)) {
          assert.match(step.prompt, /No sé qué formato de fecha usar/, "ve lo que frenó al agente");
          return reply("Es una decisión técnica.\nDECISION: seguir\nUsá fechas ISO 8601 (AAAA-MM-DD).\nRESULTADO: ok");
        }
        if (step.roleId === "coordinadora") {
          createBoard(root).createTask({ title: "Escrito", description: "x", labels: [`run:${runIdOf(step)}`, "role:redactora"] });
          return reply("RESULTADO: ok");
        }
        if (step.roleId === "redactora") {
          if (!/ISO 8601/.test(step.prompt)) return reply("No sé qué formato de fecha usar.\nRESULTADO: bloqueado");
          writeFileSync(join(step.cwd, "escrito.md"), "Escrito 2026-11-27\n");
        }
        return reply("RESULTADO: ok");
      },
    });
    const state = await engine.start("Preparar el escrito", { id: "u5" });
    assert.equal(state.status, "done", state.reason);
    assert.equal(p.asked.length, 0, "a la persona no le llegó nada");
  } finally {
    p.stop();
    cleanup();
  }
});

test("lo que le falta lo hace otra tarea de la sesión: espera a que termine, se junta su trabajo y sigue (la persona no se entera)", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  const p = person(root, "u6", () => "no debería preguntarme");
  try {
    const seen = [];
    const engine = createEngine(root, {
      availableTools: () => ({ "claude-code": "x" }),
      runStep: async (step) => {
        if (step.roleId === "coordinadora") {
          const b = createBoard(root);
          b.createTask({ title: "Medir los reintentos", description: "x", labels: [`run:${runIdOf(step)}`, "role:redactora"] });
          b.createTask({ title: "Hacer los reintentos", description: "x", labels: [`run:${runIdOf(step)}`, "role:redactora"] });
          return reply("RESULTADO: ok");
        }
        if (step.roleId === "redactora") {
          const mine = step.prompt.split("## Las otras tareas")[0];
          if (/Medir los reintentos/.test(mine)) {
            const other = step.prompt.match(/^- (\S+) — Hacer los reintentos/m)?.[1];
            const resumed = /Ya terminó y junté su trabajo/.test(step.prompt);
            seen.push({ resumed, hasFile: existsSync(join(step.cwd, "reintentos.md")) });
            if (!resumed) return reply(`Dejé lo que se puede; los reintentos los hace otra tarea.\nESPERA: ${other}\nRESULTADO: espera`);
            writeFileSync(join(step.cwd, "medicion.md"), "Medición\n");
            return reply("RESULTADO: ok");
          }
          writeFileSync(join(step.cwd, "reintentos.md"), "Reintentos\n");
        }
        return reply("RESULTADO: ok");
      },
    });
    const state = await engine.start("Reintentos y su medición", { id: "u6" });
    assert.equal(state.status, "done", state.reason);
    assert.equal(p.asked.length, 0, "a la persona no le llegó nada");
    assert.equal(seen.length, 2, "se pausó una vez y se retomó");
    assert.equal(seen[1].resumed, true, "al retomar sabe que la otra terminó");
    assert.equal(seen[1].hasFile, true, "y tiene su trabajo en la carpeta");
    const events = readFileSync(join(root, ".opensoma", "runs", "u6", "events.jsonl"), "utf8");
    assert.match(events, /"type":"task_waiting"/);
    assert.match(events, /"type":"task_resumed"/);
  } finally {
    p.stop();
    cleanup();
  }
});

test("a la persona se le pregunta una sola vez por la misma devolución: si el que revisa sigue sin aprobar, la tarea sigue con lo pendiente anotado", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  // Como en Aurora: «decidí vos»
  const p = person(root, "u9", () => "decidí vos");
  try {
    const redactora = [];
    let reviews = 0;
    const engine = createEngine(root, {
      availableTools: () => ({ "claude-code": "x" }),
      runStep: async (step) => {
        if (step.roleId === "coordinadora") {
          // Decide una vez, cuando no se ponen de acuerdo
          if (/decisión para/.test(step.prompt)) return reply("Que quede como está.\nRESULTADO: ok");
          createBoard(root).createTask({ title: "Escrito", description: "x", labels: [`run:${runIdOf(step)}`, "role:redactora"] });
          return reply("RESULTADO: ok");
        }
        if (step.roleId === "redactora") {
          redactora.push(step.prompt);
          writeFileSync(join(step.cwd, "escrito.md"), `Escrito ${redactora.length}\n`);
          return reply("No lo cambio: no es de esta tarea.\nRESULTADO: ok");
        }
        // La que revisa nunca aprueba
        reviews += 1;
        return reply("Falta el anexo.\nRESULTADO: changes_requested");
      },
    });
    const state = await engine.start("Preparar el escrito", { id: "u9" });
    assert.equal(state.status, "done", state.reason);
    assert.equal(p.asked.length, 1, "una sola pregunta a la persona");
    assert.match(p.asked[0], /revisora le devolvió la tarea a redactora 3 veces/);
    // Tres vueltas, la del líder técnico, la de la persona, y la última devolución ya no vuelve a nadie
    assert.equal(reviews, 5);
    assert.match(redactora.at(-1), /Decisión de la persona después de 3 vueltas[\s\S]*decidí vos/);
    assert.match(redactora.at(-2), /Decisión del líder técnico después de 3 vueltas[\s\S]*Que quede como está/);
  } finally {
    p.stop();
    cleanup();
  }
});


test("una tarea no puede esperar a otra que depende de ella: se le dice que la suya va primero y sigue, sin quedar las dos en pausa", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  const p = person(root, "u9", () => "no debería preguntarme");
  try {
    const base = [];
    const engine = createEngine(root, {
      availableTools: () => ({ "claude-code": "x" }),
      runStep: async (step) => {
        if (step.roleId === "coordinadora") {
          const b = createBoard(root);
          const first = b.createTask({ title: "Armar la base", description: "x", labels: [`run:${runIdOf(step)}`, "role:redactora"] });
          const middle = b.createTask({ title: "Usar la base", description: "x", labels: [`run:${runIdOf(step)}`, "role:redactora"], dependsOn: [first] });
          b.createTask({ title: "Armar el catálogo", description: "x", labels: [`run:${runIdOf(step)}`, "role:redactora"], dependsOn: [middle] });
          return reply("RESULTADO: ok");
        }
        if (step.roleId === "redactora" && /Armar la base/.test(step.prompt.split("## Las otras tareas")[0])) {
          base.push(step.prompt);
          writeFileSync(join(step.cwd, "base.md"), "Base\n");
          // Como plataforma en Aurora: hizo lo suyo y pide esperar a la tarea del catálogo, que depende de la suya
          const other = step.prompt.match(/^- (\S+) — Armar el catálogo/m)?.[1];
          if (base.length === 1) return reply(`La base quedó; el comando del catálogo todavía no arranca.\nESPERA: ${other}\nRESULTADO: espera`);
        }
        return reply("RESULTADO: ok");
      },
    });
    const state = await engine.start("Base y catálogo", { id: "u9" });
    assert.equal(state.status, "done", state.reason);
    assert.equal(p.asked.length, 0);
    assert.equal(base.length, 2, "se le contestó en el mismo paso");
    assert.match(base[1], /No podés esperar a \S+: esa tarea espera a que termine la tuya/);
    // Y ya desde el primer encargo sabe cuáles van después de la suya (lo que les toca no es de esta tarea)
    assert.match(base[0], /— Usar la base \([^)]*\*\*va después de esta\*\*\)/);
    assert.match(base[0], /— Armar el catálogo \([^)]*\*\*va después de esta\*\*\)/);
    assert.match(base[0], /no se las puede esperar/);
    const events = readFileSync(join(root, ".opensoma", "runs", "u9", "events.jsonl"), "utf8");
    assert.doesNotMatch(events, /"type":"task_waiting"/, "la tarea no quedó en pausa");
    assert.doesNotMatch(events, /"type":"task_deps_ignored"/);
  } finally {
    p.stop();
    cleanup();
  }
});
