/**
 * **Meet: el estado de una llamada entre dos oficinas.** Sin React ni nada del navegador: qué pasa con la llamada
 * cuando alguien hace algo acá o llega algo de la otra PC, y qué hay que mandarle a la otra PC por eso.
 *
 * La llamada viaja por la **línea directa** entre las dos PCs (`line.ts`: la conexión en vivo con el puente, cifrada
 * de punta a punta), no por el tablero del proyecto: cada mensaje llega en el momento. Lo que se manda es una lista
 * corta y cerrada (`MeetWire`; la revisa `meetProblem` en `desktop/lib/mobile.cjs`):
 *
 * - `ring` te llama · `accept` atendió · `busy` no puede atender · `end` cortó
 * - `say` un mensaje de texto · `voice` un mensaje de voz · `auto` su Vos contestó solo (sin una persona)
 * - `typing` está escribiendo · `recording` está grabando un mensaje de voz · `idle` dejó de hacerlo (avisos: no
 *   llevan nada más, y no dicen qué se está escribiendo)
 *
 * Una llamada por vez: si entra otra mientras hay una, se le contesta `busy` sola.
 */
export type MeetWire = {
  tipo: "ring" | "accept" | "busy" | "say" | "voice" | "end" | "auto" | "typing" | "recording" | "idle";
  /** A qué llamada pertenece (la inventa quien llama). */
  llamada: string;
  texto?: string;
  /** Un mensaje de voz: el audio en base64, su formato y cuánto dura. */
  audio?: string;
  mime?: string;
  segundos?: number;
  /** De qué proyecto es la llamada (su repositorio), para que la otra PC sepa de cuál le hablan. */
  proyecto?: string | null;
  /** Cómo está vestido el Vos de quien llama (se lo ve así en la otra PC). */
  aspecto?: Record<string, string | null> | null;
};

/** La otra oficina: su PC (para mandarle), su nombre, cómo se muestra y su color. */
export type MeetPeer = { pc: string; name: string; label: string; hue: number | null };

export type MeetMessage = {
  id: string;
  mine: boolean;
  text?: string;
  /** Un mensaje de voz, listo para reproducir (`data:audio/…;base64,…`), y cuánto dura. */
  audio?: { src: string; seconds: number };
  at: string;
  /** Lo contestó el Vos de esa oficina solo, sin una persona. */
  auto?: boolean;
  /** Todavía está viajando · no salió (se puede mandar de nuevo). */
  pending?: boolean;
  failed?: boolean;
};

export type MeetCall = MeetPeer & {
  id: string;
  /** `in`: te llaman · `out`: llamás vos. */
  dir: "in" | "out";
  /** Sonando (todavía nadie atendió) o en curso. */
  stage: "ringing" | "live";
  /** Cómo está vestido el Vos de la otra oficina, si lo mandó. */
  look: Record<string, string | null> | null;
  /** La atendió el Vos de esta oficina (no había nadie): contesta solo hasta que la persona escriba. */
  auto?: boolean;
  /** Qué está haciendo la otra oficina ahora: escribiendo o grabando un mensaje de voz (se ve en la charla). */
  peerDoing?: "typing" | "recording" | null;
  messages: MeetMessage[];
};

/** Cómo terminó la última llamada (para avisarlo una vez): la cortaste, la cortaron, no pudieron atender, nadie atendió o no se llegó a la otra PC. */
export type MeetEnd = { id: string; label: string; why: "me" | "them" | "busy" | "missed" | "unreachable"; detail?: string };
export type MeetState = { call: MeetCall | null; ended: MeetEnd | null };
export const MEET_IDLE: MeetState = { call: null, ended: null };

export type MeetEvent =
  /** Llamás vos. */
  | { type: "dial"; id: string; peer: MeetPeer }
  /** Atendés · no atendés (se le avisa que intente más tarde) · cortás. */
  | { type: "accept"; auto?: boolean }
  | { type: "decline" }
  | { type: "hangup" }
  /** Lo que contesta el Vos de esta oficina, solo. */
  | { type: "auto"; msg: string; text: string; at: string }
  /** Escribís · mandás un mensaje de voz. */
  | { type: "say"; msg: string; text: string; at: string }
  | { type: "voice"; msg: string; audio: string; mime: string; seconds: number; at: string }
  /** Lo que mandaste llegó (o no). */
  | { type: "sent"; msg: string; ok: boolean }
  /** Nadie atendió a tiempo, o no se llegó a la otra PC. */
  | { type: "lost"; why: "missed" | "unreachable"; detail?: string }
  /** Pasó un rato sin que la otra oficina avise que sigue escribiendo o grabando: se da por terminado. */
  | { type: "peerIdle" }
  /** Llegó algo de la otra PC. */
  | { type: "remote"; peer: MeetPeer; wire: MeetWire; at: string };

/** Qué hay que mandarle a qué PC por lo que pasó. */
export type MeetOut = { pc: string; wire: MeetWire; /** el mensaje propio que viaja en este envío (para marcarlo cuando llegue) */ msg?: string };

const MAX_MESSAGES = 200;
const push = (call: MeetCall, m: MeetMessage): MeetCall => ({ ...call, messages: [...call.messages, m].slice(-MAX_MESSAGES) });

