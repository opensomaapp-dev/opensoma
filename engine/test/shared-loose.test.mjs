// El consumo de las sesiones que no salieron de un ítem (la planificación que arma el backlog, una suelta): también
// es del proyecto. Antes la pantalla de consumo quedaba en cero aunque la planificación hubiera gastado millones de tokens.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { boardCosts, cleanLoose, createSharedTask, claimSharedTask, reportSharedTask, sharedBoard, spendShared } from "../src/board/shared.mjs";
import { launchedBy, reportLooseRuns } from "../src/run/project-task.mjs";

const git = (cwd, ...args) => {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", windowsHide: true });
  assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
};

function project() {
  const base = mkdtempSync(join(tmpdir(), "opensoma-suelto-"));
  const remote = join(base, "remoto.git");
  git(base, "init", "-q", "--bare", "-b", "main", remote);
  const dir = join(base, "oficina");
  git(base, "clone", "-q", remote, dir);
  git(dir, "config", "user.name", "ana");
  git(dir, "config", "user.email", "ana@empresa.test");
  git(dir, "config", "commit.gpgsign", "false");
  writeFileSync(join(dir, "README.md"), "# App\n");
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "inicio");
  git(dir, "push", "-q", "origin", "HEAD:main");
  return { base, dir };
}
const A = { account: "ana@empresa.test", floor: "PC-A" };
const clean = (base) => rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });

/** Una sesión terminada, como la deja el motor. */
function writeRun(dir, id, { tokens, usd = 0, projectTask = null, by = null }) {
  const run = join(dir, ".opensoma", "runs", id);
  mkdirSync(run, { recursive: true });
  const steps = [{ role: "product-owner", tool: "claude-code", task: null, tokens, costUsd: usd }];
  writeFileSync(join(run, "state.json"), JSON.stringify({ id, status: "done", tokens, costUsd: usd, steps, tasks: {}, projectTask }));
  if (by) writeFileSync(join(run, "launch.json"), JSON.stringify({ args: ["run", "x"], env: { OPENSOMA_RUN_ID: id, OPENSOMA_RUN_BY: JSON.stringify(by) } }));
}

test("lo que gasta una sesión sin ítem suma a su PC, a la herramienta y al total, y no duplica si informa dos veces", () => {
  const { base, dir } = project();
  try {
    createSharedTask(dir, { title: "Backend de turnos", by: A });
    claimSharedTask(dir, "P-1", { by: A, run: "20261124-item" });
    reportSharedTask(dir, "P-1", { by: A, run: "20261124-item", tokens: 1000, toolTokens: { codex: 1000 } });
    spendShared(dir, { by: A, run: "20261124-plan", tokens: 4_000_000, usd: 4.5, toolTokens: { "claude-code": 4_000_000 }, tools: { "claude-code": 4.5 } });
    // La misma sesión informa de nuevo (siguió trabajando): reemplaza lo anterior
    spendShared(dir, { by: A, run: "20261124-plan", tokens: 4_284_668, usd: 4.85, toolTokens: { "claude-code": 4_284_668 }, tools: { "claude-code": 4.85 } });
    const costs = sharedBoard(dir).costs;
    assert.equal(costs.tokens, 4_285_668);
    assert.deepEqual(costs.loose, { usd: 4.85, tokens: 4_284_668, runs: 1 });
    assert.deepEqual(costs.offices.map((o) => [o.floor, o.tokens]), [["PC-A", 4_285_668]]);
    assert.deepEqual(costs.tools.map((t) => [t.tool, t.tokens]), [["claude-code", 4_284_668], ["codex", 1000]]);
    assert.deepEqual(costs.fronts.map((f) => [f.id, f.tokens]), [["P-1", 1000]], "los ítems quedan como estaban");
  } finally {
    clean(base);
  }
});

test("si son muchas sesiones sin ítem, las viejas se juntan sin que baje el total", () => {
  const runs = {};
  for (let i = 0; i < 230; i++) runs[`20261124-${String(i).padStart(4, "0")}`] = { usd: 0.01, floor: i % 2 ? "PC-A" : "PC-B", tokens: 10, toolTokens: { codex: 10 } };
  const loose = cleanLoose({ runs });
  assert.equal(Object.keys(loose.runs).length, 200, "quedan las 200 más nuevas");
  assert.ok(loose.runs["20261124-0229"] && !loose.runs["20261124-0029"], "se juntan las más viejas");
  assert.deepEqual([loose.tokens, loose.usd, loose.rest.tokens], [2300, 2.3, 300]);
  // Se vuelve a sanear (lo lee otra PC) y no cambia
  assert.deepEqual(cleanLoose(JSON.parse(JSON.stringify(loose))), loose);
  const costs = boardCosts({ tasks: [], offices: {}, loose });
  assert.equal(costs.tokens, 2300);
  assert.deepEqual(costs.offices.map((o) => o.tokens), [1150, 1150]);
  assert.deepEqual(costs.tools, [{ tool: "codex", usd: 0, tokens: 2300 }]);
});

test("al terminar una sesión se suben las que no salieron de un ítem y todavía no estaban, una sola vez", () => {
  const { base, dir } = project();
  try {
    createSharedTask(dir, { title: "Algo", by: A });
    writeRun(dir, "20261124-11a1", { tokens: 4_284_668, usd: 4.85 });
    writeRun(dir, "20261124-22b2", { tokens: 500, by: { account: "ana@empresa.test", floor: "PC-A" } });
    writeRun(dir, "20261124-33c3", { tokens: 900, projectTask: { id: "P-1" } });
    writeRun(dir, "20261124-44d4", { tokens: 0 });
    const r = reportLooseRuns(dir);
    assert.deepEqual(r, { runs: ["20261124-11a1", "20261124-22b2"], error: null }, "la del ítem la informa su ítem; la que no gastó, nada");
    const costs = sharedBoard(dir).costs;
    assert.deepEqual(costs.loose, { usd: 4.85, tokens: 4_285_168, runs: 2 });
    // La lanzada antes del cambio no dice quién: queda la PC donde corrió
    assert.deepEqual(costs.offices.map((o) => o.floor).sort(), [launchedBy(dir, "20261124-11a1").floor, "PC-A"].sort());
    assert.equal(reportLooseRuns(dir), null, "lo ya informado no se vuelve a subir");
    writeRun(dir, "20261124-22b2", { tokens: 800, by: { account: "ana@empresa.test", floor: "PC-A" } });
    assert.deepEqual(reportLooseRuns(dir).runs, ["20261124-22b2"], "si siguió gastando, se actualiza");
    assert.equal(sharedBoard(dir).costs.loose.tokens, 4_285_468);
  } finally {
    clean(base);
  }
});

test("en un proyecto que no usa el tablero compartido no se sube nada (ni se crea el tablero en el remoto)", () => {
  const { base, dir } = project();
  try {
    writeRun(dir, "20261124-11a1", { tokens: 1000 });
    assert.equal(reportLooseRuns(dir), null);
    assert.equal(existsSync(join(dir, ".opensoma", "tablero", "gastos-informados.json")), false);
    assert.equal(spawnSync("git", ["ls-remote", "origin", "refs/opensoma/*"], { cwd: dir, encoding: "utf8", windowsHide: true }).stdout.trim(), "");
  } finally {
    clean(base);
  }
});
