"use client";

import { useEffect, useRef, useState } from "react";
import { vosLook } from "@/lib/office/draw";
import { ensureLook, loadLightPack, personSheet, VOS_KEY } from "@/lib/office/people";
import { useOfficeLooks } from "@/lib/hooks/office-style";
import { floorHue } from "@/lib/floor-names";
import { hueRgb } from "@/lib/office/building";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Minus, Send, Video } from "lucide-react";
import { toast } from "sonner";
import { call } from "@/components/floors/SharedBoard";
import { announceFloorNews } from "@/lib/floor-news";
import { floorLabel } from "@/lib/floor-names";
import type { OfficeRequest } from "@/lib/fs/shared-board-fs";
import { intlLocale, tr } from "@/i18n/text";
import { HOLO, HOLO_BOX } from "./holo";

/**
 * **La ventanita de la videollamada con otra oficina.** Mientras un pedido entre oficinas está abierto (otra te pide
 * algo, o vos le pediste algo a otra), en la sala de reuniones del juego se ve la llamada; acá está lo que se dicen:
 * arriba, la cámara de la otra oficina (su Vos, vestido como lo vistieron allá, con tu cámara chiquita en una esquina);
 * abajo, el pedido y lo que se dicen. Un solo botón, **Enviar**: si te lo piden a vos, lo que mandás es la respuesta
 * (cierra el pedido y la sesión que esperaba sigue); si lo pediste vos, es un mensaje de la charla (`say` del tablero).
 * Es la misma charla que «Pedidos entre oficinas», a mano mientras dura la llamada.
 */
const clock = (iso: string | null) => (iso ? new Intl.DateTimeFormat(intlLocale(), { timeStyle: "short" }).format(new Date(iso)) : "");
const field = "w-full rounded border border-line-strong bg-surface px-2 py-1.5 text-ui text-ink";

