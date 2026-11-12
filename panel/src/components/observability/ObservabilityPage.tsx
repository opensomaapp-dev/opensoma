"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Activity, AlertTriangle, Check, Coins, Database, Gauge, Info, Layers, Minus, Timer, Users, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ToolIcon } from "@/components/runs/ToolIcon";
import { Pager, usePaged } from "@/components/ui/pager";
import { TOOL_LABEL } from "@/components/runs/run-parts";
import { PlanUsage } from "@/components/runs/PlanUsage";
import type { Observability } from "@/lib/fs/observability-fs";
import { cn } from "@/lib/utils";
import type { Tool } from "@/types/run";
import { Loading } from "@/components/feedback/Loading";
import { PerformanceSection } from "./PerformanceSection";
import { DeltaBadge, SavingsTrend, delta, type Delta } from "./trend-parts";
import { useCada } from "@/lib/live/live";
import { tr, intlLocale } from "@/i18n/text";

type Credit = { unit: string; amount: number };
type ModelUse = { model: string; tokens: { input: number; cacheRead: number; cacheWrite: number; output: number; reasoning: number }; costUsd: number | null };
type Call = Omit<Observability["calls"][number], "credits" | "models"> & { credits: Credit[]; models: ModelUse[] };
type Group = Observability["summary"]["byTool"][number];
type SessionGroup = Observability["summary"]["bySession"][number];

/** Colores fijos por herramienta (los mismos en todos los gráficos). */
const TOOL_COLOR: Record<string, string> = {
  "claude-code": "#d97757",
  codex: "#7c83fd",
  cursor: "#a1a1aa",
  opencode: "#f59e0b",
  kiro: "#a855f7",
  copilot: "#3b82f6",
  ollama: "#22c55e",
};
const PART_COLOR = { input: "#60a5fa", cacheRead: "#34d399", cacheWrite: "#fbbf24", output: "#f472b6" };
const PART_LABEL = { input: tr("Entrada"), cacheRead: tr("Caché leída"), cacheWrite: tr("Caché escrita"), output: tr("Salida") };
const SOURCE_LABEL: Record<string, string> = { sesion: tr("Sesiones"), chat: tr("Chats"), "chat-rol": tr("Chats con roles"), arquitecto: tr("Arquitecto"), despacho: tr("Despacho de pedidos") };

const compact = (n: number) => new Intl.NumberFormat(intlLocale(), { notation: "compact", maximumFractionDigits: n < 1e4 ? 0 : 1 }).format(n);
const full = (n: number) => new Intl.NumberFormat(intlLocale()).format(Math.round(n));
/** Créditos de un grupo o llamada: «0,98 créditos de Kiro · 3 solicitudes premium». */
const creditsText = (list: { unit: string; amount: number }[]) =>
  list.length ? list.map((c) => `${c.amount < 10 ? c.amount.toFixed(2).replace(/\.00$/, "") : compact(c.amount)} ${c.unit.split(" (")[0]}`).join(" · ") : "—";
const pct = (n: number | null) => (n === null ? "—" : `${Math.round(n * 100)}%`);
const toolName = (t: string) => TOOL_LABEL[t as Tool] ?? t;
const duration = (ms: number) => {
  const m = Math.round(ms / 60000);
  return m < 60 ? tr("{m} min", { m }) : tr("{v1} h {v2} min", { v1: Math.floor(m / 60), v2: m % 60 });
};
const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const shortDay = (day: string) => `${day.slice(8)}/${day.slice(5, 7)}`;

const RANGES = [
  { id: "7", label: tr("7 días") },
  { id: "30", label: tr("30 días") },
  { id: "mes", label: tr("Este mes") },
  { id: "todo", label: tr("Todo") },
] as const;

function rangeOf(id: string): { from: string | null; to: string | null } {
  const now = new Date();
  if (id === "todo") return { from: null, to: null };
  if (id === "mes") return { from: dayKey(new Date(now.getFullYear(), now.getMonth(), 1)), to: dayKey(now) };
  const d = new Date(now);
  d.setDate(d.getDate() - (Number(id) - 1));
  return { from: dayKey(d), to: dayKey(now) };
}

/**
 * Observabilidad: cuánto consume el proyecto en IA —tokens, créditos y tiempo— por día, herramienta, rol y
 * modelo, con lo que se puede y no se puede saber de cada herramienta, y el detalle de cada llamada.
 */
