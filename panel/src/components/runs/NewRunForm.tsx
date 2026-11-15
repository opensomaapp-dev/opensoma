"use client";

import { useState, useRef } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { DownloadCloud, FileCog, ListTodo, Play, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { type PublishedRun, type SpecInput, bringRun, listPublishedRuns, listRuns, startRun } from "@/lib/api/runs";
import { listInstalledTeams } from "@/lib/api/teams";
import { getTeam } from "@/lib/api/team";
import { specKey, specLabel } from "@/lib/spec";
import type { SharedBoard } from "@/lib/fs/shared-board-fs";
import { cn } from "@/lib/utils";
import { ProjectDataDialog } from "@/components/project/ProjectDataDialog";
import { DoctorButton } from "./DoctorButton";
import { SpecFilesField, specFileList } from "./SpecFilesField";
import { useCada } from "@/lib/live/live";
import { tr } from "@/i18n/text";

const SPEC_KINDS: { id: NonNullable<SpecInput>["kind"] | "none"; label: string; placeholder: string }[] = [
  { id: "notion", label: tr("Notion"), placeholder: "https://www.notion.so/tu-equipo/Requisitos-…" },
  { id: "file", label: tr("Archivos"), placeholder: "docs/requisitos/usuarios.md" },
  { id: "text", label: tr("Pegar texto"), placeholder: tr("Pegá acá la especificación (historias, criterios de aceptación…)") },
  { id: "url", label: tr("Otra URL"), placeholder: "https://…" },
  { id: "none", label: tr("Sin especificación aparte"), placeholder: "" },
];

export const RUN_STATUS_TEXT: Record<string, string> = { done: "terminada", stopped: "detenida", blocked: "bloqueada", failed: tr("con error"), running: "cortada" };

/**
 * «Nueva sesión: una orden para el equipo»: el formulario para arrancar una sesión (equipo, de qué sesión parte, la
 * orden y la especificación, con el chequeo y los datos del proyecto). Lo usan la pantalla Sesiones y la Oficina
 * (su pantalla de «Nueva sesión»): es uno solo, así las dos piden lo mismo y validan igual.
 *
 * `projectTask`: la tarea del tablero del proyecto (el compartido entre PCs) desde la que se lanza. La sesión queda
 * atada a ella: al lanzar se toma para esta PC y, cuando la sesión termina, se da por hecha sola.
 */
export function NewRunForm({ onStarted, className, projectTask = null, onClearProjectTask }: { onStarted: (id: string) => void; className?: string; projectTask?: string | null; onClearProjectTask?: () => void }) {
  // Con los avisos de cambios conectados, preguntar es solo el respaldo (ver lib/live/live.tsx)
  const cada = useCada();
  const [order, setOrder] = useState("");
  const [specKind, setSpecKind] = useState<(typeof SPEC_KINDS)[number]["id"]>("notion");
  const [specValue, setSpecValue] = useState("");
  const [busy, setBusy] = useState(false);
  const runs = useQuery({ queryKey: ["runs"], queryFn: listRuns, refetchInterval: cada(5000) });
  const team = useQuery({ queryKey: ["team"], queryFn: getTeam, staleTime: 30_000 });
  const teams = useQuery({ queryKey: ["installed-teams"], queryFn: listInstalledTeams, refetchInterval: cada(10_000) });
  const [teamChoice, setTeamChoice] = useState(""); // "" = el por defecto
  // La tarea del proyecto desde la que se lanza (misma consulta que la pantalla Pisos)
  const board = useQuery({
    queryKey: ["pisos", "tablero"],
    queryFn: async () => {
      const r = await fetch("/api/shared-board", { cache: "no-store" });
      if (!r.ok) throw new Error((await r.json().catch(() => null))?.message ?? tr("No se pudo leer"));
      return (await r.json()) as SharedBoard;
    },
    enabled: Boolean(projectTask),
    staleTime: 10_000,
  });
  const task = projectTask ? (board.data?.tasks.find((t) => t.id === projectTask) ?? null) : null;
  const taskFromOther = Boolean(task?.status === "doing" && task.claim?.floor && task.claim.floor !== board.data?.floor);
  const taskProblem = !projectTask
    ? null
    : board.isLoading
      ? tr("Leyendo el tablero del proyecto…")
      : board.data?.offline || board.isError
        ? tr("No se pudo llegar al repositorio remoto: para tomar la tarea hace falta conexión.")
        : !task
          ? tr("La tarea {id} ya no está en el tablero del proyecto.", { id: projectTask })
          : task.status === "done"
            ? tr("La tarea {id} ya está terminada.", { id: projectTask })
            : taskFromOther
              ? tr("La tarea {id} ya la tomó {who}.", { id: projectTask, who: task.claim?.floor ?? tr("otra PC") })
              : task.waitingFor?.length
                ? tr("La tarea {id} espera a {ids}: tienen que terminar antes.", { id: projectTask, ids: task.waitingFor.join(", ") })
                : task.assignedTo && task.assignedTo !== board.data?.floor
                  ? tr("La tarea {id} le toca a {pc}.", { id: projectTask, pc: task.assignedTo })
                  : null;
  // Sin escribir nada, la orden es la tarea misma
  // Con lo que tiene que entregar y lo que ya dejaron los frentes de los que depende (su sesión y su rama)
  const taskDeps = (task?.dependsOn ?? []).map((d) => board.data?.tasks.find((t) => t.id === d)).filter((t) => t !== undefined);
  const taskOrder = task
    ? tr("Tarea {id} del proyecto: {title}", { id: task.id, title: task.title }) +
      (task.description ? "\n\n" + task.description : "") +
      (task.deliverables ? "\n\n" + tr("Qué hay que entregar: {text}", { text: task.deliverables }) : "") +
      (taskDeps.length ? "\n\n" + tr("Se apoya en estos trabajos ya terminados del proyecto:") + taskDeps.map((d) => `\n- ${d.id} ${d.title}${d.deliverables ? ` — ${d.deliverables}` : ""}${d.note ? ` (${d.note})` : ""}`).join("") : "") +
      // Los contratos: los que este frente escribe (otros van a trabajar contra ellos) y los que tiene que respetar
      (task.contracts?.length ? "\n\n" + tr("Contratos que este trabajo tiene que dejar escritos (otros frentes van a trabajar contra ellos): {list}", { list: task.contracts.join(", ") }) : "") +
      (task.expects?.length ? "\n\n" + tr("Contratos que tiene que respetar tal como están, sin cambiarlos (si alguno no alcanza, avisá en vez de modificarlo): {list}", { list: task.expects.map((c) => `${c.file} (${c.from})`).join(", ") }) : "")
    : "";
  const [fromChoice, setFromChoice] = useState(""); // "" = de donde está la carpeta del proyecto
  // Sesiones publicadas por otras PCs (se buscan en el repositorio remoto recién cuando la persona lo pide: tarda)
  const queryClient = useQueryClient();
  const [remote, setRemote] = useState<{ state: "idle" | "loading" | "ready"; items: PublishedRun[]; error: string | null }>({ state: "idle", items: [], error: null });
  const [bringing, setBringing] = useState<string | null>(null);
  async function searchRemote() {
    setRemote({ state: "loading", items: [], error: null });
    try {
      setRemote({ state: "ready", items: (await listPublishedRuns()).filter((r) => !r.own), error: null });
    } catch (err) {
      setRemote({ state: "ready", items: [], error: err instanceof Error ? err.message : String(err) });
    }
  }
  async function bring(id: string) {
    setBringing(id);
    try {
      await bringRun(id);
      await queryClient.invalidateQueries({ queryKey: ["runs"] });
      setFromChoice(id);
      setRemote((r) => ({ ...r, items: r.items.map((x) => (x.id === id ? { ...x, here: true } : x)) }));
      toast.success(tr("Sesión traída: la nueva sesión va a partir de ella"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBringing(null);
    }
  }
  // Faltan datos que piden los packs del equipo: se completan en un formulario y se vuelve a lanzar
  const [projectData, setProjectData] = useState(false);
  // Una sesión a la vez: la que trabaja (o espera tu aprobación) ocupa la carpeta del proyecto
  const busyRun = runs.data?.items.find((r) => r.working || r.status === "waiting_approval");
  const current = runs.data?.current;
  const currentRun = current?.runId ? runs.data?.items.find((r) => r.id === current.runId) : null;
  // Sesiones anteriores que se pueden continuar (las que no están trabajando, con su rama)
  const previous = (runs.data?.items ?? []).filter((r) => r.branch && !r.working && r.status !== "waiting_approval" && r.id !== current?.runId);
  const kind = SPEC_KINDS.find((k) => k.id === specKind)!;
  const hasSpec = specKind === "file" ? specFileList(specValue).length > 0 : specKind !== "none" && specValue.trim().length > 0;
  // Sesiones que ya trabajaron esta misma especificación (terminadas): si ya está hecha, el equipo no tendrá qué hacer
  const key = hasSpec ? specKey({ kind: specKind, value: specValue }) : null;
  const sameSpec = key ? (runs.data?.items ?? []).filter((r) => r.status === "done" && specKey(r.spec) === key) : [];
  // Con especificación, la orden es opcional: el equipo construye lo que ella pide
  const effectiveOrder = order.trim() || taskOrder || (hasSpec ? tr("Implementar todo lo que pide la especificación.") : "");
  const missingSecrets = (team.data?.secrets ?? []).filter((s) => !s.set).map((s) => s.name);
  const blockedReason = !team.data?.exists
    ? tr("Primero armá el equipo.")
    : taskProblem
      ? taskProblem
    : busyRun
      ? tr("Ya hay una sesión trabajando: «{v1}». Una sesión a la vez: esperá a que termine o detenela.", { v1: busyRun.order.slice(0, 60) })
    : missingSecrets.length
      ? tr("Falta cargar {v1} en Claves.", { v1: missingSecrets.join(", ") })
      : effectiveOrder.length < 10
        ? tr("Escribí qué hay que construir o indicá la especificación.")
        : null;

  // El formulario se manda una sola vez. `busy` deshabilita el botón recién en el próximo dibujo: un segundo envío que
  // llega antes (doble clic, Enter y clic a la vez) pasaba igual y lanzaba dos sesiones; la segunda quedaba rechazada
  // («ya hay una sesión trabajando») y era la que se terminaba mostrando. Esta marca corta en el momento.
  const sending = useRef(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (blockedReason || sending.current) return;
    sending.current = true;
    setBusy(true);
    try {
      const value = specKind === "file" ? specFileList(specValue).join("\n") : specValue.trim();
      const spec: SpecInput = hasSpec ? { kind: specKind as NonNullable<SpecInput>["kind"], value } : null;
      const { id } = await startRun(effectiveOrder, spec, teamChoice || null, fromChoice || null, projectTask);
      toast.success(tr("El equipo empezó a trabajar"));
      onStarted(id);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (message.startsWith("Faltan datos del proyecto")) setProjectData(true);
      else toast.error(message);
      setBusy(false);
      sending.current = false;
    }
  }
  return (
    <>
        <form onSubmit={submit} className={cn("rounded-container border border-line bg-panel p-4", className)}>
          <h2 className="text-[15px] font-semibold text-ink">{tr("Nueva sesión: una orden para el equipo")}</h2>
          <p className="mt-1 text-ui text-ink-muted">
            {tr("El equipo trabaja solo en su propia rama (opensoma/…), en la carpeta del proyecto: se consulta entre sí, prueba cada integración y se frena en tus puntos de aprobación. La rama de la que partís queda intacta.")}
          </p>
          {projectTask ? (
            <div className="mt-3 flex items-start gap-2 rounded border border-accent bg-accent-tint px-3 py-2" role="status">
              <ListTodo size={15} className="mt-0.5 shrink-0 text-accent-text" aria-hidden />
              <span className="min-w-0 flex-1 text-meta text-ink">
                <span className="font-medium">
                  {tr("Para la tarea del proyecto")} <span className="font-mono">{projectTask}</span>
                  {task ? " · " + task.title : ""}
                </span>
                <span className="block text-ink-muted">{tr("Al lanzar, la tarea queda tomada por esta PC; cuando la sesión termina, se da por hecha sola y las otras PCs lo ven.")}</span>
              </span>
              {onClearProjectTask ? (
                <Button type="button" variant="ghost" size="icon" onClick={onClearProjectTask} title={tr("Lanzar sin atarla a la tarea")} aria-label={tr("Lanzar sin atarla a la tarea")}>
                  <X size={14} aria-hidden />
                </Button>
              ) : null}
            </div>
          ) : null}
          {(teams.data?.items.length ?? 0) > 1 ? (
            <div className="mt-4 flex flex-col gap-1.5">
              <Label htmlFor="team-choice">{tr("Equipo")}</Label>
              <select
                id="team-choice"
                className="h-control rounded border border-line-strong bg-surface px-2 text-ui text-ink sm:w-80"
                value={teamChoice}
                onChange={(e) => setTeamChoice(e.target.value)}
              >
                {teams.data!.items
                  .filter((t) => !t.error)
                  .map((t) => (
                    <option key={t.name} value={t.isDefault ? "" : t.name}>
                      {t.name}
                      {t.isDefault ? " " + tr("(por defecto)") : ""} · {t.roles} {tr("roles")}
                    </option>
                  ))}
              </select>
            </div>
          ) : null}
          {team.data?.exists ? (
            // Antes de lanzar: el chequeo y los datos del proyecto, del equipo que va a trabajar
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <DoctorButton team={teamChoice || null} />
              <Button type="button" variant="ghost" onClick={() => setProjectData(true)}>
                <FileCog aria-hidden /> {tr("Datos del proyecto")}
              </Button>
            </div>
          ) : null}
          {currentRun || previous.length ? (
            <div className="mt-4 flex flex-col gap-1.5">
              <Label htmlFor="from-choice">{tr("Parte de")}</Label>
              <select
                id="from-choice"
                className="h-control rounded border border-line-strong bg-surface px-2 text-ui text-ink sm:max-w-xl"
                value={fromChoice}
                onChange={(e) => setFromChoice(e.target.value)}
              >
                <option value="">
                  {currentRun
                    ? tr("Lo que hizo «{v1}»{v2} — donde está el proyecto ahora", { v1: currentRun.order.slice(0, 50), v2: currentRun.team ? ` (equipo ${currentRun.team})` : "" })
                    : tr("Donde está el proyecto ahora{v1}", { v1: current?.branch ? ` (rama ${current.branch})` : "" })}
                </option>
                {previous.map((r) => (
                  <option key={r.id} value={r.id}>
                    {tr("Lo que hizo «")}{r.order.slice(0, 50)}»{r.team ? " " + tr("(equipo {team})", { team: r.team }) : ""} · {r.importedFrom ? tr("traída de {from}", { from: r.importedFrom }) : (RUN_STATUS_TEXT[r.status] ?? r.status)}
                  </option>
                ))}
              </select>
              <p className="text-meta text-ink-faint">
                {tr("El equipo arranca con ese trabajo ya hecho y recibe el resumen de esa sesión, así construye sobre él (ej. el front sobre el backend).")}
              </p>
            </div>
          ) : null}
          {/* Partir de lo que hizo otra PC: las sesiones que publicó en el repositorio remoto del proyecto */}
          <div className="mt-3 flex flex-col gap-2">
            <div>
              <Button type="button" variant="ghost" disabled={remote.state === "loading"} onClick={() => void searchRemote()}>
                <DownloadCloud aria-hidden /> {remote.state === "loading" ? tr("Buscando en el repositorio remoto…") : tr("Sesiones de otras PCs")}
              </Button>
            </div>
            {remote.state === "ready" && remote.error ? <p className="text-meta text-danger">{remote.error}</p> : null}
            {remote.state === "ready" && !remote.error && !remote.items.length ? (
              <p className="text-meta text-ink-faint">{tr("Ninguna otra PC publicó una sesión de este proyecto. En la otra PC, abrí la sesión terminada y apretá «Publicar para otras PCs».")}</p>
            ) : null}
            {remote.items.length ? (
              <ul className="flex flex-col rounded border border-line sm:max-w-xl">
                {remote.items.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2 last:border-b-0">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-ui text-ink">{r.order.split("\n")[0].slice(0, 80)}</span>
                      <span className="block truncate text-meta text-ink-muted">
                        {[r.publishedBy.floor ?? r.publishedBy.account, r.team ? tr("equipo {team}", { team: r.team }) : null, r.tasks.total ? tr("{a} de {b} tareas", { a: r.tasks.done, b: r.tasks.total }) : null].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    {r.here ? (
                      <Button type="button" variant={fromChoice === r.id ? "secondary" : "ghost"} onClick={() => setFromChoice(r.id)}>
                        {fromChoice === r.id ? tr("Parte de esta") : tr("Partir de esta")}
                      </Button>
                    ) : (
                      <Button type="button" variant="secondary" disabled={bringing !== null} onClick={() => void bring(r.id)}>
                        {bringing === r.id ? tr("Trayendo…") : tr("Traer y partir de esta")}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <Label htmlFor="order" className="mt-4 block">
            {tr("Qué hay que construir")} {hasSpec ? <span className="font-normal text-ink-faint">{tr("(opcional si indicás la especificación)")}</span> : null}
          </Label>
          <Textarea
            id="order"
            className="mt-1.5"
            rows={3}
            value={order}
            onChange={(e) => setOrder(e.target.value)}
            placeholder={
              taskOrder
                ? tr("Si lo dejás vacío, la orden es la tarea: «{title}». Escribí acá si querés precisar algo.", { title: task?.title ?? "" })
                : hasSpec
                ? tr("Si lo dejás vacío, el equipo implementa todo lo que pide la especificación.")
                : tr("Ej.: Implementar el módulo de auditoría de usuarios según la especificación.")
            }
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && !blockedReason) submit(e);
            }}
          />
          <div className="mt-4 flex flex-col gap-1.5">
            <Label htmlFor="spec">{tr("Especificación")}</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <select
                className="h-control rounded border border-line-strong bg-surface px-2 text-ui text-ink sm:w-52"
                value={specKind}
                onChange={(e) => {
                  // Los archivos se guardan uno por línea: al pasar a otro tipo, no se arrastra la lista
                  if (specKind === "file" || e.target.value === "file") setSpecValue("");
                  setSpecKind(e.target.value as typeof specKind);
                }}
                aria-label={tr("Tipo de especificación")}
              >
                {SPEC_KINDS.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.label}
                  </option>
                ))}
              </select>
              {specKind === "text" ? (
                <Textarea id="spec" rows={5} value={specValue} onChange={(e) => setSpecValue(e.target.value)} placeholder={kind.placeholder} className="flex-1" />
              ) : specKind === "file" ? (
                <SpecFilesField value={specValue} onChange={setSpecValue} />
              ) : specKind !== "none" ? (
                <Input id="spec" value={specValue} onChange={(e) => setSpecValue(e.target.value)} placeholder={kind.placeholder} className="flex-1" />
              ) : null}
            </div>
            {specKind === "file" ? (
              <span className="text-meta text-ink-faint">
                {tr("Podés darle varios: el pedido y el material con el que se trabaja (de cualquier carpeta o disco; lo de afuera se copia a specs/fuentes/ del proyecto). El equipo los lee todos antes de planificar.")}
              </span>
            ) : null}
            {specKind === "notion" ? (
              <span className="text-meta text-ink-faint">
                {tr("El analista la lee con la herramienta Notion (asignala en Armar equipo y cargá el token una vez).")}
              </span>
            ) : null}
            {sameSpec.length ? (
              <div className="rounded border border-warn bg-warn-tint px-3 py-2 text-meta text-ink" role="status">
                <span className="font-medium text-warn">{tr("Esta especificación ya la trabajó")} {sameSpec.length > 1 ? tr("{length} sesiones", { length: sameSpec.length }) : tr("otra sesión")}:</span>{" "}
                {sameSpec.slice(0, 3).map((r, i) => (
                  <span key={r.id}>
                    {i > 0 ? " · " : ""}
                    <Link href={`/sessions/${r.id}`} className="text-accent underline">
                      {r.id}
                    </Link>{" "}
                    ({RUN_STATUS_TEXT[r.status] ?? r.status}
                    {r.nothingPending ? tr(", sin nada pendiente") : ""})
                  </span>
                ))}
                {tr(". Si lo pedido ya está hecho, el equipo va a responder que no hay nada pendiente: fijate que sea la página que querés")}
                {specLabel({ kind: "notion", value: specValue.trim() }) !== "Notion" && specKind === "notion" ? ` («${specLabel({ kind: "notion", value: specValue.trim() }).replace(/^Notion · /, "")}»)` : ""}{tr(", o escribí en la orden qué cambiar.")}
              </div>
            ) : null}
          </div>
          <div className="mt-4 flex items-center justify-between gap-2">
            {blockedReason ? (
              <span className="text-meta text-warn">
                {blockedReason}{" "}
                {missingSecrets.length ? (
                  <Link href="/keys" className="font-medium text-accent underline">
                    {tr("Ir a Claves")}
                  </Link>
                ) : null}
              </span>
            ) : (
              <span className="text-meta text-ink-faint">{tr("Ctrl+Enter para enviar")}</span>
            )}
            <Button type="submit" disabled={busy || Boolean(blockedReason)} title={blockedReason ?? undefined}>
              <Play aria-hidden /> {tr("Poner a trabajar al equipo")}
            </Button>
          </div>
        </form>
        <ProjectDataDialog
          open={projectData}
          onOpenChange={setProjectData}
          team={teamChoice || null}
          onSaved={() => toast.success(tr("Listo: ya podés lanzar la orden"))}
        />
    </>
  );
}