export function CallChat({
  request,
  me,
  onClose,
  demo,
  hue: hueProp,
}: {
  request: OfficeRequest;
  me: string;
  onClose: () => void;
  /** En la demo: lo que escribís queda en la llamada del juego (no va a ningún tablero). */
  demo?: { send: (text: string, answer: boolean) => void };
  /** El color de la otra oficina (si no, sale de su nombre). */
  hue?: number | null;
}) {
  const queryClient = useQueryClient();
  // Mientras dura la llamada, el tablero se lee más seguido (así llega lo que te dicen)
  useQuery({ queryKey: ["pisos", "tablero"], queryFn: () => call(), refetchInterval: 10_000, enabled: !demo });
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const incoming = request.from.floor !== me;
  const other = incoming ? request.from.floor : request.to;
  const otherName = other ? floorLabel(other) : tr("otra oficina");
  const suit = hueProp !== undefined ? hueProp : floorHue(other);
  const list = useRef<HTMLUListElement>(null);
  const messages = request.messages ?? [];
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [messages.length]);

  async function send(op: "say" | "answer") {
    if (demo) {
      demo.send(text, op === "answer");
      setText("");
      return;
    }
    setBusy(true);
    try {
      queryClient.setQueryData(["pisos", "tablero"], await call({ op, request: request.id, text }));
      announceFloorNews("tablero");
      setText("");
      if (op === "answer") toast.success(tr("Respuesta enviada a {pc}", { pc: otherName }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="oficina-dia oficina-holo pointer-events-auto flex max-h-[min(440px,60vh)] w-[min(340px,calc(100vw-2rem))] flex-col overflow-hidden rounded-xl border bg-[rgba(255,255,255,0.96)] shadow-lg" style={{ borderColor: HOLO.line, color: HOLO.text }} aria-label={tr("Videollamada con {pc}", { pc: otherName })}>
      <header className="flex items-center gap-2 border-b px-3 py-2" style={{ borderColor: HOLO.soft }}>
        <span className="size-2 shrink-0 animate-pulse rounded-full bg-[#e53935]" aria-hidden />
        <Video size={14} aria-hidden style={{ color: "#2f6fed" }} />
        <h3 className="min-w-0 flex-1 truncate text-ui font-semibold">{tr("Videollamada con {pc}", { pc: otherName })}</h3>
        <button type="button" onClick={onClose} className="rounded p-1 hover:bg-[rgba(47,111,237,0.08)]" aria-label={tr("Minimizar la llamada")} title={tr("Minimizar la llamada")}>
          <Minus size={14} aria-hidden />
        </button>
      </header>
      <CallVideo name={otherName} suit={suit} look={incoming ? (request.look ?? null) : null} talking={messages.filter((m) => m.by.floor !== me).length} mine={messages.filter((m) => m.by.floor === me).length} />
      <ul ref={list} className="oficina-holo-scroll flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-3 py-2">
        {/* El pedido, como el primer mensaje de quien lo hizo */}
        <li className={incoming ? "mr-6" : "ml-6"}>
          <div className="rounded-lg px-2.5 py-1.5" style={incoming ? HOLO_BOX : { background: "rgba(47,111,237,0.12)" }}>
            <p className="text-[11px]" style={{ color: HOLO.muted }}>
              {incoming ? tr("{pc} te pide", { pc: otherName }) : tr("Le pediste a {pc}", { pc: otherName })} · {request.id}
              {request.createdAt ? ` · ${clock(request.createdAt)}` : ""}
            </p>
            <p className="whitespace-pre-wrap break-words text-ui">{request.text}</p>
          </div>
        </li>
        {messages.map((m, i) => {
          const mine = m.by.floor === me;
          return (
            <li key={`${m.at ?? ""}-${i}`} className={mine ? "ml-6" : "mr-6"}>
              <div className="rounded-lg px-2.5 py-1.5" style={mine ? { background: "rgba(47,111,237,0.12)" } : HOLO_BOX}>
                <p className="text-[11px]" style={{ color: HOLO.muted }}>
                  {mine ? tr("Vos") : m.by.floor ? floorLabel(m.by.floor) : otherName}
                  {m.at ? ` · ${clock(m.at)}` : ""}
                </p>
                <p className="whitespace-pre-wrap break-words text-ui">{m.text}</p>
              </div>
            </li>
          );
        })}
        {!messages.length ? (
          <li className="text-center text-meta" style={{ color: HOLO.muted }}>
            {incoming ? tr("Contale lo que necesita: tu respuesta cierra el pedido.") : tr("Esperando que {pc} responda. Podés escribirle mientras.", { pc: otherName })}
          </li>
        ) : null}
      </ul>
      <form
        className="flex flex-col gap-1.5 border-t px-3 py-2"
        style={{ borderColor: HOLO.soft }}
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) void send(incoming ? "answer" : "say");
        }}
      >
        <textarea
          className={field}
          rows={2}
          maxLength={1000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              if (text.trim() && !busy) void send(incoming ? "answer" : "say");
            }
          }}
          placeholder={incoming ? tr("Escribí la respuesta…") : tr("Escribí un mensaje…")}
          aria-label={tr("Mensaje para {pc}", { pc: otherName })}
        />
        <div className="flex items-center justify-end gap-2">
          <span className="mr-auto text-[11px]" style={{ color: HOLO.muted }}>
            {incoming ? tr("Lo que mandás es la respuesta") : null}
          </span>
          <button type="submit" disabled={busy || !text.trim()} className="inline-flex h-8 items-center gap-1.5 rounded px-3 text-[13px] font-semibold disabled:opacity-50" style={{ border: "1px solid rgba(47,111,237,0.45)", background: "rgba(47,111,237,0.1)", color: "#2f6fed" }}>
            <Send size={13} aria-hidden /> {tr("Enviar")}
          </button>
        </div>
      </form>
    </section>
  );
}

/**
 * La cámara de la videollamada: el Vos de la otra oficina en vivo, de la cintura para arriba, con auriculares y
 * micrófono, y tu cámara chiquita en una esquina (tu Vos, también con auriculares). Se mueven como en una reunión: al
 * conectarse saludan con la mano; quien habla mueve las manos (con cada mensaje nuevo suyo, y el borde se enciende en
 * verde); quien escucha respira y, de vez en cuando, hace algún gesto.
 */
