import type { PersonQuestion, RunEvent, RunState, RunSummary } from "@/types/run";
import { ApiError } from "./client";
import { tr } from "@/i18n/text";

async function parseJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      typeof data?.message === "string" ? data.message : tr("No se pudo completar la operación. Reintentar"),
      res.status,
    );
  }
  return data as T;
}

export async function listRuns(): Promise<{ items: RunSummary[]; current?: { branch: string | null; runId: string | null } }> {
  return parseJson(await fetch("/api/runs"));
}

/** Diagnóstico de una sesión frenada (src/run/recovery.mjs): por qué y qué acciones la destraban. */
export type RecoveryAction = "resume" | "guide" | "change_tool" | "rerun" | "skip_task" | "reconnect" | "login" | "budget";
export type Recovery = {
  kind: string;
  title: string;
  explanation: string;
  role: string | null;
  stage: "planificacion" | "tareas" | "cierre" | "entrega" | null;
  tasks: { id: string; title: string; reason: string | null; owner: string | null }[];
  actions: RecoveryAction[];
  integration?: string | null;
};

export async function getRecovery(id: string): Promise<Recovery | null> {
  return (await parseJson<{ recovery: Recovery | null }>(await fetch(`/api/runs/${encodeURIComponent(id)}?view=recovery`, { cache: "no-store" }))).recovery;
}

export type SpecInput ={ kind: "notion" | "url" | "file" | "text"; value: string } | null;

/** `projectTask`: la tarea del tablero del proyecto (P-n) que va a trabajar: se toma para esta PC y la sesión la termina sola. */
export async function startRun(order: string, spec: SpecInput = null, team: string | null = null, from: string | null = null, projectTask: string | null = null): Promise<{ id: string }> {
  return parseJson(
    await fetch("/api/runs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ order, spec, team, from, ...(projectTask ? { projectTask } : {}) }),
    }),
  );
}

/** Elimina la sesión. Con `deleteBranch` borra también la rama de git con sus cambios. */
export async function deleteRun(id: string, deleteBranch = false): Promise<{ id: string; tasks: number; branches: string[] }> {
  return parseJson(await fetch(`/api/runs/${encodeURIComponent(id)}${deleteBranch ? "?rama=1" : ""}`, { method: "DELETE" }));
}

export async function getRun(
  id: string,
  since: number,
): Promise<{ state: RunState | null; events: RunEvent[]; next: number; cliLog: string | null; report: string | null; stale: boolean; startFailed: string | null; canRetryStart: boolean }> {
  return parseJson(await fetch(`/api/runs/${encodeURIComponent(id)}?since=${since}`));
}

export async function getRunDiff(id: string): Promise<{ stat: string; patch: string }> {
  return parseJson(await fetch(`/api/runs/${encodeURIComponent(id)}?view=diff`));
}

export type RunCode = {
  dir: string;
  base: string;
  exists: boolean;
  files: { path: string; added: number; removed: number; state: "committed" | "working" }[];
  patch: string;
};

/** Código de una tarea (o de lo integrado si task es null), incluido lo que se está escribiendo ahora. */
export async function getRunCode(id: string, task: string | null): Promise<RunCode> {
  const qs = new URLSearchParams({ view: "code", ...(task ? { task } : {}) });
  return parseJson(await fetch(`/api/runs/${encodeURIComponent(id)}?${qs}`));
}

export type RunTaskDetail = {
  board: import("@/lib/fs/runs-fs").BoardTask | null;
  boardError: string | null;
  run: import("@/types/run").RunTask | null;
  history: import("@/lib/fs/runs-fs").TaskHistoryItem[];
  costUsd: number;
};

/** Detalle de una tarea: lo del tablero (Backlog.md) + lo que hizo el equipo. */
export async function getRunTask(id: string, task: string): Promise<RunTaskDetail> {
  const qs = new URLSearchParams({ view: "task", task });
  return parseJson(await fetch(`/api/runs/${encodeURIComponent(id)}?${qs}`));
}

