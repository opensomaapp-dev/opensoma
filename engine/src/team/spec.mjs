import { parse as parseYaml } from "yaml";
import { needsToolLogin } from "../lib/mcp-login-hosts.mjs";
import { GENERIC_TOOL_IDS, canRunSteps } from "../tools/catalog.mjs";

/**
 * team.yaml → especificación normalizada del equipo.
 *
 * Es el formato neutral: no sabe nada de Claude Code, OpenCode ni Cursor.
 * Los adaptadores (src/team/adapters/*) traducen esta spec a cada herramienta.
 */

/** "ollama" se acepta por compatibilidad: es OpenCode con un modelo local (model: ollama/<modelo>). */
/** Más las del catálogo que se pueden correr sin intervención (adaptador genérico, ver src/tools/catalog.mjs). */
export const TOOLS = ["claude-code", "opencode", "cursor", "kiro", "codex", "copilot", "ollama", ...GENERIC_TOOL_IDS.filter(canRunSteps)];
/**
 * Orden de respaldo automático: Codex (plan pago, como Claude) y Cursor (modo auto elige un buen modelo) antes
 * que OpenCode (depende de su config); Kiro al final porque sus planes traen pocos créditos.
 */
export const FAILOVER_ORDER = ["claude-code", "codex", "cursor", "opencode", "kiro", "copilot"];
/** Agentes que pueden trabajar con modelos de Ollama (Cursor y Kiro siempre usan sus servidores). */
export const LOCAL_MODEL_TOOLS = ["opencode", "codex", "claude-code"];

/** ¿El modelo es local, de Ollama? (model: ollama/qwen3:8b) */
export function isLocalModel(model) {
  return typeof model === "string" && model.startsWith("ollama/");
}

/** Nombre del modelo en Ollama ("ollama/qwen3:8b" → "qwen3:8b"). */
export function localModelName(model) {
  return isLocalModel(model) ? model.slice("ollama/".length) : null;
}
const ROLE_ID = /^[a-z][a-z0-9-]*$/;

export class TeamSpecError extends Error {
  /** @param {string[]} problems */
  constructor(problems) {
    super(`team.yaml tiene ${problems.length} problema(s):\n  · ${problems.join("\n  · ")}`);
    this.problems = problems;
  }
}

/**
 * @typedef {object} Role
 * @property {string} id
 * @property {string} tool          claude-code | opencode | cursor | kiro | codex
 * @property {string} description
 * @property {string|null} area     especialidad (backend, frontend…): los packs de otra especialidad no le llegan
 * @property {string|null} base     agente del framework cuyo prompt se hereda (ej. "tech-lead")
 * @property {string} prompt        instrucciones propias del rol (se suman al base)
 * @property {string|null} model   del agente, o local: "ollama/<modelo>" (opencode, codex, claude-code)
 * @property {string[]} skills     skills propias del rol (se suman a las heredadas)
 * @property {string[]} templates  plantillas propias del rol (se suman a las de su base y sus skills)
 * @property {string[]} rules      rules propias del rol (archivos de rules/ de la biblioteca de opensoma)
 * @property {boolean} inherit     heredar skills/rules que los training packs asignan al agente base
 * @property {number} replicas
 * @property {boolean} whenNeeded   revisa solo las tareas que quien planifica marcó para él (`revisa:<rol>`), no todas
 * @property {string[]} produces
 * @property {string[]} consumes
 * @property {"read-only"|"write"} access
 * @property {"plan"|"task"|"close"|"publish"|null} stage  cuándo trabaja: antes de las tareas, por tarea, al cierre
 *   o en la entrega (publish: al final, con todo terminado y verificado; ej. publicar un pull request, enviar un escrito)
 *                                              (null = se deduce del flujo)
 * @property {string[]} mcp        herramientas externas (servidores MCP de `mcp:`) que puede usar
 * @property {string[]|null} fallback  herramientas de respaldo si la suya se queda sin uso (null = las del equipo)
 * @property {string[]|null} consult  (de antes: ya no se usa; cualquier rol le puede preguntar a cualquier otro)
 */

/**
 * @typedef {object} McpServer
 * @property {string} name
 * @property {string|null} command   servidor local (stdio)
 * @property {string[]} args
 * @property {Record<string,string>} env   valores literales o ${VARIABLE} de entorno
 * @property {string|null} url       servidor remoto (http)
 * @property {Record<string,string>} headers
 * @property {"oauth"|"tool"|null} [auth]   "oauth": se conecta con login (opensoma → Integraciones → Conectar);
 *                                         "tool": cada herramienta inicia sesión por su cuenta (ej. Figma, que solo
 *                                         acepta clientes de su lista); opensoma solo pasa la dirección
 */

