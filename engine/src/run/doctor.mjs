import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { spawnSafeSync } from "../lib/spawn-safe.mjs";
import { loadTeam } from "../team/build.mjs";
import { isLocalModel, localModelName, toolChain } from "../team/spec.mjs";
import { projectIdentityProblem } from "../lib/project-identity.mjs";
import { listOllamaModels } from "../lib/ollama.mjs";
import { oauthStatus } from "../lib/mcp-oauth.mjs";
import { loginStatus } from "../lib/mcp-tool-login.mjs";
import { projectChanges } from "./workspace/index.mjs";
import { chooseKind } from "./workspace/index.mjs";
import { authFailures, clearAuthFailure, exhaustedTools } from "./limits.mjs";
import { noteAccount } from "./accounts.mjs";
import { claudeLogin, codexLogin, copilotLogin, cursorLogin, detectTools, findExecutable, kiroLogin, ollamaStatus, ollamaUrl } from "./runners.mjs";
import { usageWarnings } from "./usage.mjs";
import { hasSecret, secretsNeededBy } from "../lib/secrets.mjs";
import { CATALOG, catalogTool, knownPaths } from "../tools/catalog.mjs";

/**
 * Chequeo completo antes de poner a trabajar al equipo: proyecto, herramientas y sesiones, conexiones,
 * modelos locales (solo si el equipo usa alguno: son opcionales) y planes. No gasta nada: solo consulta.
 *
 * @typedef {{ status: "ok"|"warn"|"error", label: string, detail?: string, fix?: string }} Check
 * @typedef {{ title: string, checks: Check[] }} Section
 */

const NAMES = { "claude-code": "Claude Code", codex: "Codex", cursor: "Cursor", kiro: "Kiro", opencode: "OpenCode", copilot: "GitHub Copilot" };
const INSTALL_WINDOWS = {
  "claude-code": "irm https://claude.ai/install.ps1 | iex",
  codex: "npm install -g @openai/codex",
  cursor: "irm 'https://cursor.com/install?win32=true' | iex",
  kiro: "irm 'https://cli.kiro.dev/install.ps1' | iex",
  opencode: "npm install -g opencode-ai",
  copilot: "npm install -g @github/copilot",
};
// En Linux y macOS los de PowerShell no sirven (doctor sugería `irm … | iex` en Ubuntu)
const INSTALL =
  process.platform === "win32"
    ? INSTALL_WINDOWS
    : {
        ...INSTALL_WINDOWS,
        "claude-code": "curl -fsSL https://claude.ai/install.sh | bash",
        cursor: "curl https://cursor.com/install -fsS | bash",
        kiro: "curl -fsSL https://cli.kiro.dev/install | bash",
      };
const LOGIN = {
  "claude-code": { check: claudeLogin, fix: "claude  (y adentro: /login)" },
  codex: { check: codexLogin, fix: "codex login" },
  cursor: { check: cursorLogin, fix: "agent login" },
  kiro: { check: kiroLogin, fix: "kiro-cli login" },
  copilot: { check: copilotLogin, fix: "copilot login" },
};
// Contexto que necesita un agente local con las instrucciones livianas de opensoma (tarea + rol + herramientas)
const MIN_LOCAL_CONTEXT = 16384;

const ok = (label, detail) => ({ status: "ok", label, ...(detail ? { detail } : {}) });
const warn = (label, detail, fix) => ({ status: "warn", label, ...(detail ? { detail } : {}), ...(fix ? { fix } : {}) });
const error = (label, detail, fix) => ({ status: "error", label, ...(detail ? { detail } : {}), ...(fix ? { fix } : {}) });

/**
 * @param {string} projectRoot
 * @param {{ team?: string|null }} [opts]  qué equipo revisar (el de la sesión que se va a lanzar); null = el por defecto
 * @returns {Promise<{ sections: Section[], errors: number, warnings: number }>}
 */
