import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ApiError } from "@/lib/api/client";
import { cachedEngineCall, engineCall, forgetEngineCache } from "@/lib/engine-worker";
import { getProjectRoot } from "@/lib/fs/packs-fs";
import { tr } from "@/i18n/text";
import type { Who } from "@/lib/who";

/**
 * El tablero del proyecto, compartido entre las PCs por el repositorio remoto (`board/shared.mjs` del motor). Cada
 * lectura y cada cambio hablan con el remoto: van en un proceso aparte. La lectura se recuerda unos segundos y se
 * renueva por detrás, así la pantalla no espera a la red cada vez.
 *
 * Para la persona es el **backlog** del proyecto: cada tarea es un ítem, y los **sprints** salen de las dependencias
 * (en el código siguen siendo tareas y frentes). Cerrar el sprint junta lo terminado y destraba lo que sigue.
 */
export type SharedPerson = { account: string | null; floor: string | null };
export type SharedTask = {
  id: string;
  title: string;
  description: string | null;
  /** El frente: de qué otras depende, a qué PC le toca y qué entrega */
  dependsOn?: string[];
  assignedTo?: string | null;
  deliverables?: string | null;
  /** Qué oficio pide (el tipo de trabajo, en palabras): con eso se sugiere qué equipo lo puede hacer (`lib/craft.ts`) */
  craft?: string | null;
  /** El programa (lo calcula el motor al leer): a cuáles espera, a cuáles bloquea y su lugar en el orden de integración */
  waitingFor?: string[];
  blocks?: string[];
  order?: number;
  /** Su sprint: en cuál se cerró o, si todavía no, en cuál le toca · `closed`: ya entró en un cierre · `waitingClose`: de las que depende, las que terminaron pero falta cerrar su sprint (un opensoma anterior no los manda) */
  sprint?: number;
  closed?: boolean;
  waitingClose?: string[];
  /** Sus contratos: los archivos que entrega, y los que tiene que respetar (de los frentes de los que depende) */
  contracts?: string[];
  expects?: { from: string; file: string }[];
  status: "todo" | "doing" | "done";
  createdAt: string | null;
  createdBy: SharedPerson;
  claim: (SharedPerson & { run: string | null; at: string | null }) | null;
  doneAt: string | null;
  doneBy: SharedPerson | null;
  note: string | null;
  /** Costos: su tope de gasto, lo que gastaron sus sesiones (cada una con su PC y sus herramientas) y si se frenó sin cupo */
  budgetUsd?: number | null;
  /** Su tope de consumo, en tokens (es el que vale para todas las herramientas: casi ninguna informa dólares) */
  budgetTokens?: number | null;
  spent?: { usd: number; tokens?: number; runs: Record<string, { usd: number; floor: string | null; tools: Record<string, number>; tokens?: number; toolTokens?: Record<string, number> }> } | null;
  stalled?: { tool: string | null; floor: string | null; text: string | null; at: string | null } | null;
  /** Su sesión espera a una persona (una aprobación, una consulta) */
  waiting?: { floor: string | null; text: string | null; at: string | null } | null;
  /** Tiene un cambio de esta PC que todavía no subió (se hizo sin conexión) */
  pending?: boolean;
  updatedAt: string | null;
};
/** Lo gastado en el proyecto, sumando lo que informaron todas las PCs (`boardCosts` del motor) */
export type BoardCosts = {
  usd: number;
  /** El total en tokens: la medida pareja entre herramientas (un opensoma anterior no lo manda) */
  tokens?: number;
  fronts: { id: string; title: string; status: string; usd: number; tokens?: number; budgetUsd: number | null; budgetTokens?: number | null; over: boolean }[];
  offices: { floor: string; usd: number; tokens?: number; budgetUsd: number | null; budgetTokens?: number | null; over: boolean }[];
  tools: { tool: string; usd: number; tokens?: number }[];
  /** Lo de las sesiones que no salieron de un ítem (ya sumado al total, a las PCs y a las herramientas; un opensoma anterior no lo manda) */
  loose?: { usd: number; tokens: number; runs: number };
};
/** La salud de un frente (`board/insight.mjs` del motor): en qué está, hace cuánto, cuánto trabajó y cuánto estuvo frenado */
export type FrontHealth = {
  id: string;
  title: string;
  status: string;
  floor: string | null;
  state: "done" | "quota" | "person" | "cap" | "doing" | "blocked" | "ready";
  since: string | null;
  ageMs: number;
  workedMs: number;
  /** sin cupo */
  stalledMs: number;
  /** esperando a una persona */
  waitingMs: number;
  stalls: number;
  /** vueltas que le pidió el revisor (o los tests) a sus sesiones */
  rework: number;
  reopened: number;
  detail: string | null;
  waitingFor: string[];
  /** terminaron, pero falta cerrar su sprint */
  waitingClose?: string[];
  /** conviene mirarlo */
  attention: boolean;
};
/** Algo que pasó en el tablero, en cualquier PC */
export type BoardEvent = { at: string; kind: string; id: string | null; title: string | null; floor: string | null; account: string | null; to?: string | null; text?: string | null };
/** Dos frentes que todavía no se juntaron y tocaron lo mismo */
export type FrontClash = {
  a: string;
  b: string;
  aTitle: string;
  bTitle: string;
  aFloor: string | null;
  bFloor: string | null;
  /** archivos que cambiaron los dos (algunos; `sameCount` es el total) */
  same: string[];
  sameCount: number;
  /** archivos que cambió uno (`changedBy`) y usan algo que cambió el otro (`dependsOn`) */
  uses: { file: string; changedBy: string; dependsOn: string }[];
  usesCount: number;
};
/** La eficiencia del consumo: lo que cuesta un frente terminado, lo que se fue en repetir y cada herramienta en cada rol */
export type BoardEfficiency = {
  tokens: number;
  redoTokens: number;
  redoShare: number;
  doneFronts: number;
  perDone: number | null;
  fronts: { id: string; title: string; tokens: number; redoTokens: number; redoShare: number }[];
  roles: { role: string; tools: { tool: string; tokens: number; steps: number; redo: number; perStep: number | null; redoShare: number }[] }[];
};
/** El cierre del proyecto: cuánto duró, cuánto se trabajó y cuánto se usó, en total, por PC y por frente (`summaryOf` del motor) */
export type BoardSummary = {
  finished: boolean;
  /** cuándo se tomó el primer frente, y cuándo terminó el último (null: todavía no terminó) */
  startedAt: string | null;
  endedAt: string | null;
  elapsedMs: number;
  fronts: number;
  done: number;
  /** la suma del tiempo que cada frente estuvo tomado; sin cupo; esperando a una persona */
  workedMs: number;
  stalledMs: number;
  waitingMs: number;
  sessions: number;
  tokens: number;
  usd: number;
  redoTokens: number;
  rework: number;
  reopened: number;
  offices: { floor: string; fronts: number; done: number; workedMs: number; sessions: number; tokens: number; usd: number }[];
  rows: { id: string; title: string; status: string; floor: string | null; workedMs: number; haltedMs: number; sessions: number; tokens: number; usd: number; rework: number }[];
};
/** La marcha del proyecto: el avance contra la fecha, la salud de cada frente y la línea de tiempo */
export type BoardInsight = {
  /** Lo que sigue lo manda un opensoma de esta versión en adelante */
  clashes?: FrontClash[];
  efficiency?: BoardEfficiency;
  summary?: BoardSummary;
  progress: { total: number; done: number; doing: number; todo: number; perDay: number; etaAt: string | null; deadline: string | null; daysLeft: number | null; late: boolean | null; series: { day: string; done: number }[] };
  fronts: FrontHealth[];
  attention: number;
  timeline: BoardEvent[];
};
/**
 * Un **pedido entre oficinas** (`board/shared.mjs` del motor): lo que una PC necesita de otra. `open`: sin responder ·
 * `waiting`: todavía no está, lo entrega el frente `waitingFor` (se responde solo cuando termine) · `answered`.
 */