/**
 * @typedef {object} Edge
 * @property {string} from
 * @property {string} to
 * @property {string|null} when     condición para seguir este camino (ej. changes_requested)
 */

/**
 * @typedef {object} TeamSpec
 * @property {number} version
 * @property {string} name
 * @property {string} board
 * @property {Role[]} roles
 * @property {Edge[]} flow
 * @property {{ after: string }[]} gates
 * @property {{ maxCostUsd: number|null, maxAttemptsPerTask: number, maxParallel: number, maxSteps: number, maxTokens: number|null, reviewOtherTool: boolean, idleMinutes: number, stepMinutes: number|null, askPerson: boolean }} limits
 * @property {McpServer[]} mcp
 * @property {{ command: string, timeoutMin: number }|null} verify  comando que prueba el proyecto integrado
 * @property {string[]|null} packs  packs de los que toma lo suyo (null = todos los instalados)
 * @property {"project"|"worktrees"} workspace  dónde escribe el equipo: la carpeta del proyecto (por defecto)
 *                                             o copias aisladas por tarea (para devs en paralelo)
 */

const STAGES = ["plan", "task", "close", "publish"];
const MCP_NAME = /^[a-z][a-z0-9_-]*$/;

/** Parsea y valida el texto de team.yaml. Lanza TeamSpecError con todos los problemas juntos. */
export function parseTeamYaml(text) {
  let raw;
  try {
    raw = parseYaml(text);
  } catch (err) {
    throw new TeamSpecError([`YAML inválido: ${err.message}`]);
  }
  return normalizeTeam(raw);
}

