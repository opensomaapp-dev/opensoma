"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, CalendarClock, GitCompareArrows, Pencil, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Pager, usePaged } from "@/components/ui/pager";
import type { BoardEvent, BoardInsight, FrontHealth } from "@/lib/fs/shared-board-fs";
import { stalledTools, whoCanTake, type FloorQuota } from "@/lib/floors-quota";
import { announceFloorNews } from "@/lib/floor-news";
import { floorLabel } from "@/lib/floor-names";
import { cn } from "@/lib/utils";
import { intlLocale, tr } from "@/i18n/text";
import { call } from "./SharedBoard";

/**
 * **Marcha del proyecto**: lo que hace falta para saber, sin entrar oficina por oficina, si el proyecto **llega** y
 * **dónde está trabado** (`board/insight.mjs` del motor).
 *
 *  - **Avance contra la fecha**: cuántos frentes van, a qué ritmo se terminan y, a ese ritmo, cuándo termina el
 *    último; contra la fecha objetivo, que se pone acá y la ven todas las PCs.
 *  - **Para mirar**: los frentes frenados (sin cupo, esperando a una persona, con el tope alcanzado), los que llevan
 *    más de un día en curso y los que están listos y nadie toma.
 *  - **Choques entre frentes**: los que todavía no se juntaron y cambiaron el mismo archivo, o uno cambió algo que
 *    el otro usa. Sale de lo que cada sesión informa que tocó: se ve antes de integrar.
 *  - **Salud de los frentes**: en qué está cada uno, cuánto trabajó, cuánto estuvo frenado y cuánto retrabajo tuvo.
 *  - **Línea de tiempo**: lo que pasó en todas las PCs, lo más nuevo primero.
 *
 * Sale del tablero compartido (la misma consulta que su sección): se ve aunque las otras PCs estén apagadas.
 */
const card = "rounded-container border border-line bg-panel";
const DAY = 86_400_000;

/** Una duración, corta: «45 min», «3 h», «2 d 4 h». */
export function dur(ms: number): string {
  const min = Math.round(ms / 60_000);
  if (min < 1) return tr("menos de 1 min");
  if (min < 60) return tr("{n} min", { n: min });
  const h = Math.floor(min / 60);
  if (h < 24) return tr("{n} h", { n: h });
  return h % 24 ? tr("{d} d {h} h", { d: Math.floor(h / 24), h: h % 24 }) : tr("{d} d", { d: Math.floor(h / 24) });
}
const day = (iso: string) => new Intl.DateTimeFormat(intlLocale(), { weekday: "short", day: "numeric", month: "short" }).format(new Date(iso));
const moment = (iso: string) => new Intl.DateTimeFormat(intlLocale(), { dateStyle: "short", timeStyle: "short" }).format(new Date(iso));
/** Una fecha «AAAA-MM-DD» como un día de acá (al mediodía: que el huso horario no la corra un día). */
const dateOf = (date: string) => `${date}T12:00:00`;

