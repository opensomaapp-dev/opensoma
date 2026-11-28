/**
 * **Cerrar el sprint** de un proyecto que se trabaja entre varias oficinas, y lo que viene con el cierre: la retro.
 *
 * Cerrar es, en orden:
 *  1. **Integrar** lo terminado (`run/integrate.mjs`): juntar las ramas de los ítems en una sola. Si dos chocan, el
 *     sprint **no se cierra**: el choque vuelve al backlog como un ítem para la oficina dueña, y se cierra después.
 *  2. **El pull request del sprint** (`openSprintPr`): esa rama sube al remoto como `sprint/<n>` y se abre **un solo
 *     PR** contra la rama principal, con todo lo del sprint. Los ítems no abren el suyo (entregan su rama: ver
 *     `deliverItem` en `run/project-task.mjs`): antes cada uno abría su PR y chocaban entre ellos al mergearlos de a
 *     uno. La integración junta todo lo terminado desde la rama principal, así que si el PR del sprint anterior no se
 *     mergeó, el de este lo incluye (alcanza con mergear el último). Abrirlo usa `gh` con la sesión de la persona; si
 *     no está, el cierre sigue y devuelve el link para abrirlo en GitHub.
 *  3. **Cerrar en el tablero** (`closeSharedSprint`): los ítems que entraron quedan en este sprint (con la rama y el PR)
 *     y lo que no se terminó pasa al sprint que sigue. Lo que dependía de un ítem ya se destrabó cuando ese ítem se
 *     terminó; las sesiones que arrancan después parten de `sprint/<n>` mientras su PR no se mergee (`itemBase`).
 *  4. **La retro**, que arma el mismo cierre (`board/retro.mjs`): los hechos y las acciones para decidir.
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
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { sharedProject } from "../lib/shared-project.mjs";
import { runsDir } from "../run/engine.mjs";
import { NETWORK_MS, gitRemote, remoteOf } from "../run/relay.mjs";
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
export function closeSprint(projectRoot, { by = {}, onto = null } = {}, { plan = integrationPlan, merge = integrate, close = closeSharedSprint, pullRequest = openSprintPr } = {}) {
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
  // 2. Un solo PR con todo el sprint (si no se pudo subir la rama, no se cierra: se reintenta)
  const pr = integration?.branch ? pullRequest(projectRoot, { n: p.current, goal: p.goal, integration }) : null;
  const closed = close(projectRoot, { ids, by, run: integration?.run ?? null, integration, branch: pr?.branch ?? null, pr: pr?.pr ?? null });
  // 3. Los hechos de la retro, a mano del equipo Scrum (si no se puede escribir, la retro igual quedó en el tablero)
  let brief = null;
  try {
    brief = writeRetroBrief(projectRoot, { n: closed.sprint, goal: p.goal, retro: closed.retro });
  } catch {
    /* informativo */
  }
  return {
    ok: true,
    sprint: closed.sprint,
    items: closed.items,
    carried: closed.carried,
    opened: closed.opened,
    left: p.left.map((f) => f.id),
    integration,
    retro: closed.retro ?? null,
    brief,
    pending: Boolean(closed.pending),
    pr: pr ? { branch: pr.branch, url: pr.pr?.url ?? null, number: pr.pr?.number ?? null, link: pr.link ?? null, error: pr.error ?? null } : null,
  };
}

function gh(cwd, args) {
  const r = spawnSync("gh", args, { cwd, encoding: "utf8", windowsHide: true, timeout: NETWORK_MS, env: { ...process.env, GH_PROMPT_DISABLED: "1", GIT_TERMINAL_PROMPT: "0" } });
  if (r.error) return { ok: false, out: "", err: r.error.code === "ENOENT" ? "no está instalada la herramienta de GitHub (gh)" : r.error.message };
  return { ok: r.status === 0, out: (r.stdout ?? "").trim(), err: (r.stderr ?? "").trim() };
}

