import { ApiError } from "@/lib/api/client";
import { engineCall, forgetEngineCache } from "@/lib/engine-worker";
import { getProjectRoot } from "@/lib/fs/packs-fs";
import type { Who } from "@/lib/who";

/**
 * A qué **repositorio de opensoma** está conectado este proyecto (`repos/opensoma-repos.mjs` del motor): el
 * repositorio de git, aparte del trabajo, donde van el backlog, los sprints, las decisiones y la memoria. Los
 * repositorios se conectan en el inicio de opensoma; acá el proyecto elige cuál usa.
 *
 * Todo corre en el proceso aparte del motor (lee el repositorio remoto con `git`).
 */
export type OpensomaRepo = { id: string; name: string; url: string; where: string; visibility: "private" | "public" | "local"; addedAt: string | null; checkedAt: string | null };
export type RepoLink = { repo: string; project: string; name: string | null; where: string | null };
export type RepoProject = { id: string; name: string; work: string | null; at: string | null; by: string | null };
/** Sin conectar: adónde llevó otra PC el backlog de este proyecto (para avisar que falta conectarlo acá). */
export type RepoMoved = { where: string | null; name: string | null; by: string | null; at: string | null };
export type RepoStatus = { link: RepoLink | null; connected: boolean; repos: OpensomaRepo[]; work: string | null; movedTo?: RepoMoved | null };

const MODULE = "repos/opensoma-repos.mjs";
const NETWORK_MS = 5 * 60_000;

export function getRepoStatus(): Promise<RepoStatus> {
  return engineCall<RepoStatus>(MODULE, "projectRepoStatus", [getProjectRoot()], { timeoutMs: 30_000 });
}

async function guarded<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (err) {
    throw new ApiError(err instanceof Error ? err.message : String(err), 409);
  }
}

/** Los proyectos que ya están anotados en un repositorio de opensoma (para elegir cuál es este). */
export function getRepoProjects(repo: string): Promise<RepoProject[]> {
  return guarded(() => engineCall<RepoProject[]>(MODULE, "repoProjects", [repo], { timeoutMs: NETWORK_MS }));
}

export type RepoOp = { op: "link"; repo: string; project?: string | null; name?: string | null } | { op: "unlink" };

/** Conecta este proyecto a un repositorio de opensoma (como un proyecto nuevo o como uno que ya está ahí), o lo desconecta. */
export async function repoOp(input: RepoOp, who: Who): Promise<RepoStatus & { moved?: string[]; created?: boolean }> {
  const root = getProjectRoot();
  try {
    if (input.op === "unlink") {
      await guarded(() => engineCall(MODULE, "unlinkProject", [root], { timeoutMs: 30_000 }));
      return await getRepoStatus();
    }
    const done = await guarded(() => engineCall<{ created: boolean; moved: string[] }>(MODULE, "linkProject", [root, input.repo, { project: input.project ?? null, name: input.name ?? null, by: who.account }], { timeoutMs: NETWORK_MS }));
    return { ...(await getRepoStatus()), moved: done.moved, created: done.created };
  } finally {
    // El backlog y el sprint pasan a leerse de otro lado: lo recordado ya no vale
    forgetEngineCache(`tablero-compartido:${root}`);
    forgetEngineCache(`sprint:${root}`);
  }
}