export function ObservabilityPage() {
  // Con los avisos de cambios conectados, preguntar es solo el respaldo (ver lib/live/live.tsx)
  const cada = useCada();
  const [rangeId, setRangeId] = useState<string>("30");
  const [tools, setTools] = useState<string[]>([]);
  const [sources, setSources] = useState<string[]>([]);
  // El proyecto entero o solo algunos equipos / una sesión (se elige tocándola en "Por sesión")
  const [teams, setTeams] = useState<string[]>([]);
  const [session, setSession] = useState<{ id: string; label: string } | null>(null);
  const [open, setOpen] = useState<Call | null>(null);
  const range = rangeOf(rangeId);
  // La página vale para los filtros con que se eligió: si cambian, se vuelve a la primera
  const filterKey = [range.from, range.to, tools.join(","), sources.join(","), teams.join(","), session?.id ?? ""].join("|");
  const [paging, setPaging] = useState({ key: filterKey, page: 1 });
  const page = paging.key === filterKey ? paging.page : 1;
  const setPage = (n: number) => setPaging({ key: filterKey, page: n });
  const q = useQuery({
    queryKey: ["observabilidad", range.from, range.to, tools.join(","), sources.join(","), teams.join(","), session?.id ?? "", page],
    queryFn: async (): Promise<Observability> => {
      const p = new URLSearchParams();
      if (range.from) p.set("desde", range.from);
      if (range.to) p.set("hasta", range.to);
      if (tools.length) p.set("herramientas", tools.join(","));
      if (sources.length) p.set("origenes", sources.join(","));
      if (teams.length) p.set("equipos", teams.join(","));
      if (session) p.set("sesiones", session.id);
      p.set("pagina", String(page));
      const res = await fetch(`/api/observability?${p}`);
      if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.message ?? tr("No se pudo leer el consumo"));
      return res.json();
    },
    refetchInterval: cada(15_000),
    // Al cambiar de página o de filtro se sigue viendo lo anterior hasta que llega lo nuevo (sin parpadeo)
    placeholderData: (prev) => prev,
  });
  const d = q.data;
  const s = d?.summary;
  // Cuánto cambió un número frente al período anterior del mismo largo (sin "Todo": no hay con qué comparar)
  const cmp = (pick: (h: NonNullable<Observability["current"]>) => number | null, opts?: Parameters<typeof delta>[3]) =>
    d?.previous ? delta(pick(d.current), pick(d.previous), d.previous.days, opts) : null;

  // Días del rango completos (también los que no tuvieron consumo), para que el gráfico sea continuo
  const days = useMemo(() => {
    if (!s) return [];
    const byDay = new Map(s.byDay.map((x) => [x.day, x]));
    const first = range.from ?? s.byDay[0]?.day ?? null;
    const last = range.to ?? s.byDay.at(-1)?.day ?? null;
    if (!first || !last) return [];
    const out: Record<string, number | string>[] = [];
    for (let cur = new Date(`${first}T12:00:00`); dayKey(cur) <= last && out.length < 400; cur.setDate(cur.getDate() + 1)) {
      const k = dayKey(cur);
      const x = byDay.get(k);
      out.push({ day: k, label: shortDay(k), ...(x?.byTool ?? {}), calls: x?.calls ?? 0 });
    }
    return out;
  }, [s, range.from, range.to]);
  const seenTools = d?.toolsSeen ?? [];
  const toggle = (list: string[], v: string, set: (x: string[]) => void) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-[1400px] flex-col gap-4 p-4 sm:p-6">
        {/* Encabezado y filtros */}
        <header className="flex flex-wrap items-end gap-4">
          <div className="min-w-0 flex-1">
            <h1 className="flex items-center gap-2 text-[22px] font-semibold text-ink">
              <Activity size={20} className="text-accent" aria-hidden /> {tr("Observabilidad")}
            </h1>
            <p className="text-ui text-ink-muted">
              {tr("Cuánto consume el proyecto en IA —todas sus sesiones, chats y el arquitecto—: tokens, créditos y tiempo, por sesión, equipo, herramienta, rol y modelo.")}
            </p>
          </div>
          <div className="inline-flex rounded border border-line bg-panel p-0.5" role="tablist" aria-label={tr("Período")}>
            {RANGES.map((r) => (
              <button
                key={r.id}
                type="button"
                role="tab"
                aria-selected={rangeId === r.id}
                onClick={() => setRangeId(r.id)}
                className={cn("h-7 rounded px-3 text-meta", rangeId === r.id ? "bg-accent-tint font-medium text-accent-text" : "text-ink-muted hover:text-ink")}
              >
                {r.label}
              </button>
            ))}
          </div>
        </header>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-meta text-ink-faint">{tr("Herramientas")}</span>
          {seenTools.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => toggle(tools, t, setTools)}
              className={cn("inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-meta", tools.includes(t) ? "border-accent bg-accent-tint text-accent-text" : "border-line text-ink-muted hover:text-ink")}
            >
              <ToolIcon tool={t as Tool} size={13} /> {toolName(t)}
            </button>
          ))}
          <span className="ml-3 text-meta text-ink-faint">{tr("Origen")}</span>
          {Object.entries(SOURCE_LABEL).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => toggle(sources, k, setSources)}
              className={cn("inline-flex h-7 items-center rounded-full border px-2.5 text-meta", sources.includes(k) ? "border-accent bg-accent-tint text-accent-text" : "border-line text-ink-muted hover:text-ink")}
            >
              {label}
            </button>
          ))}
          {(d?.teamsSeen?.length ?? 0) > 1 || teams.length ? (
            <>
              <span className="ml-3 text-meta text-ink-faint">{tr("Equipos")}</span>
              {(d?.teamsSeen ?? teams).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => toggle(teams, t, setTeams)}
                  className={cn("inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-meta", teams.includes(t) ? "border-accent bg-accent-tint text-accent-text" : "border-line text-ink-muted hover:text-ink")}
                >
                  <Users size={12} aria-hidden /> {t}
                </button>
              ))}
            </>
          ) : null}
          {session ? (
            <button
              type="button"
              onClick={() => setSession(null)}
              className="inline-flex h-7 max-w-[320px] items-center gap-1 rounded-full border border-accent bg-accent-tint px-2.5 text-meta text-accent-text"
              title={tr("Ver todo el proyecto")}
            >
              <span className="truncate">{tr("Sesión:")} {session.label}</span> <X size={12} aria-hidden />
            </button>
          ) : null}
          {tools.length || sources.length || teams.length || session ? (
            <button type="button" onClick={() => (setTools([]), setSources([]), setTeams([]), setSession(null))} className="text-meta text-accent hover:underline">
              {tr("Quitar filtros")}
            </button>
          ) : null}
        </div>

        {q.isLoading ? <Loading className="" label={tr("Leyendo el consumo del proyecto…")} /> : null}
        {q.isError ? <p className="text-ui text-danger">{q.error instanceof Error ? q.error.message : String(q.error)}</p> : null}

        {s ? (
          <>
            {/* Indicadores (con cuánto cambiaron frente al período anterior del mismo largo) */}
            <section className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
              <Kpi icon={Layers} label={tr("Tokens")} delta={cmp((c) => c.tokens)} value={compact(s.tokens.total)} hint={tr("{input} entrada · {v2} caché · {output} salida", { input: compact(s.tokens.input), v2: compact(s.tokens.cacheRead + s.tokens.cacheWrite), output: compact(s.tokens.output) })} />
              <Kpi icon={Database} label={tr("Caché reutilizada")} delta={cmp((c) => c.cacheHitRate, { better: "up", points: true })} value={pct(s.cacheHitRate)} hint={tr("de la entrada vino de la caché (más barata y rápida)")} />
              <Kpi
                icon={Coins}
                label={tr("Créditos")}
                delta={s.credits.length === 1 ? cmp((c) => c.credits[s.credits[0].unit] ?? 0) : null}
                value={s.credits.length ? s.credits.map((c) => `${c.amount < 10 ? c.amount.toFixed(2).replace(/\.00$/, "") : compact(c.amount)}`).join(" · ") : "—"}
                hint={s.credits.length ? s.credits.map((c) => c.unit).join(" · ") : tr("ninguna herramienta con créditos en el período")}
              />
              <Kpi icon={Timer} label={tr("Llamadas a la IA")} delta={cmp((c) => c.calls)} value={full(s.calls)} hint={tr("{aiTimeMs} de IA{v2}", { aiTimeMs: duration(s.aiTimeMs), v2: s.failed ? " " + tr("· {failed} con error", { failed: s.failed }) : "" })} />
              <Kpi
                icon={Gauge}
                label={tr("Cobertura")}
                value={pct(s.coverage.tokens)}
                hint={tr("con tokens · {model} con modelo", { model: pct(s.coverage.model) })}
                tone={s.coverage.tokens !== null && s.coverage.tokens < 0.8 ? "warn" : undefined}
              />
            </section>

            {/* Tokens por día y por herramienta */}
            <section className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
              <Card title={tr("Tokens por día")} hint={tr("por herramienta")}>
                {days.length ? (
                  <ResponsiveContainer width="100%" height={260}>
                    <BarChart data={days} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke="#8883" />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#9a9aa6" }} tickLine={false} axisLine={false} minTickGap={12} />
                      <YAxis tickFormatter={compact} tick={{ fontSize: 11, fill: "#9a9aa6" }} tickLine={false} axisLine={false} width={44} />
                      <Tooltip content={<ChartTip format={(v) => tr("{v} tokens", { v: full(v) })} />} cursor={{ fill: "#8881" }} />
                      {seenTools.map((t) => (
                        <Bar key={t} dataKey={t} stackId="t" name={toolName(t)} fill={TOOL_COLOR[t] ?? "#888"} maxBarSize={36} />
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <Empty />
                )}
              </Card>
              <Card title={tr("Por herramienta")} hint={tr("tokens del período")}>
                {s.byTool.some((g) => g.tokens.total > 0) ? (
                  <>
                    <ResponsiveContainer width="100%" height={170}>
                      <PieChart>
                        <Pie data={s.byTool.filter((g) => g.tokens.total > 0).map((g) => ({ name: toolName(g.key), key: g.key, value: g.tokens.total }))} dataKey="value" innerRadius={50} outerRadius={78} paddingAngle={2} stroke="none">
                          {s.byTool
                            .filter((g) => g.tokens.total > 0)
                            .map((g) => (
                              <Cell key={g.key} fill={TOOL_COLOR[g.key] ?? "#888"} />
                            ))}
                        </Pie>
                        <Tooltip content={<ChartTip format={(v) => tr("{v} tokens", { v: full(v) })} />} />
                      </PieChart>
                    </ResponsiveContainer>
                    <ul className="mt-2 flex flex-col gap-1.5">
                      {s.byTool.map((g) => (
                        <li key={g.key} className="flex items-center gap-2 text-meta">
                          <span className="size-2.5 shrink-0 rounded-sm" style={{ background: TOOL_COLOR[g.key] ?? "#888" }} />
                          <ToolIcon tool={g.key as Tool} size={13} />
                          <span className="min-w-0 flex-1 truncate text-ink">{toolName(g.key)}</span>
                          <span className="tabular-nums text-ink-muted">{g.withTokens ? compact(g.tokens.total) : tr("sin tokens")}</span>
                          <span className="w-16 text-right tabular-nums text-ink-faint">{g.calls} {tr("llam.")}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <Empty />
                )}
              </Card>
            </section>

            {/* Composición de los tokens y llamadas por día */}
            <section className="grid gap-4 xl:grid-cols-2">
              <Card title={tr("De qué están hechos los tokens")} hint={tr("entrada, caché y salida, por herramienta")}>
                {s.byTool.some((g) => g.tokens.total > 0) ? (
                  <>
                    <ResponsiveContainer width="100%" height={Math.max(120, s.byTool.filter((g) => g.tokens.total > 0).length * 40 + 30)}>
                      <BarChart
                        layout="vertical"
                        data={s.byTool.filter((g) => g.tokens.total > 0).map((g) => ({ name: toolName(g.key), input: g.tokens.input, cacheRead: g.tokens.cacheRead, cacheWrite: g.tokens.cacheWrite, output: g.tokens.output }))}
                        margin={{ top: 4, right: 8, left: 8, bottom: 0 }}
                      >
                        <CartesianGrid horizontal={false} stroke="#8883" />
                        <XAxis type="number" tickFormatter={compact} tick={{ fontSize: 11, fill: "#9a9aa6" }} tickLine={false} axisLine={false} />
                        <YAxis type="category" dataKey="name" tick={{ fontSize: 11, fill: "#9a9aa6" }} tickLine={false} axisLine={false} width={96} />
                        <Tooltip content={<ChartTip format={(v) => tr("{v} tokens", { v: full(v) })} />} cursor={{ fill: "#8881" }} />
                        {(Object.keys(PART_COLOR) as (keyof typeof PART_COLOR)[]).map((k) => (
                          <Bar key={k} dataKey={k} stackId="p" name={PART_LABEL[k]} fill={PART_COLOR[k]} maxBarSize={22} />
                        ))}
                      </BarChart>
                    </ResponsiveContainer>
                    <div className="mt-1 flex flex-wrap gap-3">
                      {(Object.keys(PART_COLOR) as (keyof typeof PART_COLOR)[]).map((k) => (
                        <span key={k} className="inline-flex items-center gap-1.5 text-[11px] text-ink-muted">
                          <span className="size-2.5 rounded-sm" style={{ background: PART_COLOR[k] }} /> {PART_LABEL[k]}
                        </span>
                      ))}
                    </div>
                  </>
                ) : (
                  <Empty />
                )}
              </Card>
              <Card title={tr("Llamadas a la IA por día")} hint={tr("cuántos pasos de agentes, chats y propuestas")}>
                {days.some((x) => x.calls) ? (
                  <ResponsiveContainer width="100%" height={240}>
                    <BarChart data={days} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke="#8883" />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#9a9aa6" }} tickLine={false} axisLine={false} minTickGap={12} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#9a9aa6" }} tickLine={false} axisLine={false} width={44} />
                      <Tooltip content={<ChartTip format={(v) => tr("{v} llamadas", { v: full(v) })} />} cursor={{ fill: "#8881" }} />
                      <Bar dataKey="calls" name="Llamadas" fill="#6366f1" maxBarSize={36} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <Empty />
                )}
              </Card>
            </section>

            {/* Rendimiento: el consumo contra el trabajo terminado (por tarea, etapa, retrabajo, herramienta y rol) */}
            {s.performance ? <PerformanceSection perf={s.performance} cmp={cmp} /> : null}
            {s.performance?.steps ? <SavingsTrend trend={d!.trend} /> : null}

            {/* El proyecto con sus sesiones: cuánto consumió cada una y cada equipo */}
            {!session ? (
              <section className="grid gap-4 xl:grid-cols-[2fr_1fr]">
                <SessionTable sessions={s.bySession} total={s.tokens.total} onPick={(g) => setSession({ id: g.key, label: g.label })} />
                <GroupTable title={tr("Por equipo")} groups={s.byTeam} total={s.tokens.total} label={(k) => k} />
              </section>
            ) : null}

            {/* Por rol y por modelo */}
            <section className="grid gap-4 xl:grid-cols-2">
              <GroupTable title={tr("Por rol")} groups={s.byRole} total={s.tokens.total} label={(k) => k} />
              <GroupTable title={tr("Por modelo")} groups={s.byModel} total={s.tokens.total} label={(k) => (k === "—" ? tr("no lo informa (Codex, Kiro)") : k === "auto" ? tr("auto (Cursor no dice cuál)") : k)} />
            </section>

            <section>
              <PlanUsage />
            </section>

            {/* Qué se puede saber de cada herramienta */}
            <Card title={tr("Qué informa cada herramienta")} hint={tr("relevado de lo que cada una entrega en su salida")}>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-meta">
                  <thead>
                    <tr className="border-b border-line text-left text-[11px] uppercase tracking-wide text-ink-faint">
                      <th className="py-2 pr-3 font-medium">{tr("Herramienta")}</th>
                      {[tr("Tokens"), tr("Caché"), tr("Razonamiento"), tr("Créditos"), tr("Modelo real"), tr("Uso del plan")].map((h) => (
                        <th key={h} className="px-2 py-2 text-center font-medium">
                          {h}
                        </th>
                      ))}
                      <th className="py-2 pl-3 font-medium">{tr("Detalle")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(d!.capabilities).map(([tool, c]) => (
                      <tr key={tool} className="border-b border-line align-top last:border-b-0">
                        <td className="py-2 pr-3">
                          <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                            <ToolIcon tool={tool as Tool} size={14} /> {toolName(tool)}
                          </span>
                        </td>
                        {(["tokens", "cache", "reasoning", "credits", "model", "planUsage"] as const).map((k) => (
                          <td key={k} className="px-2 py-2 text-center">
                            <Mark v={c[k]} />
                          </td>
                        ))}
                        <td className="max-w-[420px] py-2 pl-3 text-ink-muted">{c.note}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            {/* Cuánto releen los agentes (contexto que se paga de nuevo) */}
            {d!.reads.reads ? <ReadsCard reads={d!.reads} /> : null}

            {/* Comandos que le devolvieron al agente salidas enormes (todo eso queda en su contexto) */}
            {d!.summary.bigOutputs?.outputs ? <BigOutputsCard big={d!.summary.bigOutputs as BigOutputs} /> : null}

            {/* Cada llamada */}
            <Card title={tr("Llamadas ({totalCalls})", { totalCalls: full(d!.totalCalls) })} hint={tr("tocá una para ver su detalle")}>
              {d!.calls.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[900px] text-meta">
                    <thead>
                      <tr className="border-b border-line text-left text-[11px] uppercase tracking-wide text-ink-faint">
                        <th className="py-2 pr-2 font-medium">{tr("Cuándo")}</th>
                        <th className="px-2 py-2 font-medium">{tr("Origen")}</th>
                        <th className="px-2 py-2 font-medium">{tr("Rol / tema")}</th>
                        <th className="px-2 py-2 font-medium">{tr("Herramienta")}</th>
                        <th className="px-2 py-2 font-medium">{tr("Modelo")}</th>
                        <th className="px-2 py-2 text-right font-medium">{tr("Tokens")}</th>
                        <th className="px-2 py-2 text-right font-medium">{tr("Créditos")}</th>
                        <th className="py-2 pl-2 text-right font-medium">{tr("Tiempo")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(d!.calls as Call[]).map((c) => (
                        <tr key={c.id} onClick={() => setOpen(c)} className="cursor-pointer border-b border-line last:border-b-0 hover:bg-surface-hover">
                          <td className="whitespace-nowrap py-2 pr-2 tabular-nums text-ink-muted">{new Date(c.at).toLocaleString(intlLocale(), { day: "2-digit", month: "2-digit", hourCycle: "h23", hour: "2-digit", minute: "2-digit" })}</td>
                          <td className="px-2 py-2 text-ink-muted">{SOURCE_LABEL[c.source] ?? c.source}</td>
                          <td className="max-w-[260px] truncate px-2 py-2 text-ink" title={c.refLabel ?? ""}>
                            {c.role ? <span className="font-medium">{c.role}</span> : null}
                            {c.task ? <span className="text-ink-faint"> · {c.task}</span> : null}
                            {!c.role ? <span>{c.refLabel}</span> : null}
                            {c.ok === false ? <AlertTriangle size={12} className="ml-1 inline text-danger" aria-label={tr("terminó con error")} /> : null}
                          </td>
                          <td className="px-2 py-2">
                            <span className="inline-flex items-center gap-1.5 text-ink">
                              <ToolIcon tool={c.tool as Tool} size={13} /> {toolName(c.tool)}
                            </span>
                          </td>
                          <td className="max-w-[180px] truncate px-2 py-2 font-mono text-[11px] text-ink-muted">{c.model ?? "—"}</td>
                          <td className="px-2 py-2 text-right tabular-nums text-ink">{c.hasTokens ? compact(c.tokens.total) : <span className="text-ink-faint">{tr("sin dato")}</span>}</td>
                          <td className="px-2 py-2 text-right tabular-nums text-ink-muted">
                            {c.credits.length ? creditsText(c.credits) : <span className="text-ink-faint">—</span>}
                          </td>
                          <td className="py-2 pl-2 text-right tabular-nums text-ink-muted">{c.durationMs ? duration(c.durationMs) : c.apiDurationMs ? duration(c.apiDurationMs) : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <Pager page={d!.page} pages={d!.pages} size={d!.pageSize} total={d!.totalCalls} busy={q.isFetching} onPage={setPage} label={tr("Páginas de llamadas")} className="mt-3 border-t border-line pt-3" />
                </div>
              ) : (
                <Empty />
              )}
            </Card>
          </>
        ) : null}
      </div>
      <CallDialog call={open} onClose={() => setOpen(null)} />
    </div>
  );
}

function Kpi({ icon: Icon, label, value, hint, tone, delta: d = null }: { icon: typeof Layers; label: string; value: string; hint: string; tone?: "warn"; delta?: Delta | null }) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1 rounded-container border bg-panel p-4", tone === "warn" ? "border-warn/60" : "border-line")}>
      <span className={cn("flex items-center gap-1.5 text-meta", tone === "warn" ? "text-warn" : "text-ink-muted")}>
        <Icon size={14} aria-hidden /> {label}
        <span className="ml-auto">
          <DeltaBadge d={d} />
        </span>
      </span>
      <span className="truncate text-[22px] font-semibold leading-8 tabular-nums text-ink" title={value}>
        {value}
      </span>
      <span className="line-clamp-2 text-[11px] leading-4 text-ink-faint">{hint}</span>
    </div>
  );
}

function Card({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-container border border-line bg-panel p-4">
      <div className="mb-3 flex flex-wrap items-baseline gap-2">
        <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
        {hint ? <span className="text-meta text-ink-faint">{hint}</span> : null}
      </div>
      {children}
    </section>
  );
}

function Empty() {
  return <p className="py-10 text-center text-ui text-ink-muted">{tr("Sin consumo en el período.")}</p>;
}

function Mark({ v }: { v: string }) {
  if (v === "si") return <Check size={15} className="mx-auto text-ok" aria-label={tr("sí")} />;
  if (v === "parcial") return <Minus size={15} className="mx-auto text-warn" aria-label={tr("en parte")} />;
  return <X size={15} className="mx-auto text-ink-faint" aria-label={tr("no")} />;
}

function ChartTip({ active, payload, label, format }: { active?: boolean; payload?: { name?: string; value?: number; color?: string; payload?: { name?: string } }[]; label?: string; format: (v: number) => string }) {
  if (!active || !payload?.length) return null;
  const rows = payload.filter((p) => (p.value ?? 0) > 0);
  if (!rows.length) return null;
  return (
    <div className="rounded border border-line bg-popover px-3 py-2 text-meta shadow-float">
      {label ? <p className="mb-1 font-medium text-ink">{label}</p> : null}
      {rows.map((p, i) => (
        <p key={i} className="flex items-center gap-2 text-ink-muted">
          <span className="size-2 rounded-sm" style={{ background: p.color }} />
          <span className="text-ink">{p.name ?? p.payload?.name}</span>
          <span className="ml-auto pl-3 tabular-nums">{format(p.value ?? 0)}</span>
        </p>
      ))}
    </div>
  );
}

function GroupTable({ title, groups, total, label }: { title: string; groups: Group[]; total: number; label: (k: string) => string }) {
  const { rows, pager } = usePaged(groups, 8);
  return (
    <Card title={title}>
      {groups.length ? (
        <table className="w-full text-meta">
          <thead>
            <tr className="border-b border-line text-left text-[11px] uppercase tracking-wide text-ink-faint">
              <th className="py-1.5 pr-2 font-medium">{title.replace("Por ", "")}</th>
              <th className="px-2 py-1.5 text-right font-medium">{tr("Llamadas")}</th>
              <th className="px-2 py-1.5 font-medium">{tr("Tokens")}</th>
              <th className="py-1.5 pl-2 text-right font-medium">{tr("Créditos")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((g) => (
              <tr key={g.key} className="border-b border-line last:border-b-0">
                <td className="max-w-[220px] truncate py-1.5 pr-2 text-ink" title={label(g.key)}>
                  {label(g.key)}
                </td>
                <td className="px-2 py-1.5 text-right tabular-nums text-ink-muted">{g.calls}</td>
                <td className="px-2 py-1.5">
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 w-24 overflow-hidden rounded-full bg-surface-sunk">
                      <div className="h-full rounded-full bg-accent" style={{ width: `${total ? (g.tokens.total / total) * 100 : 0}%` }} />
                    </div>
                    <span className="tabular-nums text-ink-muted">{g.withTokens ? compact(g.tokens.total) : tr("sin dato")}</span>
                  </div>
                </td>
                <td className="py-1.5 pl-2 text-right tabular-nums text-ink-muted">{creditsText(g.credits)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <Empty />
      )}
      <Pager {...pager} label={tr("Páginas de {v1}", { v1: title.toLowerCase() })} className="mt-3 border-t border-line pt-3" />
    </Card>
  );
}

/** Las sesiones del proyecto con su consumo; tocar una muestra solo esa (todos los gráficos y tablas). */
/**
 * Lecturas de archivos de los agentes: cuántas fueron relecturas (contexto que se vuelve a pagar), por rol y los
 * archivos más leídos. Las instrucciones de cada rol (su archivo, skills, prompt) se cuentan aparte.
 */
function ReadsCard({ reads: r }: { reads: Observability["reads"] }) {
  const pctRe = r.reads ? Math.round((r.rereads / r.reads) * 100) : 0;
  const maxRole = Math.max(...r.byRole.map((x) => x.reads), 1);
  const roles = usePaged(r.byRole, 8);
  const top = usePaged(r.top, 8);
  return (
    <Card title={tr("Lecturas de archivos")} hint={tr("cuánto vuelven a leer los agentes lo mismo (contexto que se paga de nuevo)")}>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Figure label={tr("Lecturas")} value={full(r.reads)} hint={tr("{files} archivos distintos", { files: full(r.files) })} />
        <Figure label={tr("Relecturas")} value={`${pctRe}%`} hint={tr("{rereads} veces leyó algo que ya había leído", { rereads: full(r.rereads) })} tone={pctRe >= 50 ? "warn" : undefined} />
        <Figure label={tr("Tokens en relecturas")} value={`≈ ${compact(r.rereadTokens)}`} hint={tr("estimado por el tamaño de cada archivo")} />
        <Figure label={tr("Instrucciones")} value={full(r.instructionReads)} hint={tr("lecturas del rol, skills y prompt")} />
        <Figure label={tr("Búsquedas")} value={full(r.searches)} hint={tr("{edits} ediciones", { edits: full(r.edits) })} />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <h3 className="mb-2 text-[11px] font-medium uppercase tracking-wide text-ink-faint">{tr("Por rol")}</h3>
          <table className="w-full text-meta">
            <thead>
              <tr className="border-b border-line text-left text-[11px] uppercase tracking-wide text-ink-faint">
                <th className="py-1.5 pr-2 font-medium">{tr("Rol")}</th>
                <th className="px-2 py-1.5 font-medium">{tr("Lecturas")}</th>
                <th className="px-2 py-1.5 text-right font-medium">{tr("Distintos")}</th>
                <th className="py-1.5 pl-2 text-right font-medium">{tr("Relee")}</th>
              </tr>
            </thead>
            <tbody>
              {roles.rows.map((x) => (
                <tr key={x.role} className="border-b border-line last:border-b-0">
                  <td className="max-w-[180px] truncate py-1.5 pr-2 font-medium text-ink">{x.role}</td>
                  <td className="px-2 py-1.5">
                    <span className="flex items-center gap-2">
                      <span className="h-1.5 w-24 overflow-hidden rounded-full bg-surface-sunk">
                        <span className="block h-full rounded-full bg-accent" style={{ width: `${(x.reads / maxRole) * 100}%` }} />
                      </span>
                      <span className="tabular-nums text-ink-muted">{x.reads}</span>
                    </span>
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-ink-muted">{x.files}</td>
                  <td className={cn("py-1.5 pl-2 text-right tabular-nums", x.reads && x.rereads / x.reads >= 0.5 ? "text-warn" : "text-ink-muted")}>
                    {x.reads ? `${Math.round((x.rereads / x.reads) * 100)}%` : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pager {...roles.pager} label={tr("Páginas de lecturas por rol")} className="mt-2 border-t border-line pt-2" />
        </div>
        <div className="min-w-0">
          <h3 className="mb-2 text-[11px] font-medium uppercase tracking-wide text-ink-faint">{tr("Los más leídos")}</h3>
          <ul className="flex flex-col">
            {top.rows.map((f) => (
              <li key={f.path} className="flex items-center gap-2 border-b border-line py-1.5 text-meta last:border-b-0" title={`Lo leyeron: ${f.roles.join(", ")}`}>
                <span className="w-10 shrink-0 text-right font-semibold tabular-nums text-ink">{f.count}×</span>
                <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-ink-muted">{f.path}</span>
                <span className="shrink-0 text-[11px] text-ink-faint">
                  {tr("{n, plural, one {# rol} other {# roles}}", { n: f.roles.length })}
                  {f.size ? ` · ${f.size < 1024 ? `${f.size} B` : `${Math.round(f.size / 1024)} KB`}` : ""}
                </span>
              </li>
            ))}
          </ul>
          <Pager {...top.pager} label={tr("Páginas de los archivos más leídos")} className="mt-2 border-t border-line pt-2" />
        </div>
      </div>
    </Card>
  );
}

type BigOutputs = {
  outputs: number;
  chars: number;
  calls: number;
  top: { label: string; count: number; chars: number; max: number; roles: string[]; calls: number }[];
};

const kb = (chars: number) => (chars >= 1024 * 1024 ? `${(chars / 1024 / 1024).toFixed(1)} MB` : `${Math.round(chars / 1024)} KB`);

/**
 * Salidas gigantes: comandos o herramientas que le devolvieron al agente más de 100 KB (una verificación con todos sus
 * logs, un documento convertido, una búsqueda en todo el proyecto). Todo eso queda en su contexto y se reenvía en cada
 * vuelta: es de lo que más consume, y casi siempre se arregla filtrando la salida.
 */
function BigOutputsCard({ big }: { big: BigOutputs }) {
  const { rows, pager } = usePaged(big.top, 8);
  return (
    <Card title={tr("Salidas gigantes")} hint={tr("comandos que le devolvieron al agente más de 100 KB: todo eso queda en su contexto y se paga en cada vuelta")}>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Figure label={tr("Salidas gigantes")} value={full(big.outputs)} hint={tr("en {calls} llamada(s)", { calls: full(big.calls) })} tone="warn" />
        <Figure label={tr("Volumen")} value={kb(big.chars)} hint={tr("texto que entró al contexto de los agentes")} tone="warn" />
        <Figure label={tr("Qué hacer")} value="Filtrar" hint={tr("que el comando muestre solo el resumen y los errores (o mande el resto a un archivo)")} />
      </div>
      <ul className="mt-4 flex flex-col">
        {rows.map((g) => (
          <li key={g.label} className="flex items-center gap-2 border-b border-line py-1.5 text-meta last:border-b-0" title={g.label}>
            <span className="w-10 shrink-0 text-right font-semibold tabular-nums text-ink">{g.count}×</span>
            <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-ink-muted">{g.label}</span>
            <span className="shrink-0 text-[11px] text-ink-faint">
              {kb(g.chars)} {tr("· hasta")} {kb(g.max)} · {g.roles.join(", ") || "—"}
            </span>
          </li>
        ))}
      </ul>
      <Pager {...pager} label={tr("Páginas de salidas gigantes")} className="mt-2 border-t border-line pt-2" />
    </Card>
  );
}

function Figure({ label, value, hint, tone }: { label: string; value: string; hint: string; tone?: "warn" }) {
  return (
    <div className={cn("min-w-0 rounded border p-3", tone === "warn" ? "border-warn/60" : "border-line")}>
      <p className="text-[11px] uppercase tracking-wide text-ink-faint">{label}</p>
      <p className={cn("text-[20px] font-semibold tabular-nums", tone === "warn" ? "text-warn" : "text-ink")}>{value}</p>
      <p className="truncate text-[11px] text-ink-faint" title={hint}>
        {hint}
      </p>
    </div>
  );
}

function SessionTable({ sessions, total, onPick }: { sessions: SessionGroup[]; total: number; onPick: (g: SessionGroup) => void }) {
  const { rows, pager } = usePaged(sessions, 10);
  return (
    <Card title={tr("Por sesión")} hint={tr("tocá una para ver solo su consumo")}>
      {sessions.length ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-meta">
            <thead>
              <tr className="border-b border-line text-left text-[11px] uppercase tracking-wide text-ink-faint">
                <th className="py-1.5 pr-2 font-medium">{tr("Sesión")}</th>
                <th className="px-2 py-1.5 font-medium">{tr("Equipo")}</th>
                <th className="px-2 py-1.5 text-right font-medium">{tr("Llamadas")}</th>
                <th className="px-2 py-1.5 font-medium">{tr("Tokens")}</th>
                <th className="px-2 py-1.5 text-right font-medium">{tr("Tiempo IA")}</th>
                <th className="py-1.5 pl-2 text-right font-medium">{tr("Créditos")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((g) => (
                <tr key={g.key} className="border-b border-line last:border-b-0">
                  <td className="max-w-[280px] py-1.5 pr-2">
                    <button type="button" onClick={() => onPick(g)} className="block max-w-full truncate text-left text-ink hover:text-accent-text" title={g.label}>
                      {g.label}
                    </button>
                    <span className="flex items-center gap-2 text-[11px] text-ink-faint">
                      {g.to ? new Date(g.to).toLocaleString(intlLocale(), { dateStyle: "short", timeStyle: "short", hourCycle: "h23" }) : null}
                      <Link href={`/sessions/${g.key}`} className="text-accent hover:underline">
                        {tr("Ver la sesión")}
                      </Link>
                    </span>
                  </td>
                  <td className="px-2 py-1.5 text-ink-muted">{g.team ?? "—"}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-ink-muted">{g.calls}</td>
                  <td className="px-2 py-1.5">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-surface-sunk">
                        <div className="h-full rounded-full bg-accent" style={{ width: `${total ? (g.tokens.total / total) * 100 : 0}%` }} />
                      </div>
                      <span className="tabular-nums text-ink-muted">{g.withTokens ? compact(g.tokens.total) : tr("sin dato")}</span>
                    </div>
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-ink-muted">{g.durationMs ? duration(g.durationMs) : "—"}</td>
                  <td className="py-1.5 pl-2 text-right tabular-nums text-ink-muted">{creditsText(g.credits)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty />
      )}
      <Pager {...pager} label={tr("Páginas de sesiones")} className="mt-3 border-t border-line pt-3" />
    </Card>
  );
}

/** El detalle de una llamada: todo lo que se sabe de ella y lo que su herramienta no informa. */
function CallDialog({ call: c, onClose }: { call: Call | null; onClose: () => void }) {
  return (
    <Dialog open={Boolean(c)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl border border-line sm:max-w-2xl">
        {c ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <ToolIcon tool={c.tool as Tool} size={18} /> {toolName(c.tool)}
                {c.model ? <span className="font-mono text-meta font-normal text-ink-muted">{c.model}</span> : null}
              </DialogTitle>
              <DialogDescription>
                {SOURCE_LABEL[c.source] ?? c.source}
                {c.role ? ` · ${c.role}` : ""}
                {c.task ? ` · ${c.task}` : ""} · {new Date(c.at).toLocaleString(intlLocale(), { hourCycle: "h23" })}
                {c.ok === false ? " " + tr("· terminó con error") : ""}
                {c.fallback ? " " + tr("· respaldo de otra herramienta") : ""}
              </DialogDescription>
            </DialogHeader>
            <p className="truncate text-meta text-ink-muted" title={c.refLabel ?? ""}>
              {c.refLabel}
              {c.source === "sesion" || c.source === "chat-rol" || c.source === "despacho" ? (
                <Link href={`/sessions/${c.ref}`} className="ml-2 text-accent hover:underline" onClick={onClose}>
                  {tr("Ver la sesión")}
                </Link>
              ) : null}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded border border-line p-3">
                <p className="mb-2 text-meta font-medium text-ink">{tr("Tokens")}</p>
                {c.hasTokens ? (
                  <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-meta">
                    {(
                      [
                        [tr("Entrada (sin caché)"), c.tokens.input],
                        [tr("Caché leída"), c.tokens.cacheRead],
                        [tr("Caché escrita"), c.tokens.cacheWrite],
                        [tr("Salida"), c.tokens.output],
                        [" " + tr("de eso, razonamiento"), c.tokens.reasoning],
                      ] as const
                    ).map(([k, v]) => (
                      <div key={k} className="contents">
                        <dt className="text-ink-muted">{k}</dt>
                        <dd className="text-right tabular-nums text-ink">{full(v)}</dd>
                      </div>
                    ))}
                    <dt className="border-t border-line pt-1 font-medium text-ink">{tr("Total")}</dt>
                    <dd className="border-t border-line pt-1 text-right font-medium tabular-nums text-ink">{full(c.tokens.total)}</dd>
                  </dl>
                ) : (
                  <p className="text-meta text-ink-faint">{toolName(c.tool)} {tr("no informa tokens.")}</p>
                )}
              </div>
              <div className="rounded border border-line p-3">
                <p className="mb-2 text-meta font-medium text-ink">{tr("Créditos y tiempo")}</p>
                <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-meta">
                  {c.credits.map((x) => (
                    <div key={x.unit} className="contents">
                      <dt className="text-ink-muted">{x.unit}</dt>
                      <dd className="text-right tabular-nums text-ink">{x.amount.toFixed(3)}</dd>
                    </div>
                  ))}
                  <dt className="text-ink-muted">{tr("Cómo paga")}</dt>
                  <dd className="text-right text-ink">{c.auth === "plan" ? tr("con el plan") : c.auth === "api" ? tr("por uso (API)") : c.auth === "local" ? tr("local (gratis)") : tr("no lo informa")}</dd>
                  {c.durationMs ? (
                    <>
                      <dt className="text-ink-muted">{tr("Duración del paso")}</dt>
                      <dd className="text-right tabular-nums text-ink">{duration(c.durationMs)}</dd>
                    </>
                  ) : null}
                  {c.apiDurationMs ? (
                    <>
                      <dt className="text-ink-muted">{tr("Tiempo del modelo")}</dt>
                      <dd className="text-right tabular-nums text-ink">{duration(c.apiDurationMs)}</dd>
                    </>
                  ) : null}
                  {c.contextPct !== null ? (
                    <>
                      <dt className="text-ink-muted">{tr("Contexto usado")}</dt>
                      <dd className="text-right tabular-nums text-ink">{c.contextPct.toFixed(1)}%</dd>
                    </>
                  ) : null}
                  {c.lines ? (
                    <>
                      <dt className="text-ink-muted">{tr("Líneas de código")}</dt>
                      <dd className="text-right tabular-nums text-ink">
                        +{c.lines.added} −{c.lines.removed}
                      </dd>
                    </>
                  ) : null}
                </dl>
              </div>
            </div>
            {c.models.length > 1 ? (
              <div className="rounded border border-line p-3">
                <p className="mb-2 text-meta font-medium text-ink">{tr("Por modelo")}</p>
                <table className="w-full text-meta">
                  <tbody>
                    {c.models.map((m) => (
                      <tr key={m.model}>
                        <td className="py-0.5 font-mono text-[11px] text-ink">{m.model}</td>
                        <td className="py-0.5 text-right tabular-nums text-ink-muted">{full(m.tokens.input + m.tokens.cacheRead + m.tokens.cacheWrite + m.tokens.output)} {tr("tokens")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            <p className="flex items-start gap-1.5 text-[11px] text-ink-faint">
              <Info size={12} className="mt-0.5 shrink-0" aria-hidden /> {tr("Datos leídos de la salida de")} {toolName(c.tool)} {tr("para esta llamada (")}{c.id}).
            </p>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
