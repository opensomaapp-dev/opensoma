"use client";

import { useCallback, useState } from "react";
import { tr } from "@/i18n/text";

/** El cian de los hologramas (`HOLO.line` de `holo.tsx`; acá suelto para no importarse en círculo). */
const LINE = "rgba(110, 160, 255, 0.55)";

/*
 * Mover y agrandar las ventanas de la Oficina (la consola, los chats, las terminales de los robots y las ventanas
 * holográficas): se arrastran desde su franja de arriba (lo que no es un botón ni un campo) y se agrandan o achican
 * desde la esquina de abajo a la derecha. Con doble clic en la franja de arriba vuelven a su lugar y su tamaño de
 * siempre.
 *
 * Lo que elegiste queda guardado en este navegador (localStorage, una entrada por ventana): la próxima vez se abre
 * igual. Si la pantalla después es más chica, la ventana se acomoda para entrar (los límites van en el CSS, con
 * `clamp`/`min`, así no hace falta medir nada al dibujar).
 */

export type Rect = { x: number; y: number; w: number; h: number };

/** Cuánto de arriba de la ventana sirve para arrastrarla. */
const BAND = 44;
const PREFIX = "opensoma.oficina.ventana.";

/** Lo que se puede tocar dentro de una ventana: ahí no empieza un arrastre. */
const INTERACTIVE = "button, a, input, textarea, select, label, [role=tab], [role=button], [contenteditable=true], [data-no-drag]";

export function loadRect(id: string): Rect | null {
  try {
    const raw = window.localStorage.getItem(PREFIX + id);
    if (!raw) return null;
    const r = JSON.parse(raw) as Partial<Rect>;
    return [r.x, r.y, r.w, r.h].every((n) => typeof n === "number" && Number.isFinite(n)) ? (r as Rect) : null;
  } catch {
    return null;
  }
}

export function saveRect(id: string, r: Rect | null) {
  try {
    if (r) window.localStorage.setItem(PREFIX + id, JSON.stringify({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) }));
    else window.localStorage.removeItem(PREFIX + id);
  } catch {
    // Sin almacenamiento (modo privado): vale solo mientras está abierta
  }
}

/** ¿El toque empezó en la franja de arriba, fuera de un botón? (ahí se arrastra la ventana) */
export function onGrip(e: React.PointerEvent | React.MouseEvent, frame: HTMLElement): boolean {
  if (e.button !== 0) return false;
  const t = e.target as HTMLElement;
  if (t.closest(INTERACTIVE)) return false;
  return e.clientY - frame.getBoundingClientRect().top <= BAND;
}

/**
 * Sigue al puntero desde que se aprieta hasta que se suelta: mueve (`move`) o agranda (`size`) el rectángulo `from`,
 * sin salirse de `bounds` (el ancho y el alto de donde vive la ventana) ni achicarse menos que `min`.
 */
export function track(e: React.PointerEvent, kind: "move" | "size", from: Rect, bounds: { w: number; h: number }, min: [number, number], onChange: (r: Rect) => void, onEnd?: (r: Rect) => void) {
  e.preventDefault();
  e.stopPropagation();
  const sx = e.clientX;
  const sy = e.clientY;
  let last = from;
  const move = (ev: PointerEvent) => {
    const dx = ev.clientX - sx;
    const dy = ev.clientY - sy;
    if (kind === "move") {
      last = { ...from, x: Math.max(0, Math.min(bounds.w - from.w, from.x + dx)), y: Math.max(0, Math.min(bounds.h - from.h, from.y + dy)) };
    } else {
      last = { ...from, w: Math.max(min[0], Math.min(bounds.w - from.x, from.w + dx)), h: Math.max(min[1], Math.min(bounds.h - from.y, from.h + dy)) };
    }
    onChange(last);
  };
  const up = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", up);
    document.body.style.removeProperty("user-select");
    document.body.style.removeProperty("cursor");
    onEnd?.(last);
  };
  // Mientras arrastra no se selecciona texto y el cursor no parpadea al pasar por otras cosas
  document.body.style.userSelect = "none";
  document.body.style.cursor = kind === "move" ? "grabbing" : "nwse-resize";
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", up);
}

