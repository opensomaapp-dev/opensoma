const { test } = require("node:test");
const assert = require("node:assert/strict");
const { queryAgents } = require("../lib/agents.cjs");

test("consultas de agentes: en otro proceso (Electron como Node), sin ventana, con la carpeta de opensoma", async () => {
  let call;
  const execFileImpl = (exe, args, opts, cb) => {
    call = { exe, args, opts };
    cb(null, JSON.stringify({ estado: { cursor: "lista" }, defaultTool: "cursor", defaultModel: "auto" }), "");
  };
  const r = await queryAgents("C:/opensoma", ["estado"], { execFileImpl });
  assert.equal(r.defaultTool, "cursor");
  assert.equal(call.exe, process.execPath);
  assert.match(call.args[0], /agents\.mjs$/);
  assert.deepEqual(call.args.slice(1), ["estado"]);
  assert.equal(call.opts.env.ELECTRON_RUN_AS_NODE, "1");
  assert.equal(call.opts.env.OPENSOMA_ROOT, "C:/opensoma");
  assert.equal(call.opts.windowsHide, true);
});

test("consultas de agentes: lo que trae una clave le llega al proceso por su entrada, no por la línea de comandos", async () => {
  let call;
  let received = null;
  const execFileImpl = (exe, args, opts, cb) => {
    call = { args };
    setImmediate(() => cb(null, JSON.stringify({ ok: true }), ""));
    return { stdin: { end: (text) => (received = text) } };
  };
  const secret = JSON.stringify({ accion: "conectar", datos: { usuario: "ana", clave: "ghp_clave-de-prueba" } });
  await queryAgents("C:/opensoma", ["repositorios", "-"], { execFileImpl, input: secret });
  assert.equal(received, secret);
  assert.ok(!call.args.join(" ").includes("ghp_"), "la clave no está en la línea de comandos");
});

test("consultas de agentes: si falla, el error es el último renglón de lo que dijo", async () => {
  const execFileImpl = (_e, _a, _o, cb) => cb(new Error("exit 1"), "", "trace…\nError: Consulta desconocida: x");
  await assert.rejects(queryAgents("C:/opensoma", ["x"], { execFileImpl }), /Consulta desconocida: x/);
});

test("consultas de agentes: si el proceso se cayó, el error es el motivo y no la versión de Node", async () => {
  const crash = ["node:fs:1282", "  return binding.rmSync(x);", "", "Error: EPERM, Permission denied: C:/tmp/x", "    at rmSync (node:fs:1282:18)", "", "Node.js v24.21.0"].join("\n");
  const execFileImpl = (_e, _a, _o, cb) => cb(new Error("exit 1"), "", crash);
  await assert.rejects(queryAgents("C:/opensoma", ["x"], { execFileImpl }), /^Error: Error: EPERM, Permission denied/);
});

test("consulta recordada: la primera espera; después devuelve lo guardado al instante (también al reabrir) y lo renueva por detrás", async () => {
  const fs = require("node:fs");
  const os = require("node:os");
  const path = require("node:path");
  const { cachedQuery, forgetQuery } = require("../lib/agents.cjs");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "opensoma-cache-"));
  let t = 1000;
  let n = 0;
  const run = () => Promise.resolve(++n);
  const opts = { dir, maxAgeMs: 100, now: () => t };
  try {
    assert.equal(await cachedQuery("estado", run, opts), 1, "la primera vez espera la consulta");
    assert.equal(await cachedQuery("estado", run, opts), 1, "después, lo recordado");
    assert.equal(n, 1);
    t += 500;
    assert.equal(await cachedQuery("estado", run, opts), 1, "vencido: devuelve lo viejo al instante…");
    await new Promise((r) => setImmediate(r));
    assert.equal(n, 2, "…y lo renueva por detrás");
    assert.equal(await cachedQuery("estado", run, opts), 2);
    // opensoma se reabre: sin memoria, sale del disco (sin esperar la consulta)
    delete require.cache[require.resolve("../lib/agents.cjs")];
    const fresh = require("../lib/agents.cjs");
    assert.equal(await fresh.cachedQuery("estado", () => new Promise(() => {}), opts), 2, "del disco, al instante");
    forgetQuery("estado", { dir });
    assert.equal(await cachedQuery("estado", run, opts), 3, "olvidada: espera la consulta nueva");
    // La persona cambió de cuenta en una herramienta: se pide de nuevo aunque lo guardado no venció
    assert.equal(await cachedQuery("estado", run, { ...opts, fresh: true }), 4, "fresh: espera la consulta nueva");
    assert.equal(await cachedQuery("estado", run, opts), 4, "y queda recordada");
    let soltar;
    const lenta = () => new Promise((r) => (soltar = () => r(++n)));
    const [a, b] = [cachedQuery("estado", lenta, { ...opts, fresh: true }), cachedQuery("estado", lenta, { ...opts, fresh: true })];
    soltar();
    assert.deepEqual(await Promise.all([a, b]), [5, 5], "dos pedidos fresh a la vez comparten la consulta");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
