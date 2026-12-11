"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { BatteryWarning, Check, CloudUpload, Flag, Hand, Hourglass, ListTodo, MonitorSmartphone, Pencil, Play, Plus, RotateCcw, Sparkles, Trash2, Undo2, WifiOff, Wrench } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Pager, usePaged } from "@/components/ui/pager";
import { Textarea } from "@/components/ui/textarea";
import { Markdown } from "@/components/board/Markdown";
import { Loading } from "@/components/feedback/Loading";
import type { PlanProposal, SharedBoard as Board, SharedOp, SharedTask } from "@/lib/fs/shared-board-fs";
import { cn } from "@/lib/utils";
import { announceFloorNews, useFloorNews } from "@/lib/floor-news";
import { floorLabel, floorTeamNames, teamTitle } from "@/lib/floor-names";
import { teamsForCraft } from "@/lib/craft";
import { planRepeats } from "@/lib/plan-repeats";
import { RepoHint } from "./RepoHint";
import { listInstalledTeams } from "@/lib/api/teams";
import { dateLocale, intlLocale, tr } from "@/i18n/text";
import { isOut, stalledTools, type FloorQuota } from "@/lib/floors-quota";

/**
 * **El trabajo del proyecto**: el tablero compartido entre todas las PCs (`board/shared.mjs` del motor, por el
 * repositorio remoto). Acá van los trabajos grandes, los que se reparten: cada PC los ve, **toma** uno para que otra no
 * haga lo mismo, y lo da por terminado. No es el tablero de una sesión (ese sigue en «Avance»).
 *
 * Cada tarea es un **frente** del proyecto: puede depender de otras (no se toma hasta que terminen), estar asignada a
 * una PC (solo esa la toma) y decir qué entrega. Con eso se ve el programa: qué espera a qué y qué bloquea a quién.
 *
 * Etapas 3 y 4 de «un proyecto, varias oficinas» (docs/es/arquitectura/18-propuesta-varias-oficinas.md).
 */
const card = "rounded-container border border-line bg-panel";
const select = "h-control rounded border border-line-strong bg-surface px-2 text-ui text-ink";