export type OfficeRequest = {
  id: string;
  text: string;
  from: SharedPerson;
  /** A qué PC se le pide (null: a cualquiera que lo tenga) */
  to: string | null;
  /** Para qué es en la oficina que pide: su sesión, la consulta que la frena, la tarea y el rol */
  run: string | null;
  question: string | null;
  task: string | null;
  role: string | null;
  /** Cómo vistió la persona a su Vos en la oficina que pide (para su visita en la sala de la otra); un opensoma anterior no lo manda */
  look?: Record<string, string | null> | null;
  status: "open" | "waiting" | "answered";
  waitingFor: string | null;
  hold: { text: string | null; by: SharedPerson; at: string | null } | null;
  answer: { text: string; files: string[]; by: SharedPerson; at: string | null; front: string | null; auto: boolean; /** Se cerró porque alguien cortó la llamada (no es una respuesta). */ hungUp?: boolean } | null;
  /** La charla de la videollamada entre las dos oficinas (un opensoma anterior no la manda) */
  messages?: { text: string; by: SharedPerson; at: string | null; /** No pudo atender la llamada: «intentá más tarde». */ busy?: boolean; /** Atendió la llamada. */ accepted?: boolean; /** Cortó la llamada. */ ended?: boolean }[];
  createdAt: string | null;
  updatedAt: string | null;
};
/** Una acción de una retro: qué cambiar, de dónde salió (opensoma o el equipo Scrum) y qué decidió la persona */
export type RetroAction = { id: string; kind: string; source: "auto" | "equipo"; params: Record<string, string | number>; text: string; status: "open" | "accepted" | "discarded"; by?: SharedPerson; at?: string | null };
/** Los hechos de un sprint (`board/retro.mjs` del motor): números, sin opinión */
export type RetroFacts = {
  sprint: number;
  items: { id: string; title: string; floor: string | null; workedMs: number; stalledMs: number; waitingMs: number; stalls: number; reopened: number; rework: number; sessions: number; tokens: number; redoTokens: number; over: boolean }[];
  carried: { id: string; title: string; status: string; floor: string | null }[];
  totals: { items: number; carried: number; workedMs: number; stalledMs: number; waitingMs: number; stalls: number; rework: number; reopened: number; sessions: number; tokens: number; redoTokens: number };
  tools: { role: string; tool: string; steps: number; redo: number; tokens: number; redoShare: number }[];
  quota: { tool: string; times: number }[];
  requests: { asked: number; open: number; slow: number };
  integration: { conflict: { front: string; with: string[]; files: string[] } | null; missingContracts: { front: string; file: string }[]; contractIssues: { front: string; from: string; file: string; kind: string }[]; unpublished: { front: string; by: string | null }[] } | null;
};
/** Un sprint cerrado, con su retro */
export type ClosedSprint = {
  n: number;
  goal: string | null;
  closedAt: string | null;
  closedBy: SharedPerson;
  items: string[];
  carried: string[];
  opened: string[];
  /** La sesión de la integración de ese cierre (null: lo terminado no tenía ramas) */
  run: string | null;
  /** La rama con todo lo del sprint (`sprint/<n>`) y su pull request, si se pudo abrir */
  branch?: string | null;
  pr?: { url: string; number: number | null } | null;
  retro: { at: string | null; facts: RetroFacts; actions: RetroAction[] } | null;
};
/** Los sprints del proyecto: el que está en curso, los objetivos de los que vienen y los cerrados */
export type SprintsView = { current: number; goal: string | null; goals: Record<string, string>; closable: number; history: ClosedSprint[] };
/**
 * La ayuda entre oficinas (`run/help.mjs` del motor): una tarea interna que la sesión de un ítem le prestó a otra PC.
 * `open`: nadie la tomó · `doing`: la hace otra PC · `done`: la terminó y la junta la dueña · `failed`: no pudo (la hace
 * la dueña) · `merged`: ya se juntó · `cancelled`: la dueña la recuperó.
 */
