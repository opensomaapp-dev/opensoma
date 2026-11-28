"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  CircleDot,
  CornerDownLeft,
  FileDiff,
  FileText,
  FlaskConical,
  HelpCircle,
  MessageSquare,
  PauseCircle,
  Play,
  RotateCcw,
  Wrench,
  X,
  BatteryLow,
  Hourglass,
  Square,
  GitPullRequest,
  Hand,
  Undo2,
  ChevronRight,
  CircleSlash,
  Eye,
  Loader2,
  Pencil,
  Search,
  SquareTerminal,
  Route,
  Flame, UserRound, UploadCloud, Handshake } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { getRunDiff, runAction, publishRun } from "@/lib/api/runs";
import { cn } from "@/lib/utils";
import { floorLabel } from "@/lib/floor-names";
import { TOOL_NAMES } from "@/lib/tools";
import { specLabel } from "@/lib/spec";
import type { RunEvent, RunState, Tool } from "@/types/run";
import { type RoleLive, useRoles, useRunStream } from "./use-run-stream";
import { CodePanel } from "./CodePanel";
import { TaskDetailDialog } from "./TaskDetailDialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Markdown } from "@/components/ui/markdown";
import { ToolLimitsBanner } from "./ToolLimitsBanner";
import { ToolIcon } from "./ToolIcon";
import { ExchangesDialog } from "./ExchangesDialog";
import { ModelSwitchesDialog, switchesSummary } from "./ModelSwitchesDialog";
import { ConsumptionDialog, consumptionHeadline, useRunConsumption } from "./ConsumptionDialog";
import { StepControl } from "./StepControl";
import { DeleteRunButton } from "./DeleteRunButton";
import { PersonQuestions } from "./PersonQuestions";
import { workingMs } from "@opensoma/run/run-time.mjs";
import { TeamBoard } from "./TeamBoard";
import { RecoveryPanel } from "./RecoveryPanel";
import { VerEnLaOficina } from "@/components/office/ViewInOffice";
import { TaskList } from "./TaskList";
import { Loading } from "@/components/feedback/Loading";
import {
  RunStatusBadge,
  formatClock,
  formatDuration,
} from "./run-parts";
import { tr } from "@/i18n/text";

export function RunLive({ id }: { id: string }) {
  const router = useRouter();
  const { state, events, cliLog, report, error, refresh, stale, startFailed, canRetryStart } = useRunStream(id);
  const [codeTask, setCodeTask] = useState<string | null>(null);
  const [detailTask, setDetailTask] = useState<string | null>(null);
  const [view, setView] = useView();
  const roles = useRoles(state, events);
  const now = useNow(state?.status === "running");
  // Aprobaste, pediste cambios, retomaste o detuviste: la pantalla queda bloqueada («Aplicando tu decisión») hasta que
  // **cambia lo que la sesión espera**. El equipo tarda unos segundos en arrancar o en cortar, y en ese rato los
  // botones seguían ahí como si no hubiera pasado nada (se podía tocar dos veces). A los 40 s se saca igual
  const waitingFor = state ? `${state.status}|${state.gate?.key ?? ""}|${stale}` : "";
  const [applying, setApplying] = useState<string | null>(null);
  if (applying !== null && applying !== waitingFor) setApplying(null);
  useEffect(() => {
    if (applying === null) return;
    const timer = setTimeout(() => setApplying(null), 40_000);
    return () => clearTimeout(timer);
  }, [applying]);
  /** Lo que avisan los botones al terminar bien. `wait`: lo que hiciste cambia la marcha de la sesión. */
  const acted = (wait?: boolean) => {
    refresh();
    if (wait) setApplying(waitingFor);
  };

  if (!state) {
    return (
      <div className="h-full overflow-auto p-6">
        <BackLink />
        {startFailed ? (
          <StartFailed id={id} error={startFailed} cliLog={cliLog} canRetry={canRetryStart} onDone={refresh} onDeleted={() => router.push("/sessions")} />
        ) : cliLog ? (
          <section className="mt-4 rounded-container border border-line bg-panel p-4">
            <h2 className="text-[15px] font-semibold text-ink">{tr("La sesión está arrancando…")}</h2>
            <p className="mt-1 text-ui text-ink-muted">{tr("Salida del CLI hasta ahora:")}</p>
            <pre className="mt-3 max-h-96 overflow-auto whitespace-pre-wrap break-words rounded bg-surface-sunk p-3 font-mono text-[12px] text-ink">{cliLog}</pre>
          </section>
        ) : (
          <p className="mt-4 text-ui text-ink-muted">{error ?? tr("Cargando sesión…")}</p>
        )}
      </div>
    );
  }

  // Tiempo trabajando de verdad: sin las pausas (detenida, bloqueada, esperando aprobación)
  const elapsed = workingMs(events, { live: state.status === "running" && !stale, now });

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-[1400px] flex-col gap-4 p-4 sm:p-6">
        <header className="flex flex-col gap-3">
          <BackLink />
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <RunStatusBadge status={state.status} />
                <span className="font-mono text-meta text-ink-faint">{state.id}</span>
                <span className="text-meta text-ink-faint">
                  {!state.branch
                    ? tr("escribe en la carpeta del proyecto (con versiones propias)")
                    : state.mode === "worktrees"
                      ? tr("rama {branch} (copias aparte)", { branch: state.branch })
                      : state.branch !== state.baseBranch
                        ? tr("escribe en el proyecto · rama {branch} (desde {baseBranch})", { branch: state.branch, baseBranch: state.baseBranch })
                        : tr("escribe en el proyecto · rama {branch}", { branch: state.branch })}
                </span>
              </div>
              <OrderSummary order={state.order} />
              {state.continuesFrom ? (
                <p className="mt-1 text-meta text-ink-muted">
                  {tr("Continúa lo que hizo")}{" "}
                  <Link href={`/sessions/${state.continuesFrom.id}`} className="text-accent hover:underline">
                    «{state.continuesFrom.order.slice(0, 80)}»
                  </Link>
                  {state.continuesFrom.team ? " " + tr("(equipo {team})", { team: state.continuesFrom.team }) : ""}
                </p>
              ) : null}
              {state.projectTask ? (
                <p className="mt-1 text-meta text-ink-muted">
                  {tr("Trabaja la tarea del proyecto")} <span className="font-mono">{state.projectTask.id}</span>
                  {state.projectTask.title ? " · " + state.projectTask.title : ""}
                  {" — "}
                  {state.projectTask.doneAt ? (
                    <span className="text-ok">{tr("ya se dio por terminada en el tablero del proyecto")}</span>
                  ) : state.projectTask.error ? (
                    <span className="text-warn">{tr("no se pudo dar por terminada ({error}): terminala desde Pisos", { error: state.projectTask.error })}</span>
                  ) : (
                    tr("al terminar, se da por hecha sola")
                  )}
                </p>
              ) : null}
              {state.integration ? (
                <p className="mt-1 text-meta text-ink-muted">
                  {tr("Acá se juntó lo que hicieron los ítems {list}. No la hizo un equipo: lanzá otra sesión que parta de esta para verificar todo junto, o publicala para las otras PCs.", { list: state.integration.fronts.join(", ") })}
                </p>
              ) : null}
              {state.imported ? (
                <p className="mt-1 text-meta text-ink-muted">
                  {tr("Esta sesión se hizo en {from}. Acá está su resultado, para que otra sesión parta de él: no se retoma en esta PC.", { from: state.imported.from.floor ?? state.imported.from.account ?? tr("otra PC") })}
                </p>
              ) : null}
              {state.spec?.value ? (
                <p className="mt-1 text-meta text-ink-muted">
                  {tr("Especificación:")}{" "}
                  {state.spec.kind === "text" ? (
                    <TextDialogButton title={tr("Especificación")} text={state.spec.value} label={tr("texto adjunto · ver")} />
                  ) : state.spec.kind === "file" ? (
                    <code className="font-mono">{state.spec.value.split(/\r?\n/).filter((l) => l.trim()).join(", ")}</code>
                  ) : (
                    <a href={state.spec.value} target="_blank" rel="noreferrer" className="text-accent hover:underline">
                      {state.specTitle ? tr("Notion · {specTitle}", { specTitle: state.specTitle }) : specLabel(state.spec)}
                    </a>
                  )}
                </p>
              ) : null}
            </div>
            <VerEnLaOficina runId={id} />
            {/* Terminada, con su rama y hecha en esta PC: se puede publicar para que otra PC parta de ella */}
            {state.status === "done" && !state.imported && state.branch?.startsWith("feature/") ? <PublishButton id={id} item={state.projectTask?.id ?? null} /> : null}
            {["failed", "stopped", "blocked"].includes(state.status) ||
            stale ||
            (state.status === "done" && Object.values(state.tasks).some((t) => t.status !== "done")) ? (
              <ResumeButton id={id} onDone={acted} />
            ) : null}
            {(state.status === "running" && !stale) || state.status === "waiting_approval" ? (
              <StopButton id={id} onDone={acted} />
            ) : (
              <DeleteRunButton id={id} branch={state.branch} working={false} onDone={() => router.push("/sessions")} />
            )}
            {uniqueLinks(state.deliverables ?? []).map((d) => (
              <a key={d.value} href={d.value} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "secondary" })} title={tr("Entregado por {role}", { role: d.role })}>
                <FileText aria-hidden /> {/\/pull\/\d+/.test(d.value) ? tr("Ver pull request") : tr("Ver entrega")}
              </a>
            ))}
          </div>
          {stale ? (
            <div className="rounded border border-danger bg-danger-tint px-3 py-2 text-ui text-danger" role="alert">
              <p className="font-medium">{tr("La sesión se cortó: figura trabajando, pero el proceso que la corría ya no existe.")}</p>
              <p className="mt-1 text-ink">{tr("Lo hecho hasta ahora está guardado. Apretá Retomar y sigue desde el último paso terminado.")}</p>
              {cliLog ? (
                <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded bg-surface-sunk p-2 font-mono text-[11px] text-ink-muted">
                  {cliLog.trim().split("\n").slice(-12).join("\n")}
                </pre>
              ) : null}
            </div>
          ) : null}
          {/* Frenada (o «nada pendiente»): qué pasó y cómo destrabarla sin perder lo hecho */}
          {(["failed", "stopped", "blocked"].includes(state.status) && !stale) || (state.status === "done" && state.nothingPending) ? (
            <RecoveryPanel state={state} roles={roles} onDone={acted} />
          ) : state.reason && state.status !== "running" && state.status !== "waiting_approval" ? (
            <p
              className={cn(
                "rounded border px-3 py-2 text-ui",
                state.status === "done" ? "border-ok bg-ok-tint text-ok" : "border-danger bg-danger-tint text-danger",
              )}
            >
              {state.reason}
            </p>
          ) : null}
        </header>

        <StepControl runId={id} events={events} active={state.status === "running" && !stale} />

        {state.status === "waiting_approval" && state.gate ? <GatePanel state={state} onDone={acted} /> : null}
        {applying !== null ? <Applying /> : null}

        <PersonQuestions runId={id} events={events} />

        <nav className="grid grid-cols-1 gap-2 sm:grid-cols-3" aria-label={tr("Secciones de la sesión")} data-run-sections>
          {(
            [
              ["vivo", tr("En vivo"), tr("Equipo, tareas y actividad"), <Play key="v" size={18} aria-hidden />],
              ["cambios", tr("Cambios"), tr("Lo que modificó el equipo, por tarea"), <FileDiff key="c" size={18} aria-hidden />],
              ["entrega", tr("Entrega"), report ? tr("El informe final de la sesión") : tr("Aparece cuando la sesión termina"), <FileText key="e" size={18} aria-hidden />],
            ] as [View, string, string, React.ReactNode][]
          ).map(([v, label, hint, icon]) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              disabled={v === "entrega" && !report}
              aria-current={view === v ? "true" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-container border px-4 py-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                view === v ? "border-accent bg-accent-tint text-accent-text" : "border-line bg-panel text-ink-muted hover:border-line-strong hover:text-ink",
              )}
            >
              {icon}
              <span className="min-w-0">
                <span className={cn("block text-[15px] font-semibold", view === v ? "text-ink" : "")}>{label}</span>
                <span className="block truncate text-meta text-ink-faint">{hint}</span>
              </span>
            </button>
          ))}
        </nav>

        {view === "cambios" ? (
          <>
            <ReviewerBanner runId={id} />
            <CodePanel state={state} selected={codeTask} onSelect={setCodeTask} />
          </>
        ) : view === "entrega" && report ? (
          <DeliveryReport report={report} />
        ) : (
          <>
            <Metrics state={state} events={events} elapsedMs={elapsed} />

            <ToolLimitsBanner />
            <TeamBoard roles={roles} state={state} events={events} now={now} />

            <TaskList
              state={state}
              events={events}
              onOpenTask={setDetailTask}
              onOpenCode={(task) => {
                setCodeTask(task);
                setView("cambios");
              }}
            />
            <ActivityFeed events={events} roles={roles} />
          </>
        )}

        <TaskDetailDialog
          runId={id}
          taskId={detailTask}
          onClose={() => setDetailTask(null)}
          onShowCode={(task) => {
            setCodeTask(task);
            setView("cambios");
          }}
        />
      </div>
    </div>
  );
}

