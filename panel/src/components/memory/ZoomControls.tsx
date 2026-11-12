"use client";

import { useEffect, useRef, useState } from "react";
import { Expand, Maximize, Minimize, Minus, Plus } from "lucide-react";
import { tr } from "@/i18n/text";

/** Alto de los gráficos grandes: lo que queda de la ventana debajo del encabezado de la pantalla. */
export const ALTO_GRAFICO = "max(480px, calc(100dvh - 330px))";

/**
 * Clases del contenedor que pasa a pantalla completa: con la del sistema (`:fullscreen`) o, si el navegador no la
 * deja (algunas vistas embebidas), expandido sobre toda la ventana (`data-expandido`). Cada vista le suma su
 * `--alto-grafico` (la pantalla menos sus barras).
 */
export const PANTALLA_COMPLETA =
  "[&:is(:fullscreen,[data-expandido])]:rounded-none [&:is(:fullscreen,[data-expandido])]:border-0 [&[data-expandido]]:fixed [&[data-expandido]]:inset-0 [&[data-expandido]]:z-50";

/**
 * Acercar, alejar, volver a encuadrar (también deshace lo que se movió a mano) y pantalla completa. La pantalla
 * completa toma el contenedor marcado con `data-pantalla-completa` más cercano (el gráfico con su barra); el gráfico
 * se agranda solo porque ese contenedor redefine `--alto-grafico`.
 */
export function ZoomControls({ onIn, onOut, onFit }: { onIn: () => void; onOut: () => void; onFit: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  const target = () => ref.current?.closest("[data-pantalla-completa]") ?? ref.current?.parentElement ?? null;
  const expand = (on: boolean) => {
    target()?.toggleAttribute("data-expandido", on);
    setFull(on);
  };
  useEffect(() => {
    const onChange = () => setFull(!!document.fullscreenElement && !!ref.current && document.fullscreenElement.contains(ref.current));
    // Esc también cierra el expandido (la pantalla completa del sistema ya lo hace sola)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && target()?.hasAttribute("data-expandido")) expand(false);
    };
    document.addEventListener("fullscreenchange", onChange);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      document.removeEventListener("keydown", onKey);
      target()?.removeAttribute("data-expandido");
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const toggle = () => {
    if (document.fullscreenElement) return void document.exitFullscreen();
    if (target()?.hasAttribute("data-expandido")) return expand(false);
    const el = target();
    if (!el?.requestFullscreen || !document.fullscreenEnabled) return expand(true);
    el.requestFullscreen().catch(() => expand(true));
  };
  const btn = "p-1.5 text-ink-muted hover:bg-surface-hover hover:text-ink";
  return (
    <div ref={ref} className="absolute top-2 right-2 z-10 flex flex-col overflow-hidden rounded-control border border-line bg-panel/90 shadow-float">
      <button type="button" onClick={onIn} className={btn} title={tr("Acercar (o la rueda del mouse)")} aria-label={tr("Acercar")}>
        <Plus size={14} aria-hidden />
      </button>
      <button type="button" onClick={onOut} className={`${btn} border-t border-line`} title={tr("Alejar")} aria-label={tr("Alejar")}>
        <Minus size={14} aria-hidden />
      </button>
      <button type="button" onClick={onFit} className={`${btn} border-t border-line`} title={tr("Encuadrar todo y volver a acomodar")} aria-label={tr("Encuadrar")}>
        <Maximize size={13} aria-hidden />
      </button>
      <button
        type="button"
        onClick={toggle}
        className={`${btn} border-t border-line`}
        title={full ? tr("Salir de pantalla completa (Esc)") : tr("Pantalla completa")}
        aria-label={full ? tr("Salir de pantalla completa") : tr("Pantalla completa")}
      >
        {full ? <Minimize size={13} aria-hidden /> : <Expand size={13} aria-hidden />}
      </button>
    </div>
  );
}