export type BoardHelp = {
  id: string;
  item: string;
  task: string;
  title: string;
  role: string | null;
  team: string | null;
  status: "open" | "doing" | "done" | "failed" | "merged" | "cancelled";
  owner: SharedPerson & { run: string | null };
  helper: (SharedPerson & { run: string | null; at: string | null; seen?: string | null }) | null;
  result: { branch: string | null; sha: string | null; note: string | null } | null;
  createdAt: string | null;
  updatedAt: string | null;
};
/** Cómo ayuda esta PC: si está prendida y con qué equipo (automático o el que eligió la persona) */
export type HelpConfig = { on: boolean; mode: "auto" | "manual"; team: string | null };
export type SharedBoard = {
  tasks: SharedTask[];
  /** Los sprints (un opensoma anterior no los manda) */
  sprints?: SprintsView;
  /** Los pedidos entre oficinas (un opensoma anterior no los manda) */
  requests?: OfficeRequest[];
  /** ¿Esta PC contesta sola los pedidos que ya puede resolver? (`board/request-auto.mjs`; se apaga por PC y por proyecto) */
  autoAnswer?: boolean;
  /** La marcha del proyecto (un opensoma anterior no la manda) y su fecha objetivo («AAAA-MM-DD») */
  insight?: BoardInsight;
  deadline?: string | null;
  /** El tope de gasto de cada PC en este proyecto */
  offices?: Record<string, { budgetUsd: number | null; budgetTokens?: number | null }>;
  costs?: BoardCosts;
  /** Cuántos cambios de esta PC esperan conexión para subir */
  queued?: number;
  /** Cambios hechos sin conexión que no entraron (otra PC hizo algo que los contradice) */
  notes?: { at: string; text: string }[];
  /** No se llegó al remoto: se muestra la última copia */
  offline: boolean;
  error: string | null;
  /** false: el proyecto no tiene repositorio remoto (no hay tablero compartido) */
  shared: boolean;
  /** El nombre de esta PC en el tablero (para saber cuáles tareas son suyas) */
  floor: string;
  /** La ayuda entre oficinas: las tareas prestadas, las PCs que se ofrecen para ayudar (un opensoma anterior no las manda) */
  helps?: BoardHelp[];
  helpers?: Record<string, { idle: boolean; team: string | null; at: string | null }>;
  /** Cómo ayuda esta PC, y lo que la persona tiene que resolver para que pueda ayudar (null: nada) */
  help?: HelpConfig;
  helpNeeds?: string | null;
};

