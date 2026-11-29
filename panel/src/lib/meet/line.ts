"use client";

import type { MeetWire } from "./state";

/**
 * **La línea directa con otra PC**, para Meet: lo que se manda llega en el momento a la pantalla de la otra PC. Es la
 * conexión en vivo que cada PC ya tiene con el puente (un WebSocket), cifrada de punta a punta: el puente lo
 * transporta sin leerlo. No pasa por el repositorio ni por el tablero del proyecto.
 *
 * Es de opensoma (`window.studio.meet`): abierto con `next dev` no hay línea y Meet lo dice.
 */
export type MeetIncoming = {
  /** El nombre de la PC que lo manda (lo dice el puente, no el mensaje), o el del celular. */
  de: string;
  /** Si lo manda un celular vinculado a esta PC: cuál (se le contesta dejándole dicho, `celular:<id>`). */
  celular?: string;
  cuenta: string | null;
  equipo: string | null;
  cifrado: boolean;
  mensaje: MeetWire;
};

type MeetApi = {
  enviar: (pc: string, mensaje: MeetWire) => Promise<{ status: number; body: unknown }>;
  alRecibir: (cb: (m: MeetIncoming) => void) => () => void;
};
const api = (): MeetApi | undefined => (typeof window === "undefined" ? undefined : (window as unknown as { studio?: { meet?: MeetApi } }).studio?.meet);

/** ¿Hay línea directa? (solo dentro de opensoma, y con una versión que la tenga) */
export const meetAvailable = () => Boolean(api());

/** Le manda algo a otra PC. Devuelve si llegó y, si no, por qué. */
export async function sendMeet(pc: string, wire: MeetWire): Promise<{ ok: true } | { ok: false; error: string }> {
  const line = api();
  if (!line) return { ok: false, error: "Meet funciona dentro de opensoma" };
  try {
    const r = await line.enviar(pc, wire);
    if (r.status === 200) return { ok: true };
    const error = (r.body as { error?: string } | null)?.error;
    return { ok: false, error: error ?? `No se pudo llegar a esa PC (${r.status})` };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Corre `cb` con cada cosa que manda otra PC por la línea. */
export function onMeet(cb: (m: MeetIncoming) => void): () => void {
  return api()?.alRecibir?.(cb) ?? (() => {});
}
