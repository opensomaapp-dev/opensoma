import { appendFileSync, copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";
import { TeamSpecError, normalizeTeam, parseTeamYaml, FAILOVER_ORDER } from "../team/spec.mjs";
import { compileTeam } from "../team/adapters.mjs";
import { TEAMS_DIR, TEAM_FILE, buildTeam, defaultTeamName, ensureGitignore, installTeam, listPackTeams, listTeams } from "../team/build.mjs";
import { planTeam } from "../run/engine.mjs";
import { runStep as defaultRunStep } from "../run/runners.mjs";
import { toolsOverview as defaultToolsOverview } from "../run/doctor.mjs";
import { detectAuthFailure, detectUsageLimit } from "../run/limits.mjs";
import { libraryDir } from "../lib/library.mjs";
import { isInternalActivity } from "../run/activity-filter.mjs";
import { attachmentsPrompt, claimAttachments, imagePaths } from "../run/attachments.mjs";
import { readPreferences } from "../lib/preferences.mjs";
import { getAccessToken, oauthEnvVar } from "../lib/mcp-oauth.mjs";
import { projectContextLines, projectIntegrations } from "./context.mjs";
import { rehearseProposal } from "./rehearse.mjs";
import { exportProposalAsPack } from "./export-pack.mjs";
import { installedPacks, packLibraryDir } from "../lib/pack-library.mjs";
import { panelPacksDir } from "../lib/pack.mjs";

/**
 * Arquitecto de equipos: a partir de la descripción de una empresa y del proceso a automatizar, un agente (en una
 * de las herramientas de IA de la persona) propone el equipo completo —team.yaml, skills, reglas y una explicación—
 * en una carpeta aparte. opensoma valida la propuesta y le devuelve los problemas para que los corrija. La persona
 * la revisa, pide cambios con sus palabras y, cuando le sirve, la instala en el proyecto.
 *
 * El conocimiento del arquitecto está en instructions.md (contenido, no lógica del motor: opensoma sigue sin saber
 * nada del negocio de nadie).
 */

const HERE = dirname(fileURLToPath(import.meta.url));
const ID = /^[a-z0-9][a-z0-9-]{2,60}$/;
const NAME = /^[a-z0-9][a-z0-9._-]*$/i;
const MAX_FIXES = 2;
const STEP_TIMEOUT_MS = 30 * 60_000;
const STEP_IDLE_MS = 20 * 60_000;

export const proposalsDir = (projectRoot) => join(projectRoot, ".opensoma", "propuestas");
export const proposalDir = (projectRoot, id) => {
  if (!ID.test(String(id))) throw new Error(`Propuesta inválida: ${id}`);
  return join(proposalsDir(projectRoot), id);
};

const readJson = (p) => {
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return null;
  }
};
const readText = (p) => (existsSync(p) ? readFileSync(p, "utf8") : null);

