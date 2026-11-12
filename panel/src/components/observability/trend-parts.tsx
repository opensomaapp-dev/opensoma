"use client";

import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Observability } from "@/lib/fs/observability-fs";
import { cn } from "@/lib/utils";
import { tr, intlLocale } from "@/i18n/text";

/**
 * Comparar con el período anterior y ver la tendencia por semana (src/run/observability.mjs: previousRange, headline,
 * trendByWeek). Responde «¿esto subió o bajó?» y «¿los ahorros (mapa, memoria, filtrar salidas) funcionan?».
 */
type Trend = Observability["trend"];

export type Delta = { text: string; tone: "good" | "bad" | "neutral"; title: string };

/**
 * Cuánto cambió un número frente al período anterior. `better`: si subir es bueno ("up"), malo ("down") o ninguna de
 * las dos (tokens, llamadas: depende de cuánto se trabajó). `points`: para porcentajes (caché, retrabajo), la diferencia
 * en puntos y no el % del %.
 */
export function delta(cur: number | null | undefined, prev: number | null | undefined, days: number, { better, points = false }: { better?: "up" | "down"; points?: boolean } = {}): Delta | null {
  if (cur === null || cur === undefined || prev === null || prev === undefined) return null;
  const title = tr("frente a los {days} días anteriores", { days });
  let diff: number;
  let text: string;
  if (points) {
    diff = (cur - prev) * 100;
    if (Math.abs(diff) < 0.5) return { text: "igual", tone: "neutral", title };
    text = tr("{v1}{v2} pts", { v1: diff > 0 ? "+" : "−", v2: Math.abs(Math.round(diff)) });
  } else {
    if (!prev) return cur ? { text: "nuevo", tone: "neutral", title } : null;
    diff = (cur - prev) / prev;
    if (Math.abs(diff) < 0.005) return { text: "igual", tone: "neutral", title };
    const p = Math.abs(diff) >= 10 ? `×${(cur / prev).toFixed(0)}` : `${diff > 0 ? "+" : "−"}${Math.abs(Math.round(diff * 100))}%`;
    text = p;
  }
  const up = diff > 0;
  const tone = !better ? "neutral" : (better === "up") === up ? "good" : "bad";
  return { text, tone, title };
}

export function DeltaBadge({ d }: { d: Delta | null }) {
  if (!d) return null;
  return (
    <span
      className={cn("shrink-0 rounded px-1.5 text-[11px] font-medium tabular-nums", d.tone === "good" ? "bg-ok-tint text-ok" : d.tone === "bad" ? "bg-danger-tint text-danger" : "bg-neutral-tint text-ink-muted")}
      title={d.title}
    >
      {d.text}
    </span>
  );
}

const compact = (n: number) => new Intl.NumberFormat(intlLocale(), { notation: "compact", maximumFractionDigits: n < 1e4 ? 0 : 1 }).format(n);
const weekLabel = (w: string) => `${w.slice(8)}/${w.slice(5, 7)}`;
const COLOR = { tokens: "#60a5fa", rework: "#f472b6", reread: "#fbbf24", big: "#f87171" };

function Tip({ active, payload, label, format }: { active?: boolean; payload?: { name?: string; value?: number | null; color?: string }[]; label?: string; format: (v: number) => string }) {
  if (!active || !payload?.length) return null;
  const rows = payload.filter((p) => p.value !== null && p.value !== undefined);
  if (!rows.length) return null;
  return (
    <div className="rounded border border-line bg-popover px-3 py-2 text-meta shadow-float">
      <p className="mb-1 font-medium text-ink">{label}</p>
      {rows.map((p, i) => (
        <p key={i} className="flex items-center gap-2 text-ink-muted">
          <span className="size-2 rounded-sm" style={{ background: p.color }} />
          <span className="text-ink">{p.name}</span>
          <span className="ml-auto pl-3 tabular-nums">{format(p.value ?? 0)}</span>
        </p>
      ))}
    </div>
  );
}

/**
 * ¿Funcionan los ahorros? Tres gráficos chicos por semana (o por día, si todas las sesiones caen en una misma semana).
 * Cada barra o punto es una semana (o un día): si después de un cambio baja, el cambio sirvió.
 */
