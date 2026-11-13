"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CircleDot,
  Coins,
  HelpCircle,
  KanbanSquare,
  ListChecks,
  Loader2,
  MessagesSquare,
  PauseCircle,
  Play,
  Plug,
  Smartphone,
  Sparkles,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { IntegrationIcon } from "@/components/team/IntegrationIcon";
import { RunStatusBadge, TOOL_LABEL, formatDuration } from "@/components/runs/run-parts";
import { ToolIcon } from "@/components/runs/ToolIcon";
import { useRoles, useRunStream } from "@/components/runs/use-run-stream";
import { startRun } from "@/lib/api/runs";
import { listInstalledTeams } from "@/lib/api/teams";
import type { Inicio } from "@/lib/fs/home-fs";
import { type MobileStatus, studioMobile } from "@/lib/studio";
import { cn } from "@/lib/utils";
import type { RunSummary, Tool } from "@/types/run";
import { workingMs } from "@opensoma/run/run-time.mjs";
import { Loading } from "@/components/feedback/Loading";
import { useCada } from "@/lib/live/live";
import { tr, dateLocale, intlLocale } from "@/i18n/text";

type ToolOverview = { id: string; name: string; status: "lista" | "sin-sesion" | "no-instalada"; account?: string | null };
type Usage = Record<string, { plan: string | null; windows: Record<string, { usedPercent: number | null }> }>;

const get = async <T,>(url: string): Promise<T> => {
  const res = await fetch(url, { cache: "no-store" });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.message ?? tr("Error {status}", { status: res.status }));
  return data as T;
};

const greeting = () => {
  const h = new Date().getHours();
  return h < 13 ? tr("Buen día") : h < 20 ? tr("Buenas tardes") : tr("Buenas noches");
};

const STAGES = [
  { key: "runLevel", label: tr("Planificación") },
  { key: "pipeline", label: tr("Por tarea") },
  { key: "close", label: tr("Cierre") },
  { key: "publish", label: tr("Entrega") },
] as const;

const card = "rounded-container border border-line bg-panel";