/** El rectángulo de un elemento, relativo a su contenedor (su `offsetParent`, o la pantalla si es `fixed`). */
export function rectOf(el: HTMLElement): { rect: Rect; bounds: { w: number; h: number } } {
  const b = el.getBoundingClientRect();
  const parent = getComputedStyle(el).position === "fixed" ? null : (el.offsetParent as HTMLElement | null);
  const p = parent ? parent.getBoundingClientRect() : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
  return { rect: { x: b.left - p.left, y: b.top - p.top, w: b.width, h: b.height }, bounds: { w: p.width, h: p.height } };
}

/**
 * El lugar y el tamaño de una ventana que se puede mover: `null` mientras está donde va siempre. `bind` va en la
 * ventana (empieza el arrastre desde la franja de arriba y vuelve a lo de siempre con doble clic) y `resize` en la
 * esquina (`<Esquina>`). `style` la ubica (dentro de su contenedor; con `fixed`, en la pantalla).
 */
export function useVentana(id: string, min: [number, number] = [260, 160]) {
  const [rect, setRect] = useState<Rect | null>(() => (typeof window === "undefined" ? null : loadRect(id)));
  const start = useCallback(
    (e: React.PointerEvent, kind: "move" | "size", el: HTMLElement) => {
      const { rect: now, bounds } = rectOf(el);
      track(e, kind, now, bounds, min, setRect, (r) => saveRect(id, r));
    },
    [id, min],
  );
  const reset = useCallback(() => {
    setRect(null);
    saveRect(id, null);
  }, [id]);
  const bind = {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (onGrip(e, e.currentTarget)) start(e, "move", e.currentTarget);
    },
    onDoubleClick: (e: React.MouseEvent<HTMLElement>) => {
      if (rect && onGrip(e, e.currentTarget)) reset();
    },
  };
  const resize = (e: React.PointerEvent<HTMLElement>) => {
    const el = e.currentTarget.closest<HTMLElement>("[data-ventana]");
    if (el) start(e, "size", el);
  };
  return { rect, bind, resize, reset, style: rect ? placed(rect) : undefined };
}

/** El estilo de una ventana ubicada a mano: no se sale de su contenedor aunque este se achique. */
export function placed(r: Rect): React.CSSProperties {
  return {
    left: `clamp(0px, ${r.x}px, calc(100% - min(${r.w}px, 100%)))`,
    top: `clamp(0px, ${r.y}px, calc(100% - min(${r.h}px, 100%)))`,
    right: "auto",
    bottom: "auto",
    width: `min(${r.w}px, 100%)`,
    height: `min(${r.h}px, 100%)`,
    maxWidth: "none",
    maxHeight: "none",
  };
}

/** La esquina para agrandar o achicar (abajo a la derecha): tres rayitas en diagonal, como en una ventana. */
export function Esquina({ onPointerDown, label = tr("Agrandar o achicar") }: { onPointerDown: (e: React.PointerEvent<HTMLElement>) => void; label?: string }) {
  return (
    <span
      data-no-drag
      onPointerDown={onPointerDown}
      title={tr("{label} (arrastrá)", { label })}
      aria-hidden
      className="absolute right-0 bottom-0 z-30 size-4 cursor-nwse-resize touch-none opacity-60 hover:opacity-100"
    >
      <svg viewBox="0 0 16 16" className="size-full">
        <path d="M15 6 6 15M15 10 10 15M15 14 14 15" stroke={LINE} strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    </span>
  );
}

/**
 * La marca de arriba al medio que dice «de acá se agarra»: una rayita. Agarrarla mueve la ventana (como toda la franja
 * de arriba fuera de los botones); con doble clic vuelve a su lugar.
 */
export function Agarre() {
  return (
    <span
      title={tr("Arrastrá para mover · doble clic: volver a su lugar")}
      aria-hidden
      className="absolute top-0 left-1/2 z-30 flex h-3 w-14 -translate-x-1/2 cursor-grab touch-none items-center justify-center opacity-60 hover:opacity-100"
    >
      <span className="h-[3px] w-9 rounded-full" style={{ background: LINE }} />
    </span>
  );
}
