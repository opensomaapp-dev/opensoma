"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, Crosshair, Minus, Plus } from "lucide-react";
import { setKitchen, tick, type Hit, type OfficeWorld } from "@/lib/office/engine";
import { ASPECT, drawOffice, hitOffice } from "@/lib/office/draw";
import type { VosLook } from "@/lib/office/building";
import type { Look } from "@/lib/office/people";
import { useOfficeLight, useOfficeLooks } from "@/lib/hooks/office-style";
import { attachCam, edgeAlerts, focusOn, newCam, panBy, stepCam, zoomAt, type Cam, type CamMode, type EdgeAlert } from "@/lib/office/camera";
import { drawMinimap, minimapPoint, MINI_W } from "@/lib/office/minimap";
import { loadArt, loadLightArt, type Art } from "@/lib/office/sprites";
import type { OfficeStats } from "@/lib/office/stats";
import { HOLO } from "./holo";
import { tr } from "@/i18n/text";

/**
 * El lienzo de la oficina: anima el mundo (`tick`) y lo dibuja en cada cuadro. El mundo lo cambia `useOffice`; acá
 * solo se lee. Se frena solo cuando la pestaña no se ve (requestAnimationFrame no corre en segundo plano).
 *
 * En la pantalla Oficina (`fill`), si el equipo es grande y la sala no entra legible, manda la cámara (`camera.ts`):
 * se arrastra para moverla, la rueda acerca o aleja, las flechas también la mueven; sigue la acción sola o al robot
 * que tocaste, y arriba a la derecha hay un minimapa (tocalo para ir a ese lugar) y el botón «Seguir la acción».
 */
