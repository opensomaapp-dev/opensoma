import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkFields, checkInput, exampleFromFields, fieldsFromExample, fieldsToJsonSchema } from "../src/flows/schema.mjs";
import { loadFlows, saveFlows, secretVarFor } from "../src/flows/store.mjs";
import { handleMessage } from "../src/flows/mcp-server.mjs";
import { loadTeam } from "../src/team/build.mjs";

const CLIENTE = [
  { nombre: "nombre", tipo: "texto", obligatorio: true, descripcion: "Nombre y apellido", ejemplo: "Ana Pérez" },
  { nombre: "monto", tipo: "numero", ejemplo: 1500 },
  { nombre: "alta", tipo: "fecha" },
  { nombre: "productos", tipo: "lista", de: "grupo", campos: [{ nombre: "sku", tipo: "texto", obligatorio: true }, { nombre: "cantidad", tipo: "numero" }] },
  { nombre: "etiquetas", tipo: "lista", de: "texto" },
];

test("flujos: de campos visuales a JSON Schema y JSON de ejemplo, y al revés", () => {
  const s = fieldsToJsonSchema(CLIENTE);
  assert.deepEqual(s.required, ["nombre"]);
  assert.equal(s.properties.monto.type, "number");
  assert.equal(s.properties.productos.items.properties.sku.type, "string");
  assert.deepEqual(s.properties.productos.items.required, ["sku"]);
  assert.equal(s.properties.etiquetas.items.type, "string");

  const ej = exampleFromFields(CLIENTE);
  assert.deepEqual(ej, { nombre: "Ana Pérez", monto: 1500, alta: "2026-01-31", productos: [{ sku: "texto", cantidad: 0 }], etiquetas: ["texto"] });

  // "Tengo un ejemplo": del JSON salen los mismos campos
  const back = fieldsFromExample({ nombre: "Ana", monto: 10, alta: "2026-05-01", activo: true, productos: [{ sku: "A1", cantidad: 2 }], datos: { ciudad: "Córdoba" }, "con espacio": 1 });
  assert.deepEqual(
    back.map((f) => [f.nombre, f.tipo, f.de ?? null]),
    [["nombre", "texto", null], ["monto", "numero", null], ["alta", "fecha", null], ["activo", "si_no", null], ["productos", "lista", "grupo"], ["datos", "grupo", null], ["con_espacio", "numero", null]],
  );
  assert.deepEqual(checkFields(back), []);
});

test("flujos: se controla lo que manda el agente antes de llamar", () => {
  assert.deepEqual(checkInput(CLIENTE, { nombre: "Ana", productos: [{ sku: "A1", cantidad: 1 }] }), []);
  const p = checkInput(CLIENTE, { monto: "mil", alta: "ayer", productos: [{ cantidad: 1 }] });
  assert.ok(p.includes("falta nombre"));
  assert.ok(p.some((x) => /monto tiene que ser un número/.test(x)));
  assert.ok(p.some((x) => /alta tiene que ser una fecha/.test(x)));
  assert.ok(p.some((x) => /falta productos\[0\]\.sku/.test(x)));
  assert.match(checkFields([{ nombre: "mal nombre", tipo: "texto" }, { nombre: "g", tipo: "grupo", campos: [] }]).join("|"), /sin espacios.*\|.*no tiene campos/);
});

