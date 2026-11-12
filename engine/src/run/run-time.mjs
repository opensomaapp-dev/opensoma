/**
 * Tiempo que una sesión estuvo trabajando de verdad: la suma de los tramos entre que arranca (o se retoma, o se aprueba
 * una espera) y que se detiene, se bloquea, espera una aprobación o termina. Las pausas no cuentan.
 *
 * Sin dependencias de Node: lo usan el motor, el servidor del panel y la pantalla de la sesión.
 *
 * @param {{ type: string, at: string, status?: string }[]} events  events.jsonl de la sesión, en orden
 * @param {{ live?: boolean, now?: number }} [opts]  live: la sesión está corriendo ahora (el último tramo llega hasta
 *   `now`); si no, termina en el último evento (un proceso que se cortó no suma tiempo después)
 * @returns {number} milisegundos
 */
export function workingMs(events, { live = false, now = Date.now() } = {}) {
  let total = 0;
  let since = null;
  let last = null;
  for (const e of events ?? []) {
    const at = Date.parse(e.at);
    if (!Number.isFinite(at)) continue;
    last = at;
    const resumes = e.type === "run_started" || (e.type === "run_status" && e.status === "running") || e.type === "gate_resolved";
    const pauses = (e.type === "run_status" && e.status !== "running") || e.type === "gate";
    if (resumes && since === null) since = at;
    else if (pauses && since !== null) {
      total += at - since;
      since = null;
    }
  }
  if (since !== null) total += Math.max(0, (live ? now : (last ?? since)) - since);
  return total;
}
