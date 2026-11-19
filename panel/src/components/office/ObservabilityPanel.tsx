"use client";

import { useState } from "react";
import Link from "next/link";
import { Activity, ExternalLink, Gauge, ListChecks, ShieldCheck } from "lucide-react";
import { DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { OfficeWorld } from "@/lib/office/engine";
import { compact, duration, type OfficeStats } from "@/lib/office/stats";
import { AgentAvatar } from "./AgentAvatar";
import { HOLO, HOLO_BOX, HoloDialog } from "./holo";
import { tr } from "@/i18n/text";

/*
 * El detalle de las pantallas de observabilidad de la pared, como un holograma (el mismo estilo que el pizarrón y la
 * ficha de los agentes): consumo, tareas y calidad de la sesión, con gráficos y tablas. Los datos son los de la
 * pantalla Observabilidad para esta sesión (en la demo, inventados). Solo muestra.
 */

export type Panel = "consumo" | "tareas" | "calidad";

const TABS: { id: Panel; label: string; icon: typeof Gauge }[] = [
  { id: "consumo", label: tr("Consumo"), icon: Gauge },
  { id: "tareas", label: tr("Tareas"), icon: ListChecks },
  { id: "calidad", label: tr("Calidad"), icon: ShieldCheck },
];

const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);

export function PanelObservabilidad({
  world,
  stats,
  panel,
  open,
  onOpenChange,
  onClosed,
  onOpenTask,
}: {
  world: OfficeWorld;
  stats: OfficeStats | null;
  /** La pestaña con la que abre (la pantalla que se tocó). */
  panel: Panel;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onClosed?: () => void;
  onOpenTask: (id: string) => void;
}) {
  // La pestaña elegida; al abrir desde otra pantalla, arranca en esa
  const [tab, setTab] = useState<Panel>(panel);
  const [from, setFrom] = useState(panel);
  if (panel !== from) {
    setFrom(panel);
    setTab(panel);
  }
  return (
    <HoloDialog id="observabilidad" open={open} onOpenChange={onOpenChange} onOpenChangeComplete={(o) => !o && onClosed?.()} width="w-[min(1100px,calc(100vw-2rem))]">
      <header className="flex flex-wrap items-end gap-3 px-6 py-4 pr-14" style={{ borderBottom: `1px solid ${HOLO.soft}` }}>
        <div className="min-w-0 flex-1">
          <DialogTitle className="oficina-holo-glow flex items-center gap-2 text-[17px] font-semibold tracking-wide" style={{ color: HOLO.text }}>
            <Activity size={16} aria-hidden /> {tr("Observabilidad de la sesión")}
          </DialogTitle>
          <DialogDescription className="truncate text-meta" style={{ color: HOLO.muted }}>
            {world.title}
            {stats && !stats.real ? " " + tr("· demo: números inventados") : ""}
          </DialogDescription>
        </div>
        <div className="inline-flex rounded-md p-0.5" style={{ border: `1px solid ${HOLO.soft}` }} role="tablist" aria-label={tr("Qué mirar")}>
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={cn("inline-flex h-7 items-center gap-1.5 rounded px-3 text-meta", tab === id ? "font-semibold" : "opacity-70 hover:opacity-100")}
              style={tab === id ? { background: "rgba(47, 111, 237,0.16)", color: HOLO.text, boxShadow: "0 0 10px rgba(47, 111, 237,.25)" } : { color: HOLO.text }}
            >
              <Icon size={13} aria-hidden /> {label}
            </button>
          ))}
        </div>
      </header>

      <div className="oficina-holo-scroll oficina-holo-item relative min-h-0 flex-1 overflow-y-auto p-6" key={tab}>
        {!stats ? (
          <p className="py-10 text-center text-ui" style={{ color: HOLO.muted }}>
            {tr("Leyendo el consumo de la sesión…")}
          </p>
        ) : tab === "consumo" ? (
          <Consumo world={world} stats={stats} />
        ) : tab === "tareas" ? (
          <Tareas world={world} stats={stats} onOpenTask={onOpenTask} />
        ) : (
          <Calidad world={world} stats={stats} />
        )}
        <Link href="/observability" className="mt-5 inline-flex items-center gap-1 text-meta hover:underline" style={{ color: HOLO.text }}>
          {tr("Ver la observabilidad completa del proyecto")} <ExternalLink size={12} aria-hidden />
        </Link>
      </div>
    </HoloDialog>
  );
}