const READ_MS = 8_000;
const NETWORK_MS = 5 * 60_000;
const key = () => `tablero-compartido:${getProjectRoot()}`;

/** Con qué nombre figura esta PC: el que manda opensoma, o el de la máquina si el panel se abrió sin opensoma. */
const floorOf = (who: Who) => who.floor ?? os.hostname();

export async function getSharedBoard(who: Who, { fresh = false }: { fresh?: boolean } = {}): Promise<SharedBoard> {
  // `fresh`: otra PC avisó que el tablero cambió; lo que se recordaba ya no sirve
  if (fresh) forgetEngineCache(key());
  const board = await cachedEngineCall(key(), READ_MS, () => engineCall<Omit<SharedBoard, "floor">>("board/shared.mjs", "sharedBoard", [getProjectRoot()], { timeoutMs: NETWORK_MS }));
  const floor = floorOf(who);
  if (board.shared) catchUpLooseRuns();
  // La ayuda entre oficinas: esta PC se ofrece si está libre y toma lo que le prestan (si la persona la prendió)
  const help = readHelpConfig();
  if (board.shared && (help.on || board.helpers?.[floor])) helpAlone({ account: who.account, floor });
  deliverToSessions(board.requests ?? [], floor);
  const autoAnswer = autoAnswerOn();
  if (autoAnswer) answerAlone(board.requests ?? [], { account: who.account, floor });
  return { ...board, floor, autoAnswer, help, helpNeeds: help.on ? (helpState.get(getProjectRoot())?.needs ?? null) : null };
}

/** Cuándo se revisó, por proyecto, si quedaron sesiones sin ítem cuyo gasto no se sumó al tablero. */
const looseCheckedAt = new Map<string, number>();
/**
 * Las sesiones de esta PC que no salieron de un ítem (la planificación, una suelta) y cuyo gasto todavía no está en
 * el consumo del proyecto: las que terminaron antes de que se sumara, o mientras no había conexión. Lo hace el motor
 * (`reportLooseRuns`) en un proceso aparte, cada tanto y sin esperarlo; si subió algo, el tablero se lee de nuevo.
 */
function catchUpLooseRuns() {
  const root = getProjectRoot();
  if (Date.now() - (looseCheckedAt.get(root) ?? 0) < 10 * 60_000) return;
  looseCheckedAt.set(root, Date.now());
  engineCall<{ runs: string[]; error: string | null } | null>("run/project-task.mjs", "reportLooseRuns", [root], { timeoutMs: NETWORK_MS })
    .then((r) => {
      if (r?.runs?.length) forgetEngineCache(key());
    })
    .catch(() => {});
}

// ─── La ayuda entre oficinas ────────────────────────────────────────────────────────────────────────────────────

/** Lo último que se revisó por proyecto, si hay una toma en marcha, y lo que la persona tiene que resolver. */
const helpState = new Map<string, { at: number; busy: boolean; needs: string | null }>();

/** Cómo ayuda esta PC en este proyecto (un archivo chico del proyecto: `run/help.mjs`). */
function readHelpConfig(): HelpConfig {
  try {
    const v = JSON.parse(fs.readFileSync(path.join(getProjectRoot(), ".opensoma", "tablero", "ayuda.json"), "utf8"));
    return { on: v?.on === true, mode: v?.mode === "manual" ? "manual" : "auto", team: typeof v?.team === "string" ? v.team : null };
  } catch {
    return { on: false, mode: "auto", team: null };
  }
}

/**
 * La PC libre ayuda sola: se ofrece en el tablero y, si hay una tarea prestada que puede hacer, la toma y lanza la
 * sesión que la hace (con el equipo automático o el que eligió la persona). Si le falta algo (un equipo con ese rol),
 * queda dicho para la persona en Pisos. Corre en el motor, en un proceso aparte, cada tanto y sin esperarlo.
 */
function helpAlone(by: { account: string | null; floor: string }) {
  const root = getProjectRoot();
  const st = helpState.get(root) ?? { at: 0, busy: false, needs: null };
  // Se revisa cada medio minuto (cada lectura del tablero no: va contra la red)
  if (st.busy || Date.now() - st.at < 30_000) return;
  helpState.set(root, { ...st, at: Date.now(), busy: true });
  void (async () => {
    let needs: string | null = null;
    try {
      const { newRunId, startRun } = await import("./runs-fs");
      const run = newRunId();
      const r = await engineCall<{ launch?: { run: string; team: string; help: Record<string, unknown>; order: string }; needs?: string; help?: string; idle?: boolean } | null>(
        "run/help.mjs",
        "helpTick",
        [root, { by, run }],
        { timeoutMs: NETWORK_MS },
      );
      if (r?.needs) needs = r.needs;
      if (r?.launch) {
        try {
          startRun(r.launch.order, null, r.launch.team, null, { id: r.launch.run, help: r.launch.help, by });
        } catch (err) {
          // No se pudo lanzar: la ayuda vuelve a la dueña (que la hace ella), con el motivo
          const why = err instanceof Error ? err.message : String(err);
          needs = tr("No se pudo lanzar la sesión de ayuda: {why}", { why });
          await engineCall("board/shared.mjs", "finishHelp", [root, String(r.launch.help.id), { by, ok: false, note: why.slice(0, 500) }], { timeoutMs: NETWORK_MS }).catch(() => {});
        }
        forgetEngineCache(key());
      }
    } catch {
      /* sin conexión o sin tablero: se reintenta en la próxima lectura */
    } finally {
      helpState.set(root, { at: Date.now(), busy: false, needs });
      if (needs !== st.needs) forgetEngineCache(key());
    }
  })();
}

