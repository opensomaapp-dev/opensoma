"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { History, Play, Rocket } from "lucide-react";
import { getTeam } from "@/lib/api/team";
import { NewRunForm } from "@/components/runs/NewRunForm";
import { createWorld } from "@/lib/office/engine";
import { OfficeCanvas } from "./OfficeCanvas";
import { HOLO, HoloFrame } from "./holo";
import { tr } from "@/i18n/text";

/**
 * FA · La pantalla de «Nueva sesión» de la Oficina: cuando no hay ninguna sesión en marcha, antes del juego. Es el
 * mismo formulario de Sesiones (`NewRunForm`), holográfico; atrás, apagada, la oficina con tu equipo descansando en sus
 * bases. Al lanzarla, se entra al juego (la pantalla pasa a esa sesión, en vivo).
 */
export function NuevaSesion({ onStarted, onPrevious, onDemo }: { onStarted: (id: string) => void; onPrevious: (() => void) | null; onDemo: () => void }) {
  const team = useQuery({ queryKey: ["team"], queryFn: getTeam, staleTime: 30_000 });
  // Los roles del equipo por defecto (en el orden del flujo, como en la sesión), con su herramienta
  const yaml = team.data?.team?.roles ?? {};
  const order = team.data?.order?.length ? team.data.order : Object.keys(yaml);
  const roles = order.filter((id) => yaml[id]).map((id) => ({ id, tool: String((yaml[id] as { tool?: string }).tool ?? "") || null }));
  const key = roles.map((r) => `${r.id}:${r.tool}`).join("|");
  // La oficina en reposo: cada robot del equipo en su base de carga
  const world = useMemo(() => {
    const w = createWorld({ id: "reposo", order: tr("Nueva sesión"), status: "reposo", roles: roles.map((r) => ({ id: r.id, tool: r.tool })), tasks: {} });
    w.actors.forEach((a, i) => {
      const c = w.room.chargers[i % w.room.chargers.length];
      if (c) Object.assign(a, c);
      a.idleSince = Number.POSITIVE_INFINITY;
    });
    w.entrance = -1e9;
    return w;
    // `key` resume el equipo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return (
    <div className="absolute inset-0">
      {/* Atrás: la oficina apagada, con el equipo descansando */}
      <div className="absolute inset-0 opacity-45 blur-[2px]" aria-hidden>
        <OfficeCanvas world={world} fill label={tr("Tu equipo descansando")} />
      </div>
      <div className="absolute inset-0 overflow-y-auto p-4 sm:p-8" style={{ background: "radial-gradient(circle at 50% 40%, rgba(255, 255, 255,0.35), rgba(255, 255, 255,0.85))" }}>
        <HoloFrame className="oficina-dia mx-auto max-w-3xl">
          <header className="flex items-center gap-2 px-6 pt-5 pb-3" style={{ borderBottom: `1px solid ${HOLO.soft}` }}>
            <Rocket size={18} aria-hidden />
            <div>
              <h2 className="oficina-holo-glow text-[18px] font-semibold" style={{ color: HOLO.text }}>
                {tr("Nueva sesión")}
              </h2>
              <p className="text-meta" style={{ color: HOLO.muted }}>
                {tr("No hay ninguna sesión en marcha. Dale una orden al equipo y entrás a la oficina a verlo trabajar.")}
              </p>
            </div>
          </header>
          <div className="relative z-20 p-4 sm:p-6">
            <NewRunForm onStarted={onStarted} className="border-[rgba(47, 111, 237,0.25)] bg-[rgba(255, 255, 255,0.6)]" />
            <div className="mt-4 flex flex-wrap items-center gap-2 text-meta">
              {onPrevious && (
                <button type="button" onClick={onPrevious} className="inline-flex items-center gap-1.5 rounded px-3 py-1.5 hover:bg-[rgba(47, 111, 237,0.12)]" style={{ border: `1px solid ${HOLO.soft}`, color: HOLO.text }}>
                  <History size={13} aria-hidden /> {tr("Ver una sesión anterior")}
                </button>
              )}
              <button type="button" onClick={onDemo} className="inline-flex items-center gap-1.5 rounded px-3 py-1.5 hover:bg-[rgba(47, 111, 237,0.12)]" style={{ border: `1px solid ${HOLO.soft}`, color: HOLO.text }}>
                <Play size={13} aria-hidden /> {tr("Ver la demo")}
              </button>
            </div>
          </div>
        </HoloFrame>
      </div>
    </div>
  );
}