/** El estado que sigue y lo que hay que mandar. */
export function meetReduce(state: MeetState, ev: MeetEvent): [MeetState, MeetOut[]] {
  const call = state.call;
  switch (ev.type) {
    case "dial": {
      if (call) return [state, []];
      const next: MeetCall = { ...ev.peer, id: ev.id, dir: "out", stage: "ringing", look: null, messages: [] };
      return [{ call: next, ended: null }, [{ pc: ev.peer.pc, wire: { tipo: "ring", llamada: ev.id } }]];
    }
    case "accept":
      if (!call || call.dir !== "in" || call.stage !== "ringing") return [state, []];
      return [{ call: { ...call, stage: "live", ...(ev.auto ? { auto: true } : {}) }, ended: null }, [{ pc: call.pc, wire: { tipo: "accept", llamada: call.id } }]];
    case "decline":
      if (!call || call.dir !== "in" || call.stage !== "ringing") return [state, []];
      return [{ call: null, ended: null }, [{ pc: call.pc, wire: { tipo: "busy", llamada: call.id } }]];
    case "hangup":
      if (!call) return [state, []];
      return [{ call: null, ended: { id: call.id, label: call.label, why: "me" } }, [{ pc: call.pc, wire: { tipo: "end", llamada: call.id } }]];
    case "auto": {
      const text = ev.text.trim();
      if (!call || call.stage !== "live" || !text) return [state, []];
      return [{ ...state, call: push(call, { id: ev.msg, mine: true, text, at: ev.at, auto: true, pending: true }) }, [{ pc: call.pc, wire: { tipo: "auto", llamada: call.id, texto: text.slice(0, 1900) }, msg: ev.msg }]];
    }
    case "say": {
      const text = ev.text.trim();
      if (!call || call.stage !== "live" || !text) return [state, []];
      // (la persona escribe: desde acá contesta ella, no el Vos)
      return [{ ...state, call: push({ ...call, auto: false }, { id: ev.msg, mine: true, text, at: ev.at, pending: true }) }, [{ pc: call.pc, wire: { tipo: "say", llamada: call.id, texto: text }, msg: ev.msg }]];
    }
    case "voice": {
      if (!call || call.stage !== "live" || !ev.audio) return [state, []];
      const m: MeetMessage = { id: ev.msg, mine: true, audio: { src: `data:${ev.mime};base64,${ev.audio}`, seconds: ev.seconds }, at: ev.at, pending: true };
      return [{ ...state, call: push(call, m) }, [{ pc: call.pc, wire: { tipo: "voice", llamada: call.id, audio: ev.audio, mime: ev.mime, segundos: ev.seconds }, msg: ev.msg }]];
    }
    case "sent":
      if (!call) return [state, []];
      return [{ ...state, call: { ...call, messages: call.messages.map((m) => (m.id === ev.msg ? { ...m, pending: false, failed: !ev.ok } : m)) } }, []];
    case "peerIdle":
      return call?.peerDoing ? [{ ...state, call: { ...call, peerDoing: null } }, []] : [state, []];
    case "lost":
      if (!call) return [state, []];
      // (si llamabas vos y nadie atendió, del otro lado deja de sonar)
      return [{ call: null, ended: { id: call.id, label: call.label, why: ev.why, detail: ev.detail } }, ev.why === "missed" && call.dir === "out" ? [{ pc: call.pc, wire: { tipo: "end", llamada: call.id } }] : []];
    case "remote": {
      const w = ev.wire;
      if (w.tipo === "ring") {
        // Ya hay una llamada: a la nueva se le contesta sola que intente más tarde (salvo que sea la misma, repetida)
        if (call) return call.id === w.llamada ? [state, []] : [state, [{ pc: ev.peer.pc, wire: { tipo: "busy", llamada: w.llamada } }]];
        return [{ call: { ...ev.peer, id: w.llamada, dir: "in", stage: "ringing", look: w.aspecto ?? null, messages: [] }, ended: null }, []];
      }
      // Lo demás solo vale para la llamada en curso, y de la PC con la que es
      if (!call || call.id !== w.llamada || call.pc !== ev.peer.pc) return [state, []];
      if (w.tipo === "accept") return call.dir === "out" && call.stage === "ringing" ? [{ ...state, call: { ...call, stage: "live" } }, []] : [state, []];
      if (w.tipo === "busy") return [{ call: null, ended: { id: call.id, label: call.label, why: "busy" } }, []];
      if (w.tipo === "end") return [{ call: null, ended: { id: call.id, label: call.label, why: call.stage === "ringing" && call.dir === "in" ? "missed" : "them" } }, []];
      // Está escribiendo, grabando, o dejó de hacerlo
      if (w.tipo === "typing" || w.tipo === "recording" || w.tipo === "idle") {
        const doing = w.tipo === "idle" ? null : w.tipo;
        // (cada aviso deja una llamada nueva aunque diga lo mismo: así quien la mira sabe que lo repitió y sigue esperando)
        return call.stage === "live" && (doing || call.peerDoing) ? [{ ...state, call: { ...call, peerDoing: doing } }, []] : [state, []];
      }
      // Un mensaje: si te escriben, es que atendieron (y ya no está escribiendo: llegó lo que escribía)
      const live: MeetCall = { ...(call.stage === "ringing" && call.dir === "out" ? { ...call, stage: "live" as const } : call), peerDoing: null };
      const id = `r${live.messages.length}-${ev.at}`;
      if (w.tipo === "say" || w.tipo === "auto") return [{ ...state, call: push(live, { id, mine: false, text: String(w.texto ?? ""), at: ev.at, auto: w.tipo === "auto" }) }, []];
      if (w.tipo === "voice" && w.audio && w.mime) return [{ ...state, call: push(live, { id, mine: false, audio: { src: `data:${w.mime};base64,${w.audio}`, seconds: Number(w.segundos) || 0 }, at: ev.at }) }, []];
      return [state, []];
    }
  }
}
