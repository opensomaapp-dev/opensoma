import { cachedEngineCall, engineCall, forgetEngineCache, staleEngineCache } from "@/lib/engine-worker";
import { getProjectRoot } from "@/lib/fs/packs-fs";
import { avisar } from "@/lib/live/watcher";

export type ToolOverviewRow = { id: string; name: string; install: string; login: string | null };

/** Revisar las herramientas tarda (hasta ~50 s en Windows con varias instaladas): se renueva cada 10 minutos. */
const OVERVIEW_MS = 10 * 60_000;
const DETECT_MS = 5 * 60_000;

/** Llegó una revisión nueva: las pantallas que la muestran la vuelven a pedir (ver `lib/live/`). */
const fresh = () => {
  try {
    avisar(getProjectRoot(), "herramientas");
  } catch {}
};

/**
 * Herramientas de esta PC con su cuenta. Corre programas de cada herramienta (hasta 30 s algunas): se hace en un
 * proceso aparte, se recuerda 10 minutos **y queda guardado en disco**, así al abrir el panel (o reiniciarlo) Inicio
 * muestra lo último al instante y lo renueva por detrás. No se renueva por cambios de archivos: revisarlas escribe
 * `cuentas.json`, y eso volvería a disparar la revisión.
 * @param fresh_  `true`: sin lo recordado, espera la revisión (Bienvenida → "Volver a revisar", después de instalar o
 *   iniciar sesión). `"background"`: devuelve lo recordado al instante y pide la revisión por detrás; es para el
 *   celular y las otras PCs, que no pueden esperarla (el puente corta a los 25 s) y vuelven a preguntar enseguida.
 */
export async function toolsOverviewAsync(fresh_: boolean | "background" = false): Promise<ToolOverviewRow[]> {
  // Con una revisión pedida a propósito tampoco vale la cuenta que el motor recuerda de las herramientas lentas
  const read = (again: boolean) =>
    cachedEngineCall("tools-overview", OVERVIEW_MS, () => engineCall<ToolOverviewRow[]>("run/doctor.mjs", "toolsOverview", again ? [{ fresh: true }] : []), { persist: true, onFresh: fresh });
  if (fresh_ === true) forgetEngineCache("tools-overview");
  if (fresh_ !== "background") return read(fresh_ === true);
  // Primero lo trae a memoria (podía estar solo en disco). Si no había nada recordado, esa lectura ya fue una
  // revisión entera: no se pide otra.
  const started = Date.now();
  const value = await read(false);
  if (Date.now() - started > 2_000) return value;
  staleEngineCache("tools-overview");
  return read(true);
}

export function forgetToolsOverview() {
  forgetEngineCache("tools-overview");
  forgetEngineCache("detect-tools");
}

/** Herramientas instaladas en esta PC (where.exe por cada una, ~2 s): aparte, recordado y guardado en disco. */
export function installedToolsAsync(): Promise<Record<string, string | null>> {
  return cachedEngineCall("detect-tools", DETECT_MS, () => engineCall<Record<string, string | null>>("run/runners.mjs", "detectTools"), { persist: true, onFresh: fresh });
}
