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
/** Si esta oficina contesta sola: cuánto suena antes de que atienda su Vos. */
export const MEET_AUTO_AFTER_MS = 15_000;
/** «Está escribiendo» / «está grabando»: cada cuánto se repite el aviso mientras dura, y cuánto vale sin que se repita. */
export const MEET_DOING_EVERY_MS = 3_000;
export const MEET_DOING_LASTS_MS = 7_000;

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
export function useMeet({ pcs, myLook, project, autoAnswer = false, myName = null }: { pcs: { id: string; nombre: string }[]; myLook: Record<string, string | null> | null; project: string | null; /** ¿el Vos de esta oficina contesta solo si nadie atiende? */ autoAnswer?: boolean; /** cómo se presenta esta oficina */ myName?: string | null }) {
  const [state, setState] = useState<MeetState>(MEET_IDLE);
  const ref = useRef(state);
  const world = useRef<OfficeWorld | null>(null);
  const live = useRef({ pcs, myLook, project, autoAnswer, myName });
  useEffect(() => {
    live.current = { pcs, myLook, project, autoAnswer, myName };
  });
  // Lo que el Vos todavía tiene que contestar (de a una pregunta por vez: cada respuesta corre una herramienta)
  const answering = useRef<Promise<void>>(Promise.resolve());

  // Los pedazos de un archivo salen de a uno y en orden (no todos juntos: son pesados); si uno no llega, el resto
  // de ese archivo ya no se manda
  const files = useRef<{ queue: Promise<void>; failed: Set<string> }>({ queue: Promise.resolve(), failed: new Set() });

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
        if (wire.tipo === "file") {
          const id = wire.archivo ?? "";
          files.current.queue = files.current.queue.then(async () => {
            // (se cortó la llamada, o un pedazo anterior no llegó)
            if (files.current.failed.has(id) || ref.current.call?.id !== wire.llamada) return;
            const r = await sendMeet(o.pc, wire);
            if (!r.ok) {
              files.current.failed.add(id);
              apply({ type: "sent", msg: id, ok: false });
              toast.error(tr("No se pudo enviar el archivo: {motivo}", { motivo: r.error }));
            } else if (o.msg) apply({ type: "sent", msg: o.msg, ok: true });
          });
          continue;
        }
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

  /**
   * Le avisa a la otra oficina qué estás haciendo: escribiendo, grabando un mensaje de voz, o que dejaste. Es solo el
   * aviso (no viaja lo que escribís). Mientras dura se repite cada tanto; a un celular, más espaciado, porque lo pasa a
   * buscar y no hay que llenarle el buzón.
   */
  const doing = useRef<{ kind: "typing" | "recording" | "idle"; at: number }>({ kind: "idle", at: 0 });
  const activity = useCallback((kind: "typing" | "recording" | "idle") => {
    const c = ref.current.call;
    if (!c || c.stage !== "live") return;
    const last = doing.current;
    const t = Date.now();
    if (last.kind === kind && (kind === "idle" || t - last.at < (c.pc.startsWith("celular:") ? 10_000 : MEET_DOING_EVERY_MS))) return;
    doing.current = { kind, at: t };
    void sendMeet(c.pc, { tipo: kind, llamada: c.id });
  }, []);

  /**
   * ¿Contesta el Vos lo que llega en esta llamada? En una que atendió él, siempre. En una que atendió la persona,
   * también, si esta oficina tiene prendido el contestar solo: el Vos es un agente con el contexto de lo que pasa
   * (el tablero, las sesiones, los archivos), y lo que se le pide desde otra PC o el celular (un estado, un archivo)
   * lo contesta él. La persona puede hablar igual: los dos contestan en la misma llamada.
   */
  const vosAnswers = (c: typeof ref.current.call) => Boolean(c && c.stage === "live" && (c.auto || live.current.autoAnswer));

  /** El Vos contesta una pregunta con lo que sabe la oficina (corre en el motor; puede tardar). */
  const answerAlone = useCallback(
    (question: string) => {
      const q = question.trim();
      if (!q) return;
      answering.current = answering.current.then(async () => {
        const call = ref.current.call;
        if (!call || !vosAnswers(call)) return; // se cortó, o esta oficina apagó el contestar solo
        const history = call.messages.filter((x) => x.text).slice(-10).map((x) => ({ mine: x.mine, text: x.text ?? "" }));
        let text = tr("Eso no lo sé con lo que tengo acá: lo contesta la persona de esta oficina cuando vuelva.");
        // (mientras lo piensa, del otro lado se ve que está escribiendo)
        activity("typing");
        const still = window.setInterval(() => activity("typing"), MEET_DOING_EVERY_MS);
        try {
          const r = await fetch("/api/meet/answer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: q, history }) });
          const data = (await r.json().catch(() => null)) as { text?: string } | null;
          if (r.ok && data?.text) text = data.text;
        } catch {
          /* se contesta que no lo sabe */
        }
        window.clearInterval(still);
        doing.current = { kind: "idle", at: 0 };
        if (ref.current.call?.id === call.id && vosAnswers(ref.current.call)) dispatch({ type: "auto", msg: newId(), text, at: now() });
      });
    },
    [dispatch, activity],
  );
  /** El Vos atiende la que está sonando (no hay nadie): saluda y de ahí en más contesta solo. */
  const takeCall = useCallback(() => {
    const c = ref.current.call;
    if (!c || c.dir !== "in" || c.stage !== "ringing") return;
    if (world.current) acceptCall(world.current);
    dispatch({ type: "accept", auto: true });
    const who = live.current.myName;
    dispatch({ type: "auto", msg: newId(), text: who ? tr("Hola, soy el Vos de {oficina}. La persona no está: te contesto con lo que sabe esta oficina.", { oficina: who }) : tr("Hola, soy el Vos de esta oficina. La persona no está: te contesto con lo que sabe esta oficina."), at: now() });
  }, [dispatch]);

  // Lo que llega de otra PC
  useEffect(() => {
    if (!meetAvailable()) return;
    return onMeet((m) => {
      // Quién es: un celular vinculado a esta PC, u otra PC (el puente dice su nombre; con él se sabe a cuál contestarle)
      const pc = m.celular ? `celular:${m.celular}` : (live.current.pcs.find((p) => p.nombre === m.de)?.id ?? null);
      if (!pc) return;
      const peer: MeetPeer = m.celular ? { pc, name: m.de, label: m.de, hue: null } : { pc, name: m.de, label: floorLabel(m.de), hue: floorHue(m.de) };
      const before = ref.current.call;
      const after = dispatch({ type: "remote", peer, wire: m.mensaje, at: now() }).call;
      const wire = m.mensaje;
      // Una llamada del celular **suena igual que la de otra PC**: aparece el aviso para atender o no atender y, si
      // nadie atiende y esta oficina contesta sola, a los segundos atiende su Vos (el reloj de abajo). Antes el Vos la
      // atendía en el momento: en la PC no llegaba a verse la llamada entrante y, en la Oficina, el Vos subía a la sala,
      // contestaba y se iba (atendía antes de que el juego mostrara la llamada, que quedaba sonando sin nadie).
      // Lo que escribe la otra punta lo contesta el Vos (también si la persona de acá atendió: ver `vosAnswers`). Lo
      // que contesta un Vos de allá (`auto`) no: si no, dos Vos se contestarían entre ellos sin fin
      if (vosAnswers(ref.current.call) && ref.current.call!.id === wire.llamada) {
        if (wire.tipo === "say") answerAlone(wire.texto ?? "");
        // Un mensaje de voz no lo puede escuchar: lo avisa solo si no hay una persona que lo escuche
        else if (wire.tipo === "voice" && ref.current.call!.auto) dispatch({ type: "auto", msg: newId(), text: tr("Recibí tu mensaje de voz, pero sola no lo puedo escuchar: escribime la pregunta, o esperá a la persona de esta oficina."), at: now() });
      }
      const w = world.current;
      if (!w) return;
      // El juego: entra la llamada, atendieron, no pudieron, cortaron, o dijeron algo
      if (wire.tipo === "ring") {
        // (la llamada como está ahora, no como era al entrar: si ya se atendió, el juego la muestra atendida)
        if (!before && after) showInGame(w, ref.current.call ?? after);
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
      } else if (wire.tipo === "file" && wire.parte === 0) {
        peerAnswered(w);
        sayInCall(w, tr("Archivo: {nombre}", { nombre: wire.nombre ?? "" }), false);
      }
    });
  }, [dispatch, takeCall, answerAlone]);

  // Nadie atiende: si esta oficina contesta sola, atiende su Vos; si no, la llamada se da por perdida (y, si llamabas
  // vos, allá deja de sonar)
  const ringing = state.call?.stage === "ringing" ? `${state.call.id}:${state.call.dir}` : "";
  useEffect(() => {
    if (!ringing) return;
    const out = ringing.endsWith(":out");
    const t = window.setTimeout(
      () => {
        const c = ref.current.call;
        if (!c || c.stage !== "ringing") return;
        if (!out && live.current.autoAnswer) return takeCall();
        dispatch({ type: "lost", why: "missed" });
        if (world.current) dropCall(world.current);
      },
      // (con el Vos de guardia se espera menos: quien llama no tiene por qué esperar a que no venga nadie)
      out ? MEET_RING_OUT_MS : autoAnswer ? MEET_AUTO_AFTER_MS : MEET_RING_IN_MS,
    );
    return () => window.clearTimeout(t);
  }, [ringing, dispatch, takeCall, autoAnswer]);

  // La otra oficina avisó que escribe o graba: si no lo repite (cerró, se le cortó), a los segundos se da por terminado
  const peerDoing = state.call?.peerDoing ?? null;
  const peerIsPhone = state.call?.pc.startsWith("celular:") ?? false;
  useEffect(() => {
    if (!peerDoing) return;
    // (lo que manda el celular tarda más en llegar: se le da más tiempo)
    const t = window.setTimeout(() => apply({ type: "peerIdle" }), peerIsPhone ? 20_000 : MEET_DOING_LASTS_MS);
    return () => window.clearTimeout(t);
    // (cada aviso nuevo cambia el estado y vuelve a armar el reloj: `state.call` entero, no solo `peerDoing`)
  }, [peerDoing, peerIsPhone, state.call, apply]);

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
      doing.current = { kind: "idle", at: 0 };
      dispatch({ type: "say", msg: newId(), text: t, at: now() });
      if (world.current) sayInCall(world.current, t, true);
    },
    [dispatch],
  );
  const voice = useCallback(
    (audio: string, mime: string, seconds: number) => {
      doing.current = { kind: "idle", at: 0 };
      dispatch({ type: "voice", msg: newId(), audio, mime, seconds, at: now() });
      if (world.current) sayInCall(world.current, tr("Mensaje de voz"), true);
    },
    [dispatch],
  );
  /** Mandar un archivo (entero, en base64). A un celular no: los archivos son entre PCs. */
  const file = useCallback(
    (name: string, size: number, data: string) => {
      const c = ref.current.call;
      if (!c || c.stage !== "live") return;
      if (c.pc.startsWith("celular:")) return void toast.error(tr("Al celular no se le pueden mandar archivos."));
      doing.current = { kind: "idle", at: 0 };
      dispatch({ type: "file", msg: newId(), name, size, data, at: now() });
      if (world.current) sayInCall(world.current, tr("Archivo: {nombre}", { nombre: name }), true);
    },
    [dispatch],
  );

  return { available: meetAvailable(), call: state.call, start, accept, decline, hangUp, say, voice, file, activity, bindWorld };
}
export type Meet = ReturnType<typeof useMeet>;
