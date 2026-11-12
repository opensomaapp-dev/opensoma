import { spawnSafe } from "./spawn-safe.mjs";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { detectTools, ollamaStatus, ollamaUrl } from "../run/runners.mjs";
import { LOCAL_MODEL_TOOLS } from "../team/spec.mjs";
import { hasSecret, loadSecrets } from "./secrets.mjs";
import { catalogTool } from "../tools/catalog.mjs";

/**
 * Modelos disponibles en cada herramienta, preguntándole a la herramienta instalada (nada fijo en el código):
 *  - OpenCode:    `opencode models` (todos los proveedores que tengas configurados)
 *  - Claude Code: los alias que su propia ayuda (`claude --help`) documenta para --model (apuntan siempre
 *                 al último modelo de cada familia) + los modelos de la API si hay ANTHROPIC_API_KEY
 *  - Cursor:      `agent models` (o `agent --list-models` en versiones viejas)
 *  - Codex:       `codex debug models` (el catálogo de tu cuenta)
 *  - Ollama:      los modelos bajados en el servidor; también se ofrecen en OpenCode, Codex y Claude Code
 *                 como "ollama/<modelo>" (el agente trabaja con un modelo local)
 * Se guarda en caché un día: preguntarle a la herramienta tarda unos segundos.
 */

const TTL_MS = 24 * 60 * 60 * 1000;
const CACHE = () => join(process.env.OPENSOMA_HOME || join(homedir(), ".opensoma"), "models-cache.json");
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g;

/**
 * @typedef {{ id: string, label: string, group: string }} ToolModel
 * @typedef {{ tool: string, installed: boolean, models: ToolModel[], source: string, note: string|null, at: string }} ToolModels
 */

/**
 * @param {string} tool  una del catálogo (src/tools/catalog.mjs)
 * @param {{ refresh?: boolean, ollamaUrl?: string|null }} [opts]  ollamaUrl: el servidor del equipo (si no, OLLAMA_HOST o esta PC)
 * @returns {Promise<ToolModels & { local?: { ok: boolean, url: string, count: number, detail: string } }>}
 */
export async function listModels(tool, opts = {}) {
  if (tool === "ollama") return { ...(await fromOllama()), tool, at: new Date().toISOString() };
  const res = await agentModels(tool, opts);
  if (!LOCAL_MODEL_TOOLS.includes(tool) || !res.installed) return res;
  // Agentes que pueden trabajar con modelos locales: se suman los del servidor de Ollama (siempre al día).
  // El estado va siempre, para que el selector muestre qué falta aunque Ollama no responda.
  const url = (opts.ollamaUrl?.trim() || ollamaUrl()).replace(/\/+$/, "");
  const st = ollamaStatus(url);
  const local = st.ok
    ? st.models.filter((m) => !/[-:]cloud$/.test(m)).map((m) => ({ id: `ollama/${m}`, label: `${m} (local, gratis)`, group: `Locales · Ollama en ${url}` }))
    : [];
  return {
    ...res,
    models: uniq([...res.models.filter((m) => !m.id.startsWith("ollama/")), ...local]),
    local: { ok: st.ok, url, count: local.length, detail: st.detail },
    ...(tool === "opencode" ? { openrouter: { key: hasSecret("OPENROUTER_API_KEY") } } : {}),
  };
}

