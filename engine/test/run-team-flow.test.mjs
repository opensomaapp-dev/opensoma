import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { createEngine, planTeam } from "../src/run/engine.mjs";
import { createBoard } from "../src/run/board.mjs";
import { parseTeamYaml } from "../src/team/spec.mjs";
import { parseQuestion } from "../src/run/prompts.mjs";
import { resolveExecutable, runCli } from "../src/lib/workflow-tools.mjs";
import { planCloseTasks } from "./fixtures/plan-tasks.mjs";

const TEAM = `
version: 1
name: equipo-completo
mcp:
  notion:
    command: npx
    args: ["-y", "@notionhq/notion-mcp-server"]
    env:
      NOTION_TOKEN: \${NOTION_TOKEN}
verify: "node check.mjs"
roles:
  analista:
    tool: claude-code
    access: write
    mcp: [notion]
    produces: [spec]
  tech-lead:
    tool: claude-code
    consumes: [spec]
    produces: [tasks]
  dev:
    tool: opencode
    consumes: [tasks]
    produces: [code]
  reviewer:
    tool: claude-code
    consumes: [code]
    produces: [review]
  devops:
    tool: opencode
    stage: close
    access: write
    produces: [deploy]
flow:
  - analista -> tech-lead
  - tech-lead -> dev
  - dev -> reviewer
  - reviewer -> dev: { when: changes_requested }
`;

// El tablero es nativo de opensoma: no hace falta instalar nada
const hasBacklog = true;

test("planTeam reconoce planificación, tareas y cierre; quién puede consultar a quién", () => {
  const plan = planTeam(parseTeamYaml(TEAM));
  assert.deepEqual(plan.runLevel, ["analista", "tech-lead"]);
  assert.deepEqual([...plan.pipeline], ["dev", "reviewer"]);
  assert.deepEqual(plan.close, ["devops"]);
  // Cualquiera le puede preguntar a cualquier otro del equipo (no se configura)
  assert.deepEqual(plan.askable("dev"), ["analista", "tech-lead", "reviewer", "devops"]);
  assert.deepEqual(plan.askable("analista"), ["tech-lead", "dev", "reviewer", "devops"]);
  // Un `consult:` de un team.yaml de antes no limita ni rompe
  const withConsult = (list) => TEAM.replace("  reviewer:\n    tool: claude-code\n", `  reviewer:\n    tool: claude-code\n    consult: ${list}\n`);
  assert.deepEqual(planTeam(parseTeamYaml(withConsult("[nadie]"))).askable("reviewer"), ["analista", "tech-lead", "dev", "devops"]);
});

