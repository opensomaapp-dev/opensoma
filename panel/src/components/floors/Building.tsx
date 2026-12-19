"use client";

import { useMemo } from "react";
import Link from "next/link";
import { ListTodo, WifiOff } from "lucide-react";
import { AgentAvatar } from "@/components/office/AgentAvatar";
import { RunStatusBadge } from "@/components/runs/run-parts";
import { createWorld } from "@/lib/office/engine";
import type { BuildingLevel } from "@/lib/floors-building";
import { cn } from "@/lib/utils";
import { floorColor, teamTitle } from "@/lib/floor-names";
import type { RunStatus } from "@/types/run";
import { tr } from "@/i18n/text";

/**
 * El **edificio**: el proyecto en corte, un piso por PC de la cuenta que lo tiene (esta PC es la planta 1). En cada
 * piso, los robots de su equipo (los mismos de la Oficina): los que trabajan flotan frente a su pantalla encendida,
 * los demás descansan. Un piso que espera a una persona late en ámbar; uno sin conexión queda a oscuras. Abajo, la
 * planta baja con el tablero del proyecto. Tocando un piso se entra a su sesión (o a su Oficina, si es de otra PC).
 *
 * Es parte de la escena, como la Oficina: tiene su propia paleta y va siempre oscuro. Lo de las otras PCs llega
 * resumido cada tanto por el puente: acá se ve quién trabaja y cuánto avanzó; el detalle fino está al entrar al piso.
 * Qué muestra cada piso lo arma `lib/floors-building.ts`.
 */
const C = { line: "rgba(62,230,240,0.45)", soft: "rgba(62,230,240,0.16)", text: "#d8fbff", muted: "rgba(190,240,250,0.62)", amber: "#f6c945" };

const CSS = `
@keyframes edificio-flota { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-5px); } }
@keyframes edificio-pantalla { 0%, 100% { opacity: .55; } 50% { opacity: 1; } }
@keyframes edificio-espera { 0%, 100% { box-shadow: inset 0 0 0 1px rgba(246,201,69,.35); } 50% { box-shadow: inset 0 0 0 1px rgba(246,201,69,.95), inset 0 0 26px rgba(246,201,69,.18); } }
.edificio-flota { animation: edificio-flota 2.4s ease-in-out infinite; }
.edificio-pantalla { animation: edificio-pantalla 1.6s ease-in-out infinite; }
.edificio-espera { animation: edificio-espera 1.8s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) { .edificio-flota, .edificio-pantalla, .edificio-espera { animation: none; } }
`;

export type BoardCounts = { todo: number; doing: number; done: number };

export function Building({ levels, board, repo, boardHref }: { levels: BuildingLevel[]; board: BoardCounts | null; repo: string | null; boardHref: string }) {
  // De arriba hacia abajo, como se ve un edificio
  const top = [...levels].reverse();
  return (
    <section className="dark overflow-hidden rounded-container" style={{ color: C.text, border: `1px solid ${C.line}`, background: "linear-gradient(180deg, #050b14, #02060c 60%, #06040e)" }} aria-label={tr("El edificio del proyecto: un piso por PC")}>
      <style>{CSS}</style>
      {/* La terraza: la antena y de qué proyecto es el edificio */}
      <div className="flex items-end gap-3 px-4 pt-4 sm:px-6">
        <div aria-hidden className="ml-6 flex flex-col items-center">
          <span className="edificio-pantalla size-1.5 rounded-full" style={{ background: "#ff5d6c", boxShadow: "0 0 8px #ff5d6c" }} />
          <span className="h-6 w-px" style={{ background: C.line }} />
        </div>
        <div className="min-w-0 flex-1 pb-1">
          <p className="truncate text-[15px] font-semibold" style={{ textShadow: "0 0 10px rgba(62,230,240,.6)" }}>
            {tr("El edificio del proyecto")}
          </p>
          <p className="truncate font-mono text-meta" style={{ color: C.muted }}>
            {repo ?? tr("Sin repositorio compartido")} · {tr("{n, plural, one {# piso} other {# pisos}}", { n: levels.length })}
          </p>
        </div>
      </div>
      <div className="mx-4 mt-1 sm:mx-6" style={{ borderTop: `2px solid ${C.line}`, borderLeft: `2px solid ${C.line}`, borderRight: `2px solid ${C.line}` }}>
        {top.map((l) => (
          <Floor key={l.key} level={l} />
        ))}
        {/* Planta baja: el tablero del proyecto, lo que falta repartir */}
        <Link href={boardHref} className="flex flex-wrap items-center gap-x-5 gap-y-1 px-4 py-3 hover:bg-[rgba(62,230,240,0.07)]" style={{ borderTop: `2px solid ${C.line}`, background: "rgba(62,230,240,0.04)" }}>
          <span className="inline-flex items-center gap-2 text-ui font-medium">
            <ListTodo size={15} aria-hidden /> {tr("Planta baja · El trabajo del proyecto")}
          </span>
          {board ? (
            <span className="flex flex-wrap gap-x-4 text-meta tabular-nums" style={{ color: C.muted }}>
              <span>
                <b style={{ color: C.text }}>{board.todo}</b> {tr("por hacer")}
              </span>
              <span>
                <b style={{ color: C.text }}>{board.doing}</b> {tr("en curso")}
              </span>
              <span>
                <b style={{ color: C.text }}>{board.done}</b> {tr("terminadas")}
              </span>
            </span>
          ) : (
            <span className="text-meta" style={{ color: C.muted }}>
              {tr("Las tareas grandes del proyecto, para repartir entre los pisos")}
            </span>
          )}
        </Link>
      </div>
      {/* La vereda */}
      <div aria-hidden className="h-3" style={{ background: "linear-gradient(180deg, rgba(62,230,240,0.12), transparent)" }} />
    </section>
  );
}

