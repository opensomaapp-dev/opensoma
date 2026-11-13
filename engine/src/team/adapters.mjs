import { existsSync, readFileSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { stringify as toYaml } from "yaml";
import { withOAuthHeader } from "../lib/mcp-oauth.mjs";
import { isLocalModel, localModelName, toolChain } from "./spec.mjs";
import { LIBRARY } from "../lib/library.mjs";
import { templatesForRole } from "../lib/templates.mjs";
import { BOARD_MCP, boardServer } from "../run/board.mjs";
import { GENERIC_TOOL_IDS, catalogTool } from "../tools/catalog.mjs";
import {
  GENERATED_MARK,
  agentName,
  renderRoleInstructions,
  roleDescription,
} from "./render.mjs";

/**
 * Adaptadores: TeamSpec → archivos de cada herramienta.
 *
 * Funciones puras. Devuelven:
 *  - files:  [{ path, content }]  archivos que opensoma genera y controla
 *  - merges: [{ path, apply(json) }]  JSON del usuario donde solo se agrega una clave
 *
 * Formatos verificados (sep-2026):
 *  - Claude Code: .claude/agents/*.md, .claude/skills/<s>/SKILL.md, .mcp.json
 *  - OpenCode:    .opencode/agents/*.md, .opencode/skills/<s>/SKILL.md, opencode.json
 *  La fuente de todo (plantillas, skills, rules) es la biblioteca de opensoma: .opensoma/library
 *  - Cursor:      .cursor/agents/*.md (subagentes), .cursor/skills/<s>/SKILL.md, .cursor/mcp.json
 *  - Kiro:        .kiro/agents/*.json (agente con sus MCP adentro), .kiro/skills/<s>/SKILL.md
 *  - Codex:       .codex/agents/*.md (instrucciones del rol), .agents/skills/<s>/SKILL.md; los MCP van en cada paso
 *  - Modelos locales (Ollama): proveedor "ollama" en opencode.json; Codex y Claude Code los reciben en cada paso
 *
 * Skills y rules: cada rol recibe las globales del proyecto + las que los training packs
 * asignan a su agente base + las propias. Las rules se incluyen en el texto del agente
 * para que no dependa de que el agente se acuerde de leerlas.
 */

/** Servidor MCP del tablero (nativo de opensoma); las herramientas lo arrancan en la carpeta del proyecto. */
const BOARD = () => boardServer();
/** Entrada vieja del tablero de Backlog.md en una config: se saca al regenerar. */
const dropOldBoard = (servers) => {
  if (servers?.backlog && (servers.backlog.command === "backlog" || servers.backlog.command?.[0] === "backlog")) delete servers.backlog;
};

/**
 * @typedef {object} ProjectContext
 * @property {(agent: string) => string|null} baseBody
 * @property {(skill: string) => string|null} skillContent
 * @property {(rule: string) => string|null} ruleContent
 * @property {(agent: string) => ({ pack: string|null, skills: string[], rules: string[] }|null)} binding
 * @property {() => string[]} globalRules
 * @property {() => string[]} [opencodeInstructions]
 * @property {(skill: string) => { rel: string, content: string }[]} [skillFiles]
 */

/**
 * Skills y rules efectivas de un rol.
 * `training-bindings.md` se omite: le pide al agente que resuelva sus bindings solo,
 * y acá ya vienen resueltos.
 *
 * @param {import("./spec.mjs").Role} role
 * @param {ProjectContext} ctx
 * @returns {{ skills: string[], rules: { name: string, content: string, global: boolean }[],
 *            templates: { id: string, name: string, description: string, placeholders: string[], skills: string[], agents: string[] }[],
 *            fromPack: string|null, missing: string[] }}
 */
export function resolveRole(role, ctx) {
  const missing = [];
  const binding = role.inherit && role.base ? ctx.binding(role.base, role.area ?? null) : null;
  const unique = (xs) => [...new Set(xs)];

  // Con el nombre con el que se instala para este equipo (con el pack adelante si choca con la de otro pack)
  const skills = unique([...(binding?.skills ?? []), ...role.skills].map((s) => ctx.skillId?.(s) ?? s)).filter((s) => {
    if (ctx.skillContent(s) !== null) return true;
    missing.push(`no existe la skill ${LIBRARY}/skills/${s}/SKILL.md`);
    return false;
  });

  const skip = "training-bindings.md";
  const globals = new Set(ctx.globalRules().filter((r) => r !== skip));
  const names = unique([...globals, ...(binding?.rules ?? []), ...role.rules]).filter((r) => r !== skip);
  const rules = [];
  for (const name of names) {
    const content = ctx.ruleContent(name);
    if (content === null) missing.push(`no existe la rule ${LIBRARY}/rules/${name}`);
    else rules.push({ name, content, global: globals.has(name) });
  }
  // Plantillas: las del rol, las de su base (pack o la plantilla) y las que usan sus skills
  const all = ctx.templates?.() ?? [];
  for (const t of [...(role.templates ?? []), ...(binding?.templates ?? [])]) {
    if (!all.some((x) => x.id === t)) missing.push(`no existe la plantilla ${LIBRARY}/templates/${t}.md`);
  }
  const templates = templatesForRole(all, { base: role.base, skills, own: role.templates ?? [], fromBinding: binding?.templates ?? [] });
  return { skills, rules, templates, fromPack: binding?.pack ?? null, missing };
}

/**
 * @param {import("./spec.mjs").TeamSpec} team
 * @param {ProjectContext} ctx
 */
export function compileTeam(team, ctx) {
  const files = [];
  const merges = [];
  const warnings = [];
  // Cada rol se genera para su herramienta y para las de respaldo (si la suya se queda sin uso)
  const tools = new Set(team.roles.flatMap((r) => toolChain(team, r)));

  for (const role of team.roles) {
    // Una clave dentro de la dirección (ej. Penpot) la completan Claude Code, Cursor, OpenCode y Copilot (probado);
    // Codex no completa variables en la dirección y en Kiro no está probado: ese rol se quedaría sin la integración
    for (const m of team.mcp.filter((s) => s.url && /\$\{[A-Z0-9_]+\}/i.test(s.url) && role.mcp.includes(s.name))) {
      for (const tool of toolChain(team, role).filter((t) => URL_SECRET_UNSUPPORTED.includes(t))) {
        warnings.push(`roles.${role.id}: ${m.name} lleva la clave en la dirección y ${tool} no la completa: en ${tool} ese rol trabaja sin ${m.name} (usá Claude Code, Cursor, OpenCode o Copilot)`);
      }
    }
    if (role.base && ctx.baseBody(role.base) === null) {
      warnings.push(`roles.${role.id}.base: no existe el agente "${role.base}" del framework (se ignora)`);
    }
    warnings.push(...resolveRole(role, ctx).missing.map((m) => `roles.${role.id}: ${m}`));
  }

  if (tools.has("claude-code")) compileClaudeCode(team, ctx, files, merges);
  if (tools.has("opencode")) compileOpencode(team, ctx, files, merges);
  if (tools.has("cursor")) compileCursor(team, ctx, files, merges);
  if (tools.has("kiro")) compileKiro(team, ctx, files);
  if (tools.has("codex")) compileCodex(team, ctx, files);
  if (tools.has("copilot")) compileCopilot(team, ctx, files);
  // Las del catálogo (Gemini, Droid, Qwen…): instrucciones del rol por archivo, skills estándar y su MCP
  for (const id of GENERIC_TOOL_IDS) if (tools.has(id)) compileGeneric(team, ctx, files, merges, warnings, id);

  // opencode.json de `init` (al preparar el proyecto) deja visibles los agentes del framework (plantillas del flujo manual, que
  // usan todas las skills) y la regla training-bindings para todos. Con un equipo, en OpenCode quedan solo los
  // agentes del equipo (team-*). (Proyectos viejos: las plantillas estaban en .opencode/agents.)
  merges.push({
    path: "opencode.json",
    apply: (doc) => {
      if (!doc || typeof doc !== "object") return undefined;
      const builtIn = new Set(["plan", "build", "general", "explore"]);
      for (const name of Object.keys(doc.agent ?? {})) {
        if (!builtIn.has(name) && !name.startsWith("team-")) doc.agent[name] = { ...doc.agent[name], disable: true };
      }
      if (Array.isArray(doc.instructions)) doc.instructions = doc.instructions.filter((i) => !/training-bindings\.md$/.test(i));
      return doc;
    },
  });

  return { files, merges, warnings };
}

// ─── Herramientas externas (MCP) ────────────────────────────────────────────
// Los secretos van como referencia a variables de entorno, nunca el valor:
// team.yaml `${NOTION_TOKEN}` → Claude `${NOTION_TOKEN}`, OpenCode `{env:NOTION_TOKEN}`, Cursor `${env:NOTION_TOKEN}`.

const envRef = (value, fmt) => value.replace(/\$\{([A-Z0-9_]+)\}/gi, (_, v) => fmt(v));

/**
 * Roles que trabajan (o pueden trabajar como respaldo) con una herramienta.
 * De respaldo van con el modelo automático de esa herramienta: el modelo elegido es de la herramienta principal.
 */
function rolesFor(team, tool) {
  const uses = (r) => toolChain(team, r).includes(tool);
  return team.roles
    .filter(uses)
    .map((r) => (r.tool === tool ? r : { ...r, model: tool === "cursor" || tool === "kiro" ? "auto" : null }));
}

function serversUsedBy(team, tool) {
  const names = new Set(rolesFor(team, tool).flatMap((r) => r.mcp));
  // auth: oauth → Authorization: Bearer ${OPENSOMA_OAUTH_<NOMBRE>} (se completa al lanzar cada agente)
  return team.mcp.filter((m) => names.has(m.name)).map(withOAuthHeader);
}

function mapValues(obj, fn) {
  return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, fn(v)]));
}

