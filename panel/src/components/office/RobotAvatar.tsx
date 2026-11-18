"use client";

import { useEffect, useRef } from "react";
import type { OfficeWorld } from "@/lib/office/engine";
import { lookFor, looksOf, robotOf } from "@/lib/office/draw";
import { ensureLook, loadLightPack, lookKey, personSheet } from "@/lib/office/people";
import { useOfficeLight, useOfficeLooks } from "@/lib/hooks/office-style";
import { frameSource, loadArt, pieceFit, type Art } from "@/lib/office/sprites";
import { tr } from "@/i18n/text";

/** Lo que ocupa de verdad cada cuadro dentro de su celda (sin los bordes vacíos), medido una sola vez. */
const recortes = new Map<string, { x: number; y: number; w: number; h: number } | null>();

/**
 * Dibuja un cuadro de una hoja (un robot, o Vos) llenando el lienzo: recortado a lo que ocupa, centrado y apoyado
 * abajo. El arte es un render (no pixel art): se achica suavizado, que si no queda dentado. `false` si no está.
 */
function cuadroEntero(ctx: CanvasRenderingContext2D, art: Art | null, name: string, row: number, variant: number, w: number, h: number): boolean {
  const f = frameSource(art, name, { row, col: 0 }, variant);
  if (!f) return false;
  return encajar(ctx, f, `${name}:${row}:${variant}`, w, h);
}

/** Lo mismo, con el cuadro ya ubicado (`clave`: para medir su recorte una sola vez). */
function encajar(ctx: CanvasRenderingContext2D, f: { src: CanvasImageSource; x: number; y: number; w: number; h: number }, clave: string, w: number, h: number): boolean {
  let r = recortes.get(clave);
  if (r === undefined) {
    r = null;
    try {
      const c = document.createElement("canvas");
      c.width = f.w;
      c.height = f.h;
      const g = c.getContext("2d", { willReadFrequently: true });
      if (g) {
        g.drawImage(f.src, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
        const d = g.getImageData(0, 0, f.w, f.h).data;
        let x0 = f.w;
        let y0 = f.h;
        let x1 = -1;
        let y1 = -1;
        for (let y = 0; y < f.h; y++)
          for (let x = 0; x < f.w; x++)
            if (d[(y * f.w + x) * 4 + 3] > 40) {
              if (x < x0) x0 = x;
              if (x > x1) x1 = x;
              if (y < y0) y0 = y;
              if (y > y1) y1 = y;
            }
        if (x1 >= x0) r = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
      }
    } catch {
      /* sin poder medir: la celda entera */
    }
    recortes.set(clave, r);
  }
  const b = r ?? { x: 0, y: 0, w: f.w, h: f.h };
  const s = Math.min(w / b.w, h / b.h);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(f.src, f.x + b.x, f.y + b.y, b.w, b.h, (w - b.w * s) / 2, h - b.h * s, b.w * s, b.h * s);
  return true;
}

/**
 * El robot de un rol como imagen chica (el mismo modelo y color que en la oficina), para las fichas: el pizarrón de
 * tareas y su detalle. Sin arte, un círculo con el color del rol. `active`: está trabajando ahora (la imagen late).
 */
export function RobotAvatar({ world, role, size = 28, active = false }: { world: OfficeWorld; role: string; size?: number; active?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const color = looksOf(world, role).body;
  // En la oficina clara el agente es una persona: la misma, vestida como en la sala
  const [light] = useOfficeLight();
  const { looks } = useOfficeLooks(light);
  const dressed = light ? JSON.stringify(looks[role] ?? null) : "";
  // El modelo depende del orden del rol en el equipo: se redibuja si cambia el equipo
  const team = [...new Set(world.actors.map((a) => a.role))].join("|");

  useEffect(() => {
    let alive = true;
    void Promise.all([loadArt(), light ? loadLightPack() : null]).then(async ([art, pack]) => {
      // (las imágenes de cada persona se cargan cuando hacen falta: se esperan antes de dibujar el retrato)
      if (pack) await ensureLook(pack, lookFor(world, role, looks, pack));
      const canvas = ref.current;
      const ctx = canvas?.getContext("2d");
      if (!alive || !canvas || !ctx) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(size * dpr);
      canvas.height = Math.round(size * dpr);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (pack) {
        // Parada (fila 1, primer cuadro), entera
        const look = lookFor(world, role, looks, pack);
        const sheet = personSheet(pack, look);
        const [cw, ch] = pack.atlas.personas.celda;
        const k = pack.atlas.escala;
        if (sheet && encajar(ctx, { src: sheet, x: 0, y: 0, w: cw * k, h: ch * k }, `persona:${lookKey(look)}`, canvas.width, canvas.height)) return;
      }
      const pick = robotOf(world, art, role);
      // Flotando quieto (fila 1, primer cuadro), entero
      if (art && pick && cuadroEntero(ctx, art, pick.name, 1, pick.variant, canvas.width, canvas.height)) return;
      {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(canvas.width / 2, canvas.height / 2, canvas.width * 0.32, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    return () => {
      alive = false;
    };
    // `team` cubre el cambio de orden de los roles; `world` es el mismo objeto mientras dura la sesión
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, size, color, team, light, dressed]);

  return (
    // Solo la imagen del robot (sin círculo de fondo ni anillo); si está trabajando ahora, late
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }} title={active ? tr("{role} (trabajando ahora)", { role }) : role}>
      <canvas ref={ref} aria-label={tr("Robot de {role}", { role })} role="img" style={{ width: size, height: size }} className={active ? "animate-pulse" : undefined} />
    </span>
  );
}

/** Vos (la persona), como imagen chica: el mismo personaje que aparece junto a tu puerta en la oficina. */
export function VosAvatar({ size = 28 }: { size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let alive = true;
    void loadArt().then((art) => {
      const canvas = ref.current;
      const ctx = canvas?.getContext("2d");
      if (!alive || !canvas || !ctx) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(size * dpr);
      canvas.height = Math.round(size * dpr);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      // El Vos de la oficina (su hoja animada, quieto con la tablet); si no está, la pieza suelta
      if (cuadroEntero(ctx, art, "vos-hoja", 1, 0, canvas.width, canvas.height)) return;
      ctx.imageSmoothingEnabled = false;
      // Sin arte: un círculo dorado (el color de tu puerta)
      if (!pieceFit(ctx, art, "vos", canvas.width, canvas.height)) {
        ctx.fillStyle = "#f6c945";
        ctx.beginPath();
        ctx.arc(canvas.width / 2, canvas.height / 2, canvas.width * 0.32, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    return () => {
      alive = false;
    };
  }, [size]);
  return <canvas ref={ref} role="img" aria-label={tr("Vos")} title={tr("Vos")} style={{ width: size, height: size }} className="shrink-0" />;
}
