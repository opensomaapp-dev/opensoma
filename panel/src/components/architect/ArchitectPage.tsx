"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronRight,
  CornerDownLeft,
  FileCode2,
  FolderOpen,
  Loader2,
  MessageCircleQuestion,
  MessageSquare,
  Package,
  PauseCircle,
  RotateCcw,
  ScrollText,
  Sparkles,
  Users,
  Wand2,
  Workflow,
  Bot,
} from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ToolBadge, TOOL_LABEL } from "@/components/runs/run-parts";
import {
  type ProposalDetail,
  type ProposalRole,
  type ProposalTeam,
  type ProposalStatus,
  answerQuestions,
  getProposal,
  installProposal,
  listProposals,
  requestChanges,
  retryProposal,
  saveAsPack,
  startProposal,
} from "@/lib/api/architect";
import { Markdown } from "@/components/ui/markdown";
import { AccessPanel } from "@/components/architect/AccessPanel";
import { ManualDoc } from "@/components/teams/ManualView";
import { AttachButton, AttachDropZone, AttachmentTray, MessageAttachments, useAttachments } from "@/components/compose/attachments";
import { VoiceButton } from "@/components/compose/VoiceButton";
import { ModelPicker } from "@/components/team/ModelPicker";
import { ToolSelect } from "@/components/runs/ToolSelect";
import { listAgentChats } from "@/lib/api/agent-chats";
import type { ToolId } from "@/types/team";
import { getPreferences } from "@/lib/api/preferences";
import { cn } from "@/lib/utils";
import type { Tool } from "@/types/run";
import { Loading } from "@/components/feedback/Loading";
import { tr, intlLocale } from "@/i18n/text";

const STATUS: Record<ProposalStatus, { label: string; cls: string }> = {
  pendiente: { label: tr("Por empezar"), cls: "border-line-strong text-ink-muted" },
  preguntas: { label: tr("Te hizo preguntas"), cls: "border-warn bg-warn-tint text-warn" },
  trabajando: { label: tr("Diseñando"), cls: "border-accent text-accent-text" },
  lista: { label: tr("Lista para revisar"), cls: "border-ok text-ok" },
  fallo: { label: tr("No pudo terminar"), cls: "border-danger text-danger" },
  instalada: { label: tr("Instalada"), cls: "border-ok bg-ok-tint text-ok" },
};

export function ArchitectPage() {
  const id = useSearchParams().get("id");
  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-[1400px] flex-col gap-5 p-4 sm:p-6">{id ? <ProposalView id={id} /> : <NewProposal />}</div>
    </div>
  );
}

// ─── Pedido ─────────────────────────────────────────────────────────────────

/** Lo que entrega el arquitecto (para que la persona sepa qué va a revisar). */
const DELIVERS: { icon: typeof Users; text: string }[] = [
  { icon: Users, text: tr("Los roles del equipo y qué hace cada uno") },
  { icon: Workflow, text: tr("El orden de trabajo y dónde aprobás vos") },
  { icon: Bot, text: tr("La herramienta de IA de cada rol, con su respaldo") },
  { icon: BookOpen, text: tr("Skills y reglas nuevas con el conocimiento del proceso") },
  { icon: ScrollText, text: tr("Una explicación de la propuesta, en tus palabras") },
];