/** Nuevo id de propuesta: fecha + 4 letras. */
export function newProposalId(now = new Date()) {
  const d = now.toISOString().slice(0, 10).replace(/-/g, "");
  return `${d}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Crea la propuesta con lo que contó la persona (sin correr nada todavía).
 * @param {string} projectRoot
 * @param {{ company: string, process: string, context?: string, tool?: string|null, model?: string|null, adjuntos?: string[] }} input
 *   adjuntos: ids de archivos ya subidos (ejemplos del proceso, planillas, documentos) que el arquitecto lee
 */
export function createProposal(projectRoot, input, id = newProposalId()) {
  const company = String(input.company ?? "").trim();
  const process = String(input.process ?? "").trim();
  if (company.length < 10) throw new Error("Contá un poco más de la empresa (qué hace, para quién)");
  if (process.length < 10) throw new Error("Contá un poco más del proceso que querés automatizar");
  const model = String(input.model ?? "").trim() || null;
  if (model && (model.length > 200 || !/^[\w.:/@+-]+$/.test(model))) throw new Error(`Modelo inválido: ${model}`);
  const adjuntos = claimAttachments(projectRoot, input.adjuntos ?? []);
  const dir = proposalDir(projectRoot, id);
  mkdirSync(dir, { recursive: true });
  const now = new Date().toISOString();
  writeFileSync(
    join(dir, "estado.json"),
    JSON.stringify(
      {
        id,
        status: "pendiente",
        createdAt: now,
        updatedAt: now,
        input: { company, process, context: String(input.context ?? "").trim(), tool: input.tool ?? null, model, ...(adjuntos.length ? { adjuntos } : {}) },
        history: [{ kind: "pedido", at: now, text: process }],
        pendingChange: null,
        tool: null,
        problems: [],
        warnings: [],
        error: null,
      },
      null,
      2,
    ),
  );
  return id;
}

/** Estado de una propuesta (null si no existe). */
export function readProposal(projectRoot, id) {
  return readJson(join(proposalDir(projectRoot, id), "estado.json"));
}

function saveState(projectRoot, id, patch) {
  const p = join(proposalDir(projectRoot, id), "estado.json");
  const next = { ...(readJson(p) ?? {}), ...patch, updatedAt: new Date().toISOString() };
  writeFileSync(p, JSON.stringify(next, null, 2));
  return next;
}

/** Pide cambios sobre una propuesta lista: quedan pendientes hasta que corra el arquitecto. */
export function requestProposalChanges(projectRoot, id, text, adjuntoIds = []) {
  const t = String(text ?? "").trim();
  if (t.length < 5) throw new Error("Escribí qué querés cambiar");
  const s = readProposal(projectRoot, id);
  if (!s) throw new Error(`No existe la propuesta ${id}`);
  if (s.status === "trabajando") throw new Error("El arquitecto todavía está trabajando en esta propuesta");
  if (s.status === "instalada") throw new Error("Esta propuesta ya se instaló: armá una nueva o cambiá el equipo desde el editor");
  const at = new Date().toISOString();
  const adjuntos = claimAttachments(projectRoot, adjuntoIds);
  return saveState(projectRoot, id, {
    status: "pendiente",
    pendingChange: t,
    history: [...(s.history ?? []), { kind: "cambios", at, text: t, ...(adjuntos.length ? { adjuntos } : {}) }],
  });
}

/** Propuestas del proyecto, la más nueva primero. */
export function listProposals(projectRoot) {
  const root = proposalsDir(projectRoot);
  if (!existsSync(root)) return [];
  return readdirSync(root)
    .filter((d) => ID.test(d))
    .map((d) => readJson(join(root, d, "estado.json")))
    .filter(Boolean)
    .map((s) => ({ id: s.id, status: s.status, createdAt: s.createdAt, updatedAt: s.updatedAt, company: s.input?.company ?? "", tool: s.tool, costUsd: s.costUsd ?? 0 }))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

/**
 * Skills y reglas que ya tiene el proyecto (el arquitecto las reutiliza en vez de duplicarlas): las sueltas de la
 * biblioteca y las de cada pack instalado (con `pack`).
 */
export function libraryCatalog(projectRoot) {
  const lib = libraryDir(projectRoot);
  const skills = [];
  const seen = new Set();
  const addFrom = (skillsDir, pack) => {
    if (!existsSync(skillsDir)) return;
    for (const name of readdirSync(skillsDir)) {
      if (seen.has(name)) continue;
      const md = readText(join(skillsDir, name, "SKILL.md"));
      if (md === null) continue;
      seen.add(name);
      const desc = md.match(/^description:\s*(.+)$/m)?.[1]?.trim() ?? "";
      skills.push({ name, description: desc.replace(/^["']|["']$/g, ""), ...(pack ? { pack } : {}) });
    }
  };
  addFrom(join(lib, "skills"), null);
  for (const p of installedPacks(projectRoot)) addFrom(join(packLibraryDir(projectRoot, p), "skills"), p);
  const rulesDir = join(lib, "rules");
  const rules = existsSync(rulesDir) ? readdirSync(rulesDir).filter((f) => f.endsWith(".md")) : [];
  return { skills: skills.sort((a, b) => a.name.localeCompare(b.name)), rules: rules.sort() };
}

/**
 * Equipos de la propuesta, como rutas relativas a su carpeta: `equipos/*.yaml` si el arquitecto propuso uno o varios
 * así (un programa con varias áreas: IA, integración, QA…), o `team.yaml` como siempre.
 * @param {string} dir  carpeta de la propuesta
 * @returns {string[]}
 */
export function proposalTeamFiles(dir) {
  const multi = join(dir, "equipos");
  if (existsSync(multi)) {
    const files = readdirSync(multi).filter((f) => /\.ya?ml$/i.test(f)).sort();
    if (files.length) return files.map((f) => `equipos/${f}`);
  }
  return existsSync(join(dir, TEAM_FILE)) ? [TEAM_FILE] : [];
}

/**
 * Revisa una propuesta: que cada equipo sea válido y su flujo tenga sentido, que existan las skills y reglas que
 * usa (creadas en la propuesta o ya en el proyecto), que no pise las del proyecto y que esté la explicación.
 * Problemas = hay que corregir; avisos = la persona lo tiene que saber.
 * @returns {{ problems: string[], warnings: string[], team: object|null, teams: { file: string, team: object|null }[] }}
 */
export function validateProposal(projectRoot, id, { tools = null } = {}) {
  const dir = proposalDir(projectRoot, id);
  const problems = [];
  const warnings = [];
  const files = proposalTeamFiles(dir);
  if (!files.length) return { problems: ["falta team.yaml (o equipos/<nombre>.yaml si son varios equipos)"], warnings, team: null, teams: [] };
  const integrations = projectIntegrations(projectRoot);
  const existing = new Set(listTeams(projectRoot).map((t) => t.name));
  const teams = [];
  for (const file of files) {
    const team = checkTeam(projectRoot, dir, file, readText(join(dir, file)), { tools, problems, warnings });
    teams.push({ file, team });
    if (!team) continue;
    // Una integración que el proyecto todavía no usa hay que conectarla antes (iniciar sesión, cargar la clave)
    for (const m of team.mcp) {
      if (!(m.name in integrations)) warnings.push(`${team.name} usa la integración "${m.name}", que el proyecto todavía no tiene conectada: conectala antes de usar el equipo`);
    }
    if (existing.has(team.name)) warnings.push(`Ya hay un equipo "${team.name}" en el proyecto: este se va a instalar con otro nombre (${team.name}-2)`);
  }
  checkNewLibrary(projectRoot, dir, problems);
  const names = teams.map((t) => t.team?.name).filter(Boolean);
  for (const n of new Set(names)) if (names.filter((x) => x === n).length > 1) problems.push(`hay dos equipos con el nombre "${n}": cada equipo necesita un name distinto`);
  if (!readText(join(dir, "PROPUESTA.md"))?.trim()) problems.push("falta PROPUESTA.md (la explicación para la persona)");
  return { problems, warnings, team: teams[0]?.team ?? null, teams };
}

/** Revisa un equipo de la propuesta; los problemas llevan el archivo adelante si hay varios. */
function checkTeam(projectRoot, dir, file, yamlText, { tools, problems: into, warnings }) {
  const many = file !== TEAM_FILE;
  const problems = [];
  let team = null;
  try {
    team = parseTeamYaml(yamlText ?? "");
  } catch (err) {
    if (err instanceof TeamSpecError) problems.push(...err.problems.map((p) => `${file}: ${p}`));
    else problems.push(`${file}: ${err.message}`);
  }
  if (team) {
    try {
      const plan = planTeam(team);
      const consumers = team.roles.filter((r) => r.consumes.includes("tasks"));
      if (consumers.length && !plan.taskProducer) problems.push("hay roles con consumes: [tasks] pero ningún rol de planificación (stage: plan) con produces: [tasks]");
      if (plan.taskProducer && !plan.taskRoles.length) problems.push(`${plan.taskProducer} produce tareas pero ningún rol por tarea las recibe (consumes: [tasks])`);
      // Dentro de una tarea el flujo es una fila desde el rol que la recibe: sin ramas y sin pasar por otro que
      // también recibe tareas (ese es una alternativa: cada tarea va a uno solo y el otro nunca la vería)
      const next = (id) => team.flow.filter((e) => e.from === id && !e.when && plan.pipeline.has(e.to)).map((e) => e.to);
      for (const id of plan.pipeline) {
        const out = next(id);
        if (out.length > 1) problems.push(`flujo: dentro de una tarea los roles van en fila, pero ${id} sigue a la vez con ${out.join(" y ")}; ponelos uno detrás del otro`);
      }
      if (plan.taskRoles.length > 1) {
        warnings.push(
          `Cada tarea la hace uno solo de estos roles: ${plan.taskRoles.join(", ")} (son alternativas). ` +
            "Si querés que todos trabajen cada tarea, pedile al arquitecto que los ponga uno detrás del otro.",
        );
      }
      for (const a of plan.taskRoles) {
        const seen = new Set();
        const stack = next(a);
        while (stack.length) {
          const id = stack.pop();
          if (seen.has(id)) continue;
          seen.add(id);
          if (plan.taskRoles.includes(id)) {
            problems.push(`${id} recibe tareas (consumes: [tasks]) pero viene después de ${a} en el flujo: cada tarea va a un solo rol, así que ${id} nunca la vería; sacale consumes: [tasks] (llega por el flujo)`);
          }
          stack.push(...next(id));
        }
      }
    } catch (err) {
      problems.push(`flujo: ${err.message}`);
    }
    const lib = libraryCatalog(projectRoot);
    const libSkills = new Set(lib.skills.map((s) => s.name));
    const libRules = new Set(lib.rules);
    for (const r of team.roles) {
      if (r.base) problems.push(`roles.${r.id}: no uses base (escribí sus instrucciones en prompt)`);
      if (!r.prompt?.trim()) problems.push(`roles.${r.id}: faltan sus instrucciones (prompt)`);
      for (const s of r.skills) {
        if (!existsSync(join(dir, "skills", s, "SKILL.md")) && !libSkills.has(s)) problems.push(`roles.${r.id}: usa la skill "${s}", que no existe (creala en skills/${s}/SKILL.md)`);
      }
      for (const rule of r.rules) {
        if (!existsSync(join(dir, "rules", rule)) && !libRules.has(rule)) problems.push(`roles.${r.id}: usa la regla "${rule}", que no existe (creala en rules/${rule})`);
      }
      if (tools) {
        const t = tools.find((x) => x.id === (r.tool === "ollama" ? "opencode" : r.tool));
        if (!t || t.status === "no-instalada") warnings.push(`${r.id} usa ${r.tool}, que no está instalada en esta PC`);
        else if (t.status === "sin-sesion") warnings.push(`${r.id} usa ${r.tool}, que no tiene la sesión iniciada (${t.login ?? "iniciá sesión"})`);
      }
    }
  }
  into.push(...problems.map((p) => (many && !p.startsWith(`${file}:`) ? `${file}: ${p}` : p)));
  return team;
}

/** Lo nuevo de la propuesta (skills y reglas) no puede pisar lo que ya tiene el proyecto. */
function checkNewLibrary(projectRoot, dir, problems) {
  const lib = libraryCatalog(projectRoot);
  const libSkills = new Set(lib.skills.filter((s) => !s.pack).map((s) => s.name));
  const libRules = new Set(lib.rules);
  // Las de los packs también: con el mismo nombre, un equipo sin packs propios recibiría la del pack
  const packOf = new Map(lib.skills.filter((s) => s.pack).map((s) => [s.name, s.pack]));
  for (const s of listNames(join(dir, "skills"), true)) {
    if (!NAME.test(s)) problems.push(`skills/${s}: el nombre debe ser minúsculas, números y guiones`);
    else if (libSkills.has(s)) problems.push(`skills/${s}: ya existe en el proyecto; usala por su nombre sin crearla, o elegí otro nombre`);
    else if (packOf.has(s)) problems.push(`skills/${s}: ya hay una skill con ese nombre en el pack ${packOf.get(s)}; usala por su nombre si sirve, o elegí otro nombre`);
    else if (!existsSync(join(dir, "skills", s, "SKILL.md"))) problems.push(`skills/${s}: falta SKILL.md`);
  }
  for (const f of listNames(join(dir, "rules"), false)) {
    if (!f.endsWith(".md") || !NAME.test(f)) problems.push(`rules/${f}: debe ser un archivo .md con nombre en minúsculas y guiones`);
    else if (libRules.has(f)) problems.push(`rules/${f}: ya existe en el proyecto; usala por su nombre sin crearla, o elegí otro nombre`);
  }
}

function listNames(dir, dirs) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((n) => statSync(join(dir, n)).isDirectory() === dirs);
}

