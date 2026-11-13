import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as versions from "../src/run/workspace/versions.mjs";
import { addMessage, createChat, listChats, readChat, runChat } from "../src/run/chat.mjs";

const TEAM = "version: 1\nname: x\nversioning: carpeta\nroles:\n  dev:\n    tool: claude-code\n    stage: task\n    access: write\n";

function project() {
  const root = mkdtempSync(join(tmpdir(), "osm-chat-"));
  writeFileSync(join(root, "team.yaml"), TEAM);
  writeFileSync(join(root, "App.java"), "class App { void run() { bug(); } }\n");
  const v0 = versions.save(root, "inicio", { force: true });
  mkdirSync(join(root, ".opensoma", "runs", "r1"), { recursive: true });
  writeFileSync(join(root, ".opensoma", "runs", "r1", "state.json"), JSON.stringify({ id: "r1", status: "done", order: "Servicio de usuarios", versioning: "carpeta", integrationDir: root, startSha: v0.id, tasks: {} }));
  return root;
}

test("chat: el error de la terminal le llega al rol elegido, corrige en el proyecto y responde; el segundo mensaje lleva la conversación", async () => {
  const root = project();
  try {
    assert.throws(() => createChat(root, "r1", "nadie"), /no tiene el rol/);
    const id = createChat(root, "r1", "dev");
    addMessage(root, "r1", id, "Revisá este error y corregilo:\n```\nERROR bug() undefined\n```");
    const steps = [];
    const fake = async (step) => {
      steps.push(step);
      writeFileSync(join(step.cwd, "App.java"), "class App { void run() { } }\n");
      return { ok: true, text: "Saqué la llamada a bug() que no existe.\nRESULTADO: ok", costUsd: 0.1, durationMs: 1 };
    };
    let c = await runChat(root, "r1", id, { runStep: fake });
    assert.equal(c.status, "lista");
    assert.equal(c.messages.at(-1).from, "agente");
    assert.equal(c.messages.at(-1).text, "Saqué la llamada a bug() que no existe.");
    assert.equal(steps[0].access, "write");
    assert.equal(steps[0].agent, "team-dev");
    assert.match(steps[0].prompt, /ERROR bug\(\) undefined/);
    assert.match(steps[0].prompt, /Servicio de usuarios/);
    assert.equal(readFileSync(join(root, "App.java"), "utf8"), "class App { void run() { } }\n");
    assert.ok(versions.list(root).some((v) => v.message === `opensoma(dev): chat ${id}`), "queda una versión con lo que cambió");

    addMessage(root, "r1", id, "Ahora corré los tests");
    c = await runChat(root, "r1", id, { runStep: async (step) => (steps.push(step), { ok: true, text: "Pasan.\nRESULTADO: ok", costUsd: 0, durationMs: 1 }) });
    assert.match(steps[1].prompt, /La conversación hasta ahora/);
    assert.match(steps[1].prompt, /Saqué la llamada a bug\(\)/);
    assert.match(steps[1].prompt, /Ahora corré los tests/);
    assert.equal(c.messages.length, 4);
    assert.equal(listChats(root, "r1")[0].title.startsWith("Revisá este error"), true);
    assert.ok(readChat(root, "r1", id).activity.some((a) => a.type === "listo"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("chat: si la herramienta del rol se queda sin uso, sigue con la de respaldo", async () => {
  const root = project();
  try {
    const id = createChat(root, "r1", "dev");
    addMessage(root, "r1", id, "Arreglá el build");
    const used = [];
    const c = await runChat(root, "r1", id, {
      runStep: async (step) => {
        used.push(step.tool);
        if (step.tool === "claude-code") return { ok: false, text: "", error: "You've hit your limit · resets 11pm", costUsd: 0, durationMs: 1, exitCode: 1 };
        return { ok: true, text: "Listo.\nRESULTADO: ok", costUsd: 0, durationMs: 1 };
      },
    });
    assert.equal(c.status, "lista");
    assert.equal(used[0], "claude-code");
    assert.equal(used.length, 2, "una sola herramienta de respaldo");
    assert.equal(c.messages.at(-1).tool, used[1]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("chat: a un rol que está con un paso de la sesión no se le puede escribir; cuando termina, sí", async () => {
  const { roleBusy } = await import("../src/run/chat.mjs");
  const root = project();
  try {
    const id = createChat(root, "r1", "dev");
    const run = join(root, ".opensoma", "runs", "r1");
    const state = JSON.parse(readFileSync(join(run, "state.json"), "utf8"));
    // La sesión andando (este mismo proceso hace de orquestador) y dev con un paso abierto
    writeFileSync(join(run, "state.json"), JSON.stringify({ ...state, status: "running", pid: process.pid }));
    writeFileSync(join(run, "events.jsonl"), `${JSON.stringify({ type: "step_started", step: 1, role: "dev" })}\n`);
    assert.equal(roleBusy(root, "r1", "dev"), true);
    assert.throws(() => addMessage(root, "r1", id, "¿Cómo vas?"), /dev está trabajando en la sesión/);
    assert.equal(readChat(root, "r1", id).messages.length, 0, "no queda el mensaje");
    // Terminó su paso
    writeFileSync(join(run, "events.jsonl"), `${JSON.stringify({ type: "step_started", step: 1, role: "dev" })}\n${JSON.stringify({ type: "step_finished", step: 1, role: "dev" })}\n`);
    assert.equal(roleBusy(root, "r1", "dev"), false);
    addMessage(root, "r1", id, "¿Cómo vas?");
    assert.equal(readChat(root, "r1", id).status, "pendiente");
    // Con la sesión frenada, un paso que quedó abierto no lo bloquea
    writeFileSync(join(run, "events.jsonl"), `${JSON.stringify({ type: "step_started", step: 2, role: "dev" })}\n`);
    writeFileSync(join(run, "state.json"), JSON.stringify({ ...state, status: "stopped", pid: process.pid }));
    assert.equal(roleBusy(root, "r1", "dev"), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("chat: para responder se revisa solo la herramienta que le toca, no todas las instaladas", async () => {
  const { detectTools } = await import("../src/run/runners.mjs");
  assert.deepEqual(Object.keys(detectTools(["codex"])), ["codex"]);
  assert.ok(Object.keys(detectTools()).length > 5, "sin lista, todas");
});

test("chat: desde el segundo mensaje retoma la sesión de la herramienta y le manda solo lo nuevo; si esa sesión ya no sirve, arranca de cero", async () => {
  const root = project();
  try {
    const id = createChat(root, "r1", "dev");
    addMessage(root, "r1", id, "Primer mensaje");
    const steps = [];
    const ok = async (step) => (steps.push(step), { ok: true, text: "Listo.\nRESULTADO: ok", costUsd: 0, durationMs: 1, sessionId: "ses-1" });
    let c = await runChat(root, "r1", id, { runStep: ok });
    assert.equal(steps[0].resumeSession, null, "el primero arranca de cero");
    assert.deepEqual(c.session, { tool: "claude-code", id: "ses-1" });

    addMessage(root, "r1", id, "Segundo mensaje");
    c = await runChat(root, "r1", id, { runStep: ok });
    assert.equal(steps[1].resumeSession, "ses-1");
    assert.match(steps[1].prompt, /Segundo mensaje/);
    assert.doesNotMatch(steps[1].prompt, /Primer mensaje/, "la conversación ya la tiene la herramienta");
    assert.match(steps[1].prompt, /RESULTADO: ok/);

    // La herramienta ya no tiene esa sesión: una vez más con la misma, de cero y con toda la conversación
    addMessage(root, "r1", id, "Tercer mensaje");
    const calls = [];
    c = await runChat(root, "r1", id, {
      runStep: async (step) => {
        calls.push(step);
        return step.resumeSession ? { ok: false, text: "", error: "No conversation found with that id", durationMs: 1 } : { ok: true, text: "Acá estoy.\nRESULTADO: ok", costUsd: 0, durationMs: 1, sessionId: "ses-2" };
      },
    });
    assert.deepEqual(calls.map((s) => [s.tool, s.resumeSession]), [["claude-code", "ses-1"], ["claude-code", null]]);
    assert.match(calls[1].prompt, /Primer mensaje[\s\S]*Tercer mensaje/);
    assert.equal(c.status, "lista");
    assert.equal(c.messages.at(-1).text, "Acá estoy.");
    assert.deepEqual(c.session, { tool: "claude-code", id: "ses-2" });

    // Si la herramienta no informa su sesión, el próximo mensaje va con toda la conversación (como siempre)
    addMessage(root, "r1", id, "Cuarto mensaje");
    c = await runChat(root, "r1", id, { runStep: async (step) => (calls.push(step), { ok: true, text: "Ok.\nRESULTADO: ok", costUsd: 0, durationMs: 1 }) });
    assert.equal(c.session, null);
    addMessage(root, "r1", id, "Quinto mensaje");
    await runChat(root, "r1", id, { runStep: ok });
    assert.equal(steps.at(-1).resumeSession, null);
    assert.match(steps.at(-1).prompt, /Primer mensaje[\s\S]*Quinto mensaje/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("chat: al agente no le llegan las claves de las integraciones de los otros roles", async () => {
  const root = mkdtempSync(join(tmpdir(), "osm-chat-claves-"));
  try {
    writeFileSync(
      join(root, "team.yaml"),
      [
        "version: 1",
        "name: x",
        "versioning: carpeta",
        "mcp:",
        "  notion:",
        "    command: npx",
        '    args: ["-y", "@notionhq/notion-mcp-server"]',
        '    env: { NOTION_TOKEN: "${NOTION_TOKEN}" }',
        "  github:",
        "    command: npx",
        '    args: ["-y", "@modelcontextprotocol/server-github"]',
        '    env: { GITHUB_TOKEN: "${GITHUB_TOKEN}" }',
        "roles:",
        "  analista: { tool: claude-code, stage: task, access: write, mcp: [notion] }",
        "  dev: { tool: claude-code, stage: task, access: write, mcp: [github] }",
        "  revisor: { tool: opencode, stage: task, access: write, mcp: [github] }",
        "",
      ].join("\n"),
    );
    writeFileSync(join(root, "App.java"), "class App {}\n");
    const v0 = versions.save(root, "inicio", { force: true });
    mkdirSync(join(root, ".opensoma", "runs", "r1"), { recursive: true });
    writeFileSync(join(root, ".opensoma", "runs", "r1", "state.json"), JSON.stringify({ id: "r1", status: "done", order: "Algo", versioning: "carpeta", integrationDir: root, startSha: v0.id, tasks: {} }));
    const ask = async (role) => {
      const id = createChat(root, "r1", role);
      addMessage(root, "r1", id, "Hola");
      let step = null;
      await runChat(root, "r1", id, { runStep: async (st) => ((step = st), { ok: true, text: "Hola.\nRESULTADO: ok", costUsd: 0, durationMs: 1 }) });
      return step;
    };
    assert.deepEqual((await ask("analista")).dropEnv, ["GITHUB_TOKEN"], "el analista usa Notion: la de GitHub no le llega");
    assert.deepEqual((await ask("dev")).dropEnv, ["NOTION_TOKEN"]);
    // OpenCode carga los MCP de todo el equipo: recibe todas (si no, el servidor ajeno falla al conectar)
    assert.deepEqual((await ask("revisor")).dropEnv, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
