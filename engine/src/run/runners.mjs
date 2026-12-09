import { closeSync, existsSync, fstatSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import { spawnSafe, spawnSafeSync } from "../lib/spawn-safe.mjs";
import { withoutSecrets } from "../lib/secret-scope.mjs";
import { refreshPathFromSystem } from "../lib/system-path.mjs";
import { withOAuthHeader } from "../lib/mcp-oauth.mjs";
import { preinstalledNpx } from "../lib/mcp-npx.mjs";
import { cursorServer } from "../team/adapters.mjs";
import { isLocalModel, localModelName } from "../team/spec.mjs";
import { skillsReadIn } from "./skill-read.mjs";
import { claudeRateLimit, codexRateLimits, recordUsage } from "./usage.mjs";
import { noteAccount } from "./accounts.mjs";
import { BOARD_MCP, boardServer } from "./board.mjs";
import { consoleWindows, guardConsoles } from "./console-guard.mjs";
import { GENERIC_TOOL_IDS, catalogTool, knownPaths } from "../tools/catalog.mjs";
import { randomUUID } from "node:crypto";
import { CLOSING_MESSAGE, HANDOFF_TOOLS, clearControl, interactiveCommand, readControl, sessionFrom, writeHandoff } from "./handoff.mjs";

/**
 * Lanzar un agente de un rol en su herramienta, sin interacción.
 *
 * Contrato común: runStep(step) → { ok, text, costUsd, durationMs, exitCode, error? }
 *  - text: respuesta final del agente (de ahí sale la línea RESULTADO: …)
 *  - costUsd: costo informado por la herramienta (null si no lo informa)
 *  - step.onActivity recibe en vivo lo que hace el agente (herramientas y texto)
 *
 * El prompt completo va en un archivo; al agente se le pasa una orden corta que lo referencia
 * (en Windows la línea de comandos vía cmd.exe está limitada a 8191 caracteres).
 */

const isWin = process.platform === "win32";

/** Ubica un ejecutable: PATH, y si no, las rutas de instalación conocidas. */
export function findExecutable(name, extraCandidates = []) {
  const r = spawnSync(isWin ? "where.exe" : "which", [name], { encoding: "utf8", windowsHide: true });
  if (r.status === 0) {
    const found = r.stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const runnable = isWin ? found.filter((p) => /\.(exe|cmd|bat)$/i.test(p)) : found;
    if (runnable.length) return runnable[0];
  }
  return extraCandidates.find((p) => existsSync(p)) ?? null;
}

const EXECUTABLES = {
  "claude-code": () =>
    findExecutable("claude", [
      join(homedir(), ".local", "bin", isWin ? "claude.exe" : "claude"),
      join(homedir(), ".claude", "local", isWin ? "claude.exe" : "claude"),
    ]),
  opencode: () => findExecutable("opencode"),
  copilot: () => findExecutable("copilot"),
  // CLI de Cursor: "cursor-agent" (nombre sin ambigüedad) o "agent"; el instalador de Windows
  // la deja en %LOCALAPPDATA%\cursor-agent, el de macOS/Linux en ~/.local/bin
  cursor: () =>
    findExecutable("cursor-agent", [
      join(process.env.LOCALAPPDATA ?? "", "cursor-agent", "cursor-agent.cmd"),
      join(homedir(), ".local", "bin", isWin ? "cursor-agent.exe" : "cursor-agent"),
    ]) ??
    findExecutable("agent", [
      join(process.env.LOCALAPPDATA ?? "", "cursor-agent", "agent.cmd"),
      join(homedir(), ".local", "bin", isWin ? "agent.exe" : "agent"),
    ]) ??
    cursorFromVersions(),
  // Ollama: el instalador de Windows lo deja en %LOCALAPPDATA%\Programs\Ollama (corre por OpenCode)
  ollama: () =>
    findExecutable("ollama", [
      join(process.env.LOCALAPPDATA ?? "", "Programs", "Ollama", "ollama.exe"),
      "/usr/local/bin/ollama",
      "/opt/homebrew/bin/ollama",
    ]),
  // Codex CLI (npm install -g @openai/codex): en Windows queda en %APPDATA%\npm
  codex: () => findExecutable("codex", [join(process.env.APPDATA ?? "", "npm", "codex.cmd")]),
  // CLI de Kiro: el instalador de Windows (MSI) la deja en %LOCALAPPDATA%\Kiro-Cli
  kiro: () =>
    findExecutable("kiro-cli", [
      join(process.env.LOCALAPPDATA ?? "", "Kiro-Cli", "kiro-cli.exe"),
      join(homedir(), ".local", "bin", isWin ? "kiro-cli.exe" : "kiro-cli"),
    ]),
};

/**
 * Busca en el PATH sin lanzar procesos: para las ~30 herramientas del catálogo, un where.exe por cada una tardaría
 * segundos cada vez que se mira qué hay instalado.
 */
function findOnPath(names) {
  const dirs = (process.env.PATH ?? "").split(isWin ? ";" : ":").filter(Boolean);
  const exts = isWin ? [".exe", ".cmd", ".bat"] : [""];
  for (const n of names) for (const d of dirs) for (const e of exts) if (existsSync(join(d, n + e))) return join(d, n + e);
  return null;
}

// Las del catálogo que corre el adaptador genérico: su ejecutable por nombre o en sus rutas conocidas
for (const id of GENERIC_TOOL_IDS) {
  const t = catalogTool(id);
  EXECUTABLES[id] = () => findOnPath(t.exec) ?? knownPaths(t).find((p) => existsSync(p)) ?? null;
}

/** El actualizador de Cursor deja cada versión en cursor-agent/versions/<versión>/: se usa la más nueva. */
function cursorFromVersions() {
  const roots = [
    join(process.env.LOCALAPPDATA ?? "", "cursor-agent", "versions"),
    join(homedir(), ".local", "share", "cursor-agent", "versions"),
    // La CLI que trae (y actualiza) el editor de Cursor, sin instalarla aparte
    join(process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"), "Cursor", "User", "globalStorage", "anysphere.cursor-agent-worker", "agent-cli", ".local", "share", "cursor-agent", "versions"),
    join(homedir(), "Library", "Application Support", "Cursor", "User", "globalStorage", "anysphere.cursor-agent-worker", "agent-cli", ".local", "share", "cursor-agent", "versions"),
    join(homedir(), ".config", "Cursor", "User", "globalStorage", "anysphere.cursor-agent-worker", "agent-cli", ".local", "share", "cursor-agent", "versions"),
  ];
  // Solo carpetas de versión reales (2026.09.23-86fc751): una actualización a medias deja otras (dist-package…)
  const found = [];
  for (const root of roots) {
    if (!existsSync(root)) continue;
    for (const v of readdirSync(root).filter((d) => /^\d{4}\.\d{2}\.\d{2}/.test(d))) {
      for (const name of isWin ? ["cursor-agent.cmd", "cursor-agent.exe", "agent.cmd", "agent.exe"] : ["cursor-agent", "agent"]) {
        const p = join(root, v, name);
        // index.js: la versión está completa (no a mitad de una actualización)
        if (existsSync(p) && (!name.endsWith(".cmd") || existsSync(join(root, v, "index.js")))) {
          found.push({ v, p });
          break;
        }
      }
    }
  }
  found.sort((a, b) => b.v.localeCompare(a.v, undefined, { numeric: true }));
  return found[0]?.p ?? null;
}

/**
 * Herramientas que pueden trabajar ahora en esta PC: instaladas y, las que corren con la cuenta
 * del usuario (Cursor), con sesión iniciada. { tool: ruta | null }
 *
 * Con `only`, mira solo esas (las demás no vienen): revisar la sesión de cada herramienta es abrir su programa, y con
 * muchas instaladas son varios segundos (Cursor solo tarda 3 o 4). Un chat necesita saberlo de una sola.
 * @param {string[]|null} [only]
 */
export function usableTools(only = null) {
  const tools = detectTools(only);
  // Con sesión, y si es otra cuenta que la última vista, sin lo que se anotó de la anterior (ver accounts.mjs)
  const logged = (id, check) => {
    const s = check();
    if (s.ok) noteAccount(id, s.account);
    return s.ok;
  };
  if (tools.cursor && !logged("cursor", cursorLogin)) tools.cursor = null;
  if (tools.kiro && !logged("kiro", kiroLogin)) tools.kiro = null;
  if (tools.codex && !logged("codex", codexLogin)) tools.codex = null;
  if (tools["claude-code"] && !logged("claude-code", claudeLogin)) tools["claude-code"] = null;
  if (tools.copilot && !logged("copilot", copilotLogin)) tools.copilot = null;
  // Ollama (modelos locales de OpenCode, Codex o Claude Code): el servidor andando, local o el de OLLAMA_HOST
  // (puede no estar instalado acá si el servidor es otra PC del equipo: se mira por la red)
  if (!only || only.includes("ollama")) tools.ollama = ollamaStatus().ok ? (tools.ollama ?? ollamaUrl()) : null;
  return tools;
}

/**
 * ¿Responde el servidor de Ollama? (por HTTP; respeta OLLAMA_HOST para un servidor del equipo)
 * @returns {{ ok: boolean, models: string[], detail: string }}
 */
/** @param {string|null} [serverUrl]  servidor a consultar (por defecto OLLAMA_HOST o esta PC) */
export function ollamaStatus(serverUrl = null) {
  // Se le pregunta al servidor por HTTP (GET /api/tags): sirve igual si Ollama está en esta PC o en otra
  // del equipo (OLLAMA_HOST), sin necesitar el programa ollama instalado acá.
  const url = serverUrl ? serverUrl.replace(/\/+$/, "") : ollamaUrl();
  const script =
    `fetch(${JSON.stringify(`${url}/api/tags`)},{signal:AbortSignal.timeout(8000)})` +
    `.then(r=>r.ok?r.json():Promise.reject(new Error("HTTP "+r.status)))` +
    `.then(j=>{process.stdout.write(JSON.stringify((j.models||[]).map(m=>m.name)));})` +
    `.catch(e=>{process.stderr.write(String(e.cause?.code||e.message));process.exit(1);})`;
  // Dentro de opensoma el ejecutable es el de Electron: con ELECTRON_RUN_AS_NODE corre como Node (si no,
  // abriría otra copia de opensoma y se quedaría esperando)
  const env = process.versions.electron ? { ...process.env, ELECTRON_RUN_AS_NODE: "1" } : process.env;
  const r = spawnSync(process.execPath, ["-e", script], { encoding: "utf8", windowsHide: true, timeout: 15_000, env });
  if (r.status !== 0) {
    const local = /localhost|127\.0\.0\.1/.test(url);
    const why = local ? "abrí la app Ollama" : `¿está prendida esa PC, con Ollama escuchando en la red (OLLAMA_HOST=0.0.0.0) y el puerto 11434 abierto?`;
    return { ok: false, models: [], detail: `Ollama no responde en ${url} (${String(r.stderr || "sin respuesta").trim().slice(0, 80)}): ${why}` };
  }
  let models = [];
  try {
    models = JSON.parse(r.stdout || "[]");
  } catch {
    /* respuesta rara: sin modelos */
  }
  return { ok: true, models, detail: `${models.length} modelo(s) en ${url}` };
}

/** Dirección del servidor de Ollama: OLLAMA_HOST (lo pone el orquestador desde ollama.url del equipo) o esta PC. */
export function ollamaUrl() {
  const h = (process.env.OLLAMA_HOST || "http://localhost:11434").trim();
  const withScheme = /^https?:\/\//.test(h) ? h : `http://${h}`;
  // OLLAMA_HOST=0.0.0.0 es "escuchar en todas las interfaces": desde esta PC se le habla a localhost
  return withScheme.replace("://0.0.0.0", "://localhost").replace(/\/+$/, "").replace(/^(https?:\/\/[^/:]+)$/, "$1:11434");
}

/**
 * Chequeo de sesión de una herramienta. `account`: con qué cuenta está (correo o usuario), para que la persona vea
 * si los créditos salen de la cuenta que quiere; null si la herramienta no lo dice.
 * @typedef {{ ok: boolean, detail: string, account?: string|null }} LoginCheck
 */

/**
 * ¿La CLI de Kiro tiene sesión iniciada? (`kiro-cli login` o KIRO_API_KEY).
 * @returns {LoginCheck}
 */
export function kiroLogin() {
  if (process.env.KIRO_API_KEY) return { ok: true, detail: "KIRO_API_KEY", account: "clave de API" };
  const exe = EXECUTABLES.kiro();
  if (!exe) return { ok: false, detail: "Kiro CLI no está instalada" };
  const r = spawnSafeSync(exe, ["whoami"], { encoding: "utf8", windowsHide: true, timeout: 30_000, env: { ...process.env, NO_COLOR: "1" } });
  const out = `${r.stdout ?? ""}\n${r.stderr ?? ""}`.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").trim();
  // 0xC0000135 (falta una DLL): Kiro necesita el Visual C++ Redistributable de Microsoft
  if (r.status === -1073741515 || r.status === 3221225781) return { ok: false, detail: "falta el Visual C++ Redistributable de Microsoft" };
  const loggedOut = /not logged in|log ?in required|please (log|sign) in|no active session/i.test(out);
  // "Logged in with Google\nEmail: alguien@…"
  const account = out.match(/^\s*Email:\s*(\S+)/im)?.[1] ?? null;
  return { ok: r.status === 0 && !loggedOut, detail: out.split(/\r?\n/).find(Boolean) ?? "", account };
}

/**
 * ¿Claude Code tiene sesión iniciada? (`claude auth status`, o una API key).
 * Ojo: con la sesión vencida puede seguir diciendo que sí; eso lo resuelve el paso (pasa al respaldo).
 * @returns {LoginCheck}
 */
export function claudeLogin() {
  if (process.env.ANTHROPIC_API_KEY) return { ok: true, detail: "ANTHROPIC_API_KEY", account: "clave de API" };
  const exe = EXECUTABLES["claude-code"]();
  if (!exe) return { ok: false, detail: "Claude Code no está instalado" };
  const r = spawnSafeSync(exe, ["auth", "status"], { encoding: "utf8", windowsHide: true, timeout: 30_000, env: { ...process.env, NO_COLOR: "1" } });
  try {
    const j = JSON.parse(String(r.stdout).slice(String(r.stdout).indexOf("{")));
    const plan = j.subscriptionType ? ` · plan ${j.subscriptionType}` : "";
    return { ok: j.loggedIn === true, detail: j.loggedIn ? `sesión ${j.authMethod ?? ""}${plan}`.trim() : "sin sesión", account: j.loggedIn ? (j.email ?? null) : null };
  } catch {
    // Versiones sin "auth status": se asume que sí (si no, el primer paso lo detecta y sigue en el respaldo)
    return { ok: true, detail: "no se pudo consultar" };
  }
}

/**
 * ¿Codex tiene sesión iniciada? (`codex login` con la cuenta de ChatGPT, o una API key).
 * @returns {LoginCheck}
 */
export function codexLogin() {
  if (process.env.CODEX_API_KEY || process.env.OPENAI_API_KEY) return { ok: true, detail: "API key", account: "clave de API" };
  const exe = EXECUTABLES.codex();
  if (!exe) return { ok: false, detail: "Codex CLI no está instalada" };
  const r = spawnSafeSync(exe, ["login", "status"], { encoding: "utf8", windowsHide: true, timeout: 30_000, env: { ...process.env, NO_COLOR: "1" } });
  const out = `${r.stdout ?? ""}\n${r.stderr ?? ""}`.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").trim();
  const loggedOut = /not logged in|log ?in required|no credentials/i.test(out);
  const ok = r.status === 0 && !loggedOut && /logged in/i.test(out);
  const who = ok ? codexAccount() : null;
  return { ok, detail: `${out.split(/\r?\n/).find(Boolean) ?? ""}${who?.plan ? ` · plan ${who.plan}` : ""}`, account: who?.email ?? null };
}

/**
 * Cuenta de ChatGPT con la que entró Codex: `codex login status` no la dice, pero está en los datos públicos
 * (correo y plan) del id_token de ~/.codex/auth.json. Solo se decodifica esa parte: los tokens no se usan ni se muestran.
 * @returns {{ email: string|null, plan: string|null }|null}
 */
export function codexAccount() {
  try {
    const auth = JSON.parse(readFileSync(join(process.env.CODEX_HOME || join(homedir(), ".codex"), "auth.json"), "utf8"));
    const payload = JSON.parse(Buffer.from(String(auth.tokens?.id_token ?? "").split(".")[1] ?? "", "base64url").toString("utf8"));
    return { email: payload.email ?? null, plan: payload["https://api.openai.com/auth"]?.chatgpt_plan_type ?? null };
  } catch {
    return null;
  }
}

/**
 * ¿GitHub Copilot CLI tiene sesión iniciada? (`copilot login` o un token en el entorno). No tiene un comando de estado:
 * se mira el usuario con sesión en ~/.copilot/config.json (el token queda en el almacén del sistema y no se lee).
 * @returns {LoginCheck}
 */
export function copilotLogin() {
  for (const v of ["COPILOT_GITHUB_TOKEN", "GH_TOKEN", "GITHUB_TOKEN"]) if (process.env[v]) return { ok: true, detail: v };
  if (!EXECUTABLES.copilot()) return { ok: false, detail: "GitHub Copilot CLI no está instalada" };
  try {
    const dir = process.env.COPILOT_HOME || join(homedir(), ".copilot");
    // Es JSON con comentarios de línea (// …)
    const cfg = JSON.parse(readFileSync(join(dir, "config.json"), "utf8").replace(/^\s*\/\/.*$/gm, ""));
    const user = cfg.lastLoggedInUser?.login ?? cfg.loggedInUsers?.[0]?.login ?? null;
    return user ? { ok: true, detail: `sesión de ${user}`, account: user } : { ok: false, detail: "sin sesión" };
  } catch {
    return { ok: false, detail: "sin sesión (no está la configuración de Copilot)" };
  }
}

/**
 * ¿La CLI de Cursor tiene sesión iniciada? (`agent login` o CURSOR_API_KEY).
 * @returns {LoginCheck}
 */
export function cursorLogin() {
  if (process.env.CURSOR_API_KEY) return { ok: true, detail: "CURSOR_API_KEY", account: "clave de API" };
  const exe = EXECUTABLES.cursor();
  if (!exe) return { ok: false, detail: "Cursor CLI no está instalada" };
  const r = spawnSafeSync(exe, ["status"], { encoding: "utf8", windowsHide: true, timeout: 30_000, env: { ...process.env, NO_COLOR: "1" } });
  const out = `${r.stdout ?? ""}\n${r.stderr ?? ""}`.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").trim();
  const loggedOut = /not (logged|signed|authenticated)|login required|unauthenticated|please (log|sign) in/i.test(out);
  // "✓ Logged in as alguien@…" y, con cuenta de empresa, "Team: …"
  const user = out.match(/logged in as\s+(\S+)/i)?.[1] ?? null;
  const team = out.match(/^\s*Team:\s*(.+?)(?:\s*\(id [^)]*\))?\s*$/im)?.[1] ?? null;
  return { ok: r.status === 0 && !loggedOut, detail: out.split(/\r?\n/).find(Boolean) ?? "", account: user ? `${user}${team ? ` (${team})` : ""}` : null };
}

/**
 * ¿Qué herramientas se pueden ejecutar en esta máquina? Con `only`, busca solo esas.
 * @param {string[]|null} [only]
 */
export function detectTools(only = null) {
  // Con opensoma abierto: una herramienta instalada o agregada al PATH después de arrancar también se ve
  refreshPathFromSystem();
  return Object.fromEntries(
    Object.entries(EXECUTABLES)
      .filter(([tool]) => !only || only.includes(tool))
      .map(([tool, find]) => [tool, find()]),
  );
}

/**
 * @typedef {object} Step
 * @property {"claude-code"|"opencode"|"cursor"|"kiro"|"codex"|"ollama"} tool
 * @property {string|null} agent    nombre del agente generado (team-<rol>); null = la herramienta sola (chat directo)
 * @property {string} roleId
 * @property {string} prompt        instrucciones completas del paso
 * @property {string} promptFile    dónde guardar el prompt
 * @property {string} cwd           worktree donde trabaja
 * @property {string} boardRoot     proyecto principal (tablero compartido)
 * @property {string|null} model    "ollama/<modelo>" = modelo local (OpenCode, Codex, Claude Code)
 * @property {"read-only"|"write"} access
 * @property {boolean} [delivery]  paso de un rol de entrega (publicar, abrir el PR, enviar): necesita git y red completos
 * @property {number|null} budgetUsd
 * @property {number} timeoutMs
 * @property {number} [idleMs]      sin ninguna salida de la herramienta durante este tiempo, se la da por colgada y se corta
 * @property {string} logFile
 * @property {(a: { kind: "tool"|"text", text: string }) => void} [onActivity]
 * @property {string[]} [images]  imágenes adjuntas en un chat (Codex las recibe como imagen del mensaje)
 * @property {string[]} [readDirs]  carpetas que el paso puede leer además de la suya (Claude Code y Copilot: --add-dir)
 * @property {boolean} [webSearch]  habilita la búsqueda web si la herramienta la tiene apagada por defecto (Codex: --search)
 * @property {import("../team/spec.mjs").McpServer[]} [mcp]  herramientas externas del rol
 * @property {string} [stepDir]     carpeta del paso: ahí una persona puede pedir el control (ver handoff.mjs)
 * @property {(h: { status: "persona"|"devuelto", sessionId: string, command: {exe: string, args: string[]}|null }) => void} [onHandoff]
 */

/** @param {Step} step */
export async function runStep(step) {
  mkdirSync(dirname(step.promptFile), { recursive: true });
  writeFileSync(step.promptFile, step.prompt);
  // Ollama corre por OpenCode (proveedor ollama en opencode.json)
  const exe = step.tool === "ollama" ? EXECUTABLES.opencode() : EXECUTABLES[step.tool]?.();
  if (!exe) {
    const why = step.tool === "ollama" ? "ollama (o OpenCode, que lo ejecuta)" : step.tool;
    return { ok: false, text: "", costUsd: null, durationMs: 0, exitCode: null, error: `${why} no está instalado` };
  }
  const message =
    `Leé el archivo ${step.promptFile} y seguí esas instrucciones al pie de la letra. ` +
    "Es tu tarea completa para este paso.";

  // Sesión de la herramienta: hace falta para que una persona pueda tomar el control y devolverlo.
  // Claude Code acepta un id elegido de antemano; las demás lo informan en su salida.
  // Retomar una sesión anterior (`step.resumeSession`, los chats): la herramienta sigue esa conversación, con todo lo
  // que ya leyó, en vez de arrancar de cero. Solo con las que retoman por id (`canResume`).
  const resumeFrom = step.resumeSession && canResume(step.tool) ? String(step.resumeSession) : null;
  let sessionId = resumeFrom ?? (step.tool === "claude-code" || step.tool === "copilot" ? randomUUID() : null);
  const canHandOff = Boolean(step.stepDir) && HANDOFF_TOOLS.includes(step.tool);
  const started = Date.now();
  let resume = resumeFrom;
  // Después de que una persona tomó el control y lo devolvió, se retoma con el mensaje de cierre
  let closing = false;
  let res;
  let built;
  for (;;) {
    const builder = BUILDERS[step.tool] ?? genericBuilder(step.tool);
    if (!builder) return { ok: false, text: "", costUsd: null, durationMs: 0, exitCode: null, error: `${step.tool} no se puede usar en una sesión (solo desde Consolas)` };
    built = builder({ ...step, sessionId: resume ? null : sessionId, resumeSession: resume }, closing ? CLOSING_MESSAGE : message);
    const { activity } = built;
    const onLine = (line) => {
      const ev = safeJson(line);
      if (!ev) return false;
      sessionId ??= sessionFrom(ev);
      if (step.onActivity) {
        for (const a of activity(ev)) {
          try {
            step.onActivity(a);
          } catch {
            /* la vista en vivo nunca corta el paso */
          }
        }
      }
      // true: la herramienta ya entregó su respuesta final (`exec` no espera más que un rato a que se cierre)
      return Boolean(FINAL_EVENT[step.tool]?.(ev));
    };
    // Se corta solo si ya se sabe qué sesión retomar
    const shouldStop = canHandOff ? () => Boolean(sessionId) && readControl(step.stepDir)?.action === "takeover" : null;
    res = await exec(exe, built.args, { cwd: step.cwd, timeoutMs: step.timeoutMs, idleMs: step.idleMs, logFile: step.logFile, onLine, env: built.env, shouldStop, dropEnv: step.dropEnv });
    if (!res.stopped) break;
    await handOff(step, exe, built.args, sessionId);
    resume = sessionId;
    closing = true;
  }
  const { parse } = built;
  const parsed = parse(res.stdout);
  // OpenCode (y Kilo) esconden la causa detrás de "Unexpected server error … ref": se busca en su registro
  if (parsed.error) parsed.error = withOpencodeCause(parsed.error, step.tool, res.stderr);
  // Modelo local: no tiene costo
  if (isLocalModel(step.model)) parsed.costUsd = 0;
  // Medidor de planes: lo que informó la herramienta en este paso (nunca corta el paso)
  try {
    if (!isLocalModel(step.model)) {
      if (step.tool === "claude-code") recordUsage("claude-code", claudeRateLimit(res.stdout));
      if (step.tool === "codex") recordUsage("codex", codexRateLimits(started));
      if (step.tool === "kiro") recordUsage("kiro", { credits: parsed.credits ?? null });
    }
  } catch {
    /* informativo */
  }
  return {
    ok: res.exitCode === 0 && !parsed.isError,
    text: parsed.text,
    costUsd: parsed.costUsd,
    credits: parsed.credits ?? null,
    // La sesión de la herramienta (para retomarla en el próximo mensaje de un chat); `null` si no la informó
    sessionId: sessionId ?? null,
    // Este paso retomó una sesión anterior (si falló, puede ser porque esa sesión ya no existe)
    resumed: Boolean(resumeFrom),
    // Medición: qué SKILL.md abrió de verdad el agente en este paso
    skillsRead: skillsReadIn(res.stdout),
    durationMs: Date.now() - started,
    exitCode: res.exitCode,
    idle: Boolean(res.idle),
    // Se cortó por el tope de tiempo del paso (la herramienta seguía, pero sin terminar)
    timedOut: Boolean(res.timedOut && !res.idle),
    consoleStorm: res.consoleStorm ?? null,
    error: res.consoleStorm
      ? `${step.tool} empezó a abrir ventanas de consola (${res.consoleStorm.count}); se cortó para que no se trabe la PC. ` +
        `Programas del paso: ${res.consoleStorm.programs.slice(0, 8).map((p) => p.split(" | ")[0]).join(", ") || "sin datos"}`
      : res.idle
      ? `colgado: ${Math.round(step.idleMs / 60000)} min sin ninguna actividad de ${step.tool}; se cortó`
      : res.timedOut
      ? `no terminó en ${Math.round(step.timeoutMs / 60000)} min (seguía trabajando): se cortó por tiempo`
      : parsed.error ??
        (res.exitCode !== 0 ? tailOf(res.stderr) : undefined) ??
        (res.exitCode === 0 && !parsed.isError ? undefined : `${step.tool} terminó sin respuesta (código ${res.exitCode ?? "?"})`),
  };
}

/**
 * Claude Code en solo lectura: leer, el tablero y las integraciones del rol (Notion, Jira…). Sin ellas, Claude rechaza
 * sus herramientas ("permiso no concedido") y, por ejemplo, un analista no puede leer la especificación de Notion.
 */
export function claudeReadOnlyTools(step) {
  return ["Read", "Glob", "Grep", `mcp__${BOARD_MCP}`, ...(step.mcp ?? []).map((m) => `mcp__${m.name}`)].join(",");
}

/** --agent <rol>, si el paso es de un rol del equipo (un chat directo con la herramienta no tiene agente). */
const agentArgs = (step) => (step.agent ? ["--agent", step.agent] : []);
/** Herramientas sin --agent: el paso de un rol empieza indicando dónde están sus instrucciones. */
const roleHint = (step, dir) => (step.agent ? `Tus instrucciones de rol están en ${dir}/${step.agent}.md: leelas primero. ` : "");

const BUILDERS = {
  kiro: (step, message) => {
    // El agente (.kiro/agents/team-<rol>.json) ya trae sus instrucciones, sus MCP y qué herramientas puede usar
    // (solo lectura: sin write ni shell). --trust-all-tools: sin nadie que apruebe, las del agente se usan directo.
    const args = ["chat", "--no-interactive", ...agentArgs(step), "--trust-all-tools", "--output-format", "stream-json"];
    if (step.model) args.push("--model", step.model);
    if (step.resumeSession) args.push("--resume-id", step.resumeSession);
    args.push(message);
    return { args, parse: parseKiro, activity: createKiroActivity() };
  },

  "claude-code": (step, message) => {
    const mcp = join(dirname(step.promptFile), "claude-mcp.json");
    // Solo el tablero + las herramientas asignadas a este rol (strict: no se cuela nada más)
    const servers = { [BOARD_MCP]: boardServer(step.boardRoot, "stdio") };
    for (const m of step.mcp ?? []) servers[m.name] = claudeMcpServer(m);
    writeFileSync(mcp, JSON.stringify({ mcpServers: servers }, null, 2));
    const args = [
      "-p",
      message,
      ...agentArgs(step),
      // stream-json (requiere --verbose en -p): un evento por línea, para ver al agente en vivo
      "--output-format",
      "stream-json",
      "--verbose",
      "--mcp-config",
      mcp,
      "--strict-mcp-config",
      "--add-dir",
      dirname(step.promptFile),
      // Carpetas que el paso puede leer además de la suya (el arquitecto lee el proyecto)
      ...(step.readDirs ?? []).flatMap((d) => ["--add-dir", d]),
    ];
    if (step.resumeSession) args.push("--resume", step.resumeSession);
    else if (step.sessionId) args.push("--session-id", step.sessionId);
    // write: autonomía completa dentro del worktree; read-only: solo lectura + tablero
    if (step.access === "write") args.push("--dangerously-skip-permissions");
    else args.push("--allowedTools", claudeReadOnlyTools(step));
    // Modelo local: Ollama habla el idioma de la API de Anthropic; Claude Code se apunta a ese servidor
    // (experimental: Anthropic no lo soporta oficialmente). Sin costo, así que sin tope de gasto.
    if (isLocalModel(step.model)) {
      args.push("--model", localModelName(step.model));
      const env = { ANTHROPIC_BASE_URL: ollamaUrl(), ANTHROPIC_AUTH_TOKEN: "ollama", ANTHROPIC_API_KEY: "" };
      return { args, parse: parseClaude, activity: claudeActivity, env };
    }
    if (step.model) args.push("--model", step.model);
    if (step.budgetUsd) args.push("--max-budget-usd", step.budgetUsd.toFixed(2));
    return { args, parse: parseClaude, activity: claudeActivity };
  },

  // Modelo local: OpenCode con el proveedor ollama (sin costo: no se informa gasto)
  ollama: (step, message) => {
    const model = step.model ? (step.model.startsWith("ollama/") ? step.model : `ollama/${step.model}`) : null;
    const args = ["run", ...agentArgs(step), "--format", "json", "--dir", step.cwd];
    if (step.access === "write") args.push("--auto");
    if (model) args.push("--model", model);
    if (step.resumeSession) args.push("--session", step.resumeSession);
    args.push(message);
    return { args, parse: (out) => ({ ...parseOpencode(out), costUsd: 0 }), activity: opencodeActivity };
  },

  opencode: (step, message) => {
    const local = isLocalModel(step.model);
    // Modelo local: la tarea va adjunta (un modelo chico se confunde con "leé el archivo X" y a veces lo pisa)
    const order = local
      ? "Tu tarea completa para este paso está en el archivo adjunto: seguila al pie de la letra. No modifiques ese archivo. " +
        "Para leer y escribir archivos del proyecto usá las herramientas (no escribas las llamadas como texto). " +
        "Terminá con la línea RESULTADO que pide la tarea."
      : message;
    // --print-logs: la causa de un "Unexpected server error" solo sale en sus logs (ver opencodeCause)
    const args = ["run", order, ...agentArgs(step), "--format", "json", "--print-logs", "--log-level", "ERROR", "--dir", step.cwd];
    if (step.access === "write") args.push("--auto");
    if (step.model) args.push("--model", step.model);
    if (step.resumeSession) args.push("--session", step.resumeSession);
    // Al final: --file acepta varios valores y se comería el mensaje si fuera después
    if (local) args.push("--file", step.promptFile);
    return { args, parse: parseOpencode, activity: opencodeActivity };
  },

  codex: (step, message) => {
    const args = [
      "exec",
      "--json",
      "--skip-git-repo-check",
      "--cd",
      // Ruta real: el sandbox de Windows no acepta rutas cortas 8.3 (C:\Users\PC-LAP~1\…)
      longPath(step.cwd),
      ...codexSandboxArgs(step),
    ];
    // Tablero + herramientas del rol (los secretos van por variables de entorno, nunca en la línea de comandos)
    const env = {};
    const servers = [[BOARD_MCP, boardServer(step.boardRoot)]];
    // Codex no completa ${VARIABLE} en la dirección (ej. Penpot): sin la clave el servidor no sirve; team build avisa
    // Los que se bajan con npx (ej. Playwright) no arrancan dentro del sandbox de Codex: van ya instalados (mcp-npx.mjs)
    for (const m of step.mcp ?? []) if (!/\$\{[A-Z0-9_]+\}/i.test(m.url ?? "")) servers.push([m.name, codexServer(withOAuthHeader(preinstalledNpx(m)), env)]);
    // approve: sin nadie que apruebe, las herramientas del tablero y del rol se usan directo (si no, Codex las rechaza)
    for (const [name, cfg] of servers) args.push("-c", `mcp_servers.${name}=${toToml({ ...cfg, default_tools_approval_mode: "approve" })}`);
    // Modelo local: proveedor ollama de Codex (--oss) apuntando al servidor del equipo
    if (isLocalModel(step.model)) {
      args.push("--oss", "--local-provider", "ollama", "-m", localModelName(step.model));
      env.CODEX_OSS_BASE_URL = `${ollamaUrl()}/v1`;
    } else if (step.model && step.model !== "auto") args.push("-m", step.model);
    // En Windows, Set-Content/Out-File de PowerShell 5 guardan con BOM (javac y otros compiladores lo rechazan)
    const files = isWin ? " Para crear o modificar archivos usá apply_patch, no Set-Content ni Out-File (en Windows agregan BOM)." : "";
    // Imágenes adjuntas en un chat: como imagen del mensaje (con "=" para que no se coma el texto que sigue)
    for (const img of step.images ?? []) args.push(`--image=${longPath(img)}`);
    args.push(`${roleHint(step, ".codex/agents")}${message}${files}`);
    if (step.resumeSession) return { args: codexResumeArgs(args, step.resumeSession, message), parse: parseCodex, activity: codexActivity, env };
    // Búsqueda web (el arquitecto verifica cómo se usan hoy las librerías): opción global, va antes de exec
    if (step.webSearch) args.unshift("--search");
    return { args, parse: parseCodex, activity: codexActivity, env };
  },

  copilot: (step, message) => {
    // Agente del rol: .github/agents/team-<rol>.agent.md (lo genera team build). Tablero + MCP del rol solo para este
    // paso (--additional-mcp-config). Sin nadie que apruebe: --allow-all-tools; solo lectura: sin terminal ni escritura.
    const mcp = join(dirname(step.promptFile), "copilot-mcp.json");
    const servers = { [BOARD_MCP]: { type: "local", ...boardServer(step.boardRoot), tools: ["*"] } };
    for (const m of step.mcp ?? []) servers[m.name] = copilotServer(m);
    writeFileSync(mcp, JSON.stringify({ mcpServers: servers }, null, 2));
    const args = [
      "-p",
      message,
      "--output-format",
      "json",
      "--no-auto-update",
      ...agentArgs(step),
      "--additional-mcp-config",
      `@${mcp}`,
      "--add-dir",
      dirname(step.promptFile),
      ...(step.readDirs ?? []).flatMap((d) => ["--add-dir", d]),
      "--allow-all-tools",
    ];
    if (step.access !== "write") args.push("--deny-tool", "shell", "--deny-tool", "write");
    if (step.model) args.push("--model", step.model);
    if (step.resumeSession) args.push("--resume", step.resumeSession);
    else if (step.sessionId) args.push("--session-id", step.sessionId);
    return { args, parse: parseCopilot, activity: copilotActivity };
  },

  cursor: (step, message) => {
    // Sin intervención humana: --trust (no pregunta si confía en la carpeta) y --approve-mcps
    // (no pide permiso para el tablero ni las herramientas). Sin --force no modifica archivos.
    const args = [
      "-p",
      `${roleHint(step, ".cursor/agents")}${message}`,
      "--output-format",
      "stream-json",
      "--workspace",
      step.cwd,
      "--trust",
      "--approve-mcps",
    ];
    // MCP del rol como plugin del paso: Cursor solo lee .cursor/mcp.json en la raíz del repo git, y el
    // proyecto puede ser una subcarpeta (monorepo). Igual que --mcp-config en Claude: tablero + las del rol.
    const plugin = join(dirname(step.promptFile), "opensoma");
    mkdirSync(join(plugin, ".cursor-plugin"), { recursive: true });
    writeFileSync(
      join(plugin, ".cursor-plugin", "plugin.json"),
      JSON.stringify({ name: "opensoma", description: "Herramientas MCP del equipo para este paso", version: "1.0.0" }, null, 2),
    );
    const servers = { [BOARD_MCP]: boardServer(step.boardRoot) };
    // auth: tool (ej. Figma): el acceso lo guardó `cursor-agent mcp login` para el servidor del .cursor/mcp.json del
    // proyecto; si también viniera en el plugin, Cursor usaría el del plugin, que no tiene sesión
    for (const m of step.mcp ?? []) if (m.auth !== "tool") servers[m.name] = cursorServer(withOAuthHeader(m));
    writeFileSync(join(plugin, "mcp.json"), JSON.stringify({ mcpServers: servers }, null, 2));
    args.push("--plugin-dir", plugin);
    // --force: sin --force Cursor pide permiso por cada herramienta (MCP incluido) y, sin nadie que responda, las rechaza.
    // Solo lectura: modo ask (lee y usa MCP, pero no puede escribir archivos). Probado en Cursor 2026.09.
    if (step.access === "write") args.push("--force");
    else args.push("--force", "--mode", "ask");
    if (step.model) args.push("--model", step.model);
    if (step.resumeSession) args.push("--resume", step.resumeSession);
    return { args, parse: parseCursor, activity: cursorActivity };
  },
};

/**
 * Sandbox de `codex exec`, sin nadie que apruebe (approval never). Escribir: sandbox del espacio de trabajo con red
 * (Maven, npm…); solo lectura: sandbox read-only. En Windows el sandbox "unelevated" deja leer y, si corresponde,
 * escribir en la carpeta (el predeterminado bloquea todo sin una instalación como admin).
 *
 * Entrega (publicar la rama, abrir el PR, enviar): sin sandbox, como los roles de escritura de Claude Code y Cursor.
 * El sandbox no deja escribir el .git cuando el proyecto es una subcarpeta del repositorio ("FETCH_HEAD: Permission
 * denied") y en Windows tampoco deja a git abrir sus canales ("couldn't create signal pipe, Win32 error 5"): sin eso
 * no hay fetch ni push. Probado con Codex 0.163.
 *
 * Contenedores (hostAccess: el equipo usa Docker/Podman/Kubernetes, ver engine → needsHostAccess): tampoco con sandbox,
 * que no deja llegar al daemon de Docker. Así se puede elegir Codex para esos roles (ej. para no gastar el plan de
 * Claude) sin que se trabe.
 *
 * Escribir, además, en las **carpetas de descargas de las herramientas de armado** (`buildCaches`): el sandbox solo deja
 * escribir en la carpeta de trabajo, y Maven, Gradle, npm o pip guardan lo que bajan en la carpeta de la persona. Sin
 * eso, la primera dependencia nueva fallaba («AccessDeniedException: C:\Users\…\.m2\repository\…»), el agente no
 * podía compilar ni probar y dejaba la tarea trabada. (Solo en Linux y macOS: ver abajo.)
 * @param {{ access: "read-only"|"write", delivery?: boolean, hostAccess?: boolean }} step
 * @param {boolean} [win]
 * @param {string[]} [caches]
 */
export function codexSandboxArgs(step, win = isWin, caches = buildCaches()) {
  if (step.access === "write" && (step.delivery || step.hostAccess)) return ["--sandbox", "danger-full-access", "-c", 'approval_policy="never"'];
  const args = ["--sandbox", step.access === "write" ? "workspace-write" : "read-only", "-c", 'approval_policy="never"'];
  if (win) args.push("-c", 'windows.sandbox="unelevated"');
  if (step.access === "write") {
    args.push("-c", "sandbox_workspace_write.network_access=true");
    // En Windows no: su sandbox prepara cada carpeta que se le suma, y con las de descargas (miles de archivos) los
    // comandos del agente quedaban sin responder. Ahí, si el sandbox frena una descarga, el paso se repite sin sandbox
    // (ver `SANDBOX_BLOCK_TEXT` en engine.mjs)
    if (!win) for (const dir of caches) args.push("--add-dir", dir);
  }
  return args;
}

/**
 * Las carpetas donde las herramientas de armado guardan lo que bajan (dependencias, envoltorios, cachés), de las que
 * existen en esta PC. No son del proyecto ni de un lenguaje en particular: es la lista de las conocidas.
 * @param {string} [home]
 * @param {Record<string, string|undefined>} [env]
 * @returns {string[]}
 */
export function buildCaches(home = homedir(), env = process.env) {
  const local = env.LOCALAPPDATA || null;
  const dirs = [
    [home, ".m2"],
    [home, ".gradle"],
    [home, ".ivy2"],
    [home, ".sbt"],
    [home, ".npm"],
    [home, ".pnpm-store"],
    [home, ".yarn"],
    [home, ".cache"],
    [home, ".cargo"],
    [home, ".rustup"],
    [home, ".nuget", "packages"],
    [home, ".dotnet"],
    [home, "go", "pkg"],
    [home, ".pub-cache"],
    [home, ".composer"],
    [home, ".gem"],
    [home, ".bundle"],
    ...(local ? [[local, "npm-cache"], [local, "pnpm"], [local, "Yarn"], [local, "pip"], [local, "NuGet"], [local, "go-build"]] : []),
  ].map((parts) => join(...parts));
  return dirs.filter((d) => existsSync(d)).map((d) => longPath(d));
}

/** `codex exec resume <id> <mensaje>` con la misma configuración (-c) y modelo que el paso. */
function codexResumeArgs(args, sessionId, message) {
  const out = ["exec", "resume", sessionId, "--json", "--skip-git-repo-check"];
  const sandbox = args[args.indexOf("--sandbox") + 1];
  out.push("-c", `sandbox_mode="${sandbox}"`);
  args.forEach((a, i) => {
    if (a === "-c" || a === "-m") out.push(a, args[i + 1]);
  });
  out.push(message);
  return out;
}

/**
 * Espera a la persona que tomó el control: anota cómo retomar la sesión en una terminal y vuelve cuando la devuelve.
 */
async function handOff(step, exe, headlessArgs, sessionId) {
  const command = interactiveCommand(step, exe, headlessArgs, sessionId);
  const info = { tool: step.tool, sessionId, cwd: step.cwd, command };
  writeHandoff(step.stepDir, { status: "persona", ...info });
  step.onHandoff?.({ status: "persona", sessionId, command });
  while (readControl(step.stepDir)?.action !== "return") await new Promise((r) => setTimeout(r, HANDOFF_POLL_MS));
  clearControl(step.stepDir);
  writeHandoff(step.stepDir, { status: "devuelto", ...info });
  step.onHandoff?.({ status: "devuelto", sessionId, command });
}

const HANDOFF_POLL_MS = Number(process.env.OPENSOMA_HANDOFF_POLL_MS) || 1000;

/**
 * Servidor MCP del team.yaml en formato Claude Code, sin escribir secretos en disco:
 * `NOTION_TOKEN: ${NOTION_TOKEN}` se omite (el proceso lo hereda del entorno);
 * cualquier otro `${VAR}` queda como está y Claude Code lo expande al arrancar.
 */
export function claudeMcpServer(server) {
  const m = withOAuthHeader(server);
  if (m.url) return { type: "http", url: m.url, ...(Object.keys(m.headers).length ? { headers: m.headers } : {}) };
  const env = Object.fromEntries(Object.entries(m.env).filter(([k, v]) => v !== `\${${k}}`));
  return { type: "stdio", command: m.command, args: m.args, ...(Object.keys(env).length ? { env } : {}) };
}

/**
 * Servidor MCP del team.yaml en formato Copilot CLI, sin escribir secretos en disco:
 * `KEY: ${KEY}` se omite (el proceso lo hereda del entorno); el resto queda como está.
 */
export function copilotServer(server) {
  const m = withOAuthHeader(server);
  if (m.url) return { type: "http", url: m.url, ...(Object.keys(m.headers).length ? { headers: m.headers } : {}), tools: ["*"] };
  const env = Object.fromEntries(Object.entries(m.env).filter(([k, v]) => v !== `\${${k}}`));
  return { type: "local", command: m.command, args: m.args, ...(Object.keys(env).length ? { env } : {}), tools: ["*"] };
}

/** Servidor MCP del tablero (nativo de opensoma). Se reexporta para quien lo usaba desde acá. */
export { boardServer };

/**
 * Servidor MCP del team.yaml en formato Codex (config.toml), sin secretos en la línea de comandos:
 * `${VAR}` se pasa como variable de entorno (env_vars, bearer_token_env_var, env_http_headers).
 * @param {Record<string,string>} env  variables extra para el proceso de Codex (se completan acá)
 */
export function codexServer(m, env = {}) {
  const ref = (v) => String(v).match(/^\$\{([A-Za-z0-9_]+)\}$/)?.[1] ?? null;
  if (m.url) {
    const out = { url: m.url };
    const literal = {};
    const fromEnv = {};
    for (const [k, v] of Object.entries(m.headers ?? {})) {
      const bearer = /^authorization$/i.test(k) ? String(v).match(/^Bearer \$\{([A-Za-z0-9_]+)\}$/)?.[1] : null;
      if (bearer) out.bearer_token_env_var = bearer;
      else if (ref(v)) fromEnv[k] = ref(v);
      else literal[k] = v;
    }
    if (Object.keys(literal).length) out.http_headers = literal;
    if (Object.keys(fromEnv).length) out.env_http_headers = fromEnv;
    return out;
  }
  const out = { command: m.command, args: m.args ?? [] };
  const literal = {};
  const pass = [];
  for (const [k, v] of Object.entries(m.env ?? {})) {
    const r = ref(v);
    if (!r) literal[k] = v;
    else {
      // KEY: ${OTRA} → el proceso de Codex recibe KEY con el valor de OTRA y se la pasa al servidor
      if (r !== k && process.env[r] !== undefined) env[k] = process.env[r];
      pass.push(k);
    }
  }
  if (Object.keys(literal).length) out.env = literal;
  if (pass.length) out.env_vars = pass;
  return out;
}

/** Valor JS → TOML en línea (para `codex -c clave=valor`). */
export function toToml(v) {
  if (Array.isArray(v)) return `[${v.map(toToml).join(", ")}]`;
  if (v && typeof v === "object") return `{ ${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)} = ${toToml(x)}`).join(", ")} }`;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return JSON.stringify(String(v));
}

// ─── Resultado final ────────────────────────────────────────────────────────

/** Codex exec --json: un evento por línea; el texto final es el último agent_message. */
export function parseCodex(stdout) {
  const messages = [];
  let error;
  let usage = null;
  for (const line of stdout.split(/\r?\n/)) {
    const ev = safeJson(line);
    if (!ev) continue;
    if (ev.type === "item.completed" && ev.item?.type === "agent_message" && ev.item.text?.trim()) messages.push(ev.item.text.trim());
    if (ev.type === "turn.completed") usage = ev.usage ?? null;
    if (ev.type === "turn.failed") error = String(ev.error?.message ?? "Codex no pudo terminar el paso");
    if (ev.type === "error") error = String(ev.message ?? ev.error?.message ?? "error de Codex");
  }
  return { text: messages.join("\n"), costUsd: null, usage, isError: Boolean(error) || !usage, error: error ?? (usage ? undefined : "Codex terminó sin completar el paso") };
}

function parseClaude(stdout) {
  const j = lastJson(stdout, (e) => e.type === "result") ?? lastJson(stdout);
  if (!j) return { text: stdout.trim(), costUsd: null, isError: true, error: "respuesta de Claude Code no es JSON" };
  return {
    text: String(j.result ?? ""),
    costUsd: typeof j.total_cost_usd === "number" ? j.total_cost_usd : null,
    isError: Boolean(j.is_error),
    error: j.is_error ? String(j.result ?? j.subtype ?? "error") : undefined,
  };
}

// ─── Adaptador genérico (herramientas del catálogo) ───────────────────────────

/**
 * Arma el paso de una herramienta del catálogo a partir de su descripción (src/tools/catalog.mjs): sus flags para
 * correr sin intervención, solo lectura o escritura, modelo, retomar y MCP. null si no tiene modo sin intervención.
 * @param {string} id
 */
export function genericBuilder(id) {
  const tool = catalogTool(id);
  const h = tool?.headless;
  if (!h) return null;
  const fill = (arr, vars) => (arr ?? []).map((a) => a.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? ""));
  return (step, message) => {
    // Sin modo de solo lectura propio: se le pide en la orden (el rol igual no tiene permiso de escribir)
    const readOnlyAsk = step.access !== "write" && !h.readOnly ? "Este paso es de solo lectura: no modifiques archivos del proyecto. " : "";
    const prompt = `${roleHint(step, ".agents/opensoma")}${readOnlyAsk}${message}`;
    const args = fill(h.base, { prompt });
    // Sin modo de solo lectura propio, el rol de solo lectura también va con la aprobación automática (y el pedido en la
    // orden): sin ella la herramienta rechaza todo permiso, también el del tablero (Kilo: "run ended with an
    // auto-rejected permission; pass --auto"), y no puede trabajar sola
    if (step.access === "write" || !h.readOnly) args.push(...(h.write ?? []));
    else args.push(...h.readOnly);
    const model = step.model && step.model !== "auto" ? step.model : h.defaultModel;
    if (model && h.model) args.push(...fill(h.model, { model }));
    if (step.resumeSession && h.resume) args.push(...fill(h.resume, { session: step.resumeSession }));
    // MCP por paso (formato de Claude Code): el tablero + las integraciones del rol
    if (tool.mcp?.arg) {
      const file = join(dirname(step.promptFile), `${id}-mcp.json`);
      const servers = { [BOARD_MCP]: boardServer(step.boardRoot, "stdio") };
      for (const m of step.mcp ?? []) servers[m.name] = claudeMcpServer(m);
      writeFileSync(file, JSON.stringify({ mcpServers: servers }, null, 2));
      args.push(...fill(tool.mcp.arg, { file }));
    }
    const env = tool.mcp?.contentEnv ? remoteMcpContent(tool.mcp.contentEnv, step.mcp)
      : tool.mcp?.format === "vibe" ? vibeMcpServers(tool.mcp.env, step.boardRoot, step.mcp)
      : undefined;
    // Derivadas de OpenCode (Kilo Code): mismos eventos, se leen con el lector de OpenCode
    if (h.output === "opencode") return { args, env, parse: parseOpencode, activity: opencodeActivity };
    return { args, env, parse: (out) => parseGeneric(out, h.output), activity: genericActivity };
  };
}

/**
 * Servidores MCP remotos del rol, con sus encabezados ya completados, en la variable de configuración de la herramienta.
 * Kilo (7.8) no completa `{env:…}` en los encabezados: con la referencia en kilo.json el servidor queda sin acceso y
 * el agente no ve sus herramientas (el analista con Notion buscaba la especificación por el disco hasta que lo
 * cortaban). Por la variable (KILO_CONFIG_CONTENT, que Kilo suma a su kilo.json) la clave queda en la memoria del
 * proceso, nunca en un archivo.
 * @param {string} name  la variable
 * @param {object[]|undefined} servers  los MCP del rol (team.yaml)
 * @returns {Record<string, string>|undefined}
 */
export function remoteMcpContent(name, servers) {
  const fill = (v) => String(v).replace(/\$\{([A-Z0-9_]+)\}/gi, (_, k) => process.env[k] ?? "");
  const mcp = {};
  for (const m of (servers ?? []).map(withOAuthHeader)) {
    if (!m.url || !Object.keys(m.headers ?? {}).length) continue;
    mcp[m.name] = { type: "remote", url: fill(m.url), enabled: true, headers: Object.fromEntries(Object.entries(m.headers).map(([k, v]) => [k, fill(v)])) };
  }
  return Object.keys(mcp).length ? { [name]: JSON.stringify({ mcp }) } : undefined;
}

/**
 * El tablero y los MCP del rol en el formato de Mistral Vibe ([{ name, transport, … }]), para la variable que lee
 * (VIBE_MCP_SERVERS). Vibe no acepta un archivo por paso ni lee un JSON del proyecto; por la variable, además, las
 * claves de los encabezados quedan en la memoria del proceso y no en disco.
 * @param {string} name  la variable
 * @param {string} boardRoot
 * @param {object[]|undefined} servers  los MCP del rol (team.yaml)
 * @returns {Record<string, string>}
 */
export function vibeMcpServers(name, boardRoot, servers) {
  const fill = (v) => String(v).replace(/\$\{([A-Z0-9_]+)\}/gi, (_, k) => process.env[k] ?? "");
  const board = boardServer(boardRoot, "stdio");
  const list = [{ name: BOARD_MCP, transport: "stdio", command: board.command, args: board.args, ...(board.env ? { env: board.env } : {}) }];
  for (const m of (servers ?? []).map(withOAuthHeader)) {
    if (m.url) {
      const headers = Object.fromEntries(Object.entries(m.headers ?? {}).map(([k, v]) => [k, fill(v)]));
      list.push({ name: m.name, transport: "streamable-http", url: fill(m.url), ...(Object.keys(headers).length ? { auth: { type: "static", headers } } : {}) });
    } else {
      // KEY: ${KEY} no hace falta: el servidor hereda el entorno del paso
      const env = Object.fromEntries(Object.entries(m.env ?? {}).filter(([k, v]) => v !== `\${${k}}`).map(([k, v]) => [k, fill(v)]));
      list.push({ name: m.name, transport: "stdio", command: m.command, args: m.args ?? [], ...(Object.keys(env).length ? { env } : {}) });
    }
  }
  return { [name]: JSON.stringify(list) };
}

const TEXT_KEYS = ["result", "response", "text", "output", "final", "answer", "content", "message"];

/**
 * Respuesta final de una herramienta del catálogo. Cada una arma su JSON distinto: se busca, del último evento hacia
 * atrás, un campo de texto conocido (result, response, text…) en el evento o en su `result`; si no hay, se juntan los
 * mensajes del asistente; y si no es JSON, la salida tal cual.
 * @param {string} stdout
 * @param {"jsonl"|"json"|"text"} [mode]
 */
export function parseGeneric(stdout, mode = "jsonl") {
  const raw = String(stdout ?? "");
  if (mode === "text") return { text: raw.trim(), costUsd: null, isError: false };
  const objs = [];
  const trimmed = raw.trim();
  // Un arreglo: la conversación entera (Mistral Vibe con --output json)
  let whole = safeJson(trimmed);
  if (!whole && trimmed.startsWith("[")) try { whole = JSON.parse(trimmed); } catch {}
  if (Array.isArray(whole)) objs.push(...whole.filter((o) => o && typeof o === "object"));
  else if (whole && typeof whole === "object") objs.push(whole);
  else for (const line of raw.split(/\r?\n/)) {
    const ev = safeJson(line);
    if (ev && typeof ev === "object") objs.push(ev);
  }
  if (!objs.length) return { text: raw.trim(), costUsd: null, isError: false };
  const str = (v) => (typeof v === "string" && v.trim() ? v : null);
  let text = null;
  let isError = false;
  let error;
  let costUsd = null;
  for (const o of [...objs].reverse()) {
    const r = o.result && typeof o.result === "object" ? o.result : o;
    const done = o.type === "result" || o.event === "result" || o.type === "final" || r.status !== undefined || o === objs.at(-1);
    if (!done) continue;
    for (const k of TEXT_KEYS) {
      text = str(r[k]) ?? str(o[k]);
      if (text) break;
    }
    if (r.is_error === true || o.is_error === true || /^(error|failed|failure)$/i.test(String(r.status ?? ""))) {
      isError = true;
      error = str(r.error?.message) ?? str(r.error) ?? str(o.error) ?? text ?? "la herramienta informó un error";
    }
    const c = r.total_cost_usd ?? r.cost_usd ?? o.total_cost_usd;
    if (typeof c === "number") costUsd = c;
    if (text || isError) break;
  }
  if (!text) {
    // Mensajes del asistente por partes (delta) o completos
    const parts = objs
      .filter((o) => o.role === "assistant" || o.type === "assistant" || (o.type === "message" && o.role !== "user"))
      .map((o) => {
        const blocks = Array.isArray(o.content) ? o.content : Array.isArray(o.message?.content) ? o.message.content : null;
        return str(o.content) ?? str(o.text) ?? str(o.delta) ?? (blocks ? blocks.filter((c) => c?.type === "text").map((c) => c.text).join("") : null);
      })
      .filter(Boolean);
    text = parts.join("").trim() || null;
  }
  return { text: text ?? "", costUsd, isError: isError && !text ? true : isError, error };
}

/** Lo que hace en vivo una herramienta del catálogo: herramientas que usa y texto, con los nombres de campo más comunes. */
export function genericActivity(ev) {
  if (!ev || typeof ev !== "object") return [];
  // Formato de Claude Code (CodeBuddy, OpenClaude…)
  if (ev.type === "assistant" && Array.isArray(ev.message?.content)) return claudeActivity(ev);
  const step = ev.step_update ?? ev;
  const toolName = step.tool_name ?? step.tool_info?.name ?? (typeof step.tool === "string" ? step.tool : step.tool?.name) ?? (/tool/i.test(String(ev.type ?? "")) ? step.name : null);
  if (toolName) return [{ kind: "tool", text: `${toolName} ${describeToolInput(step.tool_info?.parameters ?? step.input ?? step.args ?? step.parameters ?? step.arguments)}`.trim() }];
  const text = typeof step.text_delta === "string" ? null : step.role === "assistant" || ev.type === "message" || ev.type === "text" ? (step.content ?? step.text) : null;
  return typeof text === "string" && text.trim() ? textActivity(text) : [];
}

/** OpenCode --format json emite un evento JSON por línea. */
function parseOpencode(stdout) {
  const texts = [];
  let cost = 0;
  let sawCost = false;
  let error;
  for (const line of stdout.split(/\r?\n/)) {
    const ev = safeJson(line);
    if (!ev) continue;
    const part = ev.part ?? ev.properties?.part;
    if (part?.type === "text" && typeof part.text === "string") texts.push(part.text);
    const c = part?.cost ?? ev.cost ?? ev.properties?.info?.cost;
    if (typeof c === "number" && (part?.type === "step-finish" || ev.type === "step_finish")) {
      cost += c;
      sawCost = true;
    }
    if (ev.type === "error") error = JSON.stringify(ev.error ?? ev).slice(0, 400);
  }
  return { text: texts.join("\n").trim(), costUsd: sawCost ? cost : null, isError: Boolean(error), error };
}

/**
 * OpenCode responde los errores internos con {"name":"UnknownError","data":{"message":"Unexpected server error. Check
 * server logs for details.","ref":"err_…"}} y la causa real queda solo en su registro, en la línea con ese ref:
 *   … message=failed ref=err_7c722a83 error="ProviderModelNotFoundError: Model not found: openrouter/… Did you mean: …"
 * Con el mensaje genérico el motor no sabe qué pasó (un modelo gratis que OpenRouter retiró se reintentaba 3 veces
 * y la sesión fallaba sin pasar al respaldo); con la causa, "Model not found" es un error de configuración.
 * @param {string} error  el error que leyó parseOpencode
 * @param {string} logText  el final del registro de la herramienta
 * @returns {string|null}  la causa (primera línea), o null si no está
 */
export function opencodeCause(error, logText) {
  const ref = String(error ?? "").match(/"ref"\s*:\s*"(err_[\w-]+)"/)?.[1];
  if (!ref) return null;
  const line = String(logText ?? "").split(/\r?\n/).reverse().find((l) => l.includes(`ref=${ref}`));
  const cause = line?.match(/\berror="((?:[^"\\]|\\.)*)"/)?.[1];
  return cause ? cause.split("\\n")[0].replace(/\\"/g, '"').trim().slice(0, 400) : null;
}

/**
 * Registro de OpenCode o de Kilo (su derivada): ~/.local/share/<app>/log/opencode.log, también en Windows. MiMo Code
 * escribe un archivo por corrida: su causa sale solo por stderr (--print-logs).
 */
function opencodeLogFile(tool) {
  const app = tool === "kilocode" ? "kilo" : "opencode";
  return join(process.env.XDG_DATA_HOME || join(homedir(), ".local", "share"), app, "log", "opencode.log");
}

function withOpencodeCause(error, tool, stderr) {
  if (!/"ref"\s*:\s*"err_/.test(String(error))) return error;
  const label = (cause) => `${cause} (${tool}, ${String(error).match(/err_[\w-]+/)[0]})`;
  // Con --print-logs la línea sale por stderr (la 1.19 ya no la escribe en el archivo); las versiones viejas, al archivo
  const fromStderr = opencodeCause(error, stderr);
  if (fromStderr) return label(fromStderr);
  try {
    // Solo el final: el registro crece sin tope (decenas de MB) y el error es de recién
    const fd = openSync(opencodeLogFile(tool), "r");
    try {
      const size = fstatSync(fd).size;
      const len = Math.min(size, 2 * 1024 * 1024);
      const buf = Buffer.alloc(len);
      readSync(fd, buf, 0, len, size - len);
      const cause = opencodeCause(error, buf.toString("utf8"));
      return cause ? label(cause) : error;
    } finally {
      closeSync(fd);
    }
  } catch {
    return error;
  }
}

/** Kiro stream-json (eventos ACP): runFinished trae el texto final; metadata, los créditos gastados. */
export function parseKiro(stdout) {
  let finished = null;
  let runError = null;
  let credits = 0;
  let sawCredits = false;
  const chunks = [];
  for (const line of stdout.split(/\r?\n/)) {
    const ev = safeJson(line);
    if (!ev) continue;
    if (ev.type === "runFinished") finished = ev.data ?? {};
    // Error del servicio de Kiro (límite mensual, throttling…): llega como runError y no hay runFinished
    if (ev.type === "runError") runError = String(ev.data?.message ?? "error de Kiro");
    if (ev.type === "sessionUpdate" && ev.data?.update?.sessionUpdate === "agent_message_chunk") chunks.push(ev.data.update.content?.text ?? "");
    for (const u of ev.data?.meteringUsage ?? []) {
      if (typeof u?.value === "number") {
        credits += u.value;
        sawCredits = true;
      }
    }
  }
  const text = String(finished?.finalText ?? chunks.join("")).trim();
  const ok = finished ? finished.status === "success" : false;
  return {
    text,
    costUsd: null,
    credits: sawCredits ? credits : null,
    isError: !ok,
    error: ok
      ? undefined
      : runError
        ? `Kiro: ${runError.replace(/^Internal error \(code -?\d+\):\s*/i, "").slice(0, 300)}`
        : finished
          ? `Kiro terminó con ${finished.status ?? "error"} (${finished.stopReason ?? "sin motivo"}): ${text.slice(0, 300)}`
          : undefined,
  };
}

function parseCursor(stdout) {
  const j = lastJson(stdout, (e) => e.type === "result") ?? lastJson(stdout);
  if (!j) return { text: stdout.trim(), costUsd: null, isError: false };
  // El `result` de Cursor pega los mensajes sin salto de línea ("…paso.RESULTADO: ok"): se arma con
  // cada mensaje en su línea, así `PARA: <rol>` y `RESULTADO:` quedan solos como espera el orquestador.
  const messages = [];
  for (const line of stdout.split(/\r?\n/)) {
    const ev = safeJson(line);
    if (ev?.type !== "assistant") continue;
    const t = (ev.message?.content ?? []).filter((c) => c.type === "text").map((c) => c.text).join("");
    if (t.trim()) messages.push(t.trim());
  }
  return {
    text: messages.length ? messages.join("\n") : String(j.result ?? j.text ?? ""),
    costUsd: null,
    isError: Boolean(j.is_error),
    error: j.is_error ? String(j.result) : undefined,
  };
}

/**
 * ¿Esta herramienta puede retomar una sesión anterior por su id? (las mismas con las que se puede tomar el control).
 * Las del adaptador genérico arrancan siempre de cero.
 */
export function canResume(tool) {
  return HANDOFF_TOOLS.includes(tool);
}

// ─── Actividad en vivo: evento de la herramienta → [{ kind, text }] ─────────

/** Resumen corto de los parámetros de una herramienta (archivo, comando, patrón…). */
export function describeToolInput(input) {
  if (!input || typeof input !== "object") return "";
  const pick =
    input.file_path ?? input.filePath ?? input.path ?? input.command ?? input.pattern ??
    input.query ?? input.url ?? input.skill ?? input.description ?? input.title ?? input.id ?? "";
  return String(pick).replace(/\s+/g, " ").slice(0, 160);
}

function textActivity(text) {
  const t = String(text ?? "").trim();
  return t ? [{ kind: "text", text: t.slice(0, 600) }] : [];
}

/** Claude Code stream-json: assistant.message.content[] con text / tool_use. */
export function claudeActivity(ev) {
  if (ev.type !== "assistant") return [];
  const out = [];
  for (const c of ev.message?.content ?? []) {
    if (c.type === "text") out.push(...textActivity(c.text));
    if (c.type === "tool_use") out.push({ kind: "tool", text: `${c.name} ${describeToolInput(c.input)}`.trim() });
  }
  return out;
}

/**
 * Copilot CLI --output-format json: el texto final es el último assistant.message (fase final_answer); al final un
 * evento result con la sesión, el código de salida y los premium requests usados.
 */
export function parseCopilot(stdout) {
  let final = null;
  let last = null;
  let result = null;
  let error;
  for (const line of stdout.split(/\r?\n/)) {
    const ev = safeJson(line);
    if (!ev) continue;
    if (ev.type === "assistant.message" && ev.data?.content?.trim()) {
      last = ev.data.content.trim();
      if (ev.data.phase === "final_answer") final = last;
    }
    if (ev.type === "result") result = ev;
    if (/(^|\.)error$/.test(ev.type ?? "")) error = String(ev.data?.message ?? ev.message ?? "error de Copilot");
  }
  const text = final ?? last ?? "";
  const failed = !result || result.exitCode !== 0;
  return {
    text,
    costUsd: null,
    credits: typeof result?.usage?.premiumRequests === "number" ? result.usage.premiumRequests : null,
    isError: failed || (Boolean(error) && !text),
    error: error ?? (failed ? "Copilot terminó sin completar el paso" : undefined),
  };
}

/** Copilot CLI: herramientas que usa (tool.execution_start) y lo que va diciendo (assistant.message). */
export function copilotActivity(ev) {
  if (ev.type === "tool.execution_start") {
    const a = ev.data?.arguments ?? {};
    const what = a.command ?? a.path ?? a.file_path ?? a.pattern ?? a.title ?? "";
    return [{ kind: "tool", text: `${ev.data?.toolTitle ?? ev.data?.toolName ?? "herramienta"} ${String(what)}`.trim() }];
  }
  if (ev.type === "assistant.message" && ev.data?.content?.trim()) return textActivity(ev.data.content);
  return [];
}

/** OpenCode --format json: eventos text / tool_use con su part. */
export function opencodeActivity(ev) {
  const part = ev.part ?? ev.properties?.part;
  if (!part) return [];
  if (part.type === "text" && ev.type === "text") return textActivity(part.text);
  if (part.type === "tool" && ev.type === "tool_use") {
    return [{ kind: "tool", text: `${part.tool} ${describeToolInput(part.state?.input)}`.trim() }];
  }
  return [];
}

/**
 * Kiro stream-json: herramientas que usa. Kiro avisa cada una al empezar (tool_call) y al terminar
 * (tool_call_update): se muestra una sola vez. Los mensajes llegan en pedacitos: se ven en el resumen del paso.
 */
export function createKiroActivity() {
  const seen = new Set();
  return (ev) => {
    if (ev.type === "runError") return [{ kind: "text", text: `Kiro: ${String(ev.data?.message ?? "error").slice(0, 300)}` }];
    const u = ev.type === "sessionUpdate" ? ev.data?.update : null;
    if (!u || !/^tool_call/.test(u.sessionUpdate ?? "") || !u.title) return [];
    if (u.toolCallId && seen.has(u.toolCallId)) return [];
    if (u.toolCallId) seen.add(u.toolCallId);
    return [{ kind: "tool", text: String(u.title).replace(/^Running:\s*/i, "").slice(0, 200) }];
  };
}

/** Codex exec --json: comandos, cambios de archivos, herramientas MCP y mensajes. */
export function codexActivity(ev) {
  const it = ev.item;
  if (!it) return [];
  if (ev.type === "item.started" && it.type === "command_execution") {
    // Codex en Windows envuelve cada comando en powershell.exe -Command "...": se muestra solo el comando
    const cmd = String(it.command ?? "").replace(/^"?[^"]*powershell(\.exe)?"?\s+-Command\s+/i, "").replace(/^"|"$/g, "");
    return [{ kind: "tool", text: `$ ${cmd.replace(/\s+/g, " ").slice(0, 200)}` }];
  }
  if (ev.type === "item.started" && it.type === "mcp_tool_call") return [{ kind: "tool", text: `${it.server ?? "mcp"}.${it.tool ?? ""} ${describeToolInput(it.arguments)}`.trim() }];
  if (ev.type === "item.completed" && it.type === "file_change") {
    return (it.changes ?? []).map((c) => ({ kind: "tool", text: `${c.kind === "add" ? "crea" : c.kind === "delete" ? "borra" : "edita"} ${c.path ?? ""}`.trim() }));
  }
  if (ev.type === "item.completed" && it.type === "agent_message") return textActivity(it.text);
  return [];
}

/** Cursor stream-json: assistant (texto) y tool_call started. */
export function cursorActivity(ev) {
  if (ev.type === "assistant") return claudeActivity(ev);
  if (ev.type === "tool_call" && ev.subtype === "started") {
    const call = ev.tool_call ?? {};
    const name = Object.keys(call)[0] ?? "tool";
    return [{ kind: "tool", text: `${name.replace(/ToolCall$/, "")} ${describeToolInput(call[name]?.args)}`.trim() }];
  }
  return [];
}

// ─── Utilidades ─────────────────────────────────────────────────────────────

function safeJson(s) {
  const t = String(s).trim();
  if (!t.startsWith("{")) return null;
  try {
    return JSON.parse(t);
  } catch {
    return null;
  }
}

function lastJson(stdout, pred = () => true) {
  const whole = safeJson(stdout);
  if (whole && pred(whole)) return whole;
  for (const l of stdout.split(/\r?\n/).reverse()) {
    const j = safeJson(l);
    if (j && pred(j)) return j;
  }
  return null;
}

function longPath(p) {
  try {
    return realpathSync.native(p);
  } catch {
    return p;
  }
}

function tailOf(text) {
  return (text || "").trim().split(/\r?\n/).slice(-6).join("\n") || undefined;
}

/** Entorno para las herramientas: sin la marca de opensoma (Electron como Node), que no es para ellas. */
function toolEnv() {
  const e = { ...process.env };
  delete e.ELECTRON_RUN_AS_NODE;
  return e;
}

/**
 * El evento con el que cada herramienta **entrega su respuesta final**. Después de ese evento el trabajo está hecho:
 * si el programa no se cierra solo, se lo cierra y el paso vale (ver `exec`). Pasó en Aurora con Cursor: armó el
 * backlog en 4 minutos, escribió su `result` con «RESULTADO: ok» y el programa quedó abierto; opensoma esperó 30
 * minutos, lo dio por colgado y tiró el trabajo, que otra herramienta volvió a hacer de cero.
 */
const FINAL_EVENT = {
  cursor: (ev) => ev.type === "result",
  "claude-code": (ev) => ev.type === "result",
  codex: (ev) => ev.type === "turn.completed",
};
/** Cuánto se espera a que el programa se cierre solo después de entregar. */
const doneGraceMs = () => Number(process.env.OPENSOMA_DONE_GRACE_MS) || 30_000;

async function exec(exe, args, { cwd, timeoutMs, idleMs, logFile, onLine, env, shouldStop, dropEnv = null }) {
  // Las ventanas de consola que ya había (de la persona): el guardián cuenta solo las que abra el paso
  const guarding = isWin && process.env.OPENSOMA_GUARDIAN_CONSOLAS !== "0" && !process.env.NODE_TEST_CONTEXT;
  const baseline = guarding ? await consoleWindows().catch(() => null) : null;
  return new Promise((resolve) => {
    const child = spawnSafe(exe, args, {
      cwd,
      // `dropEnv`: las claves de las integraciones que este rol no tiene (`lib/secret-scope.mjs`): no le llegan
      env: { ...withoutSecrets(toolEnv(), dropEnv), NO_COLOR: "1", ...(env ?? {}) },
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    // Guardián de consolas (Windows): si el paso empieza a abrir ventanas de consola, se corta antes de que la PC se
    // quede sin recursos (ver console-guard.mjs). OPENSOMA_GUARDIAN_CONSOLAS=0 lo apaga.
    let consoleStorm = null;
    const unguard =
      guarding && child.pid
        ? guardConsoles({
            pid: child.pid,
            baseline,
            onTrip: (info) => {
              consoleStorm = info;
              killTree(child.pid);
              // Las ventanas que quedaron abiertas (pestañas de Windows Terminal, consolas sueltas) se cierran también
              for (const w of info.windows) {
                const id = Number(String(w).split(":")[1]);
                if (id) killTree(id);
              }
            },
          })
        : () => {};
    let stdout = "";
    let stderr = "";
    let pending = "";
    let timedOut = false;
    // Vigilante: si la herramienta no escribe nada durante idleMs, quedó colgada (se corta y el motor decide)
    let idle = false;
    let idleTimer = null;
    // La herramienta ya entregó su respuesta final: desde ahí no cuenta como colgada ni como fuera de tiempo. Si el
    // programa no se cierra solo en `doneGraceMs`, se lo cierra y el paso vale.
    let done = false;
    let doneTimer = null;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(idleTimer);
      doneTimer = setTimeout(() => killTree(child.pid), doneGraceMs());
    };
    const touch = () => {
      if (!idleMs || done) return;
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        if (done) return;
        idle = true;
        timedOut = true;
        killTree(child.pid);
      }, idleMs);
    };
    touch();
    child.stdout.on("data", (d) => {
      touch();
      const chunk = d.toString();
      stdout += chunk;
      if (!onLine) return;
      pending += chunk;
      const lines = pending.split(/\r?\n/);
      pending = lines.pop();
      for (const l of lines) if (l.trim() && onLine(l) === true) finish();
    });
    child.stderr.on("data", (d) => {
      touch();
      stderr += d;
    });
    const timer = setTimeout(() => {
      if (done) return;
      timedOut = true;
      killTree(child.pid);
    }, timeoutMs);
    // Una persona pidió el control: se corta la herramienta (la sesión queda guardada para retomarla)
    let stopped = false;
    const watch = shouldStop
      ? setInterval(() => {
          if (stopped || !shouldStop()) return;
          stopped = true;
          killTree(child.pid);
        }, HANDOFF_POLL_MS)
      : null;
    child.on("close", (code) => {
      clearTimeout(timer);
      clearTimeout(idleTimer);
      clearTimeout(doneTimer);
      if (watch) clearInterval(watch);
      unguard();
      if (onLine && pending.trim() && onLine(pending) === true) done = true;
      // Si el guardián cortó el paso, queda en el registro qué programas corría (para saber quién abría las ventanas)
      const storm = consoleStorm
        ? `\n--- guardián de consolas ---\nSe cortó: abrió ${consoleStorm.count} ventana(s) de consola.\nProgramas del paso:\n${consoleStorm.programs.join("\n")}\n`
        : "";
      try {
        mkdirSync(dirname(logFile), { recursive: true });
        writeFileSync(logFile, `$ ${exe} ${args.join(" ")}\n\n--- stdout ---\n${stdout}\n--- stderr ---\n${stderr}\n${storm}`);
      } catch {
        /* el log no es crítico */
      }
      // Ya había entregado: vale aunque lo haya cerrado opensoma (su código de salida no dice nada)
      if (done && !consoleStorm && !stopped) return resolve({ exitCode: 0, stdout, stderr, timedOut: false, idle: false, stopped, consoleStorm: null });
      resolve({ exitCode: consoleStorm || timedOut ? null : code, stdout, stderr, timedOut, idle: idle || Boolean(consoleStorm), stopped, consoleStorm });
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      clearTimeout(idleTimer);
      if (watch) clearInterval(watch);
      unguard();
      resolve({ exitCode: null, stdout, stderr: String(err), timedOut: false });
    });
  });
}

function killTree(pid) {
  if (!pid) return;
  if (isWin) spawnSync("taskkill", ["/F", "/T", "/PID", String(pid)], { windowsHide: true });
  else {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      /* ya terminó */
    }
  }
}
