import { createInterface } from "node:readline";
import { callFlow, explainFailure } from "./call.mjs";
import { checkInput, describeFields, fieldsToJsonSchema } from "./schema.mjs";
import { loadFlows, toolNameFor } from "./store.mjs";

/**
 * Servidor MCP de los flujos de n8n (stdio, un mensaje JSON-RPC por línea): cada flujo configurado en
 * Integraciones es una acción para los agentes, con sus campos como parámetros. Al usarla se controla lo que
 * mandó el agente, se llama al webhook con su clave y se le devuelve la respuesta.
 *
 *   opensoma flujos-mcp --root <carpeta del proyecto>
 */

const PROTOCOL = "2025-06-18";
const MAX_TEXT = 20_000;

/** Acciones (tools de MCP) de los flujos del proyecto. Se lee el archivo cada vez: los cambios valen sin reiniciar. */
export function flowTools(root) {
  return loadFlows(root).map((f) => {
    const returns = f.salida.length ? `\n\nDevuelve:\n${describeFields(f.salida)}` : "";
    return {
      name: toolNameFor(f.id),
      description: `${f.nombre}: ${f.descripcion}${returns}`,
      inputSchema: fieldsToJsonSchema(f.entrada),
    };
  });
}

async function callTool(root, name, args, deps) {
  const flow = loadFlows(root).find((f) => toolNameFor(f.id) === name);
  if (!flow) throw new Error(`No existe la acción ${name}. Las disponibles: ${flowTools(root).map((t) => t.name).join(", ") || "ninguna"}.`);
  const problems = checkInput(flow.entrada, args);
  if (problems.length) throw new Error(`Faltan datos o hay datos con otro formato para "${flow.nombre}": ${problems.join("; ")}. Corregí y volvé a intentar.`);
  const r = await callFlow(root, flow, args, deps);
  if (!r.ok) throw new Error(explainFailure(flow, r));
  const out = r.data !== null ? JSON.stringify(r.data, null, 2) : r.text || "(el flujo respondió sin contenido)";
  return out.length > MAX_TEXT ? `${out.slice(0, MAX_TEXT)}\n… (respuesta recortada: ${out.length} caracteres)` : out;
}

/** Respuesta a un mensaje JSON-RPC (o null si es una notificación). */
export async function handleMessage(root, msg, deps = {}) {
  const reply = (result) => ({ jsonrpc: "2.0", id: msg.id, result });
  if (msg.id === undefined || msg.id === null) return null;
  switch (msg.method) {
    case "initialize":
      return reply({
        protocolVersion: msg.params?.protocolVersion ?? PROTOCOL,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "opensoma-n8n", version: "1" },
        instructions:
          "Flujos de automatización (n8n) del proyecto: cada acción flujo_* dispara un flujo con los datos que le pases y devuelve su respuesta. " +
          "Pueden tener efectos reales (mandar mails, cargar datos, publicar): usalos solo cuando tu tarea lo pide.",
      });
    case "ping":
      return reply({});
    case "tools/list":
      return reply({ tools: flowTools(root) });
    case "tools/call":
      try {
        const text = await callTool(root, msg.params?.name, msg.params?.arguments ?? {}, deps);
        return reply({ content: [{ type: "text", text }] });
      } catch (err) {
        return reply({ content: [{ type: "text", text: err.message }], isError: true });
      }
    default:
      return { jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: `Método no soportado: ${msg.method}` } };
  }
}

/** Corre el servidor por stdio hasta que se cierre la entrada. */
export function serveStdio(root) {
  const rl = createInterface({ input: process.stdin, terminal: false });
  let pending = 0;
  let closed = false;
  const write = (o) => o && process.stdout.write(`${JSON.stringify(o)}\n`);
  rl.on("line", async (line) => {
    const raw = line.trim();
    if (!raw) return;
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      write({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "JSON inválido" } });
      return;
    }
    pending++;
    try {
      for (const m of Array.isArray(msg) ? msg : [msg]) write(await handleMessage(root, m));
    } finally {
      pending--;
      if (closed && !pending) process.exit(0);
    }
  });
  // Se espera a que terminen las llamadas en curso antes de salir
  rl.on("close", () => {
    closed = true;
    if (!pending) process.exit(0);
  });
}
