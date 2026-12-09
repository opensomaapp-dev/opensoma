"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { Users, Sparkles } from "lucide-react";
import { Pager } from "@/components/ui/pager";
import { listRuns } from "@/lib/api/runs";
import { listInstalledTeams } from "@/lib/api/teams";
import { getTeam } from "@/lib/api/team";
import { RunStatusBadge } from "./run-parts";
import { PlanUsage } from "./PlanUsage";
import { DeleteRunButton } from "./DeleteRunButton";
import { NewRunForm } from "./NewRunForm";
import { Loading } from "@/components/feedback/Loading";
import { useCada } from "@/lib/live/live";
import { tr, dateLocale } from "@/i18n/text";

/** Sin equipo todavía: cómo armarlo (el resto de la gestión de equipos está en Equipos). */
function NoTeam() {
  return (
    <section className="flex flex-wrap items-center gap-3 rounded-container border border-accent bg-panel p-4">
      <Users size={20} className="text-accent-text" aria-hidden />
      <div className="min-w-0 flex-1">
        <h2 className="text-[15px] font-semibold text-ink">{tr("Primero armá tu equipo")}</h2>
        <p className="text-ui text-ink-muted">{tr("Contale a la IA qué hace tu empresa y qué querés automatizar y te propone el equipo completo, o armalo a mano.")}</p>
      </div>
      <Link href="/teams/architect" className="inline-flex h-control items-center gap-1.5 rounded bg-accent px-3 text-[13px] font-medium text-white hover:bg-accent-hover">
        <Sparkles size={16} aria-hidden /> {tr("Armar con IA")}
      </Link>
      <Link href="/teams/build" className="inline-flex h-control items-center gap-1.5 rounded border border-line-strong bg-surface px-3 text-[13px] font-medium text-ink hover:bg-surface-hover">
        <Users size={16} aria-hidden /> {tr("Armar a mano")}
      </Link>
    </section>
  );
}

const RUNS_PAGE = 10;

export function RunsPage() {
  // Con los avisos de cambios conectados, preguntar es solo el respaldo (ver lib/live/live.tsx)
  const cada = useCada();
  const router = useRouter();
  // Se llegó desde una tarea del tablero del proyecto (Pisos → «Lanzar sesión»): la sesión queda atada a ella
  const wanted = useSearchParams().get("tarea");
  const projectTask = wanted && /^P-\d{1,6}$/.test(wanted) ? wanted : null;
  const runs = useQuery({ queryKey: ["runs"], queryFn: listRuns, refetchInterval: cada(5000) });
  const team = useQuery({ queryKey: ["team"], queryFn: getTeam, staleTime: 30_000 });
  const teams = useQuery({ queryKey: ["installed-teams"], queryFn: listInstalledTeams, refetchInterval: cada(10_000) });
  // Lista de sesiones de a RUNS_PAGE (las más nuevas primero). Si se borran y la página queda vacía, va a la última.
  const allRuns = runs.data?.items ?? [];
  const [wantedPage, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(allRuns.length / RUNS_PAGE));
  const page = Math.min(wantedPage, pages);
  const pageRuns = allRuns.slice((page - 1) * RUNS_PAGE, page * RUNS_PAGE);

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-5xl flex-col gap-4 p-4 sm:p-6">
        {/* Con solo el equipo que trae opensoma (scrum) todavía falta armar el equipo que hace el trabajo */}
        {(team.data && !team.data.exists) || (teams.data?.items.length && teams.data.items.every((t) => t.core)) ? <NoTeam /> : null}
        <PlanUsage />

        <NewRunForm onStarted={(id) => router.push(`/sessions/${id}`)} projectTask={projectTask} onClearProjectTask={() => router.replace("/sessions")} />

        <section className="rounded-container border border-line bg-panel">
          <h2 className="border-b border-line px-4 py-3 text-[15px] font-semibold text-ink">
            {tr("Sesiones")}{allRuns.length ? <span className="ml-1.5 font-normal text-ink-faint tabular-nums">({allRuns.length})</span> : null}
          </h2>
          {runs.isLoading ? (
            <Loading className="p-4" label={tr("Cargando…")} />
          ) : !allRuns.length ? (
            <p className="p-4 text-ui text-ink-muted">{tr("Todavía no hay sesiones en este proyecto.")}</p>
          ) : (
            <ul>
              {pageRuns.map((r) => (
                <li key={r.id} className="flex items-center border-b border-line pr-2 last:border-b-0 hover:bg-surface-hover">
                  <Link href={`/sessions/${r.id}`} className="flex min-w-0 flex-1 flex-wrap items-center gap-3 px-4 py-3">
                    <RunStatusBadge status={r.status} />
                    <span className="min-w-0 flex-1 truncate text-ui text-ink">{r.order || r.id}</span>
                    {r.team && (teams.data?.items.length ?? 0) > 1 ? (
                      <span className="shrink-0 rounded border border-line px-1.5 font-mono text-[11px] text-ink-muted" title={tr("Equipo de esta sesión")}>
                        {r.team}
                      </span>
                    ) : null}
                    {r.pendingQuestions ? (
                      <span className="rounded-full bg-accent-tint px-2 py-0.5 text-meta font-medium text-accent-text">
                        {r.pendingQuestions === 1 ? tr("1 consulta para vos") : tr("{pendingQuestions} consultas para vos", { pendingQuestions: r.pendingQuestions })}
                      </span>
                    ) : null}
                    <span className="text-meta text-ink-muted tabular-nums">
                      {r.tasksDone}/{r.tasksTotal} {tr("tareas")}
                    </span>
                    <span className="w-28 text-right text-meta text-ink-faint">
                      {formatDistanceToNow(new Date(r.createdAt), { addSuffix: true, locale: dateLocale() })}
                    </span>
                  </Link>
                  <DeleteRunButton id={r.id} branch={r.branch} working={Boolean(r.working)} compact onDone={() => void runs.refetch()} />
                </li>
              ))}
            </ul>
          )}
          <Pager
            page={page}
            pages={pages}
            size={RUNS_PAGE}
            total={allRuns.length}
            onPage={setPage}
            label={tr("Páginas de sesiones")}
            className="border-t border-line px-4 py-2.5"
          />
        </section>
      </div>
    </div>
  );
}
