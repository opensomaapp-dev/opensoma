import { ApiError } from "@/lib/api/client";
import { engineCall, forgetEngineCache } from "@/lib/engine-worker";
import { getProjectRoot } from "@/lib/fs/packs-fs";

/**
 * A qué **repositorio de opensoma** está conectado este proyecto (`repos/opensoma-repos.mjs` del motor): el
 * repositorio de git, aparte del trabajo, donde van el backlog, los sprints, las decisiones y la memoria. Los
 * repositorios se conectan en el inicio de opensoma, y cada proyecto lo usa solo: acá se ve a cuál fue, y se
 * desconecta o se vuelve a conectar.
 *
 * Todo corre en el proceso aparte del motor (lee el repositorio remoto con `git`).
 */
export type OpensomaRepo = { id: string; name: string; url: string; where: string; visibility: "private" | "public" | "local"; addedAt: string | null; checkedAt: string | null };
export type RepoLink = { repo: string; project: string; name: string | null; where: string | null };
/** Sin conectar: adónde llevó otra PC el backlog de este proyecto (para avisar que falta conectarlo acá). */
export type RepoMoved = { where: string | null; name: string | null; by: string | null; at: string | null };
/** `off`: la persona lo desconectó a mano · `pending`: hay repositorio pero todavía no se pudo conectar (por qué). */
export type RepoStatus = { link: RepoLink | null; connected: boolean; repos: OpensomaRepo[]; work: string | null; movedTo?: RepoMoved | null; off?: boolean; pending?: string | null };

const MODULE = "repos/opensoma-repos.mjs";
const NETWORK_MS = 5 * 60_000;

/** El estado, conectando el proyecto solo si la PC tiene un repositorio de opensoma (va a la red la primera vez). */
export async function getRepoStatus(again = false): Promise<RepoStatus> {
  const root = getProjectRoot();
  const before = again ? null : await engineCall<RepoStatus>(MODULE, "projectRepoStatus", [root], { timeoutMs: 30_000 });
  // Ya conectado, o sin ningún repositorio en la PC: no hay nada que conectar
  if (before && (before.link || before.repos.length === 0)) return before;
  try {
    return await engineCall<RepoStatus>(MODULE, "projectRepoAuto", [root, { again }], { timeoutMs: NETWORK_MS });
  } finally {
    // El backlog y el sprint pueden pasar a leerse de otro lado: lo recordado ya no vale
    forgetEngineCache(`tablero-compartido:${root}`);
    forgetEngineCache(`sprint:${root}`);
  }
}

async function guarded<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (err) {
    throw new ApiError(err instanceof Error ? err.message : String(err), 409);
  }
}

export type RepoOp = { op: "unlink" } | { op: "again" };

/** Desconecta este proyecto del repositorio de opensoma, o lo vuelve a conectar (solo, como la primera vez). */
export async function repoOp(input: RepoOp): Promise<RepoStatus> {
  const root = getProjectRoot();
  try {
    if (input.op === "again") return await guarded(() => getRepoStatus(true));
    await guarded(() => engineCall(MODULE, "unlinkProject", [root], { timeoutMs: 30_000 }));
    return await getRepoStatus();
  } finally {
    // El backlog y el sprint pasan a leerse de otro lado: lo recordado ya no vale
    forgetEngineCache(`tablero-compartido:${root}`);
    forgetEngineCache(`sprint:${root}`);
  }
}