export async function runDoctor(projectRoot, { team: teamName = null } = {}) {
  const sections = [];
  let team = null;

  // ── Proyecto ──────────────────────────────────────────────────────────────
  const project = [];
  try {
    team = loadTeam(projectRoot, teamName);
    project.push(ok(`Equipo ${team.name}`, `${team.roles.length} roles`));
  } catch (err) {
    project.push(error("team.yaml", String(err.message).split("\n")[0], "Equipos → Armar equipo (o Armar con IA)"));
  }
  // Cómo se guardan los pasos del equipo: git (repositorio) o versiones propias de opensoma (cualquier carpeta)
  const versioning = chooseKind(projectRoot, team?.versioning ?? null);
  if (versioning === "carpeta") {
    project.push(
      team?.versioning === "git"
        ? error("Repositorio git", "el equipo pide trabajar con git (versioning: git), pero esta carpeta no usa git", "sacá versioning: git del equipo y opensoma guarda sus propias versiones de la carpeta")
        : ok("Versiones de opensoma", "sin git: cada paso del equipo se guarda en .opensoma/versions"),
    );
  } else {
    // No es un problema: al lanzar la orden opensoma los guarda como punto de partida de la corrida (en su rama)
    const n = projectChanges(projectRoot).length;
    project.push(ok("Git", n ? `${n} cambio(s) sin guardar: al lanzar la orden quedan como punto de partida de la corrida` : "sin cambios pendientes"));
  }
  const identity = projectIdentityProblem(projectRoot, { packs: team?.packs ?? null });
  // action: el panel ofrece completarlos ahí mismo (formulario); en la terminal, el bloque de project.yaml
  if (identity) project.push({ ...error("Datos del proyecto", identity.split("\n")[0], "completalos con el botón Completar, o en project.yaml"), action: "project-data" });
  else if (existsSync(join(projectRoot, "project.yaml"))) project.push(ok("project.yaml"));
  if (team?.verify) {
    const cmd = team.verify.command.split(/\s+/)[0];
    const wrapper = cmd.match(/^(?:\.[\\/])?(mvnw|gradlew)$/)?.[1];
    const local = existsSync(join(projectRoot, cmd)) || existsSync(join(projectRoot, `${cmd}.cmd`));
    if (wrapper) {
      // Maven/Gradle Wrapper: en un proyecto nuevo todavía no existe (el dev lo genera junto con el pom.xml)
      const build = wrapper === "mvnw" ? "pom.xml" : "build.gradle";
      const tool = wrapper === "mvnw" ? "mvn" : "gradle";
      const hasBuild = existsSync(join(projectRoot, build)) || existsSync(join(projectRoot, `${build}.kts`));
      if (existsSync(join(projectRoot, wrapper)) || existsSync(join(projectRoot, `${wrapper}.cmd`)) || existsSync(join(projectRoot, `${wrapper}.bat`))) {
        project.push(ok(`Comando de prueba: ${team.verify.command}`));
      } else if (hasBuild) {
        project.push(
          error(`Falta el wrapper (${wrapper}) para ${team.verify.command}`, `el proyecto tiene ${build} pero no ${wrapper}`, wrapper === "mvnw" ? "mvn -N wrapper:wrapper  (y commitealo)" : "gradle wrapper  (y commitealo)"),
        );
      } else if (findExecutable(tool)) {
        project.push(ok(`Comando de prueba: ${team.verify.command}`, `proyecto nuevo: el dev crea ${build} y el wrapper con ${tool}`));
      } else {
        project.push(warn(`Proyecto nuevo sin ${build}`, `para generar el wrapper el dev necesita ${tool} instalado en esta PC`, `instalá ${tool === "mvn" ? "Maven" : "Gradle"} (guía, documento 1)`));
      }
    } else {
      project.push(
        local || findExecutable(cmd)
          ? ok(`Comando de prueba: ${team.verify.command}`)
          : error(`Comando de prueba: ${team.verify.command}`, `no se encuentra "${cmd}" en esta PC`, `instalalo o cambiá verify en team.yaml`),
      );
    }
  }
  sections.push({ title: "Proyecto", checks: project });
  if (!team) return summarize(sections);

  // ── Herramientas ──────────────────────────────────────────────────────────
  const tools = [];
  const installed = detectTools();
  const busy = exhaustedTools();
  const used = new Set();
  for (const r of team.roles) for (const t of toolChain(team, r)) used.add(t);
  const primary = new Set(team.roles.map((r) => r.tool));
  for (const tool of ["claude-code", "codex", "cursor", "kiro", "opencode", "copilot"].filter((t) => used.has(t))) {
    const roles = team.roles.filter((r) => r.tool === tool).map((r) => r.id);
    const who = roles.length ? `trabajan: ${roles.join(", ")}` : "de respaldo";
    const sev = primary.has(tool) ? error : warn;
    if (!installed[tool]) {
      tools.push(sev(`${NAMES[tool]} no está instalado`, who, INSTALL[tool]));
      continue;
    }
    const login = LOGIN[tool]?.check();
    if (login && !login.ok) tools.push(sev(`${NAMES[tool]} sin sesión`, `${who} · ${login.detail}`, LOGIN[tool].fix));
    else tools.push(ok(NAMES[tool], who));
    if (busy[tool]) tools.push(warn(`${NAMES[tool]} sin uso hasta ${new Date(busy[tool].until).toLocaleString("es-AR", { hourCycle: "h23" })}`, "mientras tanto trabaja su respaldo"));
  }
  for (const w of usageWarnings([...primary])) tools.push(warn(`A ${NAMES[w.tool] ?? w.tool} le queda poco`, w.message.replace(/^[^:]+:\s*/, ""), "Inicio de opensoma → Uso de los planes"));
  sections.push({ title: "Herramientas", checks: tools });

  // ── Conexiones (MCP) ──────────────────────────────────────────────────────
  const usedMcp = new Set(team.roles.flatMap((r) => r.mcp));
  const conn = [];
  for (const m of team.mcp.filter((s) => usedMcp.has(s.name))) {
    if (m.auth === "tool") {
      // Cada herramienta inicia sesión por su cuenta (ej. Figma): se mira la de cada rol que la usa
      const tools = [...new Set(team.roles.filter((r) => r.mcp.includes(m.name)).map((r) => r.tool))];
      for (const tool of tools) {
        const st = await loginStatus(projectRoot, tool, m);
        if (st.status === "connected") conn.push(ok(`${m.name} conectado en ${tool}`));
        else if (st.status === "login") conn.push(error(`${m.name} sin conectar en ${tool}`, "cada herramienta inicia sesión por su cuenta", `Integraciones → ${m.name} → Conectar`));
        else conn.push(warn(`${m.name} en ${tool}: ${st.detail}`, "no se pudo saber si inició sesión", `Integraciones → ${m.name} → Probar conexión`));
      }
    } else if (m.auth === "oauth") {
      const st = oauthStatus(projectRoot, m.name);
      conn.push(st.connected ? ok(`${m.name} conectado`) : error(`${m.name} sin conectar`, "lo usan: " + team.roles.filter((r) => r.mcp.includes(m.name)).map((r) => r.id).join(", "), `Configuración → Integraciones → conectar ${m.name}`));
    }
    for (const v of [...Object.values(m.env ?? {}), ...Object.values(m.headers ?? {}), ...(m.url ? [m.url] : [])]) {
      for (const [, name] of String(v).matchAll(/\$\{([A-Z0-9_]+)\}/gi)) {
        if (name.startsWith("OPENSOMA_OAUTH_")) continue;
        conn.push(hasSecret(name, projectRoot) ? ok(`${name} cargada`) : error(`Falta la clave ${name}`, `lo usa ${m.name}`, "cargala en opensoma → Claves"));
      }
    }
  }
  // Modelos que se usan con clave propia (ej. OpenRouter)
  for (const n of secretsNeededBy({ mcp: [], roles: team.roles })) {
    conn.push(
      hasSecret(n.name, projectRoot)
        ? ok(`${n.tools.join(", ")}: clave cargada`, `roles: ${n.roles.join(", ")}`)
        : error(`Falta la clave de ${n.tools.join(", ")} (${n.name})`, `la usan: ${n.roles.join(", ")}`, "cargala en opensoma → Claves"),
    );
  }
  if (conn.length) sections.push({ title: "Conexiones", checks: conn });

  // ── Modelos locales: solo si el equipo usa alguno (son opcionales) ────────
  const localRoles = team.roles.filter((r) => isLocalModel(r.model));
  if (localRoles.length) {
    const local = [];
    const url = team.ollama?.url ?? ollamaUrl();
    const st = ollamaStatus(url);
    if (!st.ok) local.push(error("Servidor de Ollama", st.detail, "abrí Ollama en esa PC, o pasá esos roles a un modelo pago"));
    else {
      local.push(ok(`Ollama en ${url}`, st.detail));
      let detail = [];
      try {
        detail = await listOllamaModels(url);
      } catch {
        /* se informa por modelo */
      }
      for (const r of localRoles) {
        const name = localModelName(r.model);
        const m = detail.find((x) => x.name === name || x.name === `${name}:latest`);
        if (!m) {
          local.push(error(`${r.id}: ${name} no está bajado`, null, `Herramientas → Ollama → bajar ${name} (o: ollama pull ${name})`));
          continue;
        }
        if (m.tools === false) {
          local.push(error(`${r.id}: ${name} no usa herramientas`, "no puede leer ni escribir archivos", "elegí un modelo con herramientas (Herramientas → Ollama)"));
          continue;
        }
        if (!m.loaded) {
          local.push(ok(`${r.id}: ${name}`, "bajado; se carga en el primer paso"));
          continue;
        }
        // Cargado: ¿cuánto entra en la memoria de video y con qué contexto? (sin suponer ninguna placa)
        const problems = [];
        if (m.loaded.context && m.loaded.context < MIN_LOCAL_CONTEXT) problems.push(`contexto ${m.loaded.context} (necesita ${MIN_LOCAL_CONTEXT} o más: si no, Ollama recorta las instrucciones)`);
        if (m.loaded.gpuPercent !== null && m.loaded.gpuPercent < 100) problems.push(`${m.loaded.gpuPercent}% en la memoria de video: el resto va a la RAM y anda más lento`);
        local.push(
          problems.length
            ? warn(`${r.id}: ${name}`, problems.join(" · "), "subí el contexto (OLLAMA_CONTEXT_LENGTH), liberá memoria de video o elegí un modelo más chico")
            : ok(`${r.id}: ${name}`, `${m.loaded.gpuPercent ?? "?"}% en la memoria de video · contexto ${m.loaded.context ?? "?"}`),
        );
      }
    }
    sections.push({ title: "Modelos locales", checks: local });
  }

  return summarize(sections);
}

