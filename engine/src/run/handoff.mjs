import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { cmdLine } from "../lib/spawn-safe.mjs";

/**
 * "Tomar el control" de un paso: una persona pide el paso, el motor corta la herramienta (que corría sin pantalla),
 * deja anotado cómo retomar esa misma sesión en una terminal interactiva, y espera. Cuando la persona lo devuelve,
 * el motor retoma la sesión sin pantalla para que el agente cierre el paso como siempre (línea RESULTADO).
 *
 * Todo pasa por dos archivos en la carpeta del paso (.opensoma/runs/<id>/steps/<n>-<etiqueta>/):
 *   control.json  { action: "takeover" | "return" }   lo escribe el panel / opensoma
 *   handoff.json  { status: "persona" | "devuelto", tool, sessionId, cwd, command: { exe, args } }   lo escribe el motor
 */

export const CLOSING_MESSAGE =
  "Una persona tomó el control de este paso y trabajó con vos en esta misma conversación; ya te lo devolvió. " +
  "Revisá cómo quedó el trabajo, completá lo que falte de tu tarea (sigue valiendo el archivo de instrucciones del paso) " +
  "y terminá como pide la tarea, con la línea RESULTADO.";

const writeJson = (p, v) => {
  const tmp = `${p}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(v, null, 2));
  renameSync(tmp, p);
};
const readJson = (p) => {
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return null;
  }
};

/** Pedido de la persona para un paso (takeover / return), o null. */
export function readControl(stepDir) {
  return readJson(join(stepDir, "control.json"));
}

export function writeControl(stepDir, action) {
  if (!["takeover", "return"].includes(action)) throw new Error(`Acción desconocida: ${action}`);
  mkdirSync(stepDir, { recursive: true });
  writeJson(join(stepDir, "control.json"), { action, at: new Date().toISOString() });
}

export function clearControl(stepDir) {
  rmSync(join(stepDir, "control.json"), { force: true });
}

export function readHandoff(stepDir) {
  return readJson(join(stepDir, "handoff.json"));
}

export function writeHandoff(stepDir, handoff) {
  mkdirSync(stepDir, { recursive: true });
  writeJson(join(stepDir, "handoff.json"), { ...handoff, at: new Date().toISOString() });
}

/** Carpeta del paso N de una corrida (las carpetas se llaman 001-<etiqueta>). */
export function stepDirOf(runDir, n) {
  const prefix = `${String(n).padStart(3, "0")}-`;
  const dir = join(runDir, "steps");
  if (!existsSync(dir)) return null;
  const name = readdirSync(dir).find((d) => d.startsWith(prefix));
  return name ? join(dir, name) : null;
}

/** Id de la sesión de la herramienta en un evento de su salida JSON (cada una lo llama distinto). */
export function sessionFrom(ev) {
  if (!ev || typeof ev !== "object") return null;
  const pick = (o) => o && (o.session_id ?? o.sessionId ?? o.sessionID ?? o.thread_id ?? o.conversation_id ?? o.conversationId ?? null);
  const v = pick(ev) ?? pick(ev.part) ?? pick(ev.properties) ?? pick(ev.data) ?? pick(ev.result) ?? pick(ev.step_update);
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

/** Herramientas con las que se puede tomar el control (retoman una sesión por id). */
export const HANDOFF_TOOLS = ["claude-code", "codex", "cursor", "opencode", "ollama", "kiro", "copilot"];

/**
 * Comando interactivo que retoma la sesión del paso, con los mismos permisos y herramientas (MCP) que tenía.
 * @param {object} step   el paso (tool, cwd, agent, access, promptFile, model)
 * @param {string} exe    ejecutable de la herramienta
 * @param {string[]} headlessArgs  argumentos con los que corría sin pantalla (de ahí salen MCP y permisos)
 * @param {string} sessionId
 * @returns {{ exe: string, args: string[] } | null}
 */
export function interactiveCommand(step, exe, headlessArgs, sessionId) {
  const valueOf = (flag) => {
    const i = headlessArgs.indexOf(flag);
    return i >= 0 ? headlessArgs[i + 1] : null;
  };
  /** Todos los `flag valor` (opcional: sin los valores que cumplan `skip`). */
  const every = (flag, skip = () => false) => headlessArgs.flatMap((a, i) => (a === flag && !skip(headlessArgs[i + 1]) ? [flag, headlessArgs[i + 1]] : []));
  switch (step.tool) {
    case "claude-code": {
      const args = ["--resume", sessionId, "--agent", step.agent];
      for (const f of ["--mcp-config", "--add-dir", "--model", "--allowedTools"]) if (valueOf(f)) args.push(f, valueOf(f));
      if (headlessArgs.includes("--strict-mcp-config")) args.push("--strict-mcp-config");
      if (headlessArgs.includes("--dangerously-skip-permissions")) args.push("--dangerously-skip-permissions");
      return { exe, args };
    }
    case "codex":
      // Interactivo: la persona aprueba lo que haga falta (sin approval_policy=never); mismo sandbox y mismo MCP
      return {
        exe,
        args: ["resume", sessionId, "--cd", valueOf("--cd") ?? step.cwd, "--sandbox", valueOf("--sandbox") ?? "read-only", ...every("-c", (v) => /^approval_policy=/.test(v))],
      };
    case "cursor": {
      const args = ["--resume", sessionId, "--workspace", valueOf("--workspace") ?? step.cwd];
      if (valueOf("--plugin-dir")) args.push("--plugin-dir", valueOf("--plugin-dir"));
      if (valueOf("--model")) args.push("--model", valueOf("--model"));
      return { exe, args };
    }
    case "opencode":
    case "ollama":
      return { exe, args: [valueOf("--dir") ?? step.cwd, "--session", sessionId] };
    case "kiro":
      return { exe, args: ["chat", "--agent", step.agent, "--resume-id", sessionId] };
    case "copilot": {
      // Interactivo: la persona aprueba lo que haga falta; mismo agente, MCP y límites de solo lectura
      const args = ["--resume", sessionId, "--agent", step.agent];
      for (const f of ["--additional-mcp-config", "--add-dir", "--model"]) if (valueOf(f)) args.push(f, valueOf(f));
      args.push(...every("--deny-tool"));
      return { exe, args };
    }
    default:
      return null;
  }
}

/**
 * Comando listo para pegar en una terminal (o en un script): en Windows con el escape de cmd.exe,
 * en macOS/Linux con comillas simples de sh.
 */
export function commandLine({ exe, args }, platform = process.platform) {
  if (platform === "win32") return cmdLine(exe, args);
  const q = (s) => (/^[\w@%+=:,./-]+$/.test(s) ? s : `'${String(s).replace(/'/g, "'\\''")}'`);
  return [exe, ...args].map(q).join(" ");
}
