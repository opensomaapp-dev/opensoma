import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n/text";

/**
 * Lo que se muestra mientras una tarjeta o una pantalla carga sus datos: un ícono girando y qué está haciendo. Cada
 * tarjeta carga por su cuenta, así que el resto de la pantalla se puede usar mientras tanto.
 */
export function Loading({ label = tr("Cargando…"), className }: { label?: string; className?: string }) {
  // text-ui y text-meta son tamaños propios: tailwind-merge no sabe que se pisan
  const size = className?.includes("text-meta") ? "" : "text-ui";
  return (
    <p role="status" className={cn("flex items-center gap-1.5 text-ink-muted", size, className)}>
      <Loader2 size={14} className="shrink-0 animate-spin" aria-hidden />
      {label}
    </p>
  );
}
