"use client";

import { useState } from "react";
import { Activity, CornerDownLeft, MessagesSquare, Minus, SquareTerminal } from "lucide-react";
import { ActivityFeed } from "@/components/runs/RunLive";
import { ExchangesList, questionPairs } from "@/components/runs/ExchangesDialog";
import { useRoles, useRunStream } from "@/components/runs/use-run-stream";
import { cn } from "@/lib/utils";
import { HOLO } from "./holo";
import { Agarre, Esquina, useVentana } from "./window";
import { tr } from "@/i18n/text";

/*
 * La consola holográfica de la Oficina: un vidrio transparente arriba a la izquierda de la escena con lo mismo que la
 * pantalla de la sesión: la **actividad en vivo** (cada paso de cada agente y lo que hace), las **consultas entre
 * agentes** y las **devoluciones**. Son los mismos componentes de Sesiones (`ActivityFeed`, `ExchangesList`): solo
 * leen. Se minimiza a una pastilla.
 */

type Tab = "actividad" | "consultas" | "devoluciones";

export function Consola({ runId, open, onOpenChange }: { runId: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const { state, events } = useRunStream(runId);
  const roles = useRoles(state, events);
  const [tab, setTab] = useState<Tab>("actividad");
  const questions = questionPairs(events).length;
  const returns = events.filter((e) => e.type === "handoff").length;
  // Se mueve y se agranda (`window.tsx`); si nunca la tocaste, va arriba a la izquierda, de alto entero
  const v = useVentana("consola", [300, 200]);

  if (!open)
    return (
      <button
        type="button"
        onClick={() => onOpenChange(true)}
        className="pointer-events-auto absolute top-3 left-3 z-10 flex items-center gap-2 rounded-full px-3 py-1.5 text-meta font-semibold"
        style={{ background: "rgba(255, 255, 255,0.75)", border: `1px solid ${HOLO.line}`, color: HOLO.text, boxShadow: "0 0 14px rgba(47, 111, 237,.25)" }}
        aria-label={tr("Abrir la consola")}
      >
        <SquareTerminal size={14} aria-hidden /> {tr("Consola")}
        {questions + returns > 0 && <span className="tabular-nums" style={{ color: HOLO.muted }}>· {questions} {tr("consultas ·")} {returns} {tr("devoluciones")}</span>}
      </button>
    );

  const tabs: { id: Tab; label: string; Icon: typeof Activity; n?: number }[] = [
    { id: "actividad", label: tr("Actividad"), Icon: Activity },
    { id: "consultas", label: tr("Consultas"), Icon: MessagesSquare, n: questions },
    { id: "devoluciones", label: tr("Devoluciones"), Icon: CornerDownLeft, n: returns },
  ];

  return (
    <section
      aria-label={tr("Consola de la sesión")}
      data-ventana
      {...v.bind}
      // `dark`: lo de adentro usa los colores del modo oscuro aunque el panel esté en claro (es parte de la escena)
      className={cn("oficina-dia pointer-events-auto absolute z-10 flex flex-col overflow-hidden rounded-xl", !v.rect && "top-3 bottom-3 left-3 w-[min(460px,calc(100%-1.5rem))]")}
      style={{
        ...v.style,
        color: HOLO.text,
        border: `1px solid ${HOLO.line}`,
        background: "linear-gradient(160deg, rgba(255, 255, 255,0.62), rgba(255, 255, 255,0.55))",
        boxShadow: "0 0 24px rgba(47, 111, 237,.22), inset 0 0 40px rgba(47, 111, 237,.06)",
        backdropFilter: "blur(3px)",
      }}
    >
      {/* Líneas de barrido, como los demás hologramas */}
      <div aria-hidden className="pointer-events-none absolute inset-0 z-10" style={{ background: "repeating-linear-gradient(0deg, rgba(47, 111, 237,0.04) 0 1px, transparent 1px 3px)" }} />
      <div className="flex items-center gap-1 px-2 pt-2" style={{ borderBottom: `1px solid ${HOLO.soft}` }}>
        <SquareTerminal size={14} className="mx-1 shrink-0" style={{ color: "#2f6fed" }} aria-hidden />
        <div role="tablist" className="flex min-w-0 flex-1 gap-0.5">
          {tabs.map(({ id, label, Icon, n }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={cn("flex items-center gap-1.5 rounded-t px-2.5 py-1.5 text-meta", tab === id ? "font-semibold" : "opacity-70 hover:opacity-100")}
              style={tab === id ? { background: "rgba(47, 111, 237,0.12)", color: HOLO.text, boxShadow: "inset 0 -2px 0 #2f6fed" } : { color: HOLO.muted }}
            >
              <Icon size={13} aria-hidden /> {label}
              {n ? <span className="rounded-full px-1.5 tabular-nums" style={{ background: "rgba(47, 111, 237,0.18)" }}>{n}</span> : null}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => onOpenChange(false)} className="rounded p-1 opacity-70 hover:opacity-100" aria-label={tr("Minimizar la consola")} title={tr("Minimizar")}>
          <Minus size={14} aria-hidden />
        </button>
      </div>
      <div className="relative z-0 flex min-h-0 flex-1 flex-col">
        {tab === "actividad" ? (
          <ActivityFeed events={events} roles={roles} bare />
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {tab === "consultas" && <p className="px-1 pb-2 text-meta" style={{ color: HOLO.muted }}>{tr("Qué le preguntó cada agente a quién, y qué le respondieron.")}</p>}
            {tab === "devoluciones" && <p className="px-1 pb-2 text-meta" style={{ color: HOLO.muted }}>{tr("Quién le devolvió qué a quién para corregir: revisión, conflictos al integrar o tests que fallan.")}</p>}
            <ExchangesList kind={tab === "consultas" ? "questions" : "returns"} events={events} className="flex flex-col gap-2" />
          </div>
        )}
      </div>
      <Agarre />
      <Esquina onPointerDown={v.resize} />
    </section>
  );
}