function claudeServer(m) {
  if (m.url) return { type: "http", url: m.url, ...(Object.keys(m.headers).length ? { headers: m.headers } : {}) };
  return { type: "stdio", command: m.command, args: m.args, ...(Object.keys(m.env).length ? { env: m.env } : {}) };
}

function opencodeServer(m) {
  const env = (v) => envRef(v, (x) => `{env:${x}}`);
  if (m.url) return { type: "remote", url: env(m.url), enabled: true, ...(Object.keys(m.headers).length ? { headers: mapValues(m.headers, env) } : {}) };
  return {
    type: "local",
    command: [m.command, ...m.args],
    enabled: true,
    ...(Object.keys(m.env).length ? { environment: mapValues(m.env, env) } : {}),
  };
}

/** Herramientas que no completan una ${VARIABLE} dentro de la dirección de un servidor remoto. */
export const URL_SECRET_UNSUPPORTED = ["codex", "kiro"];

/** Misma dirección para Cursor: sin mayúsculas, sin barra final ni parámetros. */
const sameUrl = (u) => String(u).trim().toLowerCase().replace(/[?#].*$/, "").replace(/\/+$/, "");

/**
 * Direcciones de los servidores MCP que traen los plugins instalados en Cursor (~/.cursor/plugins: "Notion Workspace",
 * Linear, Figma…). Cursor junta los servidores remotos por dirección y se queda con el del plugin, que no tiene el
 * acceso de opensoma: el agente ve el servidor "sin autenticar". Probado con Cursor 2026.10.
 * @returns {Set<string>}
 */
export function cursorPluginUrls(home = homedir()) {
  const urls = new Set();
  const walk = (dir, depth) => {
    if (depth > 6) return;
    let entries = [];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = join(dir, e.name);
      if (e.isDirectory() && e.name !== "node_modules") walk(p, depth + 1);
      else if (e.name === "mcp.json") {
        try {
          const doc = JSON.parse(readFileSync(p, "utf8"));
          for (const s of Object.values(doc.mcpServers ?? doc)) if (s && typeof s.url === "string") urls.add(sameUrl(s.url));
        } catch {
          /* no es un mcp.json válido */
        }
      }
    }
  };
  const root = join(home, ".cursor", "plugins");
  if (existsSync(root)) walk(root, 0);
  return urls;
}

let pluginUrlsCache = null;
/** Se vuelve a mirar cada minuto (la persona puede instalar o sacar plugins con opensoma abierto). */
function cachedPluginUrls() {
  // En las pruebas (node --test) no se mira el Cursor real de la PC: el resultado no depende de qué tenga instalado
  if (process.env.NODE_TEST_CONTEXT) return new Set();
  if (!pluginUrlsCache || Date.now() - pluginUrlsCache.at > 60_000) pluginUrlsCache = { at: Date.now(), urls: cursorPluginUrls() };
  return pluginUrlsCache.urls;
}

/**
 * Si un plugin de Cursor ya usa esa dirección, se le agrega un parámetro (`cliente=opensoma`) para que Cursor no la
 * descarte. El servidor lo ignora (probado con Notion: mismas funciones con y sin parámetro).
 */
export function distinctFromCursorPlugins(url, taken = cachedPluginUrls()) {
  if (!taken.has(sameUrl(url)) || /[?&]cliente=opensoma\b/.test(url)) return url;
  return `${url}${url.includes("?") ? "&" : "?"}cliente=opensoma`;
}

export function cursorServer(m, taken) {
  const env = (v) => envRef(v, (x) => `\${env:${x}}`);
  if (m.url) return { url: env(distinctFromCursorPlugins(m.url, taken)), ...(Object.keys(m.headers).length ? { headers: mapValues(m.headers, env) } : {}) };
  return { command: m.command, args: m.args, ...(Object.keys(m.env).length ? { env: mapValues(m.env, env) } : {}) };
}

function frontmatter(data, body) {
  return `---\n${toYaml(data, { lineWidth: 0 }).trimEnd()}\n---\n\n${body}`;
}

function baseOf(ctx, role) {
  return role.base ? ctx.baseBody(role.base) : null;
}

// ─── Claude Code ────────────────────────────────────────────────────────────

function compileClaudeCode(team, ctx, files, merges) {
  const skillsNeeded = new Set();
  for (const role of rolesFor(team, "claude-code")) {
    const { skills, rules, templates } = resolveRole(role, ctx);
    skills.forEach((s) => skillsNeeded.add(s));
    const fm = {
      name: agentName(role),
      description: roleDescription(team, role),
      // Modelo local (Ollama): se le pasa en cada paso, junto con la dirección del servidor
      ...(role.model && !isLocalModel(role.model) ? { model: role.model } : {}),
      ...(role.access === "read-only" ? { disallowedTools: ["Write", "Edit", "NotebookEdit"] } : {}),
      ...(skills.length ? { skills } : {}),
      mcpServers: [BOARD_MCP, ...role.mcp],
    };
    const body = renderRoleInstructions(team, role, {
      baseBody: baseOf(ctx, role),
      skillRef: (s) => `\`${s}\` (skill precargada)`,
      skills,
      // Sin checklist aparte: Claude Code precarga la skill entera (frontmatter skills:)
      templates,
      libraryRel: ctx.libraryRel?.() ?? LIBRARY,
      rules,
    });
    files.push({ path: `.claude/agents/${agentName(role)}.md`, content: frontmatter(fm, body) });
  }

  // Claude Code lee skills de .claude/skills; la fuente de verdad es la biblioteca de opensoma.
  // Se copia la skill entera: muchas traen guías, plantillas o scripts que el SKILL.md referencia.
  for (const s of skillsNeeded) {
    const all = ctx.skillFiles?.(s) ?? [];
    if (!all.length) files.push({ path: `.claude/skills/${s}/SKILL.md`, content: ctx.skillContent(s) });
    for (const f of all) files.push({ path: `.claude/skills/${s}/${f.rel}`, content: f.content });
  }

  merges.push({
    path: ".mcp.json",
    apply: (doc) => {
      const out = doc && typeof doc === "object" ? doc : {};
      out.mcpServers = out.mcpServers && typeof out.mcpServers === "object" ? out.mcpServers : {};
      dropOldBoard(out.mcpServers);
      out.mcpServers[BOARD_MCP] = { type: "stdio", ...BOARD() };
      for (const m of serversUsedBy(team, "claude-code")) out.mcpServers[m.name] = claudeServer(m);
      return out;
    },
  });
}

// ─── OpenCode ───────────────────────────────────────────────────────────────

function compileOpencode(team, ctx, files, merges) {
  const loaded = new Set(ctx.opencodeInstructions?.() ?? []);
  const servers = serversUsedBy(team, "opencode");
  const skillsNeeded = new Set();
  for (const role of rolesFor(team, "opencode")) {
    const { skills, rules, templates } = resolveRole(role, ctx);
    skills.forEach((s) => skillsNeeded.add(s));
    // En OpenCode los MCP son globales: se apagan para los roles que no los tienen asignados
    const denied = servers.filter((m) => !role.mcp.includes(m.name));
    const fm = {
      description: roleDescription(team, role),
      // "all": se puede usar como agente principal (opencode run --agent) o como subagente
      mode: "all",
      ...(role.model ? { model: role.model } : {}),
      ...(denied.length ? { tools: Object.fromEntries(denied.map((m) => [`${m.name}_*`, false])) } : {}),
      permission: {
        // Cada agente ve solo las skills de su rol (aunque otro rol de OpenCode tenga otras)
        skill: skills.length ? { "*": "deny", ...Object.fromEntries(skills.map((s) => [s, "allow"])) } : "deny",
        ...(role.access === "read-only" ? { edit: "deny" } : {}),
      },
    };
    const body = renderRoleInstructions(team, role, {
      baseBody: baseOf(ctx, role),
      skillRef: (s) => `\`${s}\` (usá la herramienta skill)`,
      skills,
      skillChecklist: (s) => ctx.skillContent(s),
      templates,
      libraryRel: ctx.libraryRel?.() ?? LIBRARY,
      // lo que ya está en opencode.json (instructions) OpenCode lo carga solo: no se repite
      rules: rules.filter((r) => !loaded.has(r.name)),
      // Modelo local (contexto chico): las reglas por su archivo; enteras no entran junto con la tarea
      rulesAsPaths: isLocalModel(role.model),
    });
    files.push({ path: `.opencode/agents/${agentName(role)}.md`, content: frontmatter(fm, body) });
  }
  // OpenCode carga skills de .opencode/skills: solo las de sus roles, enteras (guías, plantillas, scripts)
  for (const s of skillsNeeded) {
    const all = ctx.skillFiles?.(s) ?? [];
    if (!all.length) files.push({ path: `.opencode/skills/${s}/SKILL.md`, content: ctx.skillContent(s) });
    for (const f of all) files.push({ path: `.opencode/skills/${s}/${f.rel}`, content: f.content });
  }
  // El tablero (MCP de opensoma) para los agentes de OpenCode
  merges.push({
    path: "opencode.json",
    apply: (doc) => {
      const out = doc && typeof doc === "object" ? doc : { $schema: "https://opencode.ai/config.json" };
      out.mcp = out.mcp && typeof out.mcp === "object" ? out.mcp : {};
      dropOldBoard(out.mcp);
      out.mcp[BOARD_MCP] = { type: "local", command: [BOARD().command, ...BOARD().args], ...(BOARD().env ? { environment: BOARD().env } : {}), enabled: true };
      return out;
    },
  });
  // Ollama (modelos locales): proveedor en opencode.json con los modelos que usa el equipo
  const local = ollamaModels(team);
  if (local.length) {
    merges.push({
      path: "opencode.json",
      apply: (doc) => {
        const out = doc && typeof doc === "object" ? doc : {};
        out.provider = out.provider && typeof out.provider === "object" ? out.provider : {};
        const prev = out.provider.ollama?.models ?? {};
        out.provider.ollama = {
          npm: "@ai-sdk/openai-compatible",
          name: "Ollama (local)",
          // headerTimeout: OpenCode corta a los 5 minutos si el modelo no empezó a responder, y reintenta; un modelo local repartido entre
          // placa y RAM (o sin placa) puede tardar más en leer la tarea y quedaría en un bucle
          options: { baseURL: `${team.ollama?.url ?? "http://localhost:11434"}/v1`, timeout: 30 * 60 * 1000, headerTimeout: 30 * 60 * 1000 },
          models: { ...prev, ...Object.fromEntries(local.map((m) => [m, { name: m }])) },
        };
        return out;
      },
    });
  }
  // Las herramientas externas (MCP) de los roles
  if (servers.length) {
    merges.push({
      path: "opencode.json",
      apply: (doc) => {
        const out = doc && typeof doc === "object" ? doc : {};
        out.mcp = out.mcp && typeof out.mcp === "object" ? out.mcp : {};
        for (const m of servers) out.mcp[m.name] = opencodeServer(m);
        return out;
      },
    });
  }
}

// ─── Cursor ─────────────────────────────────────────────────────────────────

function compileCursor(team, ctx, files, merges) {
  const skillsNeeded = new Set();
  for (const role of rolesFor(team, "cursor")) {
    const { skills, rules, templates } = resolveRole(role, ctx);
    skills.forEach((s) => skillsNeeded.add(s));
    // Subagente de Cursor (.cursor/agents): sirve en el editor (/team-<rol>) y el orquestador
    // le pide al agente de la CLI que lea este archivo como sus instrucciones de rol.
    const fm = {
      name: agentName(role),
      description: roleDescription(team, role),
      // El subagente acepta "inherit" o un modelo concreto; el modo auto se le pasa a la CLI (--model auto)
      model: role.model && role.model !== "auto" ? role.model : "inherit",
      ...(role.access === "read-only" ? { readonly: true } : {}),
    };
    const body = renderRoleInstructions(team, role, {
      baseBody: baseOf(ctx, role),
      skillRef: (s) => `\`${s}\` (skill del proyecto: \`.cursor/skills/${s}/SKILL.md\`)`,
      skills,
      skillChecklist: (s) => ctx.skillContent(s),
      templates,
      libraryRel: ctx.libraryRel?.() ?? LIBRARY,
      rules,
    });
    files.push({ path: `.cursor/agents/${agentName(role)}.md`, content: frontmatter(fm, body) });
  }

  // Cursor carga skills de .cursor/skills (formato estándar SKILL.md): se copia la skill entera
  for (const s of skillsNeeded) {
    const all = ctx.skillFiles?.(s) ?? [];
    if (!all.length) files.push({ path: `.cursor/skills/${s}/SKILL.md`, content: ctx.skillContent(s) });
    for (const f of all) files.push({ path: `.cursor/skills/${s}/${f.rel}`, content: f.content });
  }

  merges.push({
    path: ".cursor/mcp.json",
    apply: (doc) => {
      const out = doc && typeof doc === "object" ? doc : {};
      out.mcpServers = out.mcpServers && typeof out.mcpServers === "object" ? out.mcpServers : {};
      dropOldBoard(out.mcpServers);
      out.mcpServers[BOARD_MCP] = { ...BOARD() };
      for (const m of serversUsedBy(team, "cursor")) out.mcpServers[m.name] = cursorServer(m);
      return out;
    },
  });
}

/** Modelos de Ollama que usa el equipo en OpenCode (los locales de cada rol y el del equipo). */
export function ollamaModels(team) {
  const out = new Set();
  for (const r of team.roles) {
    if (r.tool === "opencode" && isLocalModel(r.model)) out.add(localModelName(r.model));
  }
  if (out.size && team.ollama?.model) out.add(team.ollama.model);
  return [...out];
}

// ─── Codex ──────────────────────────────────────────────────────────────────

function compileCodex(team, ctx, files) {
  const skillsNeeded = new Set();
  for (const role of rolesFor(team, "codex")) {
    const { skills, rules, templates } = resolveRole(role, ctx);
    skills.forEach((s) => skillsNeeded.add(s));
    // Codex no tiene agentes por archivo: el orquestador le pide que lea este como sus instrucciones de rol.
    // Las herramientas (tablero + MCP del rol), el modelo y el modo solo lectura se le pasan en cada paso.
    const body = renderRoleInstructions(team, role, {
      baseBody: baseOf(ctx, role),
      skillRef: (s) => `\`${s}\` (skill del proyecto: \`.agents/skills/${s}/SKILL.md\`)`,
      skills,
      skillChecklist: (s) => ctx.skillContent(s),
      templates,
      libraryRel: ctx.libraryRel?.() ?? LIBRARY,
      rules,
    });
    const fm = { name: agentName(role), description: roleDescription(team, role) };
    files.push({ path: `.codex/agents/${agentName(role)}.md`, content: frontmatter(fm, body) });
  }
  // Codex carga las skills del repo desde .agents/skills (formato estándar SKILL.md)
  for (const s of skillsNeeded) {
    const all = ctx.skillFiles?.(s) ?? [];
    if (!all.length) files.push({ path: `.agents/skills/${s}/SKILL.md`, content: ctx.skillContent(s) });
    for (const f of all) files.push({ path: `.agents/skills/${s}/${f.rel}`, content: f.content });
  }
}

// ─── Herramientas del catálogo (adaptador genérico) ──────────────────────────

/** Dónde quedan las instrucciones de rol para las herramientas del catálogo (el paso le dice que las lea). */
export const GENERIC_AGENTS_DIR = ".agents/opensoma";

/** Un servidor MCP en el formato "mcpServers" que usan casi todas (urlKey: cómo llama cada una a la dirección). */
function genericServer(m, urlKey = "url") {
  const env = (v) => envRef(v, (x) => `\${${x}}`);
  if (m.url) return { [urlKey]: env(m.url), ...(Object.keys(m.headers).length ? { headers: mapValues(m.headers, env) } : {}) };
  return { command: m.command, args: m.args, ...(Object.keys(m.env).length ? { env: mapValues(m.env, env) } : {}) };
}

function compileGeneric(team, ctx, files, merges, warnings, id) {
  const tool = catalogTool(id);
  const skillsNeeded = new Set();
  const seen = new Set(files.map((f) => f.path));
  for (const role of rolesFor(team, id)) {
    const { skills, rules, templates } = resolveRole(role, ctx);
    skills.forEach((s) => skillsNeeded.add(s));
    const path = `${GENERIC_AGENTS_DIR}/${agentName(role)}.md`;
    if (!seen.has(path)) {
      seen.add(path);
      const body = renderRoleInstructions(team, role, {
        baseBody: baseOf(ctx, role),
        skillRef: (s) => `\`${s}\` (skill del proyecto: \`.agents/skills/${s}/SKILL.md\`)`,
        skills,
        skillChecklist: (s) => ctx.skillContent(s),
        templates,
        libraryRel: ctx.libraryRel?.() ?? LIBRARY,
        rules,
      });
      files.push({ path, content: frontmatter({ name: agentName(role), description: roleDescription(team, role) }, body) });
    }
    // Sin MCP no tiene el tablero ni las integraciones: sirve para trabajar tareas, no para planificar ni consultar
    if (!tool.mcp && role.tool === id && (role.mcp.length || role.produces.includes("tasks"))) {
      warnings.push(`roles.${role.id}: ${tool.name} no recibe herramientas MCP (ni el tablero${role.mcp.length ? ` ni ${role.mcp.join(", ")}` : ""}): usala para roles que trabajan tareas`);
    }
  }
  for (const s of skillsNeeded) {
    const all = ctx.skillFiles?.(s) ?? [];
    if (!all.length && !seen.has(`.agents/skills/${s}/SKILL.md`)) files.push({ path: `.agents/skills/${s}/SKILL.md`, content: ctx.skillContent(s) });
    for (const f of all) if (!seen.has(`.agents/skills/${s}/${f.rel}`)) files.push({ path: `.agents/skills/${s}/${f.rel}`, content: f.content });
  }
  // MCP en el archivo del proyecto que lee la herramienta (las que lo reciben por paso lo arma el runner)
  if (tool.mcp?.file) {
    const servers = serversUsedBy(team, id);
    merges.push({
      path: tool.mcp.file,
      apply: (doc) => {
        const out = doc && typeof doc === "object" ? doc : {};
        if (tool.mcp.format === "opencode") {
          // Variantes de OpenCode (Kilo): mismo formato que opencode.json
          out.mcp = out.mcp && typeof out.mcp === "object" ? out.mcp : {};
          out.mcp[BOARD_MCP] = { type: "local", command: [BOARD().command, ...BOARD().args], ...(BOARD().env ? { environment: BOARD().env } : {}), enabled: true };
          for (const m of servers) out.mcp[m.name] = opencodeServer(m);
          return out;
        }
        out.mcpServers = out.mcpServers && typeof out.mcpServers === "object" ? out.mcpServers : {};
        out.mcpServers[BOARD_MCP] = { ...BOARD() };
        for (const m of servers) out.mcpServers[m.name] = genericServer(m, tool.mcp.urlKey);
        return out;
      },
    });
  }
}

// ─── GitHub Copilot ─────────────────────────────────────────────────────────

function compileCopilot(team, ctx, files) {
  const skillsNeeded = new Set();
  for (const role of rolesFor(team, "copilot")) {
    const { skills, rules, templates } = resolveRole(role, ctx);
    skills.forEach((s) => skillsNeeded.add(s));
    // Agente propio de Copilot (.github/agents/<nombre>.agent.md): el orquestador lo usa con --agent. El tablero, las
    // herramientas del rol y el modo solo lectura se le pasan en cada paso.
    const body = renderRoleInstructions(team, role, {
      baseBody: baseOf(ctx, role),
      skillRef: (s) => `\`${s}\` (skill del proyecto: \`.github/skills/${s}/SKILL.md\`)`,
      skills,
      skillChecklist: (s) => ctx.skillContent(s),
      templates,
      libraryRel: ctx.libraryRel?.() ?? LIBRARY,
      rules,
    });
    const fm = { name: agentName(role), description: roleDescription(team, role) };
    files.push({ path: `.github/agents/${agentName(role)}.agent.md`, content: frontmatter(fm, body) });
  }
  // Copilot carga las skills del repo desde .github/skills (formato estándar SKILL.md)
  for (const s of skillsNeeded) {
    const all = ctx.skillFiles?.(s) ?? [];
    if (!all.length) files.push({ path: `.github/skills/${s}/SKILL.md`, content: ctx.skillContent(s) });
    for (const f of all) files.push({ path: `.github/skills/${s}/${f.rel}`, content: f.content });
  }
}

// ─── Kiro ───────────────────────────────────────────────────────────────────

/** Servidor MCP en formato Kiro: los secretos como ${VAR} (el CLI los toma del entorno). */
function kiroServer(m) {
  const env = (v) => envRef(v, (x) => `\${${x}}`);
  if (m.url) return { url: m.url, ...(Object.keys(m.headers).length ? { headers: mapValues(m.headers, env) } : {}) };
  return { command: m.command, args: m.args, ...(Object.keys(m.env).length ? { env: mapValues(m.env, env) } : {}) };
}

function compileKiro(team, ctx, files) {
  const skillsNeeded = new Set();
  for (const role of rolesFor(team, "kiro")) {
    const { skills, rules, templates } = resolveRole(role, ctx);
    skills.forEach((s) => skillsNeeded.add(s));
    const body = renderRoleInstructions(team, role, {
      baseBody: baseOf(ctx, role),
      skillRef: (s) => `\`${s}\` (skill del proyecto: \`.kiro/skills/${s}/SKILL.md\`)`,
      skills,
      skillChecklist: (s) => ctx.skillContent(s),
      templates,
      libraryRel: ctx.libraryRel?.() ?? LIBRARY,
      rules,
    });
    // El tablero y las herramientas del rol van dentro del agente (Kiro los lee de la carpeta donde corre,
    // también en un proyecto que es subcarpeta de un repo). Solo lectura: sin escribir ni ejecutar comandos.
    const mcp = Object.fromEntries([[BOARD_MCP, { ...BOARD() }], ...serversUsedBy(team, "kiro").filter((m) => role.mcp.includes(m.name)).map((m) => [m.name, kiroServer(m)])]);
    const tools = [...(role.access === "write" ? ["read", "write", "shell"] : ["read"]), ...Object.keys(mcp).map((n) => `@${n}`)];
    const agent = {
      name: agentName(role),
      description: roleDescription(team, role),
      prompt: `<!-- ${GENERATED_MARK} -->\n\n${body}`,
      ...(role.model && role.model !== "auto" ? { model: role.model } : {}),
      tools,
      allowedTools: tools,
      mcpServers: mcp,
    };
    files.push({ path: `.kiro/agents/${agentName(role)}.json`, content: `${JSON.stringify(agent, null, 2)}\n` });
  }
  for (const s of skillsNeeded) {
    const all = ctx.skillFiles?.(s) ?? [];
    if (!all.length) files.push({ path: `.kiro/skills/${s}/SKILL.md`, content: ctx.skillContent(s) });
    for (const f of all) files.push({ path: `.kiro/skills/${s}/${f.rel}`, content: f.content });
  }
}

export { GENERATED_MARK };
