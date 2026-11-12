import { ollamaUrl } from "../run/runners.mjs";

/**
 * Administrar los modelos de un servidor de Ollama (esta PC u otra del equipo) por su API HTTP:
 * ver los bajados, bajar uno nuevo (cualquiera de ollama.com/library) y borrar los que no se usan.
 * Lo que se baje aparece solo en el selector de modelos de OpenCode, Codex y Claude Code.
 */

/**
 * Sugerencias para empezar (se puede bajar cualquier otro escribiendo su nombre). Todos usan herramientas
 * (los agentes las necesitan: gemma3 o phi4, por ejemplo, no las tienen en Ollama y no sirven).
 * vramGb: memoria aproximada que ocupa el modelo con ~16k de contexto.
 */
export const SUGGESTED_MODELS = [
  { name: "qwen3:8b", vramGb: 6.5, use: "Buen equilibrio: documentar, analizar, escribir archivos" },
  { name: "qwen2.5-coder:7b", vramGb: 6, use: "Orientado a código (Dockerfile, scripts, código simple)" },
  { name: "qwen3:4b", vramGb: 3.5, use: "Liviano: para equipos con poca memoria o sin placa de video" },
  { name: "qwen3:14b", vramGb: 11, use: "Más capaz; si no entra en la memoria de video, usa también la RAM (más lento)" },
  { name: "gpt-oss:20b", vramGb: 14, use: "Muy capaz (MoE): anda aceptable aunque no entre entero en la memoria de video" },
  { name: "qwen3-coder:30b", vramGb: 20, use: "El mejor para código de la lista (MoE): pide mucha memoria entre placa y RAM" },
];

const base = (url) => (url ? String(url).replace(/\/+$/, "") : ollamaUrl());

async function call(url, path, init = {}, timeoutMs = 15_000) {
  let res;
  try {
    res = await fetch(`${base(url)}${path}`, { ...init, signal: init.signal ?? AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    throw new Error(`Ollama no responde en ${base(url)} (${err.cause?.code ?? err.message})`);
  }
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    let msg = body;
    try {
      msg = JSON.parse(body).error ?? body;
    } catch {
      /* texto plano */
    }
    throw new Error(`Ollama respondió ${res.status}: ${String(msg).slice(0, 200)}`);
  }
  return res;
}

/**
 * Modelos bajados en el servidor, con su tamaño y si están cargados ahora (y cuánto en la placa de video).
 * @param {string|null} [url]
 */
export async function listOllamaModels(url = null) {
  const tags = await (await call(url, "/api/tags")).json();
  let loaded = [];
  try {
    loaded = (await (await call(url, "/api/ps")).json()).models ?? [];
  } catch {
    /* versiones viejas sin /api/ps */
  }
  // Qué sabe hacer cada modelo: los agentes necesitan "tools" (usar herramientas)
  const caps = await Promise.all(
    (tags.models ?? []).map(async (m) => {
      try {
        const show = await (await call(url, "/api/show", { method: "POST", body: JSON.stringify({ model: m.name }) })).json();
        return Array.isArray(show.capabilities) ? show.capabilities : null;
      } catch {
        return null;
      }
    }),
  );
  return (tags.models ?? []).map((m, i) => {
    const ps = loaded.find((p) => p.name === m.name);
    return {
      name: m.name,
      sizeBytes: m.size ?? null,
      parameters: m.details?.parameter_size ?? null,
      quantization: m.details?.quantization_level ?? null,
      family: m.details?.family ?? null,
      modifiedAt: m.modified_at ?? null,
      cloud: /[-:]cloud$/.test(m.name),
      // null = no se sabe (Ollama viejo); false = no usa herramientas: no sirve para un agente
      tools: caps[i] ? caps[i].includes("tools") : null,
      // Cargado: qué parte está en la placa de video (100 = todo en GPU, rápido)
      loaded: ps ? { gpuPercent: ps.size ? Math.round(((ps.size_vram ?? 0) / ps.size) * 100) : null, context: ps.context_length ?? null } : null,
    };
  });
}

/**
 * Baja un modelo (ej. "qwen3:8b"). onProgress recibe { status, percent } mientras baja.
 * @param {string|null} url
 * @param {string} name
 * @param {(p: { status: string, percent: number|null }) => void} [onProgress]
 * @param {AbortSignal} [signal]
 */
export async function pullOllamaModel(url, name, onProgress = () => {}, signal) {
  const model = String(name ?? "").trim();
  if (!/^[\w.\-/:]+$/.test(model)) throw new Error(`Nombre de modelo inválido: "${model}" (ej. qwen3:8b)`);
  // Bajar puede tardar mucho (varios GB): sin tope de tiempo, se corta con signal
  const res = await call(url, "/api/pull", { method: "POST", body: JSON.stringify({ model, stream: true }), signal: signal ?? new AbortController().signal });
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  let ok = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    pending += decoder.decode(value, { stream: true });
    const lines = pending.split("\n");
    pending = lines.pop();
    for (const line of lines) {
      if (!line.trim()) continue;
      let ev;
      try {
        ev = JSON.parse(line);
      } catch {
        continue;
      }
      if (ev.error) throw new Error(/not found|does not exist|manifest unknown/i.test(ev.error) ? `No existe el modelo "${model}" en ollama.com/library` : ev.error);
      if (ev.status === "success") ok = true;
      onProgress({ status: ev.status ?? "", percent: ev.total ? Math.round(((ev.completed ?? 0) / ev.total) * 100) : null });
    }
  }
  if (!ok) throw new Error(`La descarga de ${model} se cortó antes de terminar`);
  return { name: model };
}

/** Borra un modelo del servidor (libera disco). */
export async function deleteOllamaModel(url, name) {
  await call(url, "/api/delete", { method: "DELETE", body: JSON.stringify({ model: String(name) }) });
  return { name };
}

/** "5.2 GB" */
export function formatBytes(n) {
  if (!Number.isFinite(n)) return "?";
  const gb = n / 1024 ** 3;
  return gb >= 1 ? `${gb.toFixed(1)} GB` : `${Math.round(n / 1024 ** 2)} MB`;
}