/** Herramientas con las que puede trabajar el arquitecto: con sesión, en el orden de respaldo de opensoma. */
function architectTools(overview, preferred) {
  const ready = overview.filter((t) => t.status === "lista").map((t) => t.id);
  const order = FAILOVER_ORDER.filter((t) => ready.includes(t));
  // El agente por defecto puede ser una experimental del catálogo (no está en el orden de respaldo): va primera igual
  return preferred && ready.includes(preferred) ? [preferred, ...order.filter((t) => t !== preferred)] : order;
}

/**
 * Integraciones del proyecto ya normalizadas para el paso del arquitecto (las que no se pueden leer se omiten).
 * @returns {object[]}
 */
function architectServers(integrations) {
  try {
    return normalizeTeam({ version: 1, name: "integraciones", mcp: integrations, roles: { x: { tool: "claude-code", mcp: Object.keys(integrations) } } }).mcp;
  } catch {
    return [];
  }
}

/** Archivos del agente arquitecto para la herramienta elegida (los genera opensoma como a cualquier rol). */
function writeArchitectAgent(dir, tool) {
  const instructions = readFileSync(join(HERE, "instructions.md"), "utf8");
  const team = normalizeTeam({
    version: 1,
    name: "opensoma-arquitecto",
    failover: "off",
    roles: { arquitecto: { tool, description: "Diseña equipos de agentes de opensoma", access: "write", prompt: instructions } },
  });
  const none = () => null;
  const ctx = {
    baseBody: none,
    skillContent: none,
    skillFiles: () => [],
    ruleContent: none,
    binding: none,
    packAreas: () => [],
    globalRules: () => [],
    templates: () => [],
    libraryRel: () => ".opensoma/library",
    opencodeInstructions: () => [],
  };
  for (const f of compileTeam(team, ctx).files) {
    const p = join(dir, f.path);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, f.content);
  }
}

