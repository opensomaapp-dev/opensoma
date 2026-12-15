import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEngine, planTeam } from "../src/run/engine.mjs";
import { createBoard } from "../src/run/board.mjs";
import { parseTeamYaml } from "../src/team/spec.mjs";
import { parseDeliverables } from "../src/run/prompts.mjs";
import { conflictingPackAgents } from "../src/lib/pack-merge.mjs";
import { resolveExecutable, runCli } from "../src/lib/workflow-tools.mjs";

// El tablero es nativo de opensoma: no hace falta instalar nada
const hasBacklog = true;

const TEAM = `
version: 1
name: con-entrega
verify: "node check.mjs"
roles:
  tech-lead:
    tool: claude-code
    produces: [tasks]
  dev:
    tool: claude-code
    consumes: [tasks]
    produces: [code]
  documentador:
    tool: claude-code
    stage: close
    access: write
    produces: [docs]
  pr-publisher:
    tool: codex
    stage: publish
    base: pr-publisher
    access: write
    produces: [pr]
flow:
  - tech-lead -> dev
# (sin persona: así se prueba lo que pasa cuando algo se traba; por defecto, la sesión le pregunta a la persona)
limits:
  ask_person: false
`;

test("planTeam: la etapa publish va aparte (no es planificación, ni tarea, ni cierre)", () => {
  const plan = planTeam(parseTeamYaml(TEAM));
  assert.deepEqual(plan.publish, ["pr-publisher"]);
  assert.deepEqual(plan.close, ["documentador"]);
  assert.ok(!plan.runLevel.includes("pr-publisher") && !plan.pipeline.has("pr-publisher"));
});

test("parseDeliverables y agentes de un pack que pisan los del framework", () => {
  assert.deepEqual(parseDeliverables("ok\nENTREGABLE: https://github.com/o/r/pull/7\n**ENTREGABLE:** `escrito.pdf`\nRESULTADO: ok"), [
    "https://github.com/o/r/pull/7",
    "escrito.pdf",
  ]);
  assert.deepEqual(conflictingPackAgents(["pr-publisher.md", "planner.md", "notas.txt"], ["planner.md", "tech-lead.md"]), ["planner.md"]);
  assert.deepEqual(conflictingPackAgents(["pr-publisher.md"], ["planner.md"]), []);
});

