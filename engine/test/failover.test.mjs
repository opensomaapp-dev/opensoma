import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createEngine } from "../src/run/engine.mjs";
import { createBoard } from "../src/run/board.mjs";
import { detectUsageLimit, exhaustedTools, markExhausted, resetTime } from "../src/run/limits.mjs";
import { parseTeamYaml, toolChain } from "../src/team/spec.mjs";
import { compileTeam } from "../src/team/adapters.mjs";
import { resolveExecutable, runCli } from "../src/lib/workflow-tools.mjs";

// El tablero es nativo de opensoma: no hace falta instalar nada
const hasBacklog = true;

test("detecta 'sin uso' de cada herramienta y cuándo se renueva", () => {
  const now = new Date("2026-10-01T14:00:00");
  assert.equal(detectUsageLimit({ ok: true, text: "implementé un rate limiter" }), null, "un paso que anduvo nunca es límite");
  assert.equal(detectUsageLimit({ ok: false, error: "Error: ENOENT" }), null);

  const claude = detectUsageLimit({ ok: false, error: "Claude AI usage limit reached|1790870400" }, now);
  assert.equal(claude.until, 1790870400 * 1000);
  const pm = detectUsageLimit({ ok: false, error: "You've hit your limit · resets 5pm" }, now);
  assert.equal(new Date(pm.until).getHours(), 17);
  const rel = detectUsageLimit({ ok: false, error: "429 Too Many Requests. Try again in 2h 30m" }, now);
  assert.equal(rel.until - now.getTime(), 150 * 60_000);
  assert.ok(detectUsageLimit({ ok: false, error: "You are out of credits for this month. Upgrade to Pro" }, now));
  // Clave de API sin saldo (MiMo Code / Xiaomi: 402)
  assert.ok(detectUsageLimit({ ok: false, error: '{"name":"APIError","data":{"message":"Insufficient account balance","statusCode":402}}' }, now));
  // Sin hora: una hora
  assert.equal(resetTime("quota exceeded", now) - now.getTime(), 3600_000);
});

test("cadena de herramientas: la del rol, después las de respaldo", () => {
  const t = parseTeamYaml(`version: 1
name: x
roles:
  dev:
    tool: claude-code
  reviewer:
    tool: cursor
    fallback: [opencode]
`);
  // Kiro y Copilot de respaldo al final: sus planes (el gratis de Copilot) traen pocos créditos
  assert.deepEqual(toolChain(t, t.roles[0]), ["claude-code", "codex", "cursor", "opencode", "kiro", "copilot"]);
  assert.deepEqual(toolChain(t, t.roles[1]), ["cursor", "opencode"]);
  const off = parseTeamYaml("version: 1\nname: x\nfailover: off\nroles:\n  dev:\n    tool: claude-code\n");
  assert.deepEqual(toolChain(off, off.roles[0]), ["claude-code"]);
});

test("los agentes se generan también para las herramientas de respaldo, con su modelo automático", () => {
  const team = parseTeamYaml("version: 1\nname: x\nroles:\n  dev:\n    tool: claude-code\n    model: opus\n");
  const ctx = {
    baseBody: () => null,
    skillContent: () => null,
    ruleContent: () => null,
    binding: () => null,
    globalRules: () => [],
  };
  const { files } = compileTeam(team, ctx);
  const paths = files.map((f) => f.path);
  assert.ok(paths.includes(".claude/agents/team-dev.md"));
  assert.ok(paths.includes(".cursor/agents/team-dev.md"));
  assert.ok(paths.includes(".opencode/agents/team-dev.md"));
  assert.match(files.find((f) => f.path === ".claude/agents/team-dev.md").content, /model: opus/);
  assert.match(files.find((f) => f.path === ".cursor/agents/team-dev.md").content, /model: inherit/);
  assert.doesNotMatch(files.find((f) => f.path === ".opencode/agents/team-dev.md").content, /model: opus/);
});

const TEAM = `
version: 1
name: balanceo
roles:
  tech-lead:
    tool: claude-code
    produces: [tasks]
  dev:
    tool: claude-code
    consumes: [tasks]
    produces: [code]
flow:
  - tech-lead -> dev
# (sin persona: así se prueba lo que pasa cuando algo se traba; por defecto, la sesión le pregunta a la persona)
limits:
  ask_person: false
`;

