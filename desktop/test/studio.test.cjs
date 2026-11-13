const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const { MAX_RECENT, forgetRecent, listRecent, touchRecent } = require("../lib/projects.cjs");
const { startPanel } = require("../lib/server.cjs");

const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));

test("recientes: el último abierto va primero, sin repetir, recortado y solo los que existen", () => {
  const base = tmp("studio-rec-");
  const file = path.join(base, "datos", "studio.json");
  try {
    const dirs = Array.from({ length: MAX_RECENT + 2 }, (_, i) => fs.mkdirSync(path.join(base, `p${i}`), { recursive: true }) ?? path.join(base, `p${i}`));
    for (const d of dirs) touchRecent(file, d);
    touchRecent(file, dirs[3]);
    let list = listRecent(file);
    assert.equal(list.length, MAX_RECENT);
    assert.equal(list[0].path, dirs[3]);
    assert.equal(list.filter((r) => r.path === dirs[3]).length, 1);
    assert.equal(list[0].initialized, false);
    fs.mkdirSync(path.join(dirs[3], ".opensoma"));
    fs.writeFileSync(path.join(dirs[3], "team.yaml"), "version: 1\n");
    assert.deepEqual([listRecent(file)[0].initialized, listRecent(file)[0].hasTeam], [true, true]);
    fs.rmSync(dirs[9], { recursive: true });
    assert.ok(!listRecent(file).some((r) => r.path === dirs[9]), "las carpetas borradas no aparecen");
    forgetRecent(file, dirs[3]);
    assert.ok(!listRecent(file).some((r) => r.path === dirs[3]));
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test("recientes: un archivo roto no rompe la app", () => {
  const base = tmp("studio-rec-");
  const file = path.join(base, "studio.json");
  try {
    fs.writeFileSync(file, "{ roto");
    assert.deepEqual(listRecent(file), []);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

const PANEL = path.resolve(__dirname, "..", "..", "panel");
const hasBuild = fs.existsSync(path.join(PANEL, ".next", "BUILD_ID"));

test("el panel arranca para el proyecto pedido en un puerto libre y se cierra", { skip: !hasBuild && "panel sin build", timeout: 150_000 }, async () => {
  const project = tmp("studio-proj-");
  const logs = tmp("studio-log-");
  try {
    const p = await startPanel({ panelRoot: PANEL, projectRoot: project, logFile: path.join(logs, "panel.log"), runAsNode: false });
    const body = await new Promise((resolve, reject) =>
      http.get(`${p.url}/api/project`, { headers: p.token ? { "x-opensoma-token": p.token } : {} }, (res) => {
        let b = "";
        res.on("data", (d) => (b += d));
        res.on("end", () => resolve(JSON.parse(b)));
      }).on("error", reject),
    );
    assert.equal(path.resolve(body.projectRoot).toLowerCase(), path.resolve(project).toLowerCase());
    const exited = new Promise((r) => p.child.on("exit", r));
    p.stop();
    await exited;
  } finally {
    fs.rmSync(project, { recursive: true, force: true });
    fs.rmSync(logs, { recursive: true, force: true });
  }
});

test("primeros pasos: solo la primera vez, sin perder los recientes", () => {
  const { firstTime } = require("../lib/projects.cjs");
  const base = tmp("studio-first-");
  const file = path.join(base, "studio.json");
  try {
    touchRecent(file, base);
    assert.equal(firstTime(file), true);
    assert.equal(firstTime(file), false);
    assert.equal(listRecent(file).length, 1, "los recientes siguen");
    touchRecent(file, base);
    assert.equal(firstTime(file), false, "tocar recientes no borra la marca");
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});
