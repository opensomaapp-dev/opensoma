/**
 * Una sesión **atada a una tarea del tablero del proyecto** (el compartido entre PCs, `board/shared.mjs`): se lanza
 * desde la tarea y, cuando termina, la da por hecha sola. Así las otras PCs ven que ese trabajo está listo sin que
 * nadie tenga que acordarse de marcarlo (etapa 3 de docs/es/arquitectura/18-propuesta-varias-oficinas.md).
 *
 * También le cuenta al tablero **lo que gastó** en ese frente, y si se quedó **sin cupo** en sus herramientas (así se
 * lo pueden pasar a otra PC; etapa 7).
 *
 * Va aparte del motor (`engine.mjs`) porque el tablero compartido usa el relevo, y el relevo usa el motor.
 */
import { cleanProjectTask, noteProjectTask } from "./engine.mjs";
import { finishSharedTask, reportSharedTask } from "../board/shared.mjs";

/** La tarea que eligió la persona al lanzar la sesión (el panel la pasa por entorno, como el equipo y la especificación). */
export function projectTaskFromEnv() {
  try {
    const raw = process.env.OPENSOMA_RUN_PROJECT_TASK;
    return raw ? cleanProjectTask(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

const firstLine = (s) => String(s ?? "").split("\n")[0].trim();
/** Cuánto gastó cada herramienta que trabajó en la sesión: `{ herramienta: dólares }`. */
function toolsOf(state) {
  const out = {};
  for (const s of state?.steps ?? []) if (typeof s?.tool === "string" && s.tool) out[s.tool] = Math.round(((out[s.tool] ?? 0) + (Number(s.costUsd) || 0)) * 10000) / 10000;
  return out;
}
/** Cuántos tokens usó cada herramienta en la sesión: `{ herramienta: tokens }`. */
function toolTokensOf(state) {
  const out = {};
  for (const s of state?.steps ?? []) if (typeof s?.tool === "string" && s.tool && Number(s.tokens) > 0) out[s.tool] = (out[s.tool] ?? 0) + Number(s.tokens);
  return out;
}
/** Cuántas vueltas tuvo que dar la sesión: las veces que el revisor (o los tests) le devolvió una tarea a quien la hizo. */
const loopsOf = (state) => Object.values(state?.tasks ?? {}).reduce((n, t) => n + Object.values(t?.attempts ?? {}).reduce((a, v) => a + (Number(v) || 0), 0), 0);
/** Lo que la sesión lleva gastado, para el tablero: en tokens (lo que informan casi todas las herramientas) y en dólares (lo que informan pocas), y su retrabajo. */
const spentOf = (state) => ({ run: state.id, usd: Number(state.costUsd) || 0, tools: toolsOf(state), tokens: Number(state.tokens) || 0, toolTokens: toolTokensOf(state), loops: loopsOf(state) });

/**
 * Si la sesión terminó y trabajaba una tarea del proyecto, la da por terminada en el tablero compartido (una sola vez),
 * con lo que gastó, y deja en la sesión cómo salió. Sin conexión, el cambio queda en la cola del tablero y sube solo
 * al volver. Si no se pudo (la tomó otra PC), la tarea queda «en curso»: se termina a mano desde Pisos, o sola la
 * próxima vez que la sesión se retome y termine.
 *
 * Si la sesión **no terminó** (se detuvo, falló o quedó esperando), informa igual lo que lleva gastado.
 *
 * No se marca si quedaron tareas de la sesión sin hacer: «terminada» con pendientes no es el trabajo hecho.
 * @param {string} projectRoot
 * @param {object} state  la sesión como quedó
 * @param {{ finish?: typeof finishSharedTask, report?: typeof reportSharedTask }} [deps]  para las pruebas
 * @returns {{ task: string, ok: boolean, error: string|null, queued?: boolean }|null}  null: no había nada que marcar
 */
export function closeProjectTask(projectRoot, state, { finish = finishSharedTask, report = reportSharedTask } = {}) {
  const task = state?.projectTask;
  if (!task?.id || task.doneAt) return null;
  const spent = spentOf(state);
  if (state.status !== "done" || Object.values(state.tasks ?? {}).some((t) => t.status !== "done")) {
    // No terminó: el frente sigue en curso, pero que se vea lo que lleva gastado
    if (spent.usd > 0 || spent.tokens > 0) {
      try {
        report(projectRoot, task.id, { by: task.by, ...spent });
      } catch {
        /* informativo */
      }
    }
    return null;
  }
  const note = [`Sesión ${state.id}`, state.branch && state.branch !== state.baseBranch ? `rama ${state.branch}` : null, state.nothingPending ? "ya estaba hecho" : null].filter(Boolean).join(" · ");
  let result;
  try {
    const r = finish(projectRoot, task.id, { by: task.by, note, ...spent });
    result = { ok: true, error: null, ...(r?.pending ? { queued: true } : {}) };
  } catch (err) {
    result = { ok: false, error: firstLine(err.message) || "no se pudo" };
  }
  try {
    noteProjectTask(projectRoot, state.id, result);
  } catch {
    /* informativo: el tablero ya quedó como quedó */
  }
  return { task: task.id, ...result };
}

/**
 * Lo que el ejecutor escucha del motor para avisarle al tablero del proyecto: cuando la sesión queda **esperando
 * cupo** (todas las herramientas del rol sin uso, hasta una hora), el frente lo dice, con lo gastado hasta ahí; cuando
 * vuelve a trabajar, se saca el aviso. Un límite momentáneo (se reintenta en minutos) no cuenta.
 *
 * Lo mismo cuando queda **esperando a una persona** (una aprobación o una consulta): desde otra PC se ve que ese
 * frente no avanza porque alguien tiene que contestar, y hace cuánto.
 * @returns {(state: object, event: object) => void}  para `createEngine(…, { onEvent })`
 */
export function projectTaskEvents(projectRoot, { report = reportSharedTask } = {}) {
  let stalled = false;
  let waiting = false;
  return (state, event) => {
    const task = state?.projectTask;
    if (!task?.id || task.doneAt) return;
    const send = (extra) => {
      try {
        report(projectRoot, task.id, { by: task.by, ...spentOf(state), ...extra });
      } catch {
        /* informativo: la sesión sigue igual */
      }
    };
    if (event?.type === "waiting_limit" && !event.retry && !stalled) {
      stalled = true;
      const until = new Date(event.until);
      const when = Number.isNaN(until.getTime()) ? "" : ` hasta las ${until.toLocaleTimeString("es-AR", { hourCycle: "h23", hour: "2-digit", minute: "2-digit" })}`;
      send({ stalled: { tool: (event.tools ?? []).join(", "), text: `${event.role ?? "un rol"} sin cupo${when}` } });
    } else if ((event?.type === "gate" || event?.type === "person_question") && !waiting) {
      waiting = true;
      send({ waiting: { text: event.type === "gate" ? "espera una aprobación" : "espera una respuesta" } });
    } else if (event?.type === "gate_resolved") {
      // Una aprobación se resuelve en un proceso nuevo (el que esperaba ya terminó), que no sabe que el frente había
      // quedado esperando: se avisa siempre
      waiting = false;
      send({ waiting: null });
    } else if (event?.type === "step_started" && (stalled || waiting)) {
      const extra = { ...(stalled ? { stalled: null } : {}), ...(waiting ? { waiting: null } : {}) };
      stalled = false;
      waiting = false;
      send(extra);
    }
  };
}
