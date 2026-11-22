"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { acceptCall, callBusy, closeCall, declineCall, dropCall, hangUpCall, peerAnswered, sayInCall, setVisit, type OfficeWorld } from "@/lib/office/engine";
import { floorHue, floorLabel } from "@/lib/floor-names";
import { tr } from "@/i18n/text";
import { meetAvailable, onMeet, sendMeet } from "./line";
import { MEET_IDLE, meetReduce, type MeetCall, type MeetEvent, type MeetPeer, type MeetState } from "./state";

/** Cuánto suena una llamada entrante antes de quedar como perdida, y cuánto se espera a que atiendan una que hacés vos. */
export const MEET_RING_IN_MS = 30_000;
export const MEET_RING_OUT_MS = 45_000;

const newId = () => `m-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const now = () => new Date().toISOString();

/** Pone en el juego la llamada que ya existe (al abrir la Oficina con una llamada sonando o en curso). */
function showInGame(w: OfficeWorld, c: MeetCall) {
  if (w.visit && w.visit.key === c.id && w.visit.stage !== "leaving") return;
  setVisit(w, { key: c.id, from: c.label, hue: c.hue, look: c.look, dir: c.dir, wait: c.dir === "out", hold: true, text: "" });
  if (c.stage === "live") {
    if (c.dir === "in") acceptCall(w);
    else peerAnswered(w);
  }
}

/**
 * **Meet**: une la llamada (`state.ts`) con la línea directa entre las PCs (`line.ts`) y, si la Oficina está abierta,
 * con el juego (la pantalla de la sala de reuniones, Vos que va a sentarse). Vive arriba de todas las pantallas
 * (`MeetProvider`): una llamada entra y suena estés donde estés en la app, no solo en la Oficina.
 *
 * @param pcs  las otras PCs que se conocen (para saber a cuál contestarle: el puente dice el nombre de quien manda)
 * @param myLook  cómo está vestido tu Vos (viaja con la llamada: así se te ve en la otra PC)
 * @param project  el repositorio del proyecto (viaja con la llamada)
 */
export function useMeet({ pcs, myLook, project }: { pcs: { id: string; nombre: string }[]; myLook: Record<string, string | null> | null; project: string | null }) {
  const [state, setState] = useState<MeetState>(MEET_IDLE);
  const ref = useRef(state);
  const world = useRef<OfficeWorld | null>(null);
  const live = useRef({ pcs, myLook, project });
  useEffect(() => {
    live.current = { pcs, myLook, project };
  });

  const apply = useCallback((ev: MeetEvent) => {
    const [next, out] = meetReduce(ref.current, ev);
    ref.current = next;
    setState(next);
    return out;
  }, []);

  /** Aplica lo que pasó y manda lo que haya que mandar. Devuelve cómo quedó. */
  const dispatch = useCallback(
    (ev: MeetEvent): MeetState => {
      for (const o of apply(ev)) {
        // (con la llamada viajan cómo está vestido tu Vos y de qué proyecto es)
        const wire = o.wire.tipo === "ring" ? { ...o.wire, aspecto: live.current.myLook, proyecto: live.current.project } : o.wire;
        void sendMeet(o.pc, wire).then((r) => {
          if (o.msg) {
            apply({ type: "sent", msg: o.msg, ok: r.ok });
            if (!r.ok) toast.error(tr("No se pudo enviar: {motivo}", { motivo: r.error }));
          } else if (!r.ok && o.wire.tipo === "ring") {
            // No se llegó a la otra PC: la llamada no existe
            apply({ type: "lost", why: "unreachable", detail: r.error });
            if (world.current) hangUpCall(world.current);
          }
        });
      }
      return ref.current;
    },
    [apply],
  );

  // Lo que llega de otra PC
  useEffect(() => {
    if (!meetAvailable()) return;
    return onMeet((m) => {
      // Quién es: el puente dice el nombre de su PC; con él se sabe a cuál contestarle
      const pc = live.current.pcs.find((p) => p.nombre === m.de)?.id ?? null;
      if (!pc) return;
      const peer: MeetPeer = { pc, name: m.de, label: floorLabel(m.de), hue: floorHue(m.de) };
      const before = ref.current.call;
      const after = dispatch({ type: "remote", peer, wire: m.mensaje, at: now() }).call;
      const w = world.current;
      if (!w) return;
      const wire = m.mensaje;
      // El juego: entra la llamada, atendieron, no pudieron, cortaron, o dijeron algo
      if (wire.tipo === "ring") {
        if (!before && after) showInGame(w, after);
        return;
      }
      if (!before || before.id !== wire.llamada) return;
      if (wire.tipo === "accept") peerAnswered(w);
      else if (wire.tipo === "busy") callBusy(w);
      else if (wire.tipo === "end") {
        // (si todavía sonaba, deja de sonar; si estaban hablando, se despiden)
        if (before.stage === "ringing") dropCall(w);
        else closeCall(w, false);
      } else if (wire.tipo === "say" || wire.tipo === "auto") {
        peerAnswered(w);
        sayInCall(w, wire.texto ?? "", false);
      } else if (wire.tipo === "voice") {
        peerAnswered(w);
        sayInCall(w, tr("Mensaje de voz"), false);
      }
    });
  }, [dispatch]);

  // Nadie atiende: la llamada se da por perdida (y, si llamabas vos, allá deja de sonar)
  const ringing = state.call?.stage === "ringing" ? `${state.call.id}:${state.call.dir}` : "";
  useEffect(() => {
    if (!ringing) return;
    const out = ringing.endsWith(":out");
    const t = window.setTimeout(
      () => {
        const c = ref.current.call;
        if (!c || c.stage !== "ringing") return;
        dispatch({ type: "lost", why: "missed" });
        if (world.current) dropCall(world.current);
      },
      out ? MEET_RING_OUT_MS : MEET_RING_IN_MS,
    );
    return () => window.clearTimeout(t);
  }, [ringing, dispatch]);

  // Cómo terminó la última llamada: se avisa una vez
  const ended = state.ended;
  useEffect(() => {
    if (!ended) return;
    if (ended.why === "them") toast(tr("{pc} cortó la llamada", { pc: ended.label }));
    else if (ended.why === "busy") toast.warning(tr("{pc} no pudo atender", { pc: ended.label }), { description: tr("Probá de nuevo más tarde.") });
    else if (ended.why === "missed") toast.warning(tr("Llamada sin atender con {pc}", { pc: ended.label }), { description: tr("Probá de nuevo más tarde.") });
    else if (ended.why === "unreachable") toast.error(tr("No se pudo llamar a {pc}", { pc: ended.label }), { description: ended.detail });
  }, [ended]);

  /** La Oficina que se está mirando (o null): mientras está abierta, la llamada se ve también en el juego. */
  const bindWorld = useCallback((w: OfficeWorld | null) => {
    world.current = w;
    if (w && ref.current.call) showInGame(w, ref.current.call);
  }, []);

  /** Llamar a una oficina. */
  const start = useCallback(
    (peer: MeetPeer) => {
      if (ref.current.call) return;
      const call = dispatch({ type: "dial", id: newId(), peer }).call;
      if (world.current && call) showInGame(world.current, call);
    },
    [dispatch],
  );
  /** Atender la que está sonando. */
  const accept = useCallback(() => {
    if (world.current) acceptCall(world.current);
    dispatch({ type: "accept" });
  }, [dispatch]);
  /** No atender: a quien llama se le avisa que intente más tarde. */
  const decline = useCallback(() => {
    if (world.current) declineCall(world.current);
    dispatch({ type: "decline" });
  }, [dispatch]);
  /** Cortar (también mientras todavía está llamando). */
  const hangUp = useCallback(() => {
    const c = ref.current.call;
    const w = world.current;
    if (w && c) {
      if (c.stage === "ringing") {
        if (!hangUpCall(w)) dropCall(w);
      }
      else closeCall(w, true);
    }
    dispatch({ type: "hangup" });
  }, [dispatch]);
  const say = useCallback(
    (text: string) => {
      const t = text.trim();
      if (!t) return;
      dispatch({ type: "say", msg: newId(), text: t, at: now() });
      if (world.current) sayInCall(world.current, t, true);
    },
    [dispatch],
  );
  const voice = useCallback(
    (audio: string, mime: string, seconds: number) => {
      dispatch({ type: "voice", msg: newId(), audio, mime, seconds, at: now() });
      if (world.current) sayInCall(world.current, tr("Mensaje de voz"), true);
    },
    [dispatch],
  );

  return { available: meetAvailable(), call: state.call, start, accept, decline, hangUp, say, voice, bindWorld };
}
export type Meet = ReturnType<typeof useMeet>;
