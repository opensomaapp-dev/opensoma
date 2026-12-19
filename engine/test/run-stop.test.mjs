import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { activeRun, isAlive, listRuns, loadRun, stopRun } from "../src/run/engine.mjs";

test("Detener corta al orquestador y a los agentes que lanzó, y la corrida queda retomable", async () => {
  const root = mkdtempSync(join(tmpdir(), "osm-stop-"));
  const pidFile = join(root, "agente.pid");
  // "Orquestador" que lanza un "agente" hijo y se queda trabajando
  const orchestrator = spawn(
    process.execPath,
    ["-e", `const c=require("child_process").spawn(process.execPath,["-e","setInterval(()=>{},1000)"],{stdio:"ignore"});require("fs").writeFileSync(${JSON.stringify(pidFile)},String(c.pid));setInterval(()=>{},1000);`],
    { stdio: "ignore", detached: process.platform !== "win32" },
  );
  try {
    let agentPid = null;
    for (let i = 0; i < 100 && !agentPid; i++) {
      await new Promise((r) => setTimeout(r, 50));
      try {
        agentPid = Number(readFileSync(pidFile, "utf8"));
      } catch {
        /* todavía no */
      }
    }
    assert.ok(agentPid && isAlive(agentPid), "el agente está trabajando");

    const dir = join(root, ".opensoma/runs/s1");
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, "state.json"),
      JSON.stringify({ id: "s1", projectRoot: root, status: "running", pid: orchestrator.pid, costUsd: 1.5, tasks: { "TASK-1": { id: "TASK-1", status: "running" } } }),
    );

    const state = await stopRun(root, "s1");
    assert.equal(state.status, "stopped");
    assert.match(state.reason, /La detuviste vos/);
    assert.equal(state.tasks["TASK-1"].status, "pending", "la tarea en curso se rehace al retomar");
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(isAlive(orchestrator.pid), false, "el orquestador se cortó");
    assert.equal(isAlive(agentPid), false, "el agente que estaba trabajando también");
    assert.match(readFileSync(join(dir, "events.jsonl"), "utf8"), /"status":"stopped"/);

    await assert.rejects(stopRun(root, "s1"), /no está trabajando/);
  } finally {
    try {
      process.kill(orchestrator.pid);
    } catch {
      /* ya cortado */
    }
    rmSync(root, { recursive: true, force: true });
  }
});

test("El estado de la sesión leído a medio escribir no rompe: se espera y se lee de nuevo", async () => {
  const root = mkdtempSync(join(tmpdir(), "osm-stop-"));
  try {
    const dir = join(root, ".opensoma/runs/s1");
    mkdirSync(dir, { recursive: true });
    const file = join(dir, "state.json");
    const whole = JSON.stringify({ id: "s1", projectRoot: root, status: "running", pid: null, costUsd: 0, tasks: { "TASK-1": { id: "TASK-1", status: "running" } } });
    // Como lo deja un orquestador que está escribiendo: cortado por la mitad
    writeFileSync(file, whole.slice(0, 40));
    // Otro proceso termina de escribirlo enseguida
    const writer = spawn(process.execPath, ["-e", `setTimeout(()=>require("fs").writeFileSync(${JSON.stringify(file)},${JSON.stringify(whole)}),120)`], { stdio: "ignore" });
    assert.equal(loadRun(root, "s1").status, "running");
    await new Promise((r) => writer.once("exit", r));

    // Detener guarda entero y no deja archivos sueltos
    const state = await stopRun(root, "s1");
    assert.equal(state.status, "stopped");
    assert.equal(JSON.parse(readFileSync(file, "utf8")).status, "stopped");
    assert.deepEqual(readdirSync(dir).filter((f) => f.endsWith(".tmp")), []);

    // Cortado para siempre: el mensaje dice qué pasó, no «Unexpected end of JSON input» solo
    writeFileSync(file, whole.slice(0, 40));
    assert.throws(() => loadRun(root, "s1"), /No se pudo leer el estado de la sesión s1/);

    // Y una sesión dañada no deja al proyecto sin lista de sesiones ni sin poder empezar otra
    const other = join(root, ".opensoma/runs/s2");
    mkdirSync(other, { recursive: true });
    writeFileSync(join(other, "state.json"), JSON.stringify({ id: "s2", projectRoot: root, status: "done", createdAt: "2026-01-01T00:00:00.000Z", tasks: {} }));
    assert.deepEqual(listRuns(root).map((r) => r.id), ["s2"]);
    assert.equal(activeRun(root), null);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
