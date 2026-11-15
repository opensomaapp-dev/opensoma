"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { AlertTriangle, Building2, CircleDot, Layers, MonitorSmartphone, Users } from "lucide-react";
import { Loading } from "@/components/feedback/Loading";
import { RunStatusBadge } from "@/components/runs/run-parts";
import { floorsOfProject, type FloorInput, type FloorRow } from "@/lib/floors-project";
import { SharedBoard, call as readSharedBoard } from "./SharedBoard";
import { Building } from "./Building";
import { Integration } from "./Integration";
import { Costs } from "./Costs";
import { buildingLevels } from "@/lib/floors-building";
import type { ProjectOverview } from "@/lib/fs/project-overview";
import { useCada } from "@/lib/live/live";
import { studioPisos, type Piso } from "@/lib/studio";
import { toolInfo } from "@/lib/tools";
import { cn } from "@/lib/utils";
import type { RunStatus } from "@/types/run";
import { dateLocale, intlLocale, tr } from "@/i18n/text";

/**
 * **Pisos**: este proyecto en todas las PCs de la cuenta. Cada PC («piso») que tiene el mismo repositorio aparece con
 * sus sesiones, lo que espera a una persona y lo que consumió; arriba, la suma. Es solo para mirar: lo de las otras
 * PCs se lee por el puente, con la misma lista cerrada del celular (`lib/floors.ts`).
 *
 * Es la etapa 1 de «un proyecto, varias oficinas» (docs/es/arquitectura/18-propuesta-varias-oficinas.md). Qué proyecto
 * de cada PC es «el mismo» lo decide su identidad compartida (`engine/src/lib/shared-project.mjs`).
 */
const card = "rounded-container border border-line bg-panel";

type Mine = { shared: { id: string; repo: string } | null };
type Others = { cuenta: string | null; error: string | null; floors: FloorInput[] };

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.message ?? tr("No se pudo leer"));
  return r.json() as Promise<T>;
}

/** El resumen de los proyectos de cada una de las otras PCs (las que no contestan quedan con su error). */
async function readOthers(): Promise<Others> {
  const api = studioPisos();
  if (!api) return { cuenta: null, error: null, floors: [] };
  const lista = await api.lista();
  const floors = await Promise.all(
    (lista.pisos ?? []).map(async (p: Piso): Promise<FloorInput> => {
      const base = { pc: p.id, name: p.nombre, online: p.enLinea, openProject: p.proyecto };
      if (!p.enLinea) return { ...base, items: null };
      try {
        const res = await api.pedir(p.id, "/api/mobile/summary");
        if (res.status !== 200) return { ...base, items: null, error: (res.body as { error?: string } | null)?.error ?? tr("La otra PC respondió {status}", { status: res.status }) };
        return { ...base, items: ((res.body as { items?: ProjectOverview[] } | null)?.items ?? []) as ProjectOverview[] };
      } catch (e) {
        return { ...base, items: null, error: e instanceof Error ? e.message : String(e) };
      }
    }),
  );
  return { cuenta: lista.cuenta ?? null, error: lista.error ?? null, floors };
}

const compact = (n: number) => new Intl.NumberFormat(intlLocale(), { notation: "compact", maximumFractionDigits: n < 1e4 ? 0 : 1 }).format(n);
const ago = (iso: string | null) => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : formatDistanceToNow(d, { addSuffix: true, locale: dateLocale() });
};

