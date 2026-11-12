import { loadSecrets } from "../lib/secrets.mjs";
import { isN8nTestUrl, secretVarFor } from "./store.mjs";

/**
 * Llama a un flujo: arma el pedido con los datos (JSON en el cuerpo; en GET, como parámetros de la dirección),
 * agrega la clave (de Claves, cifrada) y devuelve lo que contestó. No valida los datos: eso lo hace quien llama.
 *
 * @param {string} projectRoot
 * @param {import("./store.mjs").Flow} flow
 * @param {Record<string, unknown>} input
 * @returns {Promise<{ ok: boolean, status: number, data: unknown, text: string, ms: number }>}
 */
export async function callFlow(projectRoot, flow, input, { fetchImpl = globalThis.fetch, secrets = null } = {}) {
  const headers = { Accept: "application/json, text/plain;q=0.9, */*;q=0.5" };
  if (flow.auth.tipo !== "ninguna") {
    const name = secretVarFor(flow.id);
    const value = process.env[name] || (secrets ?? loadSecrets(projectRoot))[name];
    if (!value) throw new Error(`Falta la clave del flujo "${flow.nombre}": cargala en Integraciones → n8n (se guarda como ${name}).`);
    if (flow.auth.tipo === "header") headers[flow.auth.header] = value;
    if (flow.auth.tipo === "bearer") headers.Authorization = `Bearer ${value}`;
    if (flow.auth.tipo === "basic") headers.Authorization = `Basic ${Buffer.from(`${flow.auth.usuario}:${value}`).toString("base64")}`;
  }
  const url = new URL(flow.url);
  let body;
  if (flow.metodo === "GET" || flow.metodo === "DELETE") {
    for (const [k, v] of Object.entries(input ?? {})) {
      if (v === undefined || v === null) continue;
      url.searchParams.set(k, typeof v === "object" ? JSON.stringify(v) : String(v));
    }
  } else {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(input ?? {});
  }
  const started = Date.now();
  let res;
  try {
    res = await fetchImpl(url, { method: flow.metodo, headers, body, signal: AbortSignal.timeout((flow.esperaSeg ?? 120) * 1000) });
  } catch (err) {
    const why = err?.name === "TimeoutError" ? `no respondió en ${flow.esperaSeg ?? 120} segundos` : `no se pudo conectar (${err?.cause?.code ?? err?.message ?? err})`;
    throw new Error(`El flujo "${flow.nombre}" ${why}.`);
  }
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  return { ok: res.ok, status: res.status, data, text, ms: Date.now() - started };
}

/** Explicación en castellano de una respuesta con error (para el agente y para el panel). */
export function explainFailure(flow, r) {
  const detail = (typeof r.data === "object" && r.data ? (r.data.message ?? r.data.error ?? r.data.hint) : null) ?? r.text.slice(0, 300);
  if (r.status === 404 && isN8nTestUrl(flow.url)) {
    return `El flujo "${flow.nombre}" no está escuchando: es la dirección de PRUEBA de n8n (/webhook-test/), que solo funciona mientras el flujo está abierto con "Listen for test event". Usá la de producción (/webhook/) con el flujo activo.`;
  }
  if (r.status === 404) return `n8n no encontró el flujo "${flow.nombre}" (HTTP 404): ¿está activo? ¿la dirección y el método (${flow.metodo}) son los del nodo Webhook? ${detail}`;
  if (r.status === 401 || r.status === 403) return `El flujo "${flow.nombre}" rechazó la clave (HTTP ${r.status}). Revisala en Integraciones → n8n. ${detail}`;
  return `El flujo "${flow.nombre}" respondió con error (HTTP ${r.status}). ${detail}`;
}
