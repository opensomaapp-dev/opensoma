import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { CATALOG } from "../tools/catalog.mjs";

/**
 * Límites de uso de los planes (Claude Pro, Cursor Pro, ChatGPT Plus…): cuando una herramienta dice que se
 * quedó sin uso, se marca agotada hasta que se renueva y el equipo sigue con otra. Se guarda en
 * ~/.opensoma/limits.json porque el plan es del usuario, no de un proyecto.
 */

// En los tests (node --test) nunca se lee el archivo real del usuario
const FILE = () =>
  join(
    process.env.OPENSOMA_HOME || (process.env.NODE_TEST_CONTEXT ? join(tmpdir(), `opensoma-test-${process.pid}`) : join(homedir(), ".opensoma")),
    "limits.json",
  );
const DEFAULT_WAIT_MS = 60 * 60 * 1000;

/** Carpeta donde se guarda lo de los planes del usuario (~/.opensoma, o la de las pruebas). */
export const limitsDir = () => dirname(FILE());

const LIMIT_TEXT =
  /usage limit|rate[ -]?limit(ed)?|limit (reached|exceeded)|hit your (usage |session |weekly |daily )?limit|quota|too many requests|throttl(ed|ing)|\b429\b|out of (credits|usage|requests)|insufficient (credits|quota|(account )?balance)|insufficient_balance|credits? (exhausted|exceeded|depleted)|no (more )?credits|credit limit|(monthly|plan) (usage )?limit|overage|(5-hour|five-hour|weekly|daily|monthly|session) limit|upgrade (your plan|to (pro|plus|max))|premium requests?|ai credits/i;

/**
 * ¿El paso falló porque la herramienta se quedó sin uso? Solo se mira cuando el paso falló:
 * un agente que programa un "rate limiter" no tiene que confundirse con un límite del plan.
 * @param {{ ok: boolean, error?: string|null, text?: string|null }} res
 * @param {Date} [now]
 * @returns {{ until: number, message: string } | null}
 */
export function detectUsageLimit(res, now = new Date()) {
  if (res.ok) return null;
  const text = failureText(res);
  if (!LIMIT_TEXT.test(text)) return null;
  const line = text.split(/\r?\n/).find((l) => LIMIT_TEXT.test(l))?.trim() ?? "sin uso disponible";
  // Momentáneo ("temporarily rate-limited… retry shortly"): se espera un par de minutos y se reintenta el mismo.
  // Nunca si es un cupo por día/semana/mes o se renueva lejos: OpenRouter marca "isRetryable": true aun con el cupo
  // diario agotado ("free-models-per-day"), y reintentar ahí solo rehace el trabajo y vuelve a fallar.
  const reset = headerReset(text);
  const longQuota = PERIOD_TEXT.test(text) || (reset !== null && reset - now.getTime() > 10 * 60_000);
  if (!longQuota && TRANSIENT_TEXT.test(text) && !/\|\s*\d{10}\b|(?:try again|resets?|available)[^\n\d]{0,20}?in\s+\d/i.test(text)) {
    return { until: now.getTime() + transientWaitMs(), message: line.slice(0, 300), transient: true };
  }
  return { until: resetTime(text, now), message: line.slice(0, 300) };
}

/**
 * Dónde buscar por qué falló un paso: el error que informó la herramienta. Solo si no informó ninguno, la salida.
 * Lo que escribió el agente es su trabajo y habla del proyecto: un analista que documenta "login → 200/401" o un dev
 * que programa un "rate limiter" no son una sesión vencida ni un plan agotado (Kiro sin cupo se informó como
 * "perdió la sesión" porque el texto del analista decía 401).
 */
function failureText(res) {
  const error = String(res.error ?? "").trim();
  return error || String(res.text ?? "");
}

/** Cupos que se renuevan por período (no en minutos). */
const PERIOD_TEXT = /per[- ]?(day|week|month)|\b(daily|weekly|monthly)\b/i;

/**
 * Hora de renovación que informa el proveedor en el encabezado X-RateLimit-Reset (OpenRouter: milisegundos desde 1970;
 * otros: segundos). Puede venir con comillas escapadas dentro del JSON del error.
 */
function headerReset(text) {
  const m = String(text).match(/x-ratelimit-reset\\?"?\s*[:=]\s*\\?"?(\d{10,13})\b/i);
  if (!m) return null;
  return m[1].length === 13 ? Number(m[1]) : Number(m[1]) * 1000;
}

const TRANSIENT_TEXT = /temporarily (rate[- ]?limited|unavailable|overloaded)|retry shortly|try again shortly|"isRetryable":\s*true|overloaded/i;
const transientWaitMs = () => Number(process.env.OPENSOMA_TRANSIENT_WAIT_MS) || 2 * 60 * 1000;