/** Cómo ayuda esta PC (para la pantalla). */
export function getHelpConfig(): HelpConfig {
  return readHelpConfig();
}

/** Cambia cómo ayuda esta PC: prenderla, automático o manual, y en manual con qué equipo. */
export async function setHelp(input: Partial<HelpConfig>): Promise<HelpConfig> {
  const r = await engineCall<HelpConfig>("run/help.mjs", "setHelpConfig", [getProjectRoot(), input], { timeoutMs: 30_000 });
  helpState.delete(getProjectRoot());
  forgetEngineCache(key());
  return r;
}

/** ¿Esta PC contesta sola? Lo guarda el motor en un archivo chico del proyecto (`setAutoAnswer`). */
function autoAnswerOn(): boolean {
  try {
    return JSON.parse(fs.readFileSync(path.join(getProjectRoot(), ".opensoma", "tablero", "pedidos", "config.json"), "utf8"))?.auto !== false;
  } catch {
    return true;
  }
}

/** Los pedidos que esta PC ya mandó a contestar sola (el motor igual lo intenta una sola vez por pedido). */
const tried = new Set<string>();
/**
 * Los pedidos sin responder que le llegaron a esta oficina: la IA por defecto mira lo que su equipo ya hizo y, si lo
 * tiene, lo responde; si lo va a entregar un frente, lo deja en espera (`board/request-auto.mjs`). Tarda (corre una
 * herramienta): va en un proceso aparte y no se espera; al terminar, el tablero se lee de nuevo.
 */
function answerAlone(requests: OfficeRequest[], by: { account: string | null; floor: string }) {
  const root = getProjectRoot();
  const mine = requests.filter((r) => r.status === "open" && r.from.floor !== by.floor && (!r.to || r.to === by.floor) && !tried.has(`${root}:${r.id}`));
  if (!mine.length) return;
  for (const r of mine) tried.add(`${root}:${r.id}`);
  void engineCall("board/request-auto.mjs", "autoAnswerRequests", [root, { by }], { timeoutMs: 30 * 60_000 })
    .catch(() => {})
    .finally(() => forgetEngineCache(key()));
}

/** Lo último que se entregó de cada pedido de esta PC («R-3:waiting:P-2», «R-3:answered»): para no pedirlo de nuevo en cada lectura. */
const delivered = new Set<string>();
/**
 * Los pedidos de esta PC que cambiaron (quedaron en espera, o llegó la respuesta) se entregan a su sesión: la consulta
 * que la frenaba se responde sola (`board/requests.mjs`). No espera: es trabajo del motor, en un proceso aparte, y si
 * falla se intenta en la próxima lectura. La sesión también lo hace por su cuenta mientras espera, con la pantalla cerrada.
 */
function deliverToSessions(requests: OfficeRequest[], floor: string) {
  const root = getProjectRoot();
  const mine = requests.filter((r) => r.from.floor === floor && r.status !== "open");
  const fresh = mine.filter((r) => !delivered.has(`${root}:${r.id}:${r.status}:${r.waitingFor ?? ""}`));
  if (!fresh.length) return;
  const marks = fresh.map((r) => `${root}:${r.id}:${r.status}:${r.waitingFor ?? ""}`);
  for (const m of marks) delivered.add(m);
  void engineCall("board/requests.mjs", "syncRequests", [root, { requests: requests.filter((r) => r.from.floor === floor) }, { floor }], { timeoutMs: 60_000 }).catch(() => {
    for (const m of marks) delivered.delete(m);
  });
}

/**
 * Un pedido entre oficinas: pedirle algo a otra (`ask`, atado o no a la consulta que frena a una sesión), dejarlo en
 * espera de un frente (`hold`), responderlo (`answer`) o retirarlo (`cancel`). El autor sale del pedido, no lo elige la pantalla.
 */