async function agentModels(tool, { refresh = false } = {}) {
  const cache = readCache();
  // OpenCode lista los modelos de OpenRouter solo con su clave: si se carga la clave, la lista cambia
  const key = tool === "opencode" && hasSecret("OPENROUTER_API_KEY") ? "opencode+openrouter" : tool;
  const hit = cache[key];
  if (!refresh && hit && Date.now() - Date.parse(hit.at) < TTL_MS && hit.models?.length) return hit;

  const exe = detectTools()[tool] ?? null;
  let result;
  if (!exe) {
    // Cursor: el modo auto existe siempre, aunque la CLI todavía no esté instalada
    const models = tool === "cursor" ? [{ id: "auto", label: "auto (Cursor elige)", group: "Cursor" }] : [];
    result = { tool, installed: false, models, source: "none", note: "La herramienta no está instalada en esta PC." };
  } else if (tool === "opencode") {
    result = await fromOpencode(exe);
  } else if (tool === "claude-code") {
    result = await fromClaude(exe);
  } else if (tool === "cursor") {
    result = await fromCursor(exe);
  } else if (tool === "kiro") {
    result = await fromKiro(exe);
  } else if (tool === "codex") {
    result = await fromCodex(exe);
  } else if (tool === "copilot") {
    // Copilot CLI no lista modelos por comando; con auto elige él (en el plan gratis es la única opción)
    result = { tool, installed: true, models: [{ id: "auto", label: "auto (Copilot elige)", group: "GitHub Copilot" }], source: "copilot", note: null };
  } else if (tool === "kilocode") {
    result = await fromKilo(exe);
  } else if (tool === "mimo") {
    result = await fromMimo(exe);
  } else if (catalogTool(tool)) {
    // Del catálogo: cada una lista sus modelos distinto (o no los lista); con auto usa el suyo y a mano se escribe
    // el nombre que documenta la herramienta (el selector deja escribir uno)
    const t = catalogTool(tool);
    const note = t.headless?.model ? `${t.name} no lista sus modelos por comando: escribí el nombre que documenta (${t.docs}).` : `${t.name} elige el modelo sola.`;
    result = { tool, installed: true, models: [{ id: "auto", label: `auto (${t.name} elige)`, group: t.name }], source: "catalog", note };
  } else {
    result = { tool, installed: false, models: [], source: "none", note: `Herramienta desconocida: ${tool}` };
  }
  result = { ...result, tool, at: new Date().toISOString() };
  if (result.installed && result.models.length) {
    cache[key] = result;
    writeCache(cache);
  }
  return result;
}

async function fromOpencode(exe) {
  const r = await run(exe, ["models"], 90_000);
  const models = uniq(
    r.out
      .split(/\r?\n/)
      .map((l) => l.replace(ANSI, "").trim())
      .filter((l) => /^[\w.-]+\/[\w.:@/-]+$/.test(l))
      .map((id) => ({ id, label: id.slice(id.indexOf("/") + 1), group: id.slice(0, id.indexOf("/")) }))
      .map((m) =>
        m.id.startsWith("openrouter/")
          ? m.id.endsWith(":free")
            ? { ...m, label: `${m.label.replace(/:free$/, "")} (gratis)`, group: "OpenRouter · gratis (con tope diario)" }
            : { ...m, group: "OpenRouter · pago por uso" }
          : m,
      ),
  );
  // Primero los propios de OpenCode, después OpenRouter gratis y al final los de pago por uso
  const rank = (m) => (!m.id.startsWith("openrouter/") ? 0 : m.id.endsWith(":free") ? 1 : 2);
  models.sort((a, b) => rank(a) - rank(b));
  return {
    installed: true,
    models,
    source: "opencode models",
    note: models.length ? null : `OpenCode no devolvió modelos${r.err ? `: ${firstLine(r.err)}` : ""}. Configurá un proveedor con \`opencode auth login\`.`,
  };
}

/**
 * Kilo Code (variante de OpenCode): `kilo models` con el mismo formato proveedor/modelo. Primero el router gratis
 * (kilo-auto/free, el que usa opensoma si no elegís), después los gratis y al final los pagos.
 */
