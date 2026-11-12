import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEngine } from "../src/run/engine.mjs";
import { createBoard } from "../src/run/board.mjs";
import { prReviewText, referencedPullRequests } from "../src/run/pr-review.mjs";

// Sesión real (wa-banking-channel): los PRs de H0–H3 quedaron con "CAMBIOS REQUERIDOS" y nadie volvió a trabajar en
// ellos; los de H8/H9 se corrigieron pero sus hilos siguieron abiertos.

test("qué PRs nombra la orden", () => {
  assert.deepEqual(referencedPullRequests("Resolver los comentarios de revisión de los PR #2, #3 y #4"), [2, 3, 4]);
  assert.deepEqual(referencedPullRequests("Atender la revisión del PR 9 y de https://github.com/o/r/pull/14"), [9, 14]);
  assert.deepEqual(referencedPullRequests("pull request #7"), [7]);
  assert.deepEqual(referencedPullRequests("Desarrollar: H9 — Agente conversacional (abrir el PR al final)"), []);
});

const REVIEW = {
  prs: [
    {
      number: 2,
      title: "H1 Servicio de Usuarios",
      url: "https://github.com/o/r/pull/2",
      state: "OPEN",
      changes: "**Veredicto: CAMBIOS REQUERIDOS**\n2 HIGH",
      threads: [{ id: "PRRT_abc", path: "services/Users.java", line: 40, body: "[HIGH] falta validar el documento", url: "https://github.com/o/r/pull/2#r1", outdated: false }],
    },
  ],
  errors: [],
};

test("lo pendiente en Markdown: la revisión que pidió cambios y cada hilo con su id", () => {
  const md = prReviewText(REVIEW);
  assert.match(md, /## PR #2 — H1 Servicio de Usuarios/);
  assert.match(md, /CAMBIOS REQUERIDOS/);
  assert.match(md, /`services\/Users\.java:40` — hilo `PRRT_abc`/);
  assert.match(md, /> \[HIGH\] falta validar el documento/);
});

const TEAM = `
version: 1
name: con-revision
roles:
  tech-lead:
    tool: claude-code
    produces: [tasks]
  dev:
    tool: claude-code
    consumes: [tasks]
    produces: [code]
  pr-publisher:
    tool: claude-code
    stage: publish
    base: pr-publisher
    access: write
    produces: [pr]
flow:
  - tech-lead -> dev
`;

test("una sesión que atiende la revisión de un PR: el plan recibe cada punto y la entrega responde y cierra los hilos", { timeout: 120000 }, async () => {
  const root = mkdtempSync(join(tmpdir(), "osm-prrev-"));
  const sh = (args) => spawnSync("git", args, { cwd: root, encoding: "utf8", windowsHide: true });
  try {
    sh(["init", "-q", "-b", "main"]);
    writeFileSync(join(root, "README.md"), "# demo\n");
    sh(["add", "-A"]);
    sh(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init"]);
    writeFileSync(join(root, "team.yaml"), TEAM);
    const prompts = {};
    let asked = null;
    const state = await createEngine(root, {
      pullRequestReview: (_root, numbers) => {
        asked = numbers;
        return REVIEW;
      },
      runStep: async (step) => {
        const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
        prompts[step.roleId] = step.prompt;
        if (step.roleId === "tech-lead") createBoard(root).createTask({ title: "Validar documento (PRRT_abc)", description: "x", labels: [`run:${runId}`, "role:dev"] });
        if (step.roleId === "dev") writeFileSync(join(step.cwd, "Users.java"), "class Users {}\n");
        const text = step.roleId === "pr-publisher" ? "ENTREGABLE: https://github.com/o/r/pull/20\nRESULTADO: ok" : "RESULTADO: ok";
        return { ok: true, text, costUsd: 0, durationMs: 1 };
      },
    }).start("Resolver los comentarios de revisión del PR #2", { id: "r1" });

    assert.equal(state.status, "done", state.reason);
    assert.deepEqual(asked, [2]);
    assert.equal(state.prReview.pending, 2, "la revisión que pidió cambios + un hilo");
    assert.ok(existsSync(join(root, state.prReview.file)));
    // El que planifica recibe todo; el dev, solo dónde está (su tarea ya trae su punto)
    assert.match(prompts["tech-lead"], /## Revisión de pull requests a resolver[\s\S]*hilo `PRRT_abc`[\s\S]*falta validar el documento/);
    assert.match(prompts.dev, /revision-prs\.md/);
    assert.doesNotMatch(prompts.dev, /falta validar el documento/);
    // La entrega contesta y cierra los hilos del PR atendido
    assert.match(prompts["pr-publisher"], /atendió la revisión de PR #2 \(https:\/\/github\.com\/o\/r\/pull\/2\)/);
    assert.match(prompts["pr-publisher"], /addPullRequestReviewThreadReply/);
    const ev = readFileSync(join(root, ".opensoma", "runs", "r1", "events.jsonl"), "utf8");
    assert.match(ev, /"type":"pr_review_loaded"/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
