"use client";

import { AlertTriangle, CircleHelp, FileText, Hand, LifeBuoy } from "lucide-react";
import { DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { RecoveryPanel } from "@/components/runs/RecoveryPanel";
import { PersonQuestions } from "@/components/runs/PersonQuestions";
import { DeliveryReport, GatePanel, ResumeButton, StopButton } from "@/components/runs/RunLive";
import { useRoles, useRunStream } from "@/components/runs/use-run-stream";
import type { OfficeWorld } from "@/lib/office/engine";
import { HOLO, HoloDialog } from "./holo";
import { tr } from "@/i18n/text";

/*
 * FR · Sesión frenada o esperándote: la barra «Cómo seguir» arriba de la escena y su ventana holográfica, con lo mismo
 * que la pantalla de la sesión (aprobar o pedir cambios, responder consultas, destrabarla, retomarla, detenerla). Son
 * los mismos componentes de la sesión (`RunLive`, `RecoveryPanel`, `PersonQuestions`): la Oficina no tiene acciones
 * propias, así lo que se hace acá es exactamente lo mismo que hacerlo desde Sesiones.
 */

/** ¿La sesión está frenada o esperándote? Y qué decir en la barra. */
export function needsYou(world: OfficeWorld): { text: string; tone: "warn" | "bad" } | null {
  if (world.gate) return { text: tr("Espera tu aprobación: {message}", { message: world.gate.message }), tone: "warn" };
  if (world.questions > 0) return { text: world.questions === 1 ? tr("Un agente tiene una consulta para vos") : tr("{questions} consultas para vos", { questions: world.questions }), tone: "warn" };
  if (world.status === "stopped") return { text: tr("La sesión está detenida"), tone: "warn" };
  if (world.status === "failed" || world.status === "blocked") return { text: tr("La sesión se frenó"), tone: "bad" };
  return null;
}

/** La barra de arriba de la escena: qué pasa y el botón para resolverlo. */
export function BarraComoSeguir({ world, onOpen }: { world: OfficeWorld; onOpen: () => void }) {
  const need = needsYou(world);
  if (!need) return null;
  const color = need.tone === "bad" ? "#d64545" : "#b7791f";
  const Icon = world.gate ? Hand : world.questions > 0 ? CircleHelp : AlertTriangle;
  return (
    <div className="pointer-events-auto absolute top-3 left-1/2 z-20 flex max-w-[min(720px,calc(100%-2rem))] -translate-x-1/2 items-center gap-3 rounded-full py-1.5 pr-1.5 pl-4 text-ui shadow-lg" style={{ background: "rgba(255, 255, 255,0.92)", border: `1px solid ${color}`, color: HOLO.text, boxShadow: `0 0 18px ${color}55` }} role="status">
      <Icon size={16} style={{ color }} aria-hidden />
      <span className="min-w-0 truncate">{need.text}</span>
      <button type="button" onClick={onOpen} className="shrink-0 rounded-full px-3 py-1 text-meta font-semibold" style={{ background: color, color: "#14161b" }}>
        {world.gate ? tr("Aprobar o pedir cambios") : world.questions > 0 ? tr("Responder") : tr("Cómo seguir")}
      </button>
    </div>
  );
}

/**
 * La ventana de «Cómo seguir»: la sesión de verdad (lee su estado y sus eventos como la pantalla de la sesión).
 * `onActed`: aprobaste, pediste cambios, retomaste, detuviste o destrabaste (salió bien): la Oficina cierra la ventana
 * y muestra que se está aplicando, así no queda abierta con los botones como si no hubiera pasado nada.
 */
export function ComoSeguir({ runId, open, onOpenChange, onActed }: { runId: string; open: boolean; onOpenChange: (open: boolean) => void; onActed?: () => void }) {
  return (
    <HoloDialog id="como-seguir" open={open} onOpenChange={onOpenChange} width="w-[min(860px,calc(100vw-2rem))]">
      {open && <Contenido runId={runId} onActed={onActed} />}
    </HoloDialog>
  );
}

function Contenido({ runId, onActed }: { runId: string; onActed?: () => void }) {
  const { state, events, refresh: reread, stale } = useRunStream(runId);
  // Lo mismo que la pantalla de la sesión (volver a leer) y además avisarle a la Oficina
  // (solo si lo que hiciste cambia la marcha de la sesión: saltear una tarea no, falta retomar)
  const refresh = (wait?: boolean) => {
    reread();
    if (wait) onActed?.();
  };
  const roles = useRoles(state, events);
  if (!state) {
    return (
      <p className="p-6 text-ui" style={{ color: HOLO.muted }}>
        {tr("Leyendo la sesión…")}
      </p>
    );
  }
  const stopped = ["failed", "stopped", "blocked"].includes(state.status) || stale;
  const working = state.status === "running" && !stale;
  return (
    <>
      <header className="flex items-center gap-2 px-6 py-4 pr-14" style={{ borderBottom: `1px solid ${HOLO.soft}` }}>
        <LifeBuoy size={16} aria-hidden />
        <div className="min-w-0 flex-1">
          <DialogTitle className="oficina-holo-glow text-[17px] font-semibold" style={{ color: HOLO.text }}>
            {tr("Cómo seguir")}
          </DialogTitle>
          <DialogDescription className="truncate text-meta" style={{ color: HOLO.muted }}>
            {state.order.split("\n")[0]} {tr("· lo mismo que en la pantalla de la sesión")}
          </DialogDescription>
        </div>
        {stopped ? <ResumeButton id={runId} onDone={refresh} /> : null}
        {working || state.status === "waiting_approval" ? <StopButton id={runId} onDone={refresh} /> : null}
      </header>
      <div className="oficina-holo-scroll flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-6">
        {state.status === "waiting_approval" && state.gate ? <GatePanel state={state} onDone={refresh} /> : null}
        <PersonQuestions runId={runId} events={events} />
        {(["failed", "stopped", "blocked"].includes(state.status) && !stale) || (state.status === "done" && state.nothingPending) ? (
          <RecoveryPanel state={state} roles={roles} onDone={refresh} />
        ) : null}
        {stale ? (
          <p className="rounded border border-danger bg-danger-tint px-3 py-2 text-ui text-danger">
            {tr("La sesión se cortó: figura trabajando, pero el proceso ya no existe. Lo hecho está guardado: Retomar sigue desde el último paso terminado.")}
          </p>
        ) : null}
        {/* (por las consultas que esperan respuesta de verdad, no por las que alguna vez se hicieron: con una ya
            contestada la ventana abría vacía) */}
        {!stopped && state.status !== "waiting_approval" && !state.pendingQuestions ? (
          <p className="text-ui" style={{ color: HOLO.muted }}>
            {tr("La sesión está trabajando: no hay nada para resolver ahora.")}
          </p>
        ) : null}
      </div>
    </>
  );
}

/** F18 · El informe final, como holograma (se abre tocando la mesa). */
export function Informe({ runId, open, onOpenChange }: { runId: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <HoloDialog id="informe" open={open} onOpenChange={onOpenChange} width="w-[min(900px,calc(100vw-2rem))]">
      {open && <InformeContenido runId={runId} />}
    </HoloDialog>
  );
}

function InformeContenido({ runId }: { runId: string }) {
  const { report } = useRunStream(runId);
  return (
    <>
      <header className="flex items-center gap-2 px-6 py-4 pr-14" style={{ borderBottom: `1px solid ${HOLO.soft}` }}>
        <FileText size={16} aria-hidden />
        <DialogTitle className="oficina-holo-glow text-[17px] font-semibold" style={{ color: HOLO.text }}>
          {tr("Informe final de la sesión")}
        </DialogTitle>
        <DialogDescription className="sr-only">{tr("Lo que hizo el equipo, sus tareas y la verificación")}</DialogDescription>
      </header>
      <div className="oficina-holo-scroll min-h-0 flex-1 overflow-y-auto p-6">
        {report ? (
          <DeliveryReport report={report} />
        ) : (
          <p className="text-ui" style={{ color: HOLO.muted }}>
            {tr("Leyendo el informe…")}
          </p>
        )}
      </div>
    </>
  );
}
