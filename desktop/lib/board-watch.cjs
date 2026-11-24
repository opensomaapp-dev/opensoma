const { tr } = require("./i18n.cjs");

/**
 * Avisos de los **pedidos entre oficinas** y de la **ayuda entre oficinas** (esta PC empezó a ayudar a otra) (el tablero del proyecto, `board/shared.mjs` del motor): que otra oficina
 * le pide algo a esta PC, y que respondieron (o dejaron en espera) algo que esta PC pidió sin atarlo a una sesión.
 * Los que van atados a la consulta de una sesión avisan por la sesión (`run-watch.cjs`: `office_waiting`,
 * `office_answer`), con su enlace.
 *
 * No lee nada: recibe el tablero que ya leyó el panel (`tick(board)`) y devuelve los avisos nuevos. Lo que ya estaba
 * respondido al abrir opensoma no se avisa; lo que le piden a esta PC y sigue sin responder, sí (es trabajo pendiente).
 */

/** @param {{ floor: string }} opts  el nombre de esta PC en el tablero */
function createBoardWatch({ floor }) {
  const sent = new Set();
  let primed = false;

  /**
   * @param {{ shared?: boolean, floor?: string, requests?: object[] } | null} board
   * @returns {{ key: string, title: string, body: string }[]}
   */
  function tick(board) {
    if (!board?.shared || !Array.isArray(board.requests)) return [];
    const me = board.floor || floor;
    const out = [];
    const push = (key, title, body) => {
      if (sent.has(key)) return;
      sent.add(key);
      out.push({ key, title, body: String(body ?? "").slice(0, 240) });
    };
    for (const r of board.requests) {
      const mine = r.from?.floor === me;
      const forMe = !mine && (!r.to || r.to === me);
      // Le piden algo a esta PC y nadie lo respondió: se avisa siempre (aunque estuviera de antes)
      if (forMe && r.status === "open") push(`tablero:pedido:${r.id}`, tr("{pc} le pide algo a esta oficina", { pc: r.from?.floor ?? tr("Otra oficina") }), r.text);
      // Lo que pidió esta PC sin atarlo a una sesión: cuando lo dejan en espera o lo responden
      if (mine && !r.run) {
        const waiting = `tablero:espera:${r.id}:${r.waitingFor}`;
        const answered = `tablero:respuesta:${r.id}`;
        if (!primed) {
          // Lo que ya había pasado antes de abrir opensoma no se avisa
          if (r.status === "waiting") sent.add(waiting);
          if (r.status === "answered") sent.add(answered);
        } else if (r.status === "waiting" && r.waitingFor) push(waiting, tr("Tu pedido {id} espera a {front}", { id: r.id, front: r.waitingFor }), r.hold?.text ?? r.text);
        else if (r.status === "answered") push(answered, tr("{pc} respondió tu pedido {id}", { pc: r.answer?.by?.floor ?? tr("Otra oficina"), id: r.id }), r.answer?.text ?? "");
      }
    }
    // La ayuda entre oficinas: esta PC empezó a ayudar a otra (la tomó sola, con la ayuda prendida)
    for (const h of Array.isArray(board.helps) ? board.helps : []) {
      if (h.status === "doing" && h.helper?.floor === me) push(`tablero:ayuda:${h.id}`, tr("Esta oficina ayuda a {pc}", { pc: h.owner?.floor ?? tr("Otra oficina") }), `${h.task}: ${h.title ?? ""} (${h.item})`);
    }
    primed = true;
    return out;
  }

  return { tick };
}

module.exports = { createBoardWatch };
