/**
 * **Cerrar el sprint** de un proyecto que se trabaja entre varias oficinas, y lo que viene con el cierre: la retro.
 *
 * Cerrar es, en orden:
 *  1. **Integrar** lo terminado (`run/integrate.mjs`): juntar las ramas de los ítems en una sola. Si dos chocan, el
 *     sprint **no se cierra**: el choque vuelve al backlog como un ítem para la oficina dueña, y se cierra después.
 *  2. **Cerrar en el tablero** (`closeSharedSprint`): los ítems que entraron quedan en este sprint, se destraba lo que
 *     dependía de ellos y lo que no se terminó pasa al sprint que sigue.
 *  3. **La retro**, que arma el mismo cierre (`board/retro.mjs`): los hechos y las acciones para decidir.
 *
 * Un ítem terminado **sin sesión** (a mano) no tiene rama: se cierra igual. Uno que terminó en otra PC y **no publicó**
 * su sesión queda afuera de este cierre (no se puede juntar): entra en el próximo.
 *
 * La retro la puede completar el **equipo Scrum** (el pack `scrum`): lee los hechos en
 * `specs/scrum/retro/sprint-<n>.md` (`writeRetroBrief`) y deja sus propuestas en `specs/scrum/retro.json`; una
 * persona las suma a la retro o las descarta (`readRetroProposal`, `applyRetroProposal`). Aceptar una acción la
 * anota en la **memoria del proyecto** (`memory/store.mjs`), que se comparte entre las PCs: así la ven los agentes de
 * todas las oficinas en el sprint que sigue. Nada se aplica solo.
 *
 * Corre `git` contra la red: llamarlo desde un proceso aparte (`engineCall` en el panel).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { remember } from "../memory/store.mjs";
import { integrate, integrationPlan } from "../run/integrate.mjs";
import { archivePlanFile, planFileSeen } from "./plan.mjs";
import { retroMarkdown } from "./retro.mjs";
import { closeSharedSprint, decideRetroAction, proposeRetroActions, sharedBoard } from "./shared.mjs";

/** Dónde deja sus propuestas el equipo Scrum, y dónde lee los hechos de cada sprint. */
export const RETRO_FILE = join("specs", "scrum", "retro.json");
export const retroBriefFile = (n) => join("specs", "scrum", "retro", `sprint-${n}.md`);

/**
 * Qué pasaría si se cierra el sprint ahora: qué ítems entran, cuáles quedan afuera y por qué.
 * @returns {{ shared: boolean, offline: boolean, error: string|null, current: number, goal: string|null,
 *   closing: object[], left: object[], carried: object[], opens: object[], merge: number, bases: object[] }}
 *   `closing`: lo terminado que entra · `left`: terminado que queda afuera (otra PC no publicó su sesión) ·
 *   `carried`: lo de este sprint sin terminar · `opens`: lo que se destraba · `merge`: cuántas ramas hay que juntar
 */
export function sprintClosePlan(projectRoot, { plan = integrationPlan } = {}) {
  const p = plan(projectRoot);
  if (!p.shared) return { shared: false, offline: false, error: p.error, current: 1, goal: null, closing: [], left: [], carried: [], opens: [], merge: 0, bases: [] };
  const current = p.sprint?.current ?? 1;
  const open = p.fronts.filter((f) => f.status === "done" && !f.closed);
  const closing = open.filter((f) => f.source !== "unpublished");
  const ids = new Set(closing.map((f) => f.id));
  const carried = p.fronts.filter((f) => f.status !== "done" && f.sprint === current);
  // Se destraba lo que solo esperaba a ítems que ahora cierran (o ya cerrados)
  const byId = new Map(p.fronts.map((f) => [f.id, f]));
  const opens = p.fronts.filter((f) => f.status !== "done" && f.sprint > current && (f.dependsOn ?? []).every((d) => !byId.has(d) || byId.get(d).closed || ids.has(d)));
  return {
    shared: true,
    offline: p.offline,
    error: p.error,
    current,
    goal: p.sprint?.goal ?? null,
    closing,
    left: open.filter((f) => f.source === "unpublished"),
    carried,
    opens,
    merge: closing.filter((f) => f.source === "local" || f.source === "remote").length,
    bases: p.bases ?? [],
  };
}