export async function officeRequestOp(
  input:
    | { op: "ask"; text: string; to?: string | null; run?: string | null; question?: string | null }
    | { op: "hold"; request: string; front: string; text?: string | null }
    | { op: "answer"; request: string; text: string; files?: string[] }
    | { op: "cancel"; request: string }
    | { op: "say"; request: string; text: string; busy?: boolean; accepted?: boolean; ended?: boolean }
    | { op: "auto"; on: boolean },
  who: Who,
) {
  const by = { account: who.account, floor: floorOf(who) };
  const root = getProjectRoot();
  try {
    if (input.op === "ask") return await engineCall("board/requests.mjs", "requestFromOffice", [root, { text: input.text, to: input.to ?? null, by, run: input.run ?? null, question: input.question ?? null }], { timeoutMs: NETWORK_MS });
    if (input.op === "auto") return await engineCall("board/request-auto.mjs", "setAutoAnswer", [root, input.on]);
    if (input.op === "hold") return await engineCall("board/shared.mjs", "holdRequest", [root, input.request, { front: input.front, text: input.text ?? null, by }], { timeoutMs: NETWORK_MS });
    if (input.op === "say") return await engineCall("board/shared.mjs", "sayInRequest", [root, input.request, { text: input.text, busy: input.busy === true, accepted: input.accepted === true, ended: input.ended === true, by }], { timeoutMs: NETWORK_MS });
    if (input.op === "answer") return await engineCall("board/shared.mjs", "answerRequest", [root, input.request, { text: input.text, files: input.files ?? [], by }], { timeoutMs: NETWORK_MS });
    return await engineCall("board/shared.mjs", "cancelRequest", [root, input.request, { by }], { timeoutMs: NETWORK_MS });
  } catch (err) {
    throw new ApiError(err instanceof Error ? err.message : String(err), 409);
  } finally {
    forgetEngineCache(key());
  }
}

const OPS = {
  create: "createSharedTask",
  edit: "editSharedTask",
  claim: "claimSharedTask",
  release: "releaseSharedTask",
  finish: "finishSharedTask",
  reopen: "reopenSharedTask",
  remove: "removeSharedTask",
  move: "moveSharedTask",
  office: "setOfficeBudget",
  deadline: "setProjectDeadline",
  notes: "clearSharedNotes",
} as const;
export type SharedOp = keyof typeof OPS;

/** Un cambio en el tablero del proyecto (lo sube al remoto). El autor sale del pedido, no lo elige la pantalla. */
export async function sharedBoardOp(
  op: SharedOp,
  input: { op?: string; id?: string; title?: string; description?: string | null; dependsOn?: string[]; assignedTo?: string | null; deliverables?: string | null; craft?: string | null; budgetUsd?: number | null; budgetTokens?: number | null; note?: string | null; force?: boolean; run?: string | null; to?: string; floor?: string; date?: string | null },
  who: Who,
) {
  const by = { account: who.account, floor: floorOf(who) };
  const root = getProjectRoot();
  const args: unknown[] =
    op === "create"
      ? [root, { title: input.title, description: input.description ?? null, dependsOn: input.dependsOn ?? [], assignedTo: input.assignedTo ?? null, deliverables: input.deliverables ?? null, craft: input.craft ?? null, budgetUsd: input.budgetUsd ?? null, budgetTokens: input.budgetTokens ?? null, by }]
      : op === "edit"
        ? [root, input.id, Object.fromEntries((["title", "description", "dependsOn", "assignedTo", "deliverables", "craft", "budgetUsd", "budgetTokens"] as const).filter((k) => input[k] !== undefined).map((k) => [k, input[k]]))]
        : op === "move"
          ? [root, input.id, { to: input.to, by }]
          : op === "office"
            ? // Lo que no viene (dólares o tokens) queda como estaba
              [root, input.floor, { budgetUsd: input.budgetUsd, budgetTokens: input.budgetTokens }]
            : op === "deadline"
              ? [root, input.date ?? null, { by }]
              : op === "notes"
              ? [root]
        : op === "claim"
          ? [root, input.id, { by, run: input.run ?? null }]
          : op === "release"
            ? [root, input.id, { by, force: Boolean(input.force) }]
            : op === "finish"
              ? [root, input.id, { by, note: input.note ?? null }]
              : [root, input.id, { by }];
  try {
    return await engineCall<SharedTask | { id: string } | { deadline: string | null }>("board/shared.mjs", OPS[op], args, { timeoutMs: NETWORK_MS });
  } catch (err) {
    // Ya tomada, sin conexión, no existe: se le muestra a la persona tal cual
    throw new ApiError(err instanceof Error ? err.message : String(err), 409);
  } finally {
    // Haya salido bien o mal, lo que se recordaba ya no sirve (si falló, quizá porque otra PC lo cambió)
    forgetEngineCache(key());
  }
}

