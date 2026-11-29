"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { AlertTriangle, Check, ChevronDown, ChevronRight, Flag, Pencil, Target } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Pager, usePaged } from "@/components/ui/pager";
import type { ClosedSprint, IntegrationFront, IntegrationResult, SprintCloseResult, SprintView } from "@/lib/fs/shared-board-fs";
import { cn } from "@/lib/utils";
import { announceFloorNews, useFloorNews } from "@/lib/floor-news";
import { floorLabel } from "@/lib/floor-names";
import { dateLocale, tr } from "@/i18n/text";
import { call } from "./SharedBoard";
import { Retro, RetroProposalCard, sprintCall } from "./Retro";

/**
 * **El sprint** del proyecto: el que está en curso, con su objetivo, y **cerrarlo**. Los sprints no se arman a mano:
 * salen de las dependencias del backlog (en curso, todo lo que hoy se puede hacer). Cerrar el sprint
 * (`board/sprint.mjs` del motor) junta en una sola rama lo terminado (la integración: en una copia aparte, la carpeta
 * del proyecto no se toca), destraba los ítems que dependían de eso y deja la **retro**. Lo que no se terminó pasa al
 * sprint que sigue. Si dos ítems chocan al juntarse, el sprint no se cierra: el choque vuelve al backlog como un ítem
 * para la PC dueña, y se cierra después.
 *
 * Abajo, los sprints cerrados con su retro (`Retro.tsx`).
 */
const card = "rounded-container border border-line bg-panel";

async function read(): Promise<SprintView> {
  const r = await fetch("/api/shared-board/sprint", { cache: "no-store" });
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new Error(data?.message ?? tr("No se pudo leer"));
  return data as SprintView;
}

const SOURCE: Record<IntegrationFront["source"], { text: string; tone: "ok" | "warn" | "muted" }> = {
  local: { text: tr("lista: su rama está en esta PC"), tone: "ok" },
  remote: { text: tr("lista: su rama está publicada"), tone: "ok" },
  unpublished: { text: tr("falta que esa PC entregue el ítem: queda para el próximo cierre"), tone: "warn" },
  none: { text: tr("se terminó sin una sesión: se cierra sin rama"), tone: "muted" },
  pending: { text: tr("todavía no terminó"), tone: "muted" },
};

const ago = (iso: string | null) => {
  const t = Date.parse(iso ?? "");
  return Number.isFinite(t) ? formatDistanceToNow(t, { addSuffix: true, locale: dateLocale() }) : "";
};

