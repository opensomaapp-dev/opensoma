import fs from "node:fs";
import path from "node:path";
import { ApiError } from "@/lib/api/client";
import { getPacksRoot, getProjectRoot, importPackFromPath } from "@/lib/fs/packs-fs";
import { launchDetached } from "@/lib/fs/runs-fs";
import { frameworkPackRoot } from "@/lib/fs/team-fs";
import { TeamSpecError } from "@opensoma/team/spec.mjs";
import { isAlive } from "@opensoma/run/engine.mjs";
import {
  answerProposalQuestions,
  applyProposalAsPack,
  createProposal,
  listProposals,
  proposalDetail,
  proposalDir,
  readProposal,
  requestProposalChanges,
  saveProposalAsPack,
} from "@opensoma/architect/index.mjs";
import { tr } from "@/i18n/text";

/**
 * Arquitecto de equipos desde el panel: crea la propuesta, lanza al arquitecto en segundo plano (CLI, separado de
 * opensoma), muestra cómo va y la instala cuando la persona la aprueba.
 */

const asApi = (err: unknown, status = 400) => {
  if (err instanceof ApiError) return err;
  if (err instanceof TeamSpecError) {
    const e = new ApiError(tr("La propuesta tiene {length} problema(s)", { length: err.problems.length }), 400) as ApiError & { problems?: string[] };
    e.problems = err.problems;
    return e;
  }
  return new ApiError(err instanceof Error ? err.message : String(err), status);
};

function launch(id: string) {
  launchDetached(path.join(proposalDir(getProjectRoot(), id), "cli.log"), ["team", "propose", id]);
}

export function startProposal(input: { company: string; process: string; context?: string; tool?: string | null; model?: string | null; adjuntos?: string[]}) {
  let id: string;
  try {
    id = createProposal(getProjectRoot(), input);
  } catch (err) {
    throw asApi(err);
  }
  launch(id);
  return id;
}

export function proposals() {
  return listProposals(getProjectRoot());
}

/** Detalle; si figura trabajando pero su proceso ya no existe, se avisa (se cortó). */
export function proposal(id: string) {
  let d;
  try {
    d = proposalDetail(getProjectRoot(), id);
  } catch (err) {
    throw asApi(err);
  }
  if (!d) throw new ApiError(tr("No existe esa propuesta"), 404);
  const stale = d.state.status === "trabajando" && Boolean(d.state.pid) && !isAlive(d.state.pid);
  const logFile = path.join(proposalDir(getProjectRoot(), id), "cli.log");
  const cliLog = fs.existsSync(logFile) ? fs.readFileSync(logFile, "utf8").slice(-4000) : null;
  return { ...d, stale, cliLog };
}

export function changeProposal(id: string, text: string, adjuntos: string[] = []) {
  try {
    requestProposalChanges(getProjectRoot(), id, text, adjuntos);
  } catch (err) {
    throw asApi(err);
  }
  launch(id);
}

/** La persona contestó las preguntas del arquitecto (o le dijo que siga con lo que suponga): ahora diseña. */
export function answerProposal(id: string, answers: Record<string, string>) {
  try {
    answerProposalQuestions(getProjectRoot(), id, answers);
  } catch (err) {
    throw asApi(err);
  }
  launch(id);
}

/** Vuelve a lanzar al arquitecto (se cortó o falló): retoma con lo que haya en la carpeta. */
export function retryProposal(id: string) {
  const s = readProposal(getProjectRoot(), id);
  if (!s) throw new ApiError(tr("No existe esa propuesta"), 404);
  // Ya arrancó (un segundo toque, o la pantalla todavía no se actualizó): no es un error, ya está en eso
  if (s.status === "trabajando" && s.pid && isAlive(s.pid)) return;
  if (s.status === "instalada") throw new ApiError(tr("Esta propuesta ya se instaló"), 409);
  launch(id);
}

/** Guarda la propuesta como pack reutilizable en packs/ del proyecto (lo mismo que edita Equipos). */
export async function packProposal(id: string, name: string, version: string, folder?: string) {
  try {
    return await saveProposalAsPack(getProjectRoot(), id, { name, version, packsRoot: getPacksRoot(), ...(folder ? { zipDir: folder } : {}) });
  } catch (err) {
    throw asApi(err);
  }
}

/**
 * Instala la propuesta como un pack del proyecto (se ve y se edita en Equipos, y se exporta): se guarda en
 * packs/<nombre>/ y se importa igual que un pack subido.
 */
export async function installProposal(id: string, asDefault = false) {
  try {
    return await applyProposalAsPack(getProjectRoot(), id, {
      installPack: (zip: string) => importPackFromPath(zip),
      packsRoot: getPacksRoot(),
      frameworkPackRoot: frameworkPackRoot(),
      asDefault,
    });
  } catch (err) {
    throw asApi(err);
  }
}