/** @param fresh  otra PC avisó que el tablero cambió: que no use lo que recordaba */
export async function call(body?: Record<string, unknown>, fresh = false): Promise<Board> {
  const r = await fetch(fresh ? "/api/shared-board?fresco=1" : "/api/shared-board", body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" });
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new Error(data?.message ?? tr("No se pudo leer"));
  return data as Board;
}

const ago = (iso: string | null) => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : formatDistanceToNow(d, { addSuffix: true, locale: dateLocale() });
};
const who = (p: { account: string | null; floor: string | null } | null) => (p?.floor ? floorLabel(p.floor) : (p?.account ?? tr("otra PC")));
export const usd = (n: number) => new Intl.NumberFormat(intlLocale(), { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(n);
/** Una cantidad de tokens, corta: «1,5 M», «320 mil». */
export const tok = (n: number) => new Intl.NumberFormat(intlLocale(), { notation: "compact", maximumFractionDigits: n >= 1e6 ? 1 : 0 }).format(n);
/** Los topes se escriben en millones de tokens («5» = 5 millones): de lo escrito a tokens, y al revés. */
export const capFromText = (v: string): number | null => {
  const n = Number(v.replace(",", "."));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 1e6) : null;
};
export const capToText = (tokens: number | null | undefined) => (tokens ? String(Math.round(tokens / 1e4) / 100).replace(".", ",") : "");

type Draft = { id: string | null; title: string; description: string; deliverables: string; craft: string; assignedTo: string; dependsOn: string[]; budget: string };
const emptyDraft: Draft = { id: null, title: "", description: "", deliverables: "", craft: "", assignedTo: "", dependsOn: [], budget: "" };

/** @param floors  los nombres de las otras PCs de la cuenta (para asignarles un frente) */
export function SharedBoard({ floors = [], quota = [] }: { floors?: string[]; /** el cupo de cada oficina: al pasar un frente frenado se ve cuál tiene */ quota?: FloorQuota[] }) {
  const queryClient = useQueryClient();
  // Se vuelve a preguntar cada tanto (habla con el repositorio remoto)…
  const board = useQuery({ queryKey: ["pisos", "tablero"], queryFn: () => call(), refetchInterval: 30_000 });
  // …y enseguida si otra PC de la cuenta avisa por el puente que lo cambió
  useFloorNews("tablero", () => {
    void call(undefined, true).then((b) => queryClient.setQueryData(["pisos", "tablero"], b)).catch(() => {});
    void queryClient.invalidateQueries({ queryKey: ["pisos", "sprint"] });
  });
  const [busy, setBusy] = useState<string | null>(null);
  // El formulario: para una tarea nueva (id null) o para editar una
  const [draft, setDraft] = useState<Draft | null>(null);

  async function run(op: SharedOp, input: Record<string, unknown> = {}, ok?: string) {
    setBusy(`${op}:${String(input.id ?? "")}`);
    try {
      const after = await call({ op, ...input });
      queryClient.setQueryData(["pisos", "tablero"], after);
      // Sin conexión el cambio no se pierde: queda en esta PC y sube solo al volver
      if (after.offline && after.queued) toast.message(tr("Sin conexión: el cambio quedó guardado en esta PC y sube solo cuando vuelva."));
      else if (ok) toast.success(ok);
      // Que las otras PCs de la cuenta se enteren ya (por el puente), sin esperar a su próxima consulta
      if (!after.offline) announceFloorNews("tablero");
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
      // Si falló porque otra PC la cambió, que se vea cómo quedó
      void queryClient.invalidateQueries({ queryKey: ["pisos", "tablero"] });
      return false;
    } finally {
      setBusy(null);
    }
  }

  const data = board.data;
  const tasks = data?.tasks ?? [];
  // Primero lo del sprint en curso, después lo de los que vienen; adentro, en el orden del programa
  const byOrder = (a: SharedTask, b: SharedTask) => (a.sprint ?? 0) - (b.sprint ?? 0) || (a.order ?? 0) - (b.order ?? 0);
  const todo = tasks.filter((t) => t.status === "todo").sort(byOrder);
  const doing = tasks.filter((t) => t.status === "doing").sort(byOrder);
  const done = tasks.filter((t) => t.status === "done").sort((a, b) => String(b.doneAt ?? "").localeCompare(String(a.doneAt ?? "")));
  const donePaged = usePaged(done, 6);
  const todoPaged = usePaged(todo, 8);

  if (board.isLoading) {
    return (
      <section className={cn(card, "px-4 py-3")}>
        <Loading label={tr("Leyendo el backlog del proyecto…")} />
      </section>
    );
  }
  if (!data || !data.shared) return null; // sin repositorio remoto ya lo avisa la pantalla

  // Las PCs a las que se puede asignar: esta, las otras de la cuenta y las que ya figuran en el tablero
  const pcs = [...new Set([data.floor, ...floors, ...tasks.flatMap((t) => [t.assignedTo, t.claim?.floor ?? null])].filter((x): x is string => Boolean(x)))];
  const edit = (t: SharedTask) => setDraft({ id: t.id, title: t.title, description: t.description ?? "", deliverables: t.deliverables ?? "", craft: t.craft ?? "", assignedTo: t.assignedTo ?? "", dependsOn: t.dependsOn ?? [], budget: capToText(t.budgetTokens) });
  // Sin conexión se sigue: los cambios quedan en la cola de esta PC
  const off = busy !== null;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;
    const input = { title: draft.title, description: draft.description.trim() || null, deliverables: draft.deliverables.trim() || null, craft: draft.craft.trim() || null, assignedTo: draft.assignedTo || null, dependsOn: draft.dependsOn, budgetTokens: capFromText(draft.budget) };
    const ok = draft.id ? await run("edit", { id: draft.id, ...input }, tr("{id} guardada", { id: draft.id })) : await run("create", input, tr("Ítem creado: ya lo ven las otras PCs"));
    if (ok) setDraft(null);
  }

  return (
    <section id="trabajo-del-proyecto" className={cn(card)} aria-label={tr("El backlog del proyecto")}>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <span className="text-ink-muted">
          <ListTodo size={16} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold text-ink">{tr("El backlog del proyecto")}</h2>
          <p className="text-meta text-ink-muted">{tr("Todo lo que hay que hacer, a la vista de todas las PCs que tienen este repositorio. Lo que hoy se puede hacer es el sprint en curso: cualquier oficina lo toma. Lo que espera a otro ítem se destraba al cerrar el sprint.")}</p>
        </div>
        <Button type="button" variant="secondary" onClick={() => setDraft((d) => (d && !d.id ? null : { ...emptyDraft }))}>
          <Plus aria-hidden /> {tr("Nuevo ítem")}
        </Button>
      </div>

      {data.offline ? (
        <p className="flex items-start gap-2 border-b border-line px-4 py-2 text-meta text-warn" role="status">
          <WifiOff size={14} className="mt-0.5 shrink-0" aria-hidden />
          <span>
            {data.queued
              ? tr("{n, plural, one {Sin conexión: se muestra la última copia. Hay # cambio de esta PC sin subir; sube solo cuando vuelva.} other {Sin conexión: se muestra la última copia. Hay # cambios de esta PC sin subir; suben solos cuando vuelva.}}", { n: data.queued })
              : tr("Sin conexión con el repositorio remoto: se muestra la última copia. Podés seguir: lo que cambies queda en esta PC y sube solo cuando vuelva.")}
            {data.error ? <span className="block whitespace-pre-wrap text-ink-faint">{data.error.split("\n").slice(-2).join("\n")}</span> : null}
          </span>
        </p>
      ) : null}

      {data.notes?.length ? (
        <div className="flex items-start gap-2 border-b border-line bg-warn-tint px-4 py-2 text-meta text-ink" role="alert">
          <CloudUpload size={14} className="mt-0.5 shrink-0 text-warn" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="font-medium">{tr("Algunos cambios hechos sin conexión no entraron, porque otra PC cambió lo mismo antes:")}</p>
            <ul className="mt-0.5 list-disc pl-5 text-ink-muted">
              {data.notes.map((n, i) => (
                <li key={`${n.at}-${i}`}>{n.text}</li>
              ))}
            </ul>
          </div>
          <Button type="button" variant="ghost" disabled={off} onClick={() => void run("notes")}>
            {tr("Entendido")}
          </Button>
        </div>
      ) : null}

      <RepoHint />

      <Proposal offline={data.offline} tasks={data.tasks} />

      {/* Tarea nueva o editar una: en una ventana. (Antes el formulario aparecía arriba del tablero, y al editar desde
          la ventana de una tarea quedaba tapado por ella: parecía que el botón no hacía nada) */}
      <Dialog open={Boolean(draft)} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto border border-line sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{draft?.id ? tr("Editar {id}", { id: draft.id }) : tr("Nuevo ítem")}</DialogTitle>
            <DialogDescription>{tr("Decí de cuáles depende y a qué PC le toca: de las dependencias sale en qué sprint cae.")}</DialogDescription>
          </DialogHeader>
          {draft ? (
        <form className="flex flex-col gap-3" onSubmit={save}>
          <Input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder={tr("Qué hay que hacer (ej. Backend de turnos)")} maxLength={200} autoFocus aria-label={tr("Título de la tarea")} />
          <Textarea value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} placeholder={tr("Detalle, si hace falta: alcance, de qué depende, dónde está la especificación")} rows={3} maxLength={8000} aria-label={tr("Detalle de la tarea")} />
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="frente-entrega">{tr("Qué entrega")}</Label>
              <Input id="frente-entrega" value={draft.deliverables} onChange={(e) => setDraft({ ...draft, deliverables: e.target.value })} placeholder={tr("Ej.: la API funcionando y su contrato en specs/turnos-api.md")} maxLength={2000} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="frente-pc">{tr("A qué PC le toca")}</Label>
              <select id="frente-pc" className={select} value={draft.assignedTo} onChange={(e) => setDraft({ ...draft, assignedTo: e.target.value })}>
                <option value="">{tr("A cualquiera (la que la tome primero)")}</option>
                {pcs.map((p) => (
                  <option key={p} value={p}>
                    {p === data.floor ? tr("{pc} (esta PC)", { pc: floorLabel(p) }) : floorLabel(p)}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex flex-col gap-1.5 lg:max-w-md">
            <Label htmlFor="frente-oficio">{tr("Qué oficio pide, opcional")}</Label>
            <Input id="frente-oficio" value={draft.craft} onChange={(e) => setDraft({ ...draft, craft: e.target.value })} placeholder={tr("Ej.: interfaz web, pruebas, redacción")} maxLength={60} />
            <p className="text-meta text-ink-faint">{tr("El tipo de trabajo, en pocas palabras. Con eso cada PC ve qué equipo suyo lo puede hacer.")}</p>
          </div>
          <div className="flex flex-col gap-1.5 lg:max-w-xs">
            <Label htmlFor="frente-tope">{tr("Tope de consumo (millones de tokens), opcional")}</Label>
            <Input id="frente-tope" inputMode="decimal" value={draft.budget} onChange={(e) => setDraft({ ...draft, budget: e.target.value.replace(/[^0-9.,]/g, "") })} placeholder={tr("Sin tope")} maxLength={12} />
            <p className="text-meta text-ink-faint">{tr("Si sus sesiones llegan a ese consumo, se frenan antes del paso siguiente. Se mide en tokens porque es lo que informan casi todas las herramientas.")}</p>
          </div>
          {tasks.some((t) => t.id !== draft.id) ? (
            <fieldset className="flex flex-col gap-1.5">
              <legend className="text-ui font-medium text-ink">{tr("Depende de")}</legend>
              <p className="text-meta text-ink-faint">{tr("No se va a poder tomar hasta que estas terminen.")}</p>
              <div className="flex flex-wrap gap-1.5">
                {tasks
                  .filter((t) => t.id !== draft.id)
                  .map((t) => {
                    const on = draft.dependsOn.includes(t.id);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setDraft({ ...draft, dependsOn: on ? draft.dependsOn.filter((d) => d !== t.id) : [...draft.dependsOn, t.id] })}
                        className={cn("inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-meta", on ? "border-accent bg-accent-tint text-accent-text" : "border-line text-ink-muted hover:bg-surface-hover")}
                      >
                        <span className="font-mono">{t.id}</span>
                        <span className="truncate">{t.title}</span>
                      </button>
                    );
                  })}
              </div>
            </fieldset>
          ) : null}
          <div className="flex gap-2">
            <Button type="submit" disabled={off || draft.title.trim().length < 3}>
              {busy === "create:" || (draft.id && busy === `edit:${draft.id}`) ? tr("Guardando…") : draft.id ? tr("Guardar") : tr("Crear")}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setDraft(null)}>
              {tr("Cancelar")}
            </Button>
          </div>
        </form>
          ) : null}
        </DialogContent>
      </Dialog>

      {!tasks.length ? <p className="px-4 py-4 text-ui text-ink-muted">{tr("El backlog está vacío. Creá los ítems grandes (uno por parte del proyecto), o pedile el backlog al equipo Scrum.")}</p> : null}

      {tasks.length ? (
        <div className="grid grid-cols-1 gap-3 border-t border-line bg-surface-sunk p-3 lg:grid-cols-3">
          <Column title={tr("Por hacer")} count={todo.length} dot="bg-ink-faint">
            {todoPaged.rows.map((t) => {
              const waiting = t.waitingFor ?? [];
              const forOther = Boolean(t.assignedTo && t.assignedTo !== data.floor);
              const blocked = waiting.length > 0 || forOther;
              return (
                <TaskRow key={t.id} task={t} mine={data.floor}>
                  {!blocked ? (
                    <>
                      <Button type="button" variant="secondary" disabled={off} onClick={() => void run("claim", { id: t.id }, tr("{id} es de esta PC", { id: t.id }))} title={tr("La marca como en curso en esta PC")}>
                        <Hand aria-hidden /> {busy === `claim:${t.id}` ? tr("Tomando…") : tr("Tomar")}
                      </Button>
                      <LaunchLink id={t.id} disabled={data.offline} />
                    </>
                  ) : null}
                  <IconAction label={tr("Editar")} disabled={off} onClick={() => edit(t)}>
                    <Pencil size={14} aria-hidden />
                  </IconAction>
                  <IconAction label={tr("Quitar del backlog")} disabled={off} onClick={() => void run("remove", { id: t.id })}>
                    <Trash2 size={14} aria-hidden />
                  </IconAction>
                </TaskRow>
              );
            })}
          </Column>
          <Column title={tr("En curso")} count={doing.length} dot="bg-accent">
            {doing.map((t) => {
              const mine = Boolean(t.claim?.floor && t.claim.floor === data.floor);
              return (
                <TaskRow key={t.id} task={t} mine={data.floor} detail={`${mine ? tr("En esta PC") : tr("La tiene {who}", { who: who(t.claim) })}${ago(t.claim?.at ?? null) ? ` · ${ago(t.claim?.at ?? null)}` : ""}`} tone={mine ? "accent" : undefined}>
                  {/* Se quedó sin cupo: pasarla a una PC que tenga */}
                  {t.stalled ? <MoveTo pcs={pcs.filter((p) => p !== t.claim?.floor)} out={pcs.filter((p) => isOut(p, stalledTools(t.stalled?.tool), quota))} mine={data.floor} disabled={off} onMove={(to) => void run("move", { id: t.id, to }, tr("{id} pasó a {pc}", { id: t.id, pc: to }))} /> : null}
                  {mine ? (
                    <>
                      <Button type="button" variant="secondary" disabled={off} onClick={() => void run("finish", { id: t.id }, tr("{id} terminada", { id: t.id }))}>
                        <Check aria-hidden /> {busy === `finish:${t.id}` ? tr("Guardando…") : tr("Terminar")}
                      </Button>
                      {t.claim?.run ? (
                        <Link href={`/sessions/${t.claim.run}`} className="inline-flex h-control items-center rounded px-2 text-[13px] font-medium text-accent hover:underline">
                          {tr("Ver su sesión")}
                        </Link>
                      ) : (
                        <LaunchLink id={t.id} disabled={data.offline} />
                      )}
                      <IconAction label={tr("Editar")} disabled={off} onClick={() => edit(t)}>
                        <Pencil size={14} aria-hidden />
                      </IconAction>
                      <IconAction label={tr("Soltarla (vuelve a «Por hacer»)")} disabled={off} onClick={() => void run("release", { id: t.id })}>
                        <Undo2 size={14} aria-hidden />
                      </IconAction>
                    </>
                  ) : (
                    <IconAction
                      label={tr("Soltarla a la fuerza (si esa PC ya no la está haciendo)")}
                      disabled={off}
                      onClick={() => {
                        if (window.confirm(tr("{id} la tiene {who}. ¿La soltás igual? Hacelo solo si esa PC ya no la está haciendo.", { id: t.id, who: who(t.claim) }))) void run("release", { id: t.id, force: true });
                      }}
                    >
                      <Undo2 size={14} aria-hidden />
                    </IconAction>
                  )}
                </TaskRow>
              );
            })}
          </Column>
          <Column title={tr("Terminadas")} count={done.length} dot="bg-ok">
            {donePaged.rows.map((t) => (
              <TaskRow key={t.id} task={t} mine={data.floor} detail={`${who(t.doneBy)}${ago(t.doneAt) ? ` · ${ago(t.doneAt)}` : ""}`} muted>
                <IconAction label={tr("Volver a abrirla")} disabled={off} onClick={() => void run("reopen", { id: t.id })}>
                  <RotateCcw size={14} aria-hidden />
                </IconAction>
              </TaskRow>
            ))}
          </Column>
          {/* Los paginadores, al pie y en el centro del tablero (no debajo de su columna, que quedaban a un costado) */}
          {todoPaged.pager.pages > 1 || donePaged.pager.pages > 1 ? (
            <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-2 border-t border-line pt-3 lg:col-span-3">
              {todoPaged.pager.pages > 1 ? (
                <div className="flex items-center gap-2">
                  <span className="text-meta font-medium text-ink-muted">{tr("Por hacer")}</span>
                  <Pager {...todoPaged.pager} label={tr("Páginas de tareas por hacer")} className="[&>span:first-child]:mr-2" />
                </div>
              ) : null}
              {donePaged.pager.pages > 1 ? (
                <div className="flex items-center gap-2">
                  <span className="text-meta font-medium text-ink-muted">{tr("Terminadas")}</span>
                  <Pager {...donePaged.pager} label={tr("Páginas de tareas terminadas")} className="[&>span:first-child]:mr-2" />
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

/**
 * La **propuesta de frentes** de un director: un equipo de agentes (una sesión con un equipo que parte el pedido en
 * frentes) deja el plan en el proyecto, y acá una persona lo mira y decide. Recién al sumarla entran las tareas al
 * tablero, todas juntas. Sin propuesta, no se muestra nada.
 *
 * Si el backlog ya tiene ítems sin terminar se avisa antes de sumar, y se marca lo que parece repetido: dos PCs que
 * planifican el mismo pedido dejan cada una su propuesta, y sumar las dos duplica todo el backlog.
 */
function Proposal({ offline, tasks }: { offline: boolean; tasks: { id: string; title: string; status: string }[] }) {
  const queryClient = useQueryClient();
  const plan = useQuery({
    queryKey: ["pisos", "propuesta"],
    queryFn: async () => {
      const r = await fetch("/api/shared-board/plan", { cache: "no-store" });
      if (!r.ok) return null;
      return ((await r.json()) as { plan: PlanProposal | null }).plan;
    },
    refetchInterval: 30_000,
  });
  const [busy, setBusy] = useState<"apply" | "discard" | null>(null);
  const p = plan.data;
  if (!p) return null;
  const { open, repeats } = planRepeats(p.fronts, tasks);
  const repeatOf = new Map(repeats.map((r) => [r.key, r]));

  async function act(action: "apply" | "discard") {
    setBusy(action);
    try {
      const r = await fetch("/api/shared-board/plan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
      const body = await r.json().catch(() => null);
      if (!r.ok) throw new Error(body?.message ?? tr("No se pudo completar la operación. Reintentar"));
      if (action === "apply") toast.success(tr("{n, plural, one {# ítem sumado al backlog} other {# ítems sumados al backlog}}", { n: body?.created?.length ?? 0 }));
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["pisos", "propuesta"] }), queryClient.invalidateQueries({ queryKey: ["pisos", "tablero"] })]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-2 border-b border-line bg-accent-tint px-4 py-3" role="region" aria-label={tr("Propuesta para el backlog")}>
      <div className="flex flex-wrap items-start gap-2">
        <Sparkles size={16} className="mt-0.5 shrink-0 text-accent-text" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-ui font-medium text-ink">{tr("{n, plural, one {El equipo propone # ítem} other {El equipo propone # ítems}}", { n: p.fronts.length })}</p>
          <p className="text-meta text-ink-muted">{p.summary ?? tr("Miralos y decidí: recién al sumarlos entran al backlog y los ven las otras PCs.")}</p>
        </div>
        {/* Con repetidos, lo que se ofrece primero es descartar: sumar es lo que duplica */}
        <Button type="button" variant={repeats.length ? "secondary" : "primary"} disabled={busy !== null || offline || p.problems.length > 0 || !p.fronts.length} onClick={() => void act("apply")}>
          <Check aria-hidden /> {busy === "apply" ? tr("Sumando…") : repeats.length ? tr("Sumar igual") : tr("Sumar al backlog")}
        </Button>
        <Button type="button" variant={repeats.length ? "primary" : "ghost"} disabled={busy !== null} onClick={() => void act("discard")}>
          {tr("Descartar")}
        </Button>
      </div>
      {open ? (
        <p className="rounded border border-warn bg-warn-tint px-3 py-2 text-meta text-ink" role="alert">
          {tr("{n, plural, one {El backlog ya tiene # ítem sin terminar.} other {El backlog ya tiene # ítems sin terminar.}}", { n: open })}{" "}
          {repeats.length
            ? tr("{n, plural, one {# de los propuestos parece repetir uno que ya está (marcado abajo).} other {# de los propuestos parecen repetir ítems que ya están (marcados abajo).}} Si es el mismo trabajo que ya se planificó, descartá la propuesta: sumarla lo duplica.", { n: repeats.length })
            : tr("Fijate que la propuesta no repita lo que ya está: si es el mismo trabajo, descartala.")}
        </p>
      ) : null}
      {p.problems.length ? (
        <ul className="rounded border border-warn bg-warn-tint px-3 py-2 text-meta text-ink" role="alert">
          {p.problems.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      ) : null}
      <ol className="flex flex-col gap-1">
        {[...p.fronts].sort((a, b) => (a.sprint ?? 1) - (b.sprint ?? 1)).map((f, i, list) => (
          <li key={f.key} className="flex flex-wrap items-start gap-2 text-meta">
            {/* Cada sprint, con su objetivo, antes de su primer ítem */}
            {i === 0 || (list[i - 1].sprint ?? 1) !== (f.sprint ?? 1) ? (
              <span className="mt-1 w-full text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                {tr("Sprint {n}", { n: f.sprint ?? 1 })}
                {p.goals?.[(f.sprint ?? 1) - 1] ? <span className="ml-2 font-normal normal-case tracking-normal text-ink">{p.goals[(f.sprint ?? 1) - 1]}</span> : null}
              </span>
            ) : null}
            <span className="mt-px w-5 shrink-0 text-right tabular-nums text-ink-faint">{i + 1}.</span>
            <span className="min-w-0 flex-1">
              <span className="font-medium text-ink">{f.title}</span>
              {repeatOf.has(f.key) ? (
                <span className="ml-2 rounded border border-warn bg-warn-tint px-1.5 text-[11px] text-ink" title={repeatOf.get(f.key)!.title}>
                  {tr("ya está: {id}", { id: repeatOf.get(f.key)!.id })}
                </span>
              ) : null}
              {f.deliverables ? <span className="text-ink-muted"> — {f.deliverables}</span> : null}
              <span className="block text-ink-faint">
                {[
                  f.dependsOn.length ? tr("depende de {list}", { list: f.dependsOn.map((d) => p.fronts.find((x) => x.key === d)?.title ?? d).join(", ") }) : tr("no depende de nada: puede empezar ya"),
                  f.craft ? tr("oficio: {craft}", { craft: f.craft }) : null,
                  f.assignedTo ? tr("para {pc}", { pc: f.assignedTo }) : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Column({ title, count, dot, children }: { title: string; count: number; /** el color del punto de la columna */ dot: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <h3 className="flex items-center gap-2 px-1 text-meta font-semibold uppercase tracking-wide text-ink-muted">
        <span className={cn("size-2 rounded-full", dot)} aria-hidden />
        {title} <span className="rounded-full bg-panel px-1.5 font-medium tabular-nums text-ink-faint">{count}</span>
      </h3>
      <ul className="flex flex-col gap-2">{children}</ul>
    </div>
  );
}

/** Las etiquetas de una tarea: a qué espera, a quién le toca, a qué bloquea, lo que consumió y si quedó sin cupo. */
function TaskChips({ task, mine }: { task: SharedTask; mine: string }) {
  const waiting = task.waitingFor ?? [];
  const waitingClose = task.waitingClose ?? [];
  const blocks = task.blocks ?? [];
  return (
    <>
    {/* Su sprint: en cuál se cerró, o en cuál le toca */}
    {task.sprint ? (
      <span className="flex flex-wrap gap-1.5 text-[11px]">
        <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5", task.closed ? "border-ok text-ok" : "border-line text-ink-muted")}>
          <Flag size={11} aria-hidden /> {task.closed ? tr("Cerrado en el sprint {n}", { n: task.sprint }) : task.status === "done" ? tr("Terminado: entra al cerrar el sprint {n}", { n: task.sprint }) : tr("Sprint {n}", { n: task.sprint })}
        </span>
      </span>
    ) : null}
    {/* Qué oficio pide: para saber qué equipo lo hace */}
    {task.craft && task.status !== "done" ? (
      <span className="flex flex-wrap gap-1.5 text-[11px]">
        <span className="inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-ink-muted" title={tr("El tipo de trabajo que pide este ítem. Abrilo para ver qué equipo lo puede hacer.")}>
          <Wrench size={11} aria-hidden /> {tr("Oficio: {craft}", { craft: task.craft })}
        </span>
      </span>
    ) : null}
    {/* El programa: a qué espera, a quién le toca y a qué bloquea */}
    {task.status !== "done" && (waiting.length || waitingClose.length || task.assignedTo || blocks.length) ? (
      <span className="flex flex-wrap gap-1.5 text-[11px]">
        {!waiting.length && waitingClose.length ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-ink-muted" title={tr("Lo que esperaba ya se entregó: su sesión parte de esas ramas, sin esperar al cierre del sprint")}>
            {tr("Parte de lo que entregó {ids}", { ids: waitingClose.join(", ") })}
          </span>
        ) : null}
        {waiting.length ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-warn-tint px-2 py-0.5 font-medium text-warn" title={tr("No se puede tomar hasta que terminen")}>
            <Hourglass size={11} aria-hidden /> {tr("Espera a {ids}", { ids: waiting.join(", ") })}
          </span>
        ) : null}
        {task.assignedTo ? (
          <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5", task.assignedTo === mine ? "border-accent text-accent-text" : "border-line text-ink-muted")}>
            <MonitorSmartphone size={11} aria-hidden /> {task.assignedTo === mine ? tr("Le toca a esta PC") : tr("Le toca a {pc}", { pc: task.assignedTo })}
          </span>
        ) : null}
        {blocks.length ? <span className="inline-flex items-center rounded-full border border-line px-2 py-0.5 text-ink-muted">{tr("Bloquea a {ids}", { ids: blocks.join(", ") })}</span> : null}
      </span>
    ) : null}
    {/* Costos: lo gastado contra su tope, y si su sesión se quedó sin cupo */}
    {task.spent?.usd || task.spent?.tokens || task.budgetUsd || task.budgetTokens || task.stalled || task.pending ? (
      <span className="flex flex-wrap gap-1.5 text-[11px]">
        {task.pending ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-warn px-2 py-0.5 text-warn" title={tr("Tiene un cambio de esta PC hecho sin conexión: sube solo cuando vuelva")}>
            <CloudUpload size={11} aria-hidden /> {tr("Sin subir")}
          </span>
        ) : null}
        {/* En tokens (lo que informan casi todas las herramientas) */}
        {task.spent?.tokens || task.budgetTokens ? (
          <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 tabular-nums", task.budgetTokens && (task.spent?.tokens ?? 0) >= task.budgetTokens ? "border-danger text-danger" : "border-line text-ink-muted")}>
            {!task.spent?.tokens
              ? tr("Tope {cap} tokens", { cap: tok(task.budgetTokens ?? 0) })
              : task.budgetTokens
                ? tr("Usó {spent} de {cap} tokens", { spent: tok(task.spent.tokens), cap: tok(task.budgetTokens) })
                : tr("Usó {spent} tokens", { spent: tok(task.spent.tokens) })}
          </span>
        ) : null}
        {/* En dólares: solo si alguna herramienta lo informó, o si tiene un tope en dólares de antes */}
        {task.spent?.usd || task.budgetUsd ? (
          <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 tabular-nums", task.budgetUsd && (task.spent?.usd ?? 0) >= task.budgetUsd ? "border-danger text-danger" : "border-line text-ink-muted")}>
            {!task.spent?.usd ? tr("Tope {cap}", { cap: usd(task.budgetUsd ?? 0) }) : task.budgetUsd ? tr("Gastó {spent} de {cap}", { spent: usd(task.spent.usd), cap: usd(task.budgetUsd) }) : tr("Gastó {spent}", { spent: usd(task.spent.usd) })}
          </span>
        ) : null}
        {task.stalled ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-warn-tint px-2 py-0.5 font-medium text-warn" title={task.stalled.tool ?? undefined}>
            <BatteryWarning size={11} aria-hidden /> {task.stalled.text ?? tr("Sin cupo")}
          </span>
        ) : null}
      </span>
    ) : null}
    </>
  );
}

/**
 * Una tarea del tablero, como tarjeta: su número, el título, dos renglones del detalle y sus etiquetas; abajo, lo que
 * se puede hacer con ella. **Tocar la tarjeta abre la tarea entera** en una ventana (el detalle completo, qué entrega,
 * qué contratos tiene que respetar, quién la tiene), con las mismas acciones. Antes cada tarea mostraba todo en la
 * columna y el tablero se hacía larguísimo.
 */
function TaskRow({ task, mine, detail, tone, muted, children }: { task: SharedTask; /** el nombre de esta PC */ mine: string; detail?: string; tone?: "accent"; muted?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  // En la tarjeta, el detalle va en texto corrido (sin los títulos ni las listas del texto pegado de una especificación)
  const summary = (task.description ?? "").replace(/[#*`>_]/g, "").replace(/\s+/g, " ").trim();
  const expects =
    task.status !== "done" && task.expects?.length ? (
      <p className="text-meta text-ink-muted">
        {task.expects.map((c, i) => (
          <span key={`${c.from}-${c.file}`}>
            {i ? " · " : ""}
            <span className="font-mono text-[11px]">{c.file}</span> <span className="text-ink-faint">({c.from})</span>
          </span>
        ))}
      </p>
    ) : null;
  return (
    <li className={cn("flex flex-col rounded-container border bg-panel transition-colors hover:border-line-strong", tone === "accent" ? "border-accent/50" : "border-line")}>
      <button type="button" onClick={() => setOpen(true)} aria-label={tr("Abrir el ítem {id}", { id: task.id })} className="flex flex-col gap-1.5 rounded-t-container px-3 pb-2 pt-2.5 text-left hover:bg-surface-hover">
        <span className="flex items-center gap-2">
          <span className="rounded bg-surface-sunk px-1.5 py-0.5 font-mono text-[11px] text-ink-muted">{task.id}</span>
          {detail ? <span className={cn("ml-auto truncate text-[11px]", tone === "accent" ? "font-medium text-accent-text" : "text-ink-faint")}>{detail}</span> : null}
        </span>
        <span className={cn("line-clamp-2 text-ui font-medium", muted ? "text-ink-muted" : "text-ink")}>{task.title}</span>
        {summary ? <span className="line-clamp-2 text-meta text-ink-muted">{summary}</span> : null}
        <TaskChips task={task} mine={mine} />
      </button>
      <div className="flex flex-wrap items-center gap-1.5 border-t border-line px-2 py-1.5 empty:hidden">{children}</div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto border border-line sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-start gap-2">
              <span className="mt-0.5 shrink-0 rounded bg-surface-sunk px-1.5 py-0.5 font-mono text-meta font-normal text-ink-muted">{task.id}</span>
              <span>{task.title}</span>
            </DialogTitle>
            <DialogDescription>
              {task.status === "done" ? tr("Terminadas") : task.status === "doing" ? tr("En curso") : tr("Por hacer")}
              {detail ? ` · ${detail}` : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-1.5 empty:hidden">
            <TaskChips task={task} mine={mine} />
          </div>
          {task.description ? (
            <section className="flex flex-col gap-1">
              <h4 className="text-meta font-medium text-ink">{tr("Descripción")}</h4>
              <div className="break-words text-ui text-ink-muted [&_a]:break-all">
                <Markdown text={task.description} />
              </div>
            </section>
          ) : null}
          {task.deliverables ? (
            <section className="flex flex-col gap-1">
              <h4 className="text-meta font-medium text-ink">{tr("Entrega:")}</h4>
              <p className="break-words text-ui text-ink-muted">{task.deliverables}</p>
            </section>
          ) : null}
          {task.craft && task.status !== "done" ? <CraftTeams craft={task.craft} mine={mine} /> : null}
          {/* Los contratos de los frentes de los que depende: lo que tiene que respetar */}
          {expects ? (
            <section className="flex flex-col gap-1">
              <h4 className="text-meta font-medium text-ink">{tr("Tiene que respetar:")}</h4>
              {expects}
            </section>
          ) : null}
          {task.note ? <p className="break-words text-meta text-ink-muted">{task.note}</p> : null}
          {/* Lo mismo que se puede hacer desde la tarjeta */}
          <div
            className="flex flex-wrap items-center gap-1.5 border-t border-line pt-3 empty:hidden"
            onClick={(e) => {
              // (el selector de «Pasar a otra PC» no: se elige adentro)
              if ((e.target as HTMLElement).closest("button, a")) setOpen(false);
            }}
          >
            {children}
          </div>
        </DialogContent>
      </Dialog>
    </li>
  );
}

/**
 * Qué equipo puede hacer un ítem, según el oficio que pide: los instalados en esta PC que coinciden y, de las otras
 * PCs, las que tienen por defecto un equipo de ese oficio. Es una sugerencia (compara palabras, `lib/craft.ts`): si
 * nada coincide lo dice, y la persona elige.
 */
function CraftTeams({ craft, mine }: { craft: string; mine: string }) {
  const teams = useQuery({ queryKey: ["installed-teams"], queryFn: listInstalledTeams, staleTime: 30_000 });
  const here = teamsForCraft(craft, teams.data?.items ?? []);
  const others = floorTeamNames().filter(([pc, team]) => pc !== mine && teamsForCraft(craft, [{ name: team }]).length);
  return (
    <section className="flex flex-col gap-1">
      <h4 className="text-meta font-medium text-ink">{tr("Oficio que pide: {craft}", { craft })}</h4>
      {here.length || others.length ? (
        <ul className="flex flex-col gap-0.5 text-ui text-ink-muted">
          {here.map((t) => (
            <li key={t}>{tr("Lo puede hacer el equipo {team}, en esta PC", { team: teamTitle(t) })}</li>
          ))}
          {others.map(([pc, team]) => (
            <li key={pc}>{tr("Lo puede hacer el equipo {team}, en {pc}", { team: teamTitle(team), pc })}</li>
          ))}
        </ul>
      ) : teams.isLoading ? null : (
        <p className="text-ui text-ink-muted">
          {tr("Ningún equipo de los que se conocen parece de ese oficio: elegí vos con cuál lanzarlo, o sumá uno en")}{" "}
          <Link href="/teams" className="text-accent-text hover:underline">
            {tr("Equipos")}
          </Link>
          .
        </p>
      )}
    </section>
  );
}

/** Lanzar una sesión atada a la tarea: al lanzarla se toma para esta PC y, al terminar, la sesión la da por hecha. */
function LaunchLink({ id, disabled }: { id: string; disabled?: boolean }) {
  if (disabled) return null;
  return (
    <Link
      href={"/sessions?tarea=" + encodeURIComponent(id)}
      title={tr("Lanzar una sesión para este ítem: queda tomado por esta PC y, al terminar, se da por hecho solo")}
      className="inline-flex h-control items-center gap-1.5 rounded border border-line-strong bg-surface px-3 text-[13px] font-medium text-ink hover:bg-surface-hover"
    >
      <Play size={14} aria-hidden /> {tr("Lanzar sesión")}
    </Link>
  );
}

/** Pasar a otra PC un frente cuya sesión se quedó sin cupo: se suelta y queda asignado a la que se elija. */
function MoveTo({ pcs, out = [], mine, disabled, onMove }: { pcs: string[]; /** las que tampoco tienen cupo de esa herramienta */ out?: string[]; mine: string; disabled?: boolean; onMove: (to: string) => void }) {
  if (!pcs.length) return null;
  return (
    <select
      className={select}
      value=""
      disabled={disabled}
      aria-label={tr("Pasar a otra PC")}
      onChange={(e) => {
        const to = e.target.value;
        if (to && window.confirm(tr("¿Pasarla a {pc}? Se suelta acá y queda asignada a esa PC. Su sesión actual no sigue sola: en {pc} se lanza otra, que puede partir de esta si la publicás.", { pc: to }))) onMove(to);
      }}
    >
      <option value="">{tr("Pasar a otra PC…")}</option>
      {pcs.map((p) => (
        <option key={p} value={p}>
          {p === mine ? tr("{pc} (esta PC)", { pc: floorLabel(p) }) : floorLabel(p)}
          {out.includes(p) ? ` · ${tr("también sin cupo")}` : ""}
        </option>
      ))}
    </select>
  );
}

function IconAction({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <Button type="button" variant="ghost" size="icon" disabled={disabled} onClick={onClick} title={label} aria-label={label}>
      {children}
    </Button>
  );
}
