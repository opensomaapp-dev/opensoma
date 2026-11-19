"use client";

import { Dialog, DialogContent } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { Agarre, Esquina, useVentana } from "./window";

/*
 * Las ventanas de la Oficina (el pizarrón, la ficha de cada agente, la observabilidad, el chat, el diario, la ficha de
 * un frente del edificio): **paneles claros**, del mismo día que la escena —vidrio blanco esmerilado, letras oscuras,
 * el azul de la oficina como acento y una sombra suave—; se abren desde una línea, sin titilar.
 *
 * Son parte de la escena (como el dibujo), no de la interfaz del panel: por eso tienen su propia paleta y van siempre
 * claras (clase `oficina-dia`: lo de adentro usa los colores del modo claro aunque el panel esté en oscuro). Con
 * «reducir movimiento» del sistema, aparecen sin animar. (Se siguen llamando «holo» por lo que eran: hologramas.)
 */

// (cada color sale de una variable, con el de siempre si nadie la pone: así una parte puede cambiar un tono —las
// cartas del mazo, que son oscuras— sin tocar lo que tiene adentro)
export const HOLO = {
  line: "var(--holo-line, rgba(47, 111, 237, 0.42))",
  soft: "var(--holo-soft, rgba(47, 111, 237, 0.16))",
  text: "var(--holo-text, #1c2540)",
  muted: "var(--holo-muted, rgba(72, 88, 120, 0.92))",
};

/** Una caja dentro de la ventana (borde y fondo tenues). */
export const HOLO_BOX = { border: `1px solid ${HOLO.soft}`, background: "var(--holo-box, rgba(47, 111, 237, 0.045))" };

const CSS = `
@keyframes oficina-holo-in { 0% { transform: scaleY(0.02) scaleX(0.6); opacity: 0; filter: brightness(2.5); }
  40% { transform: scaleY(0.02) scaleX(1); opacity: 1; } 70% { transform: scaleY(1.02); opacity: .8; }
  85% { opacity: 1; } 92% { opacity: .85; } 100% { transform: none; opacity: 1; filter: none; } }
@keyframes oficina-holo-sweep { from { transform: translateY(-100%); } to { transform: translateY(1200%); } }
@keyframes oficina-holo-flicker { 0%, 47%, 50%, 100% { opacity: 1; } 48% { opacity: .9; } }
@keyframes oficina-holo-item { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
@keyframes oficina-holo-float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-6px); } }
.oficina-holo { animation: oficina-holo-in .4s cubic-bezier(.2,.8,.2,1) both; }
.oficina-holo-sweep { animation: oficina-holo-sweep 5s linear infinite; }
.oficina-holo-item { animation: oficina-holo-item .3s ease-out both; }
.oficina-holo-float { animation: oficina-holo-float 3s ease-in-out infinite; }
.oficina-holo-glow { text-shadow: none; }
.oficina-holo-scroll { scrollbar-color: rgba(47,111,237,.4) transparent; scrollbar-width: thin; }
@media (prefers-reduced-motion: reduce) { .oficina-holo, .oficina-holo-sweep, .oficina-holo-item, .oficina-holo-float { animation: none; } }
`;

/**
 * El marco de una ventana: vidrio blanco esmerilado con su borde azulado, una franja de color arriba y una sombra
 * suave. Lo usan las ventanas (`HoloDialog`) y el chat del costado.
 */
export function HoloFrame({
  className,
  children,
  glass = false,
}: {
  className?: string;
  children: React.ReactNode;
  /** Más transparente: deja ver la oficina detrás (la consola de un agente). */
  glass?: boolean;
}) {
  return (
    <div
      className={cn("oficina-holo oficina-dia relative flex flex-col overflow-hidden rounded-2xl", className)}
      style={{
        color: HOLO.text,
        // Translúcidas, como una hoja de luz: se ve la oficina detrás (más en la consola de un agente), con el borde
        // encendido en azul y su resplandor. El texto lleva un halo blanco para leerse sobre lo que haya detrás
        border: glass ? "1px solid rgba(47, 111, 237, 0.6)" : "1px solid rgba(47, 111, 237, 0.4)",
        background: glass
          ? "linear-gradient(165deg, rgba(255, 255, 255, 0.5), rgba(226, 238, 255, 0.4) 55%, rgba(236, 232, 255, 0.46))"
          : "linear-gradient(165deg, rgba(255, 255, 255, 0.84), rgba(238, 245, 255, 0.78) 60%, rgba(240, 236, 255, 0.82))",
        boxShadow: glass
          ? "0 0 26px rgba(47, 111, 237, 0.35), 0 12px 34px rgba(30, 50, 100, 0.2), inset 0 0 30px rgba(120, 170, 255, 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.9)"
          : "0 0 34px rgba(47, 111, 237, 0.22), 0 28px 70px rgba(30, 50, 100, 0.26), inset 0 0 44px rgba(120, 170, 255, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.9)",
        backdropFilter: glass ? "blur(5px) saturate(1.35)" : "blur(14px) saturate(1.3)",
        textShadow: "0 0 6px rgba(255, 255, 255, 0.95), 0 0 2px rgba(255, 255, 255, 0.9)",
      }}
    >
      <style>{CSS}</style>
      {/* Lo holográfico: líneas de barrido muy finas y una franja de luz que baja */}
      <div aria-hidden className="pointer-events-none absolute inset-0 z-10" style={{ background: "repeating-linear-gradient(0deg, rgba(47, 111, 237, 0.05) 0 1px, transparent 1px 3px)" }} />
      <div aria-hidden className="oficina-holo-sweep pointer-events-none absolute inset-x-0 top-0 z-10 h-24" style={{ background: "linear-gradient(180deg, transparent, rgba(120, 175, 255, 0.16), transparent)" }} />
      {/* La franja de color de arriba, y un velo azulado apenas marcado que baja desde ella */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 z-10 h-[3px]" style={{ background: "linear-gradient(90deg, #2f6fed, #5aa2ff 55%, #8a5cf0)" }} />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 z-0 h-28" style={{ background: "linear-gradient(180deg, rgba(47, 111, 237, 0.07), transparent)" }} />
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
  children,
}: {
  id: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenChangeComplete?: (open: boolean) => void;
  /** Ancho de la ventana (clase de Tailwind). */
  width?: string;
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
          "oficina-dia max-h-[90vh] max-w-none gap-0 overflow-hidden bg-transparent p-0 ring-0 sm:max-w-none [&>[data-slot=dialog-close]]:z-20 [&>[data-slot=dialog-close]]:text-[#1c2540]",
          width,
        )}
      >
        <HoloFrame className={v.rect ? "h-full" : "max-h-[90vh]"}>
          {children}
        </HoloFrame>
        <Agarre />
        <Esquina onPointerDown={v.resize} />
      </DialogContent>
    </Dialog>
  );
}