export function SavingsTrend({ trend }: { trend: Trend }) {
  const daily = trend.unit === "dia";
  const per = daily ? tr("día") : "semana";
  const data = trend.rows.map((w) => ({
    week: daily ? weekLabel(w.week) : `sem. ${weekLabel(w.week)}`,
    tokensPerDone: w.tokensPerDone,
    rework: w.reworkShare === null ? null : Math.round(w.reworkShare * 1000) / 10,
    reread: w.rereadShare === null ? null : Math.round(w.rereadShare * 1000) / 10,
    big: w.bigOutputs,
  }));
  return (
    <section className="rounded-container border border-line bg-panel p-4" aria-label={tr("Tendencia por semana")}>
      <div className="mb-3 flex flex-wrap items-baseline gap-2">
        <h2 className="text-[15px] font-semibold text-ink">{tr("¿Funcionan los ahorros?")}</h2>
        <span className="text-meta text-ink-faint">
          {tr("por")} {per}{tr(": si después de un cambio (en el equipo, en una skill, en una verificación) estos números bajan, el cambio sirvió")}
        </span>
      </div>
      {daily && data.length ? (
        <p className="mb-3 text-meta text-ink-muted">
          {tr("Por ahora por día: todas las sesiones del período son de la misma semana. Cuando haya sesiones en más de una semana, pasa a mostrar una barra por semana.")}
        </p>
      ) : null}
      {data.length < 2 ? (
        <p className="text-meta text-ink-muted">
          {data.length
            ? tr("Todas las sesiones del período son del mismo día: la tendencia aparece cuando haya sesiones en al menos dos días distintos.")
            : tr("No hay sesiones en el período.")}
        </p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          <Mini title={tr("Tokens por tarea terminada")} hint={tr("lo que cuesta sacar una tarea")}>
            <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#8883" />
              <XAxis dataKey="week" tick={{ fontSize: 11 }} stroke="#888" />
              <YAxis tickFormatter={compact} tick={{ fontSize: 11 }} stroke="#888" width={44} />
              <Tooltip content={<Tip format={(v) => tr("{v} tokens", { v: compact(v) })} />} cursor={{ fill: "#8881" }} />
              <Bar dataKey={"tokensPerDone"} name={tr("Por tarea terminada")} fill={COLOR.tokens} maxBarSize={32} />
            </BarChart>
          </Mini>
          <Mini title={tr("Retrabajo y relecturas")} hint={tr("% del consumo que fue repetir · % de lecturas de algo ya leído en la sesión")}>
            <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#8883" />
              <XAxis dataKey="week" tick={{ fontSize: 11 }} stroke="#888" />
              <YAxis tickFormatter={(v) => `${v}%`} tick={{ fontSize: 11 }} stroke="#888" width={40} domain={[0, "auto"]} />
              <Tooltip content={<Tip format={(v) => `${v.toLocaleString(intlLocale())}%`} />} />
              <Line type="monotone" dataKey="rework" name="Retrabajo" stroke={COLOR.rework} strokeWidth={2} dot={{ r: 3 }} connectNulls />
              <Line type="monotone" dataKey="reread" name="Relecturas" stroke={COLOR.reread} strokeWidth={2} dot={{ r: 3 }} connectNulls />
            </LineChart>
          </Mini>
          <Mini title={tr("Salidas gigantes")} hint={tr("comandos que le devolvieron más de 100 KB a un agente")}>
            <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#8883" />
              <XAxis dataKey="week" tick={{ fontSize: 11 }} stroke="#888" />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} stroke="#888" width={32} />
              <Tooltip content={<Tip format={(v) => `${v}`} />} cursor={{ fill: "#8881" }} />
              <Bar dataKey="big" name="Salidas gigantes" fill={COLOR.big} maxBarSize={32} />
            </BarChart>
          </Mini>
        </div>
      )}
    </section>
  );
}

function Mini({ title, hint, children }: { title: string; hint: string; children: React.ReactElement }) {
  return (
    <div className="min-w-0">
      <p className="text-ui font-medium text-ink">{title}</p>
      <p className="mb-2 truncate text-[11px] text-ink-faint" title={hint}>
        {hint}
      </p>
      <div className="h-44">
        <ResponsiveContainer width="100%" height="100%">
          {children}
        </ResponsiveContainer>
      </div>
    </div>
  );
}
