"use client";

import { Dialog, DialogContent } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { Agarre, Esquina, useVentana } from "./window";

/*
 * Las ventanas holográficas de la Oficina (el pizarrón, la ficha de cada agente, la observabilidad, el chat, el diario y la ficha de un frente del edificio): vidrio negro con brillo
 * cian, líneas de barrido y una franja de luz que lo recorre; se enciende desde una línea y titila apenas.
 *
 * Son parte de la escena (como el dibujo), no de la interfaz del panel: por eso tienen su propia paleta y van siempre
 * oscuras (clase `dark`: lo de adentro usa los colores del modo oscuro aunque el panel esté en claro). Con «reducir
 * movimiento» del sistema, aparecen sin animar.
 */

// (cada color sale de una variable, con el cian de siempre si nadie la pone: así una ventana puede ir en otro tono —
// el vidrio de medianoche de la ficha, `NIGHT`— sin tocar lo que tiene adentro)
export const HOLO = {
  line: "var(--holo-line, rgba(62, 230, 240, 0.55))",
  soft: "var(--holo-soft, rgba(62, 230, 240, 0.16))",
  text: "var(--holo-text, #d8fbff)",
  muted: "var(--holo-muted, rgba(190, 240, 250, 0.65))",
};

/** Una caja dentro del holograma (borde y fondo tenues). */
export const HOLO_BOX = { border: `1px solid ${HOLO.soft}`, background: "var(--holo-box, rgba(62,230,240,0.04))" };

/**
 * Los colores del holograma en **medianoche** (`tone="noche"`): un vidrio azul muy oscuro, casi opaco, con las letras
 * blancas y el azul de la oficina como acento. Es el de la ficha del agente: sobre la oficina de día, lo oscuro da el
 * contraste (un vidrio claro lavaba los textos y las cartas). `--carta-fondo`: el fondo de las cartas.
 */
export const NIGHT = {
  "--carta-fondo": "#0b1124",
  "--holo-line": "rgba(122, 162, 255, 0.55)",
  "--holo-soft": "rgba(140, 168, 255, 0.2)",
  "--holo-text": "#f5f8ff",
  "--holo-muted": "rgba(178, 192, 226, 0.92)",
  "--holo-box": "rgba(120, 150, 255, 0.07)",
} as React.CSSProperties;

const CSS = `
@keyframes oficina-holo-in { 0% { transform: scaleY(0.02) scaleX(0.6); opacity: 0; filter: brightness(2.5); }
  40% { transform: scaleY(0.02) scaleX(1); opacity: 1; } 70% { transform: scaleY(1.02); opacity: .8; }
  85% { opacity: 1; } 92% { opacity: .85; } 100% { transform: none; opacity: 1; filter: none; } }
@keyframes oficina-holo-sweep { from { transform: translateY(-100%); } to { transform: translateY(1200%); } }
@keyframes oficina-holo-flicker { 0%, 47%, 50%, 100% { opacity: 1; } 48% { opacity: .9; } }
@keyframes oficina-holo-item { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
@keyframes oficina-holo-float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-6px); } }
.oficina-holo { animation: oficina-holo-in .5s cubic-bezier(.2,.8,.2,1) both, oficina-holo-flicker 6s 1s infinite; }
.oficina-holo-sweep { animation: oficina-holo-sweep 5s linear infinite; }
.oficina-holo-item { animation: oficina-holo-item .3s ease-out both; }
.oficina-holo-float { animation: oficina-holo-float 3s ease-in-out infinite; }
.oficina-holo-glow { text-shadow: 0 0 8px rgba(62,230,240,.7), 0 0 18px rgba(62,230,240,.3); }
.oficina-holo-scroll { scrollbar-color: rgba(62,230,240,.45) transparent; scrollbar-width: thin; }
@media (prefers-reduced-motion: reduce) { .oficina-holo, .oficina-holo-sweep, .oficina-holo-item, .oficina-holo-float { animation: none; } }
`;

/**
 * El marco del holograma: vidrio negro con borde y brillo cian, líneas de barrido y una franja de luz que baja. Lo
 * usan las ventanas (`HoloDialog`) y el chat del costado.
 */
