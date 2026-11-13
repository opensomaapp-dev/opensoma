import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { GENERIC_TOOL_IDS, canRunSteps } from "../tools/catalog.mjs";

/**
 * Preferencias de la persona en esta PC (valen para todos los proyectos): el agente por defecto —la herramienta de
 * IA y el modelo— con el que trabajan el arquitecto y los chats cuando no se elige otro. Lo elige en la pantalla de
 * inicio de opensoma.
 */

/**
 * Herramientas que pueden ser el agente por defecto (las que chatean y diseñan; Ollama es para roles): las seis
 * verificadas y las experimentales del catálogo (las de solo consola no corren sin intervención).
 */
export const DEFAULT_AGENT_TOOLS = ["claude-code", "codex", "cursor", "opencode", "kiro", "copilot", ...GENERIC_TOOL_IDS.filter(canRunSteps)];

// En los tests (node --test) nunca se toca el archivo real de la persona
const home = () =>
  process.env.OPENSOMA_HOME || (process.env.NODE_TEST_CONTEXT ? join(tmpdir(), `opensoma-test-${process.pid}`) : join(homedir(), ".opensoma"));
const FILE = () => join(home(), "preferencias.json");

/** @returns {{ defaultTool: string|null, defaultModel: string|null }} */
export function readPreferences() {
  try {
    const p = JSON.parse(readFileSync(FILE(), "utf8"));
    const tool = DEFAULT_AGENT_TOOLS.includes(p.defaultTool) ? p.defaultTool : null;
    return { defaultTool: tool, defaultModel: tool && typeof p.defaultModel === "string" && p.defaultModel ? p.defaultModel : null };
  } catch {
    return { defaultTool: null, defaultModel: null };
  }
}

/** Idiomas de la interfaz. «sistema» = el de la PC (o el del navegador). */
export const LANGUAGES = ["es", "en", "sistema"];

/** El idioma de la interfaz que eligió la persona (opensoma, el panel y los avisos). Sin elegir: «sistema». */
export function readLanguage() {
  try {
    const p = JSON.parse(readFileSync(FILE(), "utf8"));
    return LANGUAGES.includes(p.idioma) ? p.idioma : "sistema";
  } catch {
    return "sistema";
  }
}

/** Guarda el idioma de la interfaz sin tocar lo demás de las preferencias. */
export function setLanguage(idioma) {
  if (!LANGUAGES.includes(idioma)) throw new Error(`Idioma desconocido: ${idioma}`);
  let doc = {};
  try {
    if (existsSync(FILE())) doc = JSON.parse(readFileSync(FILE(), "utf8"));
  } catch {
    doc = {};
  }
  mkdirSync(dirname(FILE()), { recursive: true });
  const tmp = `${FILE()}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify({ ...doc, idioma }, null, 2));
  renameSync(tmp, FILE());
  return readLanguage();
}

/**
 * Elige el agente por defecto. `tool: null` = sin preferencia (la primera con sesión); `model` vacío = el de la
 * herramienta (o su modo auto).
 */
export function setDefaultAgent(tool, model = null) {
  if (tool !== null && !DEFAULT_AGENT_TOOLS.includes(tool)) throw new Error(`Herramienta desconocida: ${tool}`);
  const m = String(model ?? "").trim() || null;
  if (m && (m.length > 200 || !/^[\w.:/@+-]+$/.test(m))) throw new Error(`Modelo inválido: ${m}`);
  let doc = {};
  try {
    if (existsSync(FILE())) doc = JSON.parse(readFileSync(FILE(), "utf8"));
  } catch {
    doc = {};
  }
  const next = { ...doc, defaultTool: tool, defaultModel: tool ? m : null };
  mkdirSync(dirname(FILE()), { recursive: true });
  const tmp = `${FILE()}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(next, null, 2));
  renameSync(tmp, FILE());
  return readPreferences();
}
