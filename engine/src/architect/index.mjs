import { appendFileSync, copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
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
// Cuántas veces se le devuelve la propuesta al arquitecto para que corrija lo que opensoma encontró
const MAX_FIXES = 3;
// Unas instrucciones más cortas que esto casi siempre son genéricas («sos un experto en…»): no le dicen al agente
// qué recibe, cómo trabaja ni qué entrega
const MIN_PROMPT = 350;
const MIN_SKILL = 300;
/** El manual de uso: cómo usar el equipo para este pedido y qué es cada cosa que trae. */
const MANUAL_FILE = "MANUAL.md";
const MIN_MANUAL = 1200;
/** La sección del manual con el plan de trabajo (qué equipo para cada hito, historia o ítem). */
const WORK_PLAN = /^##\s+(tu trabajo,? parte por parte|your work,? part by part)/im;
// Antes de diseñar el arquitecto puede preguntar lo que le falta: pocas preguntas, que se contestan con un toque
const MAX_QUESTIONS = 5;
const QUESTIONS_FILE = "preguntas.json";
// Un programa grande (varios equipos, muchas skills, una fuente larga en Notion) lleva más de media hora de trabajo
// real: el tope total es amplio, y lo que corta a uno colgado es el de inactividad
const STEP_TIMEOUT_MS = 120 * 60_000;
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

/** De qué servicio es cada link (por su dirección): el arquitecto lo lee con esa conexión del proyecto. */
const LINK_SERVICES = [
  [/(^|\.)notion\.(so|site|com)$/, () => "notion"],
  [/\.atlassian\.net$/, () => "atlassian"],
  [/(^|\.)linear\.app$/, () => "linear"],
  [/^drive\.google\.com$/, () => "google-drive"],
  [/^docs\.google\.com$/, (path) => (path.startsWith("/spreadsheets") ? "google-sheets" : path.startsWith("/presentation") ? "google-slides" : "google-docs")],
  [/(^|\.)github\.com$/, () => "github"],
  [/(^|\.)figma\.com$/, () => "figma"],
];

/**
 * Los links que pegó la persona en el pedido (o en los cambios que pidió), con el servicio de cada uno si se conoce.
 * Así no hay que elegir «de dónde sale el trabajo»: se pega el link de Notion, Jira… donde sea y el arquitecto lo lee.
 * @returns {{ link: string, service: string|null }[]}
 */
export function requestLinks(state) {
  const texts = [state?.input?.company, state?.input?.process, state?.input?.context, ...(state?.history ?? []).filter((h) => h.kind === "cambios").map((h) => h.text)];
  const out = [];
  for (const m of texts.join("\n").matchAll(/https?:\/\/[^\s<>"'`)\]]+/gi)) {
    const link = m[0].replace(/[.,;:!?]+$/, "");
    if (out.some((l) => l.link === link)) continue;
    let service = null;
    try {
      const u = new URL(link);
      const host = u.hostname.toLowerCase();
      for (const [re, pick] of LINK_SERVICES) if (re.test(host)) service = pick(u.pathname);
    } catch {
      continue;
    }
    out.push({ link, service });
    if (out.length === 10) break;
  }
  return out;
}

/**
 * Los links que el arquitecto no pudo abrir (`sin_acceso` en `preguntas.json`), agrupados por servicio, para pedirle el
 * acceso a la persona. Un link que no es de un servicio conocido va como `web` (se comparte público o se adjunta).
 * @returns {{ service: string, links: string[] }[]}
 */
export function unreadLinks(dir, state) {
  const raw = readJson(join(dir, QUESTIONS_FILE));
  const list = Array.isArray(raw?.sin_acceso) ? raw.sin_acceso : [];
  const known = requestLinks(state);
  const out = [];
  for (const l of list.map((x) => String(x ?? "").trim()).filter((x) => /^https?:\/\//i.test(x)).slice(0, 10)) {
    const service = known.find((k) => k.link === l)?.service ?? requestLinks({ input: { process: l } })[0]?.service ?? "web";
    const g = out.find((a) => a.service === service);
    if (g) g.links.includes(l) || g.links.push(l);
    else out.push({ service, links: [l] });
  }
  return out;
}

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

/**
 * Las preguntas que dejó el arquitecto antes de diseñar (`preguntas.json` en la propuesta): como mucho cinco, cada una
 * con su texto, hasta cuatro opciones para tocar y lo que supondría si no se la contestan. Lo mal formado se descarta
 * (si el archivo no sirve, no hay preguntas: se diseña con lo que hay).
 * @returns {{ id: string, text: string, options: string[], suggested: string }[]}
 */
export function readQuestions(dir) {
  const raw = readJson(join(dir, QUESTIONS_FILE));
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.preguntas) ? raw.preguntas : [];
  const clean = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  const out = [];
  for (const q of list) {
    const text = clean(q?.pregunta ?? q?.text, 300);
    if (text.length < 8) continue;
    const options = [...new Set((Array.isArray(q?.opciones ?? q?.options) ? (q.opciones ?? q.options) : []).map((o) => clean(o, 120)).filter(Boolean))].slice(0, 4);
    out.push({ id: `p${out.length + 1}`, text, options, suggested: clean(q?.supuesto ?? q?.suggested, 300) });
    if (out.length === MAX_QUESTIONS) break;
  }
  return out;
}

/**
 * La persona contesta las preguntas del arquitecto (las que quiera: lo que no contesta, el arquitecto lo supone), o no
 * contesta ninguna para que siga con lo que suponga. La propuesta queda lista para que el arquitecto diseñe.
 * @param {Record<string, string>} [answers]  por id de pregunta
 */
export function answerProposalQuestions(projectRoot, id, answers = {}) {
  const s = readProposal(projectRoot, id);
  if (!s) throw new Error(`No existe la propuesta ${id}`);
  if (s.status !== "preguntas") throw new Error("Esta propuesta no está esperando respuestas");
  // Esperaba acceso a un servicio (los links que pegó): la persona lo conectó o le dice que siga sin leerlo
  if (s.access?.length) {
    return saveState(projectRoot, id, {
      status: "pendiente",
      access: null,
      accessAsked: true,
      history: [...(s.history ?? []), { kind: "respuestas", at: new Date().toISOString(), text: `Acceso a ${s.access.map((a) => a.service).join(", ")}` }],
    });
  }
  const questions = (s.questions ?? []).map((q) => ({ ...q, answer: String(answers?.[q.id] ?? "").replace(/\s+/g, " ").trim().slice(0, 1000) || null }));
  const given = questions.filter((q) => q.answer).length;
  const at = new Date().toISOString();
  return saveState(projectRoot, id, {
    status: "pendiente",
    questions,
    history: [...(s.history ?? []), { kind: "respuestas", at, text: given ? `Contestó ${given} de ${questions.length} pregunta(s)` : "Que siga con lo que suponga" }],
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
  checkManual(dir, problems);
  checkNames(dir, teams, problems);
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
      // Todo agente que no planifica trabaja con las tareas que le asigna quien planifica (`produces: [tasks]`)
      if (plan.taskRoles.length && !plan.taskProducer) problems.push(`hay agentes por tarea (${plan.taskRoles.join(", ")}) pero ningún rol de planificación (stage: plan) con produces: [tasks] que les asigne sus tareas`);
      if (plan.taskProducer && !plan.assignable.length) problems.push(`${plan.taskProducer} produce tareas pero no hay agentes fuera de planificación que las hagan`);
      // Dentro de una tarea el flujo es una fila desde el rol que la hace: sin ramas
      const next = (id) => team.flow.filter((e) => e.from === id && !e.when && plan.pipeline.has(e.to)).map((e) => e.to);
      for (const id of plan.pipeline) {
        const out = next(id);
        if (out.length > 1) problems.push(`flujo: dentro de una tarea los roles van en fila, pero ${id} sigue a la vez con ${out.join(" y ")}; ponelos uno detrás del otro`);
      }
    } catch (err) {
      problems.push(`flujo: ${err.message}`);
    }
    const lib = libraryCatalog(projectRoot);
    const libSkills = new Set(lib.skills.map((s) => s.name));
    const libRules = new Set(lib.rules);
    // La primera línea del archivo dice para qué sirve el equipo (se ve en su tarjeta)
    if (!/^#\s*\S/.test(String(yamlText ?? "").trimStart())) problems.push("falta la primera línea de comentario (# …) que dice para qué sirve el equipo");
    const rawRoles = readRawRoles(yamlText);
    const taskGivers = team.roles.filter((r) => r.produces.includes("tasks"));
    for (const r of taskGivers) if (r.stage && r.stage !== "plan") problems.push(`roles.${r.id}: produces: [tasks] va solo en el agente de planificación (stage: plan) que reparte las tareas`);
    if (taskGivers.length > 1) problems.push(`produces: [tasks] va en un solo agente (el que reparte), y lo tienen ${taskGivers.map((r) => r.id).join(", ")}`);
    for (const r of team.roles) {
      if (r.base) problems.push(`roles.${r.id}: no uses base (escribí sus instrucciones en prompt)`);
      for (const k of ["inherit", "consult"]) if (rawRoles[r.id] && k in rawRoles[r.id]) problems.push(`roles.${r.id}: no uses ${k} (no se configura)`);
      if (!r.description?.trim()) problems.push(`roles.${r.id}: falta su description (una línea que diga qué resuelve, para la persona)`);
      if (!r.stage) problems.push(`roles.${r.id}: falta su stage (plan, task, close o publish)`);
      const text = r.prompt?.trim() ?? "";
      if (!text) problems.push(`roles.${r.id}: faltan sus instrucciones (prompt)`);
      else if (text.length < MIN_PROMPT) problems.push(`roles.${r.id}: sus instrucciones son muy cortas (${text.length} caracteres): tienen que decir qué recibe, cómo trabaja paso a paso, qué entrega y dónde, cuándo preguntar y qué no hace (skill opensoma-escribir-agentes)`);
      if (/RESULTADO:|\bPARA:\s/.test(text)) problems.push(`roles.${r.id}: sus instrucciones hablan de cómo terminar el paso (RESULTADO / PARA): eso lo agrega opensoma; dejá solo su trabajo`);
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
  if (team) warnings.push(...designWarnings(team, tools).map((w) => (many ? `${team.name}: ${w}` : w)));
  into.push(...problems.map((p) => (many && !p.startsWith(`${file}:`) ? `${file}: ${p}` : p)));
  return team;
}

/**
 * El manual de uso (`MANUAL.md`): cómo usar el equipo para lo que pidió la persona y, en detalle, cada agente, skill,
 * regla y plantilla que trae. Tiene que estar, tener contenido de verdad y nombrar cada cosa (así no queda nada sin
 * explicar). Skill opensoma-propuesta-para-la-persona.
 */
function checkManual(dir, problems) {
  const text = readText(join(dir, MANUAL_FILE));
  const how = "(skill opensoma-propuesta-para-la-persona, «El manual de uso»)";
  if (!text?.trim()) return problems.push(`falta ${MANUAL_FILE}: el manual de uso del equipo para este pedido ${how}`);
  if (text.trim().length < MIN_MANUAL) problems.push(`${MANUAL_FILE} es muy corto: tiene que explicar paso a paso cómo usar el equipo para este pedido y qué hace cada agente, skill, regla y plantilla ${how}`);
  // El plan de trabajo: qué equipo y qué pedido para cada hito, historia o ítem de lo que pasó la persona (el
  // arquitecto lo leyó: es el que mejor sabe cómo partirlo)
  if (!WORK_PLAN.test(text)) problems.push(`${MANUAL_FILE} no tiene la sección «## Tu trabajo, parte por parte»: cada hito, historia o ítem de lo que pasó la persona (o las partes de su pedido), en orden (si el manual va en inglés: «## Your work, part by part»), con qué equipo correrlo y qué escribir en el pedido ${how}`);
  const low = text.toLowerCase();
  const missing = { agentes: new Set(), skills: new Set(), reglas: new Set(), plantillas: new Set() };
  for (const file of proposalTeamFiles(dir)) {
    for (const [id, r] of Object.entries(readRawRoles(readText(join(dir, file))))) {
      if (!low.includes(id.toLowerCase())) missing.agentes.add(id);
      for (const x of Array.isArray(r?.skills) ? r.skills : []) if (!low.includes(String(x).toLowerCase())) missing.skills.add(String(x));
      for (const x of Array.isArray(r?.rules) ? r.rules : []) {
        const n = String(x).replace(/\.md$/, "");
        if (!low.includes(n.toLowerCase())) missing.reglas.add(n);
      }
      for (const x of Array.isArray(r?.templates) ? r.templates : []) {
        const n = String(x).replace(/\.md$/, "");
        if (!low.includes(n.toLowerCase())) missing.plantillas.add(n);
      }
    }
  }
  for (const [kind, set] of Object.entries(missing)) {
    if (set.size) problems.push(`${MANUAL_FILE} no describe ${kind === "agentes" ? "a los agentes" : `las ${kind}`} ${[...set].join(", ")}: cada uno va con su nombre, qué hace y cuándo entra en juego ${how}`);
  }
}

/**
 * Palabras de «sistema de IA» en el nombre de un agente. Los agentes se llaman como los puestos de un equipo de verdad
 * (tech-lead, dev-backend, qa, analista-funcional, abogado-redactor): la persona los ve en Equipos y en la Oficina, y
 * tienen que sonarle a su trabajo, no a una máquina. Solo palabras que no son un puesto en ningún oficio («ia», «bot» o
 * «llm» pueden ser del negocio de la persona, si arma un producto de IA: esas las cuida la skill, no esta revisión).
 */
const AI_WORDS = new Set(["agente", "agentes", "agent", "agents", "subagente", "subagent", "multiagente", "multiagent", "orquestador", "orquestadora", "orchestrator", "pipeline", "ejecutor", "ejecutora", "executor", "autonomo", "autonoma", "autonomous"]);
export const aiWordIn = (name) => String(name).toLowerCase().split(/[^a-z0-9]+/).find((w) => AI_WORDS.has(w)) ?? null;

function checkNames(dir, teams, problems) {
  for (const t of teams) {
    for (const id of Object.keys(readRawRoles(readText(join(dir, t.file))))) {
      const w = aiWordIn(id);
      if (w) problems.push(`el agente "${id}" suena a sistema de IA («${w}»): ponele el nombre de un puesto de un equipo de verdad, como se llamaría esa persona en la empresa (skill opensoma-disenar-el-equipo, «Cómo se llaman»)`);
    }
  }
}

/** Los roles como están escritos (para ver campos que el formato acepta de equipos de antes y el arquitecto no usa). */
function readRawRoles(yamlText) {
  try {
    const roles = parseYaml(String(yamlText ?? ""))?.roles;
    return roles && typeof roles === "object" && !Array.isArray(roles) ? roles : {};
  } catch {
    return {};
  }
}

/**
 * Lo que conviene que la persona sepa del diseño (no impide instalarlo): nadie revisa, no hay dónde aprobar, son
 * demasiados agentes o están todos en la misma herramienta.
 */
function designWarnings(team, tools) {
  const out = [];
  const tasks = team.roles.filter((r) => r.stage === "task");
  const returns = team.flow.some((e) => e.when);
  if (tasks.length && !tasks.some((r) => r.access === "read-only") && !returns && !team.verify) out.push("nadie revisa el trabajo: no hay un agente que lo mire y pueda devolverlo, ni una comprobación automática");
  if (!team.gates.length) out.push("el equipo no te pide aprobación en ningún momento: trabaja de corrido hasta el final");
  if (team.roles.length > 8) out.push(`son ${team.roles.length} agentes: con tantos se pierde tiempo coordinando (lo que mejor funciona es entre 3 y 7)`);
  const ready = (tools ?? []).filter((t) => t.status === "lista").length;
  const used = new Set(team.roles.map((r) => r.tool));
  if (ready > 1 && team.roles.length > 2 && used.size === 1) out.push(`todos los agentes trabajan con ${[...used][0]}: si se queda sin uso, se frena todo el equipo`);
  return out;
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
    else {
      // Bien formada: su encabezado (name y description) y contenido de verdad
      const text = readText(join(dir, "skills", s, "SKILL.md")) ?? "";
      const head = text.replace(/\r\n/g, "\n").match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
      let meta = null;
      try {
        meta = head ? parseYaml(head[1]) : null;
      } catch {
        meta = null;
      }
      if (!meta || typeof meta.name !== "string" || typeof meta.description !== "string" || !meta.description.trim()) {
        problems.push(`skills/${s}: le falta el encabezado entre --- con name y description (una línea que diga cuándo usarla)`);
      } else if (meta.name.trim() !== s) problems.push(`skills/${s}: en su encabezado name dice "${meta.name}", y tiene que ser "${s}" (igual a su carpeta)`);
      if (head && head[2].trim().length < MIN_SKILL) problems.push(`skills/${s}: casi no tiene contenido: una skill explica cómo se hace algo, con pasos, un ejemplo y su checklist (skill opensoma-escribir-skills-y-reglas)`);
    }
  }
  for (const f of listNames(join(dir, "rules"), false)) {
    if (!f.endsWith(".md") || !NAME.test(f)) problems.push(`rules/${f}: debe ser un archivo .md con nombre en minúsculas y guiones`);
    else if (libRules.has(f)) problems.push(`rules/${f}: ya existe en el proyecto; usala por su nombre sin crearla, o elegí otro nombre`);
    else if (!(readText(join(dir, "rules", f)) ?? "").trim()) problems.push(`rules/${f}: está vacía`);
  }
  // Lo que se crea se usa: una skill o una regla que no tiene ningún agente no sirve para nada
  const used = { skills: new Set(), rules: new Set() };
  for (const file of proposalTeamFiles(dir)) {
    for (const r of Object.values(readRawRoles(readText(join(dir, file))))) {
      for (const x of Array.isArray(r?.skills) ? r.skills : []) used.skills.add(String(x));
      for (const x of Array.isArray(r?.rules) ? r.rules : []) used.rules.add(String(x).endsWith(".md") ? String(x) : `${x}.md`);
    }
  }
  for (const s of listNames(join(dir, "skills"), true)) if (!used.skills.has(s)) problems.push(`skills/${s}: no la usa ningún agente (nombrala en skills: de quien la necesita, o sacala)`);
  for (const f of listNames(join(dir, "rules"), false)) if (f.endsWith(".md") && !used.rules.has(f)) problems.push(`rules/${f}: no la usa ningún agente (nombrala en rules: de quien la tiene que cumplir, o sacala)`);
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

/**
 * Las skills del arquitecto, en el orden de su método: entender, diseñar, escribir los agentes, escribir lo que saben,
 * el formato del equipo y la explicación para la persona. Viven en `skills/` de esta carpeta (contenido, no lógica).
 */
export const ARCHITECT_SKILLS = [
  "opensoma-entender-el-pedido",
  "opensoma-disenar-el-equipo",
  "opensoma-escribir-agentes",
  "opensoma-escribir-skills-y-reglas",
  "opensoma-formato-del-equipo",
  "opensoma-propuesta-para-la-persona",
];
const architectSkill = (name) => (ARCHITECT_SKILLS.includes(name) ? readText(join(HERE, "skills", name, "SKILL.md")) : null);

/**
 * Archivos del agente arquitecto para la herramienta elegida (los genera opensoma como a cualquier rol): su prompt de
 * sistema (`instructions.md`: quién es y su método) y sus skills, que cada herramienta carga como las de cualquier agente.
 */
function writeArchitectAgent(dir, tool) {
  const instructions = readFileSync(join(HERE, "instructions.md"), "utf8");
  const team = normalizeTeam({
    version: 1,
    name: "opensoma-arquitecto",
    failover: "off",
    roles: { arquitecto: { tool, description: "Diseña equipos de agentes de opensoma", access: "write", prompt: instructions, skills: ARCHITECT_SKILLS } },
  });
  const none = () => null;
  const ctx = {
    baseBody: none,
    skillContent: architectSkill,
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

function architectPrompt({ projectRoot, state, tools, catalog, problems, change, isGit, integrations = {}, connected = [], context = [], interview = false }) {
  const current = readText(join(projectRoot, TEAM_FILE));
  const L = [];
  L.push("# Tu tarea", "");
  if (interview) {
    L.push(
      "**Todavía no diseñes el equipo.** Este paso es solo para ver si te falta algún dato. Hacé el paso 1 de tu método " +
        "(skill `opensoma-entender-el-pedido`): leé lo que escribió la persona, lo que adjuntó, las fuentes que nombra y el proyecto.",
      "",
      "Después dejá en esta carpeta el archivo `preguntas.json` con las preguntas que le harías, como dice esa skill " +
        `(«Preguntar lo que falta»): como mucho ${MAX_QUESTIONS}, solo las que cambian el diseño, cada una con opciones y con lo que supondrías. ` +
        "Si con lo que hay te alcanza, dejá la lista vacía. No escribas team.yaml, skills, reglas, PROPUESTA.md ni MANUAL.md en este paso.",
      "",
      "**Si un link que pasó la persona no lo podés abrir** (privado, sin permiso, sin la integración), no preguntes nada: " +
        'dejá solo `{ "sin_acceso": ["<link>", …] }` en `preguntas.json` y opensoma le pide el acceso. Sin leer la fuente, cualquier pregunta sobra.',
    );
  } else if (problems?.length) {
    L.push(
      "opensoma revisó tu propuesta y encontró problemas. Corregilos en los archivos de esta carpeta (no empieces de cero). " +
        "Cada uno dice dónde está; si nombra una skill tuya, abrila: ahí está cómo se hace bien.",
      "",
    );
    for (const p of problems) L.push(`- ${p}`);
  } else if (change) {
    L.push("La persona revisó tu propuesta (los archivos de esta carpeta) y pide estos cambios:", "", `> ${change.replace(/\n/g, "\n> ")}`, "");
    L.push("Modificá team.yaml, skills, reglas, PROPUESTA.md y MANUAL.md según lo que pide.");
  } else {
    L.push(
      "Diseñá el equipo de agentes para esta empresa y este proceso (o los equipos, si el trabajo tiene áreas distintas). " +
        "Seguí tu método en orden, abriendo la skill de cada paso antes de hacerlo: entender el pedido, diseñar el equipo, " +
        "escribir los agentes, escribir sus skills y reglas, armar el archivo del equipo y explicarlo. " +
        "Dejá en esta carpeta team.yaml (o equipos/<nombre>.yaml si son varios), las skills y reglas nuevas, PROPUESTA.md y MANUAL.md (el manual de uso del equipo para este pedido).",
      "",
      "Quien te escribe no sabe armar agentes: lo que no te contó, suponelo con criterio y anotalo en PROPUESTA.md para que lo corrija.",
    );
  }
  L.push("", "## La empresa", "", state.input.company, "", "## El proceso a automatizar", "", state.input.process);
  if (state.input.context) L.push("", "## Más contexto", "", state.input.context);
  // Los links que pegó (Notion, Jira…): lo que hay que hacer suele estar escrito ahí. Se leen enteros, antes que nada
  const links = requestLinks(state);
  if (links.length) {
    L.push("", "## Links que pasó la persona", "", "Lo que hay que hacer puede estar escrito ahí: **leelos enteros** (con las subpáginas o tarjetas que importan) antes de entender el pedido. El equipo sale de ahí.", "");
    for (const l of links) {
      L.push(
        `- ${l.link}: ` +
          (!l.service
            ? "abrilo si podés; si no, avisalo en PROPUESTA.md."
            : connected.includes(l.service)
              ? `leelo con la integración \`${l.service}\` (la tenés conectada). Sumala al equipo (\`mcp:\`) para los agentes que trabajen con eso.`
              : `es de \`${l.service}\`, que no está conectada: no inventes su contenido, trabajá con lo que te contó y avisá en PROPUESTA.md que hay que conectarla. Igual sumala al equipo (\`mcp:\`) para los agentes que la necesiten.`),
      );
    }
  }
  // Lo que la persona le contestó al arquitecto antes de diseñar (lo que no contestó, lo supone)
  const asked = interview ? [] : (state.questions ?? []);
  if (asked.length) {
    L.push("", "## Lo que le preguntaste a la persona antes de diseñar", "");
    for (const q of asked) {
      L.push(`- **${q.text}**`, q.answer ? `  - Contestó: ${q.answer}` : `  - No contestó: seguí con lo que supusiste${q.suggested ? ` (${q.suggested})` : ""} y anotalo como supuesto en PROPUESTA.md.`);
    }
  }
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
  L.push("", interview ? "Dejá solo `preguntas.json` en esta carpeta. Cuando termines, cerrá con la línea:" : "Trabajá solo en esta carpeta. Cuando termines, cerrá con la línea:", "RESULTADO: ok");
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
  // Reintento sobre una propuesta que ya tiene lo suyo (un equipo o varios): no se arranca de cero. Si está completa,
  // solo se revisa y se ensaya (sin volver a llamar a la IA); si tiene problemas, se arranca corrigiéndolos
  let problems = null;
  let alreadyDone = false;
  if (!change && proposalTeamFiles(dir).length) {
    const v = validateProposal(projectRoot, id);
    if (v.problems.length) problems = v.problems;
    else alreadyDone = true;
  }
  let tools = [...chain];
  let costUsd = state.costUsd ?? 0;
  let step = (state.steps ?? 0);
  const promptArgs = { projectRoot, tools: overview, catalog, isGit, integrations, connected: servers.map((m) => m.name), context };
  // Un paso del arquitecto en una herramienta (el de las preguntas, el de diseñar o uno de corrección)
  const call = async (tool, text, prompt) => {
    writeArchitectAgent(dir, tool);
    step += 1;
    const stepDir = join(dir, ".pasos", String(step).padStart(2, "0"));
    mkdirSync(stepDir, { recursive: true });
    emit({ type: "paso", tool, text });
    log(`▶ arquitecto (${tool})`);
    const res = await runStep({
      tool,
      agent: "team-arquitecto",
      roleId: "arquitecto",
      prompt,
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
    return res;
  };
  // Sin uso, sin sesión o colgada: se puede seguir con la próxima herramienta
  const canMoveOn = (res) => (detectUsageLimit(res) ? "se quedó sin uso" : detectAuthFailure(res) ? "no tiene la sesión iniciada" : res.idle ? "se colgó" : null);

  // **Si pegó un link y no hay acceso, se le pide a la persona** (una vez): lo conecta ahí mismo y el arquitecto sigue,
  // o le dice que siga sin leerlo. Si ya está conectado (Configuración → Integraciones), no se pregunta nada.
  const links = requestLinks(state);
  const missing = [...new Set(links.filter((l) => l.service && !servers.some((m) => m.name === l.service)).map((l) => l.service))];
  if (missing.length && !state.accessAsked && !change) {
    emit({ type: "preguntas", text: `Para leer lo que pasaste necesito acceso a ${missing.join(", ")}` });
    return saveState(projectRoot, id, {
      status: "preguntas",
      pid: null,
      access: missing.map((service) => ({ service, links: links.filter((l) => l.service === service).map((l) => l.link) })),
    });
  }

  // **Antes de diseñar, preguntar lo que falta.** Quien pide el equipo no sabe qué datos importan: el arquitecto lee lo
  // que le contaron y, solo si le falta algo que cambia el diseño, deja hasta cinco preguntas (con opciones y con lo
  // que supondría). La propuesta espera a la persona, que contesta o le dice que siga con lo que suponga. Una sola
  // vez por propuesta, y si este paso falla se diseña igual: nunca frena.
  const fresh = !change && !problems && !state.asked && !proposalTeamFiles(dir).length;
  if (fresh && deps.interview !== false) {
    let questions = [];
    while (tools.length) {
      const res = await call(tools[0], "Viendo si falta algún dato para armar el equipo", architectPrompt({ ...promptArgs, state, interview: true }));
      if (res.ok) {
        questions = readQuestions(dir);
        break;
      }
      const why = canMoveOn(res);
      emit({ type: "falla", tool: tools[0], text: why ? `${tools[0]} ${why}` : res.error ?? "falló" });
      if (!why) break;
      tools = tools.slice(1);
    }
    // No pudo abrir un link de la persona: primero el acceso (preguntar sin haber leído la fuente no sirve)
    const blocked = unreadLinks(dir, state);
    rmSync(join(dir, QUESTIONS_FILE), { force: true });
    if (blocked.length && tools.length && !state.accessAsked) {
      emit({ type: "preguntas", text: "No pude abrir lo que pasaste: necesito acceso" });
      return saveState(projectRoot, id, { status: "preguntas", pid: null, costUsd, steps: step, access: blocked });
    }
    if (!tools.length) return saveState(projectRoot, id, { status: "fallo", error: "Se probaron todas las herramientas disponibles y ninguna pudo terminar", costUsd, steps: step });
    state = saveState(projectRoot, id, { asked: true, questions, costUsd, steps: step });
    if (questions.length) {
      emit({ type: "preguntas", text: questions.length === 1 ? "El arquitecto tiene una pregunta antes de armar el equipo" : `El arquitecto tiene ${questions.length} preguntas antes de armar el equipo` });
      return saveState(projectRoot, id, { status: "preguntas", pid: null });
    }
  }

  for (let fix = 0; ; ) {
    const tool = tools[0];
    if (!tool) return saveState(projectRoot, id, { status: "fallo", error: "Se probaron todas las herramientas disponibles y ninguna pudo terminar" });
    const res = alreadyDone
      ? { ok: true }
      : await call(
          tool,
          problems ? `Corrigiendo ${problems.length} problema(s)` : change ? "Aplicando los cambios" : "Diseñando el equipo",
          architectPrompt({ ...promptArgs, state, problems, change: problems ? null : change }),
        );
    alreadyDone = false;
    // Se cortó por el tope de tiempo pero ya había dejado la propuesta: se revisa lo que hizo (si falta algo, la
    // revisión se lo devuelve) en vez de perder el trabajo
    if (!res.ok && res.timedOut && proposalTeamFiles(dir).length) emit({ type: "actividad", kind: "text", text: "Se cortó por tiempo: reviso lo que dejó" });
    else if (!res.ok) {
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
  return { state, teamYaml: yamlText, team, teams, proposal: readText(join(dir, "PROPUESTA.md")), manual: readText(join(dir, MANUAL_FILE)), skills, rules, activity, hasCurrentTeam: existsSync(join(projectRoot, TEAM_FILE)) };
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
  const header = `# Equipo de agentes de opensoma, propuesto por el arquitecto (propuesta ${id}).\n# Se puede editar a mano o desde opensoma → Equipo.\n`;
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
 * Equipos) y suma sus equipos atados a ese pack (`packs: [nombre]`). Así lo que armó el arquitecto se ve,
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

  const teamsBefore = new Set(listTeams(projectRoot).map((x) => x.name));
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
    // (importar el pack ya lo instaló: el proyecto no tenía equipo, o tenía solo el que trae opensoma)
    if (i === 0 && !teamsBefore.has(t.name) && defaultTeamName(projectRoot) === t.name) return { name: t.name, isDefault: true };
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