function CallVideo({ name, suit, look, talking, mine }: { name: string; suit: number | null; look: Record<string, string | null> | null; talking: number; mine: number }) {
  const tint = suit === null ? "47, 111, 237" : hueRgb(suit);
  const { looks } = useOfficeLooks();
  const myDress = JSON.stringify(looks[VOS_KEY] ?? null);
  return (
    <div className="relative h-[150px] shrink-0 overflow-hidden border-b" style={{ borderColor: HOLO.soft, background: `linear-gradient(180deg, #eef2f9, rgba(${tint}, 0.32))` }}>
      <style>{"@keyframes call-speak { 0%, 60% { box-shadow: inset 0 0 0 3px rgba(34, 197, 94, 0.95); } 100% { box-shadow: inset 0 0 0 3px rgba(34, 197, 94, 0); } }"}</style>
      {/* (su oficina, de fondo: dos ventanas) */}
      <span className="absolute left-4 top-3.5 h-8 w-14 bg-white/65" aria-hidden />
      <span className="absolute right-4 top-3.5 h-8 w-14 bg-white/65" aria-hidden />
      <CamFeed className="absolute inset-0 size-full" look={look} suit={suit} fallback talks={talking} zoom={1.55} label={tr("La cámara de {pc}", { pc: name })} />
      {talking ? <span key={talking} className="pointer-events-none absolute inset-0" style={{ animation: "call-speak 2.6s ease-out both" }} aria-hidden /> : null}
      <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded bg-[rgba(10,16,32,0.6)] px-1.5 py-0.5 text-[10px] font-semibold text-white">
        <span className="size-1.5 animate-pulse rounded-full bg-[#ff4d4d]" aria-hidden /> {tr("EN VIVO")}
      </span>
      <span className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-[rgba(10,16,32,0.65)] px-2 py-1 text-[12px] font-semibold text-white">
        <span className="h-3.5 w-1 rounded-sm" style={{ background: `rgb(${tint})` }} aria-hidden />
        {name}
      </span>
      {/* Tu cámara, chiquita en una esquina (con el borde verde cuando escribís) */}
      <span className="absolute bottom-7 right-2 h-[52px] w-[60px] overflow-hidden rounded border-2 border-white bg-[#cdd7e8] shadow" title={tr("Vos")}>
        <CamFeed className="size-full" look={looks[VOS_KEY] ? (looks[VOS_KEY] as Record<string, string | null>) : null} suit={null} talks={mine} zoom={1.7} dress={myDress} label={tr("Tu cámara")} />
        {mine ? <span key={mine} className="pointer-events-none absolute inset-0" style={{ animation: "call-speak 2.6s ease-out both" }} aria-hidden /> : null}
      </span>
    </div>
  );
}

/** Lo que ocupa la persona en un cuadro de su hoja (sin el aire): para encuadrarla y para ponerle los auriculares. */
type Box = { x: number; y: number; w: number; h: number };
const boxes = new WeakMap<HTMLCanvasElement, Map<string, Box & { head: Box }>>();
function frameBox(sheet: HTMLCanvasElement, sx: number, sy: number, cw: number, ch: number): (Box & { head: Box }) | null {
  let cache = boxes.get(sheet);
  if (!cache) boxes.set(sheet, (cache = new Map()));
  const key = `${sx}:${sy}`;
  const hit = cache.get(key);
  if (hit) return hit;
  try {
    const d = sheet.getContext("2d", { willReadFrequently: true })?.getImageData(sx, sy, cw, ch).data;
    if (!d) return null;
    const solid = (x: number, y: number) => d[(y * cw + x) * 4 + 3] > 40;
    let [x0, y0, x1, y1] = [cw, ch, -1, -1];
    for (let y = 0; y < ch; y++)
      for (let x = 0; x < cw; x++)
        if (solid(x, y)) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
    if (x1 < x0) return null;
    // La cabeza: la franja de arriba (lo que sobresale entre el tope y un quinto del alto)
    const band = Math.round((y1 - y0) * 0.19);
    let [hx0, hx1] = [cw, -1];
    for (let y = y0; y <= y0 + band; y++)
      for (let x = x0; x <= x1; x++)
        if (solid(x, y)) {
          if (x < hx0) hx0 = x;
          if (x > hx1) hx1 = x;
        }
    const box = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, head: { x: hx0, y: y0, w: Math.max(1, hx1 - hx0 + 1), h: band } };
    cache.set(key, box);
    return box;
  } catch {
    return null;
  }
}

/**
 * Una cámara: la persona en vivo (los cuadros de su hoja, animados) con auriculares. `talks`: sube con cada mensaje de
 * quien está en esta cámara (habla moviendo las manos un rato); al conectarse saluda; si no, respira y a veces gesticula.
 * `fallback`: sin la ropa de esa oficina, una persona distinta de tu Vos.
 */