/** Todo lo que adjuntó la persona: al pedir el equipo y en cada pedido de cambios. */
const allAttachments = (state) => [...(state.input.adjuntos ?? []), ...(state.history ?? []).flatMap((h) => h.adjuntos ?? [])];

function architectPrompt({ projectRoot, state, tools, catalog, problems, change, isGit, integrations = {}, connected = [], context = [] }) {
  const current = readText(join(projectRoot, TEAM_FILE));
  const L = [];
  L.push("# Tu tarea", "");
  if (problems?.length) {
    L.push("opensoma revisó tu propuesta y encontró problemas. Corregilos en los archivos de esta carpeta (no empieces de cero):", "");
    for (const p of problems) L.push(`- ${p}`);
  } else if (change) {
    L.push("La persona revisó tu propuesta (los archivos de esta carpeta) y pide estos cambios:", "", `> ${change.replace(/\n/g, "\n> ")}`, "");
    L.push("Modificá team.yaml, skills, reglas y PROPUESTA.md según lo que pide.");
  } else {
    L.push(
      "Diseñá el equipo de agentes para esta empresa y este proceso (o los equipos, si el trabajo tiene áreas distintas). " +
        "Dejá en esta carpeta team.yaml (o equipos/<nombre>.yaml si son varios), las skills y reglas nuevas, y PROPUESTA.md.",
    );
  }
  L.push("", "## La empresa", "", state.input.company, "", "## El proceso a automatizar", "", state.input.process);
  if (state.input.context) L.push("", "## Más contexto", "", state.input.context);
  const changes = (state.history ?? []).filter((h) => h.kind === "cambios");
  if (changes.length && !change) {
    L.push("", "## Cambios que ya pidió la persona (respetalos)", "");
    for (const h of changes) L.push(`- ${h.text}`);
  }
  const files = allAttachments(state);
  if (files.length) L.push(attachmentsPrompt(projectRoot, files).replace("### Archivos que adjuntó la persona", "## Archivos que adjuntó la persona (ejemplos y material del proceso)"));
  L.push("", "## Herramientas de IA de esta PC", "");
  for (const t of tools) L.push(`- ${t.id} (${t.name}): ${t.status === "lista" ? "lista" : t.status === "sin-sesion" ? "instalada, sin sesión iniciada" : "no instalada"}`);
  L.push("", "## El proyecto", "", `- Carpeta: ${projectRoot}`, `- ${isGit ? "Es un repositorio git." : "No es un repositorio git: usá versioning: carpeta."}`);
  L.push(
    "- Podés **leer** sus archivos (nunca modificarlos) y usar las herramientas del MCP `opensoma` sobre él: `mapa`, " +
      "`buscar`, `simbolos`, `spec_list`, `spec_read` y `memoria`. Mirá lo que ya existe antes de diseñar.",
  );
  const names = Object.keys(integrations);
  if (names.length) {
    L.push("", "## Integraciones del proyecto", "");
    L.push(
      connected.length
        ? `Ya las tenés conectadas en este paso: ${connected.map((n) => `\`${n}\``).join(", ")}. Si la persona te pasó un link ` +
            "(Notion, Jira…) o la fuente está ahí, **leela con esas herramientas** antes de diseñar: no te quedes solo con el resumen."
        : "No se pudieron conectar en este paso (falta iniciar sesión): trabajá con lo que te contó la persona y avisalo en PROPUESTA.md.",
    );
    L.push("", "Los equipos que propongas pueden usarlas: copiá su definición en `mcp:` del equipo y nombralas en `mcp:` del rol que las necesita (ej. el analista que lee la especificación).", "", "```yaml", "mcp:");
    for (const [n, def] of Object.entries(integrations)) {
      L.push(`  ${n}:`);
      for (const [k, v] of Object.entries(def)) L.push(`    ${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`);
    }
    L.push("```");
  }
  L.push(...context);
  if (catalog.skills.length) {
    L.push("", "## Skills que ya tiene el proyecto (reutilizalas por su nombre si sirven)", "");
    for (const s of catalog.skills) L.push(`- ${s.name}${s.pack ? ` (pack ${s.pack})` : ""}${s.description ? `: ${s.description}` : ""}`);
  }
  if (catalog.rules.length) L.push("", "## Reglas que ya tiene el proyecto", "", ...catalog.rules.map((r) => `- ${r}`));
  const teams = listTeams(projectRoot);
  if (teams.length) {
    L.push("", "## Equipos que ya tiene el proyecto", "", "El que diseñás se suma como un equipo más (no reemplaza a ninguno): poné un `name` distinto de estos.", "");
    for (const t of teams) L.push(`- ${t.name}${t.isDefault ? " (el por defecto)" : ""}: ${t.roles} roles${t.description ? ` — ${t.description}` : ""}`);
  }
  if (current) L.push("", "Como referencia, el equipo por defecto (tomá lo que sirva):", "", "```yaml", current.trim(), "```");
  L.push("", "Trabajá solo en esta carpeta. Cuando termines, cerrá con la línea:", "RESULTADO: ok");
  return L.join("\n");
}