/**
 * Cierra el sprint en curso.
 * @param {string} projectRoot
 * @param {{ by?: { account?: string|null, floor?: string|null }, onto?: string|null }} [opts]  `onto`: la sesión
 *   terminada de la que parte la integración (la del sprint anterior); sin ella, la rama principal
 * @param {object} [deps]  para las pruebas
 * @returns {{ ok: boolean, sprint: number|null, items: string[], carried: string[], opened: string[], left: string[],
 *   integration: object|null, retro: object|null, brief: string|null }}
 *   `ok: false`: la integración chocó (`integration.conflict`) y el sprint sigue abierto
 */
export function closeSprint(projectRoot, { by = {}, onto = null } = {}, { plan = integrationPlan, merge = integrate, close = closeSharedSprint } = {}) {
  const p = sprintClosePlan(projectRoot, { plan });
  if (!p.shared) throw new Error("Este proyecto no tiene un repositorio remoto: los sprints son de los proyectos que se trabajan entre varias PCs");
  if (p.offline) throw new Error(`No se pudo llegar al repositorio remoto: para cerrar el sprint hace falta conexión\n${p.error ?? ""}`.trim());
  if (!p.closing.length) {
    throw new Error(p.left.length ? "Lo terminado todavía no se publicó: pediles a esas PCs que publiquen su sesión y cerrá el sprint después" : "Todavía no hay nada terminado para cerrar el sprint");
  }
  // 1. Juntar las ramas (si lo terminado se hizo con sesiones)
  let integration = null;
  if (p.merge) {
    integration = merge(projectRoot, { by, onto });
    if (!integration.ok) return { ok: false, sprint: null, items: [], carried: [], opened: [], left: p.left.map((f) => f.id), integration, retro: null, brief: null };
  }
  // 2. Cerrar: lo que entró en la integración y lo que se terminó sin sesión
  const merged = new Set((integration?.merged ?? []).map((m) => m.front));
  const ids = p.closing.filter((f) => f.source === "none" || merged.has(f.id)).map((f) => f.id);
  if (!ids.length) throw new Error("Ninguna de las ramas de lo terminado se pudo bajar: pediles a esas PCs que publiquen su sesión");
  const closed = close(projectRoot, { ids, by, run: integration?.run ?? null, integration });
  // 3. Los hechos de la retro, a mano del equipo Scrum (si no se puede escribir, la retro igual quedó en el tablero)
  let brief = null;
  try {
    brief = writeRetroBrief(projectRoot, { n: closed.sprint, goal: p.goal, retro: closed.retro });
  } catch {
    /* informativo */
  }
  return { ok: true, sprint: closed.sprint, items: closed.items, carried: closed.carried, opened: closed.opened, left: p.left.map((f) => f.id), integration, retro: closed.retro ?? null, brief, pending: Boolean(closed.pending) };
}

/**
 * Deja los hechos de la retro de un sprint en `specs/scrum/retro/sprint-<n>.md`, para que el equipo Scrum los lea.
 * @param {{ n: number, goal?: string|null, retro: object }|number} sprint  el sprint (o su número: se busca en el tablero)
 * @returns {string|null}  la ruta dentro del proyecto, o null si ese sprint no tiene retro
 */
export function writeRetroBrief(projectRoot, sprint) {
  const s = typeof sprint === "number" ? sharedBoard(projectRoot).sprints.history.find((x) => x.n === sprint) : sprint;
  const md = s?.retro ? retroMarkdown(s) : "";
  if (!md) return null;
  const rel = retroBriefFile(s.n);
  const file = join(projectRoot, rel);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, md);
  return rel.replace(/\\/g, "/");
}

