import { studioPisos } from "./studio";
import { tr } from "@/i18n/text";

/**
 * Los «pisos»: las otras PCs de la misma cuenta de opensoma, cuyas sesiones se miran desde acá (solo leer). opensoma las
 * lee por el puente, como el celular (`desktop/lib/mobile.cjs`, `floorRequest`); sin opensoma no hay pisos.
 */

/** Qué piso se mira: la PC y, si se eligió, uno de sus proyectos (sin proyecto, el que tiene abierto). */
export type PisoElegido = { pc: string; proyecto: string | null };

/** Suma `?proyecto=<id>` a una ruta (así la otra PC contesta con ese proyecto, sin cambiar el que tiene abierto). */
export function conProyecto(ruta: string, proyecto: string | null): string {
  return proyecto ? `${ruta}${ruta.includes("?") ? "&" : "?"}proyecto=${encodeURIComponent(proyecto)}` : ruta;
}

/** Lee `ruta` de otra PC (GET); si contesta un error, lo lanza con su mensaje. */
export async function leerPiso<T>(piso: PisoElegido, ruta: string): Promise<T> {
  const api = studioPisos();
  if (!api) throw new Error(tr("Las otras PCs se ven desde opensoma"));
  const r = await api.pedir(piso.pc, conProyecto(ruta, piso.proyecto));
  if (r.status < 200 || r.status >= 300) {
    const msg = (r.body as { error?: string; message?: string } | null)?.error ?? (r.body as { message?: string } | null)?.message;
    throw new Error(msg ?? tr("La otra PC respondió {status}", { status: r.status }));
  }
  return r.body as T;
}