function setup() {
  const root = mkdtempSync(join(tmpdir(), "osm-fo-"));
  const home = mkdtempSync(join(tmpdir(), "osm-fo-home-"));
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

test("Claude se queda sin uso a mitad de la corrida: el mismo paso sigue en Cursor, sin perder nada", { skip: !hasBacklog && "backlog no instalado", timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    const used = [];
    const fakeRunStep = async (step) => {
      used.push(`${step.roleId}@${step.tool}${step.model ? `/${step.model}` : ""}`);
      const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
      if (step.roleId === "tech-lead") {
        createBoard(root).createTask({ title: "Alta de usuario", description: "x", labels: [`run:${runId}`, "role:dev"] });
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      }
      // El dev arranca en Claude, que se quedó sin uso
      if (step.tool === "claude-code") {
        return { ok: false, text: "", error: "You've hit your limit · resets 11pm", costUsd: 0, durationMs: 1, exitCode: 1 };
      }
      writeFileSync(join(step.cwd, "UserService.java"), "class UserService {}\n");
      return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
    };
    const engine = createEngine(root, {
      runStep: fakeRunStep,
      availableTools: () => ({ "claude-code": "x", cursor: "x", opencode: "x" }),
    });
    const state = await engine.start("usuarios", { id: "f1" });
    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(used, ["tech-lead@claude-code", "dev@claude-code", "dev@cursor/auto"]);
    assert.equal(readFileSync(join(root, "UserService.java"), "utf8").trim(), "class UserService {}");
    assert.ok(exhaustedTools()["claude-code"], "Claude queda marcado sin uso para los próximos pasos");

    const events = readFileSync(join(root, ".opensoma/runs/f1/events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    const lim = events.find((e) => e.type === "tool_limit");
    assert.equal(lim.tool, "claude-code");
    assert.equal(lim.next, "cursor");
    assert.ok(events.some((e) => e.type === "step_started" && e.tool === "cursor" && e.fallback === true));
  } finally {
    cleanup();
  }
});

test("un límite momentáneo (rate-limited upstream) no deja al equipo esperando: el paso sigue enseguida en otra herramienta", { skip: !hasBacklog && "backlog no instalado", timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    const used = [];
    const waits = [];
    const engine = createEngine(root, {
      availableTools: () => ({ "claude-code": "x", cursor: "x", opencode: null }),
      sleep: async (ms) => waits.push(ms),
      runStep: async (step) => {
        used.push(`${step.roleId}@${step.tool}`);
        const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
        if (step.roleId === "tech-lead") {
          createBoard(root).createTask({ title: "A", description: "x", labels: [`run:${runId}`, "role:dev"] });
          return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
        }
        if (step.tool === "claude-code") {
          return { ok: false, text: "", error: '{"name":"APIError","data":{"message":"[Particle AI] particle-ai/particle-1:free is temporarily rate-limited upstream. Please retry shortly"}}', costUsd: 0, durationMs: 1, exitCode: 1 };
        }
        writeFileSync(join(step.cwd, "a.txt"), "ok\n");
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      },
    });
    const state = await engine.start("x", { id: "t1" });
    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(used, ["tech-lead@claude-code", "dev@claude-code", "dev@cursor"], "a la primera pasa a otra, sin reintentar la misma");
    assert.equal(waits.length, 0, "no se queda esperando");
    const events = readFileSync(join(root, ".opensoma/runs/t1/events.jsonl"), "utf8");
    assert.doesNotMatch(events, /"type":"waiting_limit"/);
    assert.match(events, /"type":"tool_limit"[^\n]*"next":"cursor"/);
  } finally {
    cleanup();
  }
});

test("si todas las herramientas del rol están sin uso, la corrida espera y sigue sola", { skip: !hasBacklog && "backlog no instalado", timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    // Solo Claude instalado, y sin uso hasta dentro de 5 minutos
    markExhausted("claude-code", Date.now() + 5 * 60_000, "usage limit reached");
    const waits = [];
    const engine = createEngine(root, {
      availableTools: () => ({ "claude-code": "x", cursor: null, opencode: null }),
      sleep: async (ms) => {
        waits.push(ms);
        markExhausted("claude-code", Date.now() - 1, "ya se renovó");
      },
      runStep: async (step) => {
        const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
        if (step.roleId === "tech-lead") createBoard(root).createTask({ title: "A", description: "x", labels: [`run:${runId}`, "role:dev"] });
        else writeFileSync(join(step.cwd, "a.txt"), "ok\n");
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      },
    });
    const state = await engine.start("x", { id: "w1" });
    assert.equal(state.status, "done", state.reason);
    assert.equal(waits.length, 1);
    assert.ok(waits[0] > 4 * 60_000 && waits[0] <= 5 * 60_000, "espera hasta que se renueva");
    const events = readFileSync(join(root, ".opensoma/runs/w1/events.jsonl"), "utf8");
    assert.match(events, /"type":"waiting_limit"/);
  } finally {
    cleanup();
  }
});

