"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ExternalLink, History } from "lucide-react";
import { DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { TaskDetailView } from "@/components/runs/TaskDetailDialog";
import { cn } from "@/lib/utils";
import { COLUMNS, columnOf, zoneTasks, type OfficeWorld } from "@/lib/office/engine";
import { AgentAvatar } from "./AgentAvatar";
import { HOLO, HoloDialog } from "./holo";
import { tr, intlLocale } from "@/i18n/text";

/*
 * El pizarrón de tareas, como un holograma: se abre al tocar el pizarrón (o la pantalla de avance) de la Oficina.
 * Cada tarea en su columna, con desplazamiento para ver todas. Al tocar una, su detalle completo aparece en el mismo
 * holograma (el mismo de la pantalla de la sesión: `TaskDetailView`, que solo lee), con «Volver al pizarrón». En la
 * demo no hay una sesión de verdad: ahí el detalle es lo que la Oficina sabe de la tarea.
 *
 * El estilo de holograma es el de `holo.tsx` (el mismo de la ficha de cada agente).
 */

const LABELS: Record<(typeof COLUMNS)[number], string> = { pending: tr("Por hacer"), running: tr("En curso"), done: tr("Hechas"), blocked: tr("Trabadas") };
const ONE: Record<(typeof COLUMNS)[number], string> = { pending: tr("Por hacer"), running: tr("En curso"), done: tr("Hecha"), blocked: tr("Trabada") };
const COLOR: Record<(typeof COLUMNS)[number], string> = { pending: "#b7791f", running: "#1d74d6", done: "#1f9d57", blocked: "#d64545" };

/** Quiénes trabajan o trabajaron en una tarea (por orden de llegada), y cuáles están trabajando ahora. */
function workersOf(world: OfficeWorld, id: string) {
  const info = world.taskInfo[id];
  const roles = [...(info?.workers ?? [])];
  if (!roles.length && info?.role) roles.push(info.role);
  const now = new Set(world.actors.filter((a) => a.task === id && a.state === "work").map((a) => a.role));
  for (const r of now) if (!roles.includes(r)) roles.push(r);
  return { roles, now };
}

/** Los robots de la tarea, con su nombre y si está trabajando ahora (arriba del detalle). */
function Workers({ world, id, onLocate }: { world: OfficeWorld; id: string; onLocate: ((role: string) => void) | null }) {
  const { roles, now } = workersOf(world, id);
  return (
    <section className="mx-6 mt-4 flex flex-col gap-2 rounded-md p-3" style={{ border: `1px solid ${HOLO.soft}`, background: "rgba(47, 111, 237,0.04)" }}>
      <h4 className="text-meta font-semibold uppercase tracking-wider" style={{ color: HOLO.muted }}>
        {roles.length === 1 ? tr("Quién trabajó en esta tarea") : tr("Quiénes trabajaron en esta tarea")}
      </h4>
      {roles.length === 0 ? (
        <p className="text-ui" style={{ color: HOLO.muted }}>
          {tr("Todavía nadie.")}
        </p>
      ) : (
        <ul className="flex flex-wrap gap-3">
          {roles.map((r) => (
            <li key={r} className="flex items-center gap-2 rounded-md py-1 pr-3 pl-1" style={{ border: `1px solid ${HOLO.soft}` }}>
              {/* Tocar el robot: la cámara va a él en la oficina (y se abre su terminal) */}
              {onLocate ? (
                <button type="button" onClick={() => onLocate(r)} title={tr("Ver a {r} en la oficina", { r })} className="rounded-full hover:shadow-[0_0_14px_rgba(47, 111, 237,.5)]">
                  <AgentAvatar world={world} role={r} size={44} active={now.has(r)} />
                </button>
              ) : (
                <AgentAvatar world={world} role={r} size={44} active={now.has(r)} />
              )}
              <span className="flex flex-col">
                <span className="text-ui font-medium" style={{ color: HOLO.text }}>
                  {r}
                </span>
                <span className="text-[11px]" style={{ color: now.has(r) ? "#1d74d6" : HOLO.muted }}>
                  {now.has(r) ? tr("Trabajando ahora") : tr("Trabajó en ella")}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function TableroTareas({
  world,
  runId,
  open,
  focusTask = null,
  onOpenChange,
  onClosed,
  sessionHref,
  onLocate = null,
  zone = null,
}: {
  world: OfficeWorld;
  /** El tablero de una zona (al tocar su tablero de la pared, equipos grandes): solo sus tareas, en la columna en que las ve ella. */
  zone?: string | null;
  /** Llevar la cámara al robot de un rol (desde los robots de una tarea). */
  onLocate?: ((role: string, task: string) => void) | null;
  /** Abrir directo en esta tarea (desde la ficha de un agente). */
  focusTask?: string | null;
  /** La sesión de verdad (para el detalle completo de cada tarea); `null` en la demo. */
  runId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onClosed?: () => void;
  sessionHref: string | null;
}) {
  const router = useRouter();
  const [picked, setPicked] = useState<string | null>(null);
  // Si piden abrir en una tarea, se muestra esa (una vez por pedido; después se puede volver al pizarrón)
  const [focused, setFocused] = useState<string | null>(null);
  if (open && focusTask && focusTask !== focused) {
    setFocused(focusTask);
    setPicked(focusTask);
  }
  if (!open && focused) setFocused(null);
  // Una zona ve las tareas que tiene ahora y las que ya pasó (como hechas): ver `zoneTasks`
  const cols = zone ? (zoneTasks(world, true)?.get(zone) ?? {}) : null;
  const zoneLabel = zone ? (world.room.zones?.find((z) => z.key === zone)?.label ?? null) : null;
  const ids = cols ? Object.keys(cols) : Object.keys(world.tasks);
  const columnFor = (id: string) => (cols ? cols[id] : columnOf(world.tasks[id]));
  return (
    <HoloDialog
      id="pizarron"
      open={open}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={(o) => {
        if (o) return;
        setPicked(null);
        onClosed?.();
      }}
    >

          <header className="flex flex-wrap items-end gap-3 px-6 py-4 pr-14" style={{ borderBottom: `1px solid ${HOLO.soft}` }}>
            <div className="min-w-0 flex-1">
              <DialogTitle className="oficina-holo-glow text-[17px] font-semibold tracking-wide" style={{ color: HOLO.text }}>
                {zoneLabel ? tr("Tablero de {zoneLabel}", { zoneLabel }) : tr("Pizarrón de tareas")}
              </DialogTitle>
              <DialogDescription className="truncate text-meta" style={{ color: HOLO.muted }}>
                {world.title} · {ids.length === 1 ? tr("1 tarea") : tr("{length} tareas", { length: ids.length })}
              </DialogDescription>
            </div>
            {sessionHref && (
              <Link href={sessionHref} className="inline-flex items-center gap-1 text-meta hover:underline" style={{ color: HOLO.text }}>
                {tr("Ir a la sesión")} <ExternalLink size={12} aria-hidden />
              </Link>
            )}
          </header>

          {picked ? (
            // El detalle, dentro del mismo holograma
            <div className="oficina-holo-scroll oficina-holo-item relative min-h-0 flex-1 overflow-y-auto">
              <button
                type="button"
                onClick={() => setPicked(null)}
                className="mx-6 mt-4 inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-meta hover:bg-[rgba(47, 111, 237,0.12)]"
                style={{ color: HOLO.text, border: `1px solid ${HOLO.soft}` }}
              >
                <ArrowLeft size={13} aria-hidden /> {zoneLabel ? tr("Volver al tablero") : tr("Volver al pizarrón")}
              </button>
              <Workers world={world} id={picked} onLocate={onLocate ? (role) => onLocate(role, picked) : null} />
              {runId ? (
                <div className="[&_section]:!bg-[rgba(47, 111, 237,0.04)] [&_section]:!border-[rgba(47, 111, 237,0.18)]">
                  <TaskDetailView
                    runId={runId}
                    taskId={picked}
                    embedded
                    renderAgent={(role) => <AgentAvatar world={world} role={role} size={34} active={world.actors.some((a) => a.role === role && a.task === picked && a.state === "work")} />}
                    onClose={() => setPicked(null)}
                    onShowCode={() => {
                      if (sessionHref) router.push(sessionHref);
                    }}
                  />
                </div>
              ) : (
                <DemoDetail world={world} id={picked} />
              )}
            </div>
          ) : ids.length === 0 ? (
            <p className="px-6 py-10 text-center text-ui" style={{ color: HOLO.muted }}>
              {zoneLabel ? tr("Esta zona todavía no tiene tareas.") : tr("Todavía no hay tareas en el pizarrón.")}
            </p>
          ) : (
            <div className="oficina-holo-scroll grid min-h-0 flex-1 gap-3 overflow-y-auto p-4 sm:grid-cols-2 lg:grid-cols-4 lg:overflow-hidden">
              {COLUMNS.map((c) => (
                <Column key={c} world={world} column={c} ids={ids.filter((id) => columnFor(id) === c)} onPick={setPicked} />
              ))}
            </div>
          )}
    </HoloDialog>
  );
}

function Column({ world, column, ids, onPick }: { world: OfficeWorld; column: (typeof COLUMNS)[number]; ids: string[]; onPick: (id: string) => void }) {
  const color = COLOR[column];
  return (
    <section className="flex min-h-0 min-w-0 flex-col rounded-lg" style={{ background: "rgba(47, 111, 237,0.04)", border: `1px solid ${HOLO.soft}` }}>
      <h3 className="flex items-center gap-2 px-3 py-2 text-meta font-semibold uppercase tracking-wider" style={{ color, borderBottom: `1px solid ${HOLO.soft}` }}>
        <span className="inline-block size-2 rounded-full" style={{ background: color, boxShadow: `0 0 8px ${color}` }} aria-hidden />
        {LABELS[column]}
        <span className="ml-auto tabular-nums" style={{ color: HOLO.muted }}>
          {ids.length}
        </span>
      </h3>
      {/* Desplazamiento dentro de la columna: se ven todas las tareas */}
      <div className="oficina-holo-scroll flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2 lg:max-h-[calc(90vh-9rem)]">
        {ids.length === 0 && (
          <p className="py-4 text-center text-meta" style={{ color: HOLO.muted }}>
            —
          </p>
        )}
        {ids.map((id, i) => {
          const info = world.taskInfo[id];
          const { roles, now } = workersOf(world, id);
          const busy = now.size > 0;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onPick(id)}
              className="oficina-holo-item flex flex-col gap-1 rounded-md px-3 py-2 text-left transition-colors hover:bg-[rgba(47, 111, 237,0.1)]"
              style={{ animationDelay: `${Math.min(i, 12) * 35}ms`, border: `1px solid ${color}44`, boxShadow: `inset 3px 0 0 ${color}` }}
            >
              <span className="flex items-center gap-1.5 font-mono text-[11px]" style={{ color }}>
                {id}
                {busy && <span className="size-1.5 animate-pulse rounded-full" style={{ background: color }} aria-label={tr("trabajando ahora")} />}
              </span>
              <span className="line-clamp-2 text-ui" style={{ color: HOLO.text }}>
                {info?.title ?? tr("Sin título")}
              </span>
              {roles.length > 0 && (
                // Los robots que trabajan o trabajaron en la tarea
                <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
                  {roles.map((r) => (
                    <AgentAvatar key={r} world={world} role={r} size={26} active={now.has(r)} />
                  ))}
                  <span className="min-w-0 truncate text-[11px]" style={{ color: HOLO.muted }}>
                    {roles.join(", ")}
                    {busy && <span style={{ color }}> {tr("· trabajando")}</span>}
                  </span>
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** El detalle en la demo (no hay una sesión de verdad que leer): lo que la Oficina sabe de la tarea. */
function DemoDetail({ world, id }: { world: OfficeWorld; id: string }) {
  const info = world.taskInfo[id];
  const column = columnOf(world.tasks[id] ?? "pending");
  const color = COLOR[column];
  const working = world.actors.filter((a) => a.task === id && a.state === "work");
  const box = { border: `1px solid ${HOLO.soft}`, background: "rgba(47, 111, 237,0.04)" };
  return (
    <div className="flex flex-col gap-4 px-6 py-4">
      <header className="flex flex-col gap-2">
        <h2 className="oficina-holo-glow text-[17px] font-semibold" style={{ color: HOLO.text }}>
          {id}
          {info?.title ? ` — ${info.title}` : ""}
        </h2>
        <div className="flex flex-wrap items-center gap-2 text-meta" style={{ color: HOLO.muted }}>
          <span className="rounded-full px-2.5 py-0.5 font-medium" style={{ color, border: `1px solid ${color}` }}>
            {ONE[column]}
          </span>
          {info?.role && (
            <span className="rounded-full px-2.5 py-0.5" style={{ border: `1px solid ${HOLO.soft}` }}>
              {info.role}
            </span>
          )}
          <span>{tr("Demo: una sesión inventada")}</span>
        </div>
      </header>
      <dl className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-md p-3" style={box}>
          <dt className="text-meta" style={{ color: HOLO.muted }}>
            {tr("Trabajando ahora")}
          </dt>
          <dd className="text-ui">{working.length ? working.map((a) => `${a.key}${a.tool ? ` (${a.tool})` : ""}`).join(", ") : tr("Nadie")}</dd>
        </div>
        <div className="rounded-md p-3" style={box}>
          <dt className="text-meta" style={{ color: HOLO.muted }}>
            {tr("Verificación")}
          </dt>
          <dd className={cn("text-ui", info?.verified === true ? "text-[#16a34a]" : info?.verified === false ? "text-[#d64545]" : "")}>
            {info?.verified === true ? tr("Pasó") : info?.verified === false ? tr("Falló") : tr("Sin verificar")}
          </dd>
        </div>
      </dl>
      <section className="flex flex-col gap-2 rounded-md p-3" style={box}>
        <h4 className="flex items-center gap-1.5 text-meta font-semibold uppercase tracking-wider" style={{ color: HOLO.muted }}>
          <History size={13} aria-hidden /> {tr("Lo que hizo el equipo")}
        </h4>
        {!info?.log.length ? (
          <p className="text-ui" style={{ color: HOLO.muted }}>
            {tr("Todavía nadie trabajó en esta tarea.")}
          </p>
        ) : (
          <ol className="flex flex-col gap-1.5">
            {info.log.map((f, i) => (
              <li key={i} className="flex items-center gap-2 text-meta">
                {f.role ? <AgentAvatar world={world} role={f.role} size={26} /> : <span className="inline-block w-[26px] shrink-0" aria-hidden />}
                <span
                  className="inline-block size-1.5 shrink-0 rounded-full"
                  style={{ background: f.tone === "ok" ? "#16a34a" : f.tone === "bad" ? "#d64545" : f.tone === "warn" ? "#b7791f" : HOLO.muted }}
                  aria-hidden
                />
                <span className="min-w-0 flex-1 break-words">{f.text}</span>
                {f.at && (
                  <span className="shrink-0 tabular-nums" style={{ color: HOLO.muted }}>
                    {new Date(f.at).toLocaleTimeString(intlLocale(), { hour: "2-digit", minute: "2-digit" })}
                  </span>
                )}
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
