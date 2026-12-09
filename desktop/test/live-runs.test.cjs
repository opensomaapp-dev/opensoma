// Las sesiones que siguen trabajando al cerrar opensoma (`lib/live-runs.cjs`): cuáles son y cómo se detienen.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { liveRuns, byProject, stopRuns } = require("../lib/live-runs.cjs");

function project(runs) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "opensoma-vivas-"));
  for (const [id, state] of Object.entries(runs)) {
    fs.mkdirSync(path.join(root, ".opensoma", "runs", id), { recursive: true });
    fs.writeFileSync(path.join(root, ".opensoma", "runs", id, "state.json"), typeof state === "string" ? state : JSON.stringify(state));
  }
  return root;
}

test("siguen trabajando: solo las que están corriendo con su proceso vivo (también la que espera una respuesta)", () => {
  const a = project({
    r1: { status: "running", pid: 111, order: "Armar el backlog\nsegunda línea" },
    r2: { status: "running", pid: 222, order: "Se cortó: el proceso ya no está" },
    r3: { status: "done", pid: 111, order: "Terminada" },
    r4: "{ roto",
    r5: { status: "starting", pid: 333, order: "Arrancando" },
  });
  const b = project({});
  try {
    const isAlive = (pid) => pid === 111 || pid === 333;
    const live = liveRuns([a, b, path.join(a, "no-existe")], isAlive);
    assert.deepEqual(live.map((r) => [r.id, r.pid, r.order]), [
      ["r1", 111, "Armar el backlog"],
      ["r5", 333, "Arrancando"],
    ]);
    assert.deepEqual(byProject(live), [{ name: path.basename(a), n: 2 }]);
    assert.deepEqual(liveRuns([], isAlive), []);
  } finally {
    fs.rmSync(a, { recursive: true, force: true });
    fs.rmSync(b, { recursive: true, force: true });
  }
});

test("detenerlas: en Windows se cierra el árbol entero de cada una (la sesión y las herramientas que lanzó)", { skip: process.platform !== "win32" }, () => {
  const calls = [];
  stopRuns([{ pid: 111 }, { pid: 333 }], (exe, args, opts) => calls.push([exe, args, opts.windowsHide]));
  assert.deepEqual(calls, [
    ["taskkill", ["/F", "/T", "/PID", "111"], true],
    ["taskkill", ["/F", "/T", "/PID", "333"], true],
  ]);
});