test("Claude pierde la sesión (login vencido): el paso sigue en el respaldo sin reintentar", { skip: !hasBacklog && "backlog no instalado", timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    const used = [];
    const fakeRunStep = async (step) => {
      used.push(`${step.roleId}@${step.tool}`);
      const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
      if (step.tool === "claude-code") {
        return { ok: false, text: "", error: "Failed to authenticate: OAuth session expired and could not be refreshed", costUsd: 0, durationMs: 1, exitCode: 1 };
      }
      if (step.roleId === "tech-lead") {
        createBoard(root).createTask({ title: "Alta de usuario", description: "x", labels: [`run:${runId}`, "role:dev"] });
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      }
      writeFileSync(join(step.cwd, "UserService.java"), "class UserService {}\n");
      return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
    };
    const engine = createEngine(root, { runStep: fakeRunStep, availableTools: () => ({ "claude-code": "x", cursor: "x" }) });
    const state = await engine.start("usuarios", { id: "a1" });
    assert.equal(state.status, "done", state.reason);
    // Claude se prueba una sola vez: después, todo en Cursor (no se marca sin uso: es la sesión, no el plan)
    assert.deepEqual(used, ["tech-lead@claude-code", "tech-lead@cursor", "dev@cursor"]);
    assert.equal(exhaustedTools()["claude-code"], undefined);
    const events = readFileSync(join(root, ".opensoma/runs/a1/events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    const ev = events.find((e) => e.type === "tool_no_session");
    assert.equal(ev.tool, "claude-code");
    assert.equal(ev.next, "cursor");
    assert.match(ev.hint, /login/);
  } finally {
    cleanup();
  }
});

test("error que no se arregla reintentando (modelo sin herramientas): sigue en el respaldo, sin 3 reintentos iguales", { skip: !hasBacklog && "backlog no instalado", timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    const used = [];
    // Lo que contestó Kilo con un modelo que no acepta herramientas
    const kiloError = '{"name":"APIError","data":{"message":"No endpoints found that support tool use. Try disabling \\"agent_manager_models\\".","statusCode":404,"isRetryable":false}}';
    const fakeRunStep = async (step) => {
      used.push(`${step.roleId}@${step.tool}`);
      const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
      if (step.tool === "claude-code") return { ok: false, text: "", error: kiloError, costUsd: 0, durationMs: 1, exitCode: 1 };
      if (step.roleId === "tech-lead") {
        createBoard(root).createTask({ title: "Alta de usuario", description: "x", labels: [`run:${runId}`, "role:dev"] });
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      }
      writeFileSync(join(step.cwd, "UserService.java"), "class UserService {}\n");
      return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
    };
    const engine = createEngine(root, { runStep: fakeRunStep, availableTools: () => ({ "claude-code": "x", cursor: "x" }) });
    const state = await engine.start("usuarios", { id: "f1" });
    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(used.slice(0, 2), ["tech-lead@claude-code", "tech-lead@cursor"], "una vez y al respaldo");
    const events = readFileSync(join(root, ".opensoma/runs/f1/events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    const ev = events.find((e) => e.type === "tool_failed");
    assert.equal(ev.tool, "claude-code");
    assert.equal(ev.next, "cursor");
    assert.match(ev.message, /^No endpoints found that support tool use/);
    assert.equal(exhaustedTools()["claude-code"], undefined, "no es plan agotado");
  } finally {
    cleanup();
  }
});

test("el tech-lead revisa y todo ya está hecho: la sesión termina bien, sin tareas ni pasos de los devs", { skip: !hasBacklog && "backlog no instalado", timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    const used = [];
    const prompts = [];
    const fakeRunStep = async (step) => {
      used.push(step.roleId);
      prompts.push(step.prompt);
      return { ok: true, text: "Todas las tareas ya están hechas por la sesión anterior.\nRESULTADO: nada_pendiente", costUsd: 0, durationMs: 1 };
    };
    const engine = createEngine(root, { runStep: fakeRunStep, availableTools: () => ({ "claude-code": "x", cursor: "x" }) });
    const state = await engine.start("usuarios", { id: "n1" });
    assert.equal(state.status, "done", state.reason);
    assert.match(state.reason, /no hay nada pendiente/);
    assert.deepEqual(used, ["tech-lead"], "nadie más trabaja");
    assert.match(prompts[0], /RESULTADO: nada_pendiente/, "el tech-lead sabe que puede responderlo");
  } finally {
    cleanup();
  }
});

// Sesión real (wa-banking-channel, runtime con Docker): el arquitecto escribió el docker-compose y los scripts, el
// tech-lead los encontró "hechos" y la sesión terminó sin probarlos, revisarlos ni abrir el PR.
test("«nada pendiente» con trabajo que escribió esta misma sesión: se le piden las tareas para probarlo y entregarlo", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    const prompts = [];
    let leads = 0;
    const fakeRunStep = async (step) => {
      prompts.push(step.prompt);
      if (step.roleId !== "tech-lead") return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      leads++;
      if (leads === 1) {
        // Escribe el trabajo él mismo (y su plan en specs/, que no cuenta) y dice que ya está
        writeFileSync(join(step.cwd, "docker-compose.yml"), "services: {}\n");
        return { ok: true, text: "Ya está todo.\nRESULTADO: nada_pendiente", costUsd: 0, durationMs: 1 };
      }
      const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
      createBoard(root).createTask({ title: "Levantar y probar el compose", description: "x", labels: [`run:${runId}`, "role:dev"] });
      return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
    };
    const state = await createEngine(root, { runStep: fakeRunStep, availableTools: () => ({ "claude-code": "x" }) }).start("Runtime local", { id: "n3" });
    assert.equal(state.status, "done", state.reason);
    assert.equal(leads, 2);
    assert.match(prompts[1], /en esta misma sesión[\s\S]*docker-compose\.yml/);
    assert.ok(!state.nothingPending);
  } finally {
    cleanup();
  }
});

test("especificación en Notion: «nada pendiente» sin leerla no vale; se le pide que la lea", { skip: !hasBacklog && "backlog no instalado", timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    writeFileSync(
      join(root, "team.yaml"),
      TEAM.replace("    produces: [tasks]\n  dev:", "    produces: [tasks]\n    mcp: [notion]\n  dev:").replace("roles:", 'mcp:\n  notion: { url: "https://mcp.notion.com/mcp" }\nroles:'),
    );
    const prompts = [];
    let leads = 0;
    const fakeRunStep = async (step) => {
      prompts.push(step.prompt);
      if (step.roleId !== "tech-lead") {
        writeFileSync(join(step.cwd, "a.txt"), "ok\n");
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      }
      leads++;
      // 1ª vez: solo mira el tablero (como Kilo con un modelo gratis). 2ª: lee Notion y crea lo que falta
      mkdirSync(dirname(step.logFile), { recursive: true });
      writeFileSync(step.logFile, leads === 1 ? '{"type":"tool_use","part":{"tool":"opensoma_task_list"}}\n' : '{"type":"tool_use","part":{"tool":"notion_notion-fetch"}}\n');
      if (leads === 1) return { ok: true, text: "Todo hecho.\nRESULTADO: nada_pendiente", costUsd: 0, durationMs: 1 };
      const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
      createBoard(root).createTask({ title: "Lo nuevo de la spec", description: "x", labels: [`run:${runId}`, "role:dev"] });
      return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
    };
    const engine = createEngine(root, { runStep: fakeRunStep, availableTools: () => ({ "claude-code": "x" }) });
    const state = await engine.start("Implementar la spec", { id: "n2", spec: { kind: "notion", value: "https://app.notion.com/p/abc" } });
    assert.equal(state.status, "done", state.reason);
    assert.equal(leads, 2);
    assert.match(prompts[1], /sin leer la especificación en Notion/);
    assert.ok(!state.nothingPending, "terminó con trabajo, no como «nada pendiente»");
  } finally {
    cleanup();
  }
});