/**
 * Corre el arquitecto sobre una propuesta (nueva o con cambios pendientes) y la deja "lista" o "fallo".
 * @param {string} projectRoot
 * @param {string} id
 * @param {{ runStep?: Function, toolsOverview?: Function, log?: (s: string) => void, preferences?: { defaultTool: string|null, defaultModel: string|null } }} [deps]  inyectables para tests
 */
export async function runArchitect(projectRoot, id, deps = {}) {
  const runStep = deps.runStep ?? defaultRunStep;
  const log = deps.log ?? (() => {});
  const dir = proposalDir(projectRoot, id);
  let state = readProposal(projectRoot, id);
  if (!state) throw new Error(`No existe la propuesta ${id}`);
  const overview = (deps.toolsOverview ?? defaultToolsOverview)();
  // La herramienta elegida para esta propuesta o, si no, el agente por defecto de la persona
  const prefs = deps.preferences ?? readPreferences();
  const preferred = state.input.tool ?? prefs.defaultTool;
  const preferredModel = state.input.tool ? state.input.model : prefs.defaultModel;
  const chain = architectTools(overview, preferred);
  if (!chain.length) {
    return saveState(projectRoot, id, {
      status: "fallo",
      error: "Ninguna herramienta de IA tiene la sesión iniciada. Iniciá sesión en una (Primeros pasos) y probá de nuevo.",
    });
  }
  const change = state.pendingChange;
  state = saveState(projectRoot, id, { status: "trabajando", error: null, pid: process.pid });
  const events = join(dir, "actividad.jsonl");
  const emit = (e) => appendFileSync(events, `${JSON.stringify({ at: new Date().toISOString(), ...e })}\n`);
  emit({ type: "inicio", text: change ? `Cambios: ${change}` : "Diseñando el equipo" });

  // Rutas relativas a la propuesta (o al proyecto) en lo que se muestra
  const shorten = (text) =>
    [
      [dir, "(propuesta)"],
      [projectRoot, "(proyecto)"],
    ].reduce((t, [p, name]) => t.split(`${p}\\`).join("").split(`${p}/`).join("").split(p).join(name), text);
  const catalog = libraryCatalog(projectRoot);
  const isGit = existsSync(join(projectRoot, ".git")) || hasGitAbove(projectRoot);
  // Las integraciones del proyecto (Notion…), para leer la fuente; las de inicio de sesión necesitan su acceso vigente
  const integrations = projectIntegrations(projectRoot);
  const servers = [];
  for (const m of architectServers(integrations)) {
    if (m.auth === "oauth") {
      try {
        process.env[oauthEnvVar(m.name)] = await (deps.getAccessToken ?? getAccessToken)(projectRoot, m.name);
      } catch (err) {
        emit({ type: "actividad", kind: "text", text: `No se pudo conectar ${m.name}: ${err.message}` });
        continue;
      }
    }
    servers.push(m);
  }
  const context = (deps.projectContext ?? projectContextLines)(projectRoot);
  // Reintento sobre una propuesta que quedó con problemas: se arranca corrigiéndolos (no de cero)
  let problems = null;
  if (!change && existsSync(join(dir, TEAM_FILE))) {
    const v = validateProposal(projectRoot, id);
    if (v.problems.length) problems = v.problems;
  }
  let tools = [...chain];
  let costUsd = state.costUsd ?? 0;
  let step = (state.steps ?? 0);
  for (let fix = 0; ; ) {
    const tool = tools[0];
    if (!tool) return saveState(projectRoot, id, { status: "fallo", error: "Se probaron todas las herramientas disponibles y ninguna pudo terminar" });
    writeArchitectAgent(dir, tool);
    step += 1;
    const stepDir = join(dir, ".pasos", String(step).padStart(2, "0"));
    mkdirSync(stepDir, { recursive: true });
    emit({ type: "paso", tool, text: problems ? `Corrigiendo ${problems.length} problema(s)` : change ? "Aplicando los cambios" : "Diseñando el equipo" });
    log(`▶ arquitecto (${tool})`);
    const res = await runStep({
      tool,
      agent: "team-arquitecto",
      roleId: "arquitecto",
      prompt: architectPrompt({
        projectRoot,
        state,
        tools: overview,
        catalog,
        problems,
        change: problems ? null : change,
        isGit,
        integrations,
        connected: servers.map((m) => m.name),
        context,
      }),
      promptFile: join(stepDir, "prompt.md"),
      cwd: dir,
      mcp: servers,
      // Lee el proyecto (no lo modifica): las herramientas que limitan la lectura a su carpeta necesitan permiso
      readDirs: [projectRoot],
      // Verifica en la web cómo se usan hoy las tecnologías que nombra en las skills
      webSearch: true,
      images: imagePaths(projectRoot, allAttachments(state)),
      boardRoot: projectRoot,
      model: preferredModel && tool === preferred ? preferredModel : null,
      access: "write",
      budgetUsd: null,
      timeoutMs: STEP_TIMEOUT_MS,
      idleMs: STEP_IDLE_MS,
      logFile: join(stepDir, "output.log"),
      onActivity: (a) => {
        if (!isInternalActivity(a.text, join(stepDir, "prompt.md"))) emit({ type: "actividad", kind: a.kind, tool, text: shorten(String(a.text)).slice(0, 400) });
      },
    });
    costUsd += res.costUsd ?? 0;
    if (!res.ok) {
      // Sin uso, sin sesión o colgada: sigue con la próxima herramienta; otra falla: se informa
      const why = detectUsageLimit(res) ? "se quedó sin uso" : detectAuthFailure(res) ? "no tiene la sesión iniciada" : res.idle ? "se colgó" : null;
      emit({ type: "falla", tool, text: why ? `${tool} ${why}` : res.error ?? "falló" });
      if (why) {
        tools = tools.slice(1);
        continue;
      }
      return saveState(projectRoot, id, { status: "fallo", error: `${tool}: ${res.error ?? "no pudo terminar"}`, tool, costUsd, steps: step });
    }
    const v = validateProposal(projectRoot, id, { tools: overview });
    // Sin problemas de forma: se ensaya de verdad (instalada y compilada en una copia del proyecto)
    if (!v.problems.length) {
      emit({ type: "actividad", kind: "text", text: "Ensayando la propuesta: instalada y compilada en una copia del proyecto" });
      const r = (deps.rehearse ?? rehearseProposal)(projectRoot, dir, proposalTeamFiles(dir));
      v.problems.push(...r.problems);
      v.warnings.push(...r.warnings);
    }
    if (!v.problems.length || fix >= MAX_FIXES) {
      emit({ type: v.problems.length ? "falla" : "lista", text: v.problems.length ? `Quedaron ${v.problems.length} problema(s)` : "Propuesta lista" });
      return saveState(projectRoot, id, {
        status: v.problems.length ? "fallo" : "lista",
        error: v.problems.length ? "El arquitecto no pudo dejar la propuesta sin problemas" : null,
        problems: v.problems,
        warnings: v.warnings,
        pendingChange: null,
        tool,
        costUsd,
        steps: step,
      });
    }
    emit({ type: "revision", text: `opensoma encontró ${v.problems.length} problema(s): se los devuelve al arquitecto` });
    problems = v.problems;
    fix += 1;
  }
}

