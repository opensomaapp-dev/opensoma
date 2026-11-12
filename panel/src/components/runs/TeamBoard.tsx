"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Check, CircleDot, Clock, CornerDownLeft, CornerUpRight, Footprints, PauseCircle, Pencil, SquareTerminal } from "lucide-react";
import { ChangeRoleDialog } from "./ChangeRoleDialog";
import { useConsoles } from "@/components/consoles/ConsoleSessions";
import { cn } from "@/lib/utils";
import type { RunEvent, RunState, Tool } from "@/types/run";
import { TOOL_LABEL, ToolBadge, formatDuration } from "./run-parts";
import { RoleAvatar, agentColors } from "./RoleAvatar";
import { ToolIcon } from "./ToolIcon";
import type { RoleLive } from "./use-run-stream";
import { tr } from "@/i18n/text";

const STAGES = [
  { key: "runLevel", label: tr("Planificación"), hint: tr("una vez por sesión") },
  { key: "pipeline", label: tr("Por tarea"), hint: tr("cada tarea pasa por estos roles") },
  { key: "close", label: tr("Cierre"), hint: tr("con todo integrado") },
  { key: "publish", label: tr("Entrega"), hint: tr("después de la verificación final") },
] as const;

type StepDot = { step: number; ok: boolean | null; cut?: boolean; blocked?: boolean; fallback: boolean; tool: Tool; durationMs: number | null };
type Extra = { dots: StepDot[]; workedMs: number; returnsIn: number; returnsOut: number; canReturnTo: string[] };

/** Lo que cada rol hizo en la corrida: sus pasos (bien, falló, respaldo), tiempo trabajado y devoluciones. */
function roleExtras(events: RunEvent[], flow: { from: string; to: string; when: string | null }[]): Map<string, Extra> {
  const out = new Map<string, Extra>();
  const get = (id: string) => {
    let e = out.get(id);
    if (!e) out.set(id, (e = { dots: [], workedMs: 0, returnsIn: 0, returnsOut: 0, canReturnTo: [] }));
    return e;
  };
  const started = new Map<number, Extract<RunEvent, { type: "step_started" }>>();
  for (const e of events) {
    if (e.type === "step_started") {
      started.set(e.step, e);
      get(e.role).dots.push({ step: e.step, ok: null, fallback: Boolean(e.fallback), tool: e.tool, durationMs: null });
    } else if (e.type === "step_finished") {
      const x = get(e.role);
      const d = x.dots.findLast((s) => s.step === e.step);
      if (d) Object.assign(d, { ok: e.ok, cut: Boolean(e.cut), blocked: e.ok && e.result === "bloqueado", durationMs: e.durationMs });
      if (!e.cut) x.workedMs += e.durationMs ?? 0;
    } else if (e.type === "handoff") {
      get(e.from).returnsOut += 1;
      get(e.to).returnsIn += 1;
    }
  }
  for (const f of flow) if (f.when) get(f.from).canReturnTo.push(f.to);
  return out;
}

const PHASE_TEXT = { preparando: tr("preparando su copia de trabajo"), integrando: tr("integrando sus cambios al proyecto") } as const;

/**
 * Lo que opensoma hace ahora sin un agente (preparar la copia de una tarea, decidir a quién le toca un pedido,
 * integrar, correr la verificación): puede tardar minutos y sin esto parecería que nadie trabaja.
 */
export function runningPhases(events: RunEvent[]): { task: string; text: string; since: string }[] {
  const now = new Map<string, { text: string; since: string }>();
  for (const e of events) {
    if (e.type === "task_phase") now.set(e.task, { text: PHASE_TEXT[e.phase] ?? e.phase, since: e.at });
    else if (e.type === "verify_started" && e.task) now.set(e.task, { text: tr("verificando el proyecto ({command})", { command: e.command }), since: e.at });
    else if (e.type === "verify" && e.task) now.delete(e.task);
    else if (e.type === "step_started" && e.task) {
      if (e.role === "despachador") now.set(e.task, { text: e.label.endsWith("-control") ? tr("la IA revisa si alcanzó con quienes intervinieron") : tr("la IA decide a quién le toca"), since: e.at });
      else now.delete(e.task);
    } else if (e.type === "step_finished" && e.task && e.role === "despachador") now.delete(e.task);
    else if (e.type === "dispatch") now.delete(e.task);
    else if (e.type === "task" && e.status !== "running") now.delete(e.task);
    else if (e.type === "run_status" && e.status !== "running") now.clear();
  }
  return [...now].map(([task, v]) => ({ task, ...v }));
}

/**
 * El equipo de la corrida, por etapas: cada rol con su herramienta, cómo le va (pasos, tiempo, créditos, devoluciones)
 * y una línea con sus pasos. Tocar un rol abre su consola (pantalla Consolas).
 */
