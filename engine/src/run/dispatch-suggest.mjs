import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { loadRunTeam } from "../team/build.mjs";
import { readPreferences } from "../lib/preferences.mjs";
import { loadRun, planTeam, runsDir } from "./engine.mjs";
import { runStep as defaultRunStep } from "./runners.mjs";
import { dispatchPrompt, dispatcherAgent, readDispatch } from "./dispatch.mjs";

/**
 * Sugerencia de ruta ANTES de mandar un pedido (pantalla Código): la persona ve a quién le va a tocar y puede
 * cambiarlo. Es la misma decisión que toma el motor al empezar una tarea sin ruta, pero acá se le muestra primero.
 * El registro de cada consulta queda en `.opensoma/runs/<sesión>/despachos/` (lo cuenta la observabilidad).
 */

const SUGGEST_TIMEOUT_MS = 5 * 60 * 1000;

/** Roles del equipo de la sesión, para elegir o cambiar la ruta en pantalla. */
export function routeOptions(projectRoot, runId) {
  const state = loadRun(projectRoot, runId);
  const team = loadRunTeam(projectRoot, state);
  const plan = planTeam(team);
  const stage = (id) => (plan.close.includes(id) ? "close" : plan.publish.includes(id) ? "publish" : plan.pipeline.has(id) ? "task" : "plan");
  return team.roles.map((r) => ({ id: r.id, description: r.description ?? "", access: r.access, tool: r.tool, stage: /** @type {"plan"|"task"|"close"|"publish"} */ (stage(r.id)) }));
}

/**
 * Le pregunta a la IA por defecto quién tiene que intervenir en un pedido.
 * @param {string} projectRoot
 * @param {string} runId
 * @param {string} request  el pedido como lo va a leer el equipo
 * @returns {Promise<{ roles: string[], reason: string, tool: string } | null>}  null: no se pudo (decide el motor al empezar)
 */
export async function suggestRoute(projectRoot, runId, request, { runStep = defaultRunStep, prefs = readPreferences() } = {}) {
  const state = loadRun(projectRoot, runId);
  const team = loadRunTeam(projectRoot, state);
  const agent = dispatcherAgent(team, prefs);
  if (!agent) return null;
  const dir = join(runsDir(projectRoot), runId, "despachos", `${Date.now()}-${randomBytes(3).toString("hex")}`);
  const res = await runStep({
    tool: agent.tool,
    model: agent.model,
    agent: null,
    roleId: "despachador",
    prompt: dispatchPrompt({ team, request, runId }),
    promptFile: join(dir, "prompt.md"),
    logFile: join(dir, "output.log"),
    cwd: state.integrationDir ?? projectRoot,
    boardRoot: projectRoot,
    access: "read-only",
    mcp: [],
    timeoutMs: SUGGEST_TIMEOUT_MS,
    idleMs: SUGGEST_TIMEOUT_MS,
  });
  const d = res.ok ? readDispatch(res.text, team) : null;
  return d ? { ...d, tool: agent.tool } : null;
}