type View = "vivo" | "cambios" | "entrega";

/** Sección abierta de la corrida (En vivo, Cambios, Entrega), en la dirección (?vista=) para volver o compartir. */
function useView(): [View, (v: View) => void] {
  const [view, setState] = useState<View>(() => {
    if (typeof window === "undefined") return "vivo";
    const v = new URLSearchParams(window.location.search).get("vista");
    return v === "cambios" || v === "entrega" ? v : "vivo";
  });
  const set = (v: View) => {
    setState(v);
    const url = new URL(window.location.href);
    if (v === "vivo") url.searchParams.delete("vista");
    else url.searchParams.set("vista", v);
    window.history.replaceState(window.history.state, "", url);
    document.querySelector("[data-run-sections]")?.scrollIntoView({ block: "nearest" });
  };
  return [view, set];
}

/** Texto sin formato markdown (para el resumen de una línea): sin #, viñetas ni **. */
const plain = (md: string) =>
  md
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*(?:[-*]|\d+\.)\s+/gm, "")
    .replace(/\*\*([^*]+)\*\*|`([^`]+)`/g, "$1$2")
    .replace(/\s+/g, " ")
    .trim();

/**
 * El pedido de la corrida: corto, en una línea; si es largo o tiene formato (una entrevista, una especificación
 * pegada), un botón lo abre completo y legible en una ventana.
 */
function OrderSummary({ order }: { order: string }) {
  const long = order.length > 220 || order.includes("\n");
  if (!long) return <p className="mt-2 max-w-4xl text-[15px] leading-6 text-ink">{order}</p>;
  return (
    <div className="mt-2 flex max-w-4xl flex-col items-start gap-1">
      <p className="line-clamp-2 text-[15px] leading-6 text-ink">{plain(order)}</p>
      <TextDialogButton title={tr("El pedido")} text={order} label={tr("Ver el pedido completo")} />
    </div>
  );
}

function TextDialogButton({ title, text, label }: { title: string; text: string; label: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1 text-meta font-medium text-accent hover:underline">
        <FileText size={13} aria-hidden /> {label}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[85vh] flex-col sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{tr("Lo que recibió el equipo al empezar la sesión.")}</DialogDescription>
          </DialogHeader>
          {/* Solo se desplaza el texto: el título y los botones quedan a la vista */}
          <div className="min-h-0 flex-1 overflow-y-auto pr-1">
            <Markdown text={text} className="text-[15px] leading-7 text-ink" />
          </div>
          <DialogFooter>
            <Button
              variant="secondary"
              onClick={async () => {
                await navigator.clipboard.writeText(text);
                toast.success(tr("Copiado"));
              }}
            >
              {tr("Copiar")}
            </Button>
            <Button onClick={() => setOpen(false)}>{tr("Cerrar")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Acceso al Revisor: la entrega como documentos para leer, comentar y corregir. */
function ReviewerBanner({ runId }: { runId: string }) {
  return (
    <section className="flex flex-wrap items-center gap-3 rounded-container border border-accent bg-panel p-4">
      <Eye size={20} className="text-accent" aria-hidden />
      <div className="min-w-0 flex-1">
        <h2 className="text-[15px] font-semibold text-ink">{tr("Revisá la entrega en el Revisor")}</h2>
        <p className="text-ui text-ink-muted">
          {tr("Cada archivo como se lee de verdad, con lo nuevo resaltado. Comentás párrafos o líneas, corregís vos mismo si querés, y con un botón el equipo recibe una tarea por archivo.")}
        </p>
      </div>
      <Link href={`/sessions/${encodeURIComponent(runId)}/revision`} className={buttonVariants()}>
        <Eye aria-hidden /> {tr("Abrir el Revisor")}
      </Link>
    </section>
  );
}

function BackLink() {
  return (
    <Link href="/sessions" className="inline-flex w-fit items-center gap-1 text-ui text-ink-muted hover:text-ink">
      <ArrowLeft size={14} aria-hidden /> {tr("Sesiones")}
    </Link>
  );
}

/** Reloj que avanza solo mientras la corrida trabaja (para tiempo transcurrido). */
function useNow(live: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [live]);
  return now;
}

// ─── Métricas ───────────────────────────────────────────────────────────────

function Metrics({ state, events, elapsedMs }: { state: RunState; events: RunEvent[]; elapsedMs: number }) {
  const [detail, setDetail] = useState<"questions" | "returns" | "switches" | "consumo" | null>(null);
  const sw = switchesSummary(events);
  // Consumo según lo que informa cada herramienta (tokens y créditos; sin dólares: con los planes no hay costo por uso)
  const consumption = useRunConsumption(state.id, state.status === "running");
  const consumo = consumptionHeadline(consumption.data);
  const tasks = Object.values(state.tasks);
  const loops = events.filter((e) => e.type === "handoff").length;
  const questions = events.filter((e) => e.type === "question").length;
  const verifies = events.filter((e): e is Extract<RunEvent, { type: "verify" }> => e.type === "verify");
  const lastVerify = verifies.at(-1);
  const verifyCmd = state.teamSnapshot?.verify;
  const items = [
    { label: tr("Consumo"), value: consumo.value, hint: consumo.hint, open: "consumo" as const },
    { label: tr("Tiempo"), value: formatDuration(elapsedMs), hint: tr("{length} pasos de agentes", { length: state.steps.length }) },
    { label: tr("Tareas integradas"), value: `${tasks.filter((t) => t.status === "done").length} / ${tasks.length}`, hint: tasks.some((t) => t.status === "blocked") ? tr("{length} bloqueadas", { length: tasks.filter((t) => t.status === "blocked").length }) : tr("sin bloqueos") },
    {
      label: tr("Tests del proyecto"),
      value: !verifyCmd ? "—" : lastVerify ? (lastVerify.ok ? "Pasan" : "Fallan") : "Pendiente",
      hint: !verifyCmd ? tr("sin comando configurado") : tr("{length} ok · {length2} fallas corregidas", { length: verifies.filter((v) => v.ok).length, length2: verifies.filter((v) => !v.ok).length }),
    },
    { label: tr("Devoluciones"), value: String(loops), hint: loops ? tr("revisión o tests pidieron cambios · ver detalle") : tr("todo aprobado de entrada"), open: loops ? ("returns" as const) : null },
    { label: tr("Consultas"), value: String(questions), hint: questions ? tr("entre agentes del equipo · ver detalle") : tr("nadie necesitó preguntar"), open: questions ? ("questions" as const) : null },
    {
      label: tr("Cambios de modelo"),
      value: String(sw.changes),
      hint: sw.changes
        ? tr("{fallbackSteps} paso(s) en respaldo · ver detalle", { fallbackSteps: sw.fallbackSteps })
        : sw.waits
          ? tr("{waits} espera(s) o reintento(s) · ver detalle", { waits: sw.waits })
          : tr("cada rol usó su herramienta"),
      // Siempre se puede abrir: sin cambios también es evidencia
      open: "switches" as const,
    },
  ];
  return (
    <section aria-label={tr("Métricas")} className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
      {items.map((m) => {
        const body = (
          <>
            <div className="text-meta text-ink-muted">{m.label}</div>
            <div className="mt-0.5 text-[20px] font-semibold leading-7 text-ink tabular-nums">{m.value}</div>
            <div className="text-meta text-ink-faint">{m.hint}</div>
          </>
        );
        const open = "open" in m ? m.open : null;
        return open ? (
          <button
            key={m.label}
            type="button"
            onClick={() => setDetail(open)}
            className="rounded-container border border-line bg-panel px-3 py-2.5 text-left hover:border-line-strong hover:bg-surface-hover"
            aria-label={`${m.label}: ${m.value}. Ver detalle`}
          >
            {body}
          </button>
        ) : (
          <div key={m.label} className="rounded-container border border-line bg-panel px-3 py-2.5">
            {body}
          </div>
        );
      })}
      {detail === "switches" ? (
        <ModelSwitchesDialog runId={state.id} events={events} open onOpenChange={(o) => !o && setDetail(null)} />
      ) : detail === "consumo" ? (
        <ConsumptionDialog runId={state.id} open onOpenChange={(o) => !o && setDetail(null)} />
      ) : detail ? (
        <ExchangesDialog kind={detail} events={events} open onOpenChange={(o) => !o && setDetail(null)} />
      ) : null}
    </section>
  );
}

// ─── Tareas ─────────────────────────────────────────────────────────────────

// ─── Actividad ──────────────────────────────────────────────────────────────

type StepGroup = {
  kind: "step";
  step: number;
  role: string;
  task: string | null;
  tool: Tool;
  model: string | null;
  fallback: boolean;
  at: string;
  finished: Extract<RunEvent, { type: "step_finished" }> | null;
  actions: Extract<RunEvent, { type: "activity" }>[];
};
type FeedItem = StepGroup | { kind: "event"; event: RunEvent };

/** Ícono según lo que hizo el agente (ver, buscar, correr un comando, editar) o si es un mensaje. */
function actionIcon(a: Extract<RunEvent, { type: "activity" }>) {
  if (a.kind === "text") return <MessageSquare size={12} aria-hidden />;
  const t = a.text.toLowerCase();
  if (/^(view|read|ver|leer|cat |open)/.test(t)) return <Eye size={12} aria-hidden />;
  if (/search|grep|glob|find|busc|list/.test(t)) return <Search size={12} aria-hidden />;
  if (/^(edit|write|apply|patch|creat|update|escrib)/.test(t)) return <Pencil size={12} aria-hidden />;
  if (/run|command|shell|bash|powershell|exec|mvnw|npm |git /.test(t)) return <SquareTerminal size={12} aria-hidden />;
  return <Wrench size={12} aria-hidden />;
}

/**
 * Lo que va pasando en la corrida, agrupado por paso: cada paso con su encabezado (rol, tarea, herramienta, cómo
 * terminó, cuánto tardó) y sus acciones adentro; los hitos (tareas, devoluciones, tests, aprobaciones, límites)
 * intercalados en orden. El paso en curso se ve abierto; los terminados, cerrados con su resumen.
 */
/** La actividad en vivo de la sesión. `bare`: sin marco ni alto fijo (la consola holográfica de la Oficina la usa adentro de la suya). */
export function ActivityFeed({ events, roles, bare = false }: { events: RunEvent[]; roles: RoleLive[]; bare?: boolean }) {
  const [filter, setFilter] = useState<string>("todos");
  const [showText, setShowText] = useState(true);
  const [onlyMilestones, setOnlyMilestones] = useState(false);
  const [toggled, setToggled] = useState<Set<number>>(new Set());
  const now = useNow(true);
  const toolOf = useMemo(() => new Map(roles.map((r) => [r.id, r.tool])), [roles]);

  const items = useMemo(() => {
    const groups = new Map<number, StepGroup>();
    const out: FeedItem[] = [];
    for (const e of events) {
      if (e.type === "run_started") continue;
      if (e.type === "step_started") {
        const g: StepGroup = { kind: "step", step: e.step, role: e.role, task: e.task, tool: e.tool, model: e.model ?? null, fallback: Boolean(e.fallback), at: e.at, finished: null, actions: [] };
        groups.set(e.step, g);
        out.push(g);
        continue;
      }
      if (e.type === "activity") {
        groups.get(e.step)?.actions.push(e);
        continue;
      }
      if (e.type === "step_finished" && groups.has(e.step)) {
        groups.get(e.step)!.finished = e;
        continue;
      }
      out.push({ kind: "event", event: e });
    }
    return out;
  }, [events]);

  const visible = items
    .filter((it) => {
      if (filter === "todos") return true;
      if (it.kind === "step") return it.role === filter;
      const e = it.event;
      return "role" in e ? e.role === filter : e.type === "handoff" ? e.from === filter || e.to === filter : false;
    })
    .slice(-200)
    .reverse();

  return (
    <section aria-label={tr("Actividad")} className={cn("flex flex-col", bare ? "min-h-0 flex-1" : "min-h-[420px] rounded-container border border-line bg-panel")}>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        {bare ? <span className="mr-auto" /> : <h2 className="mr-auto text-[15px] font-semibold text-ink">{tr("Actividad en vivo")}</h2>}
        <label className="flex items-center gap-1.5 text-meta text-ink-muted" title={tr("Solo los pasos y los hitos, sin cada acción")}>
          <input type="checkbox" checked={onlyMilestones} onChange={(e) => setOnlyMilestones(e.target.checked)} />
          {tr("solo hitos")}
        </label>
        <label className="flex items-center gap-1.5 text-meta text-ink-muted">
          <input type="checkbox" checked={showText} onChange={(e) => setShowText(e.target.checked)} />
          {tr("mensajes")}
        </label>
        <select value={filter} onChange={(e) => setFilter(e.target.value)} className="h-7 rounded border border-line-strong bg-surface px-2 text-meta text-ink" aria-label={tr("Filtrar por rol")}>
          <option value="todos">{tr("Todos los roles")}</option>
          {roles.map((r) => (
            <option key={r.id} value={r.id}>
              {r.id}
            </option>
          ))}
        </select>
      </div>
      <ol className={cn("flex flex-1 flex-col gap-1.5 overflow-auto p-2", bare ? "min-h-0" : "max-h-[720px]")}>
        {visible.length === 0 ? <li className="px-2 py-3 text-ui text-ink-faint">{tr("Todavía no hay actividad.")}</li> : null}
        {visible.map((it, i) => {
          if (it.kind === "event") {
            const e = it.event;
            return (
              <EventRow
                key={`e-${e.at}-${i}`}
                event={e}
                tool={e.type === "tool_limit" || e.type === "tool_no_session" || e.type === "tool_idle" || e.type === "tool_slow" || e.type === "tool_failed" || e.type === "console_storm" || e.type === "consumption_alert" ? e.tool : "role" in e && e.role ? toolOf.get(e.role) : undefined}
              />
            );
          }
          const g = it;
          const running = !g.finished;
          // El paso en curso, abierto; los terminados, cerrados (salvo que se toquen)
          const open = !onlyMilestones && (toggled.has(g.step) ? !running : running);
          const actions = g.actions.filter((a) => showText || a.kind !== "text");
          const recent = running && !toggled.has(g.step) ? actions.slice(-8) : actions;
          const f = g.finished;
          return (
            <li key={`s-${g.step}-${g.at}`} className={cn("rounded border", running ? "border-accent bg-accent-tint/20" : f?.cut ? "border-dashed border-line-strong" : f && !f.ok ? "border-danger/50" : "border-line")}>
              <button
                type="button"
                onClick={() =>
                  setToggled((s) => {
                    const n = new Set(s);
                    if (n.has(g.step)) n.delete(g.step);
                    else n.add(g.step);
                    return n;
                  })
                }
                className="flex w-full flex-wrap items-center gap-2 px-3 py-2 text-left text-meta"
                aria-expanded={open}
              >
                <ChevronRight size={14} className={cn("shrink-0 text-ink-faint transition-transform", open && "rotate-90")} aria-hidden />
                {running ? (
                  <Loader2 size={14} className="animate-spin text-accent-text" aria-label={tr("en curso")} />
                ) : f?.ok ? (
                  <Check size={14} className="text-ok" aria-label={tr("terminó bien")} />
                ) : f?.cut ? (
                  <CircleSlash size={14} className="text-ink-faint" aria-label={tr("cortado")} />
                ) : (
                  <X size={14} className="text-danger" aria-label={tr("falló")} />
                )}
                <span className="font-semibold text-ink">{g.role}</span>
                {g.task ? <span className="rounded bg-neutral-tint px-1.5 font-mono text-[11px] text-ink-muted">{g.task}</span> : null}
                <ToolBadgeInline tool={g.tool} model={g.model} />
                {g.fallback ? <span className="rounded bg-warn-tint px-1 text-[10px] font-medium text-warn">{tr("respaldo")}</span> : null}
                {f?.cut ? <span className="rounded bg-neutral-tint px-1 text-[10px] font-medium text-ink-muted">{tr("cortado")}</span> : null}
                <span className="ml-auto flex items-center gap-3 text-ink-faint">
                  {f?.result ? <span className="text-ink-muted">→ {f.result}</span> : null}
                  <span className="tabular-nums">{actions.length} {actions.length === 1 ? tr("acción") : tr("acciones")}</span>
                  <span className="tabular-nums">{formatDuration(f ? f.durationMs : now - Date.parse(g.at))}</span>
                  <span className="font-mono text-[11px]">{formatClock(g.at)}</span>
                </span>
              </button>
              {!open && f ? (
                <p className={cn("line-clamp-2 px-3 pb-2 pl-10 text-meta", f.ok || f.cut ? "text-ink-muted" : "text-danger")}>{f.ok ? f.summary : f.error}</p>
              ) : null}
              {open && actions.length ? (
                <ol className="border-t border-line px-3 py-1.5 pl-10">
                  {running && recent.length < actions.length ? (
                    <li className="py-0.5 text-[11px] text-ink-faint">… {actions.length - recent.length} {tr("acciones antes (tocá el encabezado para verlas todas)")}</li>
                  ) : null}
                  {recent.map((a, k) => (
                    <li key={k} className={cn("flex gap-2 py-0.5 text-meta", a.kind === "text" ? "text-ink-muted" : "text-ink")}>
                      <span className="mt-0.5 shrink-0 text-ink-faint">{actionIcon(a)}</span>
                      <span className={cn("min-w-0 break-words", a.kind === "tool" ? "font-mono text-[12px]" : "whitespace-pre-wrap")}>{a.text}</span>
                    </li>
                  ))}
                </ol>
              ) : null}
              {open && f && !f.ok && f.error ? <p className={cn("border-t border-line px-3 py-1.5 pl-10 text-meta", f.cut ? "text-ink-muted" : "text-danger")}>{f.error}</p> : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function ToolBadgeInline({ tool, model }: { tool: Tool; model: string | null }) {
  return (
    <span className="inline-flex items-center gap-1 text-ink-muted">
      <ToolIcon tool={tool} size={12} />
      {TOOL_LABEL[tool] ?? tool}
      {model ? <span className="text-ink-faint">· {model}</span> : null}
    </span>
  );
}

const TOOL_LABEL: Record<string, string> = { ...TOOL_NAMES, ollama: tr("Ollama (local)") };

function EventRow({ event: e, tool }: { event: RunEvent; tool?: Tool }) {
  let icon = <Wrench size={13} />;
  let body: React.ReactNode = null;
  let tone = "text-ink-muted";

  switch (e.type) {
    case "activity":
      icon = e.kind === "tool" ? <Wrench size={13} /> : <MessageSquare size={13} />;
      body = e.kind === "tool" ? <span className="font-mono text-[12px] text-ink">{e.text}</span> : <span className="whitespace-pre-wrap text-ink-muted">{e.text}</span>;
      break;
    case "step_started":
      icon = <Play size={13} />;
      tone = "text-accent-text";
      body = (
        <span className="font-medium text-ink">
          {tr("empieza")} {e.task ? `${e.task}` : tr("su parte")}
          {e.fallback ? <span className="ml-1 rounded bg-warn-tint px-1 text-[11px] font-normal text-warn">{tr("en")} {TOOL_LABEL[e.tool] ?? e.tool} {tr("(respaldo)")}</span> : null}
        </span>
      );
      break;
    case "tool_limit":
      icon = <BatteryLow size={13} />;
      tone = "text-warn";
      body = (
        <span className="text-ink">
          <span className="font-medium">
            {TOOL_LABEL[e.tool] ?? e.tool} {tr("se quedó sin uso hasta las")} {formatClock(e.until)}
            {e.next ? " " + tr("→ sigue en {v1}", { v1: TOOL_LABEL[e.next] ?? e.next }) : " " + tr("→ se espera")}
          </span>
          <span className="mt-0.5 block text-ink-muted">{e.message}</span>
        </span>
      );
      break;
    case "question_to_return":
      icon = <CornerDownLeft size={13} />;
      tone = "text-warn";
      body = (
        <span className="text-ink">
          <span className="font-medium">{tr("le pide a")} {e.to} {tr("que corrija")} {e.task ?? tr("la tarea")}</span>
          <span className="mt-0.5 block text-ink-muted">{tr("Era una consulta, pero pide cambios: va como devolución, así")} {e.to} {tr("lo puede corregir.")}</span>
        </span>
      );
      break;
    case "pr_opened":
      icon = <GitPullRequest size={13} />;
      tone = "text-ok";
      body = (
        <span className="text-ink">
          <span className="font-medium">{e.created ? tr("pull request abierto") : tr("rama publicada en GitHub")}</span>{" "}
          <a href={e.url} target="_blank" rel="noreferrer" className="text-accent hover:underline">
            {e.url}
          </a>
        </span>
      );
      break;
    case "delivery_skipped":
      icon = <FileText size={13} />;
      tone = "text-ink-muted";
      body = (
        <span className="text-ink">
          <span className="font-medium">{e.role}</span> {tr("no se lanzó:")} {e.reason}
        </span>
      );
      break;
    case "deliverable":
      icon = <FileText size={13} />;
      tone = "text-ok";
      body = (
        <span className="text-ink">
          <span className="font-medium">{tr("entregó")}</span>{" "}
          {/^https?:\/\//.test(e.value) ? (
            <a href={e.value} target="_blank" rel="noreferrer" className="text-accent hover:underline">
              {e.value}
            </a>
          ) : (
            <span className="font-mono">{e.value}</span>
          )}
        </span>
      );
      break;
    case "local_escalated":
      icon = <BatteryLow size={13} />;
      tone = "text-warn";
      body = (
        <span className="text-ink">
          <span className="font-medium">
            {tr("el modelo local no pudo con esta parte → sigue en")} {TOOL_LABEL[e.next] ?? e.next}
          </span>
          <span className="mt-0.5 block text-ink-muted">{e.reason}</span>
        </span>
      );
      break;
    case "tool_idle":
      icon = <Hourglass size={13} />;
      tone = "text-warn";
      body = (
        <span className="text-ink">
          <span className="font-medium">
            {TOOL_LABEL[e.tool] ?? e.tool} {tr("se colgó:")} {e.minutes} {tr("min sin ninguna actividad, se cortó")}
            {e.next ? " " + tr("→ sigue en {v1}", { v1: TOOL_LABEL[e.next] ?? e.next }) : " " + tr("→ se reintenta")}
          </span>
          <span className="mt-0.5 block text-ink-muted">{tr("El tiempo se cambia en Equipo → Límites (minutos sin actividad).")}</span>
        </span>
      );
      break;
    case "tool_slow":
      icon = <Hourglass size={13} />;
      tone = "text-warn";
      body = (
        <span className="text-ink">
          <span className="font-medium">
            {TOOL_LABEL[e.tool] ?? e.tool} {tr("tardó más de")} {e.minutes} {tr("min sin terminar: se cortó")}
            {e.next ? " " + tr("→ sigue en {v1}", { v1: TOOL_LABEL[e.next] ?? e.next }) : ""}
          </span>
          <span className="mt-0.5 block text-ink-muted">{tr("En el resto de la sesión ese rol prueba primero otra herramienta. El tope se cambia en Equipo → Límites (minutos máximos por paso).")}</span>
        </span>
      );
      break;
    case "tool_failed":
      icon = <Hourglass size={13} />;
      tone = "text-warn";
      body = (
        <span className="text-ink">
          <span className="font-medium">
            {TOOL_LABEL[e.tool] ?? e.tool}
            {e.model ? ` (${e.model})` : ""} {tr("no pudo con este paso")}
            {e.next ? " " + tr("→ sigue en {v1}", { v1: TOOL_LABEL[e.next] ?? e.next }) : ""}
          </span>
          <span className="mt-0.5 block text-ink-muted">{tr("Reintentar con la misma daba el mismo error. Revisá su modelo en Equipo.")}</span>
          <span className="mt-0.5 block text-ink-faint">{e.message}</span>
        </span>
      );
      break;
    case "tool_rescue":
      icon = <Hourglass size={13} />;
      tone = "text-warn";
      body = (
        <span className="text-ink">
          <span className="font-medium">
            {e.role}: {e.reason}
            {e.next ? " " + tr("→ sigue con {v1}{v2}", { v1: TOOL_LABEL[e.next] ?? e.next, v2: e.model ? ` (${e.model})` : "" }) : " " + tr("→ no quedan herramientas instaladas")}
          </span>
          <span className="mt-0.5 block text-ink-muted">
            {e.proven
              ? tr("Es una que viene andando bien en esta sesión, con el mismo modelo. La sesión no se frena.")
              : tr("Ninguna anduvo todavía en esta sesión: sigue con las instaladas, en el orden de respaldo.")}{" "}
            {tr("Si querés otra para este rol, usá «Cambiar».")}
          </span>
        </span>
      );
      break;
    case "consumption_alert":
      icon = <Flame size={13} />;
      tone = e.kind === "salida_gigante" ? "text-warn" : "text-danger";
      body = (
        <span className="text-ink">
          <span className="font-medium">
            {e.kind === "salida_gigante" ? tr("Salida gigante") : e.kind === "tarea_cara" ? tr("{task}: consumo muy por encima de lo normal", { task: e.task }) : tr("Sesión: consumo muy por encima de lo normal")}
          </span>
          <span className="mt-0.5 block text-ink-muted">{e.text}</span>
          <span className="mt-0.5 block text-ink-faint">{tr("El detalle está en Observabilidad → Rendimiento y Salidas gigantes.")}</span>
        </span>
      );
      break;
    case "console_storm":
      icon = <Hourglass size={13} />;
      tone = "text-warn";
      body = (
        <span className="text-ink">
          <span className="font-medium">
            {TOOL_LABEL[e.tool] ?? e.tool} {tr("empezó a abrir ventanas de consola (")}{e.count}{tr("): se cortó para que no se trabe la PC")}
            {e.next ? " " + tr("→ sigue en {v1}", { v1: TOOL_LABEL[e.next] ?? e.next }) : ""}
          </span>
          {e.programs.length ? (
            <span className="mt-0.5 block truncate text-ink-muted" title={e.programs.join("\n")}>
              {tr("Programas del paso:")} {[...new Set(e.programs.map((p) => p.split(" | ")[0]))].join(", ")}
            </span>
          ) : null}
        </span>
      );
      break;
    case "escalated":
      icon = <Hourglass size={13} />;
      tone = "text-accent-text";
      body = (
        <span className="text-ink">
          <span className="font-medium">{e.role}</span> {e.reason}{tr(": sigue con")} {TOOL_LABEL[e.to] ?? e.to} {tr("(más capaz) en vez de")} {TOOL_LABEL[e.from] ?? e.from}
        </span>
      );
      break;
    case "integration_autoresolved":
      icon = <Hourglass size={13} />;
      tone = "text-ink-muted";
      body = (
        <span className="text-ink">
          {tr("conflicto resuelto solo en archivos que regenera la verificación:")} <span className="font-mono">{e.files.join(", ")}</span>
        </span>
      );
      break;
    case "pr_review_loaded":
      icon = <Hourglass size={13} />;
      tone = e.errors.length ? "text-accent-text" : "text-ink-muted";
      body = (
        <span className="text-ink">
          {tr("revisión a resolver:")} {e.pending} {tr("punto(s) pendiente(s) en")} {e.prs.map((p) => `PR #${p.number}`).join(", ") || tr("ningún PR")}
          {e.errors.length ? <> {tr("· no se pudo leer:")} {e.errors.join("; ")}</> : null}
        </span>
      );
      break;
    case "branch_integrated":
      icon = <Hourglass size={13} />;
      tone = e.conflicts.length ? "text-accent-text" : "text-ink-muted";
      body = (
        <span className="text-ink">
          {tr("se integró")} <span className="font-mono">{e.ref}</span> {tr("en")} {e.task}
          {e.conflicts.length ? <> {tr("con conflictos en")} <span className="font-mono">{e.conflicts.join(", ")}</span></> : " " + tr("sin conflictos")}
        </span>
      );
      break;
    case "help_lent":
      icon = <Handshake size={13} />;
      tone = "text-ink-muted";
      body = (
        <span className="text-ink">
          {tr("{task} se prestó a otra oficina ({help}): la hace la PC que la tome y esta sesión sigue con las demás", { task: e.task, help: e.help })}
        </span>
      );
      break;
    case "help_taken":
      icon = <Handshake size={13} />;
      tone = "text-ink-muted";
      body = <span className="text-ink">{tr("{pc} tomó {task} para ayudar", { pc: floorLabel(e.floor) || tr("otra oficina"), task: e.task })}</span>;
      break;
    case "help_back":
      icon = <Handshake size={13} />;
      tone = "text-ink";
      body = (
        <span className="text-ink">
          {tr("{pc} terminó {task}: se junta", { pc: floorLabel(e.floor) || tr("otra oficina"), task: e.task })} <span className="font-mono">{e.ref}</span> {tr("y la revisa el equipo")}
        </span>
      );
      break;
    case "help_returned":
      icon = <Handshake size={13} />;
      tone = "text-accent-text";
      body = (
        <span className="text-ink">
          {tr("{task} vuelve a hacerse en esta sesión", { task: e.task })}
          {e.reason ? <>: {e.reason}</> : null}
        </span>
      );
      break;
    case "merge_combined":
      icon = <Hourglass size={13} />;
      tone = "text-ink-muted";
      body = (
        <span className="text-ink">
          <span className="font-medium">{e.role}</span> {tr("juntó las dos versiones de")} <span className="font-mono">{e.files.join(", ")}</span>{tr(": va directo a integrarse, sin repetir el recorrido")}
        </span>
      );
      break;
    case "tool_no_session":
      icon = <BatteryLow size={13} />;
      tone = "text-warn";
      body = (
        <span className="text-ink">
          <span className="font-medium">
            {TOOL_LABEL[e.tool] ?? e.tool} {tr("perdió la sesión")}
            {e.next ? " " + tr("→ sigue en {v1}", { v1: TOOL_LABEL[e.next] ?? e.next }) : ""}
          </span>
          {e.hint ? (
            <span className="mt-0.5 block text-ink-muted">
              {tr("Iniciá sesión de nuevo con")} <code className="font-mono">{e.hint}</code> {tr("y retomá la sesión para volver a usarla.")}
            </span>
          ) : null}
          <span className="mt-0.5 block text-ink-faint">{e.message}</span>
        </span>
      );
      break;
    case "waiting_limit":
      icon = <Hourglass size={13} />;
      tone = "text-warn";
      body = (
        <span className="font-medium text-ink">
          {tr("sin uso en")} {e.tools.map((t) => TOOL_LABEL[t] ?? t).join(", ")}{tr(": sigue solo a las")} {formatClock(e.until)}
        </span>
      );
      break;
    case "step_finished":
      icon = e.ok ? <Check size={13} /> : <X size={13} />;
      tone = e.ok ? "text-ok" : "text-danger";
      body = (
        <span className="text-ink">
          <span className="font-medium">{e.ok ? tr("terminó → {result}", { result: e.result }) : tr("falló: {error}", { error: e.error })}</span>
          {e.credits ? <span className="text-ink-faint"> · {e.credits.toFixed(2)} {tr("créditos")}</span> : null}
          <span className="text-ink-faint"> · {formatDuration(e.durationMs)}</span>
          {e.summary ? <span className="mt-0.5 block text-ink-muted">{e.summary}</span> : null}
        </span>
      );
      break;
    case "integration_unblocked":
      icon = <Wrench size={13} />;
      tone = "text-ink-muted";
      body = (
        <span className="text-ink">
          <span className="font-medium">
            {e.task}{tr(": había cambios sin guardar en la carpeta del proyecto que frenaban la integración →")} {e.saved || e.restored?.length ? tr("resuelto") : tr("no se pudo resolver")}
          </span>
          <span className="mt-0.5 block font-mono text-[11px] text-ink-muted">{e.files.join(", ")}</span>
        </span>
      );
      break;
    case "regenerated_saved":
      icon = <Wrench size={13} />;
      tone = "text-ink-muted";
      body = (
        <span className="text-ink">
          <span className="font-medium">{tr("se guardaron los archivos que regeneró la verificación")}</span>
          <span className="mt-0.5 block font-mono text-[11px] text-ink-muted">{e.files.join(", ")}</span>
        </span>
      );
      break;
    case "dispatch":
      icon = <Route size={13} />;
      tone = e.route ? "text-accent-text" : "text-ink-muted";
      body = (
        <span className="text-ink">
          <span className="font-medium">
            {!e.route ? tr("{task}: no se pudo decidir a quién le toca → recorrido completo del equipo", { task: e.task }) : e.added?.length ? tr("{task}: se suma {v2} (lo hecho fue más allá de lo pedido)", { task: e.task, v2: e.added.join(", ") }) : `${e.task}: ${e.route.join(" → ")}`}
          </span>
          {e.route && e.reason ? <span className="mt-0.5 block text-ink-muted">{e.reason}</span> : null}
        </span>
      );
      break;
    case "handoff":
      icon = <CornerDownLeft size={13} />;
      tone = "text-warn";
      body = (
        <span className="text-ink">
          <span className="font-medium">
            {e.from} {tr("le devuelve")} {e.task} {tr("a")} {e.to} ({e.when}{tr(", vuelta")} {e.attempt})
          </span>
          <span className="mt-0.5 block whitespace-pre-wrap text-ink-muted">{e.text.slice(0, 600)}</span>
        </span>
      );
      break;
    case "task_waiting":
      icon = <PauseCircle size={13} />;
      body = (
        <span className="text-ink">
          {e.task} · {e.title}: {tr("{role} espera a {tasks}, que hace lo que le falta. Sigue cuando termine.", { role: e.role, tasks: e.waitFor.join(", ") })}
        </span>
      );
      break;
    case "task_resumed":
      icon = <Play size={13} />;
      body = (
        <span className="text-ink">
          {e.task} · {e.title}: {tr("{tasks} terminó y {role} sigue con su trabajo ya junto.", { tasks: e.waited.join(", "), role: e.role })}
          {e.conflicts.length ? <span className="block text-warn">{tr("Con conflictos para resolver en {files}", { files: e.conflicts.join(", ") })}</span> : null}
        </span>
      );
      break;
    case "task":
      icon = <CircleDot size={13} />;
      body = (
        <span className="text-ink">
          {e.task} · {e.title} → <span className="font-medium">{e.status}</span>
          {e.reason ? <span className="block text-danger">{e.reason}</span> : null}
        </span>
      );
      break;
    case "gate":
      icon = <PauseCircle size={13} />;
      tone = "text-warn";
      body = <span className="font-medium text-ink">{tr("Esperando aprobación:")} {e.message}</span>;
      break;
    case "project_task":
      icon = e.ok ? <Check size={13} /> : <CircleDot size={13} />;
      tone = e.ok ? "text-ok" : "text-warn";
      body = (
        <span className="text-ink">
          {e.ok ? tr("{task} se dio por terminada en el tablero del proyecto: las otras PCs ya lo ven", { task: e.task }) : tr("{task} no se pudo dar por terminada en el tablero del proyecto", { task: e.task })}
          {!e.ok && e.error ? <span className="block text-ink-muted">{e.error}</span> : null}
        </span>
      );
      break;
    case "person_action":
      icon = <UserRound size={13} />;
      body = (
        <span className="text-ink-muted">
          {personActionText(e.action, e.by.account ?? tr("Alguien"))} · {personFrom(e.by)}
        </span>
      );
      break;
    case "gate_resolved":
      icon = e.decision === "approved" ? <Check size={13} /> : <RotateCcw size={13} />;
      tone = e.decision === "approved" ? "text-ok" : "text-warn";
      body = (
        <span className="text-ink">
          {e.decision === "approved" ? tr("Aprobado") : tr("Pediste cambios: {feedback}", { feedback: e.feedback })}
        </span>
      );
      break;
    case "question":
      icon = <HelpCircle size={13} />;
      tone = "text-accent-text";
      body = (
        <span className="text-ink">
          <span className="font-medium">{tr("le pregunta a")} {e.to}</span>
          <span className="mt-0.5 block whitespace-pre-wrap text-ink-muted">{e.text.slice(0, 800)}</span>
        </span>
      );
      break;
    case "person_question":
      icon = <HelpCircle size={13} />;
      tone = "text-accent-text";
      body = (
        <span className="text-ink">
          <span className="font-medium">{tr("te hace una consulta")}</span>
          <span className="mt-0.5 block whitespace-pre-wrap text-ink-muted">{e.text.slice(0, 800)}</span>
        </span>
      );
      break;
    case "person_answer":
      icon = <MessageSquare size={13} />;
      tone = "text-accent-text";
      body = (
        <span className="text-ink">
          <span className="font-medium">{tr("le respondiste a")} {e.to}{e.via === "celular" ? " " + tr("(desde el celular)") : ""}</span>
          <span className="mt-0.5 block whitespace-pre-wrap text-ink-muted">{e.text.slice(0, 800)}</span>
        </span>
      );
      break;
    case "answer":
      icon = <MessageSquare size={13} />;
      tone = "text-accent-text";
      body = (
        <span className="text-ink">
          <span className="font-medium">{tr("le responde a")} {e.to}</span>
          <span className="mt-0.5 block whitespace-pre-wrap text-ink-muted">{e.text.slice(0, 800)}</span>
        </span>
      );
      break;
    case "verify_started":
      icon = <FlaskConical size={13} />;
      body = <span className="text-ink">{tr("corre los tests del proyecto")}{e.task ? " " + tr("con {task} integrada", { task: e.task }) : " " + tr("(verificación final)")}: <code className="font-mono">{e.command}</code></span>;
      break;
    case "verify":
      icon = <FlaskConical size={13} />;
      tone = e.ok ? "text-ok" : "text-danger";
      body = (
        <span className="text-ink">
          <span className="font-medium">
            {tr("tests")} {e.ok ? tr("pasan") : tr("fallan")}
            {e.task ? " " + tr("con {task}", { task: e.task }) : " (final)"}
          </span>
          <span className="text-ink-faint"> · {formatDuration(e.durationMs)}</span>
          {!e.ok ? <span className="mt-0.5 block whitespace-pre-wrap font-mono text-[11px] text-danger">{e.output.split("\n").slice(-8).join("\n")}</span> : null}
        </span>
      );
      break;
    case "report":
      icon = <FileText size={13} />;
      tone = "text-ok";
      body = <span className="font-medium text-ink">{tr("Entrega lista (pestaña Entrega)")}</span>;
      break;
    case "step_handoff":
    case "step_returned":
      icon = e.type === "step_handoff" ? <Hand size={13} /> : <Undo2 size={13} />;
      tone = "text-warn";
      body = <span className="font-medium text-ink">{e.type === "step_handoff" ? tr("en manos de una persona (agente en pausa)") : tr("devuelto al equipo: el agente cierra el paso")}</span>;
      break;
    case "run_status":
      icon = <CircleDot size={13} />;
      tone = e.status === "done" ? "text-ok" : e.status === "running" ? "text-accent-text" : "text-danger";
      body = <span className="font-medium text-ink">{tr("Sesión")} {e.status}: {e.reason}</span>;
      break;
    case "role_changed":
      icon = <CircleDot size={13} />;
      tone = "text-accent-text";
      body = (
        <span className="text-ink">
          {e.reset ? tr("vuelve a la herramienta del equipo:") + " " : tr("en esta sesión pasa a") + " "}
          <span className="font-medium">
            {TOOL_LABEL[e.tool] ?? e.tool}
            {e.model ? ` (${e.model})` : ""}
          </span>
          <span className="text-ink-muted"> {tr("· desde su próximo paso")}</span>
        </span>
      );
      break;
    case "guidance":
      icon = <CircleDot size={13} />;
      tone = "text-accent-text";
      body = (
        <span className="text-ink">
          {tr("Indicación tuya para")} <span className="font-medium">{e.to}</span>: {e.text}
        </span>
      );
      break;
    default:
      return null;
  }

  const who =
    "role" in e
      ? e.role
      : e.type === "handoff" || e.type === "question" || e.type === "answer" || e.type === "person_question"
        ? e.from
        : e.type === "person_answer" || e.type === "guidance"
          ? "vos"
          : "opensoma";
  return (
    <li className="grid grid-cols-[64px_18px_minmax(0,1fr)] gap-2 rounded px-2 py-1 text-meta hover:bg-surface-hover">
      <span className="pt-px font-mono text-[11px] text-ink-faint tabular-nums">{formatClock(e.at)}</span>
      <span className={cn("pt-0.5", tone)}>{icon}</span>
      <span className="min-w-0 break-words">
        <span className="mr-1.5 inline-flex items-center gap-1 align-middle">
          <span className="font-medium text-ink">{who}</span>
          {"task" in e && e.task && e.type !== "task" ? <span className="font-mono text-[11px] text-ink-faint">{e.task}</span> : null}
          {tool ? (
            <span title={TOOL_LABEL[tool]} className="inline-flex">
              <ToolIcon tool={tool} size={12} />
              <span className="sr-only">({TOOL_LABEL[tool]})</span>
            </span>
          ) : null}
        </span>
        {body}
      </span>
    </li>
  );
}