test("en la sesión: cambiar la herramienta de un rol y volver a correr desde él (sin tocar el team.yaml)", { skip: !hasBacklog && "backlog no instalado", timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    const { setRunRoleOverride, prepareRerunFrom } = await import("../src/run/engine.mjs");
    const used = [];
    const fakeRunStep = async (step) => {
      used.push(`${step.roleId}@${step.tool}${step.model ? `/${step.model}` : ""}`);
      const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
      // En Claude el tech-lead corta con «nada pendiente»; en Cursor crea la tarea
      if (step.roleId === "tech-lead" && step.tool === "claude-code") return { ok: true, text: "RESULTADO: nada_pendiente", costUsd: 0, durationMs: 1 };
      if (step.roleId === "tech-lead") {
        createBoard(root).createTask({ title: "A", description: "x", labels: [`run:${runId}`, "role:dev"] });
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      }
      writeFileSync(join(step.cwd, "a.txt"), "ok\n");
      return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
    };
    const engine = createEngine(root, { runStep: fakeRunStep, availableTools: () => ({ "claude-code": "x", cursor: "x" }) });
    const first = await engine.start("usuarios", { id: "o1" });
    assert.equal(first.status, "done");
    assert.ok(first.nothingPending);

    const teamBefore = readFileSync(join(root, "team.yaml"), "utf8");
    setRunRoleOverride(root, "o1", "tech-lead", { tool: "cursor", model: "auto" });
    assert.throws(() => setRunRoleOverride(root, "o1", "tech-lead", { tool: "inventada" }), /desconocida/);
    assert.throws(() => prepareRerunFrom(root, "o1", "dev"), /no es un rol de planificación/);
    prepareRerunFrom(root, "o1", "tech-lead");
    const state = await engine.resume("o1");
    assert.equal(state.status, "done", state.reason);
    assert.ok(!state.nothingPending);
    assert.deepEqual(used, ["tech-lead@claude-code", "tech-lead@cursor/auto", "dev@claude-code"], "solo ese rol cambió");
    assert.equal(readFileSync(join(root, "team.yaml"), "utf8"), teamBefore, "el equipo no se toca");
  } finally {
    cleanup();
  }
});