/** @returns {TeamSpec} */
export function normalizeTeam(raw) {
  const problems = [];
  const req = (cond, msg) => {
    if (!cond) problems.push(msg);
    return cond;
  };

  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new TeamSpecError(["el archivo debe ser un objeto con version, name y roles"]);
  }

  req(raw.version === 1, `version debe ser 1 (vino ${JSON.stringify(raw.version)})`);
  const name = typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : "";
  req(name, "name es obligatorio");
  // board: el tablero nativo de opensoma ("backlog" = nombre de versiones anteriores, se toma como el mismo)
  const board = raw.board === undefined || raw.board === "backlog" ? "opensoma" : raw.board;
  req(board === "opensoma", `board: el tablero es el de opensoma (vino ${JSON.stringify(raw.board)})`);

  /** @type {McpServer[]} */
  const mcp = [];
  if (raw.mcp !== undefined) {
    if (req(raw.mcp && typeof raw.mcp === "object" && !Array.isArray(raw.mcp), "mcp debe ser un mapa nombre → servidor")) {
      for (const [name, s] of Object.entries(raw.mcp)) {
        const at = `mcp.${name}`;
        if (!req(MCP_NAME.test(name), `${at}: el nombre debe ser minúsculas sin espacios (ej. notion)`)) continue;
        if (!req(s && typeof s === "object", `${at}: debe ser un objeto con command o url`)) continue;
        const hasCmd = typeof s.command === "string" && s.command.trim();
        const hasUrl = typeof s.url === "string" && /^https?:\/\//.test(s.url);
        if (!req(Boolean(hasCmd) !== Boolean(hasUrl), `${at}: indicá command (servidor local) o url (remoto), no ambos`)) continue;
        req(s.auth === undefined || s.auth === "oauth" || s.auth === "tool", `${at}.auth solo puede ser "oauth" o "tool"`);
        req(s.auth === undefined || hasUrl, `${at}: la conexión con login (auth) es solo para servidores remotos (url)`);
        req(s.args === undefined || isStringList(s.args), `${at}.args debe ser una lista de textos`);
        req(s.env === undefined || isStringMap(s.env), `${at}.env debe ser un mapa de textos`);
        req(s.headers === undefined || isStringMap(s.headers), `${at}.headers debe ser un mapa de textos`);
        mcp.push({
          name,
          command: hasCmd ? s.command.trim() : null,
          args: listOf(s.args),
          env: isStringMap(s.env) ? s.env : {},
          url: hasUrl ? s.url : null,
          headers: isStringMap(s.headers) ? s.headers : {},
          // Un servicio que no acepta el login de opensoma (Figma) va siempre con el de cada herramienta, aunque el
          // team.yaml (de antes, o de un pack) diga oauth
          auth: s.auth === "tool" || (s.auth === "oauth" && hasUrl && needsToolLogin(s.url)) ? "tool" : s.auth === "oauth" ? "oauth" : null,
        });
      }
    }
  }
  const mcpNames = new Set(mcp.map((m) => m.name));

  /** @type {Role[]} */
  const roles = [];
  const rolesRaw = raw.roles;
  if (req(rolesRaw && typeof rolesRaw === "object" && !Array.isArray(rolesRaw), "roles debe ser un mapa rol → configuración")) {
    for (const [id, r] of Object.entries(rolesRaw)) {
      const at = `roles.${id}`;
      if (!req(ROLE_ID.test(id), `${at}: el id debe ser kebab-case (ej. tech-lead)`)) continue;
      if (!req(id !== "persona", `${at}: "persona" está reservado (es la persona que da la orden: los agentes le preguntan con PARA: persona)`)) continue;
      if (!req(r && typeof r === "object", `${at}: debe ser un objeto`)) continue;
      req(TOOLS.includes(r.tool), `${at}.tool debe ser uno de ${TOOLS.join(" | ")} (vino ${JSON.stringify(r.tool)})`);
      req(
        r.fallback === undefined || (Array.isArray(r.fallback) && r.fallback.every((t) => TOOLS.includes(t))),
        `${at}.fallback debe ser una lista de herramientas (${TOOLS.join(", ")})`,
      );
      req(r.consult === undefined || isStringList(r.consult), `${at}.consult debe ser una lista de roles`);
      const replicas = r.replicas ?? 1;
      req(Number.isInteger(replicas) && replicas >= 1 && replicas <= 8, `${at}.replicas debe ser un entero entre 1 y 8`);
      const access = r.access ?? (listOf(r.produces).includes("code") ? "write" : "read-only");
      req(access === "read-only" || access === "write", `${at}.access debe ser read-only o write`);
      for (const key of ["skills", "rules", "templates", "produces", "consumes"]) {
        req(r[key] === undefined || isStringList(r[key]), `${at}.${key} debe ser una lista de textos`);
      }
      req(r.model === undefined || typeof r.model === "string", `${at}.model debe ser un texto`);
      req(r.base === undefined || typeof r.base === "string", `${at}.base debe ser el nombre de un agente del framework`);
      req(r.inherit === undefined || typeof r.inherit === "boolean", `${at}.inherit debe ser true o false`);
      req(
        r.area === undefined || r.area === null || (typeof r.area === "string" && /^[a-z][a-z0-9-]*$/.test(r.area)),
        `${at}.area debe ser una especialidad en minúsculas (ej. backend, frontend)`,
      );
      req(r.stage === undefined || STAGES.includes(r.stage), `${at}.stage debe ser ${STAGES.join(" | ")}`);
      req(r.mcp === undefined || isStringList(r.mcp), `${at}.mcp debe ser una lista de servidores de mcp:`);
      req(r.enabled === undefined || typeof r.enabled === "boolean", `${at}.enabled debe ser true o false`);
      req(r.when_needed === undefined || typeof r.when_needed === "boolean", `${at}.when_needed debe ser true o false`);
      for (const m of listOf(r.mcp)) req(mcpNames.has(m), `${at}.mcp: el servidor "${m}" no está definido en mcp:`);
      roles.push({
        id,
        tool: r.tool,
        description: typeof r.description === "string" ? r.description.trim() : "",
        area: r.area ?? null,
        base: r.base ?? null,
        prompt: typeof r.prompt === "string" ? r.prompt.trim() : "",
        model: r.model ?? null,
        skills: listOf(r.skills),
        templates: listOf(r.templates),
        rules: listOf(r.rules).map((x) => (x.endsWith(".md") ? x : `${x}.md`)),
        inherit: r.inherit ?? true,
        replicas,
        whenNeeded: r.when_needed === true,
        produces: listOf(r.produces),
        consumes: listOf(r.consumes),
        access,
        stage: r.stage ?? null,
        mcp: listOf(r.mcp),
        fallback: Array.isArray(r.fallback) ? r.fallback.filter((t) => TOOLS.includes(t) && t !== "ollama") : null,
        consult: Array.isArray(r.consult) ? r.consult.filter((x) => typeof x === "string" && x !== id) : null,
        enabled: r.enabled !== false,
      });
    }
    req(roles.length > 0, "roles no puede estar vacío");
  }

  const roleIds = new Set(roles.map((r) => r.id));
  const known = (id, at) => req(roleIds.has(id), `${at}: el rol "${id}" no existe en roles`);

  /** @type {Edge[]} */
  const flow = [];
  for (const [i, item] of listOfAny(raw.flow).entries()) {
    const at = `flow[${i}]`;
    const parsed = parseEdge(item);
    if (!req(parsed, `${at}: se espera "origen -> destino" o { "origen -> destino": { when: ... } }`)) continue;
    if (known(parsed.from, at) && known(parsed.to, at)) flow.push(parsed);
  }

  const gates = [];
  for (const [i, g] of listOfAny(raw.gates).entries()) {
    const at = `gates[${i}]`;
    if (req(g && typeof g.after === "string", `${at}: se espera { after: <rol> }`) && known(g.after, at)) {
      gates.push({ after: g.after });
    }
  }

  const lim = raw.limits ?? {};
  const maxCostUsd = lim.max_cost_usd ?? null;
  req(maxCostUsd === null || (typeof maxCostUsd === "number" && maxCostUsd > 0), "limits.max_cost_usd debe ser un número positivo");
  const maxAttemptsPerTask = lim.max_attempts_per_task ?? 3;
  req(Number.isInteger(maxAttemptsPerTask) && maxAttemptsPerTask >= 1, "limits.max_attempts_per_task debe ser un entero ≥ 1");
  const maxParallel = lim.max_parallel ?? 3;
  // Tope de pasos de agentes por corrida: frena un loop aunque la herramienta no informe costo (planes)
  const maxSteps = lim.max_steps ?? 150;
  req(Number.isInteger(maxSteps) && maxSteps >= 5, "limits.max_steps debe ser un entero ≥ 5");
  // Tope de consumo de la sesión, en tokens (casi todas las herramientas informan cuántos usaron; casi ninguna cuánto
  // costó): al llegar, la sesión se detiene y se puede retomar subiéndolo. Sin esto no hay tope de consumo
  const maxTokens = lim.max_tokens ?? null;
  req(maxTokens === null || (Number.isInteger(maxTokens) && maxTokens >= 1000), "limits.max_tokens debe ser un entero ≥ 1000");
  // Quien revisa una tarea usa una herramienta distinta a la de quien la hizo (si tiene otra en su cadena): otra
  // herramienta ve lo que la primera no vio y puede lo que la primera no puede (ver `step` en engine.mjs)
  const reviewOtherTool = lim.review_other_tool ?? false;
  req(typeof reviewOtherTool === "boolean", "limits.review_other_tool debe ser true o false");
  // Vigilante: un paso sin ninguna actividad de la herramienta durante estos minutos quedó colgado y se corta
  const idleMinutes = lim.idle_minutes ?? 10;
  req(Number.isInteger(idleMinutes) && idleMinutes >= 2 && idleMinutes <= 240, "limits.idle_minutes debe ser un entero entre 2 y 240");
  // Tope de un paso aunque la herramienta siga haciendo cosas (da vueltas sin terminar): se corta y el paso sigue en otra
  // herramienta del rol. Sin esto: 30 min para los que trabajan las tareas y 15 para planificar, cerrar y entregar.
  const stepMinutes = lim.step_minutes ?? null;
  req(stepMinutes === null || (Number.isInteger(stepMinutes) && stepMinutes >= 3 && stepMinutes <= 240), "limits.step_minutes debe ser un entero entre 3 y 240");
  // Consultas a la persona (`PARA: persona`): esa parte de la corrida espera su respuesta. false = el equipo decide solo
  const askPerson = lim.ask_person ?? true;
  req(typeof askPerson === "boolean", "limits.ask_person debe ser true o false");
  // Ollama: modelos locales (gratis y privados) para OpenCode, Codex o Claude Code. url: esta PC o un servidor del equipo
  let ollama = null;
  if (raw.ollama !== undefined && raw.ollama !== null) {
    const o = typeof raw.ollama === "string" ? { url: raw.ollama } : raw.ollama;
    const url = o?.url ?? "http://localhost:11434";
    req(typeof url === "string" && /^https?:\/\/[^\s]+$/.test(url), 'ollama.url debe ser una dirección http(s) (ej. "http://localhost:11434")');
    req(o?.model === undefined || typeof o.model === "string", "ollama.model debe ser el nombre de un modelo (ej. qwen3:4b)");
    ollama = { url: String(url).replace(/\/+$/, ""), model: o?.model ?? null };
  }
  for (const r of roles) {
    // tool: ollama (formato anterior) = OpenCode con un modelo local
    if (r.tool === "ollama") {
      r.tool = "opencode";
      r.model = r.model ? (isLocalModel(r.model) ? r.model : `ollama/${r.model}`) : "ollama/";
    }
    if (r.model === "ollama") r.model = "ollama/";
    if (!isLocalModel(r.model)) continue;
    // "ollama/" solo = el modelo de Ollama del equipo
    if (r.model === "ollama/" && ollama?.model) r.model = `ollama/${ollama.model}`;
    req(r.model !== "ollama/", `roles.${r.id}: elegí el modelo local (model: ollama/qwen3:8b), o uno para todo el equipo en ollama.model`);
    req(
      LOCAL_MODEL_TOOLS.includes(r.tool),
      `roles.${r.id}: ${r.tool} no puede usar modelos de Ollama (sí: ${LOCAL_MODEL_TOOLS.join(", ")})`,
    );
  }

  // Cuando una herramienta se queda sin uso (plan de USD 20 agotado): seguir con otra instalada o esperar
  const failover = raw.failover ?? "auto";
  req(failover === "auto" || failover === "off", 'failover debe ser "auto" (seguir con otra herramienta instalada) u "off" (esperar)');
  const workspace = raw.workspace ?? "project";
  // run_branch (por defecto true): en modo proyecto, cada corrida trabaja en su rama feature/<id>
  // (la rama de partida, ej. main, queda intacta hasta que integres). false: commitea en la rama actual.
  const runBranch = raw.run_branch ?? true;
  req(typeof runBranch === "boolean", "run_branch debe ser true (cada corrida en su rama) o false (en la rama actual)");
  // pull_request (versiones anteriores): ya no existe; publicar es trabajo de un agente del equipo (etapa Entrega)
  // versioning: cómo se guardan y deshacen los pasos del equipo. git (repositorio) o carpeta (sin git, versiones
  // propias de opensoma). Sin indicar: git si la carpeta es un repositorio con commits, carpeta si no.
  const versioning = raw.versioning ?? null;
  req(versioning === null || versioning === "git" || versioning === "carpeta", 'versioning debe ser "git" o "carpeta"');
  req(workspace === "project" || workspace === "worktrees", 'workspace debe ser "project" (la carpeta del proyecto) o "worktrees"');
  req(Number.isInteger(maxParallel) && maxParallel >= 1, "limits.max_parallel debe ser un entero ≥ 1");

  for (const r of roles) {
  }

  // Cada cosa que alguien consume la tiene que producir otro rol.
  const produced = new Set(roles.flatMap((r) => r.produces));
  for (const r of roles) {
    for (const c of r.consumes) {
      req(produced.has(c), `roles.${r.id}.consumes: nadie produce "${c}"`);
    }
  }

  // verify: "mvn -q test"  |  { command: "npm test", timeout_min: 15 }
  let verify = null;
  if (raw.verify !== undefined && raw.verify !== null) {
    const v = typeof raw.verify === "string" ? { command: raw.verify } : raw.verify;
    const okCmd = v && typeof v.command === "string" && v.command.trim();
    const timeoutMin = v?.timeout_min ?? 15;
    req(okCmd, 'verify debe ser un comando (ej. "mvn -q test") o { command, timeout_min }');
    req(Number.isFinite(timeoutMin) && timeoutMin > 0, "verify.timeout_min debe ser un número positivo");
    if (okCmd) verify = { command: v.command.trim(), timeoutMin };
  }

  if (problems.length) throw new TeamSpecError(problems);
  // Roles desactivados (enabled: false): quedan en el team.yaml pero el equipo trabaja sin ellos
  const off = withoutDisabled(roles, flow, gates);
  if (!off.roles.length) throw new TeamSpecError(["todos los roles están desactivados: activá al menos uno"]);
  // packs: de qué packs instalados toma este equipo agentes base, skills, reglas y plantillas (sin esto: de todos).
  // Así un equipo de backend no recibe lo del pack de front aunque los dos estén instalados en el proyecto.
  const packs = raw.packs === undefined || raw.packs === null ? null : listOf(raw.packs);
  req(
    packs === null || (Array.isArray(raw.packs) && packs.length === raw.packs.length && packs.every((p) => /^[a-z0-9][a-z0-9._-]{0,63}$/i.test(p))),
    "packs debe ser una lista de nombres de packs instalados (ej. [java])",
  );

  return {
    version: 1,
    name,
    board,
    packs,
    roles: off.roles,
    flow: off.flow,
    gates: off.gates,
    disabledRoles: off.disabled,
    limits: { maxCostUsd, maxAttemptsPerTask, maxParallel, maxSteps, maxTokens, reviewOtherTool, idleMinutes, stepMinutes, askPerson },
    mcp,
    verify,
    workspace,
    versioning,
    runBranch,
    failover,
    ollama,
  };
}

