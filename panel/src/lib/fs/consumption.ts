import { engineCall } from "@/lib/engine-worker";
import { porTemas } from "@/lib/live/memo";

/** Una llamada a una herramienta de IA tal como la deja collectConsumption (src/run/observability.mjs). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ConsumptionEntry = any;

/**
 * Consumo de IA del proyecto. Lee todos los registros de las sesiones (cientos de archivos en un proyecto con
 * historia): en un proceso aparte y recordado **mientras no cambie ninguna sesión** (ver `lib/live/`), así Inicio y
 * Observabilidad lo tienen al instante.
 */
export function consumptionOf(root: string): Promise<ConsumptionEntry[]> {
  return porTemas(`consumo:${root}`, root, ["consumo"], () => engineCall<ConsumptionEntry[]>("run/observability.mjs", "collectConsumption", [root]), { maxAgeMs: 5 * 60_000 });
}

/** Lecturas de archivos de esas sesiones (también recorre los registros): aparte. */
export type ReadItem = { path: string; role: string; step: number | null; run: string; kind: string; at: string | null };

export function readsOf(root: string, runIds: string[]): Promise<ReadItem[]> {
  const key = `lecturas:${root}:${[...runIds].sort().join(",")}`;
  return porTemas(key, root, ["consumo"], () => engineCall<ReadItem[]>("run/reads.mjs", "readsOfRuns", [root, runIds]), { maxAgeMs: 5 * 60_000 });
}