test("cambios sin guardar al lanzar la orden: quedan como punto de partida de la corrida (sin pedir commits)", { skip: !hasBacklog && "backlog no instalado" }, async () => {
  const root = mkdtempSync(join(tmpdir(), "osm-dirty-"));
  const sh = (cmd, args) => spawnSync(cmd, args, { cwd: root, encoding: "utf8", windowsHide: true });
  try {
    sh("git", ["init", "-q", "-b", "main"]);
    writeFileSync(join(root, "README.md"), "# demo\n");
    sh("git", ["add", "-A"]);
    sh("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init"]);
    // (sin persona: el paso falla a propósito y la prueba mira lo que quedó guardado, no espera a nadie)
    writeFileSync(join(root, "team.yaml"), `${TEAM}limits:\n  ask_person: false\n`);
    writeFileSync(join(root, "README.md"), "# cambio mío sin commitear\n");
    const engine = createEngine(root, { runStep: async () => ({ ok: false, text: "", error: "corte de prueba" }) });
    const state = await engine.start("algo", { id: "d1" });
    assert.equal(state.pendingSaved, 1);
    assert.equal(sh("git", ["branch", "--show-current"]).stdout.trim(), "feature/d1", "en la rama de la corrida");
    assert.match(sh("git", ["log", "-1", "--format=%s"]).stdout, /Punto de partida de la sesión d1/);
    assert.equal(sh("git", ["show", "main:README.md"]).stdout, "# demo\n", "la rama de partida no se toca");
    assert.equal(sh("git", ["rev-parse", "HEAD"]).stdout.trim(), state.startSha, "el equipo arranca desde ahí");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("PARA: se lee aunque la herramienta lo adorne (comillas invertidas, negrita, viñeta)", () => {
  for (const line of ["`PARA: analista`", "**PARA: analista**", "- PARA: analista", "PARA: `analista`", "> PARA: analista.", "  PARA:   analista  "]) {
    const q = parseQuestion(`1. [HIGH] \`h1\` — reescribir el criterio 4.\n\n${line}\n\n**RESULTADO: changes_requested**`);
    assert.equal(q.to, "analista", line);
    assert.doesNotMatch(q.question, /PARA:|RESULTADO:/, line);
  }
  // Dentro de una oración no es un destinatario
  assert.equal(parseQuestion("Lo que es PARA: analista va aparte, dijo.\nRESULTADO: ok").to, null);
});

test("parseQuestion separa destinatario y pregunta", () => {
  const q = parseQuestion("¿El email distingue mayúsculas?\nPARA: analista\nRESULTADO: pregunta");
  assert.deepEqual(q, { to: "analista", question: "¿El email distingue mayúsculas?" });
});

test("equipo completo: consulta al analista, tests que fallan al integrar, cierre y entrega", { skip: !hasBacklog && "backlog no instalado", timeout: 180000 }, async () => {
  const root = mkdtempSync(join(tmpdir(), "osm-flow-"));
  const sh = (cmd, args) => spawnSync(cmd, args, { cwd: root, encoding: "utf8", windowsHide: true });
  try {
    sh("git", ["init", "-q", "-b", "main"]);
    writeFileSync(join(root, "README.md"), "# demo\n");
    sh("git", ["add", "-A"]);
    sh("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init"]);
    writeFileSync(join(root, "team.yaml"), TEAM);

    const seen = { devTurns: 0, answerAccess: null, analistaMcp: null, closePrompt: "", tlPrompt: "" };
    const fakeRunStep = async (step) => {
      const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
      const taskId = step.prompt.match(/— (TASK-\d+) —/)?.[1];
      let text = "RESULTADO: ok";
      const isAnswer = step.prompt.includes("## Pregunta");

      if (step.roleId === "analista" && isAnswer) {
        seen.answerAccess = step.access;
        text = "Sí: comparalo en minúsculas.\nRESULTADO: ok";
      } else if (step.roleId === "analista") {
        seen.analistaMcp = step.mcp.map((m) => m.name);
        writeFileSync(join(step.cwd, "spec.md"), "# spec\n");
        text = "Escribí spec.md con los criterios del email.\nRESULTADO: ok";
      } else if (step.roleId === "tech-lead") {
        seen.tlPrompt = step.prompt;
        createBoard(root).createTask({ title: "Validar email", description: "x", labels: [`run:${runId}`, "role:dev"] });
        planCloseTasks(root, runId, step.prompt);
      } else if (step.roleId === "dev") {
        seen.devTurns += 1;
        if (!step.prompt.includes("respuesta a tu consulta") && !step.prompt.includes("verificación del proyecto")) {
          text = "¿El email distingue mayúsculas?\nPARA: analista\nRESULTADO: pregunta";
        } else {
          const fixed = step.prompt.includes("verificación del proyecto");
          writeFileSync(join(step.cwd, `${taskId}.txt`), fixed ? "ok\n" : "roto\n");
        }
      } else if (step.roleId === "devops") {
        seen.closePrompt = step.prompt;
        writeFileSync(join(step.cwd, "Dockerfile"), "FROM node:24\n");
      }
      return { ok: true, text, costUsd: 0.01, durationMs: 1, exitCode: 0 };
    };

    // Verificación: falla si algún TASK-*.txt dice "roto"
    const fakeVerify = async (cwd) => {
      const { readdirSync } = await import("node:fs");
      const broken = readdirSync(cwd).filter((f) => /^TASK-\d+\.txt$/.test(f)).some((f) => readFileSync(join(cwd, f), "utf8").includes("roto"));
      return { ok: !broken, exitCode: broken ? 1 : 0, output: broken ? "1 test falló: email" : "todo ok", durationMs: 5, timedOut: false };
    };

    const engine = createEngine(root, { runStep: fakeRunStep, runVerify: fakeVerify });
    const state = await engine.start("Validar emails", { id: "f1", spec: { kind: "notion", value: "https://www.notion.so/equipo/req-123" } });
    assert.equal(state.status, "done", state.reason);

    // Consulta: el dev preguntó, el analista respondió en solo lectura y el dev siguió
    assert.equal(seen.answerAccess, "read-only");
    assert.deepEqual(seen.analistaMcp, ["notion"]);
    assert.equal(state.questions, 1);

    // La primera integración rompió los tests: se deshizo, volvió al dev y la segunda pasó
    const task = Object.values(state.tasks)[0];
    assert.equal(task.status, "done");
    assert.equal(task.attempts["verify:dev"], 1);
    assert.equal(readFileSync(join(state.integrationDir, `${task.id}.txt`), "utf8").trim(), "ok");

    // Modo por defecto: todo se escribe en la carpeta del proyecto, sin carpetas extra
    assert.equal(state.mode, "project");
    assert.equal(state.integrationDir, root);
    assert.ok(existsSync(join(root, `${task.id}.txt`)));
    assert.equal(existsSync(join(dirname(root), `${basename(root)}-opensoma`)), false, "no se crean carpetas paralelas");
    const log = spawnSync("git", ["log", "--format=%s", `${state.startSha}..HEAD`], { cwd: root, encoding: "utf8" }).stdout;
    assert.match(log, /^dev: /m, "cada paso queda como commit en el proyecto");
    assert.match(log, /^devops: /m);
    assert.doesNotMatch(log, /opensoma/, "sin el nombre de la herramienta en los mensajes");

    // Cierre sobre lo integrado
    assert.ok(existsSync(join(state.integrationDir, "Dockerfile")));
    assert.match(seen.closePrompt, /Todas las tareas están terminadas/);
    assert.match(seen.closePrompt, /notion\.so\/equipo\/req-123/);
    // …y sabe qué cambió en la sesión, para no recorrer todo el proyecto
    const changed = seen.closePrompt.split("## Qué cambió en esta sesión")[1]?.split("\n## ")[0] ?? "";
    assert.match(changed, /- `spec\.md`/);
    assert.match(changed, /- `TASK-\d+\.txt`/);
    assert.doesNotMatch(changed, /\.opensoma\//);

    // El tech-lead recibe lo que dejó el analista (su respuesta y sus archivos) y no sale a buscarlo a los registros
    assert.match(seen.tlPrompt, /## Lo que dejaron los roles anteriores de esta sesión/);
    assert.match(seen.tlPrompt, /\*\*analista\*\* terminó diciendo:\s+> Escribí spec\.md con los criterios del email\./);
    assert.doesNotMatch(seen.tlPrompt, /> RESULTADO/);
    assert.match(seen.tlPrompt, /Archivos que escribieron:\s+- `spec\.md`/);

    // DevOps también tiene su tarea en el tablero: se la deja el TL (sabe que es de Cierre)
    assert.match(seen.tlPrompt, /`role:devops` · Cierre/);
    const closeTask = createBoard(root).listRunTasks("f1").find((t) => t.labels.includes("role:devops"));
    assert.ok(closeTask, "hay tarea de devops en el tablero");
    assert.equal(closeTask.status, "done");
    assert.equal(state.closeTasks.devops, closeTask.id);
    assert.match(seen.closePrompt, new RegExp(`## Tu tarea: ${closeTask.id}`));
    assert.equal(state.tasks[closeTask.id], undefined, "la tarea de cierre no la trabaja un dev");
    // Para el panel: la tarea de cierre con su título y estado
    assert.deepEqual({ role: state.closeTaskInfo[closeTask.id].role, status: state.closeTaskInfo[closeTask.id].status, title: state.closeTaskInfo[closeTask.id].title }, { role: "devops", status: "done", title: closeTask.title });

    // Entrega
    assert.ok(state.verify.ok);
    const report = readFileSync(state.report, "utf8");
    assert.match(report, /Tareas integradas: \*\*1 de 1\*\*/);
    assert.match(report, /\*\*pasa\*\*/);
    assert.match(report, /Consultas entre agentes: 1/);

    const types = readFileSync(join(root, ".opensoma/runs/f1/events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l).type);
    for (const t of ["question", "answer", "verify", "report"]) assert.ok(types.includes(t), `falta el evento ${t}`);
  } finally {
    spawnSync("git", ["worktree", "prune"], { cwd: root });
    rmSync(join(dirname(root), `${basename(root)}-opensoma`), { recursive: true, force: true });
    rmSync(root, { recursive: true, force: true });
  }
});