function summarize(sections) {
  const all = sections.flatMap((s) => s.checks);
  return { sections, errors: all.filter((c) => c.status === "error").length, warnings: all.filter((c) => c.status === "warn").length };
}


// ─── Bienvenida: las herramientas de esta PC, sin depender de un equipo ─────

/** Nombre del comando de cada herramienta en el PATH (Cursor puede ser cursor-agent o agent). */
const COMMANDS = { "claude-code": ["claude"], codex: ["codex"], cursor: ["cursor-agent", "agent"], kiro: ["kiro-cli"], opencode: ["opencode"], copilot: ["copilot"] };
const DOCS = {
  "claude-code": "https://docs.anthropic.com/en/docs/claude-code",
  codex: "https://github.com/openai/codex",
  cursor: "https://cursor.com/cli",
  kiro: "https://kiro.dev",
  opencode: "https://opencode.ai",
  copilot: "https://docs.github.com/en/copilot/concepts/agents/about-copilot-cli",
};
export const TOOL_IDS = Object.keys(NAMES);

/** Las del catálogo que no tienen chequeo propio (Ollama tiene su propia sección en opensoma). */
const CATALOG_IDS = CATALOG.map((t) => t.id).filter((id) => !TOOL_IDS.includes(id) && id !== "ollama");