/** El link y el número de un PR, de lo que contestó `gh` (el link va en la última línea). */
export function prOf(text) {
  const last = String(text ?? "").trim().split(/\r?\n/).at(-1) ?? "";
  const m = /^(https:\/\/\S+\/pull\/(\d+))\s*$/.exec(last.trim());
  return m ? { url: m[1], number: Number(m[2]) } : null;
}

/**
 * Sube la rama de la integración como `sprint/<n>` y abre el pull request del sprint contra la rama principal.
 * @param {{ n: number, goal?: string|null, integration: { branch: string, base?: string|null, run?: string|null, merged?: object[] } }} sprint
 * @returns {{ branch: string, pr: { url: string, number: number }|null, link: string|null, error: string|null }}
 *   `link`: para abrirlo a mano si `gh` no pudo (solo GitHub)
 * @throws si no se pudo subir la rama (sin ella no hay PR ni de dónde partir el sprint que sigue)
 */
export function openSprintPr(projectRoot, { n, goal = null, integration }, { git = gitRemote, cli = gh } = {}) {
  const remote = remoteOf(projectRoot);
  const branch = `sprint/${n}`;
  // Forzado: si un cierre anterior de este mismo sprint chocó o se cortó, la rama se rehace con lo de ahora
  const pushed = git(projectRoot, ["push", remote, `+refs/heads/${integration.branch}:refs/heads/${branch}`], { allowFail: true, timeoutMs: NETWORK_MS });
  if (!pushed.ok) throw new Error(`No se pudo subir la rama del sprint (${branch}) al repositorio remoto:\n${pushed.err || pushed.out}`);
  const prefix = `${remote}/`;
  const raw = String(integration.base ?? "main");
  const baseBranch = (raw.startsWith(prefix) ? raw.slice(prefix.length) : raw) || "main";
  const title = `Sprint ${n}${goal ? `: ${goal}` : ""}`.slice(0, 250);
  let report = "";
  try {
    if (integration.run) report = readFileSync(join(runsDir(projectRoot), integration.run, "ENTREGA.md"), "utf8");
  } catch {
    /* sin el informe: va el resumen */
  }
  const items = (integration.merged ?? []).map((m) => `- **${m.front}** ${m.title ?? ""}${m.by ? ` — ${m.by}` : ""}`.trim());
  const body = [
    `Todo lo del sprint ${n}${goal ? ` — ${goal}` : ""}, junto y sin conflictos.`,
    "",
    ...(items.length ? ["## Ítems", "", ...items, ""] : []),
    "Si el PR de un sprint anterior todavía no se mergeó, este ya lo incluye: alcanza con mergear este.",
    "",
    ...(report ? ["<details><summary>Informe de la integración</summary>", "", report.trim(), "", "</details>", ""] : []),
    "_Lo abrió opensoma al cerrar el sprint._",
  ].join("\n");
  const repo = sharedProject(projectRoot)?.repo ?? null;
  const link = repo && repo.startsWith("github.com/") ? `https://${repo}/compare/${encodeURIComponent(baseBranch)}...${encodeURIComponent(branch)}?expand=1` : null;
  const tmp = mkdtempSync(join(tmpdir(), "opensoma-pr-"));
  try {
    const file = join(tmp, "cuerpo.md");
    writeFileSync(file, body);
    const made = cli(projectRoot, ["pr", "create", "--base", baseBranch, "--head", branch, "--title", title, "--body-file", file]);
    let pr = made.ok ? prOf(made.out) : null;
    // Ya había uno abierto para esta rama (se volvió a cerrar el mismo sprint): es ese
    if (!pr) pr = prOf(cli(projectRoot, ["pr", "view", branch, "--json", "url", "--jq", ".url"]).out);
    return { branch, pr, link, error: pr ? null : made.err || made.out || "no se pudo abrir el pull request" };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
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
