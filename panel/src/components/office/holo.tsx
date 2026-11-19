"use client";

import { Dialog, DialogContent } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { Agarre, Esquina, useVentana } from "./window";

/*
 * Las ventanas holográficas de la Oficina (el pizarrón, la ficha de cada agente, la observabilidad, el chat, el diario
 * y la ficha de un frente del edificio): **vidrio de medianoche** —un azul muy oscuro, casi opaco, con las letras
 * blancas, un resplandor azul que cae desde arriba y el azul de la oficina como acento—; se enciende desde una línea y
 * titila apenas. Es oscuro a propósito: sobre la oficina de día, lo oscuro da el contraste.
 *
 * Son parte de la escena (como el dibujo), no de la interfaz del panel: por eso tienen su propia paleta y van siempre
 * oscuras (clase `dark`: lo de adentro usa los colores del modo oscuro aunque el panel esté en claro). Con «reducir
 * movimiento» del sistema, aparecen sin animar.
 */

// (cada color sale de una variable, con el de siempre si nadie la pone: así una ventana puede cambiar un tono —las
// letras blancas de la consola de un agente— sin tocar lo que tiene adentro)
export const HOLO = {
  line: "var(--holo-line, rgba(122, 162, 255, 0.55))",
  soft: "var(--holo-soft, rgba(140, 168, 255, 0.2))",
  text: "var(--holo-text, #f5f8ff)",
  muted: "var(--holo-muted, rgba(178, 192, 226, 0.92))",
};

/** Una caja dentro del holograma (borde y fondo tenues). */
export const HOLO_BOX = { border: `1px solid ${HOLO.soft}`, background: "var(--holo-box, rgba(120, 150, 255, 0.07))" };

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
.oficina-holo-glow { text-shadow: 0 0 8px rgba(110,160,255,.7), 0 0 18px rgba(110,160,255,.3); }
.oficina-holo-scroll { scrollbar-color: rgba(110,160,255,.45) transparent; scrollbar-width: thin; }
@media (prefers-reduced-motion: reduce) { .oficina-holo, .oficina-holo-sweep, .oficina-holo-item, .oficina-holo-float { animation: none; } }
`;

/**
 * El marco del holograma: vidrio de medianoche con su borde azul, el resplandor que cae desde arriba y una franja de
 * luz que baja. Lo usan las ventanas (`HoloDialog`) y el chat del costado.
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
      className={cn("oficina-holo relative flex flex-col overflow-hidden rounded-2xl", className)}
      style={{
        color: HOLO.text,
        border: "1px solid rgba(132, 168, 255, 0.5)",
        background: glass
          ? "linear-gradient(160deg, rgba(17, 24, 52, 0.7), rgba(9, 13, 30, 0.74) 52%, rgba(22, 20, 58, 0.7))"
          : "linear-gradient(160deg, rgba(17, 24, 52, 0.95), rgba(9, 13, 30, 0.97) 52%, rgba(22, 20, 58, 0.95))",
        boxShadow: "0 30px 90px rgba(8, 14, 40, 0.6), 0 0 0 1px rgba(8, 12, 28, 0.6), 0 0 42px rgba(74, 124, 255, 0.28), inset 0 1px 0 rgba(190, 210, 255, 0.22)",
        backdropFilter: glass ? "blur(3px)" : "blur(18px) saturate(1.3)",
        textShadow: glass ? "0 1px 2px rgba(0,0,0,.9)" : undefined,
      }}
    >
      <style>{CSS}</style>
      {/* La luz de arriba: un resplandor azul que cae desde el borde, y un toque más cálido en la esquina de abajo */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 z-10"
        style={{ background: "radial-gradient(90% 55% at 22% 0%, rgba(86, 132, 255, 0.24), transparent 62%), radial-gradient(60% 45% at 100% 100%, rgba(150, 96, 255, 0.14), transparent 70%)" }}
      />
      {/* El filo de luz del borde de arriba, y la franja que baja */}
      <div aria-hidden className="pointer-events-none absolute inset-x-10 top-0 z-10 h-px" style={{ background: "linear-gradient(90deg, transparent, rgba(170, 200, 255, 0.95), transparent)" }} />
      <div aria-hidden className="oficina-holo-sweep pointer-events-none absolute inset-x-0 top-0 z-10 h-20" style={{ background: "linear-gradient(180deg, transparent, rgba(130, 165, 255, 0.05), transparent)" }} />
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
          "dark max-h-[90vh] max-w-none gap-0 overflow-hidden bg-transparent p-0 ring-0 sm:max-w-none [&>[data-slot=dialog-close]]:z-20 [&>[data-slot=dialog-close]]:text-[#f5f8ff]",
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