// ─── Aprobación ─────────────────────────────────────────────────────────────

/** La pantalla bloqueada mientras la sesión aplica lo que elegiste (ver `acted` en `RunLive`). */
function Applying() {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm" role="status" aria-live="polite">
      <div className="flex items-center gap-3 rounded-container border border-line bg-popover px-5 py-4 shadow-float">
        <Loader2 size={20} className="animate-spin text-accent-text" aria-hidden />
        <div>
          <p className="text-[15px] font-medium text-ink">{tr("Aplicando tu decisión")}</p>
          <p className="text-meta text-ink-muted">{tr("El equipo tarda unos segundos en enterarse.")}</p>
        </div>
      </div>
    </div>
  );
}

export function GatePanel({ state, onDone }: { state: RunState; onDone: (wait?: boolean) => void }) {
  const [mode, setMode] = useState<"idle" | "reject">("idle");
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [diff, setDiff] = useState<{ stat: string; patch: string } | null>(null);
  const [diffOpen, setDiffOpen] = useState(false);
  const isFinal = state.gate?.key.startsWith("final:");

  async function act(body: Parameters<typeof runAction>[1]) {
    setBusy(true);
    try {
      await runAction(state.id, body);
      toast.success(body.action === "approve" ? tr("Aprobado: el equipo sigue trabajando") : tr("Devolución enviada"));
      setMode("idle");
      setFeedback("");
      // Los botones siguen apagados hasta que la pantalla queda bloqueada (`onDone(true)`): sin hueco para un segundo toque
      setTimeout(() => {
        onDone(true);
        setBusy(false);
      }, 800);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  async function toggleDiff() {
    setDiffOpen((o) => !o);
    if (!diff) {
      try {
        setDiff(await getRunDiff(state.id));
      } catch (err) {
        toast.error(err instanceof Error ? err.message : String(err));
      }
    }
  }

  return (
    <section aria-label={tr("Aprobación")} className="rounded-container border border-warn bg-panel p-4">
      <div className="flex flex-wrap items-start gap-3">
        <PauseCircle size={20} className="mt-0.5 text-warn" aria-hidden />
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold text-ink">{isFinal ? tr("Revisión final") : tr("El equipo espera tu aprobación")}</h2>
          <p className="mt-1 text-ui text-ink">{state.gate?.message}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/sessions/${encodeURIComponent(state.id)}/revision`} className={buttonVariants({ variant: "secondary" })}>
            <Eye aria-hidden /> {tr("Revisar en el Revisor")}
          </Link>
          <Button variant="ghost" onClick={toggleDiff}>
            <FileDiff aria-hidden /> {diffOpen ? tr("Ocultar cambios") : tr("Ver cambios")}
          </Button>
          {!isFinal ? (
            <Button variant="secondary" onClick={() => setMode(mode === "reject" ? "idle" : "reject")} disabled={busy}>
              <RotateCcw aria-hidden /> {tr("Pedir cambios")}
            </Button>
          ) : null}
          <Button onClick={() => act({ action: "approve" })} disabled={busy}>
            <Check aria-hidden /> {busy ? tr("Aprobando…") : isFinal ? tr("Dar por terminada") : tr("Aprobar y seguir")}
          </Button>
        </div>
      </div>

      {mode === "reject" ? (
        <form
          className="mt-3 flex flex-col gap-2"
          onSubmit={(ev) => {
            ev.preventDefault();
            act({ action: "reject", feedback });
          }}
        >
          <Textarea
            value={feedback}
            onChange={(ev) => setFeedback(ev.target.value)}
            placeholder={tr("Qué tiene que cambiar. Ej.: agregá que el email no supere 254 caracteres.")}
            rows={3}
            autoFocus
          />
          <div className="flex justify-end">
            <Button type="submit" disabled={busy || feedback.trim().length < 5}>
              {tr("Enviar devolución")}
            </Button>
          </div>
        </form>
      ) : null}

      {diffOpen ? (
        <div className="mt-3 overflow-hidden rounded border border-line bg-panel">
          {diff ? (
            <>
              <pre className="border-b border-line bg-surface-sunk px-3 py-2 font-mono text-[12px] text-ink-muted">{diff.stat || tr("Sin cambios.")}</pre>
              <DiffView patch={diff.patch} />
            </>
          ) : (
            <Loading className="p-3" label={tr("Cargando cambios…")} />
          )}
        </div>
      ) : null}
    </section>
  );
}

/** ENTREGA.md que escribe el orquestador al terminar. */
export function DeliveryReport({ report }: { report: string }) {
  return (
    <section aria-label={tr("Entrega")} className="rounded-container border border-ok bg-panel">
      <header className="flex items-center gap-2 border-b border-line px-4 py-3">
        <FileText size={16} className="text-ok" aria-hidden />
        <h2 className="text-[15px] font-semibold text-ink">{tr("Entrega")}</h2>
      </header>
      <div className="px-4 py-3 text-ui leading-6 text-ink">
        {report.split("\n").map((line, i) => {
          if (line.startsWith("# ")) return <h3 key={i} className="mt-1 text-[17px] font-semibold">{line.slice(2)}</h3>;
          if (line.startsWith("## ")) return <h4 key={i} className="mt-3 font-semibold">{line.slice(3)}</h4>;
          if (line.startsWith("```")) return null;
          if (line.startsWith("|---")) return null;
          if (line.startsWith("| ")) {
            const cells = line.split("|").slice(1, -1).map((c) => c.trim());
            return (
              <div key={i} className="grid grid-cols-[2fr_1fr_2fr] gap-2 border-b border-line py-1 text-meta">
                {cells.map((c, j) => (
                  <span key={j} className="min-w-0 break-words">{c}</span>
                ))}
              </div>
            );
          }
          return (
            <p key={i} className={cn("min-h-2 whitespace-pre-wrap", line.startsWith("git ") && "font-mono text-meta text-ink-muted")}>
              {line.replace(/\*\*/g, "").replace(/`/g, "")}
            </p>
          );
        })}
      </div>
    </section>
  );
}

function DiffView({ patch }: { patch: string }) {
  const lines = patch.split("\n");
  return (
    <pre className="max-h-[520px] overflow-auto py-2 font-mono text-[12px] leading-5">
      {lines.map((l, i) => (
        <div
          key={i}
          className={cn(
            "px-3",
            l.startsWith("+++") || l.startsWith("---")
              ? "font-semibold text-ink"
              : l.startsWith("+")
                ? "bg-ok-tint text-ok"
                : l.startsWith("-")
                  ? "bg-danger-tint text-danger"
                  : l.startsWith("@@")
                    ? "text-accent-text"
                    : l.startsWith("diff --git")
                      ? "mt-2 border-t border-line pt-2 font-semibold text-ink"
                      : "text-ink-muted",
          )}
        >
          {l || " "}
        </div>
      ))}
    </pre>
  );
}

/** Detener ya: corta el orquestador y los agentes que estén trabajando. Pide confirmación. */
export function StopButton({ id, onDone }: { id: string; onDone: (wait?: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Button variant="destructive" onClick={() => setOpen(true)}>
        <Square aria-hidden /> {tr("Detener")}
      </Button>
      <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
        <DialogContent className="max-w-md border border-line bg-popover shadow-float sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[15px] font-medium text-ink">{tr("¿Detener la sesión ahora?")}</DialogTitle>
            <DialogDescription className="text-ui text-ink-muted">
              {tr("Se cortan el orquestador y los agentes que estén trabajando, y no se gasta más.")}
            </DialogDescription>
          </DialogHeader>
          <ul className="list-disc space-y-1 pl-5 text-ui text-ink">
            <li>{tr("Lo que ya terminaron los agentes queda guardado (un commit por paso).")}</li>
            <li>{tr("El paso que estaba en curso se corta; si retomás, se hace de nuevo.")}</li>
            <li>{tr("Podés seguir cuando quieras con")} <strong>{tr("Retomar")}</strong>.</li>
          </ul>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
              {tr("Seguir trabajando")}
            </Button>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await runAction(id, { action: "stop" });
                  toast.success(tr("Sesión detenida"));
                  setOpen(false);
                  onDone(true);
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : String(err));
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Square aria-hidden /> {busy ? tr("Deteniendo…") : tr("Detener ahora")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/**
 * La sesión no llegó a arrancar: el CLI se frenó en el chequeo previo (ej. una integración sin acceso, una clave que
 * falta). Se muestra el motivo, cómo resolverlo y Reintentar (se lanza igual que la primera vez).
 */
function StartFailed({
  id,
  error,
  cliLog,
  canRetry,
  onDone,
  onDeleted,
}: {
  id: string;
  error: string;
  cliLog: string | null;
  canRetry: boolean;
  onDone: () => void;
  onDeleted: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const integration = error.match(/acceso a (\w[\w-]*)|team connect (\w[\w-]*)/i);
  const name = integration?.[1] ?? integration?.[2] ?? null;
  const keys = /Faltan las claves|Claves/i.test(error);
  return (
    <section className="mt-4 rounded border border-danger bg-danger-tint p-4 text-ui" role="alert">
      <h2 className="text-[15px] font-semibold text-danger">{tr("La sesión no llegó a arrancar")}</h2>
      <p className="mt-1 text-ink">{tr("Antes de poner a trabajar al equipo, opensoma revisa que todo esté listo, y algo falló:")}</p>
      <pre className="mt-2 whitespace-pre-wrap rounded bg-surface-sunk p-2 font-mono text-[12px] text-ink">{error}</pre>
      <p className="mt-2 text-ink-muted">
        {canRetry
          ? tr("Resolvelo y tocá Reintentar: arranca igual que la primera vez (misma orden, equipo y especificación).")
          : tr("Resolvelo y lanzala de nuevo desde Sesiones (esta se lanzó con una versión anterior que no guardaba cómo reintentarla). Después podés eliminar esta.")}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {name ? (
          <Link href="/integrations" className={buttonVariants({ size: "sm", variant: "secondary" })}>
            {tr("Reconectar")} {name} {tr("(Integraciones)")}
          </Link>
        ) : null}
        {keys ? (
          <Link href="/keys" className={buttonVariants({ size: "sm", variant: "secondary" })}>
            {tr("Ir a Claves")}
          </Link>
        ) : null}
        {!canRetry ? (
          <Link href="/sessions" className={buttonVariants({ size: "sm" })}>
            {tr("Ir a Sesiones")}
          </Link>
        ) : null}
        {canRetry ? (
        <Button
          size="sm"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await runAction(id, { action: "retry_start" });
              toast.success(tr("Arrancando de nuevo"));
              setTimeout(onDone, 800);
            } catch (err) {
              toast.error(err instanceof Error ? err.message : String(err));
            } finally {
              setBusy(false);
            }
          }}
        >
          <RotateCcw aria-hidden /> {tr("Reintentar")}
        </Button>
        ) : null}
        <DeleteRunButton id={id} branch={null} working={false} onDone={onDeleted} />
      </div>
      {cliLog ? (
        <details className="mt-3">
          <summary className="cursor-pointer text-meta text-ink-muted">{tr("Registro completo")}</summary>
          <pre className="mt-1 max-h-72 overflow-auto whitespace-pre-wrap rounded bg-surface-sunk p-2 font-mono text-[11px] text-ink-muted">{cliLog}</pre>
        </details>
      ) : null}
    </section>
  );
}

/** Pull request de la entrega: publica la rama de la corrida en GitHub (lo decide el usuario). */
export function ResumeButton({ id, onDone }: { id: string; onDone: (wait?: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="secondary"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await runAction(id, { action: "resume" });
          toast.success(tr("Retomando la sesión"));
          onDone(true);
          // Sigue apagado hasta que la sesión arranca (ahí el botón se va solo): el equipo tarda unos segundos, y
          // si se podía tocar de nuevo se retomaba dos veces. Si no arrancó, vuelve a los 40 s
          setTimeout(() => setBusy(false), 40_000);
        } catch (err) {
          toast.error(err instanceof Error ? err.message : String(err));
          setBusy(false);
        }
      }}
    >
      <RotateCcw aria-hidden className={busy ? "animate-spin" : undefined} /> {busy ? tr("Retomando la sesión") : tr("Retomar")}
    </Button>
  );
}

/** Qué hizo la persona, en una frase. */
function personActionText(action: string, who: string): string {
  switch (action) {
    case "start":
      return tr("{who} lanzó la sesión", { who });
    case "approve":
      return tr("{who} aprobó", { who });
    case "reject":
      return tr("{who} pidió cambios", { who });
    case "resume":
      return tr("{who} retomó la sesión", { who });
    case "stop":
      return tr("{who} detuvo la sesión", { who });
    case "guide":
      return tr("{who} dio una indicación", { who });
    case "skip":
      return tr("{who} salteó una tarea", { who });
    case "role":
      return tr("{who} cambió la herramienta de un rol", { who });
    case "changes":
      return tr("{who} pidió correcciones sobre el código", { who });
    case "answer":
      return tr("{who} respondió una consulta", { who });
    case "takeover":
      return tr("{who} tomó el control de un paso", { who });
    case "return":
      return tr("{who} devolvió el control de un paso", { who });
    case "publish":
      return tr("{who} publicó la sesión para otras PCs", { who });
    case "bring":
      return tr("{who} trajo esta sesión de otra PC", { who });
    default:
      return `${who}: ${action}`;
  }
}

/** Desde dónde: el celular (con su nombre), otra PC (con el suyo) o la ventana de opensoma (con el nombre de la PC). */
function personFrom(by: { via: "panel" | "celular" | "pc"; deviceName: string | null; floor: string | null; fromFloor?: string | null }): string {
  if (by.via === "pc") return by.fromFloor ? tr("desde otra PC ({name})", { name: by.fromFloor }) : tr("desde otra PC");
  if (by.via === "celular") return by.deviceName ? tr("desde el celular {name}", { name: by.deviceName }) : tr("desde el celular");
  return by.floor ? tr("desde opensoma en {floor}", { floor: by.floor }) : tr("desde opensoma");
}

/**
 * Publicar la sesión para otras PCs: sube su rama y su relevo al repositorio remoto del proyecto (un push: por eso es
 * un botón que aprieta la persona). En otra PC, «Nueva sesión → sesiones de otras PCs» la trae para partir de ella.
 */
/**
 * Los enlaces entregados, uno por destino: el equipo puede dejar el pull request y también el enlace a su revisión
 * (…/pull/2#pullrequestreview-…), que es el mismo PR. Sin esto salían dos botones iguales.
 */
function uniqueLinks<T extends { value: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((d) => {
    if (!/^https?:\/\//.test(d.value)) return false;
    const key = d.value.match(/^(.*\/pull\/\d+)/)?.[1] ?? d.value;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Sube la rama de la sesión al remoto. En la sesión de un ítem del backlog es **Entregar**: opensoma lo hace solo al
 * terminar, y el botón queda por si no se pudo (sin red). No abre un pull request: sale uno solo al cerrar el sprint.
 */
export function PublishButton({ id, item = null }: { id: string; item?: string | null }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="secondary"
      disabled={busy}
      title={item ? tr("Sube la rama de este ítem al repositorio remoto: entra en el pull request del sprint y lo que depende de él ya puede partir de ella") : tr("Sube la rama de esta sesión al repositorio remoto para que otra PC pueda partir de ella")}
      onClick={async () => {
        setBusy(true);
        try {
          const r = await publishRun(id);
          toast.success(item ? tr("{item} entregado: entra en el pull request del sprint al cerrarlo", { item }) : tr("Publicada en {repo}: otra PC ya puede partir de esta sesión", { repo: r.repo }));
        } catch (err) {
          toast.error(err instanceof Error ? err.message : String(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      <UploadCloud aria-hidden /> {busy ? (item ? tr("Entregando…") : tr("Publicando…")) : item ? tr("Entregar {item}", { item }) : tr("Publicar para otras PCs")}
    </Button>
  );
}