/**
 * Estado de cada herramienta para la bienvenida de opensoma: instalada (y si está en el PATH), con sesión o no,
 * y los comandos para instalarla o iniciar sesión. Iniciar sesión lo hace siempre la persona.
 * Incluye todo el catálogo: las verificadas primero, después las experimentales y las de solo consola.
 * @returns {{ id: string, name: string, status: "lista"|"sin-sesion"|"no-instalada", path: string|null, inPath: boolean,
 *   detail: string, install: string, login: string|null, docs: string, catalogStatus: string, vendor: string,
 *   color: string, mark: string, note: string|null, canRunSteps: boolean, account: string|null }[]}
 *   account: con qué cuenta está (correo, usuario o "clave de API"); null si la herramienta no lo dice.
 */
/**
 * @param {{ fresh?: boolean }} [opts]  fresh: no usar la cuenta recordada de las herramientas que tardan en decirla (la
 *   persona acaba de iniciar sesión o de cambiar de cuenta y quiere verla ya)
 */
export function toolsOverview({ fresh = false } = {}) {
  const installed = detectTools();
  return [...TOOL_IDS.map((id) => ({ ...catalogInfo(id), ...nativeOverview(id, installed) })), ...CATALOG_IDS.map((id) => catalogOverview(id, installed, fresh))];
}