/**
 * Qué queda agotado: la herramienta (un plan como Claude Pro o ChatGPT se agota entero) o, si el modelo es de un
 * proveedor con clave propia (OpenRouter), solo ese modelo: la herramienta sigue disponible con otros.
 */
export function limitKey(tool, model) {
  return model && /^openrouter\//.test(model) ? `${tool}@${model}` : tool;
}

const AUTH_TEXT =
  /failed to authenticate|oauth (session|token) (has )?expired|session expired|could not be refreshed|not logged in|not authenticated|unauthenticated|please (run |use )?\/?log ?in|log ?in (again|required)|re-?authenticate|authentication (failed|required|error)|invalid (api key|credentials|token)|no auth type is selected|configure an auth type|\b401\b/i;

// Un renglón que habla de otro servicio (git y sus servidores, la CLI de GitHub, un MCP, un registro de paquetes o de
// imágenes): su error de credenciales no es el de la herramienta de IA
const OTHER_SERVICE =
  /github|gitlab|bitbucket|dev\.azure|\bgh (auth|api|pr|repo|run)\b|\bgit (push|pull|fetch|clone|ls-remote)\b|^\s*(fatal|remote):|\bmcp\b|notion|\b(npm|pnpm|yarn|maven|gradle|docker|podman|kubectl|helm|aws|gcloud|az)\b|registry|nexus|artifactory|sonar/i;

/**
 * ¿El paso falló porque la herramienta perdió la sesión (login vencido)? Como con los límites,
 * solo se mira cuando el paso falló. No se arregla reintentando: hay que volver a iniciar sesión.
 * @param {{ ok: boolean, error?: string|null, text?: string|null }} res
 * @returns {{ message: string } | null}
 */
export function detectAuthFailure(res) {
  if (res.ok) return null;
  const text = failureText(res);
  // Si además es un cupo agotado ("monthly usage limit"), lo maneja el límite: no es la sesión
  if (LIMIT_TEXT.test(text) && !/not logged in|session expired|failed to authenticate|re-?authenticate/i.test(text)) return null;
  // Solo cuenta lo que dice **la herramienta** de su propia sesión. Un agente que hace push, usa `gh` o llama a un MCP
  // también recibe «Authentication failed», «401» o «not logged in»… de GitHub o de ese servicio: eso no es la sesión
  // de la herramienta (Claude Code quedaba «sin sesión» en Inicio por un push rechazado, con su sesión en regla).
  const line = text.split(/\r?\n/).find((l) => AUTH_TEXT.test(l) && !OTHER_SERVICE.test(l));
  if (!line) return null;
  return { message: line.trim().slice(0, 300) };
}

// La herramienta avisa que el pedido no puede andar así (modelo sin herramientas, modelo inexistente, pedido inválido):
// reintentar da lo mismo. Ej. Kilo: {"name":"APIError","data":{"message":"No endpoints found that support tool use",
// "statusCode":404,"isRetryable":false}}
const CONFIG_TEXT =
  /"isRetryable"\s*:\s*false|no endpoints found|auto-rejected permission|does not support tool|tool use is not supported|model[^\n]{0,40}(not found|does not exist|not supported|is not available)|unknown model|invalid model|"statusCode"\s*:\s*(400|404|422)\b/i;

/**
 * ¿El paso falló por un error de la herramienta o su modelo que no se arregla reintentando? (no de sesión ni de
 * límite: esos tienen su propio manejo). El paso sigue en otra herramienta del rol en vez de repetir el mismo error.
 * @param {{ ok: boolean, error?: string|null, text?: string|null }} res
 * @returns {{ message: string } | null}
 */
