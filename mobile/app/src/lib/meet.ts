import { request } from '@/lib/api';
import type { Board, OfficeRequest } from '@/lib/floors';
import type { Link } from '@/lib/link';

/**
 * **Meet desde el celular**: hablar con el Vos de una de tus PCs por la **línea directa**, la misma que usan las PCs
 * entre ellas (la conexión con el puente, cifrada de punta a punta; ver `desktop/lib/mobile.cjs` y
 * `panel/src/lib/meet/` de opensoma). No pasa por el repositorio ni por el tablero: llega en el momento.
 *
 * El celular **manda** con `POST /api/meet` y, como no tiene una conexión abierta por la que la PC le pueda escribir,
 * **recoge** lo que la PC le dejó dicho con `GET /api/meet`, cada segundo y medio mientras la charla está abierta.
 *
 * Si en esa PC no hay nadie, atiende su Vos y contesta con lo que sabe esa oficina (el tablero, sus sesiones, sus
 * tareas y los archivos del proyecto).
 */
export type MeetWire = {
  /** (`file`, un archivo, es solo entre PCs: al celular no se le mandan) */
  tipo: 'ring' | 'accept' | 'busy' | 'say' | 'voice' | 'end' | 'auto' | 'typing' | 'recording' | 'idle' | 'file';
  /** A qué llamada pertenece (la inventa quien llama). */
  llamada: string;
  texto?: string;
  audio?: string;
  mime?: string;
  segundos?: number;
};

export type MeetLine = {
  id: string;
  mine: boolean;
  text: string;
  at: number;
  /** Lo contestó el Vos de esa oficina solo, sin una persona. */
  auto?: boolean;
  /** Un mensaje de voz (cuántos segundos dura): en el celular todavía no se escucha. */
  voice?: number;
  pending?: boolean;
  failed?: boolean;
};

/** Sonando (esperando que atiendan), en curso, o terminada (con su motivo). */
export type MeetStage = 'ringing' | 'live' | 'busy' | 'ended' | 'unreachable';
export type MeetState = {
  stage: MeetStage;
  lines: MeetLine[];
  detail?: string;
  /** Qué está haciendo la PC ahora (escribiendo o grabando un mensaje de voz) y desde cuándo. */
  doing?: { kind: 'typing' | 'recording'; at: number } | null;
};
/** Cuánto vale un «está escribiendo» sin que llegue nada más (el Vos, cuando piensa una respuesta, lo repite). */
export const DOING_LASTS_MS = 12_000;

export const newCallId = () => `m-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** Le manda algo a esa PC por la línea. */
export const sendMeet = (link: Link, wire: MeetWire) => request<{ ok: boolean }>(link, 'POST', '/api/meet', wire, false);

/** Lo que esa PC le dejó dicho a este celular (se entrega una sola vez). */
export async function takeMeet(link: Link): Promise<MeetWire[]> {
  const r = await request<{ items?: MeetWire[] }>(link, 'GET', '/api/meet', undefined, false);
  return Array.isArray(r.items) ? r.items : [];
}

/** Cómo queda la charla con lo que llegó de la PC (solo lo de esta llamada). */
export function meetApply(state: MeetState, call: string, wires: MeetWire[], now = Date.now()): MeetState {
  let next = state;
  for (const w of wires) {
    if (w.llamada !== call) continue;
    if (w.tipo === 'typing' || w.tipo === 'recording') next = { ...next, doing: { kind: w.tipo, at: now } };
    else if (w.tipo === 'idle') next = { ...next, doing: null };
    else if (w.tipo === 'accept') next = next.stage === 'ringing' ? { ...next, stage: 'live' } : next;
    else if (w.tipo === 'busy') next = { ...next, stage: 'busy' };
    else if (w.tipo === 'end') next = { ...next, stage: next.stage === 'ringing' ? 'busy' : 'ended' };
    else if (w.tipo === 'say' || w.tipo === 'auto') next = { ...next, stage: next.stage === 'ringing' ? 'live' : next.stage, lines: [...next.lines, { id: `r${next.lines.length}-${now}`, mine: false, text: String(w.texto ?? ''), at: now, auto: w.tipo === 'auto' }], doing: null };
    else if (w.tipo === 'voice') next = { ...next, stage: next.stage === 'ringing' ? 'live' : next.stage, lines: [...next.lines, { id: `r${next.lines.length}-${now}`, mine: false, text: '', at: now, voice: Number(w.segundos) || 0 }], doing: null };
  }
  return next;
}

/** Lo que otra oficina te pidió por el tablero y todavía no respondiste (se responde en Pisos). */
export function waitingForMe(board: Board | null): OfficeRequest[] {
  const me = board?.floor ?? '';
  return (board?.requests ?? []).filter((r) => r.from.floor !== me && r.status !== 'answered' && (!r.to || r.to === me));
}
