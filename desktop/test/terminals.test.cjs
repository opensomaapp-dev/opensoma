const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createTerminals } = require("../lib/terminals.cjs");

const OPENSOMA = path.resolve(__dirname, "..", "..", "engine");

/** Proyecto con una corrida cuyo paso 2 está en manos de una persona. */
function project(command) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-term-"));
  const step = path.join(root, ".opensoma", "runs", "r-0001", "steps", "002-dev-TASK-1");
  fs.mkdirSync(step, { recursive: true });
  fs.writeFileSync(path.join(step, "handoff.json"), JSON.stringify({ status: "persona", tool: "codex", sessionId: "s", cwd: root, command }));
  return root;
}

/** Abre la terminal y junta la salida hasta que el proceso termina. */
function run(terms, root, step = 2) {
  return new Promise((resolve, reject) => {
    let out = "";
    terms
      .open({ projectRoot: root, runId: "r-0001", step, cols: 200, rows: 10 }, (event, p) => {
        if (event === "data") out += p.data;
        if (event === "exit") resolve({ out, code: p.exitCode });
      })
      .catch(reject);
  });
}

const ARGS = ["con espacio", "a&b", 'say "hola"', "mcp_servers.x={ command = \"C:\\\\x\" }"];
const SHOW = "process.stdout.write(JSON.stringify(process.argv.slice(2)))";

test("terminal de un paso: corre el comando de handoff.json con los argumentos tal cual", { timeout: 30_000 }, async () => {
  const root = project(null);
  const js = path.join(root, "show.js");
  fs.writeFileSync(js, SHOW);
  const step = path.join(root, ".opensoma", "runs", "r-0001", "steps", "002-dev-TASK-1");
  fs.writeFileSync(path.join(step, "handoff.json"), JSON.stringify({ status: "persona", tool: "codex", sessionId: "s", cwd: root, command: { exe: process.execPath, args: [js, ...ARGS] } }));
  const terms = createTerminals({ opensomaRoot: OPENSOMA });
  try {
    const { out, code } = await run(terms, root);
    assert.equal(code, 0);
    assert.ok(out.replace(/\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07]*\x07|\r?\n/g, "").includes(JSON.stringify(ARGS)), out);
  } finally {
    terms.closeAll();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("Windows: un .cmd (bins de npm) pasa por cmd.exe sin romper los argumentos", { skip: process.platform !== "win32", timeout: 30_000 }, async () => {
  const root = project(null);
  const bin = path.join(root, "fake-tool.cmd");
  const js = path.join(root, "show.js");
  fs.writeFileSync(js, SHOW);
  fs.writeFileSync(bin, `@"${process.execPath}" "${js}" %*\r\n`);
  const step = path.join(root, ".opensoma", "runs", "r-0001", "steps", "002-dev-TASK-1");
  fs.writeFileSync(path.join(step, "handoff.json"), JSON.stringify({ status: "persona", tool: "codex", sessionId: "s", cwd: root, command: { exe: bin, args: ARGS } }));
  const terms = createTerminals({ opensomaRoot: OPENSOMA });
  try {
    const { out } = await run(terms, root);
    assert.ok(out.replace(/\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07]*\x07|\r?\n/g, "").includes(JSON.stringify(ARGS)), out);
  } finally {
    terms.closeAll();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("terminal: solo pasos en manos de una persona y dentro de la corrida", async () => {
  const root = project({ exe: process.execPath, args: [] });
  const terms = createTerminals({ opensomaRoot: OPENSOMA });
  try {
    await assert.rejects(terms.open({ projectRoot: root, runId: "../../etc", step: 2 }, () => {}), /Paso inválido/);
    await assert.rejects(terms.open({ projectRoot: root, runId: "r-0001", step: 9 }, () => {}), /No existe el paso 9/);
    const h = path.join(root, ".opensoma", "runs", "r-0001", "steps", "002-dev-TASK-1", "handoff.json");
    fs.writeFileSync(h, JSON.stringify({ status: "devuelto", command: { exe: "x", args: [] } }));
    await assert.rejects(terms.open({ projectRoot: root, runId: "r-0001", step: 2 }, () => {}), /no está en tus manos/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("consola de una herramienta: corre el comando que arma el motor y se vuelve a enganchar si sigue viva", { timeout: 30_000 }, async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-console-"));
  const js = path.join(root, "eco.js");
  // Una "herramienta" que queda abierta esperando lo que escribís (como una consola real)
  fs.writeFileSync(js, "process.stdout.write('lista> ');process.stdin.on('data',d=>process.stdout.write('eco:'+d));");
  const terms = createTerminals({ opensomaRoot: OPENSOMA });
  try {
    let out = "";
    const first = await terms.openCommand({ id: "console:demo:dev", exe: process.execPath, args: [js], cwd: root, cols: 100, rows: 10 }, (ev, p) => {
      if (ev === "data") out += p.data;
    });
    for (let i = 0; i < 50 && !out.includes("lista>"); i++) await new Promise((r) => setTimeout(r, 100));
    terms.input(first.id, "hola\r");
    for (let i = 0; i < 50 && !out.includes("eco:hola"); i++) await new Promise((r) => setTimeout(r, 100));
    assert.match(out, /eco:hola/);
    const again = await terms.openCommand({ id: "console:demo:dev", exe: "no-se-usa", args: [], cwd: root }, () => {});
    assert.equal(again.id, first.id);
    assert.match(again.buffer, /lista>/, "la pestaña vuelve con lo que ya mostró");
  } finally {
    terms.closeAll();
    // Windows libera la carpeta cuando termina de cerrarse la consola
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
  }
});
