import { test } from "node:test";
import assert from "node:assert/strict";
import { guardConsoles } from "../src/run/console-guard.mjs";

// Sesiones reales: un paso empezó a abrir ventanas de consola sin parar y trabó la PC. El guardián corta el paso
// cuando aparecen más ventanas que el límite (las que ya había no cuentan) y dice qué programas corría.

test("guardián de consolas: corta cuando el paso abre más ventanas que el límite; las de antes no cuentan", async () => {
  const snapshots = [new Set(["o:1", "w:2"]), new Set(["o:1", "w:2", "o:10"]), new Set(["o:1", "w:2", "o:10", "o:11", "o:12", "w:13"])];
  let i = 0;
  const trips = [];
  await new Promise((resolve) => {
    const stop = guardConsoles({
      pid: 99,
      limit: 3,
      intervalMs: 5,
      baseline: new Set(["o:1", "w:2"]),
      list: async () => snapshots[Math.min(i++, snapshots.length - 1)],
      tree: async (pid) => [`mvn.cmd | ${pid}`, "java.exe | -jar surefire.jar"],
      onTrip: (info) => {
        trips.push(info);
        resolve();
      },
    });
    setTimeout(() => (stop(), resolve()), 2000);
  });
  assert.equal(trips.length, 1);
  assert.equal(trips[0].count, 4);
  assert.deepEqual(trips[0].windows, ["o:10", "o:11", "o:12", "w:13"]);
  assert.deepEqual(trips[0].programs, ["mvn.cmd | 99", "java.exe | -jar surefire.jar"]);
});

test("guardián de consolas: con pocas ventanas nuevas no corta nada", async () => {
  let tripped = false;
  const stop = guardConsoles({ pid: 1, limit: 3, intervalMs: 5, baseline: new Set(), list: async () => new Set(["o:5", "o:6"]), tree: async () => [], onTrip: () => (tripped = true) });
  await new Promise((r) => setTimeout(r, 100));
  stop();
  assert.equal(tripped, false);
});
