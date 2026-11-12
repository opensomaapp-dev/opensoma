"use client";

import { useQuery } from "@tanstack/react-query";
import { CheckSquare, Code2, CornerDownLeft, FileText, Link2, MessageCircleQuestion, Square, TestTube2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getRunTask } from "@/lib/api/runs";
import { cn } from "@/lib/utils";
import { Loading } from "@/components/feedback/Loading";
import { tr, intlLocale } from "@/i18n/text";

/**
 * Detalle de una tarea como en Backlog.md (descripción, criterios, plan, notas, archivos, dependencias…)
 * más lo que hizo el equipo en ella: qué agente la tomó, devoluciones, consultas y por qué se trabó.
 */
export function TaskDetailDialog({
  runId,
  taskId,
  onClose,
  onShowCode,
}: {
  runId: string;
  taskId: string | null;
  onClose: () => void;
  onShowCode: (taskId: string) => void;
}) {
  return (
    <Dialog open={Boolean(taskId)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] w-[min(1100px,calc(100vw-2rem))] max-w-none overflow-y-auto border border-line bg-popover p-0 shadow-float sm:max-w-none">
        <TaskDetailView runId={runId} taskId={taskId} onClose={onClose} onShowCode={onShowCode} />
      </DialogContent>
    </Dialog>
  );
}

/**
 * El contenido del detalle, sin la ventana: lo usa `TaskDetailDialog` y también quien lo muestra dentro de otra
 * ventana (la Oficina, dentro de su pizarrón). `embedded`: va dentro de una ventana que ya tiene su título, así que
 * el encabezado no se registra como título de la ventana ni tiene fondo propio.
 */
