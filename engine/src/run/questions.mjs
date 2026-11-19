import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { runsDir } from "./engine.mjs";

/**
 * Consultas a la persona: un agente necesita una decisión que nadie del equipo puede tomar (`PARA: persona`).
 * Esa parte de la corrida espera (el resto del equipo sigue) hasta que la persona responde desde el panel, el celular
 * o el CLI. Cada consulta es un archivo en .opensoma/runs/<corrida>/consultas/<id>.json; la respuesta va en otro
 * archivo (<id>.respuesta.json) para que el orquestador y quien responde nunca escriban el mismo.
 */

export const PERSON = "persona";
const ID = /^[a-z0-9]{10}$/;
const POLL_MS = 2000;

const dirOf = (projectRoot, runId) => join(runsDir(projectRoot), runId, "consultas");
const fileOf = (projectRoot, runId, id, suffix = "") => {
  if (!ID.test(String(id))) throw new Error(`Consulta inválida: ${id}`);
  return join(dirOf(projectRoot, runId), `${id}${suffix}.json`);
};
const readJson = (p) => {
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return null;
  }
};

/** Registra una consulta pendiente. `label` identifica el paso (al retomar la corrida se reusa la respuesta). */
export function askPerson(projectRoot, runId, { from, task = null, label, question }) {
  const id = randomUUID().replace(/-/g, "").slice(0, 10);
  mkdirSync(dirOf(projectRoot, runId), { recursive: true });
  const q = { id, run: runId, from, task, label, question: String(question).slice(0, 8000), at: new Date().toISOString() };
  writeFileSync(fileOf(projectRoot, runId, id), `${JSON.stringify(q, null, 2)}\n`);
  return q;
}

/** Una consulta con su respuesta (si ya la hay). */
export function readQuestion(projectRoot, runId, id) {
  const q = readJson(fileOf(projectRoot, runId, id));
  if (!q) return null;
  const a = readJson(fileOf(projectRoot, runId, id, ".respuesta"));
  return { ...q, answer: a?.text ?? null, answeredAt: a?.at ?? null, via: a?.via ?? null, used: Boolean(readJson(fileOf(projectRoot, runId, id, ".usada"))) };
}

/** Consultas de una corrida, de la más vieja a la más nueva. */
export function listQuestions(projectRoot, runId) {
  const dir = dirOf(projectRoot, runId);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .map((f) => f.match(/^([a-z0-9]{10})\.json$/)?.[1])
    .filter(Boolean)
    .map((id) => readQuestion(projectRoot, runId, id))
    .filter(Boolean)
    .sort((a, b) => a.at.localeCompare(b.at));
}

/** La persona responde. Solo una vez: una respuesta no se pisa. */
export function answerQuestion(projectRoot, runId, id, text, via = "panel") {
  const q = readQuestion(projectRoot, runId, id);
  if (!q) throw new Error(`No existe la consulta ${id}`);
  if (q.answer !== null) throw new Error("Esa consulta ya tiene respuesta");
  const clean = String(text ?? "").trim();
  if (!clean) throw new Error("Escribí la respuesta");
  writeFileSync(fileOf(projectRoot, runId, id, ".respuesta"), `${JSON.stringify({ text: clean.slice(0, 8000), at: new Date().toISOString(), via }, null, 2)}\n`);
  return readQuestion(projectRoot, runId, id);
}

/** El agente ya recibió la respuesta (al retomar la corrida no se vuelve a usar). */
export function markUsed(projectRoot, runId, id) {
  writeFileSync(fileOf(projectRoot, runId, id, ".usada"), `${JSON.stringify({ at: new Date().toISOString() })}\n`);
}

/**
 * Consulta del mismo paso que quedó de antes (la corrida se cortó mientras esperaba, o se respondió con la corrida
 * detenida): se reusa en vez de preguntar de nuevo.
 */
export function openQuestionFor(projectRoot, runId, { from, label }) {
  return listQuestions(projectRoot, runId).find((q) => q.from === from && q.label === label && !q.used) ?? null;
}

/**
 * Espera la respuesta (revisa cada pocos segundos). `cancelled()` corta la espera (la corrida se detuvo). `tick()` se
 * llama en cada vuelta: para lo que puede traer la respuesta desde otro lado (un pedido a otra oficina).
 */
export async function waitAnswer(projectRoot, runId, id, { cancelled = () => false, pollMs = POLL_MS, tick = null } = {}) {
  for (;;) {
    const q = readQuestion(projectRoot, runId, id);
    if (q?.answer !== null && q?.answer !== undefined) return q;
    if (cancelled()) return null;
    try {
      tick?.();
    } catch {
      /* nunca corta la espera */
    }
    await new Promise((r) => setTimeout(r, pollMs));
  }
}

/** Consultas sin responder de un conjunto de corridas (para el panel y el celular). */
export function pendingQuestions(projectRoot, runIds) {
  return runIds.flatMap((id) => listQuestions(projectRoot, id).filter((q) => q.answer === null));
}