function Consumo({ world, stats }: { world: OfficeWorld; stats: OfficeStats }) {
  const maxRole = Math.max(1, ...stats.byRole.map((r) => r.tokens));
  return (
    <div className="flex flex-col gap-5">
      {world.gauge.alert && (
        <p className="rounded-md p-3 text-ui" style={{ border: "1px solid #d64545", background: "rgba(214, 69, 69,0.1)", color: "#b3261e" }}>
          {world.gauge.alert}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-4">
        <Card label={tr("Tokens")} value={compact(stats.tokens)} />
        <Card label={tr("Llamadas a la IA")} value={String(stats.calls)} />
        <Card label={tr("Tiempo de IA")} value={stats.aiTimeMs ? duration(stats.aiTimeMs) : "—"} />
        <Card label={tr("Leído de caché")} value={pct(stats.cacheHitRate)} hint={tr("de lo que se mandó a la IA")} />
      </div>
      <Section title={tr("Cómo creció el consumo")}>
        <AreaChart values={stats.timeline} />
      </Section>
      <Section title={tr("Por agente")}>
        <Table head={[tr("Agente"), tr("Tokens"), tr("Pasos"), tr("Errores"), tr("Tiempo por paso"), tr("Retrabajo")]}>
          {stats.byRole.map((r) => (
            <tr key={r.role}>
              <td>
                <span className="flex items-center gap-2">
                  <AgentAvatar world={world} role={r.role} size={30} /> {r.role}
                </span>
              </td>
              <td>
                <Bar value={r.tokens} max={maxRole} label={compact(r.tokens)} />
              </td>
              <td className="tabular-nums">{r.steps}</td>
              <td className="tabular-nums" style={{ color: r.failed ? "#d64545" : undefined }}>
                {r.failed}
              </td>
              <td className="tabular-nums">{r.avgMs === null ? "—" : duration(r.avgMs)}</td>
              <td className="tabular-nums" style={{ color: r.rework ? "#b7791f" : undefined }}>
                {r.rework}
              </td>
            </tr>
          ))}
        </Table>
      </Section>
      {stats.byTool.length > 0 && (
        <Section title={tr("Por herramienta")}>
          <Table head={[tr("Herramienta"), tr("Tokens"), tr("Llamadas")]}>
            {stats.byTool.map((t) => (
              <tr key={t.tool}>
                <td>{t.tool}</td>
                <td>
                  <Bar value={t.tokens} max={Math.max(1, ...stats.byTool.map((x) => x.tokens))} label={compact(t.tokens)} />
                </td>
                <td className="tabular-nums">{t.calls}</td>
              </tr>
            ))}
          </Table>
        </Section>
      )}
    </div>
  );
}

function Tareas({ world, stats, onOpenTask }: { world: OfficeWorld; stats: OfficeStats; onOpenTask: (id: string) => void }) {
  const total = Object.keys(world.tasks).length;
  const done = Object.values(world.tasks).filter((s) => s === "done").length;
  const doneRows = stats.tasks.filter((t) => t.done);
  const perDone = doneRows.length ? doneRows.reduce((a, t) => a + t.tokens, 0) / doneRows.length : null;
  const max = Math.max(1, ...stats.tasks.map((t) => t.tokens));
  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <Card label={tr("Hechas")} value={`${done} de ${total}`} hint={total ? tr("{v1}% de avance", { v1: Math.round((done / total) * 100) }) : undefined} />
        <Card label={tr("Tokens por tarea hecha")} value={perDone === null ? "—" : compact(perDone)} hint={tr("lo que cuesta, en promedio, sacar una")} />
        <Card label={tr("Tiempo en tareas")} value={duration(stats.tasks.reduce((a, t) => a + t.durationMs, 0))} />
      </div>
      <Section title={tr("Lo que consumió cada tarea (tocá una para verla en el pizarrón)")}>
        {stats.tasks.length === 0 ? (
          <p className="text-ui" style={{ color: HOLO.muted }}>
            {tr("Todavía no hay consumo por tarea.")}
          </p>
        ) : (
          <Table head={[tr("Tarea"), tr("Tokens"), tr("Tiempo"), tr("Pasos"), tr("Retrabajo"), tr("Errores"), tr("Estado")]}>
            {stats.tasks.map((t) => (
              <tr key={t.task} className="cursor-pointer hover:bg-[rgba(47, 111, 237,0.08)]" onClick={() => onOpenTask(t.task)}>
                <td>
                  <span className="font-mono text-[11px]" style={{ color: "#1d74d6" }}>
                    {t.task}
                  </span>
                  <span className="block max-w-[260px] truncate">{t.title ?? world.taskInfo[t.task]?.title ?? ""}</span>
                </td>
                <td>
                  <Bar value={t.tokens} max={max} label={compact(t.tokens)} color={t.done ? "#3fb67a" : t.failed ? "#e0644f" : "#5fb3ff"} />
                </td>
                <td className="tabular-nums">{duration(t.durationMs)}</td>
                <td className="tabular-nums">{t.steps}</td>
                <td className="tabular-nums" style={{ color: t.rework ? "#b7791f" : undefined }}>
                  {t.rework}
                </td>
                <td className="tabular-nums" style={{ color: t.failed ? "#d64545" : undefined }}>
                  {t.failed}
                </td>
                <td style={{ color: t.done ? "#1f9d57" : HOLO.muted }}>{t.done ? tr("Hecha") : tr("En camino")}</td>
              </tr>
            ))}
          </Table>
        )}
      </Section>
    </div>
  );
}

function Calidad({ world, stats }: { world: OfficeWorld; stats: OfficeStats }) {
  const roles = stats.byRole.filter((r) => r.failed || r.rework);
  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-3 sm:grid-cols-4">
        <Card label={tr("Pruebas")} value={`✓ ${world.checks.ok}  ✗ ${world.checks.fail}`} hint={tr("verificaciones que pasaron y fallaron")} />
        <Card label={tr("Pasos con error")} value={String(stats.failed)} hint={stats.calls ? tr("{v1}% de las llamadas", { v1: Math.round((stats.failed / stats.calls) * 100) }) : undefined} />
        <Card label={tr("Retrabajo")} value={pct(stats.rework.share)} hint={tr("{steps} paso(s) repetidos", { steps: stats.rework.steps })} />
        <Card label={tr("Salidas gigantes")} value={String(stats.bigOutputs.count)} hint={tr("comandos que devolvieron demasiado")} />
      </div>
      <Section title={tr("Errores y retrabajo por agente")}>
        {roles.length === 0 ? (
          <p className="text-ui" style={{ color: "#1f9d57" }}>
            {tr("Ningún agente tuvo errores ni tuvo que rehacer pasos.")}
          </p>
        ) : (
          <Table head={[tr("Agente"), tr("Pasos"), tr("Errores"), tr("Retrabajo")]}>
            {roles.map((r) => (
              <tr key={r.role}>
                <td>
                  <span className="flex items-center gap-2">
                    <AgentAvatar world={world} role={r.role} size={30} /> {r.role}
                  </span>
                </td>
                <td className="tabular-nums">{r.steps}</td>
                <td className="tabular-nums" style={{ color: r.failed ? "#d64545" : undefined }}>
                  {r.failed}
                </td>
                <td className="tabular-nums" style={{ color: r.rework ? "#b7791f" : undefined }}>
                  {r.rework}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Section>
      {stats.bigOutputs.top.length > 0 && (
        <Section title={tr("Comandos con salidas gigantes")}>
          <Table head={[tr("Comando"), tr("Veces"), tr("Tamaño")]}>
            {stats.bigOutputs.top.map((g) => (
              <tr key={g.label}>
                <td className="font-mono text-[11px]">{g.label}</td>
                <td className="tabular-nums">{g.count}</td>
                <td className="tabular-nums">{compact(g.chars)} {tr("caracteres")}</td>
              </tr>
            ))}
          </Table>
        </Section>
      )}
    </div>
  );
}

// ── Piezas ───────────────────────────────────────────────────────────────────────────────────────────────────────

function Card({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-md p-3" style={HOLO_BOX}>
      <p className="text-meta" style={{ color: HOLO.muted }}>
        {label}
      </p>
      <p className="oficina-holo-glow mt-0.5 text-[22px] font-semibold tabular-nums" style={{ color: HOLO.text }}>
        {value}
      </p>
      {hint && (
        <p className="text-[11px]" style={{ color: HOLO.muted }}>
          {hint}
        </p>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h4 className="text-meta font-semibold uppercase tracking-wider" style={{ color: HOLO.muted }}>
        {title}
      </h4>
      {children}
    </section>
  );
}

/** Tabla del holograma, con desplazamiento si es larga. */
function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="oficina-holo-scroll max-h-80 overflow-auto rounded-md" style={HOLO_BOX}>
      <table className="w-full text-left text-ui [&_td]:px-3 [&_td]:py-1.5 [&_th]:px-3 [&_th]:py-2 [&_tr]:border-t [&_tr]:border-[rgba(47, 111, 237,0.1)]">
        <thead className="sticky top-0" style={{ background: "rgba(255, 255, 255, 0.95)" }}>
          <tr className="!border-t-0">
            {head.map((h) => (
              <th key={h} className="text-meta font-semibold" style={{ color: HOLO.muted }}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

/** Barra horizontal con su número. */
function Bar({ value, max, label, color = "#2f6fed" }: { value: number; max: number; label: string; color?: string }) {
  return (
    <span className="flex min-w-[140px] items-center gap-2">
      <span className="h-2 flex-1 overflow-hidden rounded-full" style={{ background: "rgba(47, 111, 237,0.1)" }}>
        <span className="block h-full rounded-full" style={{ width: `${Math.max(2, (value / max) * 100)}%`, background: color, boxShadow: `0 0 8px ${color}` }} />
      </span>
      <span className="w-14 text-right tabular-nums">{label}</span>
    </span>
  );
}

/** Gráfico de área de lo acumulado (tokens) a lo largo de la sesión. */
function AreaChart({ values }: { values: number[] }) {
  if (values.length < 2) {
    return (
      <p className="text-ui" style={{ color: HOLO.muted }}>
        {tr("Todavía no hay consumo para graficar.")}
      </p>
    );
  }
  const W = 600;
  const H = 140;
  const max = Math.max(1, ...values);
  const pts = values.map((v, i) => [(W * i) / (values.length - 1), H - 8 - ((H - 16) * v) / max] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  return (
    <div className="rounded-md p-3" style={HOLO_BOX}>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-36 w-full" preserveAspectRatio="none" role="img" aria-label={`Tokens acumulados: ${compact(values.at(-1) ?? 0)}`}>
        <defs>
          <linearGradient id="oficina-area" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#2f6fed" stopOpacity="0.45" />
            <stop offset="1" stopColor="#2f6fed" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((f) => (
          <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} stroke="rgba(47, 111, 237,0.12)" strokeWidth="1" />
        ))}
        <path d={`${line} L${W},${H} L0,${H} Z`} fill="url(#oficina-area)" />
        <path d={line} fill="none" stroke="#2f6fed" strokeWidth="2" style={{ filter: "drop-shadow(0 0 4px rgba(47, 111, 237,.8))" }} />
      </svg>
      <div className="mt-1 flex justify-between text-[11px]" style={{ color: HOLO.muted }}>
        <span>{tr("inicio de la sesión")}</span>
        <span>{compact(values.at(-1) ?? 0)} {tr("tokens")}</span>
      </div>
    </div>
  );
}