export function ProjectFloorsPage() {
  const cada = useCada();
  const inStudio = Boolean(studioPisos());
  const mine = useQuery({ queryKey: ["pisos", "proyecto"], queryFn: () => getJson<Mine>("/api/project"), staleTime: 60_000 });
  const local = useQuery({ queryKey: ["pisos", "local"], queryFn: () => getJson<ProjectOverview>("/api/project/overview"), refetchInterval: cada(15_000) });
  // Lo de las otras PCs no avisa cuando cambia: se pregunta cada tanto (va por el puente, no conviene más seguido)
  const others = useQuery({ queryKey: ["pisos", "otros"], queryFn: readOthers, refetchInterval: 20_000, enabled: inStudio });

  // El tablero del proyecto (la misma consulta que su sección): qué tarea tiene tomada cada piso y la planta baja
  const board = useQuery({ queryKey: ["pisos", "tablero"], queryFn: () => readSharedBoard(), refetchInterval: 30_000 });

  if (mine.isLoading || local.isLoading) {
    return (
      <div className="p-6">
        <Loading label={tr("Leyendo el proyecto…")} />
      </div>
    );
  }
  const shared = mine.data?.shared ?? null;
  const summary = floorsOfProject(shared?.id ?? null, [
    { pc: null, name: tr("Esta PC"), online: true, openProject: null, items: local.data ? [local.data] : null, error: local.error ? String((local.error as Error).message) : null },
    ...(others.data?.floors ?? []),
  ]);
  const t = summary.totals;
  const otherCount = others.data?.floors.length ?? 0;
  const tasks = board.data?.shared ? board.data.tasks : [];
  const levels = buildingLevels(summary.withProject, tasks, board.data?.floor ?? null);
  const count = (status: string) => tasks.filter((x) => x.status === status).length;

  return (
    <div className="h-full overflow-auto">
      <div className="flex w-full flex-col gap-4 p-4 sm:p-6">
        <header>
          <p className="text-meta text-ink-muted">{shared ? <span className="font-mono">{shared.repo}</span> : tr("Sin repositorio remoto")}</p>
          <h1 className="text-[22px] font-semibold leading-8 text-ink">{tr("Este proyecto en todas tus PCs")}</h1>
          <p className="mt-1 max-w-3xl text-ui text-ink-muted">
            {tr("Cada PC de tu cuenta que tiene este mismo repositorio aparece acá con lo que está haciendo. Desde acá se mira; cada sesión se dirige en su PC o desde el celular.")}
          </p>
        </header>

        {!shared ? (
          <Notice>
            {tr("Este proyecto no tiene un repositorio remoto (por ejemplo, en GitHub), así que opensoma no puede reconocerlo en otra PC. Cuando le agregues uno y lo clones en las demás, aparecen acá.")}
          </Notice>
        ) : null}
        {!inStudio ? <Notice>{tr("Las otras PCs se ven desde opensoma")}</Notice> : null}
        {inStudio && others.data && !otherCount ? (
          <Notice>
            {others.data.error ??
              (others.data.cuenta
                ? tr("Entraste como {account}, pero todavía no hay otra PC en la cuenta. En las demás, abrí opensoma → un proyecto → Configuración → Mobile → «Tu cuenta de opensoma» y entrá con el mismo email.", { account: others.data.cuenta })
                : tr("Para ver tus otras PCs, entrá con el mismo email en cada una: Configuración → Mobile → «Tu cuenta de opensoma»."))}
          </Notice>
        ) : null}

        {/* El edificio: un piso por PC, con su equipo trabajando */}
        {levels.length ? <Building levels={levels} repo={shared?.repo ?? null} board={board.data?.shared ? { todo: count("todo"), doing: count("doing"), done: count("done") } : null} boardHref="#trabajo-del-proyecto" /> : null}

        {/* La suma de todos los pisos que tienen este proyecto */}
        <section className={cn(card, "grid grid-cols-2 gap-px overflow-hidden bg-line sm:grid-cols-4")} aria-label={tr("El proyecto, sumando todas las PCs")}>
          <Total label={tr("PCs con este proyecto")} value={String(t.floors)} detail={t.working ? tr("{n, plural, one {# trabajando ahora} other {# trabajando ahora}}", { n: t.working }) : tr("ninguna trabajando ahora")} />
          <Total label={tr("Sesiones en curso")} value={String(t.activeSessions)} detail={t.waitingApproval ? tr("{n, plural, one {# espera aprobación} other {# esperan aprobación}}", { n: t.waitingApproval }) : tr("ninguna espera aprobación")} tone={t.waitingApproval ? "warn" : undefined} />
          <Total label={tr("Tareas terminadas")} value={`${t.tasksDone}/${t.tasksTotal}`} detail={tr("en todas las sesiones")} />
          <Total label={tr("Consumo de 30 días")} value={compact(t.tokens)} detail={tr("tokens, entre todas las PCs")} />
        </section>

        {summary.byTool.length ? (
          <section className={cn(card, "px-4 py-3")}>
            <h2 className="mb-2 text-[15px] font-semibold text-ink">{tr("Consumo por herramienta, entre todas las PCs")}</h2>
            <ul className="flex flex-wrap gap-2">
              {summary.byTool.map((b) => (
                <li key={b.tool} className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1 text-meta text-ink">
                  <span className="font-medium">{toolInfo(b.tool)?.name ?? b.tool}</span>
                  <span className="tabular-nums text-ink-muted">
                    {compact(b.tokens)} · {tr("{n, plural, one {# paso} other {# pasos}}", { n: b.calls })}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {/* El trabajo del proyecto: el tablero que comparten todas las PCs */}
        <SharedBoard floors={(others.data?.floors ?? []).map((f) => f.name)} />

        {/* Juntar lo que hicieron los frentes en una sola rama */}
        <Integration />

        {/* Lo que gastaron los frentes, sumando todas las PCs, con sus topes */}
        <Costs floors={(others.data?.floors ?? []).map((f) => f.name)} />

        {/* Un bloque por piso */}
        <section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {summary.withProject.map((r) => (
            <FloorCard key={r.pc ?? "esta"} row={r} />
          ))}
        </section>

        {summary.others.length ? (
          <section className={cn(card)}>
            <div className="border-b border-line px-4 py-3">
              <h2 className="text-[15px] font-semibold text-ink">{tr("Otras PCs de la cuenta")}</h2>
              <p className="text-meta text-ink-muted">{tr("No tienen este proyecto entre sus recientes, o no se pudieron leer.")}</p>
            </div>
            <ul>
              {summary.others.map((r) => (
                <li key={r.pc ?? r.name} className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-2.5 last:border-b-0">
                  <OnlineDot online={r.online} />
                  <span className="text-ui font-medium text-ink">{r.name}</span>
                  <span className="min-w-0 flex-1 truncate text-meta text-ink-muted">
                    {r.error
                      ? r.error
                      : !r.online
                        ? tr("Sin conexión")
                        : r.outdated
                          ? tr("Tiene una versión anterior de opensoma: actualizala para que reconozca este proyecto")
                          : r.openProject
                            ? tr("Tiene abierto {project}", { project: r.openProject })
                            : tr("Sin este proyecto")}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </div>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p className={cn(card, "flex items-start gap-2 px-4 py-3 text-ui text-ink-muted")}>
      <AlertTriangle size={15} className="mt-0.5 shrink-0 text-warn" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

function Total({ label, value, detail, tone }: { label: string; value: string; detail: string; tone?: "warn" }) {
  return (
    <div className="bg-panel px-4 py-3">
      <p className="text-meta text-ink-muted">{label}</p>
      <p className="text-[24px] font-semibold leading-8 tabular-nums text-ink">{value}</p>
      <p className={cn("text-meta", tone === "warn" ? "text-warn" : "text-ink-faint")}>{detail}</p>
    </div>
  );
}

function OnlineDot({ online }: { online: boolean }) {
  return <span className={cn("inline-block size-2 shrink-0 rounded-full", online ? "bg-ok" : "bg-line-strong")} title={online ? tr("En línea") : tr("Sin conexión")} aria-hidden />;
}

/** Un piso: sus sesiones en curso, lo que espera a una persona y su consumo de este proyecto. */
function FloorCard({ row }: { row: FloorRow }) {
  const p = row.project!;
  const mine = row.pc === null;
  // Una sesión de esta PC se abre en su pantalla; la de otra, en la Oficina (que la mira por el puente)
  const hrefOf = (run: string) => (mine ? `/sessions/${run}` : `/office?piso=${encodeURIComponent(row.pc!)}${p.id ? `&proyecto=${encodeURIComponent(p.id)}` : ""}&run=${encodeURIComponent(run)}`);
  const last = ago(p.lastAt);
  return (
    <article className={cn(card)}>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <span className="text-ink-muted">{mine ? <Building2 size={16} aria-hidden /> : <MonitorSmartphone size={16} aria-hidden />}</span>
        <h2 className="text-[15px] font-semibold text-ink">{row.name}</h2>
        <OnlineDot online={row.online} />
        <span className="flex-1 text-meta text-ink-muted">{p.current.length ? tr("{n, plural, one {# sesión en curso} other {# sesiones en curso}}", { n: p.current.length }) : tr("Sin sesiones en curso")}</span>
        {last ? <span className="text-meta text-ink-faint">{tr("última actividad {when}", { when: last })}</span> : null}
      </div>

      {p.current.length ? (
        <ul>
          {p.current.map((c) => {
            const pct = c.tasksTotal ? Math.round((c.tasksDone / c.tasksTotal) * 100) : 0;
            return (
              <li key={c.id} className="border-b border-line">
                <Link href={hrefOf(c.id)} className="flex flex-col gap-1.5 px-4 py-2.5 hover:bg-surface-hover" title={mine ? tr("Abrir la sesión") : tr("Mirar esta sesión en la Oficina")}>
                  <span className="flex flex-wrap items-center gap-2">
                    <RunStatusBadge status={c.status as RunStatus} />
                    <span className="min-w-0 flex-1 truncate text-ui text-ink">{c.title}</span>
                    {c.team ? <span className="text-meta text-ink-muted">{c.team}</span> : null}
                  </span>
                  <span className="flex items-center gap-2 text-meta text-ink-muted">
                    <span className="h-1.5 w-32 overflow-hidden rounded-full bg-surface-sunk">
                      <span className="block h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
                    </span>
                    <span className="tabular-nums">{c.tasksTotal ? tr("{a} de {b} tareas", { a: c.tasksDone, b: c.tasksTotal }) : tr("Planificando")}</span>
                    {c.working.length ? (
                      <span className="inline-flex min-w-0 items-center gap-1 truncate">
                        <Users size={12} aria-hidden /> {c.working.map((w) => (typeof w === "string" ? w : w.role)).join(", ")}
                      </span>
                    ) : null}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}

      {p.attention.length ? (
        <div className="border-b border-line px-4 py-2.5">
          <p className="mb-1 text-meta font-medium text-warn">{tr("Espera a una persona")}</p>
          <ul className="flex flex-col gap-1">
            {p.attention.slice(0, 5).map((a, i) => (
              <li key={`${a.run}-${i}`} className="flex items-start gap-2 text-meta text-ink-muted">
                <CircleDot size={12} className="mt-0.5 shrink-0 text-warn" aria-hidden />
                <Link href={hrefOf(a.run)} className="min-w-0 hover:underline">
                  <span className="text-ink">{a.title}</span> · {a.text}
                </Link>
              </li>
            ))}
            {p.attention.length > 5 ? <li className="text-meta text-ink-faint">{tr("y {n} más", { n: p.attention.length - 5 })}</li> : null}
          </ul>
        </div>
      ) : null}

      <dl className="grid grid-cols-3 gap-px bg-line">
        <Fact icon={<Layers size={13} aria-hidden />} label={tr("Sesiones")} value={String(p.sessions.total)} detail={p.sessions.withProblems ? tr("{n} con problemas", { n: p.sessions.withProblems }) : tr("{n} terminadas", { n: p.sessions.done })} />
        <Fact label={tr("Tareas")} value={`${p.tasks.done}/${p.tasks.total}`} detail={p.sessions.teams.length ? p.sessions.teams.join(", ") : tr("sin equipo todavía")} />
        <Fact label={tr("Consumo de 30 días")} value={compact(p.consumption.tokens)} detail={p.consumption.byTool.length ? p.consumption.byTool.slice(0, 3).map((b) => toolInfo(b.tool)?.name ?? b.tool).join(", ") : tr("sin consumo")} />
      </dl>
    </article>
  );
}

function Fact({ icon, label, value, detail }: { icon?: React.ReactNode; label: string; value: string; detail: string }) {
  return (
    <div className="bg-panel px-4 py-2.5">
      <dt className="flex items-center gap-1 text-meta text-ink-muted">
        {icon}
        {label}
      </dt>
      <dd className="text-[17px] font-semibold tabular-nums text-ink">{value}</dd>
      <dd className="truncate text-meta text-ink-faint" title={detail}>
        {detail}
      </dd>
    </div>
  );
}