function hasGitAbove(dir) {
  for (let d = dirname(dir), prev = dir; d !== prev; prev = d, d = dirname(d)) if (existsSync(join(d, ".git"))) return true;
  return false;
}

/** Lo que muestra el panel: estado, archivos de la propuesta y la actividad. */
export function proposalDetail(projectRoot, id) {
  const dir = proposalDir(projectRoot, id);
  const state = readProposal(projectRoot, id);
  if (!state) return null;
  // Cada equipo de la propuesta (uno o varios); team y teamYaml son el primero, como antes
  const teams = proposalTeamFiles(dir).map((file) => {
    const yaml = readText(join(dir, file));
    let parsed = null;
    try {
      parsed = yaml ? parseYaml(yaml) : null;
    } catch {
      parsed = null;
    }
    return { file, yaml, team: parsed };
  });
  const yamlText = teams[0]?.yaml ?? null;
  const team = teams[0]?.team ?? null;
  const skills = listNames(join(dir, "skills"), true).map((name) => ({ name, content: readText(join(dir, "skills", name, "SKILL.md")) ?? "" }));
  const rules = listNames(join(dir, "rules"), false).map((name) => ({ name, content: readText(join(dir, "rules", name)) ?? "" }));
  const activity = (readText(join(dir, "actividad.jsonl")) ?? "")
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .slice(-300);
  return { state, teamYaml: yamlText, team, teams, proposal: readText(join(dir, "PROPUESTA.md")), skills, rules, activity, hasCurrentTeam: existsSync(join(projectRoot, TEAM_FILE)) };
}

