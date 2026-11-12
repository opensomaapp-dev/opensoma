import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addToolMessage, chatTools, createToolChat, listToolChats, readToolChat, runToolChat } from "../src/run/tool-chat.mjs";

test("chat directo con una herramienta: sin rol ni corrida, con la conversación como contexto y solo lectura por defecto", async () => {
  const root = mkdtempSync(join(tmpdir(), "osm-toolchat-"));
  try {
    const id = createToolChat(root, "codex");
    assert.throws(() => createToolChat(root, "nada"), /desconocida/);
    addToolMessage(root, id, "¿Qué hace este proyecto?");
    const steps = [];
    const runStep = async (step) => {
      steps.push(step);
      step.onActivity?.({ kind: "tool", text: `${root}\\README.md leído` });
      return { ok: true, text: steps.length === 1 ? "Es un ejemplo.\nRESULTADO: ok" : "Sí, el README.", costUsd: 0.01, durationMs: 5 };
    };
    let chat = await runToolChat(root, id, { runStep });
    assert.equal(chat.status, "lista");
    assert.equal(chat.messages.at(-1).text, "Es un ejemplo.");
    assert.equal(steps[0].agent, null, "sin agente de rol");
    assert.equal(steps[0].access, "read-only");
    assert.equal(steps[0].cwd, root);
    assert.match(steps[0].prompt, /Solo podés LEER/);

    addToolMessage(root, id, "¿Leíste el README?");
    chat = await runToolChat(root, id, { runStep });
    assert.match(steps[1].prompt, /¿Qué hace este proyecto\?[\s\S]*Es un ejemplo\.[\s\S]*¿Leíste el README\?/, "la conversación anterior va como contexto");
    const read = readToolChat(root, id);
    assert.ok(read.activity.some((a) => a.text === "README.md leído"), "la actividad sin la ruta del proyecto");
    assert.equal(listToolChats(root)[0].count, 4);

    // Con permiso para modificar
    const w = createToolChat(root, "claude-code", { access: "write" });
    addToolMessage(root, w, "Arreglá el README");
    await runToolChat(root, w, { runStep });
    assert.equal(steps[2].access, "write");

    // Con un modelo elegido (y cambiarlo a mitad de la conversación)
    const m = createToolChat(root, "claude-code", { model: "opus" });
    assert.throws(() => createToolChat(root, "codex", { model: "rm -rf /" }), /Modelo inválido/);
    addToolMessage(root, m, "hola");
    await runToolChat(root, m, { runStep });
    assert.equal(steps[3].model, "opus");
    assert.equal(readToolChat(root, m).messages.at(-1).model, "opus", "la respuesta dice con qué modelo");
    addToolMessage(root, m, "seguí", [], { model: "" });
    await runToolChat(root, m, { runStep });
    assert.equal(steps[4].model, null, "vacío = el de la herramienta (auto)");
    assert.equal(steps[2].model, null, "sin elegir, el de la herramienta");

    // Herramienta sin sesión: falla con un motivo claro
    const off = createToolChat(root, "kiro");
    addToolMessage(root, off, "hola");
    const failed = await runToolChat(root, off, { availableTools: () => ({ kiro: null }) });
    assert.equal(failed.status, "fallo");
    assert.match(failed.error, /Kiro no está instalado.*sesión/);

    assert.deepEqual(
      chatTools({ "claude-code": "x", codex: null }, { "claude-code": "x", codex: "y" }).map((t) => [t.id, t.installed, t.ready]),
      [["claude-code", true, true], ["codex", true, false]],
      "solo las instaladas (con o sin sesión)",
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("chat directo: desde el segundo mensaje retoma la sesión de la herramienta; si no puede, arranca de cero con la conversación", async () => {
  const root = mkdtempSync(join(tmpdir(), "osm-toolchat-"));
  try {
    const id = createToolChat(root, "codex");
    addToolMessage(root, id, "Primer mensaje");
    const steps = [];
    const ok = async (step) => (steps.push(step), { ok: true, text: "Listo.", costUsd: 0, durationMs: 1, sessionId: "hilo-1" });
    let chat = await runToolChat(root, id, { runStep: ok });
    assert.equal(steps[0].resumeSession, null);
    assert.deepEqual(chat.session, { id: "hilo-1" });

    addToolMessage(root, id, "Segundo mensaje");
    await runToolChat(root, id, { runStep: ok });
    assert.equal(steps[1].resumeSession, "hilo-1");
    assert.match(steps[1].prompt, /Segundo mensaje/);
    assert.doesNotMatch(steps[1].prompt, /Primer mensaje/);
    assert.match(steps[1].prompt, /solo podés LEER/);

    addToolMessage(root, id, "Tercer mensaje");
    const calls = [];
    chat = await runToolChat(root, id, {
      runStep: async (step) => {
        calls.push(step);
        return step.resumeSession ? { ok: false, text: "", error: "thread not found", durationMs: 1 } : { ok: true, text: "Sigo acá.", costUsd: 0, durationMs: 1, sessionId: "hilo-2" };
      },
    });
    assert.deepEqual(calls.map((s) => s.resumeSession), ["hilo-1", null]);
    assert.match(calls[1].prompt, /Primer mensaje[\s\S]*Tercer mensaje/);
    assert.equal(chat.status, "lista");
    assert.deepEqual(chat.session, { id: "hilo-2" });

    // Una herramienta del catálogo (adaptador genérico) no retoma: siempre con la conversación
    const otra = createToolChat(root, "gemini");
    addToolMessage(root, otra, "Hola");
    const g = [];
    const gen = async (step) => (g.push(step), { ok: true, text: "Hola.", costUsd: 0, durationMs: 1, sessionId: "x" });
    chat = await runToolChat(root, otra, { runStep: gen });
    assert.equal(chat.session, null);
    addToolMessage(root, otra, "¿Seguís?");
    await runToolChat(root, otra, { runStep: gen });
    assert.equal(g[1].resumeSession, null);
    assert.match(g[1].prompt, /Hola[\s\S]*¿Seguís\?/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
