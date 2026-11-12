import { ApiError } from "@/lib/api/client";
import { getProjectRoot } from "@/lib/fs/packs-fs";
import { listSecrets } from "@opensoma/lib/secrets.mjs";
import { callFlow } from "@opensoma/flows/call.mjs";
import { checkInput } from "@opensoma/flows/schema.mjs";
import { checkFlows, isN8nTestUrl, loadFlows, normalizeFlow, saveFlows, secretVarFor } from "@opensoma/flows/store.mjs";
import { tr } from "@/i18n/text";

/**
 * Flujos de n8n (o cualquier webhook) del proyecto, desde Integraciones: listar, guardar y probar.
 * Lo mismo que usan los agentes en una corrida (src/flujos): .opensoma/flujos.json y la clave de cada uno en Claves.
 */

export type Flow = ReturnType<typeof normalizeFlow>;

export function flowsState() {
  const root = getProjectRoot();
  const flujos = loadFlows(root);
  // Las claves de flujos ya cargadas (también de flujos sin guardar todavía), sin sus valores
  const loaded = new Set(listSecrets(root).map((s: { name: string }) => s.name).filter((n: string) => /^FLUJO_\w+_CLAVE$/.test(n)));
  for (const f of flujos) if (process.env[secretVarFor(f.id)]) loaded.add(secretVarFor(f.id));
  return { flujos, claves: [...loaded] };
}

export function saveFlowsList(flujos: unknown[]) {
  try {
    return saveFlows(getProjectRoot(), flujos);
  } catch (err) {
    throw new ApiError(err instanceof Error ? err.message : String(err), 400);
  }
}

/** Llama al flujo (aunque no esté guardado) con datos de prueba y devuelve lo que contestó. */
export async function testFlow(raw: unknown, datos: unknown) {
  const flow = normalizeFlow(raw);
  const problems = checkFlows([flow]).filter((p) => !/contá para qué sirve|falta el nombre/.test(p));
  if (problems.length) throw new ApiError(problems[0], 400);
  const input = datos && typeof datos === "object" && !Array.isArray(datos) ? (datos as Record<string, unknown>) : {};
  const avisos = checkInput(flow.entrada, input);
  if (isN8nTestUrl(flow.url)) avisos.push(tr("Es la dirección de PRUEBA de n8n: en el editor de n8n tocá «Listen for test event» antes de probar, y para los agentes usá la de producción (/webhook/)."));
  try {
    const r = await callFlow(getProjectRoot(), flow, input);
    return { ...r, text: r.text.slice(0, 20_000), avisos };
  } catch (err) {
    return { ok: false, status: 0, data: null, text: "", ms: 0, error: err instanceof Error ? err.message : String(err), avisos };
  }
}
