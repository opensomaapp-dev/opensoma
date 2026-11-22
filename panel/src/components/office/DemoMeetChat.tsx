"use client";

import { useEffect, useRef, useState } from "react";
import type { MeetCall, MeetMessage } from "@/lib/meet/state";
import { closeCall, sayInCall, type OfficeWorld } from "@/lib/office/engine";
import { tr } from "@/i18n/text";
import { MeetChat } from "./MeetChat";

type Visit = NonNullable<OfficeWorld["visit"]>;

/** Lo que contesta la otra oficina en la demo, en ronda. */
const replies = () => [tr("Dale, lo reviso y te confirmo."), tr("Perfecto, con eso seguimos."), tr("Buenísimo. ¿Algo más que necesiten de nuestro lado?"), tr("Anotado: lo sumo a las tareas de hoy.")];

/** El archivo que «manda» la otra oficina en la demo: un contrato de API inventado. */
const DEMO_CONTRACT = `openapi: 3.0.3
info:
  title: Alta de clientes (demo)
  version: 0.1.0
paths:
  /clientes:
    post:
      summary: Da de alta un cliente
      responses:
        "201": { description: Creado }
        "409": { description: El documento ya existe (devuelve el id del cliente que ya está) }
`;

/** Un sonido corto hecho acá mismo (dos notas suaves), para que el mensaje de voz de la demo se pueda reproducir. */
function demoVoice(seconds: number): string {
  const rate = 16000;
  const n = Math.floor(rate * seconds);
  // (16 bits: dos bytes por muestra)
  const bytes = new Uint8Array(44 + n * 2);
  const view = new DataView(bytes.buffer);
  const text = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + n * 2, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    // (sílabas: la nota sube y baja, con pausas, como alguien hablando)
    const beat = (t * 3) % 1;
    const loud = beat < 0.7 ? Math.sin((beat / 0.7) * Math.PI) : 0;
    // (entre 450 y 750 Hz y bien fuerte: se oye hasta en los parlantes de una notebook)
    const tone = 600 + 150 * Math.sin(t * 5);
    view.setInt16(44 + i * 2, Math.round(22000 * loud * (Math.sin(2 * Math.PI * tone * t) + 0.3 * Math.sin(4 * Math.PI * tone * t)) / 1.3), true);
  }
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return `data:audio/wav;base64,${btoa(bin)}`;
}

/**
 * **La ventanita de Meet en la demo de la Oficina**: la misma de una llamada de verdad (`MeetChat`), con la llamada
 * que trae la demo. Nada sale de esta PC: lo que escribís queda en el juego, y la otra oficina «contesta» sola para
 * que se vea todo lo que hace la ventanita: se pone a **escribir** y llega su mensaje; cada tanto **graba** y llega un
 * mensaje de voz (un sonido inventado). Tus mensajes de voz se graban de verdad y se escuchan acá.
 */
export function DemoMeetChat({ world, visit, onMinimize, onChange }: { world: OfficeWorld; visit: Visit; onMinimize: () => void; /** el juego cambió: hay que volver a dibujar */ onChange: () => void }) {
  const [opened] = useState(() => new Date().toISOString());
  const [doing, setDoing] = useState<"typing" | "recording" | null>(null);
  // Los mensajes de voz de esta llamada, por el lugar que ocupan en la charla
  const [audios, setAudios] = useState<Record<number, { src: string; seconds: number }>>({});
  // …y los archivos, igual
  const [sentFiles, setSentFiles] = useState<Record<number, NonNullable<MeetMessage["file"]>>>({});
  const timers = useRef<number[]>([]);
  const turn = useRef(0);
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
  const later = (ms: number, run: () => void) => timers.current.push(window.setTimeout(run, ms));
  const chat = visit.chat ?? [];

  /** La otra oficina contesta: escribe un momento y llega el mensaje; una de cada tres veces, graba y llega un mensaje de voz. */
  const answer = () => {
    const n = turn.current++;
    const voice = n % 3 === 2;
    // (la segunda vez manda un archivo: un contrato inventado, para ver cómo llega y guardarlo)
    const contract = n % 3 === 1;
    later(700, () => setDoing(voice ? "recording" : "typing"));
    later(voice ? 4200 : 3200, () => {
      setDoing(null);
      if (voice) {
        const at = (world.visit?.chat ?? []).length;
        setAudios((a) => ({ ...a, [at]: { src: demoVoice(3), seconds: 3 } }));
        sayInCall(world, tr("Mensaje de voz"), false);
      } else if (contract) {
        const at = (world.visit?.chat ?? []).length;
        setSentFiles((f) => ({ ...f, [at]: { name: "contrato-api.yaml", size: DEMO_CONTRACT.length, total: 1, data: btoa(DEMO_CONTRACT) } }));
        sayInCall(world, tr("Archivo: {nombre}", { nombre: "contrato-api.yaml" }), false);
      } else {
        const all = replies();
        sayInCall(world, all[n % all.length], false);
      }
      onChange();
    });
  };

  const first = visit.askFull || visit.asks || "";
  const messages: MeetMessage[] = [
    ...(first ? [{ id: "pedido", mine: visit.dir === "out", text: first, at: opened }] : []),
    ...chat.map((m, i) => (audios[i] ? { id: `m${i}`, mine: m.mine, audio: audios[i], at: opened } : sentFiles[i] ? { id: `m${i}`, mine: m.mine, file: sentFiles[i], at: opened } : { id: `m${i}`, mine: m.mine, text: m.text, at: opened })),
  ];
  const call: MeetCall = { pc: "demo", name: visit.from, label: visit.from, hue: visit.hue, id: visit.key, dir: visit.dir === "out" ? "out" : "in", stage: "live", look: visit.look ?? null, peerDoing: doing, messages };

  return (
    <MeetChat
      call={call}
      onSay={(text) => {
        sayInCall(world, text, true);
        onChange();
        answer();
      }}
      onVoice={(audio, mime, seconds) => {
        const at = (world.visit?.chat ?? []).length;
        setAudios((a) => ({ ...a, [at]: { src: `data:${mime};base64,${audio}`, seconds } }));
        sayInCall(world, tr("Mensaje de voz"), true);
        onChange();
        answer();
      }}
      onFile={(name, size) => {
        const at = (world.visit?.chat ?? []).length;
        setSentFiles((f) => ({ ...f, [at]: { name, size, total: 1 } }));
        sayInCall(world, tr("Archivo: {nombre}", { nombre: name }), true);
        onChange();
        answer();
      }}
      onHangUp={() => {
        closeCall(world, true);
        onChange();
      }}
      onMinimize={onMinimize}
    />
  );
}