/**
 * Saca del equipo los roles desactivados (`enabled: false`) sin romper el recorrido: lo que llegaba a un rol
 * desactivado pasa a quien lo seguía (analista → arquitecto → tech-lead, sin arquitecto: analista → tech-lead), y lo que
 * producía ese rol (ej. las tareas) lo pasa a producir quien lo precedía. Las devoluciones (`when`) y los puntos de
 * aprobación que lo nombraban se quitan. Sirve para usar un equipo de un pack sin algunos de sus agentes.
 */
function withoutDisabled(roles, flow, gates) {
  const disabled = roles.filter((r) => r.enabled === false).map((r) => r.id);
  if (!disabled.length) return { roles, flow, gates, disabled };
  let edges = flow.map((e) => ({ ...e }));
  const byId = new Map(roles.map((r) => [r.id, { ...r, produces: [...r.produces] }]));
  for (const d of disabled) {
    const into = edges.filter((e) => e.to === d && !e.when).map((e) => e.from);
    const out = edges.filter((e) => e.from === d && !e.when).map((e) => e.to);
    edges = edges.filter((e) => e.from !== d && e.to !== d);
    for (const a of into) {
      for (const b of out) if (a !== b && !edges.some((e) => e.from === a && e.to === b && !e.when)) edges.push({ from: a, to: b, when: null });
      const prev = byId.get(a);
      if (prev) prev.produces = [...new Set([...prev.produces, ...byId.get(d).produces])];
    }
  }
  const active = roles.filter((r) => r.enabled !== false).map((r) => {
    const r2 = byId.get(r.id);
    return { ...r2, consult: r2.consult ? r2.consult.filter((x) => !disabled.includes(x)) : null };
  });
  return { roles: active, flow: edges, gates: gates.filter((g) => !disabled.includes(g.after)), disabled };
}