function CamFeed({ look, suit, talks, zoom, label, className, fallback = false, dress = "" }: { look: Record<string, string | null> | null; suit: number | null; talks: number; zoom: number; label: string; className?: string; fallback?: boolean; dress?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const talkAt = useRef(0);
  const lastTalks = useRef(talks);
  useEffect(() => {
    if (talks !== lastTalks.current) {
      lastTalks.current = talks;
      talkAt.current = performance.now();
    }
  }, [talks]);
  const key = JSON.stringify(look) + dress;
  useEffect(() => {
    let alive = true;
    let raf = 0;
    const start = performance.now();
    void loadLightPack().then(async (pack) => {
      if (!pack || !alive) return;
      const person = look ? vosLook(suit, { [VOS_KEY]: look }, pack) : fallback ? { ...vosLook(suit, null, pack), hairColor: "#6b4226", skin: "#d9a37c" } : vosLook(suit, null, pack);
      await ensureLook(pack, person);
      const sheet = personSheet(pack, person);
      const canvas = ref.current;
      const ctx = canvas?.getContext("2d");
      if (!alive || !sheet || !canvas || !ctx) return;
      const P = pack.atlas.personas;
      const k = pack.atlas.escala;
      const [CW, CH] = [P.celda[0] * k, P.celda[1] * k];
      const rowOf = (r: number) => P.filas.indexOf(r);
      const still = frameBox(sheet, 0, Math.max(0, rowOf(1)) * CH, CW, CH);
      if (!still) return;
      // Cada tanto, un gesto mientras escucha (asiente con las manos), en un momento distinto para cada cámara
      const quirk = 5200 + Math.round(Math.random() * 3000);
      const draw = (now: number) => {
        if (!alive) return;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const [w, h] = [canvas.clientWidth || 300, canvas.clientHeight || 150];
        if (canvas.width !== Math.round(w * dpr)) canvas.width = Math.round(w * dpr);
        if (canvas.height !== Math.round(h * dpr)) canvas.height = Math.round(h * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        const t = now - start;
        const sinceTalk = now - talkAt.current;
        // Qué hace: saluda al conectarse, habla después de un mensaje suyo, y si no escucha (con algún gesto)
        let row = 1;
        let speed = 520;
        if (t < 2600 && rowOf(6) >= 0) [row, speed] = [6, 260];
        else if (talkAt.current && sinceTalk < 3400 && rowOf(13) >= 0) [row, speed] = [13, 300];
        else if (t % quirk < 1300 && rowOf(13) >= 0) [row, speed] = [13, 420];
        const col = Math.floor(t / speed) % 4;
        const sy = Math.max(0, rowOf(row)) * CH;
        const sx = col * CW;
        // Encuadre fijo (el de la persona quieta): así los gestos se ven moverse dentro de la cámara
        const s = (h * zoom) / still.h;
        const ox = w / 2 - (still.x + still.w / 2) * s;
        const oy = h * 0.09 - still.y * s + Math.sin(t / 900) * 0.6;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(sheet, sx, sy, CW, CH, ox, oy, CW * s, CH * s);
        // Los auriculares, sobre la cabeza: la vincha, las dos orejeras y el micrófono hacia la boca. (La cabeza es la de
        // la persona quieta: al saludar, la mano levantada queda arriba de todo y no es la cabeza)
        const b = still;
        const hx = ox + b.head.x * s;
        const hy = oy + b.head.y * s;
        const hw = b.head.w * s;
        const hh = b.head.h * s;
        ctx.lineCap = "round";
        ctx.strokeStyle = "#1f2633";
        ctx.lineWidth = Math.max(2, hw * 0.09);
        ctx.beginPath();
        ctx.ellipse(hx + hw / 2, hy + hh * 0.62, hw * 0.56, hh * 0.62, 0, Math.PI * 1.03, Math.PI * 1.97);
        ctx.stroke();
        for (const side of [-1, 1]) {
          const ex = hx + hw / 2 + side * hw * 0.53;
          const ey = hy + hh * 0.66;
          ctx.fillStyle = "#2b3445";
          ctx.beginPath();
          ctx.ellipse(ex, ey, hw * 0.13, hh * 0.2, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = `rgb(${suit === null ? "47, 111, 237" : hueRgb(suit)})`;
          ctx.beginPath();
          ctx.ellipse(ex, ey, hw * 0.06, hh * 0.1, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        // (el micrófono: sale de la orejera izquierda y va hacia la boca)
        const mx = hx + hw / 2 - hw * 0.53;
        const my = hy + hh * 0.75;
        ctx.strokeStyle = "#2b3445";
        ctx.lineWidth = Math.max(1.2, hw * 0.05);
        ctx.beginPath();
        ctx.moveTo(mx, my);
        ctx.quadraticCurveTo(mx + hw * 0.05, hy + hh * 1.25, hx + hw * 0.36, hy + hh * 1.22);
        ctx.stroke();
        ctx.fillStyle = "#1f2633";
        ctx.beginPath();
        ctx.arc(hx + hw * 0.38, hy + hh * 1.21, Math.max(1.4, hw * 0.06), 0, Math.PI * 2);
        ctx.fill();
        raf = requestAnimationFrame(draw);
      };
      raf = requestAnimationFrame(draw);
    });
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, [suit, key, zoom, fallback]); // eslint-disable-line react-hooks/exhaustive-deps

  return <canvas ref={ref} className={className} aria-label={label} role="img" />;
}