export function detectConfigFailure(res) {
  if (res.ok) return null;
  const text = failureText(res);
  if (!CONFIG_TEXT.test(text)) return null;
  // El mensaje legible (el "message" del JSON si hay), no el JSON entero
  const msg = text.match(/"message"\s*:\s*"((?:[^"\\]|\\.)*)"/)?.[1] ?? text.split(/\r?\n/).find((l) => CONFIG_TEXT.test(l)) ?? "error de la herramienta";
  return { message: msg.replace(/\\"/g, '"').trim().slice(0, 300) };
}

/** Cómo se vuelve a iniciar sesión en cada herramienta. */
export const LOGIN_HINT = {
  // Las del catálogo dicen cómo se inicia sesión en cada una (Qwen: "qwen y /auth una vez…"); las de abajo pisan con el comando exacto
  ...Object.fromEntries(CATALOG.filter((t) => t.login).map((t) => [t.id, t.login])),
  "claude-code": "claude  (y adentro: /login)",
  codex: "codex login",
  cursor: "agent login",
  kiro: "kiro-cli login",
  opencode: "opencode auth login",
  copilot: "copilot login",
};

/** Cuándo se renueva el uso, según lo que diga la herramienta (o en una hora si no lo dice). */
export function resetTime(text, now = new Date()) {
  // Encabezado del proveedor (OpenRouter: "X-RateLimit-Reset":"1792454400000"): es lo más preciso
  const header = headerReset(text);
  if (header !== null && header > now.getTime()) return header;
  // "Claude AI usage limit reached|1790870400" (segundos desde 1970)
  const epoch = text.match(/\|\s*(\d{10})\b/);
  if (epoch) return Number(epoch[1]) * 1000;
  // "try again in 2h 30m" / "resets in 45 minutes" / "available in 3 hours"
  const rel = text.match(/(?:try again|retry|resets?|available|wait)[^\n\d]{0,20}?in\s+(?:about\s+)?(\d+)\s*(h|hours?|hrs?|m|mins?|minutes?)\b(?:\s*(?:and\s*)?(\d+)\s*(m|mins?|minutes?)\b)?/i);
  if (rel) {
    const n = Number(rel[1]);
    let ms = /^h/i.test(rel[2]) ? n * 3600_000 : n * 60_000;
    if (rel[3]) ms += Number(rel[3]) * 60_000;
    return now.getTime() + ms;
  }
  // "resets 5pm" / "resets at 17:40" / "try again at 5:32 PM" (Codex) (hora local)
  const at = text.match(/(?:resets?|try again)\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i);
  if (at) {
    let h = Number(at[1]);
    const m = Number(at[2] ?? 0);
    if (at[3]) h = (h % 12) + (/pm/i.test(at[3]) ? 12 : 0);
    if (h < 24 && m < 60) {
      const d = new Date(now);
      d.setHours(h, m, 0, 0);
      if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1);
      return d.getTime();
    }
  }
  // Cupo por semana o por mes sin fecha de renovación: probar de nuevo cada hora solo hace fallar pasos; un día
  if (/\b(weekly|monthly)\b|per[- ]?(week|month)|mensual|semanal/i.test(text)) return now.getTime() + 24 * 3600_000;
  return now.getTime() + DEFAULT_WAIT_MS;
}

function read() {
  try {
    return existsSync(FILE()) ? JSON.parse(readFileSync(FILE(), "utf8")) : {};
  } catch {
    return {};
  }
}

function write(doc) {
  try {
    mkdirSync(dirname(FILE()), { recursive: true });
    writeFileSync(FILE(), `${JSON.stringify(doc, null, 2)}\n`);
  } catch {
    /* si no se puede guardar, se vuelve a detectar en el próximo paso */
  }
}

/** Herramientas agotadas ahora: { tool: { until, message } } (las vencidas se limpian). */
export function exhaustedTools(now = Date.now()) {
  const doc = read();
  const out = {};
  let changed = false;
  for (const [tool, v] of Object.entries(doc)) {
    if (v && typeof v.until === "number" && v.until > now) out[tool] = v;
    else changed = true;
  }
  if (changed) write(out);
  return out;
}

export function markExhausted(tool, until, message) {
  const doc = exhaustedTools();
  doc[tool] = { until, message, at: Date.now() };
  write(doc);
}

/** El usuario dice que ya tiene uso de nuevo (o cambió de plan). */
export function clearExhausted(tool) {
  const doc = exhaustedTools();
  delete doc[tool];
  write(doc);
}

// ─── Sesiones vencidas ──────────────────────────────────────────────────────
// Algunas herramientas dicen que tienen sesión aunque esté vencida (Claude Code: `auth status` sigue en true).
// Cuando un paso falla por eso, se anota acá (~/.opensoma/auth.json); se borra cuando esa herramienta vuelve a andar.

const AUTH_FILE = () => join(dirname(FILE()), "auth.json");

function readAuth() {
  try {
    return JSON.parse(readFileSync(AUTH_FILE(), "utf8")) ?? {};
  } catch {
    return {};
  }
}

function writeAuth(doc) {
  mkdirSync(dirname(AUTH_FILE()), { recursive: true });
  writeFileSync(AUTH_FILE(), JSON.stringify(doc, null, 2));
}

/** Herramientas cuyo último paso falló por sesión vencida: { tool: { message, at } }. */
export function authFailures() {
  return readAuth();
}

export function markAuthFailure(tool, message) {
  writeAuth({ ...readAuth(), [tool]: { message, at: Date.now() } });
}

/** La herramienta volvió a trabajar bien (o la persona inició sesión): ya no figura como vencida. */
export function clearAuthFailure(tool) {
  const doc = readAuth();
  if (!(tool in doc)) return;
  delete doc[tool];
  writeAuth(doc);
}