export function OfficeCanvas({
  world,
  selected = null,
  compact = false,
  stats = null,
  fill = false,
  onPick,
  label,
  vos,
  light: lightProp,
  looks: looksProp,
}: {
  world: OfficeWorld;
  selected?: string | null;
  compact?: boolean;
  /** Observabilidad de la sesión para las pantallas de la pared. */
  stats?: OfficeStats | null;
  /** Ocupa todo el lugar que le dan (la pantalla Oficina); si no, va a lo ancho con su proporción (la ventanita). */
  fill?: boolean;
  onPick?: (hit: Hit | null) => void;
  label: string;
  /** El Vos de la oficina que se mira, si es la de otra PC (el color de su traje y su cartel); sin decirlo, el de esta PC. */
  vos?: VosLook | null;
  /** La oficina clara: de día, con sus muebles y con personas en vez de robots. Sin decirlo, el estilo que eligió la persona. */
  light?: boolean;
  /** En la oficina clara: cómo vistió la persona a cada rol. Sin decirlo, lo guardado en el proyecto. */
  looks?: Record<string, Partial<Look> | null | undefined> | null;
}) {
  // El estilo y la ropa del equipo, si quien la muestra no dice otra cosa (la ventanita, la nueva sesión)
  const [prefLight] = useOfficeLight();
  const light = lightProp ?? prefLight;
  const saved = useOfficeLooks(light && looksProp === undefined);
  const looks = looksProp === undefined ? saved.looks : looksProp;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const miniRef = useRef<HTMLCanvasElement>(null);
  const live = useRef({ world, selected, compact, stats, vos, looks });
  const fillRef = useRef(fill);
  // La cámara de los equipos grandes (solo en la pantalla Oficina; la ventanita muestra siempre la sala entera)
  const camRef = useRef<Cam | null>(null);
  if (camRef.current == null) camRef.current = fill ? newCam() : null;
  // Lo que muestran los controles de la cámara (se actualiza solo cuando cambia)
  const [ui, setUi] = useState<{ on: boolean; mode: CamMode; who: string | null }>({ on: false, mode: "accion", who: null });
  const uiKey = useRef("");
  // Los avisos al borde (lo importante fuera de cuadro): la lista cambia poco (React); su lugar, en cada cuadro (refs)
  const [alerts, setAlerts] = useState<Pick<EdgeAlert, "key" | "text" | "tone">[]>([]);
  const alertsKey = useRef("");
  const alertEls = useRef(new Map<string, HTMLButtonElement>());
  useEffect(() => {
    live.current = { world, selected, compact, stats, vos, looks };
  }, [world, selected, compact, stats, vos, looks]);
  // La cámara se anota en el mundo que se mira (la usan el dibujo, los toques y las terminales)
  useEffect(() => {
    if (!camRef.current) return;
    attachCam(world, camRef.current);
    return () => attachCam(world, null);
  }, [world]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    // Tamaño real del lienzo según su ancho en pantalla (nítido en pantallas de alta densidad)
    const fit = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
      const h = fillRef.current ? Math.max(1, Math.round(canvas.clientHeight * dpr)) : Math.round(w * ASPECT);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };
    // El arte propio, si está (si no, se dibuja con rectángulos; mientras carga, también)
    let art: Art | null = null;
    let alive = true;
    void (light ? loadLightArt() : loadArt()).then((a) => {
      if (alive) art = a;
    });
    const ro = new ResizeObserver(fit);
    ro.observe(canvas);
    fit();
    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      const { world: w, selected: sel, compact: c, stats: st, vos: look, looks: dressed } = live.current;
      const dt = now - last;
      // La cocina es de la oficina clara: el equipo descansa ahí (en la de siempre, en sus bases de carga)
      setKitchen(w, light);
      tick(w, dt);
      last = now;
      const k = camRef.current;
      if (k) {
        // La oficina clara se puede acercar, alejar y mover siempre (no solo con un equipo grande)
        k.free = light;
        stepCam(k, w, canvas.clientWidth || 1, canvas.clientHeight || 1, dt);
        const who = k.mode === "robot" ? (w.actors.find((a) => a.key === k.key)?.role ?? null) : k.mode === "accion" ? (k.focus?.why ?? null) : null;
        const sig = `${k.on}|${k.mode}|${who}`;
        if (sig !== uiKey.current) {
          uiKey.current = sig;
          setUi({ on: k.on, mode: k.mode, who });
        }
        const mini = miniRef.current;
        if (k.on && mini) drawMinimap(mini, w, k);
        const edge = edgeAlerts(w, k);
        const asig = edge.map((x) => `${x.key}:${x.text}`).join("|");
        if (asig !== alertsKey.current) {
          alertsKey.current = asig;
          setAlerts(edge.map(({ key, text, tone }) => ({ key, text, tone })));
        }
        for (const x of edge) {
          const el = alertEls.current.get(x.key);
          if (!el) continue;
          el.style.left = `${x.x}px`;
          el.style.top = `${x.y}px`;
          el.style.setProperty("--ang", `${x.angle}rad`);
          // Que la etiqueta entre en la pantalla: contra el borde izquierdo crece a la derecha, contra el derecho a la
          // izquierda (lo mismo arriba y abajo)
          const w = k.w;
          const h = k.h;
          el.style.transform = `translate(${x.x < w * 0.3 ? 0 : x.x > w * 0.7 ? -100 : -50}%, ${x.y < h * 0.3 ? 0 : x.y > h * 0.7 ? -100 : -50}%)`;
        }
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      drawOffice(ctx, w, canvas.width, canvas.height, { selected: sel, compact: c, art, stats: st, vos: look, looks: dressed });
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    // La rueda acerca o aleja (sin mover la página): hace falta un oyente que no sea pasivo
    const wheel = (e: WheelEvent) => {
      const k = camRef.current;
      if (!k?.on) return;
      e.preventDefault();
      const r = canvas.getBoundingClientRect();
      zoomAt(k, live.current.world, Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    };
    canvas.addEventListener("wheel", wheel, { passive: false });
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener("wheel", wheel);
    };
    // (al cambiar de estilo se vuelve a armar: es otro arte)
  }, [light]);

  /** Qué hay bajo el mouse (en píxeles del lienzo, que pueden ser más que los de la pantalla). */
  const hitAt = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const c = e.currentTarget;
    const r = c.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * c.width;
    const y = ((e.clientY - r.top) / r.height) * c.height;
    return hitOffice(live.current.world, c.width, c.height, x, y);
  };

  // Arrastrar mueve la cámara; un toque sin arrastrar es un toque (abre lo que hay ahí)
  const drag = useRef<{ x: number; y: number; moved: boolean; id: number } | null>(null);
  const dragged = useRef(false);
  const camOn = () => Boolean(camRef.current?.on);

  const follow = (mode: CamMode) => {
    const k = camRef.current;
    if (!k) return;
    k.mode = mode;
    if (mode !== "robot") k.key = null;
    k.focus = null;
  };

  return (
    <>
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={label}
        tabIndex={fill ? 0 : undefined}
        className={fill ? "absolute inset-0 block h-full w-full select-none bg-panel outline-none" : "block aspect-[384/216] w-full select-none rounded-[inherit] bg-panel"}
        // La oficina clara va sobre un fondo de día (es parte de la escena, no un color de la interfaz)
        style={{ ...(ui.on ? { touchAction: "none" } : null), ...(light ? { background: "linear-gradient(#e9eff8, #d6dfec)" } : null) }}
        onPointerDown={(e) => {
          if (!camOn() || e.button !== 0) return;
          drag.current = { x: e.clientX, y: e.clientY, moved: false, id: e.pointerId };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          const k = camRef.current;
          if (!d || !k || d.id !== e.pointerId) return;
          if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return;
          if (!d.moved)
            try {
              // (Así el arrastre sigue aunque el mouse salga del lienzo)
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              /* el puntero ya no está activo */
            }
          d.moved = true;
          panBy(k, live.current.world, e.clientX - d.x, e.clientY - d.y);
          d.x = e.clientX;
          d.y = e.clientY;
          e.currentTarget.style.cursor = "grabbing";
        }}
        onPointerUp={(e) => {
          if (drag.current?.moved) dragged.current = true;
          drag.current = null;
          e.currentTarget.style.cursor = "default";
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
        onClick={(e) => {
          // (El click que llega al soltar un arrastre no es un toque)
          if (dragged.current) {
            dragged.current = false;
            return;
          }
          const hit = hitAt(e);
          // Tocar un robot: la cámara lo sigue (como al personaje de un juego de rol)
          const k = camRef.current;
          if (k?.on && hit?.kind === "actor") {
            k.mode = "robot";
            k.key = hit.key;
          }
          if (onPick) onPick(hit);
        }}
        onMouseMove={(e) => {
          if (drag.current?.moved) return;
          if (onPick) e.currentTarget.style.cursor = hitAt(e) ? "pointer" : camOn() ? "grab" : "default";
        }}
        onKeyDown={(e) => {
          const k = camRef.current;
          if (!k?.on) return;
          const step = 80;
          const move: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
          if (move[e.key]) {
            e.preventDefault();
            panBy(k, live.current.world, ...move[e.key]);
          } else if (e.key === "+" || e.key === "=") zoomAt(k, live.current.world, 1.2);
          else if (e.key === "-") zoomAt(k, live.current.world, 1 / 1.2);
        }}
      />
      {fill && ui.on && (
        // Los controles de la cámara: el minimapa (tocalo para ir ahí), seguir la acción y el zoom
        <div className="pointer-events-auto absolute top-3 right-3 z-[5] flex flex-col items-end gap-1.5">
          <canvas
            ref={miniRef}
            aria-label={tr("Minimapa de la oficina: tocá un lugar para ir ahí")}
            className="block cursor-pointer rounded-lg"
            style={{ width: MINI_W, border: `1px solid ${HOLO.line}`, boxShadow: "0 0 14px rgba(62,230,240,.25)", background: "rgba(4,10,16,0.8)" }}
            onClick={(e) => {
              const k = camRef.current;
              if (!k) return;
              const r = e.currentTarget.getBoundingClientRect();
              minimapPoint(live.current.world, k, e.clientX - r.left, e.clientY - r.top);
            }}
          />
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => follow("accion")}
              aria-pressed={ui.mode === "accion"}
              title={tr("La cámara va sola adonde pasa algo (lo que te necesita, primero)")}
              className="flex max-w-[260px] items-center gap-1.5 rounded-full px-2.5 py-1 text-meta font-semibold"
              style={{
                background: ui.mode === "accion" ? "rgba(62,230,240,0.2)" : "rgba(4,10,16,0.8)",
                border: `1px solid ${HOLO.line}`,
                color: HOLO.text,
              }}
            >
              <Crosshair size={13} className="shrink-0" aria-hidden />
              <span className="truncate">
                {ui.mode === "accion" ? tr("Siguiendo la acción{v1}", { v1: ui.who ? ` · ${ui.who}` : "" }) : ui.mode === "robot" ? tr("Siguiendo a {v1} · volver a la acción", { v1: ui.who ?? "un robot" }) : tr("Seguir la acción")}
              </span>
            </button>
            {[
              { f: 1 / 1.25, Icon: Minus, t: tr("Alejar") },
              { f: 1.25, Icon: Plus, t: tr("Acercar") },
            ].map(({ f, Icon, t }) => (
              <button
                key={t}
                type="button"
                aria-label={t}
                title={t}
                onClick={() => camRef.current && zoomAt(camRef.current, live.current.world, f)}
                className="grid size-7 place-items-center rounded-full"
                style={{ background: "rgba(4,10,16,0.8)", border: `1px solid ${HOLO.line}`, color: HOLO.text }}
              >
                <Icon size={13} aria-hidden />
              </button>
            ))}
          </div>
        </div>
      )}
      {fill &&
        ui.on &&
        alerts.map((x) => (
          // Algo importante fuera de cuadro: la flecha apunta hacia el robot; tocándola, la cámara va y lo sigue
          <button
            key={x.key}
            ref={(el) => {
              if (el) alertEls.current.set(x.key, el);
              else alertEls.current.delete(x.key);
            }}
            type="button"
            onClick={() => focusOn(live.current.world, x.key)}
            className="pointer-events-auto absolute z-[6] flex animate-pulse items-center gap-1.5 rounded-full px-2.5 py-1 text-meta font-semibold whitespace-nowrap"
            style={{
              background: "rgba(4,10,16,0.85)",
              border: `1px solid ${x.tone === "bad" ? "#ff6b6b" : "#f6c945"}`,
              color: x.tone === "bad" ? "#ffd9d9" : "#ffe9a8",
              boxShadow: `0 0 14px ${x.tone === "bad" ? "rgba(255,107,107,.4)" : "rgba(246,201,69,.4)"}`,
            }}
            title={tr("Ir a ese robot")}
          >
            {x.text}
            <ArrowRight size={14} aria-hidden style={{ transform: "rotate(var(--ang, 0rad))" }} />
          </button>
        ))}
    </>
  );
}