export function Sprint() {
  const queryClient = useQueryClient();
  const board = useQuery({ queryKey: ["pisos", "tablero"], queryFn: () => call(), refetchInterval: 30_000 });
  // Mira el repositorio remoto: se pregunta cada tanto, no a cada rato
  const view = useQuery({ queryKey: ["pisos", "sprint"], queryFn: read, refetchInterval: 60_000 });
  useFloorNews("tablero", () => void queryClient.invalidateQueries({ queryKey: ["pisos", "sprint"] }));
  const [busy, setBusy] = useState(false);
  // De dónde parte la integración: "" = la rama principal; si no, la del sprint anterior (o la sesión que la verificó)
  const [onto, setOnto] = useState("");
  const [goalDraft, setGoalDraft] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const history = [...(board.data?.sprints?.history ?? [])].reverse();
  const paged = usePaged(history, 5);

  const data = view.data;
  const sprints = board.data?.sprints;
  // Sin tablero compartido, o un backlog vacío, no hay sprint que mostrar
  if (!data?.plan.shared || !board.data?.shared || !sprints || !board.data.tasks.length) return null;
  const plan = data.plan;
  const current = sprints.current;
  const offline = plan.offline || board.data.offline;
  const bases = plan.bases ?? [];
  const inSprint = board.data.tasks.filter((t) => !t.closed && t.sprint === current);
  const doneCount = inSprint.filter((t) => t.status === "done").length;

  async function refresh() {
    // Las otras PCs lo vuelven a leer en el momento (se destrabó lo que podían tomar)
    announceFloorNews("tablero");
    await Promise.all(["sprint", "tablero", "integracion"].map((k) => queryClient.invalidateQueries({ queryKey: ["pisos", k] })));
    await queryClient.invalidateQueries({ queryKey: ["runs"] });
  }

  async function close() {
    setBusy(true);
    try {
      const r = await sprintCall<SprintCloseResult>({ op: "close", onto: onto || null });
      if (r.ok) {
        toast.success(
          r.opened.length
            ? tr("Sprint {n} cerrado. {m, plural, one {Se destrabó # ítem} other {Se destrabaron # ítems}}: mirá la retro antes de arrancar", { n: r.sprint ?? current, m: r.opened.length })
            : tr("Sprint {n} cerrado: mirá la retro antes de arrancar el que sigue", { n: r.sprint ?? current }),
          { duration: 10_000 },
        );
        setOpen(r.sprint);
        // El PR del sprint: el que se abrió, o el link para abrirlo a mano si no se pudo
        if (r.pr?.url) toast.success(tr("Se abrió el pull request del sprint: {url}", { url: r.pr.url }), { duration: 15_000 });
        else if (r.pr) toast.warning(tr("La rama {branch} quedó subida, pero no se pudo abrir el pull request ({error}). Abrilo desde GitHub.", { branch: r.pr.branch, error: r.pr.error ?? "" }), { duration: 20_000 });
      } else toast.error(tr("El sprint no se cerró: {front} choca con lo ya integrado. Quedó un ítem para resolverlo", { front: r.integration?.conflict?.front ?? "" }), { duration: 12_000 });
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function saveGoal(e: React.FormEvent) {
    e.preventDefault();
    if (goalDraft === null) return;
    setBusy(true);
    try {
      await sprintCall({ op: "goal", n: current, text: goalDraft.trim() || null });
      setGoalDraft(null);
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const rows: { f: IntegrationFront; text: string; tone: "ok" | "warn" | "muted" | "accent" }[] = [
    ...plan.closing.map((f) => ({ f, ...SOURCE[f.source] })),
    ...plan.left.map((f) => ({ f, ...SOURCE.unpublished })),
    ...plan.carried.map((f) => ({ f, text: f.status === "doing" ? tr("en curso: si no termina, pasa al sprint que sigue") : tr("sin tomar: si no se hace, pasa al sprint que sigue"), tone: "muted" as const })),
    ...plan.opens.map((f) => ({ f, text: tr("se destraba al cerrar"), tone: "accent" as const })),
  ];

  return (
    <section id="sprint" className={cn(card)} aria-label={tr("El sprint en curso")}>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <span className="text-ink-muted">
          <Flag size={16} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold text-ink">
            {tr("Sprint {n}", { n: current })}
            <span className="ml-2 text-meta font-normal text-ink-muted">{tr("{done} de {total} ítems terminados", { done: doneCount, total: inSprint.length })}</span>
          </h2>
          <p className="text-meta text-ink-muted">{tr("En el sprint está todo lo que hoy se puede hacer: cuando un ítem se entrega, lo que dependía de él ya se puede tomar. Cerrarlo junta lo entregado en una sola rama, abre un solo pull request con todo el sprint y arma la retro. No toca la carpeta del proyecto.")}</p>
        </div>
        {bases.length && plan.merge ? (
          <label className="flex items-center gap-1.5 text-meta text-ink-muted">
            {tr("Partir de")}
            <select className="h-control max-w-56 rounded border border-line-strong bg-surface px-2 text-ui text-ink" value={bases.some((b) => b.run === onto) ? onto : ""} onChange={(e) => setOnto(e.target.value)} disabled={busy}>
              <option value="">{tr("la rama principal")}</option>
              {bases.map((b) => (
                <option key={b.run} value={b.run}>
                  {b.integration ? tr("la integración {id}", { id: b.run }) : tr("la sesión {id} (siguió a una integración)", { id: b.run })}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <Button type="button" disabled={busy || offline || plan.closing.length === 0} onClick={() => void close()} title={plan.closing.length === 0 ? (plan.left.length ? tr("Lo terminado todavía no se entregó: pediles a esas PCs que entreguen el ítem") : tr("Todavía no hay nada terminado para cerrar el sprint")) : undefined}>
          <Flag aria-hidden /> {busy ? tr("Cerrando…") : tr("Cerrar el sprint")}
        </Button>
      </div>

      {/* El objetivo: lo propone el Product Owner con el backlog; una persona lo puede cambiar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2 text-meta">
        <Target size={14} className="shrink-0 text-ink-muted" aria-hidden />
        {goalDraft === null ? (
          <>
            <span className="min-w-0 flex-1 text-ink">{sprints.goal ? <><span className="text-ink-muted">{tr("Objetivo:")}</span> {sprints.goal}</> : <span className="text-ink-faint">{tr("Sin objetivo: decí en una frase qué queda hecho al cerrar este sprint")}</span>}</span>
            <Button type="button" variant="ghost" disabled={busy || offline} onClick={() => setGoalDraft(sprints.goal ?? "")} aria-label={tr("Cambiar el objetivo del sprint")} title={tr("Cambiar el objetivo del sprint")}>
              <Pencil aria-hidden />
            </Button>
          </>
        ) : (
          <form onSubmit={saveGoal} className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <Input value={goalDraft} onChange={(e) => setGoalDraft(e.target.value)} maxLength={300} autoFocus aria-label={tr("Objetivo del sprint")} placeholder={tr("Ej.: el alta de clientes se puede cargar de punta a punta")} className="min-w-0 flex-1" />
            <Button type="submit" disabled={busy}>
              {tr("Guardar")}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setGoalDraft(null)}>
              {tr("Cancelar")}
            </Button>
          </form>
        )}
      </div>

      {data.proposal ? <RetroProposalCard proposal={data.proposal} offline={offline} /> : null}

      {/* Qué pasa con cada ítem si se cierra ahora */}
      {rows.length ? (
        <ol>
          {rows.map(({ f, text, tone }) => (
            <li key={f.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 border-b border-line px-4 py-2 text-meta last:border-b-0">
              <span className="font-mono text-ink-faint">{f.id}</span>
              <span className="min-w-0 flex-1 truncate text-ui text-ink">{f.title}</span>
              {f.run ? <span className="text-ink-muted">{f.by}</span> : null}
              <span className={cn(tone === "ok" ? "text-ok" : tone === "warn" ? "text-warn" : tone === "accent" ? "text-accent-text" : "text-ink-faint")}>{text}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="px-4 py-3 text-meta text-ink-muted">{tr("No queda nada por hacer en el backlog.")}</p>
      )}

      {data.last ? <LastResult r={data.last} /> : null}

      {/* Los sprints cerrados, con su retro */}
      {history.length ? (
        <div className="border-t border-line">
          <h3 className="px-4 pt-3 text-meta font-semibold uppercase tracking-wide text-ink-muted">{tr("Sprints cerrados")}</h3>
          <ul className="mt-1">
            {paged.rows.map((s) => (
              <ClosedRow key={s.n} sprint={s} open={open === s.n} onToggle={() => setOpen(open === s.n ? null : s.n)} offline={offline} />
            ))}
          </ul>
          {paged.pager.pages > 1 ? (
            <div className="flex justify-center border-t border-line py-2">
              <Pager {...paged.pager} label={tr("Páginas de sprints cerrados")} />
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function ClosedRow({ sprint, open, onToggle, offline }: { sprint: ClosedSprint; open: boolean; onToggle: () => void; offline: boolean }) {
  const pending = sprint.retro?.actions.filter((a) => a.status === "open").length ?? 0;
  return (
    <li className="border-t border-line first:border-t-0">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-2 text-left text-meta hover:bg-surface-hover">
        {open ? <ChevronDown size={14} className="text-ink-muted" aria-hidden /> : <ChevronRight size={14} className="text-ink-muted" aria-hidden />}
        <span className="text-ui font-medium text-ink">{tr("Sprint {n}", { n: sprint.n })}</span>
        <span className="min-w-0 flex-1 truncate text-ink-muted">{sprint.goal ?? ""}</span>
        <span className="text-ink-muted">
          {tr("{n, plural, one {# ítem} other {# ítems}}", { n: sprint.items.length })}
          {sprint.carried.length ? ` · ${tr("{n, plural, one {# sin terminar} other {# sin terminar}}", { n: sprint.carried.length })}` : ""}
        </span>
        <span className="text-ink-faint">
          {floorLabel(sprint.closedBy.floor)} {ago(sprint.closedAt)}
        </span>
        {pending ? <span className="rounded-full bg-warn-tint px-2 py-0.5 text-[11px] font-medium text-warn">{tr("{n, plural, one {retro: # sin decidir} other {retro: # sin decidir}}", { n: pending })}</span> : null}
      </button>
      {open ? (
        <div className="border-t border-line bg-surface-sunk">
          <p className="px-4 pt-3 text-meta text-ink-muted">
            <span className="font-mono">{sprint.items.join(" · ")}</span>
            {sprint.run ? (
              <>
                {" · "}
                <Link href={`/sessions/${sprint.run}`} className="text-accent hover:underline">
                  {tr("Ver lo integrado")}
                </Link>
              </>
            ) : null}
            {sprint.pr?.url ? (
              <>
                {" · "}
                <a href={sprint.pr.url} target="_blank" rel="noreferrer" className="text-accent hover:underline">
                  {sprint.pr.number ? tr("Pull request #{n}", { n: sprint.pr.number }) : tr("Pull request")}
                </a>
              </>
            ) : sprint.branch ? (
              <span>{` · ${tr("rama {branch}", { branch: sprint.branch })}`}</span>
            ) : null}
          </p>
          <Retro sprint={sprint} offline={offline} />
        </div>
      ) : null}
    </li>
  );
}

/** Cómo salió la última integración hecha en esta PC (la del último cierre, o la que chocó). */
function LastResult({ r }: { r: IntegrationResult }) {
  if (!r.ok && r.conflict) {
    return (
      <div className="border-t border-line bg-warn-tint px-4 py-3 text-meta text-ink" role="status">
        <p className="flex items-center gap-1.5 font-medium text-warn">
          <AlertTriangle size={14} aria-hidden />
          {tr("El último cierre se frenó: {front} choca con lo ya integrado ({list})", { front: `${r.conflict.front} ${r.conflict.title}`, list: r.conflict.with.join(", ") || r.base })}
        </p>
        {r.conflict.files.length ? <p className="mt-1 font-mono text-[11px] text-ink-muted">{r.conflict.files.slice(0, 8).join(" · ")}</p> : null}
        <p className="mt-1 text-ink-muted">
          {r.conflict.task
            ? tr("No quedó ninguna rama a medias. En el backlog está el ítem {task} para la PC que hizo eso: cuando lo resuelva, cerrá el sprint de nuevo.", { task: r.conflict.task })
            : tr("No quedó ninguna rama a medias. Resolvelo en la PC que hizo ese ítem y cerrá el sprint de nuevo.")}
        </p>
      </div>
    );
  }
  if (!r.ok || !r.run) return null;
  return (
    <div className="border-t border-line px-4 py-3 text-meta text-ink-muted" role="status">
      <p className="flex flex-wrap items-center gap-1.5 text-ink">
        <Check size={14} className="text-ok" aria-hidden />
        <span className="font-medium">{tr("Última integración: {list}", { list: r.merged.map((m) => m.front).join(", ") })}</span>
        {r.onto ? <span>{tr("sobre la sesión {id}", { id: r.onto })}</span> : null}
        <span className="font-mono text-[11px] text-ink-muted">{r.branch}</span>
        <Link href={`/sessions/${r.run}`} className="text-accent hover:underline">
          {tr("Ver")}
        </Link>
      </p>
      <p className="mt-1">{tr("Quedó como una sesión terminada: lanzá otra que parta de ella para verificar todo junto, o publicala para las otras PCs.")}</p>
      {r.missingContracts.length ? (
        <p className="mt-1 text-warn">
          {tr("Faltan archivos que los ítems dijeron que entregaban:")} <span className="font-mono text-[11px]">{r.missingContracts.map((c) => `${c.file} (${c.front})`).join(" · ")}</span>
        </p>
      ) : null}
      {r.contractIssues?.length ? (
        <div className="mt-1 text-warn">
          <p>{tr("Acuerdos para revisar:")}</p>
          <ul className="mt-0.5 list-disc pl-5">
            {r.contractIssues.map((c) => (
              <li key={`${c.front}-${c.from}-${c.file}`}>
                <span className="font-mono text-[11px]">{c.file}</span>{" "}
                {c.kind === "empty"
                  ? tr("({front}) está vacío", { front: c.front })
                  : c.kind === "unseen"
                    ? tr("lo entrega {from}; {front} trabajó sin tenerlo", { from: c.from, front: c.front })
                    : c.kind === "changed"
                      ? tr("lo entrega {from}; {front} lo cambió", { from: c.from, front: c.front })
                      : tr("lo entrega {from}; {front} tuvo una versión que no es la final", { from: c.from, front: c.front })}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
