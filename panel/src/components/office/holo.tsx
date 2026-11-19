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
// el vidrio violeta de la ficha en la oficina clara, `VIOLET`— sin tocar lo que tiene adentro)
export const HOLO = {
  line: "var(--holo-line, rgba(62, 230, 240, 0.55))",
  soft: "var(--holo-soft, rgba(62, 230, 240, 0.16))",
  text: "var(--holo-text, #d8fbff)",
  muted: "var(--holo-muted, rgba(190, 240, 250, 0.65))",
};

/** Una caja dentro del holograma (borde y fondo tenues). */
export const HOLO_BOX = { border: `1px solid ${HOLO.soft}`, background: "var(--holo-box, rgba(62,230,240,0.04))" };

/**
 * Los colores del holograma en **violeta** (`tone="violeta"`): vidrio lila translúcido, que deja ver la oficina detrás,
 * con las letras blancas. Es el de la ficha del agente en la oficina clara. `--carta-fondo`: el fondo de las cartas.
 */
export const VIOLET = {
  "--carta-fondo": "rgba(54, 44, 168, 0.7)",
  "--holo-line": "rgba(222, 217, 255, 0.8)",
  "--holo-soft": "rgba(222, 217, 255, 0.3)",
  "--holo-text": "#ffffff",
  "--holo-muted": "rgba(238, 235, 255, 0.8)",
  "--holo-box": "rgba(255, 255, 255, 0.1)",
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
  /** El de siempre (vidrio negro y cian) o violeta: vidrio lila translúcido, como una hoja de luz. */
  tone?: "cian" | "violeta";
}) {
  if (tone === "violeta")
    return (
      <div
        className={cn("oficina-holo relative flex flex-col overflow-hidden rounded-2xl", className)}
        style={{
          ...VIOLET,
          color: "#ffffff",
          border: "1px solid rgba(228, 224, 255, 0.75)",
          background: "linear-gradient(155deg, rgba(124, 116, 255, 0.62), rgba(98, 108, 240, 0.52) 55%, rgba(152, 124, 255, 0.58))",
          boxShadow: "0 24px 70px rgba(60, 50, 190, 0.4), 0 2px 0 rgba(255, 255, 255, 0.25) inset, 0 0 80px rgba(255, 255, 255, 0.08) inset",
          backdropFilter: "blur(14px) saturate(1.25)",
        }}
      >
        <style>{CSS}</style>
        {/* El brillo del vidrio: una franja clara en diagonal, y la luz que lo recorre */}
        <div aria-hidden className="pointer-events-none absolute inset-0 z-10" style={{ background: "linear-gradient(115deg, rgba(255,255,255,0.2), rgba(255,255,255,0) 30%, rgba(255,255,255,0) 72%, rgba(255,255,255,0.1))" }} />
        <div aria-hidden className="oficina-holo-sweep pointer-events-none absolute inset-x-0 top-0 z-10 h-20" style={{ background: "linear-gradient(180deg, transparent, rgba(255,255,255,0.08), transparent)" }} />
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
  /** El marco de siempre (vidrio negro y cian) o el violeta translúcido. */
  tone?: "cian" | "violeta";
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
