import type { Board, OfficeRequest } from '@/lib/floors';

/**
 * **Meet**: hablar con el Vos de otra oficina desde el celular. Una charla con una oficina es la suma de los pedidos
 * entre esa oficina y la PC que se está mirando (`requests` del tablero del proyecto, `board/shared.mjs` del motor):
 * lo que se pidieron, lo que se escribieron y lo que se respondió. El celular actúa por la PC a la que está vinculado.
 */
export type MeetLine = {
  key: string;
  /** Lo dijo esta oficina (la PC que se mira) o la otra. */
  mine: boolean;
  text: string;
  at: string | null;
  /** Un aviso (atendió, cortó, no pudo atender) o una respuesta que dio la oficina sola, sin una persona. */
  note?: 'accepted' | 'busy' | 'ended' | 'auto' | 'waiting';
  files?: string[];
};

/** Los nombres de las otras oficinas del proyecto, según el tablero (las que tienen frentes o hablaron). */
export function otherOffices(board: Board | null, extra: string[] = []): string[] {
  if (!board) return [];
  const me = board.floor ?? '';
  const names = [...extra, ...board.tasks.flatMap((t) => [t.claim?.floor, t.assignedTo]), ...(board.requests ?? []).flatMap((r) => [r.from.floor, r.to])];
  return [...new Set(names.filter((f): f is string => Boolean(f) && f !== me))].sort((a, b) => a.localeCompare(b));
}

/** Los pedidos entre esta oficina y `office`, del más viejo al más nuevo. */
export function threadWith(board: Board | null, office: string): OfficeRequest[] {
  const me = board?.floor ?? '';
  return (board?.requests ?? []).filter((r) => (r.from.floor === me && r.to === office) || (r.from.floor === office && (!r.to || r.to === me)));
}

/** La charla con una oficina, renglón por renglón. */
export function meetLines(board: Board | null, office: string): MeetLine[] {
  const me = board?.floor ?? '';
  const out: MeetLine[] = [];
  for (const r of threadWith(board, office)) {
    out.push({ key: `${r.id}-pedido`, mine: r.from.floor === me, text: r.text, at: null });
    (r.messages ?? []).forEach((m, i) => {
      const note = (m as { accepted?: boolean }).accepted ? 'accepted' : (m as { busy?: boolean }).busy ? 'busy' : (m as { ended?: boolean }).ended ? 'ended' : undefined;
      out.push({ key: `${r.id}-m${i}`, mine: m.by.floor === me, text: m.text, at: m.at ?? null, note });
    });
    if (r.status === 'waiting' && r.hold) out.push({ key: `${r.id}-espera`, mine: r.hold.by.floor === me, text: `Todavía no está: lo entrega ${r.waitingFor ?? 'un frente'}.${r.hold.text ? ` ${r.hold.text}` : ''}`, at: null, note: 'waiting' });
    // (un pedido que se cerró porque alguien cortó la llamada no tiene una respuesta: su aviso ya está entre los mensajes)
    if (r.answer && !(r.answer as { hungUp?: boolean }).hungUp) out.push({ key: `${r.id}-respuesta`, mine: r.answer.by.floor === me, text: r.answer.text, at: r.answer.at ?? null, note: r.answer.auto ? 'auto' : undefined, files: r.answer.files });
  }
  return out;
}

/** Lo que esa oficina te pidió y todavía no respondiste (lo más viejo primero). */
export function waitingForMe(board: Board | null, office?: string): OfficeRequest[] {
  const me = board?.floor ?? '';
  return (board?.requests ?? []).filter((r) => r.from.floor !== me && r.status !== 'answered' && (!r.to || r.to === me) && (!office || r.from.floor === office));
}

/** Lo que le pediste a esa oficina y sigue abierto (ahí van los mensajes nuevos). */
export function openWith(board: Board | null, office: string): OfficeRequest | null {
  const me = board?.floor ?? '';
  return [...(board?.requests ?? [])].reverse().find((r) => r.from.floor === me && r.to === office && r.status !== 'answered') ?? null;
}

/** Lo último que se dijeron con esa oficina, para la lista. */
export function lastLine(board: Board | null, office: string): MeetLine | null {
  return meetLines(board, office).at(-1) ?? null;
}
