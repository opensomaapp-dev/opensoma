/**
 * **Pedidos entre oficinas**, del lado de la oficina que pide (el tablero los guarda: `board/shared.mjs`).
 *
 * Una sesión se frena porque un agente necesita algo que hace otra oficina. La persona lo pide desde su PC
 * (`requestFromOffice`): queda en el tablero del proyecto, atado a la consulta que frenaba a la sesión. Mientras
 * tanto la sesión sigue esperando esa consulta. Cuando la otra oficina responde —a mano, o sola al terminar el frente
 * que lo iba a entregar—, `deliverRequests` lo nota y:
 *
 *  - **responde la consulta** de la sesión con lo que llegó (la sesión sigue sola, sin que nadie toque nada);
 *  - lo **anota en la memoria** del proyecto, para que los próximos roles lo tengan sin volver a pedirlo;
 *  - deja su **evento** en la sesión (`office_request`, `office_waiting`, `office_answer`): la Oficina lo muestra.
 *
 * La **nota en la tarea** la deja el motor al recibir la respuesta de la consulta, como con cualquier respuesta de la
 * persona (`askThePerson` en `run/engine.mjs`): por eso la respuesta dice de qué oficina vino y por qué pedido.
 *
 * Es agnóstico: el pedido es un texto, y la respuesta otro texto con, si corresponde, los archivos del proyecto donde
 * está lo pedido. No sabe de contratos, de APIs ni de lenguajes.
 *
 * `deliverRequests` no usa la red: trabaja sobre el tablero que ya se leyó. Lo llaman el panel cada vez que lee el
 * tablero y la sesión mientras espera la consulta (`watchRequests`), así que la entrega llega aunque la pantalla esté
 * cerrada. Las dos pueden correr a la vez: cada entrega se toma con un archivo que solo uno llega a crear.
 */
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { readOfficeLooks } from "../lib/office-looks.mjs";
import { hostname } from "node:os";
import { join } from "node:path";
import { recordOfficeEvent } from "../run/engine.mjs";
import { answerQuestion, readQuestion } from "../run/questions.mjs";
import { remember } from "../memory/store.mjs";
import { askOffice, sharedBoard } from "./shared.mjs";

