import { ApiError } from "./client";
import { tr } from "@/i18n/text";

async function parseJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = typeof data?.message === "string" ? data.message : tr("No se pudo completar la operación. Reintentar");
    const problems: string[] = Array.isArray(data?.problems) ? data.problems : [];
    throw new ApiError(problems.length ? `${msg}: ${problems.slice(0, 3).join(" · ")}` : msg, res.status);
  }
  return data as T;
}

/** `preguntas`: el arquitecto dejó preguntas antes de diseñar y espera a la persona. */
export type ProposalStatus = "pendiente" | "preguntas" | "trabajando" | "lista" | "fallo" | "instalada";

/** Una pregunta del arquitecto: opciones para tocar, lo que supondría, y lo que contestó la persona. */
export type ProposalQuestion = { id: string; text: string; options: string[]; suggested: string; answer?: string | null };

export type ProposalSummary = { id: string; status: ProposalStatus; createdAt: string; updatedAt: string; company: string; tool: string | null; costUsd?: number };
type Adjunto = { id: string; nombre: string; tipo: string; bytes: number };

export type ProposalRole = {
  tool?: string;
  stage?: string;
  description?: string;
  access?: string;
  skills?: string[];
  rules?: string[];
  fallback?: string[];
  replicas?: number;
  prompt?: string;
  produces?: string[];
  consumes?: string[];
};

export type ProposalTeam = {
  name?: string;
  verify?: string | { command?: string; timeout_min?: number };
  versioning?: string;
  roles?: Record<string, ProposalRole>;
  flow?: (string | Record<string, { when?: string }>)[];
  gates?: { after: string }[];
};

export type ProposalActivity = { at: string; type: string; kind?: string; tool?: string; text: string };

export type ProposalDetail = {
  state: {
    id: string;
    status: ProposalStatus;
    createdAt: string;
    updatedAt: string;
    input: { company: string; process: string; context: string; tool: string | null; model?: string | null; adjuntos?: Adjunto[]};
    history: { kind: "pedido" | "cambios" | "respuestas"; at: string; text: string; adjuntos?: Adjunto[] }[];
    questions?: ProposalQuestion[];
    /** Pegó links de un servicio sin acceso: espera que lo conecte (o que siga sin leerlo). */
    access?: { service: string; links: string[] }[] | null;
    tool: string | null;
    problems: string[];
    warnings: string[];
    error: string | null;
    costUsd?: number;
    installedAs?: string;
    /** Si se guardó como pack reutilizable */
    pack?: { name: string; version: string; zip: string; at: string; installed?: boolean };
  };
  teamYaml: string | null;
  team: ProposalTeam | null;
  /** Todos los equipos de la propuesta (uno, o varios en equipos/<nombre>.yaml); team y teamYaml son el primero. */
  teams?: { file: string; yaml: string | null; team: ProposalTeam | null }[];
  proposal: string | null;
  /** El manual de uso del equipo para este pedido (MANUAL.md) */
  manual?: string | null;
  skills: { name: string; content: string }[];
  rules: { name: string; content: string }[];
  activity: ProposalActivity[];
  hasCurrentTeam: boolean;
  stale: boolean;
  cliLog: string | null;
};

export async function listProposals(): Promise<{ items: ProposalSummary[] }> {
  return parseJson(await fetch("/api/architect"));
}

export async function startProposal(input: {
  company: string;
  process: string;
  context?: string;
  tool?: string | null;
  model?: string | null;
  adjuntos?: string[];
}): Promise<{ id: string }> {
  return parseJson(await fetch("/api/architect", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) }));
}

export async function getProposal(id: string): Promise<ProposalDetail> {
  return parseJson(await fetch(`/api/architect/${encodeURIComponent(id)}`));
}

async function act<T>(id: string, body: object): Promise<T> {
  return parseJson(await fetch(`/api/architect/${encodeURIComponent(id)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
}

export const requestChanges = (id: string, text: string, adjuntos: string[] = []) => act<{ ok: true }>(id, { action: "changes", text, adjuntos });
export const answerQuestions = (id: string, answers: Record<string, string>) => act<{ ok: true }>(id, { action: "answers", answers });
export const retryProposal = (id: string) => act<{ ok: true }>(id, { action: "retry" });
export const saveAsPack = (id: string, name: string, version: string, folder?: string) =>
  act<{ dir: string; zip: string; name: string; version: string; agents: string[]; teams: string[] }>(id, { action: "pack", name, version, ...(folder ? { folder } : {}) });
export const installProposal = (id: string, asDefault = false) =>
  act<{ written: number; conflicts: string[]; warnings: string[]; team: string; isDefault: boolean; pack: string }>(id, { action: "install", asDefault });