function catalogInfo(id) {
  const t = catalogTool(id);
  return { catalogStatus: t.status, vendor: t.vendor, color: t.color, mark: t.mark, note: t.note ?? null, canRunSteps: t.status !== "consola" };
}

/** Una del catálogo: instalada o no (la sesión la maneja cada herramienta; opensoma no la puede consultar). */
function catalogOverview(id, installed, fresh = false) {
  const t = catalogTool(id);
  const path = installed[id] ?? null;
  // detectTools ya la buscó en el PATH y después en sus rutas conocidas: sin un where.exe por cada una
  const inPath = Boolean(path) && !knownPaths(t).includes(path);
  const base = { ...catalogInfo(id), id, name: t.name, path, inPath, install: t.install, docs: t.docs, login: t.login };
  if (!path) return { ...base, status: "no-instalada", detail: "No está instalada en esta PC", account: null };
  const kind = t.status === "consola" ? "solo desde Consolas" : t.status === "verificado" ? "probada en sesiones" : "experimental: todavía sin probar en sesiones";
  const account = catalogAccount(t, path, { fresh });
  noteAccount(id, account);
  return { ...base, status: "lista", detail: `Instalada (${kind})`, account };
}

/**
 * Con qué cuenta está una del catálogo, según su `account` (ver catalog.mjs). null si no se sabe: no es un error,
 * hay herramientas que no lo dicen sin leer sus credenciales (y esas no se leen).
 * @param {import("../tools/catalog.mjs").CatalogTool} t
 * @param {string} exe
 */
const ACCOUNT_CACHE = () => join(process.env.OPENSOMA_HOME || join(homedir(), ".opensoma"), "cuentas-lentas.json");

function readAccountCache() {
  try {
    return JSON.parse(readFileSync(ACCOUNT_CACHE(), "utf8")) ?? {};
  } catch {
    return {};
  }
}

function writeAccountCache(doc) {
  try {
    mkdirSync(dirname(ACCOUNT_CACHE()), { recursive: true });
    writeFileSync(ACCOUNT_CACHE(), `${JSON.stringify(doc, null, 2)}\n`);
  } catch {
    /* sin caché: se vuelve a preguntar */
  }
}

export function catalogAccount(t, exe, { fresh = false } = {}) {
  const a = t.account;
  if (!a) return null;
  if (a.secret && hasSecret(a.secret)) return "clave de API";
  if (a.args && a.pattern) {
    // Herramientas que tardan en decir la cuenta (Qoder: ~20 s en `status`): se espera más y se recuerda un rato,
    // para no demorar cada vez la pantalla de herramientas
    const cached = a.cacheMinutes && !fresh ? readAccountCache()[t.id] : null;
    if (cached && Date.now() - cached.at < a.cacheMinutes * 60_000) return cached.account;
    const r = spawnSafeSync(exe, a.args, { encoding: "utf8", windowsHide: true, timeout: a.timeoutMs ?? 15_000, env: { ...process.env, NO_COLOR: "1" } });
    const out = `${r.stdout ?? ""}\n${r.stderr ?? ""}`.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "");
    const m = r.status === 0 ? out.match(new RegExp(a.pattern, "im")) : null;
    if (m) {
      if (a.cacheMinutes) writeAccountCache({ ...readAccountCache(), [t.id]: { account: m[1], at: Date.now() } });
      return m[1];
    }
  }
  if (a.file && a.key) {
    try {
      const v = JSON.parse(readFileSync(a.file.replace(/^~(?=[\\/])/, homedir()), "utf8"))[a.key];
      if (typeof v === "string" && v) return v;
    } catch {
      /* sin el archivo: no se sabe */
    }
  }
  return null;
}

