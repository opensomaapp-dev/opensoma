const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { buildPanel, hasNewBuild, isPanelStale, removeBuild, startRoute, unlinkBuildLinks, useNewBuild } = require("../lib/server.cjs");

function fakePanel() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "osm-panel-"));
  const panel = path.join(root, "panel");
  fs.mkdirSync(path.join(panel, "src"), { recursive: true });
  fs.mkdirSync(path.join(panel, ".next"), { recursive: true });
  fs.mkdirSync(path.join(root, "engine", "src"), { recursive: true });
  fs.writeFileSync(path.join(panel, "src", "page.tsx"), "x");
  fs.writeFileSync(path.join(root, "engine", "src", "engine.mjs"), "x");
  return { root, panel };
}
const at = (file, secondsAgo) => {
  const t = new Date(Date.now() - secondsAgo * 1000);
  fs.utimesSync(file, t, t);
};

test("panel desactualizado: el código (panel o motor) es más nuevo que el build", () => {
  const { root, panel } = fakePanel();
  try {
    assert.equal(isPanelStale(panel), true, "sin build (se cortó o nunca se armó): hay que armarlo");
    const id = path.join(panel, ".next", "BUILD_ID");
    fs.writeFileSync(id, "abc");
    at(path.join(panel, "src", "page.tsx"), 100);
    at(path.join(root, "engine", "src", "engine.mjs"), 100);
    at(id, 10);
    assert.equal(isPanelStale(panel), false);
    at(path.join(panel, "src", "page.tsx"), 1);
    assert.equal(isPanelStale(panel), true, "cambió el panel");
    at(path.join(panel, "src", "page.tsx"), 100);
    at(path.join(root, "engine", "src", "engine.mjs"), 1);
    assert.equal(isPanelStale(panel), true, "cambió el motor que importa el panel");
    // La app instalada: el panel viene armado y sin su código. Aunque el motor tenga fecha más nueva, no se rearma
    fs.rmSync(path.join(panel, "src"), { recursive: true, force: true });
    assert.equal(isPanelStale(panel), false, "sin el código del panel no hay de dónde rearmarlo");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("armar en segundo plano: en .next-nuevo (sin tocar el .next en uso), con la caché, y después se pone en uso", async () => {
  const { root, panel } = fakePanel();
  const cli = path.join(panel, "node_modules", "next", "dist", "bin");
  fs.mkdirSync(cli, { recursive: true });
  const log = path.join(root, "logs", "panel.log");
  try {
    fs.writeFileSync(path.join(panel, ".next", "BUILD_ID"), "viejo");
    fs.mkdirSync(path.join(panel, ".next", "cache", "turbopack"), { recursive: true });
    fs.writeFileSync(path.join(panel, ".next", "cache", "turbopack", "x"), "cache");
    // El "next build" falso escribe en la carpeta que le dice SKILLFORGE_DIST y anota si le pidieron saltear los tipos
    fs.writeFileSync(
      path.join(cli, "next"),
      'const p=require("path"),f=require("fs");const d=p.join(process.cwd(),process.env.SKILLFORGE_DIST||".next");f.writeFileSync(p.join(d,"BUILD_ID"),"nuevo:"+process.env.SKILLFORGE_SIN_TIPOS);',
    );
    const ok = await buildPanel({ panelRoot: panel, logFile: log, runAsNode: false });
    assert.deepEqual(ok, { ok: true });
    assert.equal(fs.readFileSync(path.join(panel, ".next", "BUILD_ID"), "utf8"), "viejo", "el panel en uso no se toca");
    assert.equal(fs.readFileSync(path.join(panel, ".next-nuevo", "BUILD_ID"), "utf8"), "nuevo:1", "sin revisión de tipos");
    assert.ok(fs.existsSync(path.join(panel, ".next-nuevo", "cache", "turbopack", "x")), "la caché se movió al armado nuevo");
    assert.equal(hasNewBuild(panel), true);
    assert.equal(isPanelStale(panel), false, "con la versión nueva lista no se vuelve a armar");
    assert.match(fs.readFileSync(log, "utf8"), /panel nuevo listo en \d+ s/);

    assert.equal(useNewBuild(panel), true);
    assert.equal(fs.readFileSync(path.join(panel, ".next", "BUILD_ID"), "utf8"), "nuevo:1");
    assert.equal(fs.existsSync(path.join(panel, ".next-nuevo")), false);
    assert.equal(hasNewBuild(panel), false);
    assert.equal(useNewBuild(panel), false, "sin versión nueva no cambia nada");

    // Si falla, la caché vuelve a su lugar y no queda nada a medias
    fs.writeFileSync(path.join(cli, "next"), "process.exit(3)");
    const bad = await buildPanel({ panelRoot: panel, logFile: log, runAsNode: false });
    assert.equal(bad.ok, false);
    assert.match(bad.error, /terminó con 3/);
    assert.equal(fs.existsSync(path.join(panel, ".next-nuevo")), false);
    assert.ok(fs.existsSync(path.join(panel, ".next", "cache", "turbopack", "x")), "la caché volvió");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("abre en Inicio, salvo que el panel armado sea anterior a esa pantalla (abre en Equipo)", () => {
  const { root, panel } = fakePanel();
  try {
    const manifest = path.join(panel, ".next", "app-path-routes-manifest.json");
    assert.equal(startRoute(panel), "/home", "sin build: next dev");
    fs.writeFileSync(manifest, JSON.stringify({ "/(app)/sessions/page": "/sessions" }));
    assert.equal(startRoute(panel), "/sessions");
    fs.writeFileSync(manifest, JSON.stringify({ "/(app)/sessions/page": "/sessions", "/(app)/home/page": "/home" }));
    assert.equal(startRoute(panel), "/home");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("borrar un armado no vacía los paquetes a los que apuntan sus accesos directos (ni al poner en uso el nuevo)", async () => {
  const { root, panel } = fakePanel();
  try {
    // Un paquete de verdad y un armado con su acceso directo, como los deja Next
    const pkg = path.join(panel, "node_modules", "sharp");
    fs.mkdirSync(pkg, { recursive: true });
    fs.writeFileSync(path.join(pkg, "index.js"), "x");
    const withLink = (dir) => {
      fs.mkdirSync(path.join(dir, "node_modules"), { recursive: true });
      fs.symlinkSync(pkg, path.join(dir, "node_modules", "sharp-0c656fd5"), "junction");
      fs.writeFileSync(path.join(dir, "BUILD_ID"), "x");
    };
    const half = path.join(panel, ".next-nuevo");
    withLink(half);
    assert.equal(unlinkBuildLinks(half), true);
    assert.deepEqual(fs.readdirSync(path.join(half, "node_modules")), [], "el acceso se saca antes que nada");
    assert.equal(fs.existsSync(path.join(pkg, "index.js")), true);
    withLink(half);
    removeBuild(half);
    assert.equal(fs.existsSync(half), false);
    assert.equal(fs.existsSync(path.join(pkg, "index.js")), true, "el paquete sigue entero");

    // Al poner en uso el armado nuevo, el viejo (con sus accesos) se borra y el paquete queda
    withLink(path.join(panel, ".next"));
    withLink(half);
    fs.writeFileSync(path.join(half, "LISTO"), "x");
    assert.equal(useNewBuild(panel), true);
    await new Promise((r) => setTimeout(r, 300));
    assert.deepEqual(fs.readdirSync(panel).filter((n) => n.startsWith(".next-viejo-")), [], "el armado viejo se borró");
    assert.equal(fs.existsSync(path.join(pkg, "index.js")), true);
    assert.equal(fs.existsSync(path.join(panel, ".next", "node_modules", "sharp-0c656fd5", "index.js")), true, "el armado en uso conserva su acceso");
  } finally {
    removeBuild(path.join(panel, ".next"));
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("la app instalada arranca el panel con su server.js, en el puerto y la dirección que le pasa opensoma", async () => {
  const { startPanel, TOKEN_HEADER } = require("../lib/server.cjs");
  const { root, panel } = fakePanel();
  const project = path.join(root, "proyecto");
  fs.mkdirSync(project);
  // El panel «standalone»: sin el `next` de línea de comandos, con un server.js que lee PORT y HOSTNAME
  fs.rmSync(path.join(panel, "src"), { recursive: true, force: true });
  fs.writeFileSync(
    path.join(panel, "server.js"),
    'require("http").createServer((q, s) => s.end(JSON.stringify({ app: "opensoma-panel", projectRoot: process.env.SKILLFORGE_PROJECT_ROOT, host: process.env.HOSTNAME, token: q.headers["x-opensoma-token"] === process.env.OPENSOMA_PANEL_TOKEN, cwd: process.cwd() }))).listen(Number(process.env.PORT), process.env.HOSTNAME);',
  );
  let p;
  try {
    p = await startPanel({ panelRoot: panel, projectRoot: project, logFile: path.join(root, "logs", "panel.log"), runAsNode: false });
    const r = await fetch(`${p.url}/api/project`, { headers: { [TOKEN_HEADER]: p.token } }).then((x) => x.json());
    assert.deepEqual([r.app, r.host, r.token, fs.realpathSync(r.cwd)], ["opensoma-panel", "127.0.0.1", true, fs.realpathSync(panel)]);
    assert.equal(startRoute(panel), "/home", "sin la carpeta .next abre igual en Inicio");
  } finally {
    p?.stop();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