test("flujos: se guardan validados y fuera de git", () => {
  const root = mkdtempSync(join(tmpdir(), "osm-flujos-"));
  try {
    assert.deepEqual(loadFlows(root), []);
    assert.throws(() => saveFlows(root, [{ id: "Mal Id", nombre: "", descripcion: "x", url: "ftp://x" }]), /identificador/);
    const [f] = saveFlows(root, [{ id: "alta-cliente", nombre: "Alta de cliente", descripcion: "Crea el cliente en el CRM", url: "https://n8n.ejemplo.com/webhook/alta", auth: { tipo: "header" }, entrada: CLIENTE }]);
    assert.equal(f.metodo, "POST");
    assert.equal(f.auth.header, "X-API-Key");
    assert.equal(loadFlows(root)[0].entrada.length, 5);
    assert.equal(secretVarFor("alta-cliente"), "FLUJO_ALTA_CLIENTE_CLAVE");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("flujos: el agente los ve como acciones y al usarlas se llama al webhook con su clave", async () => {
  const root = mkdtempSync(join(tmpdir(), "osm-flujos-"));
  const seen = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      seen.push({ method: req.method, url: req.url, key: req.headers["x-api-key"], auth: req.headers.authorization, body });
      if (req.url.startsWith("/webhook-test/")) return res.writeHead(404, { "Content-Type": "application/json" }).end('{"message":"not registered"}');
      if (req.headers["x-api-key"] && req.headers["x-api-key"] !== "clave-ok") return res.writeHead(403).end("prohibido");
      res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ id: 42, estado: "creado" }));
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  process.env.FLUJO_ALTA_CLIENTE_CLAVE = "clave-ok";
  try {
    saveFlows(root, [
      {
        id: "alta-cliente",
        nombre: "Alta de cliente",
        descripcion: "Crea el cliente en el CRM",
        url: `${base}/webhook/alta`,
        auth: { tipo: "header", header: "X-API-Key" },
        entrada: CLIENTE,
        salida: [{ nombre: "id", tipo: "numero", descripcion: "Número de cliente" }],
      },
      { id: "consulta", nombre: "Consulta", descripcion: "Busca un cliente por nombre", url: `${base}/webhook/buscar`, metodo: "GET", entrada: [{ nombre: "q", tipo: "texto", obligatorio: true }] },
      { id: "prueba", nombre: "Prueba", descripcion: "Webhook de prueba de n8n", url: `${base}/webhook-test/x`, entrada: [] },
    ]);
    const call = async (method, params) => (await handleMessage(root, { jsonrpc: "2.0", id: 1, method, params })).result;

    const { tools } = await call("tools/list");
    assert.deepEqual(tools.map((t) => t.name), ["flujo_alta_cliente", "flujo_consulta", "flujo_prueba"]);
    assert.match(tools[0].description, /Devuelve:\n- id \(número\): Número de cliente/);
    assert.deepEqual(tools[0].inputSchema.required, ["nombre"]);

    // Datos incompletos: no se llama, se le explica al agente
    let r = await call("tools/call", { name: "flujo_alta_cliente", arguments: { monto: 5 } });
    assert.equal(r.isError, true);
    assert.match(r.content[0].text, /falta nombre/);
    assert.equal(seen.length, 0);

    r = await call("tools/call", { name: "flujo_alta_cliente", arguments: { nombre: "Ana", monto: 5 } });
    assert.equal(r.isError, undefined);
    assert.deepEqual(JSON.parse(r.content[0].text), { id: 42, estado: "creado" });
    assert.equal(seen[0].key, "clave-ok");
    assert.deepEqual(JSON.parse(seen[0].body), { nombre: "Ana", monto: 5 });

    // GET: los datos van en la dirección
    await call("tools/call", { name: "flujo_consulta", arguments: { q: "Ana Pérez" } });
    assert.equal(seen[1].method, "GET");
    assert.equal(seen[1].url, "/webhook/buscar?q=Ana+P%C3%A9rez");

    // Clave equivocada y dirección de prueba de n8n: errores entendibles
    process.env.FLUJO_ALTA_CLIENTE_CLAVE = "otra";
    r = await call("tools/call", { name: "flujo_alta_cliente", arguments: { nombre: "Ana" } });
    assert.match(r.content[0].text, /rechazó la clave \(HTTP 403\)/);
    r = await call("tools/call", { name: "flujo_prueba", arguments: {} });
    assert.match(r.content[0].text, /dirección de PRUEBA de n8n/);
  } finally {
    delete process.env.FLUJO_ALTA_CLIENTE_CLAVE;
    // Se espera a que cierre del todo (en Windows, cortar con un servidor a medio cerrar rompe el proceso de prueba)
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    rmSync(root, { recursive: true, force: true });
  }
});

test("flujos: en team.yaml es command: opensoma y los agentes reciben el ejecutable real con la carpeta del proyecto", () => {
  const root = mkdtempSync(join(tmpdir(), "osm-flujos-"));
  try {
    writeFileSync(
      join(root, "team.yaml"),
      ["version: 1", "name: prueba", "mcp:", "  n8n:", "    command: opensoma", "    args: [flujos-mcp]", "roles:", "  dev:", "    tool: claude-code", "    base: feature-executor", "    mcp: [n8n]", ""].join("\n"),
    );
    const n8n = loadTeam(root).mcp.find((m) => m.name === "n8n");
    assert.equal(n8n.command, process.execPath);
    assert.match(n8n.args[0], /bin[\\/]opensoma\.mjs$/);
    assert.deepEqual(n8n.args.slice(1), ["flujos-mcp", "--root", root]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