function NewProposal() {
  const router = useRouter();
  const [company, setCompany] = useState("");
  const [process, setProcess] = useState("");
  const [context, setContext] = useState("");
  const [tool, setTool] = useState("");
  const [model, setModel] = useState("");
  const att = useAttachments();
  const tools = useQuery({ queryKey: ["agent-chats"], queryFn: listAgentChats, staleTime: 60_000 });
  const ready = (tools.data?.tools ?? []).filter((t) => t.ready);
  const prefs = useQuery({ queryKey: ["preferencias"], queryFn: getPreferences, staleTime: 30_000 });
  const defaultName = ready.find((t) => t.id === prefs.data?.defaultTool)?.name;
  const list = useQuery({ queryKey: ["proposals"], queryFn: listProposals });
  const start = useMutation({
    mutationFn: () =>
      startProposal({
        company,
        process,
        context: context || undefined,
        tool: tool || null,
        model: tool && model ? model : null,
        adjuntos: att.ids,
      }),
    onSuccess: ({ id }) => router.push(`/teams/architect?id=${encodeURIComponent(id)}`),
    onError: (err) => toast.error(err instanceof Error ? err.message : String(err)),
  });
  const companyOk = company.trim().length >= 10;
  const processOk = process.trim().length >= 10;
  const missing = !companyOk ? tr("Contá qué hace tu empresa") : !processOk ? tr("Contá el proceso a automatizar") : att.uploading ? tr("Esperá a que suban los archivos") : att.failed ? tr("Quitá el archivo que no se pudo subir") : null;
  const previous = list.data?.items ?? [];

  return (
    <>
      <header className="flex flex-wrap items-end gap-4">
        <div className="min-w-0 flex-1">
          <Link href="/teams" className="inline-flex w-fit items-center gap-1 text-meta text-ink-muted hover:text-ink">
            <ArrowLeft size={13} aria-hidden /> {tr("Equipos")}
          </Link>
          <div className="mt-2 flex items-center gap-3">
            <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg border border-line bg-panel text-accent">
              <Sparkles size={22} aria-hidden />
            </span>
            <div>
              <h1 className="text-[24px] font-semibold leading-8 text-ink">{tr("Armar un equipo con IA")}</h1>
              <p className="text-ui text-ink-muted">{tr("Contale tu negocio y tu proceso: el arquitecto diseña el equipo de agentes completo, vos lo revisás y lo instalás.")}</p>
            </div>
          </div>
        </div>
        {previous.length ? (
          <a href="#anteriores" className="inline-flex items-center gap-1 text-meta text-accent hover:underline">
            {previous.length === 1 ? tr("1 propuesta anterior") : tr("{length} propuestas anteriores", { length: previous.length })} <ArrowRight size={12} aria-hidden />
          </a>
        ) : null}
      </header>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        {/* El pedido, en tres pasos */}
        <section className="rounded-container border border-line bg-panel">
          <Step n={1} done={companyOk} title={tr("Tu empresa")} hint={tr("Rubro, tamaño y para quién trabajan.")}>
            <VoiceArea value={company} onChange={setCompany} rows={3} placeholder={tr("Ej.: Estudio contable con 10 personas; llevamos la contabilidad de 80 pymes.")} />
          </Step>
          <Step
            n={2}
            done={processOk}
            title={tr("El proceso a automatizar")}
            hint={tr("De punta a punta: qué entra, qué pasos se hacen hoy, quién revisa y qué sale al final. Si ya está escrito en Notion, Jira, un Drive…, pegá el link: el arquitecto lo lee entero.")}
          >
            <VoiceArea
              value={process}
              onChange={setProcess}
              rows={7}
              placeholder={tr("Ej.: Cada mes recibimos los comprobantes del cliente, los clasificamos, armamos el borrador de IVA, lo revisa un contador y se lo mandamos al cliente para que lo apruebe.")}
            />
          </Step>
          <Step n={3} done={Boolean(context.trim() || att.ids.length)} optional title={tr("Contexto y material")} hint={tr("Formatos, normas, herramientas que usan, lo que no puede fallar. Y archivos de ejemplo: un modelo de lo que entregan, planillas, capturas.")}>
            <VoiceArea value={context} onChange={setContext} rows={3} placeholder={tr("Ej.: Usamos la plantilla de IVA de AFIP; el contador aprueba siempre antes de enviar; nada sale sin su firma.")} />
            <AttachDropZone state={att} className="mt-2 flex flex-wrap items-center gap-2 rounded border border-dashed border-line px-3 py-2">
              <AttachButton state={att} />
              <span className="text-meta text-ink-faint">{tr("Adjuntá, arrastrá o pegá archivos: el arquitecto los lee para diseñar mejor.")}</span>
              <div className="w-full empty:hidden">
                <AttachmentTray state={att} />
              </div>
            </AttachDropZone>
          </Step>
        </section>

        {/* Configuración y acción */}
        <aside className="flex flex-col gap-4 lg:sticky lg:top-4">
          <section className="rounded-container border border-line bg-panel p-4">
            <h2 className="flex items-center gap-1.5 text-[15px] font-semibold text-ink">
              <Bot size={16} className="text-accent" aria-hidden /> {tr("El arquitecto")}
            </h2>
            <div className="mt-3 flex flex-col gap-1 text-meta text-ink-muted">
              {tr("Herramienta")}
              <ToolSelect
                value={tool}
                onChange={(v) => (setTool(v), setModel(""))}
                tools={ready}
                autoLabel={defaultName ? tr("Tu agente por defecto ({defaultName}{v2})", { defaultName, v2: prefs.data?.defaultModel ? ` · ${prefs.data.defaultModel}` : "" }) : tr("Automática (la primera con sesión)")}
                autoTool={defaultName ? prefs.data?.defaultTool : null}
                ariaLabel={tr("Herramienta del arquitecto")}
              />
            </div>
            {tool ? (
              <label className="mt-3 flex flex-col gap-1 text-meta text-ink-muted">
                {tr("Modelo")}
                <ModelPicker tool={tool as ToolId} value={model} onChange={setModel} size="md" />
              </label>
            ) : null}
            <p className="mt-2 text-[11px] leading-4 text-ink-faint">{tr("Para diseñar un equipo conviene un modelo fuerte.")}</p>
          </section>

          <section className="rounded-container border border-line bg-panel p-4">
            <h2 className="text-[15px] font-semibold text-ink">{tr("Vas a recibir")}</h2>
            <ul className="mt-3 flex flex-col gap-2.5">
              {DELIVERS.map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-start gap-2.5 text-ui text-ink-muted">
                  <Icon size={15} className="mt-0.5 shrink-0 text-ink-faint" aria-hidden />
                  {text}
                </li>
              ))}
            </ul>
            <p className="mt-3 border-t border-line pt-3 text-meta text-ink-faint">
              {tr("Antes de instalarlo lo revisás y le pedís cambios. Se suma como un equipo más: los que ya tenés siguen igual.")}
            </p>
          </section>

          <div className="flex flex-col gap-2">
            <Button size="lg" className="w-full" onClick={() => start.mutateAsync().catch(() => {})} disabled={Boolean(missing) || start.isPending}>
              {start.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Wand2 aria-hidden />} {tr("Diseñar el equipo")}
            </Button>
            <p className="text-center text-meta text-ink-faint">{missing ?? tr("Tarda de 2 a 6 minutos y sigue aunque cierres opensoma.")}</p>
          </div>
        </aside>
      </div>

      {previous.length ? (
        <section id="anteriores" className="overflow-hidden rounded-container border border-line bg-panel">
          <h2 className="border-b border-line px-4 py-3 text-[15px] font-semibold text-ink">{tr("Propuestas anteriores")}</h2>
          <div className="hidden grid-cols-[150px_minmax(0,1fr)_140px_120px_16px] gap-3 border-b border-line px-4 py-2 text-[11px] font-medium uppercase tracking-wide text-ink-faint md:grid">
            <span>{tr("Estado")}</span>
            <span>{tr("Empresa")}</span>
            <span>{tr("Herramienta")}</span>
            <span className="text-right">{tr("Fecha")}</span>
            <span />
          </div>
          <ul className="divide-y divide-line">
            {previous.map((p) => (
              <li key={p.id}>
                <Link
                  href={`/teams/architect?id=${encodeURIComponent(p.id)}`}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 hover:bg-surface-hover md:grid-cols-[150px_minmax(0,1fr)_140px_120px_16px]"
                >
                  <span className="hidden md:block">
                    <StatusPill status={p.status} />
                  </span>
                  <span className="min-w-0 truncate text-ui text-ink">{p.company}</span>
                  <span className="hidden md:block">{p.tool ? <ToolBadge tool={p.tool as Tool} /> : <span className="text-meta text-ink-faint">—</span>}</span>
                  <span className="hidden text-right text-meta text-ink-faint md:block">{new Date(p.createdAt).toLocaleDateString(intlLocale(), { day: "2-digit", month: "short" })}</span>
                  <ChevronRight size={14} className="text-ink-faint" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

/** Un paso del pedido: número (o tilde cuando está completo), título, ayuda y el campo. */
function Step({ n, done, optional, title, hint, children }: { n: number; done: boolean; optional?: boolean; title: string; hint: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-4 border-b border-line p-5 last:border-b-0">
      <span
        className={cn(
          "mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-full border text-meta font-semibold",
          done ? "border-ok bg-ok/15 text-ok" : "border-line-strong text-ink-muted",
        )}
        aria-hidden
      >
        {done ? <Check size={14} /> : n}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex items-baseline gap-2">
          <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
          {optional ? <span className="text-meta text-ink-faint">{tr("opcional")}</span> : null}
        </div>
        <p className="text-meta text-ink-faint">{hint}</p>
        <div className="mt-1">{children}</div>
      </div>
    </div>
  );
}

function StatusPill({ status }: { status: ProposalStatus }) {
  const s = STATUS[status] ?? STATUS.pendiente;
  return <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium", s.cls)}>{s.label}</span>;
}

// ─── Propuesta ──────────────────────────────────────────────────────────────

function ProposalView({ id }: { id: string }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["proposal", id],
    queryFn: () => getProposal(id),
    refetchInterval: (query) => {
      const s = query.state.data?.state.status;
      return s === "trabajando" || s === "pendiente" ? 2000 : false;
    },
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["proposal", id] });
  const d = q.data;

  return (
    <>
      <header className="flex flex-col gap-3 border-b border-line pb-4">
        <Link href="/teams/architect" className="inline-flex w-fit items-center gap-1 text-meta text-ink-muted hover:text-ink">
          <ArrowLeft size={14} aria-hidden /> {tr("Armar el equipo con IA")}
        </Link>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="grid size-9 place-items-center rounded-lg bg-accent-tint text-accent" aria-hidden>
            <Sparkles size={18} />
          </span>
          <h1 className="text-[22px] font-semibold tracking-tight text-ink">
            {(d?.teams?.length ?? 0) > 1 ? tr("{length} equipos", { length: d!.teams!.length }) : d?.team?.name ? d.team.name : tr("Propuesta de equipo")}
          </h1>
          {d ? <StatusPill status={d.stale ? "fallo" : d.state.status} /> : null}
        </div>
        {d ? (
          <div className="flex flex-col gap-1">
            <p className="max-w-4xl text-ui text-ink-muted">{d.state.input.company}</p>
            {/* Quién la diseñó y cuándo, en una línea discreta */}
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-meta text-ink-faint">
              <span>{tr("Propuesta")} {id}</span>
              {d.state.tool ? (
                <>
                  <span aria-hidden>·</span>
                  <span className="inline-flex items-center gap-1">
                    {tr("diseñada con")} <ToolBadge tool={d.state.tool as Tool} />
                  </span>
                </>
              ) : null}
              {d.state.input.model ? <span className="font-mono">{d.state.input.model}</span> : null}
              <span aria-hidden>·</span>
              <span>{new Date(d.state.updatedAt).toLocaleString(intlLocale(), { dateStyle: "medium", timeStyle: "short", hourCycle: "h23" })}</span>
            </p>
          </div>
        ) : null}
      </header>

      {q.isLoading ? <Loading className="" label={tr("Cargando…")} /> : null}
      {q.error ? <p className="text-ui text-danger">{q.error instanceof Error ? q.error.message : String(q.error)}</p> : null}
      {d ? <ProposalBody id={id} d={d} onChange={refresh} /> : null}
    </>
  );
}

type ProposalTab = "equipo" | "propuesta" | "manual" | "conocimiento" | "pedidos";

function ProposalBody({ id, d, onChange }: { id: string; d: ProposalDetail; onChange: () => void }) {
  const s = d.state.status;
  const working = (s === "trabajando" || s === "pendiente") && !d.stale;
  const [tab, setTab] = useState<ProposalTab>("equipo");
  const retry = useMutation({
    mutationFn: () => retryProposal(id),
    onSuccess: () => (toast.success(tr("El arquitecto vuelve a trabajar")), onChange()),
    onError: (err) => toast.error(err instanceof Error ? err.message : String(err)),
  });
  const ready = (s === "lista" || s === "instalada") && d.team;
  const teams = (d.teams?.length ? d.teams.map((t) => t.team) : [d.team]).filter((t): t is ProposalTeam => Boolean(t));
  const knowledge = d.skills.length + d.rules.length;
  const tabs: { key: ProposalTab; label: string; count?: number }[] = [
    { key: "equipo", label: teams.length > 1 ? tr("Los equipos") : tr("El equipo") },
    { key: "propuesta", label: tr("La propuesta") },
    ...(d.manual ? [{ key: "manual" as const, label: tr("Manual de uso") }] : []),
    { key: "conocimiento", label: tr("Skills y reglas"), count: knowledge },
    { key: "pedidos", label: tr("Lo que pediste"), count: d.state.history.length },
  ];

  return (
    <>
      {working ? <WorkingPanel d={d} /> : null}

      {s === "preguntas" ? d.state.access?.length ? <AccessPanel id={id} d={d} onChange={onChange} /> : <QuestionsPanel id={id} d={d} onChange={onChange} /> : null}

      {d.stale || s === "fallo" ? (
        <section className="rounded-container border border-danger bg-danger-tint p-4" role="alert">
          <p className="font-medium text-danger">{d.stale ? tr("El arquitecto se cortó antes de terminar.") : (d.state.error ?? tr("No pudo terminar."))}</p>
          {d.state.problems.length ? (
            <ul className="mt-2 list-disc pl-5 text-meta text-ink">
              {d.state.problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          ) : null}
          <Button className="mt-3" variant="secondary" size="sm" onClick={() => retry.mutateAsync().catch(() => {})} disabled={retry.isPending}>
            <RotateCcw aria-hidden /> {tr("Reintentar")}
          </Button>
        </section>
      ) : null}

      {ready ? (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="flex min-w-0 flex-col gap-4">
            <Summary d={d} teams={teams} />
            {/* Las pestañas: una sola cosa a la vez, en vez de una página larguísima */}
            <div role="tablist" aria-label={tr("Partes de la propuesta")} className="flex flex-wrap gap-1 border-b border-line">
              {tabs.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.key}
                  onClick={() => setTab(t.key)}
                  className={cn(
                    "-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-ui font-medium transition-colors",
                    tab === t.key ? "border-accent text-ink" : "border-transparent text-ink-muted hover:text-ink",
                  )}
                >
                  {t.label}
                  {t.count ? <span className="rounded-full bg-neutral-tint px-1.5 text-[11px] text-ink-muted">{t.count}</span> : null}
                </button>
              ))}
            </div>
            <div role="tabpanel">
              {tab === "equipo" ? (
                <div className="flex flex-col gap-4">
                  {teams.map((team, i) => (
                    <TeamView key={team.name ?? i} team={team} titled={teams.length > 1} />
                  ))}
                </div>
              ) : tab === "propuesta" ? (
                <section className="rounded-container border border-line bg-panel px-6 py-5">
                  <Markdown text={d.proposal ?? tr("El arquitecto no dejó la explicación.")} />
                </section>
              ) : tab === "manual" && d.manual ? (
                <ManualDoc text={d.manual} fileName={`manual-${teams[0]?.name ?? "equipo"}.md`} />
              ) : tab === "conocimiento" ? (
                <SkillsView d={d} />
              ) : (
                <HistoryView d={d} />
              )}
            </div>
          </div>

          {/* Las acciones, siempre a mano */}
          <aside className="flex flex-col gap-3 xl:sticky xl:top-4">
            <InstallPanel id={id} d={d} onChange={onChange} />
            {d.state.warnings.length ? (
              <section className="rounded-container border border-warn bg-warn-tint p-3 text-meta text-ink">
                <p className="flex items-center gap-1.5 font-semibold text-warn">
                  <AlertTriangle size={14} aria-hidden /> {tr("Antes de usarlo")}
                </p>
                <ul className="mt-1.5 flex list-disc flex-col gap-1 pl-5">
                  {d.state.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </section>
            ) : null}
            {s !== "instalada" ? <ChangeRequest id={id} onChange={onChange} /> : null}
            <SaveAsPack id={id} d={d} onChange={onChange} />
          </aside>
        </div>
      ) : (
        <HistoryView d={d} />
      )}
    </>
  );
}

/** Los números de la propuesta, de un vistazo. */
function Summary({ d, teams }: { d: ProposalDetail; teams: ProposalTeam[] }) {
  const roles = teams.flatMap((t) => Object.values(t.roles ?? {}));
  const agents = roles.reduce((n, r) => n + Math.max(1, r.replicas ?? 1), 0);
  const gates = teams.reduce((n, t) => n + (t.gates?.length ?? 0), 0);
  const verify = teams.map((t) => (typeof t.verify === "string" ? t.verify : t.verify?.command)).find(Boolean);
  const stats: { label: string; value: React.ReactNode; hint?: string }[] = [
    { label: teams.length > 1 ? tr("Equipos") : tr("Roles"), value: teams.length > 1 ? teams.length : roles.length, hint: teams.length > 1 ? tr("{length} roles", { length: roles.length }) : undefined },
    { label: tr("Agentes"), value: agents, hint: agents > roles.length ? tr("con los que trabajan a la vez") : undefined },
    { label: tr("Skills nuevas"), value: d.skills.length },
    { label: tr("Reglas nuevas"), value: d.rules.length },
    { label: tr("Aprobaciones"), value: gates, hint: gates ? tr("te frena para que apruebes") : tr("no te pide aprobar") },
  ];
  return (
    <section className="grid grid-cols-2 gap-px overflow-hidden rounded-container border border-line bg-line sm:grid-cols-3 lg:grid-cols-6">
      {stats.map((s) => (
        <div key={s.label} className="flex flex-col gap-0.5 bg-panel px-4 py-3">
          <span className="text-meta text-ink-muted">{s.label}</span>
          <span className="text-[22px] font-semibold leading-7 text-ink">{s.value}</span>
          {s.hint ? <span className="text-[11px] text-ink-faint">{s.hint}</span> : null}
        </div>
      ))}
      <div className="col-span-2 flex flex-col gap-0.5 bg-panel px-4 py-3 sm:col-span-1">
        <span className="text-meta text-ink-muted">{tr("Verificación")}</span>
        {verify ? (
          <code className="mt-1 break-all font-mono text-[12px] text-ink" title={tr("Se corre después de cada tarea y antes de la entrega")}>
            {verify}
          </code>
        ) : (
          <span className="mt-1 text-ui text-ink-faint">{tr("sin comando")}</span>
        )}
      </div>
    </section>
  );
}

function WorkingPanel({ d }: { d: ProposalDetail }) {
  const items = d.activity.filter((a) => a.type !== "actividad" || a.kind === "tool").slice(-14).reverse();
  return (
    <section className="rounded-container border border-accent bg-panel p-4">
      <p className="flex items-center gap-2 text-[15px] font-medium text-ink">
        <Loader2 size={16} className="animate-spin text-accent" aria-hidden />
        {tr("El arquitecto está diseñando tu equipo")}{d.state.tool ? ` (${TOOL_LABEL[d.state.tool as Tool] ?? d.state.tool})` : ""}…
      </p>
      <p className="mt-1 text-meta text-ink-muted">{tr("Suele tardar de 2 a 6 minutos. Podés salir de esta pantalla: sigue trabajando aunque cierres opensoma.")}</p>
      {items.length ? (
        <ol className="mt-3 flex flex-col gap-1 border-t border-line pt-2">
          {items.map((a, i) => (
            <li key={`${a.at}-${i}`} className={cn("flex gap-2 text-meta", a.type === "actividad" ? "text-ink-muted" : "font-medium text-ink")}>
              <span className="shrink-0 font-mono text-[11px] text-ink-faint">{new Date(a.at).toLocaleTimeString(intlLocale(), { hourCycle: "h23", hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>
              <span className={cn("min-w-0 break-words", a.type === "actividad" && "font-mono text-[12px]")}>{a.text}</span>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}

/**
 * **Las preguntas del arquitecto**, antes de armar el equipo: lo que le falta saber y cambia el diseño. Cada una se
 * contesta con un toque (sus opciones) o escribiendo otra cosa; viene marcado lo que el arquitecto supondría. Se
 * pueden dejar sin contestar: «Seguí con lo que supongas» arma el equipo igual.
 */
function QuestionsPanel({ id, d, onChange }: { id: string; d: ProposalDetail; onChange: () => void }) {
  const questions = d.state.questions ?? [];
  // Arranca con lo que el arquitecto supondría (si es una de las opciones): confirmar es un toque
  const [answers, setAnswers] = useState<Record<string, string>>(() => Object.fromEntries(questions.filter((q) => q.options.includes(q.suggested)).map((q) => [q.id, q.suggested])));
  const [other, setOther] = useState<Record<string, boolean>>({});
  const send = useMutation({
    mutationFn: (skip: boolean) => answerQuestions(id, skip ? {} : answers),
    onSuccess: (_r, skip) => (toast.success(skip ? tr("El arquitecto sigue con lo que suponga") : tr("Respuestas enviadas: el arquitecto arma el equipo")), onChange()),
    onError: (err) => toast.error(err instanceof Error ? err.message : String(err)),
  });
  const set = (q: string, v: string) => setAnswers((a) => ({ ...a, [q]: v }));
  const given = questions.filter((q) => (answers[q.id] ?? "").trim()).length;
  return (
    <section className="rounded-container border border-accent bg-panel">
      <div className="flex items-start gap-3 border-b border-line px-5 py-4">
        <MessageCircleQuestion size={20} className="mt-0.5 shrink-0 text-accent" aria-hidden />
        <div className="min-w-0">
          <h2 className="text-[16px] font-semibold text-ink">{questions.length === 1 ? tr("Antes de armar el equipo, una pregunta") : tr("Antes de armar el equipo, {n} preguntas", { n: questions.length })}</h2>
          <p className="mt-0.5 text-ui text-ink-muted">{tr("Con esto el equipo sale mejor a la primera. Tocá una opción o escribí la tuya; lo que no contestes, el arquitecto lo supone y te lo deja anotado.")}</p>
        </div>
      </div>
      <ol className="flex flex-col divide-y divide-line">
        {questions.map((q, n) => {
          const value = answers[q.id] ?? "";
          const custom = other[q.id] || (Boolean(value) && !q.options.includes(value));
          return (
            <li key={q.id} className="flex flex-col gap-2.5 px-5 py-4">
              <p className="flex gap-2 text-ui font-medium text-ink">
                <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-full border border-line-strong text-[11px] tabular-nums text-ink-muted">{n + 1}</span>
                {q.text}
              </p>
              <div className="flex flex-wrap gap-2 pl-7" role="radiogroup" aria-label={q.text}>
                {q.options.map((o) => {
                  const on = !custom && value === o;
                  return (
                    <button
                      key={o}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => {
                        setOther((x) => ({ ...x, [q.id]: false }));
                        set(q.id, on ? "" : o);
                      }}
                      className={cn("rounded border px-3 py-1.5 text-left text-ui transition-colors", on ? "border-accent bg-accent-tint text-ink" : "border-line-strong bg-surface text-ink hover:bg-surface-hover")}
                    >
                      {o}
                      {o === q.suggested ? <span className="ml-1.5 text-[11px] text-ink-faint">{tr("(lo que supondría)")}</span> : null}
                    </button>
                  );
                })}
                <button
                  type="button"
                  role="radio"
                  aria-checked={custom}
                  onClick={() => {
                    setOther((x) => ({ ...x, [q.id]: !custom }));
                    set(q.id, "");
                  }}
                  className={cn("rounded border px-3 py-1.5 text-ui transition-colors", custom ? "border-accent bg-accent-tint text-ink" : "border-dashed border-line-strong text-ink-muted hover:bg-surface-hover")}
                >
                  {tr("Otra cosa…")}
                </button>
              </div>
              {custom ? (
                <div className="pl-7">
                  <VoiceArea value={value} onChange={(v) => set(q.id, v)} rows={2} placeholder={tr("Contalo con tus palabras")} />
                </div>
              ) : null}
              {!q.options.includes(q.suggested) && q.suggested ? <p className="pl-7 text-meta text-ink-faint">{tr("Si no contestás, supone: {x}", { x: q.suggested })}</p> : null}
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-3">
        <span className="mr-auto text-meta text-ink-faint">{tr("{given} de {n} contestadas", { given, n: questions.length })}</span>
        <Button variant="ghost" onClick={() => send.mutateAsync(true).catch(() => {})} disabled={send.isPending} title={tr("Arma el equipo sin esperar tus respuestas; lo que suponga te lo deja anotado para que lo corrijas")}>
          {tr("Seguí con lo que supongas")}
        </Button>
        <Button variant="primary" onClick={() => send.mutateAsync(false).catch(() => {})} disabled={send.isPending || !given}>
          <Wand2 aria-hidden /> {send.isPending ? tr("Enviando…") : tr("Enviar y armar el equipo")}
        </Button>
      </div>
    </section>
  );
}

/** Instalar (o, si ya está instalada, ir a usarla). */
function InstallPanel({ id, d, onChange }: { id: string; d: ProposalDetail; onChange: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const [asDefault, setAsDefault] = useState(false);
  const installed = d.state.status === "instalada";
  const install = useMutation({
    mutationFn: () => installProposal(id, asDefault),
    onSuccess: (r) => {
      setConfirm(false);
      toast.success(tr("Equipo {team} instalado{v2} con su pack {pack}: lo ves y lo editás en Equipos", { team: r.team, v2: r.isDefault ? " (por defecto)" : "", pack: r.pack }));
      if (r.conflicts.length) toast.warning(tr("{length} archivo(s) no se pisaron porque los editaste a mano", { length: r.conflicts.length }));
      onChange();
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : String(err)),
  });

  if (installed) {
    return (
      <section className="flex flex-col gap-3 rounded-container border border-ok bg-panel p-4">
        <p className="flex items-start gap-2 text-ui text-ink">
          <Check size={18} className="mt-0.5 shrink-0 text-ok" aria-hidden />
          <span>
            {tr("Instalado en el proyecto")}{d.state.installedAs ? " " + tr("como {installedAs}", { installedAs: d.state.installedAs }) : ""}{tr(". Al dar una orden elegís con qué equipo trabajar.")}
          </span>
        </p>
        <Link href="/sessions" className={cn(buttonVariants({ size: "sm" }), "w-full")}>
          {tr("Dar la primera orden")} <ArrowRight aria-hidden />
        </Link>
        <div className="grid grid-cols-2 gap-2">
          {d.state.pack?.installed ? (
            <Link href="/teams" className={buttonVariants({ variant: "secondary", size: "sm" })}>
              <Package aria-hidden /> {tr("Ver el equipo")}
            </Link>
          ) : (
            // Instalada antes de que se instalaran como pack: se pasa a pack para verla y editarla en Packs
            <Button size="sm" variant="secondary" onClick={() => install.mutate()} disabled={install.isPending} title={tr("Para ver y editar sus agentes, skills y reglas en Equipos")}>
              {install.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Package aria-hidden />} {tr("Pasar a pack")}
            </Button>
          )}
          <Link href="/teams/build" className={buttonVariants({ variant: "secondary", size: "sm" })}>
            {tr("Abrir en el editor")}
          </Link>
        </div>
      </section>
    );
  }
  return (
    <section className="flex flex-col gap-2 rounded-container border border-accent bg-panel p-4">
      <h2 className="text-ui font-semibold text-ink">{tr("¿Te sirve así?")}</h2>
      <p className="text-meta text-ink-muted">
        {d.hasCurrentTeam
          ? tr("Se suma como un equipo más: los que ya tenés siguen instalados. Queda también como un pack del proyecto.")
          : tr("Se instala como el equipo del proyecto y queda también como un pack, para verlo y editarlo en Equipos.")}
      </p>
      {confirm && d.hasCurrentTeam ? (
        <label className="flex items-center gap-1.5 text-meta text-ink">
          <input type="checkbox" checked={asDefault} onChange={(e) => setAsDefault(e.target.checked)} /> {tr("Usarlo por defecto")}
        </label>
      ) : null}
      {confirm ? (
        <div className="grid grid-cols-2 gap-2">
          <Button size="sm" onClick={() => install.mutateAsync().catch(() => {})} disabled={install.isPending}>
            {install.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Check aria-hidden />} {tr("Confirmar")}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>
            {tr("Cancelar")}
          </Button>
        </div>
      ) : (
        <Button className="w-full" onClick={() => setConfirm(true)}>
          <Check aria-hidden /> {(d.teams?.length ?? 0) > 1 ? tr("Instalar los {length} equipos", { length: d.teams!.length }) : tr("Instalar este equipo")}
        </Button>
      )}
      <span className="text-[11px] text-ink-faint">{tr("Después lo podés ajustar en el editor de equipo.")}</span>
    </section>
  );
}

/** Pedirle cambios al arquitecto, con tus palabras (escritas o dictadas) y archivos si hace falta. */
function ChangeRequest({ id, onChange }: { id: string; onChange: () => void }) {
  const [text, setText] = useState("");
  const att = useAttachments();
  const change = useMutation({
    mutationFn: () => requestChanges(id, text, att.ids),
    onSuccess: () => (setText(""), att.clear(), toast.success(tr("Se lo pasé al arquitecto")), onChange()),
    onError: (err) => toast.error(err instanceof Error ? err.message : String(err)),
  });
  return (
    <section className="flex flex-col gap-2 rounded-container border border-line bg-panel p-4">
      <h2 className="flex items-center gap-1.5 text-ui font-semibold text-ink">
        <MessageSquare size={14} aria-hidden /> {tr("Pedir cambios")}
      </h2>
      <AttachDropZone state={att} className="flex flex-col gap-2">
        <VoiceArea value={text} onChange={setText} rows={4} placeholder={tr("Ej.: separá los redactores por tipo de pieza; que el revisor legal use Codex.")} />
        <AttachmentTray state={att} />
        <div className="flex items-center gap-2">
          <Button
            className="flex-1"
            variant="secondary"
            size="sm"
            onClick={() => change.mutateAsync().catch(() => {})}
            disabled={text.trim().length < 5 || change.isPending || att.uploading || att.failed}
          >
            {change.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Wand2 aria-hidden />} {tr("Pedir cambios")}
          </Button>
          <AttachButton state={att} />
        </div>
      </AttachDropZone>
    </section>
  );
}

const STAGES = [
  { key: "plan", label: tr("Planificación"), hint: tr("Trabajan una vez por sesión, antes de las tareas") },
  { key: "task", label: tr("Por cada tarea"), hint: tr("Cada tarea pasa por estos roles, en orden") },
  { key: "close", label: tr("Cierre"), hint: tr("Con todas las tareas terminadas") },
  { key: "publish", label: tr("Entrega"), hint: tr("Al final, con todo verificado") },
] as const;

const PACK_FOLDER_KEY = "opensoma.architect.packFolder";

/** Guardar la propuesta como pack reutilizable (.opensoma/packs/<nombre>/ + .zip) para instalar los mismos equipos en otro proyecto. */
function SaveAsPack({ id, d, onChange }: { id: string; d: ProposalDetail; onChange: () => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(() => (d.team?.name ?? "mi-pack").toLowerCase().replace(/[^a-z0-9-]+/g, "-").slice(0, 40));
  const [version, setVersion] = useState("1.0");
  // Dónde queda el .zip: la carpeta que elija la persona (se recuerda para la próxima); sin elegir, la del proyecto
  const [folder, setFolder] = useState<string>(() => {
    try {
      return localStorage.getItem(PACK_FOLDER_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const canPick = typeof window !== "undefined" && Boolean(window.studio?.pick);
  async function pickFolder() {
    const dir = await window.studio?.pick?.(tr("Carpeta donde guardar el pack"));
    if (!dir) return;
    setFolder(dir);
    try {
      localStorage.setItem(PACK_FOLDER_KEY, dir);
    } catch {
      /* sin almacenamiento: se elige cada vez */
    }
  }
  const save = useMutation({
    mutationFn: () => saveAsPack(id, name.trim(), version.trim(), canPick ? folder || undefined : undefined),
    onSuccess: (r) => (setOpen(false), toast.success(tr("Pack {name} v{version} guardado en {zip}", { name: r.name, version: r.version, zip: r.zip })), onChange()),
    onError: (err) => toast.error(err instanceof Error ? err.message : String(err)),
  });
  const saved = d.state.pack;
  return (
    <section className="flex flex-col gap-2 rounded-container border border-line bg-panel p-4">
      <h2 className="flex items-center gap-1.5 text-ui font-semibold text-ink">
        <Package size={14} className="text-accent" aria-hidden /> {tr("Guardar como pack")}
      </h2>
      <p className="text-meta text-ink-muted">
        {saved ? (
          <>
            {tr("Guardado como")} <span className="font-medium text-ink">{saved.name}</span> {tr("v")}{saved.version}:{" "}
            <code className="break-all font-mono text-[11px]">{saved.zip}</code>
          </>
        ) : (
          tr("Para instalar los mismos equipos en otro proyecto, o compartirlos.")
        )}
      </p>
      {open ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <div className="grid grid-cols-[minmax(0,1fr)_72px] gap-2">
            <label className="flex flex-col gap-1 text-meta text-ink-muted">
              {tr("Nombre")}
              <input className="h-8 min-w-0 rounded border border-line bg-panel px-2 font-mono text-ui text-ink" value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1 text-meta text-ink-muted">
              {tr("Versión")}
              <input className="h-8 min-w-0 rounded border border-line bg-panel px-2 font-mono text-ui text-ink" value={version} onChange={(e) => setVersion(e.target.value)} />
            </label>
          </div>
          {canPick ? (
            <div className="flex flex-col gap-1 text-meta text-ink-muted">
              {tr("Carpeta")}
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate rounded border border-line px-2 py-1.5 font-mono text-[11px] text-ink" title={folder || undefined}>
                  {folder || tr("La del proyecto")}
                </span>
                <Button size="sm" variant="secondary" type="button" onClick={() => pickFolder().catch(() => {})}>
                  <FolderOpen aria-hidden /> {tr("Elegir…")}
                </Button>
              </div>
            </div>
          ) : null}
          <div className="grid grid-cols-2 gap-2">
            <Button size="sm" type="submit" disabled={save.isPending || !name.trim()}>
              {save.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Check aria-hidden />} {tr("Guardar")}
            </Button>
            <Button size="sm" variant="ghost" type="button" onClick={() => setOpen(false)}>
              {tr("Cancelar")}
            </Button>
          </div>
        </form>
      ) : (
        <Button size="sm" variant="secondary" className="w-full" onClick={() => setOpen(true)}>
          <Package aria-hidden /> {saved ? tr("Guardar otra versión") : tr("Guardar como pack")}
        </Button>
      )}
    </section>
  );
}

function TeamView({ team, titled }: { team: ProposalTeam; titled: boolean }) {
  const [showFlow, setShowFlow] = useState(false);
  const roles = Object.entries(team.roles ?? {});
  const gates = new Set((team.gates ?? []).map((g) => g.after));
  const flow = (team.flow ?? []).map((e) => {
    if (typeof e === "string") {
      const [from, to] = e.split("->").map((x) => x.trim());
      return { from, to, when: null as string | null };
    }
    const [k, v] = Object.entries(e)[0] ?? ["", {}];
    const [from, to] = k.split("->").map((x) => x.trim());
    return { from, to, when: v?.when ?? null };
  });
  const stageOf = (r: ProposalRole) => (r.stage && STAGES.some((s) => s.key === r.stage) ? r.stage : r.consumes?.includes("tasks") ? "task" : "plan");
  const columns = STAGES.map((s) => ({ ...s, roles: roles.filter(([, r]) => stageOf(r) === s.key) })).filter((s) => s.roles.length);

  return (
    <section className="flex flex-col gap-3">
      {titled && team.name ? (
        <h2 className="flex items-center gap-2 text-[16px] font-semibold text-ink">
          <Users size={16} className="text-accent" aria-hidden /> {team.name}
          <span className="text-meta font-normal text-ink-muted">· {roles.length} {tr("roles")}</span>
        </h2>
      ) : null}
      {columns.map((col, n) => {
        const gated = col.roles.filter(([rid]) => gates.has(rid)).map(([rid]) => rid);
        return (
          <div key={col.key} className="flex flex-col gap-3">
            <div className="rounded-container border border-line bg-panel">
              <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-4 py-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent-tint text-meta font-semibold text-accent-text">{n + 1}</span>
                <h3 className="text-ui font-semibold text-ink">{col.label}</h3>
                <span className="text-meta text-ink-muted">
                  {col.roles.length} {col.roles.length === 1 ? tr("rol") : tr("roles")} · {col.hint}
                </span>
              </header>
              <ol className="grid grid-cols-[repeat(auto-fill,minmax(min(260px,100%),1fr))] gap-2 p-3">
                {col.roles.map(([rid, r]) => (
                  <li key={rid} className="min-w-0">
                    <RoleCard id={rid} role={r} gate={gates.has(rid)} returnsTo={flow.filter((f) => f.from === rid && f.when).map((f) => f.to)} />
                  </li>
                ))}
              </ol>
            </div>
            {/* La aprobación, entre una etapa y la siguiente */}
            {gated.length ? (
              <div className="flex items-center gap-2 px-2 text-meta text-warn">
                <span className="h-px min-w-4 flex-1 bg-warn/40" aria-hidden />
                <PauseCircle size={14} className="shrink-0" aria-hidden />
                <span className="min-w-0 text-center">{tr("Aprobás vos después de")} {gated.join(", ")}</span>
                <span className="h-px min-w-4 flex-1 bg-warn/40" aria-hidden />
              </div>
            ) : null}
          </div>
        );
      })}
      {flow.length ? (
        <div className="rounded-container border border-line bg-panel">
          <button type="button" onClick={() => setShowFlow((o) => !o)} aria-expanded={showFlow} className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-ui text-ink hover:bg-surface-hover">
            <ChevronRight size={14} className={cn("text-ink-faint transition-transform", showFlow && "rotate-90")} aria-hidden />
            <Workflow size={14} className="text-ink-muted" aria-hidden /> {tr("El recorrido completo")}
            <span className="text-meta text-ink-faint">· {flow.length} {tr("pasos")}{flow.some((f) => f.when) ? tr(", {length} devoluciones", { length: flow.filter((f) => f.when).length }) : ""}</span>
          </button>
          {showFlow ? (
            <div className="flex flex-wrap items-center gap-1.5 border-t border-line px-4 py-3 text-meta">
              {flow.map((f, i) => (
                <span key={i} className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5", f.when ? "border-warn text-warn" : "border-line text-ink-muted")}>
                  {f.from} {f.when ? <CornerDownLeft size={11} aria-hidden /> : <ArrowRight size={11} aria-hidden />} {f.to}
                  {f.when ? <span className="text-[10px]">{tr("(devuelve)")}</span> : null}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function RoleCard({ id, role, gate, returnsTo }: { id: string; role: ProposalRole; gate: boolean; returnsTo: string[] }) {
  const [open, setOpen] = useState(false);
  const skills = role.skills ?? [];
  const rules = role.rules ?? [];
  return (
    <article className="flex h-full flex-col rounded border border-line bg-surface p-3 hover:border-line-strong">
      <div className="flex items-start gap-2">
        <span className="grid size-7 shrink-0 place-items-center rounded-md bg-neutral-tint text-ink-muted" aria-hidden>
          <Bot size={15} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-1.5">
            <span className="break-words text-[14px] font-semibold leading-5 text-ink">{id}</span>
            {role.replicas && role.replicas > 1 ? (
              <span className="rounded bg-accent-tint px-1.5 text-[11px] font-medium text-accent-text" title={tr("Agentes iguales trabajando a la vez")}>
                ×{role.replicas}
              </span>
            ) : null}
          </p>
          <span className="text-[11px] text-ink-faint">{role.access === "read-only" ? tr("Revisa (solo lee)") : tr("Hace el trabajo (escribe)")}</span>
        </div>
        {gate ? (
          <span className="shrink-0 rounded bg-warn-tint px-1.5 py-0.5 text-[11px] text-warn" title={tr("Después de este rol, la sesión se frena para que apruebes")}>
            {tr("aprobación")}
          </span>
        ) : null}
      </div>
      {role.description ? <p className="mt-2 line-clamp-3 text-meta text-ink-muted" title={role.description}>{role.description}</p> : null}
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {role.tool ? <ToolBadge tool={role.tool as Tool} /> : null}
        {role.fallback?.length ? <span className="text-[11px] text-ink-faint">{tr("respaldo:")} {role.fallback.map((t) => TOOL_LABEL[t as Tool] ?? t).join(", ")}</span> : null}
      </div>
      {skills.length || rules.length ? (
        <div className="mt-2 flex flex-wrap gap-1">
          {skills.map((s) => (
            <span key={s} className="rounded bg-accent-tint px-1.5 py-0.5 text-[11px] text-accent-text" title={tr("skill")}>
              {s}
            </span>
          ))}
          {rules.map((r) => (
            <span key={r} className="rounded bg-neutral-tint px-1.5 py-0.5 text-[11px] text-ink-muted" title={tr("regla")}>
              {r.replace(/\.md$/, "")}
            </span>
          ))}
        </div>
      ) : null}
      {returnsTo.length ? (
        <p className="mt-2 flex items-center gap-1 text-[11px] text-ink-faint">
          <CornerDownLeft size={11} aria-hidden /> {tr("Puede devolver a")} {returnsTo.join(", ")}
        </p>
      ) : null}
      {role.prompt ? (
        <div className="mt-auto pt-2">
          <button type="button" onClick={() => setOpen((o) => !o)} className="inline-flex items-center gap-1 text-meta font-medium text-accent hover:underline" aria-expanded={open}>
            <ChevronRight size={12} className={cn("transition-transform", open && "rotate-90")} aria-hidden /> {tr("Instrucciones")}
          </button>
          {open ? <pre className="mt-1 max-h-72 overflow-auto whitespace-pre-wrap rounded bg-surface-sunk p-2 text-[12px] leading-5 text-ink">{role.prompt.trim()}</pre> : null}
        </div>
      ) : null}
    </article>
  );
}

function SkillsView({ d }: { d: ProposalDetail }) {
  const [open, setOpen] = useState<string | null>(null);
  const items = [
    ...d.skills.map((s) => ({ key: `s:${s.name}`, kind: "Skill", name: s.name, content: s.content })),
    ...d.rules.map((r) => ({ key: `r:${r.name}`, kind: "Regla", name: r.name.replace(/\.md$/, ""), content: r.content })),
    ...(d.teams?.length
      ? d.teams.filter((t) => t.yaml).map((t) => ({ key: `y:${t.file}`, kind: "Archivo", name: t.file, content: t.yaml! }))
      : d.teamYaml
        ? [{ key: "yaml", kind: "Archivo", name: "team.yaml", content: d.teamYaml }]
        : []),
  ];
  if (!items.length) return <p className="px-1 py-4 text-ui text-ink-faint">{tr("La propuesta usa skills y reglas que el proyecto ya tiene: no crea nuevas.")}</p>;
  // Lo primero de una skill o regla (su descripción), para saber qué es sin abrirla
  const about = (content: string) => content.match(/^description:\s*(.+)$/m)?.[1]?.trim() ?? content.replace(/^---[\s\S]*?---/, "").trim().split("\n").find((l) => l.trim() && !l.startsWith("#"))?.trim() ?? "";
  return (
    <section className="overflow-hidden rounded-container border border-line bg-panel">
      <ul className="divide-y divide-line">
        {items.map((it) => (
          <li key={it.key}>
            <button type="button" onClick={() => setOpen(open === it.key ? null : it.key)} className="flex w-full items-start gap-2 px-4 py-3 text-left hover:bg-surface-hover" aria-expanded={open === it.key}>
              <ChevronRight size={14} className={cn("mt-1 shrink-0 text-ink-faint transition-transform", open === it.key && "rotate-90")} aria-hidden />
              {it.kind === "Archivo" ? <FileCode2 size={14} className="mt-1 shrink-0 text-ink-faint" aria-hidden /> : <ScrollText size={14} className="mt-1 shrink-0 text-ink-faint" aria-hidden />}
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-ui font-medium text-ink">{it.name}</span>
                  <span className={cn("rounded px-1.5 text-[11px]", it.kind === "Skill" ? "bg-accent-tint text-accent-text" : "bg-neutral-tint text-ink-muted")}>{it.kind}</span>
                </span>
                {it.kind !== "Archivo" && about(it.content) ? <span className="mt-0.5 block truncate text-meta text-ink-muted">{about(it.content)}</span> : null}
              </span>
            </button>
            {open === it.key ? <pre className="mx-4 mb-3 max-h-96 overflow-auto whitespace-pre-wrap rounded bg-surface-sunk p-3 text-[12px] leading-5 text-ink">{it.content}</pre> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

function HistoryView({ d }: { d: ProposalDetail }) {
  if (!d.state.history.length) return null;
  return (
    <section className="rounded-container border border-line bg-panel p-4">
      <ol className="flex flex-col gap-3">
        {d.state.history.map((h, i) => (
          <li key={i} className="flex gap-3 text-meta">
            <span className={cn("mt-0.5 h-fit shrink-0 rounded px-1.5 text-[11px]", h.kind === "pedido" ? "bg-accent-tint text-accent-text" : "bg-warn-tint text-warn")}>{h.kind === "pedido" ? tr("pedido") : h.kind === "respuestas" ? tr("respuestas") : tr("cambios")}</span>
            <span className="min-w-0 flex-1">
              <span className="block font-mono text-[11px] text-ink-faint">{new Date(h.at).toLocaleString(intlLocale(), { dateStyle: "short", timeStyle: "short", hourCycle: "h23" })}</span>
              <span className="mt-0.5 block whitespace-pre-wrap text-ink">{h.text}</span>
              <MessageAttachments adjuntos={h.kind === "pedido" ? d.state.input.adjuntos : h.adjuntos} className="mt-1" />
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Caja de texto con micrófono: se puede dictar en vez de escribir. */
function VoiceArea({ value, onChange, rows, placeholder }: { value: string; onChange: (v: string) => void; rows: number; placeholder?: string }) {
  const box = useRef<HTMLTextAreaElement>(null);
  return (
    <div className="relative">
      <Textarea ref={box} value={value} onChange={(e) => onChange(e.target.value)} rows={rows} placeholder={placeholder} className="pr-11" />
      <div className="absolute bottom-1.5 right-1.5">
        <VoiceButton value={value} onChange={onChange} target={box} />
      </div>
    </div>
  );
}
