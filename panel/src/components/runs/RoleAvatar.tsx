import { cn } from "@/lib/utils";

/**
 * Avatar de un agente: el mismo robot para todos y un color por agente. No se deduce nada del nombre del rol: los
 * equipos son de cualquier área (software, legal, marketing…) y un ícono "de programador" o "de abogado" sería
 * adivinar. El color sale del nombre (siempre el mismo para ese agente) y, dentro de un equipo, no se repite mientras
 * alcancen los colores.
 */
export const AGENT_COLORS = 12;

/** Clases fijas (Tailwind solo genera las que ve escritas). */
const COLOR_CLASS: Record<number, string> = {
  1: "bg-agent-1-tint text-agent-1",
  2: "bg-agent-2-tint text-agent-2",
  3: "bg-agent-3-tint text-agent-3",
  4: "bg-agent-4-tint text-agent-4",
  5: "bg-agent-5-tint text-agent-5",
  6: "bg-agent-6-tint text-agent-6",
  7: "bg-agent-7-tint text-agent-7",
  8: "bg-agent-8-tint text-agent-8",
  9: "bg-agent-9-tint text-agent-9",
  10: "bg-agent-10-tint text-agent-10",
  11: "bg-agent-11-tint text-agent-11",
  12: "bg-agent-12-tint text-agent-12",
};

/** Color preferido de un agente (1…12), sacado de su nombre. */
export function agentColor(id: string): number {
  let h = 2166136261;
  for (const ch of id.toLowerCase()) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return (h % AGENT_COLORS) + 1;
}

/**
 * Colores de todos los agentes de un equipo: cada uno arranca por su color preferido y, si ya lo tiene otro, pasa al
 * siguiente libre. Se reparten en orden alfabético para que no dependa del orden en pantalla.
 */
export function agentColors(ids: string[]): Map<string, number> {
  const out = new Map<string, number>();
  const used = new Set<number>();
  for (const id of [...new Set(ids)].sort()) {
    let c = agentColor(id);
    for (let i = 0; i < AGENT_COLORS && used.has(c); i++) c = (c % AGENT_COLORS) + 1;
    used.add(c);
    out.set(id, c);
  }
  return out;
}

/** El robot de los agentes (trazo con el color del texto: el avatar le pone el de cada agente). */
function AgentBot({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <line x1="12" y1="2" x2="12" y2="5" />
      <circle cx="12" cy="2" r="1" />
      <rect x="6" y="5" width="12" height="8" rx="2" />
      <circle cx="9.5" cy="9" r="1" />
      <circle cx="14.5" cy="9" r="1" />
      <line x1="9" y1="11" x2="15" y2="11" />
      <line x1="12" y1="13" x2="12" y2="15" />
      <rect x="7" y="15" width="10" height="6" rx="1" />
      <path d="M7 17 L5 19" />
      <path d="M17 17 L19 19" />
    </svg>
  );
}

export function RoleAvatar({ roleId, color, size = 28, className }: { roleId: string; color?: number; size?: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("inline-flex shrink-0 items-center justify-center rounded-full", COLOR_CLASS[color ?? agentColor(roleId)], className)}
      style={{ width: size, height: size }}
    >
      <AgentBot size={Math.round(size * 0.68)} />
    </span>
  );
}