/** Cuánto le queda para gastar a una sesión de esta PC que va a trabajar esa tarea (el tope del frente o el de la PC). */
export function launchBudget(id: string, who: Who): Promise<{ budgetUsd: number | null; budgetTokens: number | null; why: string | null; offline: boolean }> {
  forgetEngineCache(key());
  return engineCall("board/shared.mjs", "launchBudget", [getProjectRoot(), id, floorOf(who)], { timeoutMs: NETWORK_MS });
}

// ─── La propuesta de frentes de un director (`board/plan.mjs` del motor) ─────────────────────────────────────────

export type PlanProposal = {
  summary: string | null;
  /** `sprint`: en cuál cae cada ítem, contando desde 1 (sale de las dependencias) */
  fronts: { key: string; title: string; description: string | null; deliverables: string | null; craft?: string | null; dependsOn: string[]; assignedTo: string | null; sprint?: number }[];
  /** El objetivo de cada sprint, en orden (el primero es el del sprint en curso) */
  goals?: string[];
  /** De qué archivo del proyecto salió */
  file?: string;
  /** Lo que impide sumarla (se le muestra a la persona) */
  problems: string[];
};

/** La propuesta de frentes que haya en el proyecto (la deja un equipo director en `specs/programa/frentes.json`), o null. */
export function getPlan(): Promise<PlanProposal | null> {
  return engineCall<PlanProposal | null>("board/plan.mjs", "readPlan", [getProjectRoot()], { timeoutMs: 30_000 });
}

/** Sumar la propuesta al tablero del proyecto (todos los frentes en un solo cambio) o descartarla. Lo decide una persona. */
export async function planAction(action: "apply" | "discard", who: Who) {
  const root = getProjectRoot();
  try {
    if (action === "discard") return await engineCall<{ ok: boolean }>("board/plan.mjs", "discardPlan", [root], { timeoutMs: 30_000 });
    return await engineCall<{ created: { key: string; id: string; title: string }[] }>("board/plan.mjs", "applyPlan", [root, { by: { account: who.account, floor: floorOf(who) } }], { timeoutMs: NETWORK_MS });
  } catch (err) {
    throw new ApiError(err instanceof Error ? err.message : String(err), 409);
  } finally {
    forgetEngineCache(key());
  }
}

// ─── Integración entre oficinas (`run/integrate.mjs` del motor) ──────────────────────────────────────────────────

export type IntegrationFront = {
  id: string;
  title: string;
  status: string;
  order: number;
  run: string | null;
  branch: string | null;
  /** De dónde sale su rama: de esta PC, publicada por otra, sin publicar, terminada sin sesión, o todavía sin terminar */
  source: "local" | "remote" | "unpublished" | "none" | "pending";
  by: string;
  /** Ya entró en un cierre de sprint, y cuál es el suyo */
  closed?: boolean;
  sprint?: number | null;
};
export type IntegrationResult = {
  ok: boolean;
  at: string;
  base: string;
  /** La sesión de la que partió (una integración anterior o la que la verificó); null: de la rama principal */
  onto?: string | null;
  /** `via`: entró con otro frente, que partió de él (el que resolvió un choque) */
  merged: { front: string; title: string; branch: string; by: string; already: boolean; via?: string }[];
  skipped: { front: string; title: string; why: string; by: string }[];
  conflict: { front: string; title: string; with: string[]; files: string[]; task: string | null } | null;
  missingContracts: { front: string; file: string }[];
  /** Contratos para revisar: vacío, o el frente que lo usa trabajó sin tenerlo, lo cambió o tuvo otra versión */
  contractIssues?: { front: string; from: string; file: string; kind: "empty" | "unseen" | "changed" | "stale" }[];
  run: string | null;
  branch: string | null;
};
/** Una sesión terminada de esta PC de la que puede partir la integración (una integración anterior, o la que la verificó) */
export type IntegrationBase = { run: string; order: string; branch: string; at: string | null; integration: boolean };
export type IntegrationView = { shared: boolean; offline: boolean; error: string | null; fronts: IntegrationFront[]; ready: number; pending: number; bases?: IntegrationBase[]; last: IntegrationResult | null };

/** Qué hay para integrar (los frentes en el orden del programa y de dónde sale la rama de cada uno) y cómo salió la última. */
export async function getIntegration(): Promise<IntegrationView> {
  const root = getProjectRoot();
  const [plan, last] = await Promise.all([
    cachedEngineCall(`integracion:${root}`, READ_MS, () => engineCall<Omit<IntegrationView, "last">>("run/integrate.mjs", "integrationPlan", [root], { timeoutMs: NETWORK_MS })),
    engineCall<IntegrationResult | null>("run/integrate.mjs", "lastIntegration", [root], { timeoutMs: 30_000 }),
  ]);
  return { ...plan, last };
}

