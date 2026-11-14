import os from "node:os";
import { ApiError } from "@/lib/api/client";
import { cachedEngineCall, engineCall, forgetEngineCache } from "@/lib/engine-worker";
import { getProjectRoot } from "@/lib/fs/packs-fs";
import type { Who } from "@/lib/who";

/**
 * El tablero del proyecto, compartido entre las PCs por el repositorio remoto (`board/shared.mjs` del motor). Cada
 * lectura y cada cambio hablan con el remoto: van en un proceso aparte. La lectura se recuerda unos segundos y se
 * renueva por detrás, así la pantalla no espera a la red cada vez.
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
  /** El programa (lo calcula el motor al leer): a cuáles espera, a cuáles bloquea y su lugar en el orden de integración */
  waitingFor?: string[];
  blocks?: string[];
  order?: number;
  status: "todo" | "doing" | "done";
  createdAt: string | null;
  createdBy: SharedPerson;
  claim: (SharedPerson & { run: string | null; at: string | null }) | null;
  doneAt: string | null;
  doneBy: SharedPerson | null;
  note: string | null;
  updatedAt: string | null;
};
export type SharedBoard = {
  tasks: SharedTask[];
  /** No se llegó al remoto: se muestra la última copia */
  offline: boolean;
  error: string | null;
  /** false: el proyecto no tiene repositorio remoto (no hay tablero compartido) */
  shared: boolean;
  /** El nombre de esta PC en el tablero (para saber cuáles tareas son suyas) */
  floor: string;
};

const READ_MS = 8_000;
const NETWORK_MS = 5 * 60_000;
const key = () => `tablero-compartido:${getProjectRoot()}`;

/** Con qué nombre figura esta PC: el que manda opensoma, o el de la máquina si el panel se abrió sin opensoma. */
const floorOf = (who: Who) => who.floor ?? os.hostname();

export async function getSharedBoard(who: Who): Promise<SharedBoard> {
  const board = await cachedEngineCall(key(), READ_MS, () => engineCall<Omit<SharedBoard, "floor">>("board/shared.mjs", "sharedBoard", [getProjectRoot()], { timeoutMs: NETWORK_MS }));
  return { ...board, floor: floorOf(who) };
}

const OPS = {
  create: "createSharedTask",
  edit: "editSharedTask",
  claim: "claimSharedTask",
  release: "releaseSharedTask",
  finish: "finishSharedTask",
  reopen: "reopenSharedTask",
  remove: "removeSharedTask",
} as const;
export type SharedOp = keyof typeof OPS;

/** Un cambio en el tablero del proyecto (lo sube al remoto). El autor sale del pedido, no lo elige la pantalla. */
export async function sharedBoardOp(op: SharedOp, input: { id?: string; title?: string; description?: string | null; dependsOn?: string[]; assignedTo?: string | null; deliverables?: string | null; note?: string | null; force?: boolean; run?: string | null },
  who: Who,
) {
  const by = { account: who.account, floor: floorOf(who) };
  const root = getProjectRoot();
  const args: unknown[] =
    op === "create"
      ? [root, { title: input.title, description: input.description ?? null, dependsOn: input.dependsOn ?? [], assignedTo: input.assignedTo ?? null, deliverables: input.deliverables ?? null, by }]
      : op === "edit"
        ? [root, input.id, Object.fromEntries((["title", "description", "dependsOn", "assignedTo", "deliverables"] as const).filter((k) => input[k] !== undefined).map((k) => [k, input[k]]))]
        : op === "claim"
          ? [root, input.id, { by, run: input.run ?? null }]
          : op === "release"
            ? [root, input.id, { by, force: Boolean(input.force) }]
            : op === "finish"
              ? [root, input.id, { by, note: input.note ?? null }]
              : [root, input.id, { by }];
  try {
    return await engineCall<SharedTask | { id: string }>("board/shared.mjs", OPS[op], args, { timeoutMs: NETWORK_MS });
  } catch (err) {
    // Ya tomada, sin conexión, no existe: se le muestra a la persona tal cual
    throw new ApiError(err instanceof Error ? err.message : String(err), 409);
  } finally {
    // Haya salido bien o mal, lo que se recordaba ya no sirve (si falló, quizá porque otra PC lo cambió)
    forgetEngineCache(key());
  }
}

// ─── La propuesta de frentes de un director (`board/plan.mjs` del motor) ─────────────────────────────────────────

export type PlanProposal = {
  summary: string | null;
  fronts: { key: string; title: string; description: string | null; deliverables: string | null; dependsOn: string[]; assignedTo: string | null }[];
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