function Floor({ level: l }: { level: BuildingLevel }) {
  const key = l.robots.map((r) => `${r.role}:${r.tool}`).join("|");
  // Un mundo mínimo de la Oficina, solo para que cada rol tenga el mismo robot y color que ahí
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const world = useMemo(() => createWorld({ id: `edificio-${l.key}`, roles: l.robots.map((r) => ({ id: r.role, tool: r.tool })), tasks: {} }), [l.key, key]);
  const s = l.session;
  // Una sesión de esta PC se abre en su pantalla; la de otra, en la Oficina (que la mira por el puente)
  const href = !s
    ? null
    : l.mine
      ? `/sessions/${s.id}`
      : `/office?piso=${encodeURIComponent(l.pc!)}${l.project ? `&proyecto=${encodeURIComponent(l.project)}` : ""}&run=${encodeURIComponent(s.id)}`;
  const lit = l.state === "working" || l.state === "waiting";
  const pct = s?.tasksTotal ? Math.round((s.tasksDone / s.tasksTotal) * 100) : 0;
  const body = (
    <div
      className={cn("relative grid grid-cols-[72px_minmax(0,1fr)] items-stretch sm:grid-cols-[96px_minmax(0,1fr)_minmax(220px,320px)]", l.state === "waiting" && "edificio-espera")}
      style={{ borderTop: `1px solid ${C.soft}`, minHeight: 128, opacity: l.state === "offline" ? 0.5 : 1 }}
    >
      {/* El número del piso y de quién es */}
      <div className="flex flex-col justify-center gap-0.5 px-3 py-2" style={{ borderRight: `1px solid ${C.soft}`, background: "rgba(62,230,240,0.03)" }}>
        <span className="text-[26px] font-semibold leading-7 tabular-nums" style={{ color: lit ? C.text : C.muted, textShadow: lit ? "0 0 12px rgba(62,230,240,.6)" : undefined }}>
          {l.number}
          {/* El color de esta oficina: el del traje de su Vos en la Oficina */}
          {floorColor(l.name, l.mine) ? <span className="ml-1.5 inline-block size-2 rounded-full align-middle" style={{ background: floorColor(l.name, l.mine)! }} title={tr("El color de esta oficina: el del traje de su Vos")} aria-hidden /> : null}
        </span>
        {/* Por lo que hace (su equipo por defecto) y, debajo, su nombre de red */}
        {l.team ? (
          <span className="truncate text-[11px] font-semibold" title={teamTitle(l.team)}>
            {teamTitle(l.team)}
          </span>
        ) : null}
        <span className={cn("truncate text-[11px]", l.team ? "" : "font-medium")} style={l.team ? { color: C.muted } : undefined} title={l.name}>
          {l.name}
        </span>
        <span className="inline-flex items-center gap-1 text-[10px]" style={{ color: C.muted }}>
          <span className="size-1.5 rounded-full" style={{ background: l.state === "offline" ? "#55606a" : l.state === "waiting" ? C.amber : "#3fd28a" }} aria-hidden />
          {l.state === "offline" ? tr("sin conexión") : l.state === "waiting" ? tr("te espera") : l.state === "working" ? tr("trabajando") : tr("en reposo")}
        </span>
      </div>

      {/* La sala: ventanas al fondo y los robots sobre el piso */}
      <div className="relative min-h-[120px] overflow-hidden" style={{ background: lit ? "linear-gradient(180deg, rgba(62,230,240,0.10), rgba(62,230,240,0.02) 70%)" : "rgba(255,255,255,0.012)" }}>
        <div aria-hidden className="absolute inset-x-3 top-2 flex gap-2">
          {Array.from({ length: 9 }, (_, i) => (
            <span key={i} className="h-5 flex-1 rounded-[2px]" style={{ border: `1px solid ${C.soft}`, background: lit && (i + l.number) % 3 !== 0 ? "rgba(62,230,240,0.10)" : "transparent" }} />
          ))}
        </div>
        <div aria-hidden className="absolute inset-x-0 bottom-5 h-px" style={{ background: C.soft }} />
        {l.state === "offline" ? (
          <p className="absolute inset-0 flex items-center justify-center gap-2 text-meta" style={{ color: C.muted }}>
            <WifiOff size={14} aria-hidden /> {tr("Esta PC no está conectada")}
          </p>
        ) : !l.robots.length ? (
          <p className="absolute inset-0 flex items-center justify-center px-3 text-center text-meta" style={{ color: C.muted }}>
            {s ? tr("El equipo está trabajando (esta PC todavía no informa quiénes)") : tr("Sin sesiones todavía en este piso")}
          </p>
        ) : (
          <ul className="absolute inset-x-3 bottom-0 flex items-end gap-1 sm:gap-3">
            {l.robots.map((r) => (
              <li key={r.role} className="flex min-w-0 max-w-16 flex-1 flex-col items-center" style={{ opacity: r.active ? 1 : lit ? 0.55 : 0.4 }} title={r.active ? tr("{role} está trabajando{task}", { role: r.role, task: r.task ? ` (${r.task})` : "" }) : tr("{role} descansa", { role: r.role })}>
                {r.active && r.task ? (
                  <span className="mb-0.5 max-w-full truncate rounded px-1 font-mono text-[9px]" style={{ border: `1px solid ${C.line}`, background: "rgba(2,6,12,.8)" }}>
                    {r.task}
                  </span>
                ) : null}
                <span className={cn("relative", r.active && "edificio-flota")}>
                  <AgentAvatar world={world} role={r.role} size={46} />
                  {r.active ? <span aria-hidden className="edificio-pantalla absolute -right-1.5 bottom-2 h-4 w-3 rounded-[2px]" style={{ background: "#3ee6f0", boxShadow: "0 0 10px #3ee6f0" }} /> : null}
                </span>
                <span className="h-5 max-w-full truncate text-[10px] leading-5" style={{ color: r.active ? C.text : C.muted }}>
                  {r.role}
                </span>
              </li>
            ))}
            {l.moreRobots ? (
              <li className="pb-6 text-meta" style={{ color: C.muted }}>
                +{l.moreRobots}
              </li>
            ) : null}
          </ul>
        )}
      </div>

      {/* Qué está haciendo el piso */}
      <div className="col-span-2 flex flex-col justify-center gap-1.5 px-3 py-2 sm:col-span-1" style={{ borderLeft: `1px solid ${C.soft}` }}>
        {s ? (
          <>
            <span className="flex items-center gap-2">
              <RunStatusBadge status={s.status as RunStatus} />
              {l.moreSessions ? <span className="text-[11px]" style={{ color: C.muted }}>{tr("y {n} más", { n: l.moreSessions })}</span> : null}
            </span>
            <span className="line-clamp-2 text-ui" title={s.title}>
              {s.title}
            </span>
            <span className="flex items-center gap-2 text-meta" style={{ color: C.muted }}>
              <span className="h-1.5 flex-1 overflow-hidden rounded-full" style={{ background: "rgba(62,230,240,0.12)" }}>
                <span className="block h-full rounded-full" style={{ width: `${pct}%`, background: l.state === "waiting" ? C.amber : "#3ee6f0" }} />
              </span>
              <span className="tabular-nums">{s.tasksTotal ? tr("{a} de {b} tareas", { a: s.tasksDone, b: s.tasksTotal }) : tr("Planificando")}</span>
            </span>
          </>
        ) : (
          <span className="text-meta" style={{ color: C.muted }}>
            {l.state === "offline" ? tr("No se sabe qué está haciendo") : tr("Sin sesiones en curso")}
          </span>
        )}
        {l.projectTask ? (
          <span className="inline-flex max-w-full items-center gap-1.5 self-start rounded px-1.5 py-0.5 text-[11px]" style={{ border: `1px solid ${C.line}` }} title={tr("La tarea del proyecto que tiene tomada este piso")}>
            <ListTodo size={11} aria-hidden />
            <span className="font-mono">{l.projectTask.id}</span>
            {l.projectTask.title ? <span className="truncate">{l.projectTask.title}</span> : null}
          </span>
        ) : null}
        {l.state === "waiting" ? (
          <span className="text-[11px] font-medium" style={{ color: C.amber }}>
            {tr("Espera a una persona")}
          </span>
        ) : null}
      </div>
    </div>
  );
  return href ? (
    <Link href={href} className="block hover:bg-[rgba(62,230,240,0.05)]" title={l.mine ? tr("Abrir la sesión") : tr("Mirar esta sesión en la Oficina")}>
      {body}
    </Link>
  ) : (
    body
  );
}
