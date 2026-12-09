import { useLayoutEffect, useRef, useState } from "react";
import { tr } from "@/i18n/text";
import { pathKey, sum, type Board, type Field, type View } from "./data";
import { BarList, Credits, periodLine } from "./Dashboard";
import { compact, shortDay, whole } from "./format";
import { Card, CardTitle, Dot, Faint, Segmented, useTip } from "./ui";
import type { Recent } from "./studio";

type SetView = (changes: Partial<View>) => void;

/** El ancho de una caja, al día: los gráficos por día se dibujan al ancho de su tarjeta. */
export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(() => setWidth(node.clientWidth));
    observer.observe(node);
    setWidth(node.clientWidth);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Escala «redonda» para el eje: pasos de 1, 2 o 5 por potencia de 10. */
function roundScale(max: number, lines: number) {
  const raw = Math.max(max / lines, 1e-9);
  const p = 10 ** Math.floor(Math.log10(raw));
  const m = raw / p;
  const step = (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
  return { step, top: Math.ceil(max / step) * step };
}

export type Series = { name: string; color: string; values: number[] };

/**
 * Barras por día, apiladas: una parte por serie. `tip(i)` arma el cartelito del día; `reference` dibuja una línea
 * punteada (un promedio).
 */
export function DayBars({
  days,
  series,
  height,
  label,
  lines = 4,
  minStep = 0,
  reference,
  tip,
}: {
  days: string[];
  series: Series[];
  height: number;
  label: string;
  lines?: number;
  minStep?: number;
  reference?: number;
  tip: (i: number) => [string, [string, string, string][]];
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const tooltip = useTip();
  const W = Math.max(320, width);
  const H = height;
  const left = 46,
    bottom = 22,
    top = 8;
  const totals = days.map((_, i) => series.reduce((a, s) => a + s.values[i], 0));
  const scale = roundScale(Math.max(...totals, 1), lines);
  const step = Math.max(minStep, scale.step);
  const ceiling = Math.ceil(Math.max(...totals, 1) / step) * step;
  const y = (v: number) => top + (H - top - bottom) * (1 - v / ceiling);
  const w = (W - left) / days.length;
  // Las fechas del eje, cada tanto, para que no se encimen
  const every = Math.ceil(days.length / Math.max(2, Math.floor((W - left) / 70)));
  const guides: number[] = [];
  for (let v = 0; v <= ceiling + 1e-9; v += step) guides.push(v);
  return (
    <div ref={ref} style={{ height: H }}>
      {width ? (
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="block size-full text-[11px]">
          {guides.map((v) => (
            <g key={v}>
              <line x1={left} x2={W} y1={y(v)} y2={y(v)} className="stroke-line" />
              <text x={left - 8} y={y(v) + 4} textAnchor="end" className="fill-ink-faint">
                {compact(v)}
              </text>
            </g>
          ))}
          {reference ? <line x1={left} x2={W} y1={y(reference)} y2={y(reference)} className="stroke-accent opacity-70" strokeDasharray="4 4" /> : null}
          {days.map((d, i) => {
            const x = left + i * w;
            return (
              <g key={d}>
                {series.map((s, n) => {
                  const v = s.values[i];
                  if (!v) return null;
                  // Cada parte arranca donde terminan las de abajo
                  const from = series.slice(0, n).reduce((a, x) => a + x.values[i], 0);
                  return <rect key={s.name} x={x + w * 0.18} width={Math.max(1, w * 0.64)} y={y(from + v)} height={Math.max(0, y(from) - y(from + v))} fill={s.color} rx={from ? 0 : 2} />;
                })}
                {(days.length - 1 - i) % every === 0 ? (
                  <text x={x + w / 2} y={H - 6} textAnchor="middle" className="fill-ink-faint">
                    {shortDay(d)}
                  </text>
                ) : null}
                <rect x={x} y={top} width={w} height={H - top - bottom} className="fill-transparent hover:fill-ink/5" onMouseMove={(e) => tooltip.show(e, ...tip(i))} onMouseLeave={tooltip.hide} />
              </g>
            );
          })}
        </svg>
      ) : null}
    </div>
  );
}

export type Slice = {
  key: string;
  name: string;
  value: number;
  color: string;
  onClick?: () => void;
};

/** Torta con el total en el centro y su leyenda al lado. `format`: cómo se escribe cada valor. */
export function Donut({ slices, unit, format = whole, legendValue = true }: { slices: Slice[]; unit: string; format?: (n: number) => string; legendValue?: boolean }) {
  const tooltip = useTip();
  const total = slices.reduce((a, x) => a + x.value, 0);
  const R = 52;
  const C = 2 * Math.PI * R;
  // Dónde empieza cada porción: la suma de las anteriores
  const starts = slices.map((_, i) => slices.slice(0, i).reduce((a, x) => a + (x.value / total) * C, 0));
  const share = (v: number) => `${Math.round((v / total) * 100)}%`;
  return (
    <div className="flex flex-wrap items-center gap-5">
      <svg viewBox="0 0 132 132" role="img" aria-label={unit} className="size-[132px] shrink-0">
        <circle cx={66} cy={66} r={R} fill="none" strokeWidth={16} className="stroke-surface-sunk" />
        {slices.map((x, i) => {
          const length = (x.value / total) * C;
          const from = starts[i];
          return (
            <circle
              key={x.key}
              cx={66}
              cy={66}
              r={R}
              fill="none"
              stroke={x.color}
              strokeWidth={16}
              // Una rendija entre porciones cuando hay más de una
              strokeDasharray={`${Math.max(0, length - (slices.length > 1 ? 1.5 : 0))} ${C}`}
              strokeDashoffset={-from}
              transform="rotate(-90 66 66)"
              className={x.onClick ? "cursor-pointer" : undefined}
              onClick={x.onClick}
              onMouseMove={(e) => tooltip.show(e, x.name, [[x.color, unit, `${format(x.value)} · ${share(x.value)}`]])}
              onMouseLeave={tooltip.hide}
            />
          );
        })}
        <text x={66} y={66} textAnchor="middle" className="fill-ink text-[18px] font-semibold">
          {format(total)}
        </text>
        <text x={66} y={82} textAnchor="middle" className="fill-ink-faint text-[10px]">
          {unit}
        </text>
      </svg>
      <div className="grid min-w-36 flex-1 gap-1.5 text-meta">
        {slices.map((x) => (
          <div key={x.key} className="flex items-center gap-2">
            <Dot color={x.color} />
            <span className="min-w-0 flex-1 truncate text-ink">{x.name}</span>
            <span className="text-ink-muted tabular-nums">{legendValue ? `${format(x.value)} · ${share(x.value)}` : share(x.value)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const Empty = ({ children, height }: { children: string; height?: number }) => (
  <div className="flex items-center justify-center text-meta text-ink-faint" style={{ height }}>
    {children}
  </div>
);

/** Series del gráfico por día: una por proyecto o por herramienta (según «apilar»), con los filtros aplicados. */
function seriesByDay(b: Board, field: Field): Series[] {
  const index = new Map(b.days.map((d, i) => [d, i]));
  const byTool = b.view.apilar === "herramienta";
  const m = new Map<string, Series>();
  for (const f of b.rows()) {
    const i = index.get(f.d);
    if (i === undefined) continue;
    const k = byTool ? f.t : pathKey(f.r.path);
    if (!m.has(k))
      m.set(k, {
        name: byTool ? b.toolName(f.t) : f.r.name,
        color: byTool ? b.toolColor(f.t) : b.colorOf(f.r),
        values: b.days.map(() => 0),
      });
    m.get(k)!.values[i] += f[field];
  }
  const total = (s: Series) => s.values.reduce((a, v) => a + v, 0);
  return [...m.values()].filter((s) => total(s) > 0).sort((x, y) => total(y) - total(x));
}

// ── Consumo de IA por día ────────────────────────────────────────────────────
export function DailyUse({ b, setView }: { b: Board; setView: SetView }) {
  // Si con estos filtros nadie informa tokens (Kiro, Kilo…), se ven las llamadas por día
  let unit: "tokens" | "llamadas" = "tokens";
  let series = b.loaded ? seriesByDay(b, "tok") : [];
  if (b.loaded && !series.length) {
    unit = "llamadas";
    series = seriesByDay(b, "calls");
  }
  const unitText = unit === "tokens" ? tr("tokens") : tr("llamadas");
  const totals = b.days.map((_, i) => series.reduce((a, s) => a + s.values[i], 0));
  return (
    <Card>
      <CardTitle
        title={tr("Consumo de IA por día")}
        sub={periodLine(b, tr("Tokens"))}
        right={
          <Segmented
            small
            label={tr("Apilar por")}
            value={b.view.apilar}
            onChange={(apilar) => setView({ apilar })}
            options={[
              ["proyecto", tr("Por proyecto")],
              ["herramienta", tr("Por herramienta")],
            ]}
          />
        }
      />
      <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-meta text-ink-muted">
        {unit === "llamadas" && series.length ? <span className="text-warn">{tr("Llamadas por día: estas herramientas no informan tokens")}</span> : null}
        {series.map((s) => (
          <span key={s.name} className="inline-flex items-center gap-1.5">
            <Dot color={s.color} />
            {s.name}
          </span>
        ))}
      </div>
      {!b.loaded ? (
        <Empty height={260}>{tr("Calculando el consumo…")}</Empty>
      ) : !series.length ? (
        <Empty height={260}>{tr("Sin consumo de IA con estos filtros.")}</Empty>
      ) : (
        <DayBars
          days={b.days}
          series={series}
          height={260}
          label={tr("Tokens por día, {period}", { period: b.periodText })}
          tip={(i) => [`${shortDay(b.days[i])} · ${compact(totals[i])} ${unitText}`, series.filter((s) => s.values[i]).map((s) => [s.color, s.name, compact(s.values[i])])]}
        />
      )}
    </Card>
  );
}

// ── Reparto por herramienta ──────────────────────────────────────────────────
export function ToolShare({ b, setView }: { b: Board; setView: SetView }) {
  const rows = b.rows();
  const field = rows.some((f) => f.tok > 0) ? "tok" : "calls";
  const m = new Map<string, number>();
  for (const f of rows) m.set(f.t, (m.get(f.t) ?? 0) + f[field]);
  const list = [...m].filter(([, v]) => v > 0).sort((x, y) => y[1] - x[1]);
  return (
    <Card>
      <CardTitle title={tr("Reparto por herramienta")} sub={periodLine(b, tr("Tokens"))} />
      {!b.loaded ? (
        <Faint>{tr("Calculando…")}</Faint>
      ) : !list.length ? (
        <Faint>{tr("Sin consumo con estos filtros.")}</Faint>
      ) : (
        <Donut
          unit={field === "tok" ? tr("tokens") : tr("llamadas")}
          format={compact}
          legendValue={false}
          slices={list.map(([id, v]) => ({
            key: id,
            name: b.toolName(id),
            value: v,
            color: b.toolColor(id),
            onClick: () => setView({ herramientas: [id] }),
          }))}
        />
      )}
    </Card>
  );
}

// ── Por proyecto: barras y créditos usados (sumados por unidad), con los filtros ──
export function ByProject({ b }: { b: Board }) {
  const rows = b.rows();
  const field = rows.some((f) => f.tok > 0) ? "tok" : "calls";
  const by = new Map<Recent, number>();
  for (const f of rows) by.set(f.r, (by.get(f.r) ?? 0) + f[field]);
  const list = [...by].sort((x, y) => y[1] - x[1]);
  const max = Math.max(...list.map((x) => x[1]), 1);
  const sessions = (r: Recent) => (b.overviewOf(r)?.runs ?? []).filter((x) => x.day && x.day >= b.days[0]).length;
  return (
    <Card>
      <CardTitle title={tr("Por proyecto")} sub={periodLine(b, tr("Tokens y créditos"))} />
      {!b.loaded ? (
        <Faint>{tr("Calculando…")}</Faint>
      ) : !list.length ? (
        <Faint>{tr("Sin consumo con estos filtros.")}</Faint>
      ) : (
        <>
          <BarList
            rows={list.map(([r, v]) => ({
              key: r.path,
              name: [<Dot key="d" color={b.colorOf(r)} />, r.name],
              value: `${compact(v)}${field === "calls" ? ` ${tr("llamadas")}` : ""} · ${tr("{n} ses.", { n: sessions(r) })}`,
              pct: (v / max) * 100,
              color: b.colorOf(r),
            }))}
          />
          <div className="mt-4">
            <Credits cred={sum(rows).cred} title={tr("Créditos · {period}", { period: b.periodShort })} />
          </div>
        </>
      )}
    </Card>
  );
}