/** En qué está un frente, en una frase. */
function stateText(f: FrontHealth): string {
  switch (f.state) {
    case "quota":
      return tr("Sin cupo");
    case "person":
      return tr("Espera a una persona");
    case "cap":
      return tr("Tope de consumo alcanzado");
    case "doing":
      return tr("En curso");
    case "blocked":
      return f.waitingFor.length || !f.waitingClose?.length ? tr("Espera a {fronts}", { fronts: f.waitingFor.join(", ") }) : tr("Espera el cierre del sprint");
    case "ready":
      return tr("Listo para tomar");
    default:
      return tr("Terminado");
  }
}
/** Por qué conviene mirarlo. */
function attentionText(f: FrontHealth): string {
  switch (f.state) {
    case "quota":
      return tr("Sin cupo hace {time}: se puede pasar a otra PC", { time: dur(f.ageMs) });
    case "person":
      return tr("Espera a una persona hace {time}", { time: dur(f.ageMs) });
    case "cap":
      return tr("Llegó a su tope de consumo: no se lanzan más sesiones hasta subirlo");
    case "doing":
      return tr("Lleva {time} en curso", { time: dur(f.ageMs) });
    default:
      return tr("Listo hace {time} y nadie lo tomó", { time: dur(f.ageMs) });
  }
}
/** Un evento de la línea de tiempo, en una frase. */
function eventText(e: BoardEvent): string {
  const pc = e.floor ? floorLabel(e.floor) : (e.account ?? tr("Alguien"));
  const front = e.id ? (e.title ? `${e.id} «${e.title}»` : e.id) : "";
  switch (e.kind) {
    case "created":
      return tr("{pc} creó {front}", { pc, front });
    case "planned":
      return tr("{pc} sumó {n} ítems de una propuesta", { pc, n: e.text ?? "" });
    case "claimed":
      return tr("{pc} tomó {front}", { pc, front });
    case "released":
      return tr("{pc} soltó {front}", { pc, front });
    case "moved":
      return tr("{front} pasó a {to}", { front, to: e.to ?? "" });
    case "finished":
      return tr("{pc} terminó {front}", { pc, front });
    case "reopened":
      return tr("{pc} reabrió {front}", { pc, front });
    case "removed":
      return tr("{pc} quitó {front}", { pc, front });
    case "stalled":
      return tr("{front} se frenó en {pc}: sin cupo", { pc, front });
    case "resumed":
      return tr("{front} volvió a trabajar en {pc}", { pc, front });
    case "waiting":
      return tr("{front} espera a una persona en {pc}", { pc, front });
    case "answered":
      return tr("{front} dejó de esperar en {pc}", { pc, front });
    case "integrated":
      return tr("{pc} integró {fronts}", { pc, fronts: e.text ?? "" });
    case "sprint_closed":
      return tr("{pc} cerró el sprint {n}", { pc, n: e.text ?? "" });
    // Pedidos entre oficinas (`Requests.tsx`)
    case "requested":
      return tr("{pc} le pidió algo a {to}: {text}", { pc, to: e.to ?? tr("cualquier oficina"), text: e.text ?? e.title ?? "" });
    case "request_waiting":
      return tr("{pc} dejó el pedido {id} en espera de {front}", { pc, id: e.id ?? "", front: e.to ?? "" });
    case "request_answered":
      return tr("{pc} respondió el pedido {id}", { pc, id: e.id ?? "" });
    case "request_cancelled":
      return tr("{pc} retiró el pedido {id}", { pc, id: e.id ?? "" });
    // La ayuda entre oficinas (`Help.tsx`)
    case "help_lent":
      return tr("{front} le prestó una tarea a otra oficina: {text}", { front, text: e.text ?? "" });
    case "help_taken":
      return tr("{pc} ayuda con {front}: {text}", { pc, front, text: e.text ?? "" });
    case "help_done":
      return tr("{pc} terminó su ayuda con {front}: {text}", { pc, front, text: e.text ?? "" });
    case "help_failed":
      return tr("{pc} no pudo terminar su ayuda con {front}: vuelve a la dueña", { pc, front });
    case "deadline":
      return e.text ? tr("{pc} puso la fecha objetivo: {date}", { pc, date: day(dateOf(e.text)) }) : tr("{pc} sacó la fecha objetivo", { pc });
    default:
      return front;
  }
}