/**
 * Herramientas con las que puede trabajar un rol, en orden: la suya y después las de respaldo.
 * `fallback:` del rol manda; si no tiene y el equipo usa failover "auto", todas las demás.
 * @param {{ failover?: string }} team
 * @param {{ tool: string, fallback?: string[]|null }} role
 */
export function toolChain(team, role) {
  // Modelo local: no se queda sin uso (no hay plan). Solo pasa a otra herramienta si el rol lo pide
  // (fallback:) para cuando el modelo local no logra terminar su parte (escalado de calidad).
  if (isLocalModel(role.model)) return [role.tool, ...(role.fallback ?? [])].filter((t, i, a) => a.indexOf(t) === i);
  const rest = role.fallback ?? (team.failover === "off" ? [] : FAILOVER_ORDER);
  return [role.tool, ...rest.filter((t) => t !== role.tool)].filter((t, i, a) => a.indexOf(t) === i);
}

function isStringMap(v) {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v) && Object.values(v).every((x) => typeof x === "string");
}

/** "a -> b" | { "a -> b": { when } } → Edge */
function parseEdge(item) {
  let text = item;
  let opts = {};
  if (item && typeof item === "object" && !Array.isArray(item)) {
    const keys = Object.keys(item);
    if (keys.length !== 1) return null;
    text = keys[0];
    opts = item[text] ?? {};
  }
  if (typeof text !== "string") return null;
  const m = text.match(/^\s*([a-z][a-z0-9-]*)\s*->\s*([a-z][a-z0-9-]*)\s*$/);
  if (!m) return null;
  return { from: m[1], to: m[2], when: typeof opts.when === "string" ? opts.when : null };
}

function isStringList(v) {
  return Array.isArray(v) && v.every((x) => typeof x === "string" && x.trim());
}

function listOf(v) {
  return isStringList(v) ? v.map((x) => x.trim()) : [];
}

function listOfAny(v) {
  return Array.isArray(v) ? v : [];
}

/** Roles que le pasan trabajo a `id` y a los que `id` se lo pasa. */
export function neighbours(team, id) {
  return {
    from: team.flow.filter((e) => e.to === id),
    to: team.flow.filter((e) => e.from === id),
  };
}