/**
 * Instala la propuesta en el proyecto como un equipo más (no reemplaza a ninguno): copia las skills y reglas nuevas
 * a la biblioteca, guarda el equipo y genera los agentes de cada herramienta. Si el proyecto no tenía equipo, queda
 * como el por defecto; con `asDefault`, pasa a serlo.
 * @param {string} projectRoot
 * @param {string} id
 * @param {{ frameworkPackRoot?: string|null, asDefault?: boolean }} [opts]
 */
export function applyProposal(projectRoot, id, { frameworkPackRoot = null, asDefault = false } = {}) {
  const dir = proposalDir(projectRoot, id);
  const state = readProposal(projectRoot, id);
  if (!state) throw new Error(`No existe la propuesta ${id}`);
  if (state.status !== "lista") throw new Error(state.status === "instalada" ? "Esta propuesta ya se instaló" : "La propuesta todavía no está lista");
  const v = validateProposal(projectRoot, id);
  if (v.problems.length) throw new TeamSpecError(v.problems);

  const lib = libraryDir(projectRoot);
  for (const s of listNames(join(dir, "skills"), true)) cpSync(join(dir, "skills", s), join(lib, "skills", s), { recursive: true });
  for (const f of listNames(join(dir, "rules"), false)) {
    mkdirSync(join(lib, "rules"), { recursive: true });
    copyFileSync(join(dir, "rules", f), join(lib, "rules", f));
  }
  const header = `# Equipo de agentes de opensoma, propuesto por el arquitecto (propuesta ${id}).\n# Se puede editar a mano o desde opensoma Studio → Equipo.\n`;
  // Uno o varios equipos: cada uno se suma como un equipo más; "como predeterminado" vale para el primero
  const installed = proposalTeamFiles(dir).map((file, i) => {
    const raw = readFileSync(join(dir, file), "utf8");
    // La primera línea de comentario dice para qué es el equipo (la muestra la lista de equipos): se conserva
    const about = raw.match(/^#[^\n]*/)?.[0];
    const body = raw.replace(/^(#[^\n]*\r?\n)+/, "");
    return installTeam(projectRoot, `${about && !/^# Equipo de agentes de opensoma/.test(about) ? `${about}\n` : ""}${header}${body}`, { asDefault: asDefault && i === 0 });
  });
  ensureGitignore(projectRoot);
  const build = buildTeam(projectRoot, { frameworkPackRoot, force: false });
  saveState(projectRoot, id, { status: "instalada", installedAt: new Date().toISOString(), installedAs: installed.map((t) => t.name).join(", ") });
  return {
    written: build.written.length,
    conflicts: build.conflicts,
    warnings: build.warnings,
    team: installed[0].name,
    teams: installed.map((t) => t.name),
    isDefault: installed[0].isDefault,
  };
}

/**
 * Instala la propuesta **como un pack** del proyecto: la guarda en `packs/<nombre>/` (+ `.zip`), la instala con
 * `installPack` (lo mismo que importar un pack: biblioteca del pack, bindings, la copia editable que muestra
 * Proyecto → Packs) y suma sus equipos atados a ese pack (`packs: [nombre]`). Así lo que armó el arquitecto se ve,
 * se edita (agentes, skills, reglas) y se exporta como cualquier pack, y los cambios llegan al equipo instalado.
 * El nombre sale del primer equipo; si ya hay un pack con ese nombre (un rediseño), se le suma -2, -3…
 * Una propuesta ya instalada de la forma anterior (sin pack) también se puede pasar a pack: sus equipos se reemplazan,
 * con el mismo nombre, por los del pack, y las copias que habían quedado en la biblioteca común se limpian solas al
 * instalar el pack (son idénticas).
 * @param {string} projectRoot
 * @param {string} id
 * @param {{ installPack: (zip: string) => Promise<unknown>, packsRoot?: string, asDefault?: boolean, frameworkPackRoot?: string|null }} opts
 */
export async function applyProposalAsPack(projectRoot, id, { installPack, packsRoot = panelPacksDir(projectRoot), asDefault = false, frameworkPackRoot = null }) {
  const dir = proposalDir(projectRoot, id);
  const state = readProposal(projectRoot, id);
  if (!state) throw new Error(`No existe la propuesta ${id}`);
  const converting = state.status === "instalada" && !state.pack?.installed;
  if (state.status !== "lista" && !converting) throw new Error(state.status === "instalada" ? "Esta propuesta ya se instaló" : "La propuesta todavía no está lista");
  // Al pasar a pack una ya instalada no se vuelve a validar: sus skills ya están en el proyecto (las puso ella misma)
  if (!converting) {
    const v = validateProposal(projectRoot, id);
    if (v.problems.length) throw new TeamSpecError(v.problems);
  }
  const files = proposalTeamFiles(dir);
  const first = readJsonYaml(join(dir, files[0]))?.name;
  const base =
    String(first ?? "equipo")
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 36) || "equipo";
  const taken = new Set(installedPacks(projectRoot));
  let name = base;
  for (let n = 2; taken.has(name) || existsSync(join(packsRoot, name)); n++) name = `${base}-${n}`;

  const hadTeam = existsSync(join(projectRoot, TEAM_FILE));
  const pack = await exportProposalAsPack(projectRoot, dir, files, { name, version: "1.0", description: state.input?.process?.split("\n")[0]?.slice(0, 200), packsRoot });
  await installPack(pack.zip);

  // Los equipos del pack: si el proyecto no tenía equipo, importar el pack ya instaló el primero como el por defecto
  const fromPack = listPackTeams(projectRoot).filter((t) => t.pack === name);
  const previous = converting
    ? String(state.installedAs ?? "")
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean)
    : [];
  const installed = pack.teams.map((teamId, i) => {
    const t = fromPack.find((x) => x.id === teamId);
    if (!t || t.error) throw new Error(`El pack ${name} no trajo bien el equipo ${teamId}${t?.error ? `: ${t.error}` : ""}`);
    // Pasar a pack: el equipo que ya estaba instalado se reemplaza por el del pack, con su mismo nombre
    const prev = previous[i];
    if (prev && listTeams(projectRoot).some((x) => x.name === prev)) {
      const isDefault = defaultTeamName(projectRoot) === prev;
      writeFileSync(isDefault ? join(projectRoot, TEAM_FILE) : join(projectRoot, TEAMS_DIR, `${prev}.yaml`), t.text.replace(/^name:\s*.*$/m, `name: ${prev}`));
      return { name: prev, isDefault };
    }
    if (i === 0 && !hadTeam && defaultTeamName(projectRoot) === t.name) return { name: t.name, isDefault: true };
    return installTeam(projectRoot, t.text, { asDefault: asDefault && i === 0 });
  });
  ensureGitignore(projectRoot);
  const build = buildTeam(projectRoot, { frameworkPackRoot, force: false });
  const at = new Date().toISOString();
  saveState(projectRoot, id, {
    status: "instalada",
    installedAt: at,
    installedAs: installed.map((t) => t.name).join(", "),
    pack: { name: pack.name, version: pack.version, zip: pack.zip, at, installed: true },
  });
  return {
    written: build.written.length,
    conflicts: build.conflicts,
    warnings: build.warnings,
    team: installed[0].name,
    teams: installed.map((t) => t.name),
    isDefault: installed[0].isDefault,
    pack: pack.name,
  };
}

/** Un YAML del disco como objeto (null si no se puede leer). */
function readJsonYaml(p) {
  try {
    return parseYaml(readFileSync(p, "utf8"));
  } catch {
    return null;
  }
}

/**
 * Guarda la propuesta como pack reutilizable (`packs/<nombre>/` + `.zip`): para instalar los mismos equipos en otro
 * proyecto. Se puede antes o después de instalarla acá.
 * @param {string} projectRoot
 * @param {string} id
 * @param {{ name: string, version?: string, area?: string, description?: string, packsRoot?: string }} opts
 */
export async function saveProposalAsPack(projectRoot, id, opts) {
  const dir = proposalDir(projectRoot, id);
  const state = readProposal(projectRoot, id);
  if (!state) throw new Error(`No existe la propuesta ${id}`);
  if (state.status !== "lista" && state.status !== "instalada") throw new Error("La propuesta todavía no está lista");
  const v = validateProposal(projectRoot, id);
  if (v.problems.length) throw new TeamSpecError(v.problems);
  const r = await exportProposalAsPack(projectRoot, dir, proposalTeamFiles(dir), { description: state.input?.process?.split("\n")[0]?.slice(0, 200), ...opts });
  saveState(projectRoot, id, { pack: { name: r.name, version: r.version, zip: r.zip, at: new Date().toISOString() } });
  return r;
}