async function fromKilo(exe) {
  const r = await run(exe, ["models"], 90_000);
  const ids = uniq(
    r.out
      .split(/\r?\n/)
      .map((l) => l.replace(ANSI, "").trim())
      .filter((l) => /^[\w.-]+\/[\w.:@/-]+$/.test(l))
      .map((id) => ({ id })),
  ).map((m) => m.id);
  const free = (id) => /:free$|\/free$|-free$/.test(id);
  const group = (id) => (free(id) ? "Kilo · gratis (con límite de uso)" : id.startsWith("kilo/kilo-auto/") ? "Kilo · automático (puede cobrar)" : "Pago por uso");
  const rank = (id) => (id === "kilo/kilo-auto/free" ? 0 : free(id) ? 1 : id.startsWith("kilo/kilo-auto/") ? 2 : 3);
  const models = ids
    .sort((a, b) => rank(a) - rank(b))
    .map((id) => ({ id, label: id === "kilo/kilo-auto/free" ? "kilo-auto/free (elige uno gratis que use herramientas)" : id.replace(/^kilo\//, ""), group: group(id) }));
  return {
    installed: true,
    models,
    source: "kilo models",
    note: models.length ? null : `Kilo no devolvió modelos${r.err ? `: ${firstLine(r.err)}` : ""}. Iniciá sesión con \`kilo auth login\`.`,
  };
}

/** MiMo Code (variante de OpenCode): "mimo models" da "xiaomi/mimo-v2.6-flash — window 1.05M, …" por línea. */
async function fromMimo(exe) {
  const r = await run(exe, ["models"], 90_000);
  const models = parseMimoModels(r.out).map((id) => ({ id, label: id, group: id.split("/")[0] === "xiaomi" ? "Xiaomi MiMo" : id.split("/")[0] }));
  return {
    installed: true,
    models,
    source: "mimo models",
    note: models.length ? null : `MiMo Code no devolvió modelos${r.err ? `: ${firstLine(r.err)}` : ""}. Abrí \`mimo\` y elegí un proveedor.`,
  };
}

/** Los ids de modelo de la salida de "mimo models" (lo que sigue al id —ventana, compactación— no es parte). */
export function parseMimoModels(out) {
  return uniq(
    String(out ?? "")
      .split(/\r?\n/)
      .map((l) => l.replace(ANSI, "").trim().split(/\s/)[0])
      .filter((id) => /^[\w.-]+\/[\w.:@/-]+$/.test(id))
      .map((id) => ({ id })),
  ).map((m) => m.id);
}

/**
 * Alias y ejemplos de --model en la ayuda de Claude Code:
 * "Provide an alias for the latest model (e.g. 'fable', 'opus', or 'sonnet') or a model's full name (e.g. 'claude-fable-5')"
 */
export function parseClaudeHelp(text) {
  const help = String(text).replace(ANSI, "");
  const start = help.search(/--model\b/);
  const block = start === -1 ? "" : help.slice(start, start + 600).split(/\n\s*-{1,2}(?!model)[a-z]/)[0];
  const quoted = [...block.matchAll(/'([a-z][\w.-]*)'/gi)].map((m) => m[1]);
  return { aliases: quoted.filter((q) => !q.startsWith("claude-")), full: quoted.filter((q) => q.startsWith("claude-")) };
}

async function fromClaude(exe) {
  const r = await run(exe, ["--help"], 30_000);
  const { aliases, full: fullExamples } = parseClaudeHelp(r.out);
  const models = aliases.map((a) => ({ id: a, label: `${a} (el último ${a})`, group: "Alias (siempre el más nuevo)" }));

  // Con API key, la lista completa de modelos de la cuenta
  const key = process.env.ANTHROPIC_API_KEY;
  if (key) {
    try {
      const res = await fetch("https://api.anthropic.com/v1/models?limit=100", {
        headers: { "x-api-key": key, "anthropic-version": "2023-06-01" },
        signal: AbortSignal.timeout(15_000),
      });
      if (res.ok) {
        const data = await res.json();
        for (const m of data?.data ?? []) models.push({ id: m.id, label: m.display_name ? `${m.display_name} (${m.id})` : m.id, group: "Modelos de tu cuenta" });
      }
    } catch {
      /* sin red: quedan los alias */
    }
  } else {
    for (const id of fullExamples) models.push({ id, label: id, group: "Versión fija" });
  }
  return {
    installed: true,
    models: uniq(models),
    source: key ? "claude --help + API" : "claude --help",
    note: models.length ? null : "No se pudieron leer los modelos de la ayuda de Claude Code. Podés escribir el nombre a mano.",
  };
}

/** Kiro: `kiro-cli chat --list-models --format json` (con cuánto rinde cada uno en créditos). */
async function fromKiro(exe) {
  const r = await run(exe, ["chat", "--list-models", "--format", "json"], 60_000);
  let models = [];
  try {
    const doc = JSON.parse(r.out.slice(r.out.indexOf("{")));
    models = (doc.models ?? []).map((m) => ({
      id: m.model_id,
      label:
        `${m.model_name}` +
        (typeof m.rate_multiplier === "number" ? ` · ${m.rate_multiplier}× créditos` : "") +
        (/^\[EOL\]/.test(m.description ?? "") ? " (se retira)" : ""),
      group: m.model_id === "auto" ? "Kiro" : "Modelos",
    }));
  } catch {
    /* sin lista: quedan automático y escribir a mano */
  }
  return {
    installed: true,
    models: uniq(models),
    source: "kiro-cli chat --list-models",
    note: models.length ? null : `Kiro no devolvió la lista${r.err ? `: ${firstLine(r.err)}` : ""}. ¿Iniciaste sesión con kiro-cli login?`,
  };
}

/** Catálogo de `codex debug models` → modelos visibles, en el orden que propone Codex. */
export function parseCodexModels(out) {
  try {
    const doc = JSON.parse(String(out).slice(String(out).indexOf("{")));
    return (doc.models ?? [])
      .filter((m) => m.slug && m.visibility !== "hide")
      .sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99))
      .map((m) => ({ id: m.slug, label: m.description ? `${m.display_name ?? m.slug} — ${m.description}` : m.display_name ?? m.slug, group: "Modelos de Codex" }));
  } catch {
    return [];
  }
}

async function fromCodex(exe) {
  const r = await run(exe, ["debug", "models"], 60_000);
  const models = parseCodexModels(r.out);
  return {
    installed: true,
    models,
    source: "codex debug models",
    note: models.length ? null : `Codex no devolvió la lista${r.err ? `: ${firstLine(r.err)}` : ""}. ¿Iniciaste sesión con codex login?`,
  };
}

/** Ollama: los modelos que tiene el servidor (esta PC u otra del equipo). */
async function fromOllama() {
  const st = ollamaStatus();
  if (!st.ok) return { installed: false, models: [], source: `Ollama en ${ollamaUrl()}`, note: st.detail };
  const models = st.models.map((id) => ({
    id,
    label: id,
    group: /[-:]cloud$/.test(id) ? "Modelos cloud de Ollama" : `Modelos locales (gratis) · ${ollamaUrl()}`,
  }));
  return {
    installed: true,
    models,
    source: `Ollama en ${ollamaUrl()}`,
    note: models.length ? null : "Ollama no tiene modelos bajados. Probá: ollama pull qwen3:8b",
  };
}

async function fromCursor(exe) {
  let r = await run(exe, ["models"], 60_000);
  if (!parseCursor(r.out).length) r = await run(exe, ["--list-models"], 60_000);
  const models = [{ id: "auto", label: "auto (Cursor elige)", group: "Cursor" }, ...parseCursor(r.out)];
  return {
    installed: true,
    models: uniq(models),
    source: "agent models",
    note: models.length > 1 ? null : `Cursor no devolvió la lista${r.err ? `: ${firstLine(r.err)}` : ""}. ¿Iniciaste sesión con \`agent login\`?`,
  };
}

/** Líneas tipo "gpt-5 - GPT-5" / "sonnet-4.5  Claude Sonnet 4.5 (current)": primer token = id. */
export function parseCursor(out) {
  const models = [];
  for (const raw of String(out).replace(ANSI, "").split(/\r?\n/)) {
    const line = raw.replace(/^[\s*•>-]+/, "").trim();
    const m = line.match(/^([a-z0-9][\w.:/-]*)(?:\s+[-–:]\s+|\s{2,})(.+)$/i) ?? line.match(/^([a-z0-9][\w.:/-]*)$/i);
    if (!m || /^(available|models?|usage|tip|error)$/i.test(m[1])) continue;
    if (m[1] === "auto") continue;
    models.push({ id: m[1], label: m[2] ? `${m[1]} — ${m[2].replace(/\s*\((current|default)\)\s*$/i, "")}` : m[1], group: "Cursor" });
  }
  return models;
}

function run(exe, args, timeoutMs) {
  return new Promise((resolve) => {
    let out = "";
    let err = "";
    let child;
    try {
      // Con las claves guardadas (ej. OpenRouter): sin ellas la herramienta no lista esos modelos
      child = spawnSafe(exe, args, { windowsHide: true, env: { ...loadSecrets(), ...process.env, NO_COLOR: "1" } });
    } catch (e) {
      resolve({ out: "", err: e.message, code: -1 });
      return;
    }
    const timer = setTimeout(() => child.kill(), timeoutMs);
    child.stdout?.on("data", (d) => (out += d));
    child.stderr?.on("data", (d) => (err += d));
    child.on("error", (e) => {
      clearTimeout(timer);
      resolve({ out, err: err || e.message, code: -1 });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ out, err, code });
    });
    child.stdin?.end();
  });
}

function uniq(models) {
  const seen = new Set();
  return models.filter((m) => (seen.has(m.id) ? false : seen.add(m.id)));
}

function firstLine(s) {
  return String(s).replace(ANSI, "").trim().split(/\r?\n/)[0].slice(0, 160);
}

function readCache() {
  try {
    return existsSync(CACHE()) ? JSON.parse(readFileSync(CACHE(), "utf8")) : {};
  } catch {
    return {};
  }
}

function writeCache(cache) {
  try {
    mkdirSync(dirname(CACHE()), { recursive: true });
    writeFileSync(CACHE(), `${JSON.stringify(cache, null, 2)}\n`);
  } catch {
    /* la caché es opcional */
  }
}