const text = (v, max) => {
  const s = String(v ?? "").replace(/\r\n/g, "\n").trim().slice(0, max);
  return s || null;
};
const pick = (o, ...keys) => {
  for (const k of keys) if (o && o[k] !== undefined && o[k] !== null) return o[k];
  return undefined;
};

/**
 * Las acciones que propone el equipo Scrum para la retro de un sprint (`specs/scrum/retro.json`):
 * `{ "sprint": 2, "propuestas": [{ "titulo": "…", "detalle": "…", "tipo": "herramienta|skill|backlog|acuerdo|proceso" }] }`.
 * @returns {{ sprint: number|null, actions: { text: string, kind: string }[], problems: string[] }|null}
 *   null: no hay propuesta, o ya se sumó o se descartó tal como está
 */
export function readRetroProposal(projectRoot) {
  const file = join(projectRoot, RETRO_FILE);
  if (!existsSync(file)) return null;
  const raw = readFileSync(file, "utf8");
  if (planFileSeen(projectRoot, raw)) return null;
  let doc;
  try {
    doc = JSON.parse(raw.replace(/^﻿/, ""));
  } catch (err) {
    return { sprint: null, actions: [], problems: [`La propuesta de la retro no se puede leer (no es JSON válido): ${err.message}`] };
  }
  const list = pick(doc, "propuestas", "acciones", "proposals", "actions");
  const sprint = Number(pick(doc, "sprint"));
  const problems = [];
  if (!Number.isInteger(sprint) || sprint < 1) problems.push("La propuesta no dice de qué sprint es la retro");
  if (!Array.isArray(list) || !list.length) problems.push("La propuesta de la retro no trae acciones");
  const actions = [];
  for (const a of Array.isArray(list) ? list.slice(0, 20) : []) {
    const title = text(pick(a, "titulo", "título", "title"), 200);
    const detail = text(pick(a, "detalle", "descripcion", "descripción", "detail"), 380);
    if (!title) continue;
    actions.push({ text: detail ? `${title}: ${detail}` : title, kind: text(pick(a, "tipo", "kind"), 40) ?? "otro" });
  }
  if (Array.isArray(list) && list.length && !actions.length) problems.push("Ninguna acción de la propuesta tiene título");
  return { sprint: Number.isInteger(sprint) && sprint >= 1 ? sprint : null, actions, problems };
}

/** Suma las propuestas del equipo Scrum a la retro de su sprint (quedan abiertas: las decide una persona). */
export function applyRetroProposal(projectRoot, { by = {} } = {}, { propose = proposeRetroActions } = {}) {
  const p = readRetroProposal(projectRoot);
  if (!p) throw new Error("No hay una propuesta del equipo para la retro");
  if (p.problems.length) throw new Error(`La propuesta no se puede sumar:\n${p.problems.join("\n")}`);
  const result = propose(projectRoot, p.sprint, p.actions, { by });
  archivePlanFile(projectRoot, RETRO_FILE, "sumada");
  return result;
}

/** Descarta la propuesta del equipo (no se vuelve a ofrecer; el archivo queda como está). */
export function discardRetroProposal(projectRoot) {
  archivePlanFile(projectRoot, RETRO_FILE, "descartada");
  return { ok: true };
}

/**
 * La persona decide una acción de la retro. Si la **acepta**, queda anotada como una decisión en la memoria del
 * proyecto (la que se comparte entre las PCs): los agentes de todas las oficinas la reciben en sus próximas sesiones.
 * @param {"accepted"|"discarded"|"open"} status
 */
export function decideRetro(projectRoot, n, id, status, { by = {} } = {}, { decide = decideRetroAction, note = remember } = {}) {
  const result = decide(projectRoot, n, id, status, { by });
  if (status === "accepted" && result?.action?.text) {
    try {
      note(projectRoot, { texto: `Retro del sprint ${n}: ${result.action.text}`.slice(0, 600), tipo: "decision" });
    } catch {
      /* la decisión ya quedó en el tablero */
    }
  }
  return result;
}