/** Dónde guarda su sesión cada herramienta (las que la guardan en un archivo): solo se mira cuándo cambió. */
const CREDENTIALS = {
  "claude-code": () => join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"), ".credentials.json"),
  codex: () => join(process.env.CODEX_HOME || join(homedir(), ".codex"), "auth.json"),
};

/** ¿La herramienta guardó su sesión después de ese momento? (sin archivo —p. ej. en el llavero del sistema—: no se sabe) */
export function signedInSince(tool, at) {
  try {
    const file = CREDENTIALS[tool]?.();
    return Boolean(file) && statSync(file).mtimeMs > Number(at);
  } catch {
    return false;
  }
}

function nativeOverview(id, installed) {
  const path = installed[id] ?? null;
  const inPath = Boolean(path) && COMMANDS[id].some((c) => findExecutable(c));
  const base = { id, name: NAMES[id], path, inPath, install: INSTALL[id], docs: DOCS[id] };
  if (!path) return { ...base, status: "no-instalada", detail: "No está instalada en esta PC", login: LOGIN_COMMAND[id] ?? null, account: null };
  // Fuera del PATH (ej. Claude Code en ~/.local/bin): opensoma la encuentra, pero la terminal no; el comando lleva la ruta
  const run = inPath ? null : process.platform === "win32" ? `& "${path}"` : `"${path}"`;
  const login = run ? loginWith(id, run) : (LOGIN_COMMAND[id] ?? null);
  const check = LOGIN[id]?.check;
  if (!check) return { ...base, status: "lista", detail: inPath ? "Instalada" : "Instalada (fuera del PATH)", login, account: null };
  const s = check();
  const account = s.ok ? (s.account ?? null) : null;
  // Otra cuenta: lo anotado de la anterior (sesión vencida, sin uso, créditos del mes) ya no vale
  noteAccount(id, account);
  // Dice que tiene sesión, pero el último paso falló por sesión vencida: hay que volver a iniciarla
  let failed = s.ok ? authFailures()[id] : null;
  // …salvo que después de esa falla la herramienta haya guardado credenciales nuevas: la persona volvió a iniciar
  // sesión (o la sesión se renovó sola). Sin esto, quien iniciaba sesión de nuevo con la misma cuenta seguía viendo
  // «sin sesión» hasta que un paso de esa herramienta terminara bien.
  if (failed && signedInSince(id, failed.at)) {
    clearAuthFailure(id);
    failed = null;
  }
  if (failed) {
    const when = new Date(failed.at).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short", hourCycle: "h23" });
    return { ...base, status: "sin-sesion", detail: `La sesión venció (lo vio una corrida el ${when}): iniciala de nuevo`, login, account };
  }
  return { ...base, status: s.ok ? "lista" : "sin-sesion", detail: s.detail || (s.ok ? "Con sesión" : "Sin sesión"), login, account };
}

/** Comando para iniciar sesión (lo corre la persona en una terminal). */
const LOGIN_COMMAND = {
  "claude-code": "claude",
  codex: "codex login",
  cursor: "agent login",
  kiro: "kiro-cli login",
  opencode: "opencode auth login",
  copilot: "copilot login",
};

function loginWith(id, run) {
  const args = { "claude-code": "", codex: " login", cursor: " login", kiro: " login", opencode: " auth login", copilot: " login" }[id] ?? "";
  return `${run}${args}`;
}
