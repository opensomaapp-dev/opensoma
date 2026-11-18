"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Crosshair, Cpu, ExternalLink, MessageCircleQuestion, MessagesSquare, Repeat, Wrench } from "lucide-react";
import { toast } from "sonner";
import { ModelPicker } from "@/components/team/ModelPicker";
import { getTeam } from "@/lib/api/team";
import { runAction } from "@/lib/api/runs";
import { TOOL_CATALOG } from "@/lib/tools";
import type { Tool } from "@/types/run";
import { DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { COLUMNS, columnOf, type Actor, type OfficeWorld } from "@/lib/office/engine";
import { looksOf } from "@/lib/office/draw";
import { RobotAvatar } from "./RobotAvatar";
import { Mazo } from "./Cards";
import { HOLO, HOLO_BOX, HoloDialog, HoloPane, VIOLET } from "./holo";
import { useOfficeLight } from "@/lib/hooks/office-style";
import { achievements, type OfficeStats } from "@/lib/office/stats";
import type { RunCards } from "@/lib/fs/cards-fs";
import { tr, intlLocale } from "@/i18n/text";

/** Con qué herramienta y modelo trabaja un agente: lo del evento o, si no lo dijo, lo último que informó su herramienta. */
export function toolOf(actor: Actor, stats: OfficeStats | null) {
  const seen = stats?.agents[actor.role];
  return { tool: actor.tool ?? seen?.tool ?? null, model: actor.model ?? seen?.model ?? null };
}

/*
 * La ficha de un agente, como un holograma (el mismo estilo que el pizarrón): se abre al tocar un robot o su puesto.
 * Su robot grande flotando, qué está haciendo, con qué herramienta, en qué tarea, las tareas en las que trabajó (al
 * tocar una se abre en el pizarrón), su mazo de cartas (`Cards.tsx`: su clase, su arma, sus poderes y sus objetos) y lo
 * último que hizo. Lo único que cambia de la sesión es la herramienta del agente (`CambiarHerramienta`).
 */

export const STATE: Record<Actor["state"], { label: string; color: string }> = {
  work: { label: tr("Trabajando"), color: "#7cc4ff" },
  idle: { label: tr("Libre"), color: "rgba(190, 240, 250, 0.75)" },
  blocked: { label: tr("Trabado: no pudo con su último paso"), color: "#ff7a7a" },
  sleep: { label: tr("Sin cupo: espera que se renueve su plan"), color: "#f6c945" },
  door: { label: tr("En tu puerta: espera tu aprobación"), color: "#f6c945" },
  party: { label: tr("Festejando"), color: "#8be0a4" },
};
const TASK_COLOR: Record<(typeof COLUMNS)[number], string> = { pending: "#f6d365", running: "#7cc4ff", done: "#8be0a4", blocked: "#ff9a9a" };
const TONE: Record<string, string> = { ok: "#4ade80", bad: "#ff7a7a", warn: "#f6c945" };

export function FichaAgente({
  world,
  actor,
  open,
  onOpenChange,
  onClosed,
  onOpenTask,
  onChat,
  onFix = null,
  onLocate = null,
  stats,
  sessionHref,
  runId = null,
  decks = null,
}: {
  world: OfficeWorld;
  actor: Actor | null;
  stats: OfficeStats | null;
  /** La sesión, si es de esta PC: de ahí salen las cartas del agente (`null`: la demo o la sesión de otra PC). */
  runId?: string | null;
  /** Los mazos de la demo (inventados): van directo, sin pedírselos al servidor. */
  decks?: RunCards["roles"] | null;
  /** «Cómo seguir»: responder su consulta, aprobar o destrabar la sesión (`null`: no hace falta, o es la demo). */
  onFix?: (() => void) | null;
  /** Llevar la cámara a este robot y abrir su terminal (cierra la ficha). */
  onLocate?: ((key: string) => void) | null;
  /** Abre el chat con el agente al costado (`null`: no se puede, en la demo). */
  onChat: ((role: string) => void) | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onClosed?: () => void;
  /** Abre una tarea en el pizarrón. */
  onOpenTask: (id: string) => void;
  sessionHref: string | null;
}) {
  // En la oficina clara la ficha es de hojas de vidrio violeta, sin el marco del holograma
  const [light] = useOfficeLight();
  return (
    <HoloDialog
      id={light ? "ficha-capas" : "ficha"}
      open={open && Boolean(actor)}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={(o) => !o && onClosed?.()}
      width={light ? "w-[min(1180px,calc(100vw-2rem))]" : "w-[min(860px,calc(100vw-2rem))]"}
      frame={!light}
    >
      {actor && <Ficha world={world} actor={actor} stats={stats} onOpenTask={onOpenTask} onChat={onChat} onFix={onFix} onLocate={onLocate} sessionHref={sessionHref} runId={runId} decks={decks} onChanged={() => onOpenChange(false)} />}
    </HoloDialog>
  );
}

function Ficha({
  world,
  actor,
  stats,
  onOpenTask,
  onChat,
  onFix,
  onLocate,
  sessionHref,
  runId,
  decks,
  onChanged,
}: {
  world: OfficeWorld;
  actor: Actor;
  stats: OfficeStats | null;
  /** Le cambiaste la herramienta: se cierra la ficha para ver al robot ir al ascensor. */
  onChanged: () => void;
  runId: string | null;
  decks: RunCards["roles"] | null;
  onOpenTask: (id: string) => void;
  onChat: ((role: string) => void) | null;
  onFix: (() => void) | null;
  onLocate: ((key: string) => void) | null;
  sessionHref: string | null;
}) {
  const { tool, model } = toolOf(actor, stats);
  const color = looksOf(world, actor.role).body;
  const state = STATE[actor.state];
  const current = actor.task ? world.taskInfo[actor.task] : null;
  // Las tareas en las que trabajó su rol, y cuántas ya están hechas
  const tasks = Object.keys(world.tasks).filter((id) => world.taskInfo[id]?.workers.includes(actor.role) || world.taskInfo[id]?.role === actor.role);
  const done = tasks.filter((id) => columnOf(world.tasks[id]) === "done").length;
  const feed = world.feed.filter((f) => f.role === actor.role);
  const [light] = useOfficeLight();

  // Las partes de la ficha (las mismas en los dos estilos; cambia cómo se acomodan)
  const whoEl = (
    <div className="flex flex-col items-center gap-3 text-center">
      <div
        className="relative flex size-[180px] items-end justify-center rounded-full"
        style={{ background: `radial-gradient(circle at 50% 75%, ${color}33, transparent 65%)` }}
      >
        {/* La base de luz donde flota */}
        <div aria-hidden className="absolute bottom-3 h-5 w-28 rounded-[50%]" style={{ background: `radial-gradient(ellipse, ${color}88, transparent 70%)` }} />
        <div className="oficina-holo-float relative pb-4">
          <RobotAvatar world={world} role={actor.role} size={150} />
        </div>
      </div>
      <div>
        <DialogTitle className="oficina-holo-glow text-[22px] font-semibold" style={{ color: HOLO.text }}>
          {actor.key}
        </DialogTitle>
        <DialogDescription className="text-meta" style={{ color: HOLO.muted }}>
          {actor.key !== actor.role ? tr("Rol {role} · trabaja en paralelo", { role: actor.role }) : tr("Integrante del equipo")}
        </DialogDescription>
      </div>
      <span
        className="rounded-full px-3 py-1 text-meta font-semibold"
        style={{ color: state.color, border: `1px solid ${state.color}`, boxShadow: `0 0 12px ${state.color}55` }}
      >
        {state.label}
      </span>
      {/* Chat con el agente: se abre al costado de la escena */}
      <button
        type="button"
        disabled={!onChat}
        onClick={() => onChat?.(actor.role)}
        title={onChat ? tr("Chatear con {role}", { role: actor.role }) : tr("En la demo no se puede chatear")}
        className="mt-1 inline-flex items-center gap-2 rounded-md px-4 py-2 text-ui font-semibold transition-shadow hover:shadow-[0_0_18px_rgba(62,230,240,.45)] disabled:cursor-not-allowed disabled:opacity-40"
        style={{ background: "rgba(62,230,240,0.16)", border: `1px solid ${HOLO.line}`, color: HOLO.text }}
      >
        <MessagesSquare size={15} aria-hidden /> {tr("Chat")}
      </button>
      {/* Dónde está: la cámara va a su robot (y lo sigue) y se abre su terminal */}
      {onLocate && (
        <button
          type="button"
          onClick={() => onLocate(actor.key)}
          className="inline-flex items-center gap-2 rounded-md px-4 py-2 text-ui font-semibold transition-shadow hover:shadow-[0_0_18px_rgba(62,230,240,.45)]"
          style={{ border: `1px solid ${HOLO.soft}`, color: HOLO.text }}
        >
          <Crosshair size={15} aria-hidden /> {tr("Ver en la oficina")}
        </button>
      )}
      {/* Su consulta para vos, tu aprobación o la sesión frenada: se resuelve acá mismo (FR) */}
      {onFix && (actor.asking > 0 || actor.state === "blocked" || actor.state === "door" || world.status !== "running") && (
        <button
          type="button"
          onClick={onFix}
          className="inline-flex items-center gap-2 rounded-md px-4 py-2 text-ui font-semibold"
          style={{ background: "rgba(246,201,69,0.16)", border: "1px solid #f6c945", color: "#ffe9a8" }}
        >
          <MessageCircleQuestion size={15} aria-hidden />
          {actor.asking > 0 ? tr("Responder su consulta") : actor.state === "door" ? tr("Aprobar o pedir cambios") : tr("Cómo seguir")}
        </button>
      )}
    </div>
  );
  const statsEl = (
    <dl className="grid gap-3 sm:grid-cols-2">
      <Stat label={tr("Herramienta y modelo")}>
        <span className="flex items-center gap-1.5">
          <Wrench size={13} aria-hidden /> {tool ?? "—"}
        </span>
        <span className="mt-0.5 flex items-center gap-1.5" style={{ color: model ? HOLO.text : HOLO.muted }}>
          <Cpu size={13} aria-hidden /> {model ?? tr("la herramienta no informa el modelo")}
        </span>
        {runId ? <CambiarHerramienta key={`${actor.role}:${tool ?? ""}`} runId={runId} role={actor.role} tool={tool} model={model} onChanged={onChanged} /> : null}
      </Stat>
      <Stat label={tr("Tarea ahora")}>
        {actor.task ? (
          <button type="button" onClick={() => onOpenTask(actor.task!)} className="text-left hover:underline">
            <span className="font-mono text-meta" style={{ color: TASK_COLOR[columnOf(world.tasks[actor.task] ?? "pending")] }}>
              {actor.task}
            </span>
            <span className="block">{current?.title ?? ""}</span>
          </button>
        ) : (
          "—"
        )}
      </Stat>
      <Stat label={tr("Tareas en las que trabajó")}>
        <span className="text-[20px] font-semibold tabular-nums">{tasks.length}</span>
        <span className="ml-2 text-meta" style={{ color: HOLO.muted }}>
          {done === 1 ? tr("1 hecha") : tr("{done} hechas", { done })}
        </span>
      </Stat>
      <Stat label={tr("Consultas para vos")}>
        {actor.asking > 0 ? (
          <span className="inline-flex items-center gap-1.5" style={{ color: "#f6c945" }}>
            <MessageCircleQuestion size={14} aria-hidden /> {actor.asking === 1 ? tr("1 sin responder") : tr("{asking} sin responder", { asking: actor.asking })}
          </span>
        ) : (
          tr("Ninguna")
        )}
      </Stat>
    </dl>
  );
  const deckEl = <Mazo runId={runId} role={actor.role} tool={tool} model={model} decks={decks} logros={achievements(world, stats).filter((a) => a.role === actor.role)} />;
  const lastEl = (
    <section className="flex flex-col gap-1 rounded-md p-3" style={HOLO_BOX}>
      <h4 className="text-meta font-semibold uppercase tracking-wider" style={{ color: HOLO.muted }}>
        {tr("Lo último que hizo")}
      </h4>
      <p className="break-words text-ui">{actor.last ?? tr("Todavía nada.")}</p>
    </section>
  );
  const tasksEl = tasks.length > 0 && (
      <section className="flex flex-col gap-2">
        <h4 className="text-meta font-semibold uppercase tracking-wider" style={{ color: HOLO.muted }}>
          {tr("Sus tareas")}
        </h4>
        <ul className="flex flex-wrap gap-2">
          {tasks.map((id) => {
            const c = TASK_COLOR[columnOf(world.tasks[id])];
            return (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => onOpenTask(id)}
                  title={world.taskInfo[id]?.title ?? id}
                  className="max-w-[260px] truncate rounded-md px-2.5 py-1 text-left text-meta hover:bg-[rgba(62,230,240,0.1)]"
                  style={{ border: `1px solid ${c}55`, boxShadow: `inset 3px 0 0 ${c}` }}
                >
                  <span className="font-mono" style={{ color: c }}>
                    {id}
                  </span>{" "}
                  {world.taskInfo[id]?.title ?? ""}
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    );
  const feedEl = (
    <section className="flex flex-col gap-2 rounded-md p-3" style={HOLO_BOX}>
      <h4 className="text-meta font-semibold uppercase tracking-wider" style={{ color: HOLO.muted }}>
        {tr("Su historial")}
      </h4>
      {feed.length === 0 ? (
        <p className="text-ui" style={{ color: HOLO.muted }}>
          {tr("Todavía no pasó nada.")}
        </p>
      ) : (
        <ol className="oficina-holo-scroll flex max-h-56 flex-col gap-1.5 overflow-y-auto pr-1">
          {feed.map((f, i) => (
            <li key={i} className="flex gap-2 text-meta">
              <span className="mt-1.5 inline-block size-1.5 shrink-0 rounded-full" style={{ background: TONE[f.tone] ?? HOLO.muted }} aria-hidden />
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
  );
  const linkEl = sessionHref && (
      <Link href={sessionHref} className="inline-flex w-fit items-center gap-1 text-meta hover:underline" style={{ color: HOLO.text }}>
        {tr("Ir a la sesión")} <ExternalLink size={12} aria-hidden />
      </Link>
    );

  // En la oficina clara: tres hojas de vidrio violeta, una delante de la otra y apenas giradas (quién es, qué hace,
  // y su mazo con su historial)
  if (light)
    return (
      <div className="oficina-holo-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-7 py-8" style={{ perspective: "1700px", ...VIOLET }}>
        <div className="ficha-capas grid items-start gap-5 lg:grid-cols-[230px_minmax(0,1fr)_minmax(0,330px)]">
          <HoloPane depth={2} className="flex flex-col items-center gap-3 p-5 text-center">
            {whoEl.props.children}
          </HoloPane>
          <HoloPane depth={1} className="flex min-w-0 flex-col gap-4 p-5">
            {statsEl}
            {lastEl}
            {tasksEl}
            {linkEl}
          </HoloPane>
          <HoloPane depth={0} className="flex min-w-0 flex-col gap-4 p-5">
            {deckEl}
            {feedEl}
          </HoloPane>
        </div>
      </div>
    );

  return (
    <div className="oficina-holo-scroll relative min-h-0 flex-1 overflow-y-auto">
      <div className="grid gap-5 p-6 pr-12 sm:grid-cols-[200px_minmax(0,1fr)]">
        {whoEl}
        <div className="flex min-w-0 flex-col gap-4">
          {statsEl}
          {deckEl}
          {lastEl}
          {tasksEl}
          {feedEl}
          {linkEl}
        </div>
      </div>
    </div>
  );
}

/**
 * Cambiar la herramienta y el modelo del agente **en esta sesión** (el equipo no se toca), desde su ficha: la misma
 * acción que «Cambiar» en la pantalla de la sesión (`changeRunRole`). Vale desde su próximo paso; si está trabajando
 * ahora, el motor avisa que hay que esperar a que termine. En el juego, el robot va al ascensor y vuelve con otro
 * modelo y otro color (`role_changed` en `engine.ts`).
 */
function CambiarHerramienta({ runId, role, tool, model, onChanged }: { runId: string; role: string; tool: string | null; model: string | null; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [nextTool, setNextTool] = useState<string>(tool && tool !== "ollama" ? tool : "claude-code");
  const [nextModel, setNextModel] = useState(model ?? "");
  const [busy, setBusy] = useState(false);
  const team = useQuery({ queryKey: ["team"], queryFn: getTeam, staleTime: 60_000, enabled: open });
  const installed = team.data?.available.tools ?? {};
  // Solo las instaladas que pueden tener un rol (y la actual, aunque no esté)
  const options = TOOL_CATALOG.filter((t) => t.status !== "consola" && t.id !== "ollama" && (installed[t.id] || t.id === nextTool));

  async function save() {
    setBusy(true);
    try {
      await runAction(runId, { action: "role", role, tool: nextTool, model: nextModel || null, rerun: false });
      toast.success(tr("{id} usa la herramienta nueva desde su próximo paso", { id: role }));
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="oficina-holo-item mt-2 inline-flex items-center gap-1.5 rounded px-2 py-1 text-meta" style={{ ...HOLO_BOX, color: HOLO.line }}>
        <Repeat size={12} aria-hidden /> {tr("Cambiar herramienta")}
      </button>
    );
  }
  return (
    <form
      className="mt-2 flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label className="flex flex-col gap-1 text-meta" style={{ color: HOLO.muted }}>
        {tr("Herramienta")}
        <select className="h-control rounded border border-line-strong bg-surface px-2 text-ui text-ink" value={nextTool} onChange={(e) => (setNextTool(e.target.value), setNextModel(""))} autoFocus>
          {options.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
              {t.status === "experimental" ? " (experimental)" : ""}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-meta" style={{ color: HOLO.muted }}>
        {tr("Modelo")}
        <ModelPicker tool={nextTool as Tool} value={nextModel} onChange={setNextModel} size="md" />
      </label>
      <p className="text-meta" style={{ color: HOLO.muted }}>
        {tr("Solo para esta sesión: el equipo no cambia.")}
      </p>
      <div className="flex gap-2">
        <button type="submit" disabled={busy || (nextTool === tool && (nextModel || null) === (model ?? null))} className="oficina-holo-item rounded px-3 py-1 text-meta font-semibold disabled:opacity-50" style={{ ...HOLO_BOX, color: HOLO.line }}>
          {tr("Cambiar")}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="rounded px-3 py-1 text-meta" style={{ color: HOLO.muted }}>
          {tr("Cancelar")}
        </button>
      </div>
    </form>
  );
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-md p-3" style={HOLO_BOX}>
      <dt className="text-meta" style={{ color: HOLO.muted }}>
        {label}
      </dt>
      <dd className="mt-0.5 text-ui">{children}</dd>
    </div>
  );
}