test("la entrega corre después de la verificación final y registra lo entregado", { skip: !hasBacklog && "backlog no instalado", timeout: 120000 }, async () => {
  const root = mkdtempSync(join(tmpdir(), "osm-pub-"));
  const sh = (args) => spawnSync("git", args, { cwd: root, encoding: "utf8", windowsHide: true });
  try {
    sh(["init", "-q", "-b", "main"]);
    writeFileSync(join(root, "README.md"), "# demo\n");
    sh(["add", "-A"]);
    sh(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init"]);
    writeFileSync(join(root, "team.yaml"), TEAM);
    const order = [];
    let publishPrompt = "";
    const state = await createEngine(root, {
      runStep: async (step) => {
        const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
        order.push(step.roleId);
        let text = "RESULTADO: ok";
        if (step.roleId === "tech-lead") createBoard(root).createTask({ title: "Alta", description: "x", labels: [`run:${runId}`, "role:dev"] });
        if (step.roleId === "dev") writeFileSync(join(step.cwd, "App.java"), "class App {}\n");
        if (step.roleId === "pr-publisher") {
          publishPrompt = step.prompt;
          text = "## Resumen\nPR abierto.\n\nENTREGABLE: https://github.com/o/r/pull/42\nRESULTADO: ok";
        }
        return { ok: true, text, costUsd: 0, durationMs: 1 };
      },
      runVerify: async () => {
        order.push("verify");
        return { ok: true, exitCode: 0, output: "ok", durationMs: 1, timedOut: false };
      },
    }).start("Alta de usuarios", { id: "p1" });

    assert.equal(state.status, "done", state.reason);
    // Después del cierre y de la verificación final
    assert.deepEqual(order.slice(-3), ["documentador", "verify", "pr-publisher"]);
    assert.deepEqual(state.deliverables.map((d) => d.value), ["https://github.com/o/r/pull/42"]);
    assert.match(state.reason, /Entregado: https:\/\/github\.com\/o\/r\/pull\/42/);
    // El paso le da los datos de la corrida y le pide no tocar archivos
    assert.match(publishPrompt, /Rama con todo el trabajo de la corrida: `feature\/p1` \(creada desde `main`\)/);
    assert.match(publishPrompt, /no modifiques archivos del proyecto/);
    assert.match(publishPrompt, /ENTREGABLE: <link o ruta>/);
    assert.match(readFileSync(state.report, "utf8"), /## Entregables\n\n- https:\/\/github\.com\/o\/r\/pull\/42 \(pr-publisher\)/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

const TEAM_REVIEW = TEAM.replace(
  "flow:\n  - tech-lead -> dev\n",
  `  pr-reviewer:
    tool: cursor
    stage: publish
    base: pr-code-reviewer
    access: write
    produces: [pr-review]
flow:
  - tech-lead -> dev
  - pr-publisher -> pr-reviewer
  - pr-reviewer -> dev: { when: changes_requested }
`,
);

test("la revisión del PR pide cambios: el dev corrige, se verifica, se vuelve a publicar y a revisar", { skip: !hasBacklog && "backlog no instalado", timeout: 120000 }, async () => {
  const root = mkdtempSync(join(tmpdir(), "osm-pubrev-"));
  const sh = (args) => spawnSync("git", args, { cwd: root, encoding: "utf8", windowsHide: true });
  try {
    sh(["init", "-q", "-b", "main"]);
    writeFileSync(join(root, "README.md"), "# demo\n");
    sh(["add", "-A"]);
    sh(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init"]);
    writeFileSync(join(root, "team.yaml"), TEAM_REVIEW);
    const order = [];
    let reviews = 0;
    let fixPrompt = "";
    let reviewerPrompt = "";
    const state = await createEngine(root, {
      runStep: async (step) => {
        const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
        const fix = step.prompt.includes("cambios pedidos por");
        order.push(fix ? `${step.roleId}:fix` : step.roleId);
        let text = "RESULTADO: ok";
        if (step.roleId === "tech-lead") createBoard(root).createTask({ title: "Alta", description: "x", labels: [`run:${runId}`, "role:dev"] });
        if (step.roleId === "dev" && !fix) writeFileSync(join(step.cwd, "App.java"), "class App {}\n");
        if (fix) {
          fixPrompt = step.prompt;
          writeFileSync(join(step.cwd, "App.java"), "class App { /* con autorización */ }\n");
        }
        if (step.roleId === "pr-publisher") text = "ENTREGABLE: https://github.com/o/r/pull/42\nRESULTADO: ok";
        if (step.roleId === "pr-reviewer") {
          reviewerPrompt = step.prompt;
          reviews += 1;
          text = reviews === 1 ? "[HIGH][SECURITY] App.java:1 falta autorización\nRESULTADO: changes_requested" : "Aprobado.\nRESULTADO: ok";
        }
        return { ok: true, text, costUsd: 0, durationMs: 1 };
      },
      runVerify: async () => {
        order.push("verify");
        return { ok: true, exitCode: 0, output: "ok", durationMs: 1, timedOut: false };
      },
    }).start("Alta de usuarios", { id: "p2" });

    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(order.slice(order.indexOf("documentador")), [
      "documentador",
      "verify",
      "pr-publisher",
      "pr-reviewer",
      "dev:fix",
      "verify",
      "pr-publisher",
      "pr-reviewer",
    ]);
    assert.equal(state.deliveryReturns, 1);
    assert.match(fixPrompt, /\*\*pr-reviewer\*\* lo revisó y pidió cambios[\s\S]*falta autorización/);
    assert.match(reviewerPrompt, /Ya entregado por pr-publisher: https:\/\/github\.com\/o\/r\/pull\/42/);
    // Al volver a revisar: qué pidió, quién corrigió, y que cierre los hilos que comprueba arreglados
    assert.match(reviewerPrompt, /pr-reviewer pidió cambios \(ronda 1\) y dev respondió/);
    assert.match(reviewerPrompt, /resolveReviewThread/);
    assert.match(reviewerPrompt, /etiquetas `run:p2` y `pendiente`/, "lo que no bloquea queda anotado en el tablero");
    const log = spawnSync("git", ["log", "--format=%s"], { cwd: root, encoding: "utf8" }).stdout;
    assert.match(log, /^dev: cambios pedidos por pr-reviewer/m);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// Corrida real: el pr-publisher se bloqueó (sandbox de Codex) y no había ninguna tarea suya en el tablero para verlo.
test("cada rol de entrega tiene su tarea en el tablero: hecha si publica, bloqueada si se traba", { timeout: 120000 }, async () => {
  for (const blocked of [false, true]) {
    const root = mkdtempSync(join(tmpdir(), "osm-publish-task-"));
    try {
      writeFileSync(join(root, "README.md"), "# x\n");
      writeFileSync(join(root, "team.yaml"), TEAM.replace('verify: "node check.mjs"\n', ""));
      const sh = (args) => spawnSync("git", args, { cwd: root, windowsHide: true });
      sh(["init", "-q", "-b", "main"]);
      sh(["add", "-A"]);
      sh(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init"]);
      const prompts = {};
      const engine = createEngine(root, {
        runStep: async (step) => {
          const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
          if (/^# Sesión \S+ — \S+ se trabó/m.test(step.prompt)) return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
          prompts[step.roleId] = step.prompt;
          if (step.roleId === "tech-lead") createBoard(root).createTask({ title: "Alta", description: "x", labels: [`run:${runId}`, "role:dev"] });
          const text = step.roleId === "pr-publisher" ? (blocked ? "Sin permisos para hacer push.\nRESULTADO: bloqueado" : "ENTREGABLE: https://x/pull/1\nRESULTADO: ok") : "RESULTADO: ok";
          return { ok: true, text, costUsd: 0, durationMs: 1 };
        },
      });
      const state = await engine.start("Alta", { id: blocked ? "pb2" : "pb1" });
      assert.equal(state.status, blocked ? "blocked" : "done", state.reason);
      const tasks = createBoard(root).listRunTasks(state.id);
      const pub = tasks.find((t) => t.labels.includes("role:pr-publisher"));
      assert.ok(pub, "el motor creó la tarea del rol de entrega");
      assert.match(pub.title, /^Entrega: /);
      assert.match(prompts["pr-publisher"], new RegExp(`Tu tarea en el tablero es \`${pub.id}\``));
      assert.equal(state.closeTaskInfo[pub.id].status, blocked ? "blocked" : "done");
      assert.equal(pub.status, blocked ? "doing" : "done");
      if (blocked) assert.match(createBoard(root).viewTask(pub.id), /BLOQUEADO: Sin permisos para hacer push/);
      assert.match(prompts["tech-lead"], /`role:pr-publisher`/, "el tech lead sabe que también va la tarea de la entrega");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
});

test("sin git, la entrega por pull request no se lanza (no hay adónde publicar); una entrega que no es por git sí", { timeout: 120000 }, async () => {
  const root = mkdtempSync(join(tmpdir(), "osm-publish-nogit-"));
  try {
    writeFileSync(join(root, "README.md"), "# x\n");
    const team = TEAM.replace('verify: "node check.mjs"\n', "").replace("name: con-entrega", "name: con-entrega\nversioning: carpeta");
    writeFileSync(join(root, "team.yaml"), team);
    const ran = [];
    const engine = createEngine(root, {
      runStep: async (step) => {
        ran.push(step.roleId);
        const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
        if (step.roleId === "tech-lead") createBoard(root).createTask({ title: "Alta", description: "x", labels: [`run:${runId}`, "role:dev"] });
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      },
    });
    const state = await engine.start("Alta", { id: "png1" });
    assert.equal(state.status, "done", state.reason);
    assert.ok(!ran.includes("pr-publisher"), "no se lanzó al que publica el PR");
    const skipped = readFileSync(join(root, ".opensoma", "runs", state.id, "events.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((e) => e.type === "delivery_skipped");
    assert.ok(skipped.some((e) => e.role === "pr-publisher" && /no usa git/.test(e.reason)));
    const pub = createBoard(root).listRunTasks(state.id).find((t) => t.labels.includes("role:pr-publisher"));
    assert.equal(pub.status, "done");
    assert.match(createBoard(root).viewTask(pub.id), /No aplica: el proyecto no usa git/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("needsGit: decide por lo que produce y la descripción del rol (sirve para cualquier pack)", async () => {
  const { needsGit } = await import("../src/run/engine.mjs");
  assert.equal(needsGit({ produces: ["pr"], description: "Publica la rama" }), true);
  assert.equal(needsGit({ produces: [], description: "Revisa el pull request en GitHub" }), true);
  assert.equal(needsGit({ produces: ["envio"], description: "Envía el informe al cliente por email" }), false);
  assert.equal(needsGit({ produces: ["post"], description: "Publica la campaña en las redes" }), false);
});

test("entrega trabada: el revisor sigue pidiendo cambios → corrige la herramienta más capaz y, si igual insiste, decide el líder técnico", { skip: !hasBacklog && "backlog no instalado", timeout: 120000 }, async () => {
  const root = mkdtempSync(join(tmpdir(), "osm-pubesc-"));
  const sh = (args) => spawnSync("git", args, { cwd: root, encoding: "utf8", windowsHide: true });
  try {
    sh(["init", "-q", "-b", "main"]);
    writeFileSync(join(root, "README.md"), "# demo\n");
    sh(["add", "-A"]);
    sh(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init"]);
    // El dev trabaja con Codex y tiene a Claude Code de respaldo (más capaz)
    writeFileSync(join(root, "team.yaml"), TEAM_REVIEW.replace("  dev:\n    tool: claude-code\n", "  dev:\n    tool: codex\n    fallback: [claude-code]\n"));
    const fixes = [];
    let decisionPrompt = "";
    const state = await createEngine(root, {
      runStep: async (step) => {
        const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
        let text = "RESULTADO: ok";
        if (step.roleId === "tech-lead" && /decisión sobre la entrega/.test(step.prompt)) {
          decisionPrompt = step.prompt;
          text = "Lo de JWT_SECRET ya está validado al arrancar; lo demás es una mejora.\nRESULTADO: ok";
        } else if (step.roleId === "tech-lead") createBoard(root).createTask({ title: "Alta", description: "x", labels: [`run:${runId}`, "role:dev"] });
        if (step.roleId === "dev" && step.prompt.includes("cambios pedidos por")) {
          fixes.push(step.tool);
          writeFileSync(join(step.cwd, `fix${fixes.length}.txt`), "x\n");
        }
        if (step.roleId === "pr-publisher") text = "ENTREGABLE: https://github.com/o/r/pull/7\nRESULTADO: ok";
        if (step.roleId === "pr-reviewer") text = "[HIGH] validar JWT_SECRET al arrancar\nRESULTADO: changes_requested";
        return { ok: true, text, costUsd: 0, durationMs: 1 };
      },
      runVerify: async () => ({ ok: true, exitCode: 0, output: "ok", durationMs: 1, timedOut: false }),
    }).start("Alta de usuarios", { id: "pesc" });

    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(fixes, ["codex", "codex", "codex", "claude-code"], "la última corrección la hace la herramienta más capaz");
    assert.match(decisionPrompt, /pr-reviewer le pidió cambios a dev/);
    assert.match(decisionPrompt, /validar JWT_SECRET/);
    const events = readFileSync(join(root, ".opensoma", "runs", state.id, "events.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
    assert.ok(events.some((e) => e.type === "escalated" && e.role === "dev" && e.to === "claude-code"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// ── El cierre también devuelve: lo que no cierra lo corrige quien lo hizo ──

/** Una devolución como las de verdad: larga, con varios puntos y el último bien al final. */
const closeReturn = (to) =>
  [
    "Al documentar la API encontré diferencias entre el código integrado y la especificación:",
    "",
    ...Array.from({ length: 40 }, (_, i) => `${i + 1}. src/App.java:${i + 10} — el caso ${i + 1} responde distinto de lo que pide el requisito «Alta»: se espera el código de error del contrato.`),
    "",
    "41. src/App.java:99 — ULTIMO-PUNTO: un alta repetida responde 400 y la especificación pide 409.",
    "",
    `PARA: ${to}`,
    "RESULTADO: changes_requested",
  ].join("\n");

async function closeRun(teamYaml, id, onStep) {
  const root = mkdtempSync(join(tmpdir(), "osm-cierre-"));
  const sh = (args) => spawnSync("git", args, { cwd: root, encoding: "utf8", windowsHide: true });
  sh(["init", "-q", "-b", "main"]);
  writeFileSync(join(root, "README.md"), "# demo\n");
  sh(["add", "-A"]);
  sh(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init"]);
  writeFileSync(join(root, "team.yaml"), teamYaml);
  const order = [];
  const prompts = [];
  const state = await createEngine(root, {
    runStep: async (step) => {
      const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
      const fix = step.prompt.includes("cambios pedidos por");
      const decision = step.prompt.includes("Necesito tu decisión");
      const name = decision ? `${step.roleId}:decide` : fix ? `${step.roleId}:fix` : step.roleId;
      order.push(name);
      prompts.push({ name, prompt: step.prompt });
      if (step.roleId === "tech-lead" && !decision) createBoard(root).createTask({ title: "Alta", description: "x", labels: [`run:${runId}`, "role:dev"] });
      if (step.roleId === "dev" && !fix) writeFileSync(join(step.cwd, "App.java"), "class App {}\n");
      if (fix) writeFileSync(join(step.cwd, "App.java"), `class App { /* corregido ${order.length} */ }\n`);
      const text = onStep({ name, step, order }) ?? "RESULTADO: ok";
      return { ok: true, text, costUsd: 0, durationMs: 1 };
    },
    runVerify: async () => {
      order.push("verify");
      return { ok: true, exitCode: 0, output: "ok", durationMs: 1, timedOut: false };
    },
  }).start("Alta de usuarios", { id });
  return { root, state, order, prompts };
}

const TEAM_CLOSE = TEAM.replace("  pr-publisher:\n    tool: codex\n    stage: publish\n    base: pr-publisher\n    access: write\n    produces: [pr]\n", "");

test("el cierre pide cambios: lo corrige quien lo hizo y el del cierre termina con lo corregido", { timeout: 120000 }, async () => {
  let docs = 0;
  const { root, state, order, prompts } = await closeRun(TEAM_CLOSE, "c1", ({ name }) => {
    if (name === "documentador") return ++docs === 1 ? closeReturn("dev") : "Documentado con lo corregido.\nRESULTADO: ok";
    if (name === "dev:fix") return "Corregí los 41 puntos: el alta repetida ahora responde 409.\nRESULTADO: ok";
    return null;
  });
  try {
    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(order.slice(order.indexOf("documentador")), ["documentador", "dev:fix", "documentador", "verify"]);
    assert.deepEqual(state.closeReturns, { "documentador>dev": 1 });
    const first = prompts.find((p) => p.name === "documentador").prompt;
    // Sabe que puede devolver, y a quién: a quien hizo el trabajo, no a quien planifica (que no escribe)
    assert.match(first, /## Si algo de lo que hicieron otros no cierra/);
    assert.match(first, /Se lo podés devolver a:\n\n- `dev`/);
    assert.doesNotMatch(first.split("Se lo podés devolver a:")[1].split("\n\n")[1], /tech-lead/);
    assert.match(first, /RESULTADO: changes_requested/);
    // A quien corrige le llega la devolución entera, hasta el último punto
    const fix = prompts.find((p) => p.name === "dev:fix").prompt;
    assert.match(fix, /cierre — cambios pedidos por documentador \(intento 1\)/);
    assert.match(fix, /\*\*documentador\*\*, al hacer su parte del cierre, encontró algo que no cierra/);
    assert.match(fix, /1\. src\/App\.java:10/);
    assert.match(fix, /ULTIMO-PUNTO: un alta repetida responde 400 y la especificación pide 409/);
    // Y quien lo pidió vuelve a trabajar sabiendo qué se corrigió
    const again = prompts.filter((p) => p.name === "documentador")[1].prompt;
    assert.match(again, /Le devolviste el trabajo a dev \(vuelta 1\) y ya lo corrigió/);
    assert.match(again, /ULTIMO-PUNTO/);
    assert.match(again, /el alta repetida ahora responde 409/);
    const log = spawnSync("git", ["log", "--format=%s", "--all"], { cwd: root, encoding: "utf8" }).stdout;
    assert.match(log, /^dev: cambios pedidos por documentador/m);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("el cierre devuelve a quien nombra en PARA, entre los que hicieron algo antes", { timeout: 120000 }, async () => {
  const team = TEAM_CLOSE.replace(
    "  documentador:\n",
    "  infra:\n    tool: claude-code\n    stage: close\n    access: write\n    produces: [infra]\n  auditor:\n    tool: claude-code\n    stage: close\n    produces: [informe]\n  documentador:\n",
  ).replace("flow:\n  - tech-lead -> dev\n", "flow:\n  - tech-lead -> dev\n  - infra -> auditor\n  - auditor -> documentador\n");
  assert.deepEqual(planTeam(parseTeamYaml(team)).close, ["infra", "auditor", "documentador"]);
  let docs = 0;
  const { root, state, order, prompts } = await closeRun(team, "c2", ({ name }) => {
    if (name === "documentador") return ++docs === 1 ? closeReturn("infra") : "RESULTADO: ok";
    return null;
  });
  try {
    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(order.slice(order.indexOf("infra")), ["infra", "auditor", "documentador", "infra:fix", "documentador", "verify"]);
    const first = prompts.find((p) => p.name === "documentador").prompt;
    const list = first.split("Se lo podés devolver a:")[1].split("\n\n")[1];
    // Los que escriben y trabajaron antes: el que hace las tareas y el del cierre anterior. El que solo lee, no.
    assert.match(list, /- `dev`/);
    assert.match(list, /- `infra`/);
    assert.doesNotMatch(list, /auditor/);
    // El primero del cierre solo puede devolver a quien hizo las tareas
    assert.doesNotMatch(prompts.find((p) => p.name === "infra").prompt.split("Se lo podés devolver a:")[1].split("\n\n")[1], /documentador|auditor/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("el cierre sigue pidiendo cambios: una vuelta más y decide quien armó las tareas, sin dar vueltas para siempre", { timeout: 120000 }, async () => {
  const team = TEAM_CLOSE.replace("limits:\n", "limits:\n  max_attempts_per_task: 1\n");
  let decided = false;
  const { root, state, order, prompts } = await closeRun(team, "c3", ({ name }) => {
    if (name === "tech-lead:decide") {
      decided = true;
      return "Lo pendiente es una mejora: se sigue así.\nRESULTADO: ok";
    }
    if (name === "documentador") return decided ? "RESULTADO: ok" : closeReturn("dev");
    return null;
  });
  try {
    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(order.slice(order.indexOf("documentador")), ["documentador", "dev:fix", "documentador", "dev:fix", "documentador", "tech-lead:decide", "verify"]);
    assert.match(prompts.find((p) => p.name === "tech-lead:decide").prompt, /decisión sobre el cierre[\s\S]*documentador le pidió cambios a dev 3 vez\/veces en el cierre/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