test("con la sesión andando: se cambia la herramienta de un rol que no está trabajando y su próximo paso ya la usa", { skip: !hasBacklog && "backlog no instalado", timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    const { setRunRoleOverride } = await import("../src/run/engine.mjs");
    const used = [];
    let blockedChange = null;
    const fakeRunStep = async (step) => {
      used.push(`${step.roleId}@${step.tool}`);
      const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
      if (step.roleId === "tech-lead") {
        // La persona, desde el panel, mientras trabaja el tech-lead
        try {
          setRunRoleOverride(root, runId, "tech-lead", { tool: "cursor" });
        } catch (err) {
          blockedChange = err.message;
        }
        setRunRoleOverride(root, runId, "dev", { tool: "cursor", model: "auto" });
        createBoard(root).createTask({ title: "A", description: "x", labels: [`run:${runId}`, "role:dev"] });
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      }
      writeFileSync(join(step.cwd, "a.txt"), "ok\n");
      return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
    };
    const engine = createEngine(root, { runStep: fakeRunStep, availableTools: () => ({ "claude-code": "x", cursor: "x" }) });
    const state = await engine.start("usuarios", { id: "v1" });
    assert.equal(state.status, "done", state.reason);
    assert.match(blockedChange ?? "", /está trabajando ahora/, "el que trabaja no se cambia");
    assert.deepEqual(used, ["tech-lead@claude-code", "dev@cursor"]);
    const saved = JSON.parse(readFileSync(join(root, ".opensoma/runs/v1/roles.json"), "utf8"));
    assert.deepEqual(saved, { dev: { tool: "cursor", model: "auto" } }, "en su archivo: el orquestador no lo pisa");
    // Evento propio: un run_status haría que el panel diera por cortado el paso que estaba trabajando
    const events = readFileSync(join(root, ".opensoma/runs/v1/events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    assert.ok(events.some((e) => e.type === "role_changed" && e.role === "dev" && e.tool === "cursor"));
    assert.ok(!events.some((e) => e.type === "run_status" && /pasa a/.test(e.reason ?? "")));
  } finally {
    cleanup();
  }
});

test("Kiro sin cupo mensual con un texto que habla de 401: es plan agotado (un día), no sesión vencida", async () => {
  const { detectAuthFailure } = await import("../src/run/limits.mjs");
  const now = new Date("2026-10-23T22:51:00");
  // Lo que pasó: el error de Kiro + lo que venía escribiendo el analista sobre la API del proyecto
  const res = {
    ok: false,
    error: "Kiro: Encountered an error in the response stream: The monthly usage limit has been reached (request_id: c647bdf8)",
    text: "1. **Login** (`POST /api/v1/auth/login`) — su contrato completo, incluyendo 200/401, no tiene spec dedicada.",
  };
  assert.equal(detectAuthFailure(res), null, "no es la sesión");
  const lim = detectUsageLimit(res, now);
  assert.ok(lim, "es el plan");
  assert.equal(lim.until - now.getTime(), 24 * 3600_000, "cupo mensual sin fecha: se vuelve a probar en un día");
  // Sin error informado se sigue mirando la salida (herramientas que avisan ahí)
  assert.ok(detectAuthFailure({ ok: false, error: "", text: "Not logged in · Please run /login" }));
  // Un 401 real de la herramienta sigue siendo sesión
  assert.ok(detectAuthFailure({ ok: false, error: "API Error: 401 Unauthorized", text: "" }));
  // El error de credenciales de **otro servicio** (un push rechazado, `gh` sin sesión, un MCP) no es la sesión de la
  // herramienta: Claude Code quedaba «sin sesión» en Inicio por un push que GitHub no aceptó
  for (const other of [
    "fatal: Authentication failed for 'https://github.com/x/y.git/'",
    "HTTP 401: Bad credentials (https://api.github.com/graphql)",
    "You are not logged in to any GitHub hosts. Run gh auth login to authenticate.",
    "El MCP de Notion respondió 401 Unauthorized: token expired",
    "npm ERR! code E401\nnpm ERR! 401 Unauthorized - GET https://registry.npmjs.org/x",
    "docker: unauthorized: authentication required",
  ]) {
    assert.equal(detectAuthFailure({ ok: false, error: other, text: "" }), null, other);
  }
  // …pero si en la misma salida la herramienta dice que perdió la suya, sí
  assert.match(detectAuthFailure({ ok: false, error: "fatal: Authentication failed for 'https://github.com/x/y.git/'\nOAuth token has expired. Please run /login", text: "" }).message, /OAuth token has expired/);
  // Qwen sin /auth hecho: es la sesión, no se reintenta
  assert.ok(detectAuthFailure({ ok: false, error: "No auth type is selected. Please configure an auth type (e.g. via settings or `--auth-type`) before running in non-interactive mode.", text: "" }));
  const { LOGIN_HINT } = await import("../src/run/limits.mjs");
  assert.match(LOGIN_HINT.qwen, /\/auth/, "las del catálogo dicen cómo iniciar sesión");
  assert.equal(LOGIN_HINT.codex, "codex login");
});

test("Codex se bloquea porque su sandbox no le deja seguir: el paso se repite sin sandbox y, si sigue igual, pasa al respaldo", { skip: !hasBacklog && "backlog no instalado", timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    writeFileSync(join(root, "team.yaml"), TEAM.replace("  dev:\n    tool: claude-code", "  dev:\n    tool: codex\n    fallback: [claude-code]"));
    const used = [];
    const fakeRunStep = async (step) => {
      used.push(`${step.roleId}@${step.tool}`);
      const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
      if (step.roleId === "tech-lead") {
        createBoard(root).createTask({ title: "Levantar el stack", description: "x", labels: [`run:${runId}`, "role:dev"] });
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      }
      if (step.tool === "codex") {
        return { ok: true, text: "No pude levantar los contenedores: error during connect: Cannot connect to the Docker daemon at npipe:////./pipe/docker_engine.\nRESULTADO: bloqueado", costUsd: 0, durationMs: 1 };
      }
      writeFileSync(join(step.cwd, "compose.yaml"), "services: {}\n");
      return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
    };
    const engine = createEngine(root, { runStep: fakeRunStep, availableTools: () => ({ "claude-code": "x", codex: "x" }) });
    const state = await engine.start("Levantar todo con Docker", { id: "s1" });
    assert.equal(state.status, "done", state.reason);
    // Primero la misma herramienta sin sandbox (el rol escribe); como sigue trabada, el respaldo
    assert.deepEqual(used, ["tech-lead@claude-code", "dev@codex", "dev@codex", "dev@claude-code"]);
    const events = readFileSync(join(root, ".opensoma/runs/s1/events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    const [again, ev] = events.filter((e) => e.type === "tool_failed");
    assert.deepEqual([again.tool, again.next], ["codex", "codex"]);
    assert.match(again.message, /se repite sin sandbox/);
    assert.equal(ev.tool, "codex");
    assert.equal(ev.next, "claude-code");
    assert.match(ev.message, /sandbox no le dejó seguir: .*Docker daemon/);
  } finally {
    cleanup();
  }
});

// Sesión real (wa-banking-channel): Maven no pudo guardar una dependencia nueva en la carpeta de descargas de la persona
// («AccessDeniedException» en `.m2/repository`): el dev contó que «falló al descargar Maven» y la tarea quedó trabada,
// sin que el trabajo tuviera nada malo.
test("Codex no puede bajar dependencias por su sandbox: el paso se repite sin sandbox y la tarea no queda trabada", { skip: !hasBacklog && "backlog no instalado", timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    writeFileSync(join(root, "team.yaml"), TEAM.replace("  dev:\n    tool: claude-code", "  dev:\n    tool: codex"));
    const seen = [];
    const fakeRunStep = async (step) => {
      const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
      if (step.roleId === "tech-lead") {
        createBoard(root).createTask({ title: "Validadores", description: "x", labels: [`run:${runId}`, "role:dev"] });
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      }
      seen.push(Boolean(step.hostAccess));
      if (!step.hostAccess) return { ok: true, text: "La verificación falló al descargar Maven, por lo que no pude verificar las pruebas.\nRESULTADO: bloqueado", costUsd: 0, durationMs: 1 };
      writeFileSync(join(step.cwd, "Validador.java"), "class Validador {}\n");
      return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
    };
    const engine = createEngine(root, { runStep: fakeRunStep, availableTools: () => ({ "claude-code": "x", codex: "x" }) });
    const state = await engine.start("Sumar los validadores", { id: "s1" });
    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(seen, [false, true], "la segunda vez, sin sandbox");
  } finally {
    cleanup();
  }
});

// Sesión real (QA de wa-banking-channel): Codex terminó "bien" contando que no pudo llegar a Docker, salteó todo lo que
// lo necesitaba y el informe salió NO_APTO sin haber probado el canal.
test("Codex termina sin poder usar Docker: el rol sigue sin sandbox y el paso se repite", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    writeFileSync(join(root, "team.yaml"), TEAM.replace("  dev:\n    tool: claude-code", "  dev:\n    tool: codex\n    fallback: [claude-code]"));
    const used = [];
    const fakeRunStep = async (step) => {
      used.push(`${step.roleId}@${step.tool}${step.hostAccess ? "+host" : ""}`);
      const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
      if (step.roleId === "tech-lead") {
        createBoard(root).createTask({ title: "Probar el canal", description: "x", labels: [`run:${runId}`, "role:dev"] });
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      }
      if (!step.hostAccess) return { ok: true, text: "docker info falló: permiso denegado al pipe dockerDesktopLinuxEngine. Salteé los casos.\nRESULTADO: ok", costUsd: 0, durationMs: 1 };
      writeFileSync(join(step.cwd, "reporte.md"), "probado\n");
      return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
    };
    const engine = createEngine(root, { runStep: fakeRunStep, availableTools: () => ({ "claude-code": "x", codex: "x" }) });
    const state = await engine.start("Probar el canal con el entorno local", { id: "s2" });
    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(used, ["tech-lead@claude-code", "dev@codex", "dev@codex+host"]);
    assert.equal(state.hostAccess.dev, true, "los próximos pasos del rol ya van sin sandbox");
  } finally {
    cleanup();
  }
});