/** Inicio: el proyecto de un vistazo. Reemplaza a Primeros pasos (que queda para preparar las herramientas). */
export function HomePage() {
  // Con los avisos de cambios conectados, preguntar es solo el respaldo (ver lib/live/live.tsx)
  const cada = useCada();
  const router = useRouter();
  const q = useQuery({ queryKey: ["inicio"], queryFn: () => get<Inicio>("/api/home"), refetchInterval: cada(5000) });
  const tools = useQuery({ queryKey: ["onboarding"], queryFn: () => get<{ tools: ToolOverview[]; project: { hasTeam: boolean } }>("/api/onboarding"), staleTime: 60_000 });
  const limits = useQuery({ queryKey: ["tool-limits"], queryFn: () => get<{ usage: Usage }>("/api/tools/limits"), refetchInterval: cada(60_000) });
  // Dentro del proyecto solo las instaladas: el catálogo completo (para instalar otras) está en el inicio de opensoma
  const installedTools = (tools.data?.tools ?? []).filter((t) => t.status !== "no-instalada");
  const [mobile, setMobile] = useState<MobileStatus | null>(null);
  const [order, setOrder] = useState("");
  const [teamChoice, setTeamChoice] = useState(""); // "" = el equipo por defecto
  const teams = useQuery({ queryKey: ["installed-teams"], queryFn: listInstalledTeams, staleTime: 30_000 });
  const [starting, setStarting] = useState(false);
  const orderBox = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const m = studioMobile();
    if (!m) return;
    m.estado().then(setMobile).catch(() => {});
    return m.onCambio(setMobile);
  }, []);

  if (q.isError) return <p className="p-6 text-ui text-danger">{String(q.error)}</p>;
  const d = q.data;
  if (!d) return <Loading className="p-6" label={tr("Cargando…")} />;

  const readyTools = (tools.data?.tools ?? []).filter((t) => t.status === "lista").length;
  const pendingSetup = [
    { done: readyTools > 0, label: tr("Dejar lista al menos una herramienta de IA"), href: "/welcome" },
    { done: d.equipo, label: tr("Armar el equipo de agentes"), href: "/teams/build" },
    { done: d.sesiones.total > 0, label: tr("Darle la primera orden"), href: null },
  ];
  const needsSetup = pendingSetup.some((s) => !s.done) && !tools.isLoading;
  const attention = d.atencion;
  const maxDay = Math.max(1, ...d.consumo.dias.map((x) => x.tokens));
  const tokens = (n: number) => new Intl.NumberFormat(intlLocale(), { notation: "compact", maximumFractionDigits: 1 }).format(n);
  const consumoHint = [
    ...d.consumo.mesCreditos.map((c) => `${c.amount < 10 ? c.amount.toFixed(2) : tokens(c.amount)} ${c.unit.split(" (")[0]}`),
  ]
    .filter(Boolean)
    .join(" · ");

  async function launch() {
    if (order.trim().length < 10) return void toast.error(tr("Contá qué hay que construir (al menos una frase)"));
    setStarting(true);
    try {
      const { id } = await startRun(order.trim(), null, teamChoice || null);
      toast.success(tr("El equipo empezó a trabajar"));
      router.push(`/sessions/${id}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
      setStarting(false);
    }
  }

  return (
    <div className="h-full overflow-auto">
      <div className="flex w-full flex-col gap-4 p-4 sm:p-6">
        {/* Encabezado + orden rápida */}
        <header className="flex flex-wrap items-end gap-4">
          <div className="min-w-0 flex-1">
            <p className="text-meta text-ink-muted">
              {d.proyecto}
              {d.rama ? <span className="font-mono"> · {d.rama}</span> : null}
            </p>
            <h1 className="text-[26px] font-semibold leading-9 text-ink">
              {greeting()}
              {d.nombre ? `, ${d.nombre}` : ""}
            </h1>
          </div>
          <form
            className="flex w-full max-w-xl items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void launch();
            }}
          >
            <Input
              ref={orderBox}
              value={order}
              onChange={(e) => setOrder(e.target.value)}
              placeholder={d.equipo ? tr("Nueva orden para el equipo… ej.: agregar la baja de usuarios") : tr("Primero armá el equipo")}
              disabled={!d.equipo || starting}
              aria-label={tr("Nueva orden para el equipo")}
            />
            {(teams.data?.items.length ?? 0) > 1 ? (
              <select
                value={teamChoice}
                onChange={(e) => setTeamChoice(e.target.value)}
                className="h-control max-w-[180px] shrink-0 rounded border border-line-strong bg-surface px-2 text-ui text-ink"
                aria-label={tr("Equipo")}
                title={tr("Con qué equipo trabaja esta sesión")}
              >
                {teams.data!.items
                  .filter((t) => !t.error)
                  .map((t) => (
                    <option key={t.name} value={t.isDefault ? "" : t.name}>
                      {t.name}
                      {t.isDefault ? " " + tr("(por defecto)") : ""}
                    </option>
                  ))}
              </select>
            ) : null}
            <Button type="submit" disabled={!d.equipo || starting || !order.trim()}>
              {starting ? <Loader2 className="animate-spin" aria-hidden /> : <Play aria-hidden />} {tr("Iniciar")}
            </Button>
          </form>
        </header>

        {/* Preparar el proyecto (solo mientras falte algo) */}
        {needsSetup ? (
          <section className={cn(card, "flex flex-wrap items-center gap-4 border-accent/50 p-4")}>
            <Sparkles size={20} className="text-accent" aria-hidden />
            <div className="min-w-0 flex-1">
              <h2 className="text-[15px] font-semibold text-ink">{tr("Preparar el proyecto")}</h2>
              <p className="text-meta text-ink-muted">{tr("Tres pasos y el equipo empieza a trabajar.")}</p>
            </div>
            <ol className="flex flex-wrap gap-2">
              {pendingSetup.map((s, i) =>
                s.done ? (
                  <li key={i} className="inline-flex items-center gap-1.5 rounded-full border border-ok/40 bg-ok-tint px-3 py-1 text-meta text-ok">
                    <CheckCircle2 size={13} aria-hidden /> {s.label}
                  </li>
                ) : (
                  <li key={i}>
                    {s.href ? (
                      <Link href={s.href} className="inline-flex items-center gap-1.5 rounded-full border border-accent px-3 py-1 text-meta font-medium text-accent-text hover:bg-accent-tint">
                        <CircleDot size={13} aria-hidden /> {s.label} <ArrowRight size={12} aria-hidden />
                      </Link>
                    ) : (
                      <button type="button" onClick={() => orderBox.current?.focus()} className="inline-flex items-center gap-1.5 rounded-full border border-accent px-3 py-1 text-meta font-medium text-accent-text hover:bg-accent-tint">
                        <CircleDot size={13} aria-hidden /> {s.label} <ArrowRight size={12} aria-hidden />
                      </button>
                    )}
                  </li>
                ),
              )}
            </ol>
          </section>
        ) : null}

        {/* Indicadores */}
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi icon={<Users size={16} aria-hidden />} label={tr("Sesiones")} value={d.sesiones.activas ? tr("{n, plural, one {# activa} other {# activas}}", { n: d.sesiones.activas }) : tr("Ninguna activa")} hint={tr("{mes} este mes · {total} en total", { mes: d.sesiones.mes, total: d.sesiones.total })} href="/sessions" />
          <Kpi
            icon={<ListChecks size={16} aria-hidden />}
            label={tr("Tareas")}
            value={`${d.tareas.done}/${d.tareas.todo + d.tareas.doing + d.tareas.done}`}
            hint={d.tareas.doing ? tr("{doing} en curso · {todo} pendientes", { doing: d.tareas.doing, todo: d.tareas.todo }) : tr("{todo} pendientes", { todo: d.tareas.todo })}
            href="/tasks"
          />
          <Kpi
            icon={<Coins size={16} aria-hidden />}
            label={tr("Consumo de IA del mes")}
            value={tr("{mesTokens} tokens", { mesTokens: tokens(d.consumo.mesTokens) })}
            hint={consumoHint || (d.consumo.hoyTokens ? tr("{hoyTokens} hoy", { hoyTokens: tokens(d.consumo.hoyTokens) }) : tr("nada hoy"))}
            href="/observability"
          />
          <Kpi
            icon={<PauseCircle size={16} aria-hidden />}
            label={tr("Para vos")}
            value={attention.length ? String(attention.length) : tr("Nada")}
            hint={attention.length ? tr("aprobaciones, consultas o integraciones") : tr("todo al día")}
            tone={attention.length ? "warn" : "ok"}
          />
        </section>

        {/* Sesión en curso + atención */}
        <section className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          {d.activa ? <ActiveRun run={d.activa} /> : <NoActiveRun last={d.recientes[0] ?? null} canStart={d.equipo} />}
          <div className={cn(card, "flex flex-col p-4")}>
            <h2 className="mb-2 flex items-center gap-2 text-[15px] font-semibold text-ink">
              <AlertTriangle size={16} className={attention.length ? "text-warn" : "text-ink-faint"} aria-hidden /> {tr("Necesita tu atención")}
            </h2>
            {!attention.length ? (
              <p className="flex items-center gap-2 py-6 text-ui text-ink-muted">
                <CheckCircle2 size={16} className="text-ok" aria-hidden /> {tr("Nada pendiente.")}
              </p>
            ) : (
              <ul className="flex flex-col">
                {attention.slice(0, 7).map((a, i) => (
                  <li key={i} className="border-b border-line last:border-b-0">
                    <Link href={a.href} className="flex items-start gap-2 py-2 text-ui text-ink hover:text-accent-text">
                      {a.kind === "aprobacion" ? (
                        <PauseCircle size={15} className="mt-0.5 shrink-0 text-warn" aria-hidden />
                      ) : a.kind === "consulta" ? (
                        <HelpCircle size={15} className="mt-0.5 shrink-0 text-accent" aria-hidden />
                      ) : (
                        <Plug size={15} className="mt-0.5 shrink-0 text-danger" aria-hidden />
                      )}
                      <span className="line-clamp-2">{a.text}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Herramientas, integraciones y mobile, gasto */}
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className={cn(card, "p-4")}>
            <CardTitle icon={<Sparkles size={16} aria-hidden />} title={tr("Herramientas de IA")} href="/welcome" link={tr("Ver detalle")} />
            {tools.isLoading ? <Loading className="text-meta" label={tr("Revisando las herramientas…")} /> : null}
            {tools.data && !installedTools.length ? (
              <p className="text-meta text-ink-faint">{tr("No hay ninguna herramienta instalada. Instalá una desde la pantalla de inicio de opensoma.")}</p>
            ) : null}
            <ul className="flex flex-col gap-2">
              {installedTools.map((t) => {
                const windows = Object.values(limits.data?.usage?.[t.id]?.windows ?? {}).filter((w) => w.usedPercent !== null);
                const used = windows.length ? Math.max(...windows.map((w) => w.usedPercent ?? 0)) : null;
                return (
                  <li key={t.id} className="flex items-center gap-2 text-ui">
                    <ToolIcon tool={t.id as Tool} size={18} />
                    <span className="flex min-w-0 flex-1 flex-col leading-tight">
                      <span className="truncate text-ink">{t.name}</span>
                      {t.account ? (
                        <span className="truncate text-[11px] text-ink-faint" title={`Cuenta: ${t.account}`}>
                          {t.account}
                        </span>
                      ) : null}
                    </span>
                    {used !== null && t.status === "lista" ? (
                      <span className="flex w-24 items-center gap-1.5" title={tr("Uso del plan: {used}%", { used: Math.round(used) })}>
                        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-sunk">
                          <span className={cn("block h-full rounded-full", used >= 80 ? "bg-warn" : "bg-accent")} style={{ width: `${Math.min(100, used)}%` }} />
                        </span>
                        <span className="w-8 text-right text-[11px] tabular-nums text-ink-faint">{Math.round(used)}%</span>
                      </span>
                    ) : null}
                    <span className={cn("text-meta", t.status === "lista" ? "text-ok" : t.status === "sin-sesion" ? "text-warn" : "text-ink-faint")}>
                      {t.status === "lista" ? tr("lista") : t.status === "sin-sesion" ? tr("sin sesión") : tr("no instalada")}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className={cn(card, "p-4")}>
            <CardTitle icon={<Plug size={16} aria-hidden />} title={tr("Integraciones y Mobile")} href="/integrations" link={tr("Integraciones")} />
            {!d.integraciones.length ? <p className="text-meta text-ink-faint">{tr("El equipo todavía no usa integraciones.")}</p> : null}
            <ul className="flex flex-col gap-2">
              {d.integraciones.slice(0, 6).map((i) => (
                <li key={i.name} className="flex items-center gap-2 text-ui">
                  <IntegrationIcon name={i.name} size={18} />
                  <span className="min-w-0 flex-1 truncate text-ink">{i.title}</span>
                  <span className={cn("text-meta", i.ok ? "text-ok" : "text-danger")}>{i.detalle}</span>
                </li>
              ))}
              {mobile ? (
                <li className="mt-1 flex items-center gap-2 border-t border-line pt-2 text-ui">
                  <Smartphone size={18} className="text-ink-muted" aria-hidden />
                  <Link href="/mobile" className="min-w-0 flex-1 truncate text-ink hover:text-accent-text">
                    {tr("Mobile")}
                  </Link>
                  <span className={cn("text-meta", mobile.estado === "conectado" ? "text-ok" : "text-warn")}>
                    {mobile.estado === "conectado" ? tr("{n, plural, one {# celular} other {# celulares}}", { n: mobile.celulares.filter((c) => !c.visor).length }) : mobile.estado}
                  </span>
                </li>
              ) : null}
            </ul>
          </div>

          <div className={cn(card, "flex flex-col p-4")}>
            <CardTitle icon={<Coins size={16} aria-hidden />} title={tr("Tokens · últimos 14 días")} href="/observability" link={tr("Observabilidad")} />
            <div className="flex h-28 items-end gap-1" role="img" aria-label={tr("Tokens por día de los últimos 14 días")}>
              {d.consumo.dias.map((x) => (
                <div key={x.dia} className="group relative flex h-full flex-1 items-end" title={`${x.dia.slice(8)}/${x.dia.slice(5, 7)}: ${tokens(x.tokens)} tokens`}>
                  <div className={cn("w-full rounded-t", x.tokens ? "bg-accent" : "bg-surface-sunk")} style={{ height: `${x.tokens ? Math.max(6, (x.tokens / maxDay) * 100) : 4}%` }} />
                </div>
              ))}
            </div>
            <div className="mt-1 flex justify-between text-[11px] text-ink-faint">
              <span>{`${d.consumo.dias[0].dia.slice(8)}/${d.consumo.dias[0].dia.slice(5, 7)}`}</span>
              <span>{tr("hoy")}</span>
            </div>
          </div>
        </section>

        {/* Últimas sesiones y chats */}
        <section className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className={cn(card)}>
            <div className="border-b border-line px-4 py-3">
              <CardTitle icon={<KanbanSquare size={16} aria-hidden />} title={tr("Últimas sesiones")} href="/sessions" link={tr("Ver todas")} />
            </div>
            {!d.recientes.length ? <p className="p-4 text-ui text-ink-muted">{tr("Todavía no hay sesiones.")}</p> : null}
            <ul>
              {d.recientes.map((r) => (
                <li key={r.id} className="border-b border-line last:border-b-0">
                  <Link href={`/sessions/${r.id}`} className="flex flex-wrap items-center gap-3 px-4 py-2.5 hover:bg-surface-hover">
                    <RunStatusBadge status={r.status} />
                    <span className="min-w-0 flex-1 truncate text-ui text-ink">{r.order || r.id}</span>
                    <span className="text-meta tabular-nums text-ink-muted">
                      {r.tasksDone}/{r.tasksTotal} {tr("tareas")}
                    </span>
                    <span className="w-28 text-right text-meta text-ink-faint">{formatDistanceToNow(new Date(r.createdAt), { addSuffix: true, locale: dateLocale() })}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div className={cn(card)}>
            <div className="border-b border-line px-4 py-3">
              <CardTitle icon={<MessagesSquare size={16} aria-hidden />} title={tr("Chats")} href="/chat" link={tr("Abrir")} />
            </div>
            {!d.chats.length ? <p className="p-4 text-ui text-ink-muted">{tr("Sin conversaciones todavía.")}</p> : null}
            <ul>
              {d.chats.map((c) => (
                <li key={c.id} className="border-b border-line last:border-b-0">
                  <Link href="/chat" className="flex items-center gap-2 px-4 py-2.5 hover:bg-surface-hover">
                    <ToolIcon tool={c.tool as Tool} size={16} />
                    <span className="min-w-0 flex-1 truncate text-ui text-ink">{c.title || tr("Conversación")}</span>
                    <span className="text-[11px] text-ink-faint">{formatDistanceToNow(new Date(c.updatedAt), { locale: dateLocale() })}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>
    </div>
  );
}

function Kpi({ icon, label, value, hint, href, tone }: { icon: React.ReactNode; label: string; value: string; hint: string; href?: string; tone?: "warn" | "ok" }) {
  const body = (
    <div className={cn(card, "flex h-full flex-col gap-1 p-4", tone === "warn" && "border-warn/60", href && "hover:border-line-strong")}>
      <span className={cn("flex items-center gap-1.5 text-meta", tone === "warn" ? "text-warn" : "text-ink-muted")}>
        {icon} {label}
      </span>
      <span className={cn("text-[24px] font-semibold leading-8 tabular-nums", tone === "warn" ? "text-warn" : "text-ink")}>{value}</span>
      <span className="text-meta text-ink-faint">{hint}</span>
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

function CardTitle({ icon, title, href, link }: { icon: React.ReactNode; title: string; href?: string; link?: string }) {
  return (
    <div className="mb-3 flex items-center gap-2">
      <span className="text-ink-muted">{icon}</span>
      <h2 className="flex-1 text-[15px] font-semibold text-ink">{title}</h2>
      {href && link ? (
        <Link href={href} className="inline-flex items-center gap-1 text-meta text-accent hover:underline">
          {link} <ArrowRight size={12} aria-hidden />
        </Link>
      ) : null}
    </div>
  );
}

/** La sesión que está trabajando (o esperando aprobación): avance por etapa y quién trabaja ahora. */
function ActiveRun({ run }: { run: RunSummary }) {
  const { state, events } = useRunStream(run.id);
  const roles = useRoles(state, events);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const snap = state?.teamSnapshot;
  const working = roles.filter((r) => r.status === "working");
  // Tiempo trabajando de verdad: sin las pausas (detenida, bloqueada, esperando aprobación)
  const elapsed = workingMs(events, { live: state?.status === "running", now });

  return (
    <Link href={`/sessions/${run.id}`} className={cn(card, "flex flex-col gap-3 border-accent/60 p-4 hover:border-accent")}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-[15px] font-semibold text-ink">{tr("Sesión en curso")}</h2>
        <RunStatusBadge status={run.status} />
        <span className="ml-auto text-meta tabular-nums text-ink-muted">
          {formatDuration(elapsed)}
        </span>
      </div>
      <p className="line-clamp-2 text-ui text-ink-muted">{run.order || run.id}</p>
      {snap ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {STAGES.map((s) => {
            const ids = ((snap as unknown as Record<string, string[] | undefined>)[s.key] ?? []) as string[];
            if (!ids.length) return null;
            const list = roles.filter((r) => ids.includes(r.id));
            const done = list.filter((r) => r.status === "done").length;
            const active = list.some((r) => r.status === "working");
            return (
              <div key={s.key} className="flex flex-col gap-1">
                <div className="h-1.5 overflow-hidden rounded-full bg-surface-sunk">
                  <div className={cn("h-full rounded-full", done === list.length ? "bg-ok" : "bg-accent", active && "animate-pulse")} style={{ width: `${list.length ? Math.max(active ? 15 : 0, (done / list.length) * 100) : 0}%` }} />
                </div>
                <span className="text-meta text-ink-muted">
                  {s.label} <span className="tabular-nums text-ink-faint">{done}/{list.length}</span>
                </span>
              </div>
            );
          })}
        </div>
      ) : null}
      <div className="flex flex-col gap-1.5">
        {working.length ? (
          working.map((r) => (
            <div key={r.id} className="flex items-center gap-2 rounded bg-accent-tint/30 px-3 py-2 text-ui">
              <ToolIcon tool={(r.working[0]?.tool ?? r.tool) as Tool} size={16} />
              <span className="font-medium text-ink">{r.id}</span>
              <span className="text-ink-faint">· {TOOL_LABEL[(r.working[0]?.tool ?? r.tool) as Tool] ?? r.tool}</span>
              {r.working[0]?.task ? <span className="text-ink-muted">· {r.working[0].task}</span> : null}
              {r.working[0]?.last ? <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-ink-faint">{r.working[0].last}</span> : null}
            </div>
          ))
        ) : run.status === "waiting_approval" ? (
          <p className="flex items-center gap-2 text-ui text-warn">
            <PauseCircle size={15} aria-hidden /> {tr("Espera tu aprobación para seguir.")}
          </p>
        ) : (
          <p className="text-meta text-ink-faint">{tr("Preparando el próximo paso…")}</p>
        )}
      </div>
    </Link>
  );
}

function NoActiveRun({ last, canStart }: { last: RunSummary | null; canStart: boolean }) {
  return (
    <div className={cn(card, "flex flex-col justify-center gap-3 p-6")}>
      <h2 className="text-[15px] font-semibold text-ink">{tr("Ninguna sesión trabajando")}</h2>
      <p className="text-ui text-ink-muted">
        {last ? (
          <>
            {tr("La última fue")} <Link href={`/sessions/${last.id}`} className="text-accent hover:underline">{last.order ? `«${last.order.slice(0, 80)}${last.order.length > 80 ? "…" : ""}»` : last.id}</Link>,{" "}
            {formatDistanceToNow(new Date(last.updatedAt), { addSuffix: true, locale: dateLocale() })}.
          </>
        ) : (
          tr("Todavía no le diste ninguna orden al equipo.")
        )}
      </p>
      {canStart ? null : (
        <Link href="/teams/build" className={cn(buttonVariants({ variant: "secondary" }), "self-start")}>
          <Users aria-hidden /> {tr("Armar el equipo")}
        </Link>
      )}
    </div>
  );
}