export function TaskDetailView({
  runId,
  taskId,
  onClose,
  onShowCode,
  embedded = false,
  renderAgent,
}: {
  runId: string;
  taskId: string | null;
  onClose: () => void;
  onShowCode: (taskId: string) => void;
  embedded?: boolean;
  /** Imagen de un agente (por su rol) para cada paso de «Lo que hizo el equipo»; sin esto, solo el ícono. */
  renderAgent?: (role: string) => React.ReactNode;
}) {
  const q = useQuery({
    queryKey: ["run-task", runId, taskId],
    queryFn: () => getRunTask(runId, taskId!),
    enabled: Boolean(taskId),
    refetchInterval: 10_000,
  });
  const b = q.data?.board ?? null;
  const run = q.data?.run ?? null;

  const heading = (
    <>
      {taskId}
      {b?.title ? ` — ${b.title}` : ""}
    </>
  );
  const pills = (
    <>
      {run ? <RunStatus status={run.status} /> : null}
      {b?.status ? <Pill>{tr("tablero:")} {b.status}</Pill> : null}
      {run?.role ? <Pill>{run.role}</Pill> : null}
      {b?.type ? <Pill>{b.type}</Pill> : null}
      {b?.priority ? <Pill>{tr("prioridad")} {b.priority}</Pill> : null}
    </>
  );

  return (
    <>
      {embedded ? (
        <header className="flex flex-col gap-2 px-6 py-4">
          <h2 className="text-[17px] font-semibold text-ink">{heading}</h2>
          <div className="flex flex-wrap items-center gap-2 text-meta text-ink-muted">{pills}</div>
        </header>
      ) : (
        <DialogHeader className="sticky top-0 z-10 border-b border-line bg-popover px-6 py-4">
          <DialogTitle className="pr-8 text-[17px] font-semibold text-ink">{heading}</DialogTitle>
          <DialogDescription className="flex flex-wrap items-center gap-2 text-meta text-ink-muted">{pills}</DialogDescription>
        </DialogHeader>
      )}

        {q.isLoading ? <Loading className="px-6 py-6" label={tr("Leyendo la tarea del tablero…")} /> : null}

        {q.data ? (
          <div className="grid grid-cols-1 gap-4 px-6 py-5 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="flex min-w-0 flex-col gap-4">
              {run?.status === "blocked" && run.reason ? (
                <Box title={tr("Por qué se trabó")} tone="danger">
                  <Text>{run.reason}</Text>
                </Box>
              ) : null}
              {q.data.boardError ? (
                <Box title={tr("Tablero")} tone="warn">
                  <p className="text-ui">{q.data.boardError}</p>
                </Box>
              ) : null}

              {b?.description ? (
                <Box title={tr("Descripción")}>
                  <Text>{b.description}</Text>
                </Box>
              ) : null}

              {b?.acceptanceCriteria.length ? (
                <Box
                  title={tr("Criterios de aceptación ({length}/{length2})", { length: b.acceptanceCriteria.filter((c) => c.checked).length, length2: b.acceptanceCriteria.length })}
                >
                  <Checklist items={b.acceptanceCriteria} />
                </Box>
              ) : null}
              {b?.definitionOfDone.length ? (
                <Box title={tr("Definición de terminado")}>
                  <Checklist items={b.definitionOfDone} />
                </Box>
              ) : null}
              {b?.implementationPlan ? (
                <Box title={tr("Plan de implementación")}>
                  <Text>{b.implementationPlan}</Text>
                </Box>
              ) : null}
              {b?.implementationNotes ? (
                <Box title={tr("Notas de implementación")}>
                  <Text>{b.implementationNotes}</Text>
                </Box>
              ) : null}
              {b?.finalSummary ? (
                <Box title={tr("Resumen final")}>
                  <Text>{b.finalSummary}</Text>
                </Box>
              ) : null}
              {b?.comments.length ? (
                <Box title={tr("Comentarios")}>
                  <ul className="flex flex-col gap-2">
                    {b.comments.map((c, i) => (
                      <li key={i} className="rounded bg-surface-sunk p-2">
                        <div className="text-meta text-ink-faint">
                          {c.author ?? "—"} {c.createdAt ? `· ${fmt(c.createdAt)}` : ""}
                        </div>
                        <Text>{c.text ?? c.body ?? ""}</Text>
                      </li>
                    ))}
                  </ul>
                </Box>
              ) : null}

              <Box title={tr("Lo que hizo el equipo")}>
                {q.data.history.length ? (
                  <ol className="flex flex-col gap-2">
                    {q.data.history.map((h, i) => (
                      <HistoryRow key={i} item={h} renderAgent={renderAgent} />
                    ))}
                  </ol>
                ) : (
                  <p className="text-ui text-ink-muted">{tr("Todavía nadie trabajó en esta tarea.")}</p>
                )}
              </Box>
            </div>

            <aside className="flex flex-col gap-4">
              {run ? (
                <button
                  type="button"
                  onClick={() => (onShowCode(taskId!), onClose())}
                  className="flex items-center justify-center gap-2 rounded bg-accent px-3 py-2 text-ui font-medium text-white hover:opacity-90"
                >
                  <Code2 size={16} aria-hidden /> {tr("Ver los cambios de la tarea")}
                </button>
              ) : null}

              {run && Object.keys(run.attempts ?? {}).length ? (
                <Box title={tr("Vueltas")}>
                  <ul className="flex flex-col gap-1 text-ui">
                    {Object.entries(run.attempts).map(([k, n]) => (
                      <li key={k} className="flex justify-between gap-2">
                        <span className="text-ink-muted">{attemptLabel(k)}</span>
                        <span className="font-medium text-ink">{n}</span>
                      </li>
                    ))}
                  </ul>
                </Box>
              ) : null}

              {b?.dependencies.length ? (
                <Box title={tr("Depende de")}>
                  <ul className="flex flex-col gap-1.5">
                    {b.dependencies.map((d) => (
                      <li key={d.id} className="text-ui">
                        <span className="font-mono text-meta text-ink-faint">{d.id}</span>{" "}
                        <span className={cn(d.status === "Done" ? "text-ok" : "text-warn")}>{d.status || "?"}</span>
                        <div className="text-meta text-ink-muted">{d.title}</div>
                      </li>
                    ))}
                  </ul>
                </Box>
              ) : null}

              {b?.references.length || b?.documentation.length ? (
                <Box title={tr("Referencias")}>
                  <PathList items={[...(b?.references ?? []), ...(b?.documentation ?? [])]} icon={<Link2 size={12} aria-hidden />} />
                </Box>
              ) : null}

              {b?.modifiedFiles.length ? (
                <Box title={tr("Archivos modificados ({length})", { length: b.modifiedFiles.length })}>
                  <PathList items={b.modifiedFiles} icon={<FileText size={12} aria-hidden />} />
                </Box>
              ) : null}

              {b ? (
                <Box title={tr("Datos")}>
                  <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-meta">
                    <dt className="text-ink-faint">{tr("Creada")}</dt>
                    <dd className="text-ink">{fmt(b.createdAt)}</dd>
                    <dt className="text-ink-faint">{tr("Actualizada")}</dt>
                    <dd className="text-ink">{fmt(b.updatedAt)}</dd>
                    {b.assignees.length ? (
                      <>
                        <dt className="text-ink-faint">{tr("Asignada")}</dt>
                        <dd className="text-ink">{b.assignees.join(", ")}</dd>
                      </>
                    ) : null}
                    <dt className="text-ink-faint">{tr("Etiquetas")}</dt>
                    <dd className="flex flex-wrap gap-1">
                      {b.labels.map((l) => (
                        <Pill key={l}>{l}</Pill>
                      ))}
                    </dd>
                  </dl>
                </Box>
              ) : null}
            </aside>
          </div>
        ) : null}
    </>
  );
}

