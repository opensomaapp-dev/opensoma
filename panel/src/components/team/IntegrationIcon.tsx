/* eslint-disable @next/next/no-img-element -- íconos SVG chicos y fijos: next/image no aporta nada */
import { Plug } from "lucide-react";
import { cn } from "@/lib/utils";
import { INTEGRATION_ICON_IDS } from "./integration-icons";

/**
 * Ícono de una integración (public/integrations/<id>.svg, generados por assets/integrations/generate.mjs).
 * Las que no tienen (personalizadas) muestran un enchufe genérico.
 */
export function IntegrationIcon({ name, size = 20, className }: { name: string; size?: number; className?: string }) {
  if (!INTEGRATION_ICON_IDS.has(name)) {
    return (
      <span
        className={cn("inline-flex shrink-0 items-center justify-center rounded-[22%] border border-line-strong bg-surface-sunk text-accent", className)}
        style={{ width: size, height: size }}
        aria-hidden
      >
        <Plug size={Math.round(size * 0.55)} />
      </span>
    );
  }
  return <img alt="" aria-hidden draggable={false} width={size} height={size} src={`/integrations/${name}.svg`} className={cn("shrink-0", className)} />;
}