export function HoloFrame({
  className,
  children,
  glass = false,
  tone = "cian",
}: {
  className?: string;
  children: React.ReactNode;
  /** Más transparente: deja ver la oficina detrás (la terminal de un robot). */
  glass?: boolean;
  /** El de siempre (vidrio negro y cian) o medianoche: azul muy oscuro con acento azul (la ficha del agente). */
  tone?: "cian" | "noche";
}) {
  if (tone === "noche")
    return (
      <div
        className={cn("oficina-holo relative flex flex-col overflow-hidden rounded-2xl", className)}
        style={{
          ...NIGHT,
          color: "#f5f8ff",
          border: "1px solid rgba(132, 168, 255, 0.5)",
          background: "linear-gradient(160deg, rgba(17, 24, 52, 0.95), rgba(9, 13, 30, 0.97) 52%, rgba(22, 20, 58, 0.95))",
          boxShadow: "0 30px 90px rgba(8, 14, 40, 0.6), 0 0 0 1px rgba(8, 12, 28, 0.6), 0 0 42px rgba(74, 124, 255, 0.28), inset 0 1px 0 rgba(190, 210, 255, 0.22)",
          backdropFilter: "blur(18px) saturate(1.3)",
        }}
      >
        <style>{CSS}</style>
        {/* La luz de arriba: un resplandor azul que cae desde el borde, y un toque violeta en la esquina de abajo */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 z-10"
          style={{ background: "radial-gradient(90% 55% at 22% 0%, rgba(86, 132, 255, 0.24), transparent 62%), radial-gradient(60% 45% at 100% 100%, rgba(150, 96, 255, 0.14), transparent 70%)" }}
        />
        {/* El filo de luz del borde de arriba */}
        <div aria-hidden className="pointer-events-none absolute inset-x-10 top-0 z-10 h-px" style={{ background: "linear-gradient(90deg, transparent, rgba(170, 200, 255, 0.95), transparent)" }} />
        <div aria-hidden className="oficina-holo-sweep pointer-events-none absolute inset-x-0 top-0 z-10 h-20" style={{ background: "linear-gradient(180deg, transparent, rgba(130, 165, 255, 0.05), transparent)" }} />
        {children}
      </div>
    );
  return (
    <div
      className={cn("oficina-holo relative flex flex-col overflow-hidden rounded-xl", className)}
      style={{
        color: HOLO.text,
        border: `1px solid ${HOLO.line}`,
        background: glass
          ? "linear-gradient(160deg, rgba(6, 14, 20, 0.62), rgba(2, 5, 10, 0.66) 55%, rgba(10, 6, 18, 0.62))"
          : "linear-gradient(160deg, rgba(6, 14, 20, 0.94), rgba(2, 5, 10, 0.96) 55%, rgba(10, 6, 18, 0.94))",
        boxShadow: "0 0 28px rgba(62,230,240,.3), 0 0 80px rgba(62,230,240,.1), inset 0 0 50px rgba(62,230,240,.07)",
        backdropFilter: glass ? "blur(2px)" : "blur(8px)",
        textShadow: glass ? "0 1px 2px rgba(0,0,0,.9)" : undefined,
      }}
    >
      <style>{CSS}</style>
      {/* Líneas de barrido y una franja de luz que baja */}
      <div aria-hidden className="pointer-events-none absolute inset-0 z-10" style={{ background: "repeating-linear-gradient(0deg, rgba(62,230,240,0.045) 0 1px, transparent 1px 3px)" }} />
      <div aria-hidden className="oficina-holo-sweep pointer-events-none absolute inset-x-0 top-0 z-10 h-20" style={{ background: "linear-gradient(180deg, transparent, rgba(62,230,240,0.07), transparent)" }} />
      {children}
    </div>
  );
}

/**
 * Una ventana holográfica: el `Dialog` del panel con el marco del holograma. Se puede mover (arrastrando desde arriba)
 * y agrandar o achicar (desde la esquina); `id` es con qué nombre se recuerda dónde la dejaste (`window.tsx`).
 */
export function HoloDialog({
  id,
  open,
  onOpenChange,
  onOpenChangeComplete,
  width = "w-[min(1200px,calc(100vw-2rem))]",
  tone = "cian",
  children,
}: {
  id: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenChangeComplete?: (open: boolean) => void;
  /** Ancho de la ventana (clase de Tailwind). */
  width?: string;
  /** El marco de siempre (vidrio negro y cian) o el de medianoche. */
  tone?: "cian" | "noche";
  children: React.ReactNode;
}) {
  const v = useVentana(id, [360, 240]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange} onOpenChangeComplete={onOpenChangeComplete}>
      <DialogContent
        data-ventana
        {...v.bind}
        // Ubicada a mano: sin el centrado de siempre (el `translate` del diálogo)
        style={v.style ? { ...v.style, translate: "none" } : undefined}
        className={cn(
          "dark max-h-[90vh] max-w-none gap-0 overflow-hidden bg-transparent p-0 ring-0 sm:max-w-none [&>[data-slot=dialog-close]]:z-20 [&>[data-slot=dialog-close]]:text-[#d8fbff]",
          width,
        )}
      >
        <HoloFrame tone={tone} className={v.rect ? "h-full" : "max-h-[90vh]"}>
          {children}
        </HoloFrame>
        <Agarre />
        <Esquina onPointerDown={v.resize} />
      </DialogContent>
    </Dialog>
  );
}
