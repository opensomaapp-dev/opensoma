import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isAlive, stopRun } from "../src/run/engine.mjs";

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