export async function openRunFolder(id: string, task: string | null): Promise<{ dir: string }> {
  return parseJson(
    await fetch(`/api/runs/${encodeURIComponent(id)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "open", task }),
    }),
  );
}

/** Publica la rama de la corrida y abre el pull request (o devuelve el link para crearlo en GitHub). */
export async function runAction(
  id: string,
  body:
    | { action: "approve" }
    | { action: "resume" }
    | { action: "stop" }
    | { action: "reject"; feedback: string }
    // Herramienta/modelo de un rol solo para esta sesión (tool null = el del equipo); rerun: volver a correrla
    | { action: "role"; role: string; tool: string | null; model: string | null; rerun: boolean }
    // Destrabar una sesión frenada
    | { action: "guide"; text: string; task?: string | null; role?: string | null; resume: boolean; rerun: boolean }
    | { action: "skip"; task: string; reason: string }
    // Volver a lanzar una sesión que no llegó a arrancar
    | { action: "retry_start" },
): Promise<void> {
  await parseJson(
    await fetch(`/api/runs/${encodeURIComponent(id)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

export type StepHandoff = import("@/lib/fs/runs-fs").StepHandoff;

/** Pedir el control de un paso, devolverlo, o abrir la terminal del sistema con la sesión. */
export async function stepAction(id: string, step: number, action: "takeover" | "return" | "terminal"): Promise<{ commandLine?: string }> {
  return parseJson(
    await fetch(`/api/runs/${encodeURIComponent(id)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, step }),
    }),
  );
}

export async function getStepHandoff(id: string, step: number): Promise<{ handoff: StepHandoff | null }> {
  return parseJson(await fetch(`/api/runs/${encodeURIComponent(id)}?view=handoff&step=${step}`, { cache: "no-store" }));
}

export type ReviewComment = import("@/lib/fs/runs-fs").ReviewComment;

/** Pedir cambios sobre el código (comentarios en líneas del diff). */
export async function requestChanges(
  id: string,
  task: string | null,
  comments: ReviewComment[],
): Promise<{ taskId: string; role: string; alive: boolean; resumed: boolean; waiting: boolean; otherWorking?: boolean }> {
  return parseJson(
    await fetch(`/api/runs/${encodeURIComponent(id)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "changes", task, comments }),
    }),
  );
}

/** Consultas de los agentes a la persona: las de una corrida o, sin corrida, las pendientes de todas. */
export async function listQuestions(run: string | null): Promise<{ items: PersonQuestion[] }> {
  return parseJson(await fetch(run ? `/api/questions?run=${encodeURIComponent(run)}` : "/api/questions", { cache: "no-store" }));
}

export async function answerQuestion(run: string, id: string, answer: string): Promise<PersonQuestion> {
  return parseJson(
    await fetch("/api/questions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ run, id, answer }),
    }),
  );
}

// ─── Relevo entre PCs ────────────────────────────────────────────────────────

export type PublishedRun = import("@/lib/fs/runs-fs").PublishedRun;

/** Publica una sesión terminada para que otra PC pueda partir de ella (sube su rama al repositorio remoto). */
export async function publishRun(id: string): Promise<{ id: string; branch: string; head: string; repo: string }> {
  return parseJson(await fetch(`/api/runs/${encodeURIComponent(id)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "publish" }) }));
}

/** Las sesiones publicadas del proyecto, por cualquier PC (consulta el repositorio remoto). */
export async function listPublishedRuns(): Promise<PublishedRun[]> {
  return (await parseJson<{ items: PublishedRun[] }>(await fetch("/api/runs/published", { cache: "no-store" }))).items;
}

/** Trae a esta PC una sesión publicada por otra. */
export async function bringRun(id: string): Promise<{ id: string; branch: string; order: string; already: boolean }> {
  return parseJson(await fetch("/api/runs/published", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }));
}
