import { createBoard } from "./board.mjs";
import { isAlive, loadRun, planTeam, runsDir } from "./engine.mjs";
import { loadRunTeam } from "../team/build.mjs";
import { appendFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Qué hacer con una sesión frenada. Una sesión nunca se pierde: lo hecho queda guardado y se retoma desde donde
 * quedó. Acá se diagnostica por qué se frenó (en qué rol o tareas, y el motivo) y se ofrecen las acciones que la
 * destraban: retomar, darle indicaciones al que se trabó, usar otra herramienta para ese rol, volver a correr desde
 * un rol de planificación o saltear una tarea que ya no hace falta.
 *
 * Agnóstico: habla de roles, tareas, verificación y entrega, sea un equipo de software, un estudio jurídico o una
 * agencia. Lo usan el panel, el CLI y el celular.
 */

/**
 * @typedef {"resume"|"guide"|"change_tool"|"rerun"|"skip_task"|"reconnect"|"login"|"budget"} RecoveryAction
 * @typedef {{ kind: string, title: string, explanation: string, role: string|null, stage: "planificacion"|"tareas"|"cierre"|"entrega"|null,
 *   tasks: { id: string, title: string, reason: string|null, owner: string|null }[], actions: RecoveryAction[], integration?: string|null }} Diagnosis
 */

const STOPPED = ["failed", "stopped", "blocked"];

/** En qué parte del recorrido quedó la sesión (el rol que la frenó, o las tareas). */
export function stoppedAt(state, plan) {
  const runLevel = state.runLevel?.index ?? 0;
  if (runLevel < plan.runLevel.length) return { stage: "planificacion", role: plan.runLevel[runLevel] };
  const unfinished = Object.values(state.tasks ?? {}).filter((t) => t.status !== "done");
  if (unfinished.length) return { stage: "tareas", role: null };
  const close = state.closeIndex ?? 0;
  if (close < plan.close.length) return { stage: "cierre", role: plan.close[close] };
  const publish = state.publishIndex ?? 0;
  if (publish < plan.publish.length) return { stage: "entrega", role: plan.publish[publish] };
  return { stage: null, role: null };
}

/**
 * Diagnóstico de una sesión que no está trabajando. null si está trabajando, esperando una aprobación o terminó bien.
 * @returns {Diagnosis|null}
 */
export function diagnoseRun(projectRoot, id) {
  const state = loadRun(projectRoot, id);
  const stale = state.status === "running" && !isAlive(state.pid);
  if (!STOPPED.includes(state.status) && !stale && !(state.status === "done" && state.nothingPending)) return null;
  const team = loadRunTeam(projectRoot, state);
  const plan = planTeam(team);
  const reason = String(state.reason ?? "");
  const at = stoppedAt(state, plan);
  const ownerOf = (t) => t.role ?? plan.taskRole ?? null;
  const tasks = Object.values(state.tasks ?? {})
    .filter((t) => t.status !== "done")
    .map((t) => ({ id: t.id, title: t.title, reason: t.reason ?? null, owner: ownerOf(t) }));
  const base = { role: at.role, stage: at.stage, tasks: at.stage === "tareas" ? tasks : [] };
  const roleText = at.role ? `«${at.role}»` : "el equipo";

  if (stale) {
    return { ...base, kind: "cortada", title: "La sesión se cortó", explanation: "El proceso que la corría ya no existe (se cerró opensoma o se apagó la PC). Lo hecho está guardado.", actions: ["resume"] };
  }
  if (state.status === "done" && state.nothingPending) {
    const role = plan.taskProducer ?? at.role;
    return {
      ...base,
      role,
      stage: "planificacion",
      kind: "nada_pendiente",
      title: "No había nada pendiente: lo que pide la orden ya está hecho",
      explanation: `${role} revisó la especificación, el tablero y lo que ya está hecho, y no encontró trabajo para crear.`,
      actions: ["rerun", "guide", "change_tool"],
    };
  }
  // (sesiones de antes frenaban por un tope en dólares; ahora el único tope de la sesión es de pasos)
  if (/presupuesto agotado|tope de \d+ pasos/i.test(reason)) {
    return {
      ...base,
      kind: "presupuesto",
      title: "Se alcanzó el tope de pasos de la sesión",
      explanation: "Es un freno para que una sesión no siga sin fin. Subí «máximo de pasos» en el editor del equipo (Límites) y retomá.",
      actions: ["budget", "resume"],
    };
  }
  if (/tope de [\d.,]+ tokens de esta sesión/i.test(reason)) {
    return {
      ...base,
      kind: "presupuesto",
      title: "Se alcanzó el tope de consumo de la sesión",
      explanation: "Es el tope que le pusiste al equipo para no gastar de más. Subí «máximo de tokens» en el editor del equipo (Límites) y retomá, o dala por terminada.",
      actions: ["budget", "resume"],
    };
  }
  if (state.status === "stopped" && /^(La detuviste|Se vuelve a correr desde)/.test(reason)) {
    return {
      ...base,
      kind: "detenida",
      title: /^Se vuelve a correr/.test(reason) ? reason : "La detuviste",
      explanation: "Lo terminado está guardado; el paso que estaba en curso se rehace al retomar. Antes podés darle una indicación o cambiarle la herramienta.",
      actions: ["resume", "guide", "change_tool"],
    };
  }
  if (/Error interno del orquestador/i.test(reason)) {
    return { ...base, kind: "interno", title: "Falló opensoma (no un agente)", explanation: "Lo hecho está guardado. Retomá; si se repite, mirá el registro de la sesión.", actions: ["resume"] };
  }
  if (/ninguna herramienta de .* tiene sesión iniciada/i.test(reason)) {
    return { ...base, kind: "sesion", title: `Ninguna herramienta de ${roleText} tiene la sesión iniciada`, explanation: "Iniciá sesión en alguna (pantalla de inicio de opensoma o Consolas) o usá otra herramienta para ese rol, y retomá.", actions: ["login", "change_tool", "resume"] };
  }
  if (/ninguna herramienta de .* está instalada/i.test(reason)) {
    return { ...base, kind: "instalar", title: `Ninguna herramienta de ${roleText} está instalada en esta PC`, explanation: "Usá otra herramienta para ese rol (Cambiar) o instalá una, y retomá.", actions: ["change_tool", "resume"] };
  }
  const integration = team.mcp.find((m) => new RegExp(`\\b${m.name}\\b`, "i").test(reason) && /token|oauth|acceso|conect|autoriz|401|403|expir|venci/i.test(reason));
  if (integration) {
    return {
      ...base,
      kind: "integracion",
      integration: integration.name,
      title: `La integración ${integration.name} no responde`,
      explanation: "Reconectala (Integraciones) o revisá su clave (Configuración → Claves) y retomá.",
      actions: ["reconnect", "resume"],
    };
  }
  if (at.stage === "tareas" || /Quedaron \d+ tarea/i.test(reason)) {
    return {
      ...base,
      stage: "tareas",
      tasks,
      kind: "tareas",
      title: `${tasks.length} tarea(s) sin terminar`,
      explanation:
        "La sesión no pasa al cierre ni a la entrega con trabajo sin terminar. Por cada una podés darle una indicación a quien la trabaja, " +
        "saltearla si ya no hace falta, o retomar para reintentarlas.",
      actions: ["guide", "skip_task", "change_tool", "resume"],
    };
  }
  if (/no creó tareas|nada pendiente sin leer/i.test(reason)) {
    return { ...base, kind: "plan", title: `${roleText} no armó las tareas`, explanation: "Volvé a correr desde ese rol con una indicación de qué falta, o con una herramienta o modelo más capaz.", actions: ["rerun", "guide", "change_tool"] };
  }
  if (state.status === "blocked") {
    return {
      ...base,
      kind: "bloqueado",
      title: `${roleText} no pudo seguir`,
      explanation: "Leé su motivo: casi siempre le falta un dato, un acceso o una decisión. Dale la indicación y retomá; o usá otra herramienta para ese rol.",
      actions: ["guide", "change_tool", "resume"],
    };
  }
  return {
    ...base,
    kind: "herramienta",
    title: `Falló el paso de ${roleText}`,
    explanation: "La herramienta del rol dio un error que no se resolvió con su respaldo. Retomá, o usá otra herramienta o modelo para ese rol.",
    actions: ["change_tool", "resume", "guide"],
  };
}

function idle(projectRoot, id) {
  const state = loadRun(projectRoot, id);
  if ((state.status === "running" && isAlive(state.pid)) || state.status === "waiting_approval") {
    throw new Error("La sesión está trabajando o esperando tu aprobación");
  }
  return state;
}

function persist(state) {
  writeFileSync(join(runsDir(state.projectRoot), state.id, "state.json"), `${JSON.stringify({ ...state, updatedAt: new Date().toISOString() }, null, 2)}\n`);
}

function event(state, e) {
  try {
    appendFileSync(join(runsDir(state.projectRoot), state.id, "events.jsonl"), `${JSON.stringify({ at: new Date().toISOString(), ...e })}\n`);
  } catch {
    /* informativo */
  }
}

/**
 * Indicación de la persona para destrabar la sesión: le llega a quien se frenó en su próximo paso (el rol de
 * planificación, cierre o entrega), o a quien trabaja la tarea indicada (sin tarea, en la etapa de tareas: a todas las
 * que quedaron sin terminar). Después se retoma como siempre.
 * @param {string} projectRoot
 * @param {string} id
 * @param {string} text
 * @param {{ task?: string|null, role?: string|null }} [target]
 */
export function addGuidance(projectRoot, id, text, { task = null, role = null } = {}) {
  const t = String(text ?? "").trim();
  if (t.length < 3) throw new Error("Escribí la indicación");
  if (t.length > 8000) throw new Error("La indicación es muy larga");
  const state = idle(projectRoot, id);
  const plan = planTeam(loadRunTeam(projectRoot, state));
  const note = { from: "persona (al retomar)", text: t };
  const at = stoppedAt(state, plan);
  const tasks = Object.values(state.tasks ?? {});
  const targets = task ? tasks.filter((x) => x.id === task) : !role && at.stage === "tareas" ? tasks.filter((x) => x.status !== "done") : [];
  if (task && !targets.length) throw new Error(`La sesión no tiene la tarea ${task}`);
  if (targets.length) {
    for (const x of targets) {
      const owner = x.role ?? plan.taskRole;
      x.feedback = x.feedback ?? {};
      x.feedback[owner] = [...(x.feedback[owner] ?? []), note];
    }
  } else {
    // Sin etapa (nada pendiente): quien arma las tareas
    const who = role ?? at.role ?? plan.taskProducer;
    if (!who || !plan.byId.has(who)) throw new Error("No hay un rol al que darle la indicación");
    state.feedback = state.feedback ?? {};
    state.feedback[who] = [...(state.feedback[who] ?? []), note];
  }
  persist(state);
  // Evento propio (no run_status: el panel cortaría los pasos abiertos)
  event(state, { type: "guidance", to: targets.length ? targets.map((x) => x.id).join(", ") : (role ?? at.role ?? plan.taskProducer), text: t.split("\n")[0].slice(0, 300) });
  return state;
}

/**
 * Saltear una tarea que ya no hace falta (o que se resolvió a mano): cuenta como terminada para que la sesión pueda
 * pasar al cierre y la entrega. Queda anotado en la tarea, en el tablero y en el informe.
 */
export function skipTask(projectRoot, id, taskId, reason = "") {
  const state = idle(projectRoot, id);
  const task = state.tasks?.[taskId];
  if (!task) throw new Error(`La sesión no tiene la tarea ${taskId}`);
  if (task.status === "done") throw new Error(`${taskId} ya está terminada`);
  const why = String(reason ?? "").trim().slice(0, 500) || "ya no hace falta";
  task.status = "done";
  task.skipped = true;
  task.reason = `salteada por la persona: ${why}`;
  persist(state);
  try {
    const board = createBoard(projectRoot);
    board.appendNotes(taskId, `SALTEADA por la persona (opensoma run ${id}): ${why}`);
    board.setStatus(taskId, "done");
  } catch {
    /* el tablero es informativo */
  }
  event(state, { type: "task", task: taskId, title: task.title, status: "done", reason: task.reason });
  return state;
}