function HistoryRow({ item: h, renderAgent }: { item: import("@/lib/fs/runs-fs").TaskHistoryItem; renderAgent?: (role: string) => React.ReactNode }) {
  // Los agentes del paso: el rol, o "de → para" en devoluciones y consultas (la persona no tiene imagen)
  const agents = renderAgent && h.role ? h.role.split(" → ").filter((r) => r && r !== "persona") : [];
  const icon =
    h.kind === "handoff" ? (
      <CornerDownLeft size={14} className="text-warn" aria-hidden />
    ) : h.kind === "question" || h.kind === "answer" ? (
      <MessageCircleQuestion size={14} className="text-accent" aria-hidden />
    ) : h.kind === "verify" ? (
      <TestTube2 size={14} className={h.ok ? "text-ok" : "text-danger"} aria-hidden />
    ) : (
      <span className={cn("mt-1 size-2 rounded-full", h.kind === "status" ? (h.result === "done" ? "bg-ok" : "bg-danger") : h.ok ? "bg-ok" : "bg-danger")} />
    );
  const title =
    h.kind === "step"
      ? `${h.role} → ${h.result ?? (h.ok ? "ok" : tr("falló"))}`
      : h.kind === "handoff"
        ? tr("Devolución {role}{v2}", { role: h.role, v2: h.result ? ` (${h.result})` : "" })
        : h.kind === "question"
          ? tr("Consulta {role}", { role: h.role })
          : h.kind === "answer"
            ? tr("Respuesta {role}", { role: h.role })
            : h.kind === "verify"
              ? tr("Tests del proyecto: {v1}", { v1: h.ok ? "pasan" : "fallan" })
              : h.result === "done"
                ? tr("Integrada")
                : tr("Bloqueada");
  return (
    <li className="flex gap-2 rounded border border-line p-2">
      {agents.length ? (
        <span className="flex shrink-0 items-start -space-x-2">
          {agents.map((r, i) => (
            <span key={`${r}-${i}`}>{renderAgent!(r)}</span>
          ))}
        </span>
      ) : null}
      <span className="flex w-4 shrink-0 justify-center pt-0.5">{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-ui font-medium text-ink">{title}</span>
          <span className="text-meta text-ink-faint">
            {[h.durationMs ? `${Math.round(h.durationMs / 1000)} s` : null, fmt(h.at, true)]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </div>
        {h.text ? <Text className="mt-1 text-meta text-ink-muted" clamp>{h.text}</Text> : null}
      </div>
    </li>
  );
}

function Box({ title, tone, children }: { title: string; tone?: "danger" | "warn"; children: React.ReactNode }) {
  return (
    <section
      className={cn(
        "rounded border p-4",
        tone === "danger" ? "border-danger bg-danger-tint" : tone === "warn" ? "border-warn bg-warn-tint" : "border-line bg-panel",
      )}
    >
      <h3 className={cn("mb-2 text-ui font-semibold", tone === "danger" ? "text-danger" : "text-ink")}>{title}</h3>
      {children}
    </section>
  );
}

/** Texto del tablero: respeta saltos de línea y resalta `código` y referencias a tareas. */
function Text({ children, className, clamp }: { children: string; className?: string; clamp?: boolean }) {
  const parts = children.split(/(`[^`]+`)/g);
  return (
    <p className={cn("whitespace-pre-wrap break-words text-ui leading-6 text-ink", clamp && "line-clamp-6", className)}>
      {parts.map((p, i) =>
        p.startsWith("`") && p.endsWith("`") && p.length > 2 ? (
          <code key={i} className="rounded bg-surface-sunk px-1 font-mono text-[12px]">
            {p.slice(1, -1)}
          </code>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </p>
  );
}

function Checklist({ items }: { items: { index: number; text: string; checked: boolean }[] }) {
  return (
    <ul className="flex flex-col gap-2">
      {items.map((c) => (
        <li key={c.index} className="flex gap-2 text-ui">
          {c.checked ? (
            <CheckSquare size={16} className="mt-0.5 shrink-0 text-ok" aria-label={tr("cumplido")} />
          ) : (
            <Square size={16} className="mt-0.5 shrink-0 text-ink-faint" aria-label={tr("pendiente")} />
          )}
          <span className={cn("leading-6", c.checked ? "text-ink" : "text-ink-muted")}>
            <span className="mr-1 text-ink-faint">#{c.index}</span>
            {c.text}
          </span>
        </li>
      ))}
    </ul>
  );
}

function PathList({ items, icon }: { items: string[]; icon: React.ReactNode }) {
  return (
    <ul className="flex flex-col gap-1">
      {items.map((p) => (
        <li key={p} className="flex items-start gap-1.5 text-meta text-ink-muted" title={p}>
          <span className="mt-0.5 shrink-0">{icon}</span>
          <code className="break-all font-mono">{p}</code>
        </li>
      ))}
    </ul>
  );
}

function Pill({ children }: { children: React.ReactNode }) {
  return <span className="rounded bg-neutral-tint px-1.5 py-0.5 text-[11px] text-ink-muted">{children}</span>;
}

function RunStatus({ status }: { status: string }) {
  const map: Record<string, [string, string]> = {
    done: ["integrada", "bg-ok-tint text-ok"],
    running: [tr("en curso"), "bg-accent-tint text-accent-text"],
    blocked: ["bloqueada", "bg-danger-tint text-danger"],
    pending: ["pendiente", "bg-neutral-tint text-ink-muted"],
  };
  const [label, cls] = map[status] ?? [status, "bg-neutral-tint text-ink-muted"];
  return <span className={cn("rounded px-1.5 py-0.5 text-[11px] font-medium", cls)}>{label}</span>;
}

function attemptLabel(key: string) {
  const [kind, role] = key.split(":");
  if (kind === "verify") return tr("tests fallaron → {role}", { role });
  if (kind === "merge") return tr("conflictos al integrar → {role}", { role });
  return tr("devoluciones a {key}", { key });
}

function fmt(iso: string | null | undefined, short = false) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return short ? d.toLocaleTimeString([], { hourCycle: "h23", hour: "2-digit", minute: "2-digit" }) : d.toLocaleString(intlLocale(), { hourCycle: "h23" });
}