test("detectConfigFailure: errores de configuración sí; límites, sesión y fallas comunes no", async () => {
  const { detectConfigFailure } = await import("../src/run/limits.mjs");
  assert.ok(detectConfigFailure({ ok: false, error: "Error: model 'gpt-9' not found" }));
  assert.ok(detectConfigFailure({ ok: false, error: "run ended with an auto-rejected permission; pass --auto for autonomous use" }));
  assert.equal(detectConfigFailure({ ok: false, error: "EACCES: permission denied, open 'x'" }), null, "un permiso del sistema de archivos no");
  assert.ok(detectConfigFailure({ ok: false, error: '{"statusCode":400,"message":"invalid request"}' }));
  assert.equal(detectConfigFailure({ ok: true, text: "statusCode 404 manejado en el controlador" }), null, "un paso que anduvo nunca");
  assert.equal(detectConfigFailure({ ok: false, error: "Error: ENOENT" }), null);
  assert.equal(detectConfigFailure({ ok: false, error: "429 Too Many Requests" }), null);
});

// El documentador con un modelo gratis que OpenRouter retiró y sin respaldo que ande: la sesión no se frena, el paso
// sigue con la herramienta que viene andando bien en la sesión, con el modelo con el que anduvo
const RESCUE_TEAM = TEAM.replace("  tech-lead:\n    tool: claude-code", "  tech-lead:\n    tool: codex\n    model: gpt-buena").replace(
  "  dev:\n    tool: claude-code",
  "  dev:\n    tool: opencode\n    model: openrouter/retirado:free\n    fallback: []",
);