const dir = (projectRoot) => join(projectRoot, ".opensoma", "tablero", "pedidos");
/** Marca algo como hecho por este proceso: `true` solo para el primero que llega (crear el archivo es atómico). */
export function once(projectRoot, name) {
  mkdirSync(dir(projectRoot), { recursive: true });
  try {
    closeSync(openSync(join(dir(projectRoot), name), "wx"));
    return true;
  } catch {
    return false;
  }
}
const seenFile = (projectRoot) => join(dir(projectRoot), "vistos.json");
function readSeen(projectRoot) {
  try {
    const v = JSON.parse(readFileSync(seenFile(projectRoot), "utf8"));
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

/** La respuesta como la recibe el agente: de qué oficina vino, por qué pedido, y dónde está lo pedido. */
export function answerText(r) {
  const from = r.answer?.by?.floor ?? "otra oficina";
  const lines = [`Respuesta de ${from} al pedido ${r.id} («${r.text.split("\n")[0].slice(0, 200)}»):`, r.answer?.text ?? ""];
  if (r.answer?.files?.length) lines.push("", "Archivos del proyecto donde está:", ...r.answer.files.map((f) => `- ${f}`));
  if (r.answer?.auto && !r.answer.front) lines.push("", `(La dio ${from} sola, mirando lo que su equipo ya hizo: no la revisó una persona. Si no cierra, verificala.)`);
  if (r.answer?.auto && r.answer.front) lines.push("", `(Llegó sola al terminar el frente ${r.answer.front}. Si esos archivos todavía no están en tu copia, están en la rama que nombra la respuesta.)`);
  return lines.join("\n");
}

/**
 * Esta oficina le pide algo a otra. Con `run` y `question`, el pedido queda atado a la consulta que frena a esa sesión.
 * @param {string} projectRoot
 * @param {{ text: string, to?: string|null, by?: { account?: string|null, floor?: string|null }, run?: string|null, question?: string|null }} input
 */
/** La clave con la que se guarda cómo se vistió a Vos (la misma que `VOS_KEY` de la Oficina). */
const VOS_LOOK = ".vos";

export function requestFromOffice(projectRoot, { text, to = null, by = {}, run = null, question = null }) {
  const me = { account: by.account ?? null, floor: by.floor ?? hostname() };
  // De la consulta salen la tarea y el rol que preguntó (y que exista y siga sin respuesta)
  let task = null;
  let role = null;
  if (run && question) {
    const q = readQuestion(projectRoot, run, question);
    if (!q) throw new Error("Esa consulta ya no existe");
    if (q.answer !== null) throw new Error("Esa consulta ya tiene respuesta");
    task = q.task ?? null;
    role = q.from ?? null;
  }
  // (con la ropa de tu Vos: es quien va de visita a la otra oficina)
  let look = null;
  try {
    look = readOfficeLooks(projectRoot)[VOS_LOOK] ?? null;
  } catch {
    look = null;
  }
  const r = askOffice(projectRoot, { text, to, by: me, run: question ? run : null, question: run ? question : null, task, role, look });
  if (run && question) {
    recordOfficeEvent(projectRoot, run, { type: "office_request", request: r.id ?? null, to: to ?? null, role, task, text: String(text).slice(0, 600) });
    // Para que la sesión sepa que tiene algo que esperar del tablero (`awaited`), sin ir a la red a preguntarlo
    if (r.id) {
      mkdirSync(dir(projectRoot), { recursive: true });
      writeFileSync(seenFile(projectRoot), `${JSON.stringify({ ...readSeen(projectRoot), [r.id]: { run, status: "open" } }, null, 2)}\n`);
    }
  }
  return r;
}

/**
 * Entrega a las sesiones de esta PC lo que cambió en sus pedidos: que quedaron en espera de un frente, o que llegó la
 * respuesta. No usa la red. Devuelve lo que entregó (para avisarle a la persona).
 * @param {string} projectRoot
 * @param {{ requests?: object[] }} board  el tablero como lo devuelve `sharedBoard`
 * @param {{ floor?: string|null }} [me]
 * @returns {{ id: string, kind: "waiting"|"answered", run: string|null, text: string }[]}
 */
export function deliverRequests(projectRoot, board, me = {}) {
  const floor = me.floor ?? hostname();
  const mine = (board?.requests ?? []).filter((r) => r.from?.floor === floor);
  if (!mine.length) return [];
  const out = [];
  for (const r of mine) {
    const run = r.run && existsSync(join(projectRoot, ".opensoma", "runs", r.run)) ? r.run : null;
    if (r.status === "waiting" && r.waitingFor && once(projectRoot, `${r.id}.espera-${r.waitingFor}`)) {
      const text = `${r.hold?.by?.floor ?? "La otra oficina"} todavía no lo tiene: lo entrega el frente ${r.waitingFor}${r.hold?.text ? ` (${r.hold.text})` : ""}`;
      if (run) recordOfficeEvent(projectRoot, run, { type: "office_waiting", request: r.id, from: r.hold?.by?.floor ?? null, front: r.waitingFor, role: r.role, task: r.task, text });
      out.push({ id: r.id, kind: "waiting", run, text });
    }
    if (r.status !== "answered" || !once(projectRoot, `${r.id}.entregado`)) continue;
    const text = answerText(r);
    if (run) {
      recordOfficeEvent(projectRoot, run, { type: "office_answer", request: r.id, from: r.answer?.by?.floor ?? null, front: r.answer?.front ?? null, role: r.role, task: r.task, auto: Boolean(r.answer?.auto), text: String(r.answer?.text ?? "").slice(0, 600) });
      // La consulta que frenaba a la sesión: se responde sola (si la persona ya la contestó a mano, queda la suya)
      try {
        if (r.question && readQuestion(projectRoot, run, r.question)?.answer === null) answerQuestion(projectRoot, run, r.question, text, "otra-oficina");
      } catch {
        /* la consulta ya no está o ya tiene respuesta */
      }
    }
    // La memoria del proyecto: corta (lo extenso está en los archivos que nombra)
    try {
      const short = `Pedido ${r.id} a ${r.answer?.by?.floor ?? "otra oficina"}: «${r.text.replace(/\s+/g, " ").slice(0, 140)}» → ${String(r.answer?.text ?? "").replace(/\s+/g, " ").slice(0, 220)}${r.answer?.files?.length ? ` [${r.answer.files.slice(0, 3).join(", ")}]` : ""}`;
      remember(projectRoot, { texto: short.slice(0, 500), tipo: "dato", rol: r.role ?? null, run });
    } catch {
      /* la memoria es una ayuda: no frena la entrega */
    }
    out.push({ id: r.id, kind: "answered", run, text });
  }
  return out;
}

/** ¿Esta PC tiene pedidos sin responder atados a esa sesión? (lo que se sabe sin ir a la red: lo último que se vio) */
function awaited(projectRoot, runId) {
  const seen = readSeen(projectRoot);
  return Object.values(seen).some((r) => r && r.run === runId && r.status !== "answered");
}

/** Recuerda en qué estaban los pedidos de esta PC la última vez que se leyó el tablero (para `awaited`). */
export function noteRequests(projectRoot, board, me = {}) {
  const floor = me.floor ?? hostname();
  const mine = (board?.requests ?? []).filter((r) => r.from?.floor === floor && r.run);
  if (!mine.length && !existsSync(seenFile(projectRoot))) return;
  mkdirSync(dir(projectRoot), { recursive: true });
  writeFileSync(seenFile(projectRoot), `${JSON.stringify(Object.fromEntries(mine.map((r) => [r.id, { run: r.run, status: r.status }])), null, 2)}\n`);
}

/**
 * Lo que hace una sesión mientras espera una consulta: si tiene un pedido a otra oficina sin responder, mira el tablero
 * (va a la red: como mucho cada `everyMs`) y entrega lo que haya llegado. Devuelve una función para llamar en cada
 * vuelta de la espera; nunca tira.
 */
export function watchRequests(projectRoot, runId, { everyMs = 45_000, floor = null } = {}) {
  let last = 0;
  return () => {
    if (Date.now() - last < everyMs) return;
    last = Date.now();
    try {
      if (!awaited(projectRoot, runId)) return;
      const board = sharedBoard(projectRoot);
      const me = { floor: floor ?? hostname() };
      noteRequests(projectRoot, board, me);
      deliverRequests(projectRoot, board, me);
    } catch {
      /* sin red o sin tablero: se intenta en la próxima vuelta */
    }
  };
}

/** Lo que hace el panel cada vez que lee el tablero: recuerda en qué están los pedidos de esta PC y entrega lo que llegó. */
export function syncRequests(projectRoot, board, me = {}) {
  noteRequests(projectRoot, board, me);
  return deliverRequests(projectRoot, board, me);
}