export function Pulse({ quota = [] }: { /** el cupo de cada oficina: para decir a cuál pasarle un frente frenado */ quota?: FloorQuota[] }) {
  const queryClient = useQueryClient();
  // La misma consulta que el tablero: no pregunta de más
  const board = useQuery({ queryKey: ["pisos", "tablero"], queryFn: () => call(), refetchInterval: 30_000 });
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState(false);
  const data = board.data;
  const insight: BoardInsight | undefined = data?.insight;
  const fronts = insight?.fronts ?? [];
  const frontsPaged = usePaged(fronts, 8);
  const timelinePaged = usePaged(insight?.timeline ?? [], 8);
  const clashesPaged = usePaged(insight?.clashes ?? [], 4);
  // Un opensoma anterior no manda la marcha: la sección no aparece
  if (!data?.shared || !insight || !data.tasks.length) return null;

  const p = insight.progress;
  const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
  const looking = fronts.filter((f) => f.attention);
  /** Las oficinas que pueden seguir un frente frenado sin cupo: en línea y con cupo de esas herramientas */
  const takers = (f: FrontHealth) => (f.state === "quota" ? whoCanTake(stalledTools(data.tasks.find((t) => t.id === f.id)?.stalled?.tool), quota, f.floor) : []);
  const top = Math.max(1, ...p.series.map((s) => s.done));
  // Cuántos días después de la fecha termina, a este ritmo
  const overDays = p.late && p.etaAt && p.deadline ? Math.max(1, Math.ceil((new Date(p.etaAt).getTime() - new Date(`${p.deadline}T23:59:59`).getTime()) / DAY)) : 0;

  async function saveDeadline(date: string | null) {
    setBusy(true);
    try {
      queryClient.setQueryData(["pisos", "tablero"], await call({ op: "deadline", date }));
      announceFloorNews("tablero");
      setEditing(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={cn(card)} aria-label={tr("Marcha del proyecto")}>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <span className="text-ink-muted">
          <Activity size={16} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold text-ink">{tr("Marcha del proyecto")}</h2>
          <p className="text-meta text-ink-muted">{tr("Si el proyecto llega y dónde está trabado, sumando todas las PCs. Sale del tablero: se ve aunque las otras estén apagadas.")}</p>
        </div>
        <div className="text-right">
          <p className="text-[22px] font-semibold leading-7 tabular-nums text-ink">{tr("{done} de {total} ítems", { done: p.done, total: p.total })}</p>
          <p className="text-meta tabular-nums text-ink-muted">{tr("{doing} en curso · {todo} por hacer", { doing: p.doing, todo: p.todo })}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-px bg-line lg:grid-cols-2">
        {/* ¿Vamos a llegar? */}
        <div className="flex flex-col gap-2 bg-panel px-4 py-3">
          <h3 className="text-meta font-medium text-ink-muted">{tr("Avance contra la fecha")}</h3>
          <div className="h-2 overflow-hidden rounded-full bg-surface-sunk" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={tr("{done} de {total} ítems", { done: p.done, total: p.total })}>
            <div className={cn("h-full rounded-full", p.late ? "bg-danger" : "bg-accent")} style={{ width: `${pct}%` }} />
          </div>
          <p className="text-ui text-ink">
            {p.done === p.total
              ? tr("Todos los ítems están terminados.")
              : p.etaAt
                ? tr("A este ritmo, el último ítem termina el {date}.", { date: day(p.etaAt) })
                : tr("En estos días no se terminó ningún ítem: todavía no hay ritmo para decir cuándo termina.")}
          </p>
          <p className="text-meta text-ink-muted">{tr("Ritmo de los últimos 7 días: {n} ítems por día.", { n: new Intl.NumberFormat(intlLocale(), { maximumFractionDigits: 1 }).format(p.perDay) })}</p>

          {editing !== null ? (
            <form
              className="flex flex-wrap items-center gap-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                void saveDeadline(editing || null);
              }}
            >
              <Input type="date" className="w-44" autoFocus value={editing} onChange={(e) => setEditing(e.target.value)} aria-label={tr("Fecha objetivo del proyecto")} />
              <Button type="submit" variant="secondary" disabled={busy}>
                {tr("Guardar")}
              </Button>
              {p.deadline ? (
                <Button type="button" variant="ghost" disabled={busy} onClick={() => void saveDeadline(null)}>
                  {tr("Sacar la fecha")}
                </Button>
              ) : null}
              <Button type="button" variant="ghost" onClick={() => setEditing(null)}>
                {tr("Cancelar")}
              </Button>
            </form>
          ) : (
            <p className="flex flex-wrap items-center gap-2 text-ui">
              <CalendarClock size={14} className="text-ink-muted" aria-hidden />
              {p.deadline ? (
                <>
                  <span className="text-ink">{tr("Fecha objetivo: {date}", { date: day(dateOf(p.deadline)) })}</span>
                  <span className="text-meta text-ink-muted">
                    {(p.daysLeft ?? 0) > 0 ? tr("{n, plural, one {falta # día} other {faltan # días}}", { n: p.daysLeft ?? 0 }) : p.daysLeft === 0 ? tr("es hoy") : tr("{n, plural, one {pasó hace # día} other {pasó hace # días}}", { n: -(p.daysLeft ?? 0) })}
                  </span>
                  {p.late === true ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-danger px-2 py-0.5 text-meta font-medium text-danger">
                      <TriangleAlert size={11} aria-hidden />
                      {overDays && (p.daysLeft ?? 0) >= 0 ? tr("{n, plural, one {No llega: termina # día después} other {No llega: termina # días después}}", { n: overDays }) : tr("No llegó")}
                    </span>
                  ) : p.late === false ? (
                    <span className="inline-flex items-center rounded-full border border-line px-2 py-0.5 text-meta font-medium text-ok">{p.done === p.total ? tr("Llegó") : tr("Llega")}</span>
                  ) : null}
                </>
              ) : (
                <span className="text-ink-muted">{tr("Sin fecha objetivo")}</span>
              )}
              <Button type="button" variant="ghost" size="icon" disabled={data.offline} title={tr("Fecha objetivo del proyecto")} aria-label={tr("Fecha objetivo del proyecto")} onClick={() => setEditing(p.deadline ?? "")}>
                <Pencil size={14} aria-hidden />
              </Button>
            </p>
          )}

          {/* Los terminados acumulados, día por día */}
          <div className="mt-1 flex h-10 items-end gap-1" role="img" aria-label={tr("Ítems terminados, acumulados, en los últimos 14 días")}>
            {p.series.map((s) => (
              <span key={s.day} className="flex-1 rounded-sm bg-accent/60" style={{ height: `${Math.max(6, Math.round((s.done / top) * 100))}%`, opacity: s.done ? 1 : 0.25 }} title={`${day(dateOf(s.day))}: ${s.done}`} />
            ))}
          </div>
        </div>

        {/* ¿Dónde está trabado? */}
        <div className="bg-panel px-4 py-3">
          <h3 className="mb-1.5 text-meta font-medium text-ink-muted">{tr("Para mirar")}</h3>
          {!looking.length ? <p className="text-meta text-ink-faint">{tr("Ningún ítem trabado: lo que está en curso avanza y no hay nada listo esperando hace rato.")}</p> : null}
          <ul className="flex flex-col gap-2">
            {looking.slice(0, 6).map((f) => (
              <li key={f.id} className="flex items-start gap-2 text-ui">
                <TriangleAlert size={13} className={cn("mt-1 shrink-0", f.state === "cap" || f.state === "quota" ? "text-danger" : "text-warn")} aria-hidden />
                <span className="min-w-0">
                  <span className="font-mono text-[11px] text-ink-faint">{f.id}</span> <span className="text-ink">{f.title}</span>
                  {f.floor ? <span className="text-meta text-ink-muted"> · {floorLabel(f.floor)}</span> : null}
                  <span className="block text-meta text-ink-muted">
                    {attentionText(f)}
                    {f.detail ? ` · ${f.detail}` : ""}
                  </span>
                  {takers(f).length ? <span className="block text-meta text-ok">{tr("Con cupo ahora: {pcs}", { pcs: takers(f).join(", ") })}</span> : null}
                </span>
              </li>
            ))}
          </ul>
          {looking.length > 6 ? <p className="mt-2 text-meta text-ink-faint">{tr("y {n} más", { n: looking.length - 6 })}</p> : null}
        </div>
      </div>

      {/* Lo que va a chocar al integrar */}
      {insight.clashes?.length ? (
        <div className="border-t border-line px-4 py-3">
          <h3 className="flex items-center gap-1.5 text-meta font-medium text-warn">
            <GitCompareArrows size={13} aria-hidden />
            {tr("{n, plural, one {# choque entre ítems} other {# choques entre ítems}}", { n: insight.clashes.length })}
          </h3>
          <p className="mb-2 text-meta text-ink-muted">{tr("Ítems que todavía no se juntaron y tocaron lo mismo. Conviene que esas oficinas se pongan de acuerdo antes de integrar.")}</p>
          <ul className="flex flex-col gap-2.5">
            {clashesPaged.rows.map((c) => (
              <li key={`${c.a}-${c.b}`} className="text-ui">
                <p className="text-ink">
                  <span className="font-mono text-[11px] text-ink-faint">{c.a}</span> {c.aTitle}
                  {c.aFloor ? <span className="text-meta text-ink-muted"> · {c.aFloor}</span> : null}
                  <span className="text-ink-muted"> {tr("y")} </span>
                  <span className="font-mono text-[11px] text-ink-faint">{c.b}</span> {c.bTitle}
                  {c.bFloor ? <span className="text-meta text-ink-muted"> · {c.bFloor}</span> : null}
                </p>
                {c.sameCount ? (
                  <p className="text-meta text-ink-muted">
                    {tr("{n, plural, one {Cambiaron el mismo archivo} other {Cambiaron los mismos # archivos}}", { n: c.sameCount })}: <span className="break-all font-mono text-[11px] text-ink">{c.same.join(", ")}</span>
                    {c.sameCount > c.same.length ? ` ${tr("y {n} más", { n: c.sameCount - c.same.length })}` : ""}
                  </p>
                ) : null}
                {c.uses.map((u) => (
                  <p key={`${u.file}-${u.changedBy}`} className="text-meta text-ink-muted">
                    <span className="break-all font-mono text-[11px] text-ink">{u.file}</span>: {tr("lo cambió {a} y usa algo que cambió {b}", { a: u.changedBy, b: u.dependsOn })}
                  </p>
                ))}
                {c.usesCount > c.uses.length ? <p className="text-meta text-ink-faint">{tr("y {n} más", { n: c.usesCount - c.uses.length })}</p> : null}
              </li>
            ))}
          </ul>
          <Pager {...clashesPaged.pager} label={tr("Páginas de los choques entre ítems")} className="pt-2" />
        </div>
      ) : null}

      <div className="flex items-center gap-2 border-t border-line px-4 py-2">
        <p className="min-w-0 flex-1 text-meta text-ink-muted">{tr("La salud de cada ítem y lo que fue pasando en todas las PCs.")}</p>
        <button type="button" className="inline-flex h-control items-center rounded px-2 text-[13px] font-medium text-accent hover:underline" onClick={() => setDetail((v) => !v)} aria-expanded={detail}>
          {detail ? tr("Ocultar") : tr("Ver")}
        </button>
      </div>

      {detail ? (
        <div className="grid grid-cols-1 gap-px border-t border-line bg-line xl:grid-cols-2">
          <div className="bg-panel py-3">
            <h3 className="mb-1.5 px-4 text-meta font-medium text-ink-muted">{tr("Salud de los ítems")}</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-meta">
                <thead className="text-ink-muted">
                  <tr className="border-y border-line">
                    <th className="px-4 py-1.5 font-medium">{tr("Ítem")}</th>
                    <th className="px-2 py-1.5 font-medium">{tr("Estado")}</th>
                    <th className="px-2 py-1.5 font-medium">{tr("Trabajó")}</th>
                    <th className="px-2 py-1.5 font-medium">{tr("Frenado")}</th>
                    <th className="px-4 py-1.5 font-medium" title={tr("Vueltas que le pidió el revisor (o los tests) a sus sesiones, y veces que se reabrió")}>
                      {tr("Retrabajo")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {frontsPaged.rows.map((f) => {
                    const paused = f.stalledMs + f.waitingMs;
                    return (
                      <tr key={f.id} className="border-b border-line last:border-b-0">
                        <td className="max-w-56 px-4 py-1.5">
                          <span className="font-mono text-[11px] text-ink-faint">{f.id}</span> <span className="text-ink">{f.title}</span>
                          {f.floor ? <span className="block text-ink-faint">{floorLabel(f.floor)}</span> : null}
                        </td>
                        <td className={cn("px-2 py-1.5", f.attention ? "font-medium text-warn" : f.state === "done" ? "text-ok" : "text-ink-muted")}>
                          {stateText(f)}
                          {f.state !== "done" ? <span className="block font-normal text-ink-faint">{tr("hace {time}", { time: dur(f.ageMs) })}</span> : null}
                        </td>
                        <td className="whitespace-nowrap px-2 py-1.5 tabular-nums text-ink-muted">{f.workedMs ? dur(f.workedMs) : "—"}</td>
                        <td className="whitespace-nowrap px-2 py-1.5 tabular-nums text-ink-muted" title={paused ? tr("Sin cupo: {quota} · esperando a una persona: {person}", { quota: dur(f.stalledMs), person: dur(f.waitingMs) }) : undefined}>
                          {paused ? dur(paused) : "—"}
                        </td>
                        <td className="whitespace-nowrap px-4 py-1.5 tabular-nums text-ink-muted">
                          {f.rework || f.reopened
                            ? [f.rework ? tr("{n, plural, one {# vuelta} other {# vueltas}}", { n: f.rework }) : null, f.reopened ? tr("{n, plural, one {reabierto # vez} other {reabierto # veces}}", { n: f.reopened }) : null].filter(Boolean).join(" · ")
                            : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pager {...frontsPaged.pager} label={tr("Páginas de la salud de los ítems")} className="px-4 pt-2" />
          </div>

          <div className="bg-panel px-4 py-3">
            <h3 className="mb-1.5 text-meta font-medium text-ink-muted">{tr("Línea de tiempo")}</h3>
            {!insight.timeline.length ? <p className="text-meta text-ink-faint">{tr("Todavía no pasó nada en el tablero.")}</p> : null}
            <ol className="flex flex-col gap-1.5">
              {timelinePaged.rows.map((e, i) => (
                <li key={`${e.at}-${e.kind}-${e.id ?? i}`} className="flex gap-3 text-meta">
                  <time className="w-28 shrink-0 tabular-nums text-ink-faint" dateTime={e.at}>
                    {moment(e.at)}
                  </time>
                  <span className={cn("min-w-0", e.kind === "stalled" || e.kind === "waiting" ? "text-warn" : e.kind === "finished" ? "text-ink" : "text-ink-muted")}>
                    {eventText(e)}
                    {e.kind === "stalled" && e.text ? ` (${e.text})` : ""}
                  </span>
                </li>
              ))}
            </ol>
            <Pager {...timelinePaged.pager} label={tr("Páginas de la línea de tiempo")} className="pt-2" />
          </div>
        </div>
      ) : null}
    </section>
  );
}