export function TeamBoard({ roles, state, events, now }: { roles: RoleLive[]; state: RunState; events: RunEvent[]; now: number }) {
  const snap = state.teamSnapshot;
  const extras = useMemo(() => roleExtras(events, snap?.flow ?? []), [events, snap?.flow]);
  if (!snap) return null;
  const gateAfter = new Set(snap.gates.map((g) => g.after));
  const approved = new Set(state.approvedGates ?? []);
  // Aprobación de un rol: ya dada (no se muestra), esperándote ahora, o más adelante
  const gateOf = (id: string, perTask: boolean): "done" | "waiting" | "later" => {
    if (state.status === "done" || approved.has(id) || approved.has(`tasks:${id}`) || (perTask && approved.has("final"))) return "done";
    const key = state.gate?.key;
    if (state.status === "waiting_approval" && (key === id || key === `tasks:${id}` || (perTask && key === "final"))) return "waiting";
    return "later";
  };
  const byId = new Map(roles.map((r) => [r.id, r]));
  const colors = agentColors(roles.map((r) => r.id));
  const phases = state.status === "running" ? runningPhases(events) : [];
  const stages = STAGES.map((s) => ({ ...s, ids: (snap[s.key] ?? []) as string[] })).filter((s) => s.ids.length);
  // Cambiar la herramienta de un rol: siempre, salvo el que está trabajando ahora (su paso ya arrancó). Con la sesión
  // andando, el cambio vale desde su próximo paso.
  const live = state.status === "running";
  const canChange = state.status !== "starting";

  return (
    <section aria-label={tr("Equipo")} className="rounded-container border border-line bg-panel p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-semibold text-ink">{tr("Equipo ·")} {state.team}</h2>
        <p className="text-meta text-ink-faint">
          {tr("Tocá un rol para abrir su consola")}{canChange ? " " + tr("· «Cambiar» para usar otra herramienta en esta sesión (no en el que está trabajando)") : ""}
        </p>
      </div>
      {phases.length ? (
        <ul className="mt-2 flex flex-col gap-1" aria-live="polite">
          {phases.map((p) => (
            <li key={p.task} className="flex items-center gap-2 rounded border border-accent/40 bg-accent-tint px-2.5 py-1.5 text-meta text-ink">
              <span className="size-2 shrink-0 animate-pulse rounded-full bg-accent" aria-hidden />
              <span className="font-medium">{p.task}</span>
              <span className="min-w-0 truncate text-ink-muted">· {p.text}</span>
              <span className="ml-auto shrink-0 text-ink-faint tabular-nums">{formatDuration(Math.max(0, now - Date.parse(p.since)))}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-4">
        {stages.map((s) => {
          const list = s.ids.map((id) => byId.get(id)).filter((r): r is RoleLive => Boolean(r));
          const done = list.filter((r) => r.status === "done").length;
          const working = list.some((r) => r.status === "working");
          return (
            <div key={s.key} className={cn("flex min-w-0 flex-col rounded-container border bg-panel", working ? "border-accent" : "border-line")}>
              <header className="flex items-center gap-2 border-b border-line px-3 py-2">
                <h3 className="text-ui font-semibold text-ink">{s.label}</h3>
                <span className="text-meta text-ink-faint">{s.hint}</span>
                <span className={cn("ml-auto rounded-full px-2 text-meta tabular-nums", done === list.length ? "bg-ok-tint text-ok" : "text-ink-muted")}>
                  {done}/{list.length}
                </span>
              </header>
              <ol className="flex flex-col gap-2 p-2">
                {list.map((r) => (
                  <li key={r.id} className="flex flex-col gap-2">
                    <RoleCard
                      role={r}
                      color={colors.get(r.id)}
                      extra={extras.get(r.id)}
                      now={now}
                      perTask={s.key === "pipeline"}
                      runId={state.id}
                      planning={s.key === "runLevel"}
                      canChange={canChange && r.status !== "working"}
                      live={live}
                    />
                    {gateAfter.has(r.id) && gateOf(r.id, s.key === "pipeline") !== "done" ? (
                      gateOf(r.id, s.key === "pipeline") === "waiting" ? (
                        <div className="flex items-center gap-1.5 rounded border border-warn bg-warn-tint px-2 py-1 text-meta font-medium text-warn">
                          <PauseCircle size={12} aria-hidden /> {tr("Esperando tu aprobación")}
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 rounded border border-dashed border-warn px-2 py-1 text-meta text-warn">
                          <PauseCircle size={12} aria-hidden /> {tr("Aprobación tuya antes de seguir")}
                        </div>
                      )
                    ) : null}
                  </li>
                ))}
              </ol>
            </div>
          );
        })}
      </div>
    </section>
  );
}

const STATUS = {
  working: { label: "trabajando", stripe: "bg-accent", cls: "text-accent-text", icon: <span className="size-2 animate-pulse rounded-full bg-accent" aria-hidden /> },
  done: { label: "listo", stripe: "bg-ok", cls: "text-ok", icon: <Check size={12} aria-hidden /> },
  failed: { label: tr("falló"), stripe: "bg-danger", cls: "text-danger", icon: <AlertTriangle size={12} aria-hidden /> },
  blocked: { label: "bloqueado", stripe: "bg-danger", cls: "text-danger", icon: <AlertTriangle size={12} aria-hidden /> },
  idle: { label: tr("en espera"), stripe: "bg-line-strong", cls: "text-ink-faint", icon: <CircleDot size={12} aria-hidden /> },
} as const;

function RoleCard(props: { role: RoleLive; color?: number; extra: Extra | undefined; now: number; perTask: boolean; runId: string; planning: boolean; canChange: boolean; live: boolean }) {
  const [changing, setChanging] = useState(false);
  const { role, runId, planning, canChange, live } = props;
  // La tarjeta abre la consola; «Cambiar» va aparte (un botón no puede ir dentro de otro)
  return (
    <div className="relative">
      <RoleCardBody {...props} />
      {canChange ? (
        <>
          <button
            type="button"
            onClick={() => setChanging(true)}
            title={
              live
                ? tr("Usar otra herramienta o modelo para {id} desde su próximo paso", { id: role.id })
                : planning
                  ? tr("Usar otra herramienta o modelo para {id} y volver a correr desde acá", { id: role.id })
                  : tr("Usar otra herramienta o modelo para {id} en esta sesión", { id: role.id })
            }
            className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded border border-line bg-panel px-1.5 py-0.5 text-[11px] text-ink-muted hover:border-line-strong hover:text-ink"
          >
            <Pencil size={11} aria-hidden /> {tr("Cambiar")}
          </button>
          {changing ? <ChangeRoleDialog runId={runId} role={role} planning={planning} live={live} open={changing} onOpenChange={setChanging} onDone={() => {}} /> : null}
        </>
      ) : null}
    </div>
  );
}

function RoleCardBody({ role, color, extra, now, perTask, canChange }: { role: RoleLive; color?: number; extra: Extra | undefined; now: number; perTask: boolean; canChange: boolean }) {
  const { openConsole } = useConsoles();
  const st = STATUS[role.status];
  const tool = role.tool === "ollama" ? "opencode" : role.tool;
  const backups = Object.entries(role.toolSteps).filter(([t, n]) => t !== role.tool && n) as [Tool, number][];
  const nowTools = [...new Map(role.working.map((w) => [w.tool, w])).values()].filter((w) => w.tool !== role.tool);
  const dots = extra?.dots ?? [];
  const shown = dots.slice(-28);

  return (
    <button
      type="button"
      onClick={() => openConsole(tool, role.id)}
      title={tr("Abrir la consola de {v1} como {id}", { v1: TOOL_LABEL[tool] ?? tool, id: role.id })}
      className={cn(
        "group relative flex w-full flex-col gap-2 overflow-hidden rounded border bg-panel p-3 pl-4 text-left transition-colors hover:border-line-strong",
        role.status === "working" ? "border-accent shadow-[0_0_0_1px_var(--accent)]" : "border-line",
        canChange && "pb-9",
      )}
    >
      <span className={cn("absolute inset-y-0 left-0 w-1", st.stripe)} aria-hidden />
      <div className="flex items-center gap-2">
        <RoleAvatar roleId={role.id} color={color} />
        <span className="truncate text-[14px] font-semibold text-ink">{role.id}</span>
        {role.replicas > 1 ? <span className="rounded bg-neutral-tint px-1 text-[11px] text-ink-muted">×{role.replicas}</span> : null}
        <span className={cn("ml-auto inline-flex items-center gap-1 text-[11px] font-medium", st.cls)}>
          {st.icon}
          {st.label}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1">
        <span className="min-w-0 max-w-full" title={role.model ? `${TOOL_LABEL[role.tool] ?? role.tool} · ${role.model}` : undefined}>
          <ToolBadge tool={role.tool} model={role.model} className={cn("max-w-full overflow-hidden", nowTools.length && "opacity-50 line-through")} />
        </span>
        {role.overridden ? (
          <span className="rounded bg-accent-tint px-1 text-[10px] font-medium text-accent-text" title={tr("Cambiado solo para esta sesión (en el equipo es otra herramienta)")}>
            {tr("en esta sesión")}
          </span>
        ) : null}
        {nowTools.map((w) => (
          <span key={w.tool} className="inline-flex items-center gap-1">
            <span className="text-ink-faint">→</span>
            <ToolBadge tool={w.tool} model={w.model} />
            <span className="rounded bg-warn-tint px-1 text-[10px] font-medium text-warn">{tr("respaldo")}</span>
          </span>
        ))}
        {!nowTools.length
          ? backups.map(([t, n]) => (
              <span key={t} className="inline-flex items-center gap-1 rounded border border-dashed border-warn px-1.5 text-[11px] text-warn" title={tr("{n} paso(s) los hizo {v2} cuando se agotó {v3}", { n, v2: TOOL_LABEL[t], v3: TOOL_LABEL[role.tool] })}>
                <ToolIcon tool={t} size={11} /> {n} {tr("en respaldo")}
              </span>
            ))
          : null}
      </div>

      {role.status === "working" ? (
        <div className="flex flex-col gap-1 rounded bg-accent-tint/40 px-2 py-1.5 text-meta">
          {role.working.map((w) => (
            <div key={w.step} className="min-w-0">
              <span className="text-ink">
                {w.task ? <span className="font-medium">{w.task}</span> : tr("trabajando")} · {formatDuration(now - Date.parse(w.since))}
              </span>
              {w.last ? <span className="block truncate font-mono text-[11px] text-ink-faint" title={w.last}>{w.last}</span> : null}
            </div>
          ))}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-ink-muted">
        {role.steps || role.status === "working" ? (
          <>
            <span className="inline-flex items-center gap-1" title={tr("Pasos terminados")}>
              <Footprints size={12} aria-hidden /> {role.steps}
            </span>
            {extra?.workedMs ? (
              <span className="inline-flex items-center gap-1" title={tr("Tiempo trabajado")}>
                <Clock size={12} aria-hidden /> {formatDuration(extra.workedMs)}
              </span>
            ) : null}
            {role.credits ? <span title={tr("Créditos")}>{role.credits < 10 ? role.credits.toFixed(2) : Math.round(role.credits)} {tr("créditos")}</span> : null}
            {extra?.returnsIn ? (
              <span className="inline-flex items-center gap-1 text-warn" title={tr("Veces que otro rol le devolvió trabajo")}>
                <CornerDownLeft size={12} aria-hidden /> {tr("{n, plural, one {# recibida} other {# recibidas}}", { n: extra.returnsIn })}
              </span>
            ) : null}
            {extra?.returnsOut ? (
              <span className="inline-flex items-center gap-1" title={tr("Veces que devolvió trabajo a otro rol")}>
                <CornerUpRight size={12} aria-hidden /> {tr("{n, plural, one {# pedida} other {# pedidas}}", { n: extra.returnsOut })}
              </span>
            ) : null}
          </>
        ) : (
          <span className="text-ink-faint">{perTask ? tr("espera tareas") : tr("espera su turno")}</span>
        )}
      </div>

      {shown.length ? (
        <div className="flex flex-wrap items-center gap-0.5" aria-label={tr("{length} pasos", { length: dots.length })}>
          {dots.length > shown.length ? <span className="mr-1 text-[10px] text-ink-faint">+{dots.length - shown.length}</span> : null}
          {shown.map((d, i) => (
            <span
              key={`${d.step}-${i}`}
              title={tr("Paso {step} · {v2}{v3} · {v4}{v5}", { step: d.step, v2: TOOL_LABEL[d.tool] ?? d.tool, v3: d.fallback ? " (respaldo)" : "", v4: d.ok === null ? "en curso" : d.blocked ? "bloqueado" : d.ok ? "bien" : d.cut ? "cortado" : "falló", v5: d.durationMs ? ` · ${formatDuration(d.durationMs)}` : "" })}
              className={cn(
                "size-2.5 rounded-[2px]",
                d.ok === null ? "animate-pulse bg-accent" : d.blocked ? "bg-danger" : d.ok ? (d.fallback ? "bg-warn" : "bg-ok") : d.cut ? "bg-line-strong" : "bg-danger",
              )}
            />
          ))}
        </div>
      ) : null}

      {extra?.canReturnTo.length ? (
        <p className="text-[11px] text-ink-faint">
          {tr("Puede devolver a")} <span className="text-ink-muted">{[...new Set(extra.canReturnTo)].join(", ")}</span>
        </p>
      ) : null}

      <span className={cn("pointer-events-none absolute bottom-2 hidden items-center gap-1 text-[11px] text-ink-faint group-hover:inline-flex", canChange ? "right-24" : "right-2")}>
        <SquareTerminal size={12} aria-hidden /> {tr("consola")}
      </span>
    </button>
  );
}
