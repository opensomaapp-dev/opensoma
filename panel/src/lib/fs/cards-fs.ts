import path from "node:path";
import { ApiError } from "@/lib/api/client";
import { cachedEngineCall, engineCall } from "@/lib/engine-worker";
import { getProjectRoot } from "@/lib/fs/packs-fs";
import { tr } from "@/i18n/text";

/** Las cartas de un agente (ver `engine/src/team/cards.mjs`). */
export type RoleCards = {
  description: string;
  base: string | null;
  access: "read-only" | "write";
  tool: string;
  model: string | null;
  fallback: string[];
  skills: { id: string; name: string; description: string }[];
  mcp: { id: string; title: string; description: string; remote: boolean }[];
};
export type RunCards = { team: string; roles: Record<string, RoleCards> };

/** Cambian poco (solo si se cambia la herramienta de un rol en la sesión): se recuerdan medio minuto. */
const CARDS_MS = 30_000;

/**
 * Las cartas de cada agente de una sesión (poderes, objetos y con qué trabaja), para su ficha en la Oficina. Lee el
 * equipo y el SKILL.md de cada skill: va en un proceso aparte, así no frena al resto del panel.
 */
export async function runCards(runId: string): Promise<RunCards> {
  if (!/^[\w.-]+$/.test(runId)) throw new ApiError(tr("Sesión inválida"), 400);
  const root = getProjectRoot();
  // El pack del framework está al lado del panel (lo mismo que asume `frameworkPackRoot` del editor del equipo)
  const pack = path.resolve(process.cwd(), "..", "engine", "pack");
  try {
    return await cachedEngineCall(`cartas:${root}:${runId}`, CARDS_MS, () => engineCall<RunCards>("team/cards.mjs", "roleCards", [root, runId, pack], { timeoutMs: 30_000 }));
  } catch (err) {
    throw new ApiError(err instanceof Error ? err.message : tr("No se pudieron leer las cartas del equipo"), 404);
  }
}