for (const [name, error, attempts] of [
  ["sin causa conocida (falla dos veces)", '{"name":"UnknownError","data":{"message":"Unexpected server error.","ref":"err_1"}}', 2],
  ["modelo inexistente (no se reintenta)", "ProviderModelNotFoundError: Model not found: openrouter/retirado:free", 1],
]) {
  test(`rescate: el rol se queda sin herramientas por ${name} → sigue la que anduvo bien en la sesión`, { timeout: 120000 }, async () => {
    const { root, cleanup } = setup();
    try {
      writeFileSync(join(root, "team.yaml"), RESCUE_TEAM);
      const used = [];
      const fakeRunStep = async (step) => {
        used.push(`${step.roleId}@${step.tool}/${step.model}`);
        const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
        if (step.roleId === "tech-lead") {
          createBoard(root).createTask({ title: "Documentar", description: "x", labels: [`run:${runId}`, "role:dev"] });
          return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
        }
        if (step.tool === "opencode") return { ok: false, text: "", error, costUsd: 0, durationMs: 1, exitCode: 1 };
        writeFileSync(join(step.cwd, "README.md"), "# documentado\n");
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      };
      const engine = createEngine(root, { runStep: fakeRunStep, availableTools: () => ({ codex: "x", opencode: "x", cursor: "x" }) });
      const state = await engine.start("Documentar", { id: "r1" });
      assert.equal(state.status, "done", state.reason);
      const dev = used.filter((u) => u.startsWith("dev@"));
      assert.deepEqual(dev, [...Array(attempts).fill("dev@opencode/openrouter/retirado:free"), "dev@codex/gpt-buena"], "con el modelo que anduvo");
      const events = readFileSync(join(root, ".opensoma/runs/r1/events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
      const rescue = events.find((e) => e.type === "tool_rescue");
      assert.equal(rescue.next, "codex");
      assert.equal(rescue.proven, true);
      assert.deepEqual(rescue.tools.slice(0, 1), ["codex"], "las que anduvieron primero; después las instaladas");
      assert.equal(events.find((e) => e.type === "tool_failed").next, "codex");
    } finally {
      cleanup();
    }
  });
}

test("OpenCode: la causa del 'Unexpected server error' sale de su registro y pasa al respaldo", async () => {
  const { opencodeCause } = await import("../src/run/runners.mjs");
  const { detectConfigFailure, detectUsageLimit } = await import("../src/run/limits.mjs");
  const error = '{"name":"UnknownError","data":{"message":"Unexpected server error. Check server logs for details.","ref":"err_7c722a83"}}';
  const log = [
    'timestamp=2026-10-26T14:02:51.900Z level=INFO run=bb7fbf67 message=created id=ses_x',
    'timestamp=2026-10-26T14:02:52.019Z level=ERROR run=bb7fbf67 message=failed ref=err_7c722a83 error="ProviderModelNotFoundError: Model not found: openrouter/poolside/laguna-s-2.1:free. Did you mean: cohere/north-mini-code:free?" cause="ProviderModelNotFoundError: Model not found\\n    at <anonymous> (B:/~BUN/root/chunk.js:2:65849)"',
    'timestamp=2026-10-26T14:02:53.000Z level=ERROR run=aa message=failed ref=err_otro error="Otra cosa"',
  ].join("\n");
  const cause = opencodeCause(error, log);
  assert.equal(cause, "ProviderModelNotFoundError: Model not found: openrouter/poolside/laguna-s-2.1:free. Did you mean: cohere/north-mini-code:free?");
  assert.ok(detectConfigFailure({ ok: false, error: cause }), "modelo inexistente: no se reintenta, sigue el respaldo");
  assert.equal(detectUsageLimit({ ok: false, error: cause }), null);
  assert.equal(detectConfigFailure({ ok: false, error }), null, "con el mensaje genérico no se sabía");
  assert.equal(opencodeCause(error, "sin esa línea"), null);
  assert.equal(opencodeCause("otro error sin ref", log), null);
});

test("sin sesión en ninguna herramienta del rol: se frena enseguida con cómo iniciar sesión", { skip: !hasBacklog && "backlog no instalado", timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    let calls = 0;
    const fakeRunStep = async () => {
      calls++;
      return { ok: false, text: "", error: "Not logged in · Please run /login", costUsd: 0, durationMs: 1, exitCode: 1 };
    };
    const engine = createEngine(root, { runStep: fakeRunStep, availableTools: () => ({ "claude-code": "x" }) });
    const state = await engine.start("usuarios", { id: "a2" });
    assert.notEqual(state.status, "done");
    assert.equal(calls, 1, "no reintenta: con el login vencido no sirve");
    assert.match(state.reason, /claude-code → claude/);
  } finally {
    cleanup();
  }
});

test("modelo local que no termina su parte: el paso pasa al respaldo del rol (escalado)", { skip: !hasBacklog && "backlog no instalado", timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    writeFileSync(
      join(root, "team.yaml"),
      "version: 1\nname: local\nroles:\n  tech-lead:\n    tool: opencode\n    model: ollama/qwen3:8b\n    fallback: [cursor]\n    produces: [tasks]\n  dev:\n    tool: cursor\n    consumes: [tasks]\n    produces: [code]\nflow:\n  - tech-lead -> dev\n",
    );
    const used = [];
    const fakeRunStep = async (step) => {
      used.push(`${step.roleId}@${step.tool}${step.model ? `/${step.model}` : ""}`);
      const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
      // El modelo local "termina" sin hacer nada ni contestar RESULTADO (lo que pasa cuando no le entra el contexto)
      if (step.model?.startsWith("ollama/")) return { ok: true, text: '{"name": "read", "arguments": {}}', costUsd: 0, durationMs: 1 };
      if (step.roleId === "tech-lead") {
        createBoard(root).createTask({ title: "Alta de usuario", description: "x", labels: [`run:${runId}`, "role:dev"] });
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      }
      writeFileSync(join(step.cwd, "UserService.java"), "class UserService {}\n");
      return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
    };
    const engine = createEngine(root, { runStep: fakeRunStep, availableTools: () => ({ opencode: "x", cursor: "x" }) });
    const state = await engine.start("usuarios", { id: "l1" });
    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(used, ["tech-lead@opencode/ollama/qwen3:8b", "tech-lead@cursor/auto", "dev@cursor"]);
    const events = readFileSync(join(root, ".opensoma/runs/l1/events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    const ev = events.find((e) => e.type === "local_escalated");
    assert.equal(ev.next, "cursor");
    assert.match(ev.reason, /RESULTADO/);
  } finally {
    cleanup();
  }
});

const TEAM_TESTER = `
version: 1
name: tester
failover: off
roles:
  tech-lead:
    tool: cursor
    produces: [tasks]
  dev:
    tool: cursor
    consumes: [tasks]
    produces: [code]
  tester:
    tool: cursor
    access: write
    consumes: [code]
    produces: [tests]
flow:
  - tech-lead -> dev
  - dev -> tester
`;

for (const [name, testerFirst] of [
  ["el tester encuentra un defecto y devuelve (sin camino en el flujo): el dev lo arregla y la tarea termina", "Encontré 3 errores en el handler.\nRESULTADO: changes_requested"],
  ["el tester le pregunta al dev que arregle algo: va como devolución (el dev escribe), no se traba", "¿Podés aplicar los fixes del handler?\nPARA: dev\nRESULTADO: pregunta"],
]) {
  test(name, { skip: !hasBacklog && "backlog no instalado", timeout: 120000 }, async () => {
    const { root, cleanup } = setup();
    try {
      writeFileSync(join(root, "team.yaml"), TEAM_TESTER);
      const used = [];
      let testerRuns = 0;
      const fakeRunStep = async (step) => {
        used.push(step.roleId);
        const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
        if (step.roleId === "tech-lead") {
          createBoard(root).createTask({ title: "Errores HTTP", description: "x", labels: [`run:${runId}`, "role:dev"] });
          return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
        }
        if (step.roleId === "dev") {
          // La segunda vez recibe el pedido del tester y escribe el arreglo
          if (/errores|fixes/i.test(step.prompt)) writeFileSync(join(step.cwd, "Handler.java"), "class Handler { /* arreglado */ }\n");
          else writeFileSync(join(step.cwd, "Handler.java"), "class Handler {}\n");
          return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
        }
        testerRuns++;
        return { ok: true, text: testerRuns === 1 ? testerFirst : "Tests pasan.\nRESULTADO: ok", costUsd: 0, durationMs: 1 };
      };
      const engine = createEngine(root, { runStep: fakeRunStep, availableTools: () => ({ cursor: "x" }) });
      const state = await engine.start("errores", { id: `t${testerFirst.length}` });
      assert.equal(state.status, "done", state.reason);
      assert.deepEqual(used, ["tech-lead", "dev", "tester", "dev", "tester"]);
      assert.match(readFileSync(join(root, "Handler.java"), "utf8"), /arreglado/);
    } finally {
      cleanup();
    }
  });
}

test("una herramienta se cuelga (el vigilante la corta): el paso sigue en el respaldo", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    const used = [];
    const fakeRunStep = async (step) => {
      used.push(`${step.roleId}@${step.tool}`);
      assert.equal(step.idleMs, 10 * 60_000, "por defecto, 10 minutos sin actividad");
      const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
      if (step.roleId === "tech-lead") {
        createBoard(root).createTask({ title: "Alta de usuario", description: "x", labels: [`run:${runId}`, "role:dev"] });
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      }
      if (step.tool === "claude-code") return { ok: false, idle: true, text: "", error: "colgado: 20 min sin ninguna actividad", costUsd: null, durationMs: 1, exitCode: null };
      writeFileSync(join(step.cwd, "UserService.java"), "class UserService {}\n");
      return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
    };
    const engine = createEngine(root, { runStep: fakeRunStep, availableTools: () => ({ "claude-code": "x", cursor: "x" }) });
    const state = await engine.start("usuarios", { id: "i1" });
    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(used, ["tech-lead@claude-code", "dev@claude-code", "dev@cursor"], "sin reintentar en la que se colgó");
    assert.equal(exhaustedTools()["claude-code"], undefined, "colgarse no es quedarse sin uso");
    const events = readFileSync(join(root, ".opensoma/runs/i1/events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    const ev = events.find((e) => e.type === "tool_idle");
    assert.equal(ev.tool, "claude-code");
    assert.equal(ev.next, "cursor");
    assert.equal(ev.minutes, 10);
  } finally {
    cleanup();
  }
});

test("un paso que tarda demasiado sin terminar se corta y sigue en otra herramienta, sin reintentar con la lenta", { timeout: 120000 }, async () => {
  const { root, cleanup } = setup();
  try {
    const used = [];
    const timeouts = {};
    const fakeRunStep = async (step) => {
      used.push(`${step.roleId}@${step.tool}`);
      timeouts[step.roleId] = step.timeoutMs;
      const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
      if (step.roleId === "tech-lead") {
        createBoard(root).createTask({ title: "Alta de usuario", description: "x", labels: [`run:${runId}`, "role:dev"] });
        createBoard(root).createTask({ title: "Baja de usuario", description: "x", labels: [`run:${runId}`, "role:dev"] });
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      }
      // Claude Code da vueltas sin terminar: se corta por el tope del paso
      if (step.tool === "claude-code") return { ok: false, timedOut: true, text: "", error: "sin respuesta después de 30 min", costUsd: null, durationMs: 1, exitCode: null };
      writeFileSync(join(step.cwd, `${used.length}.java`), "class X {}\n");
      return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
    };
    const engine = createEngine(root, { runStep: fakeRunStep, availableTools: () => ({ "claude-code": "x", cursor: "x" }) });
    const state = await engine.start("usuarios", { id: "slow1" });
    assert.equal(state.status, "done", state.reason);
    const dev = used.filter((u) => u.startsWith("dev@"));
    assert.deepEqual(dev, ["dev@claude-code", "dev@cursor", "dev@cursor"], "la segunda tarea ya arranca con la otra herramienta");
    assert.equal(timeouts.dev, 30 * 60_000, "tareas: 30 min");
    assert.equal(timeouts["tech-lead"], 15 * 60_000, "planificar: 15 min");
    const events = readFileSync(join(root, ".opensoma/runs/slow1/events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    const ev = events.find((e) => e.type === "tool_slow");
    assert.equal(ev.tool, "claude-code");
    assert.equal(ev.next, "cursor");
    assert.equal(ev.minutes, 30);
  } finally {
    cleanup();
  }
});
