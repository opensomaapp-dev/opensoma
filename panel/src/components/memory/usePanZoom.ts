"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type Box = { x: number; y: number; w: number; h: number };

type Drag = { x: number; y: number; vx: number; vy: number; moved: boolean; item?: (dx: number, dy: number) => void; tap?: () => void };

/**
 * Acercar con la rueda (hacia donde está el mouse), moverse arrastrando el fondo y arrastrar elementos del dibujo,
 * para un SVG con viewBox `box`. `wasDrag()` dice si el último clic fue en realidad un arrastre (para no seleccionar
 * al soltar).
 */
export function usePanZoom(box: Box) {
  // Ref con callback: el SVG puede aparecer después (cuando terminan de llegar los datos) y la rueda se engancha
  // recién ahí. Con un ref común el efecto corría una sola vez, sin SVG, y la rueda no hacía nada.
  const [el, setEl] = useState<SVGSVGElement | null>(null);
  const svgRef = useCallback((node: SVGSVGElement | null) => setEl(node), []);
  const [view, setView] = useState({ k: 1, x: 0, y: 0 });
  const [grabbing, setGrabbing] = useState(false);
  const drag = useRef<Drag | null>(null);
  const moved = useRef(false);
  // Para los manejadores (pantalla → coordenadas del dibujo); se actualizan fuera del render
  const boxRef = useRef(box);
  const viewRef = useRef(view);
  useEffect(() => {
    boxRef.current = box;
    viewRef.current = view;
  }, [box, view]);

  /** Cuántas unidades del dibujo es un píxel de la pantalla (sin el acercamiento). */
  const unit = useCallback(() => {
    const r = el?.getBoundingClientRect();
    if (!r?.width || !r.height) return 1;
    const b = boxRef.current;
    return Math.max(b.w / r.width, b.h / r.height);
  }, [el]);

  const toWorld = useCallback(
    (cx: number, cy: number) => {
      const r = el?.getBoundingClientRect();
      if (!r) return { x: 0, y: 0 };
      const s = unit();
      return { x: (cx - r.left - r.width / 2) * s, y: (cy - r.top - r.height / 2) * s };
    },
    [el, unit],
  );

  const zoomAt = useCallback((factor: number, p = { x: 0, y: 0 }) => {
    setView((v) => {
      const k = Math.min(6, Math.max(0.3, v.k * factor));
      return { k, x: p.x - ((p.x - v.x) * k) / v.k, y: p.y - ((p.y - v.y) * k) / v.k };
    });
  }, []);

  // La rueda acerca el dibujo y no mueve la página: con onWheel de React no se puede (el evento es pasivo)
  useEffect(() => {
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      // Proporcional al giro (el trackpad manda pasos chicos), con tope por evento: algunos mouse mandan saltos enormes
      zoomAt(Math.min(1.25, Math.max(0.8, Math.exp(-e.deltaY * 0.0015))), toWorld(e.clientX, e.clientY));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [el, zoomAt, toWorld]);

  // Seguir el puntero aunque salga del dibujo (si el navegador no lo deja, se sigue igual mientras esté adentro)
  const capture = (id: number) => {
    try {
      el?.setPointerCapture(id);
    } catch {
      /* puntero ya liberado */
    }
  };

  const stop = () => {
    const d = drag.current;
    drag.current = null;
    setGrabbing(false);
    // Tocar sin arrastrar un elemento = elegirlo (con el puntero capturado, el clic no le llega al elemento)
    if (d?.tap && !d.moved) d.tap();
  };

  return {
    svgRef,
    view,
    grabbing,
    reset: () => setView({ k: 1, x: 0, y: 0 }),
    zoomIn: () => zoomAt(1.25),
    zoomOut: () => zoomAt(1 / 1.25),
    wasDrag: () => moved.current,
    /** El grupo que se mueve y acerca: va alrededor del centro del viewBox */
    transform: `translate(${view.x} ${view.y}) scale(${view.k})`,
    /**
     * Empezar a arrastrar un elemento (un nodo, un bloque): `move` recibe cuánto se movió el mouse desde que empezó,
     * en unidades del dibujo (ya sin el acercamiento). `tap`: si se soltó sin moverlo (un clic).
     */
    dragItem: (e: React.PointerEvent, move: (dx: number, dy: number) => void, tap?: () => void) => {
      e.stopPropagation();
      drag.current = { x: e.clientX, y: e.clientY, vx: 0, vy: 0, moved: false, item: move, tap };
      moved.current = false;
      capture(e.pointerId);
      setGrabbing(true);
    },
    handlers: {
      onPointerDown: (e: React.PointerEvent) => {
        drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
        moved.current = false;
        capture(e.pointerId);
        setGrabbing(true);
      },
      onPointerMove: (e: React.PointerEvent) => {
        const d = drag.current;
        if (!d) return;
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 3) d.moved = moved.current = true;
        if (!d.moved) return;
        const s = unit();
        const dx = (e.clientX - d.x) * s;
        const dy = (e.clientY - d.y) * s;
        if (d.item) d.item(dx / viewRef.current.k, dy / viewRef.current.k);
        else setView((v) => ({ ...v, x: d.vx + dx, y: d.vy + dy }));
      },
      onPointerUp: stop,
      onPointerCancel: stop,
      onLostPointerCapture: stop,
    },
  };
}