/** Junta los frentes terminados en una rama nueva (en una copia aparte: la carpeta del proyecto no se toca). */
export async function integrateNow(who: Who, onto: string | null = null): Promise<IntegrationResult> {
  const root = getProjectRoot();
  try {
    return await engineCall<IntegrationResult>("run/integrate.mjs", "integrate", [root, { by: { account: who.account, floor: floorOf(who) }, onto }], { timeoutMs: 2 * NETWORK_MS });
  } catch (err) {
    throw new ApiError(err instanceof Error ? err.message : String(err), 409);
  } finally {
    forgetEngineCache(key());
    forgetEngineCache(`integracion:${root}`);
  }
}

// ─── Sprints: cerrar el que está en curso, su objetivo y la retro (`board/sprint.mjs` del motor) ─────────────────

/** Qué pasaría si se cierra el sprint ahora (`sprintClosePlan` del motor) */
export type SprintClosePlan = {
  shared: boolean;
  offline: boolean;
  error: string | null;
  current: number;
  goal: string | null;
  /** Lo terminado que entra en el cierre · `left`: terminado que queda afuera (otra PC no publicó su sesión) */
  closing: IntegrationFront[];
  left: IntegrationFront[];
  /** Lo de este sprint sin terminar (pasa al que sigue) · `opens`: lo que se destraba */
  carried: IntegrationFront[];
  opens: IntegrationFront[];
  /** Cuántas ramas hay que juntar */
  merge: number;
  bases: IntegrationBase[];
};
/** Lo que propone el equipo Scrum para la retro de un sprint (lo deja en `specs/scrum/retro.json`) */
export type RetroProposal = { sprint: number | null; actions: { text: string; kind: string }[]; problems: string[] };
export type SprintView = { plan: SprintClosePlan; last: IntegrationResult | null; proposal: RetroProposal | null };
export type SprintCloseResult = {
  ok: boolean;
  sprint: number | null;
  items: string[];
  carried: string[];
  opened: string[];
  left: string[];
  integration: IntegrationResult | null;
  brief: string | null;
  /** El pull request del sprint: `url` si se abrió; si no, `link` para abrirlo en GitHub y por qué no se pudo */
  pr?: { branch: string; url: string | null; number: number | null; link: string | null; error: string | null } | null;
};

export async function getSprint(): Promise<SprintView> {
  const root = getProjectRoot();
  const [plan, last, proposal] = await Promise.all([
    cachedEngineCall(`sprint:${root}`, READ_MS, () => engineCall<SprintClosePlan>("board/sprint.mjs", "sprintClosePlan", [root], { timeoutMs: NETWORK_MS })),
    engineCall<IntegrationResult | null>("run/integrate.mjs", "lastIntegration", [root], { timeoutMs: 30_000 }),
    engineCall<RetroProposal | null>("board/sprint.mjs", "readRetroProposal", [root], { timeoutMs: 30_000 }),
  ]);
  return { plan, last, proposal };
}

export type SprintOp =
  | { op: "close"; onto?: string | null }
  | { op: "goal"; n: number; text: string | null }
  | { op: "decide"; n: number; id: string; status: "open" | "accepted" | "discarded" }
  | { op: "proposal"; action: "apply" | "discard" }
  | { op: "brief"; n: number };

/**
 * Lo que una persona hace con los sprints: cerrar el que está en curso (junta lo terminado, destraba lo que sigue y
 * deja la retro), ponerle objetivo a uno, decidir una acción de una retro, sumar o descartar lo que propone el equipo
 * Scrum, o dejarle a ese equipo los hechos de un sprint para leer. El autor sale del pedido, no lo elige la pantalla.
 */
export async function sprintOp(input: SprintOp, who: Who) {
  const by = { account: who.account, floor: floorOf(who) };
  const root = getProjectRoot();
  try {
    if (input.op === "close") return await engineCall<SprintCloseResult>("board/sprint.mjs", "closeSprint", [root, { by, onto: input.onto ?? null }], { timeoutMs: 2 * NETWORK_MS });
    if (input.op === "goal") return await engineCall("board/shared.mjs", "setSprintGoal", [root, input.n, input.text], { timeoutMs: NETWORK_MS });
    if (input.op === "decide") return await engineCall("board/sprint.mjs", "decideRetro", [root, input.n, input.id, input.status, { by }], { timeoutMs: NETWORK_MS });
    if (input.op === "brief") return { file: await engineCall<string | null>("board/sprint.mjs", "writeRetroBrief", [root, input.n], { timeoutMs: NETWORK_MS }) };
    if (input.action === "discard") return await engineCall("board/sprint.mjs", "discardRetroProposal", [root], { timeoutMs: 30_000 });
    return await engineCall("board/sprint.mjs", "applyRetroProposal", [root, { by }], { timeoutMs: NETWORK_MS });
  } catch (err) {
    throw new ApiError(err instanceof Error ? err.message : String(err), 409);
  } finally {
    forgetEngineCache(key());
    forgetEngineCache(`sprint:${root}`);
    forgetEngineCache(`integracion:${root}`);
  }
}
