import { ApiError } from "@/lib/api/client";
import { getProjectRoot } from "@/lib/fs/packs-fs";
import { listRuns } from "@/lib/fs/runs-fs";
import { answerQuestion, listQuestions } from "@opensoma/run/questions.mjs";
import type { PersonQuestion } from "@/types/run";
import { tr } from "@/i18n/text";

/** Consultas de los agentes a la persona (`PARA: persona`): verlas y responderlas desde el panel o el celular. */

const RUN_ID = /^[\w-]{4,64}$/;

/** Las de una corrida (todas) o, sin corrida, las pendientes de todas las corridas. */
export function questions(runId: string | null): PersonQuestion[] {
  const root = getProjectRoot();
  if (runId) {
    if (!RUN_ID.test(runId)) throw new ApiError(tr("Id de corrida inválido"), 400);
    return listQuestions(root, runId);
  }
  return listRuns()
    .flatMap((r) => listQuestions(root, r.id) as PersonQuestion[])
    .filter((q) => q.answer === null);
}

export function answer(runId: string, id: string, text: string, via: "panel" | "celular"): PersonQuestion {
  if (!RUN_ID.test(runId)) throw new ApiError(tr("Id de corrida inválido"), 400);
  try {
    return answerQuestion(getProjectRoot(), runId, id, text, via);
  } catch (err) {
    throw new ApiError(err instanceof Error ? err.message : String(err), 409);
  }
}
