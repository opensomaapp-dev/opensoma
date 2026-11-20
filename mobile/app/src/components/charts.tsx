import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { C, Radius, Space } from '@/constants/theme';
import { T, tap } from '@/components/ui';

/**
 * Gráficos del consumo de IA hechos con View (sin librerías nativas: andan en Expo Go). Barras apiladas por día,
 * barras horizontales, una mini curva y el selector de período.
 */

const dec = (x: number) => (x < 10 ? x.toFixed(1) : String(Math.round(x))).replace('.', ',').replace(/,0$/, '');
/** «286,7 M», «732,7 k», «42» */
export function compact(n: number) {
  const a = Math.abs(n);
  if (a >= 1e9) return `${dec(n / 1e9)} MM`;
  if (a >= 1e6) return `${dec(n / 1e6)} M`;
  if (a >= 1e4) return `${dec(n / 1e3)} k`;
  return int(n);
}
/** «12.345» */
export const int = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
/** «19 h 52 min», «3 min», «45 s» */
export function duration(ms: number) {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}
/** Créditos: «42 créditos de Kiro» (la unidad sin lo que va entre paréntesis) */
export const creditText = (c: { unit: string; amount: number }) => `${c.amount < 10 ? dec(c.amount) : int(c.amount)} ${c.unit.split(' (')[0]}`;
export const shortDay = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;

/** Selector de una opción entre pocas (período, por proyecto / por herramienta). */
export function Segmented<V extends string>({ value, options, onChange }: { value: V; options: { value: V; label: string }[]; onChange: (v: V) => void }) {
  return (
    <View style={{ flexDirection: 'row', backgroundColor: C.glass, borderRadius: Radius.pill, borderWidth: 1, borderColor: C.glassBorder, padding: 3 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => (tap(), onChange(o.value))}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            style={{ flex: 1, paddingVertical: 7, borderRadius: Radius.pill, alignItems: 'center', backgroundColor: on ? C.brand : 'transparent' }}>
            <T style={{ fontSize: 13, fontWeight: on ? '800' : '600', color: on ? '#fff' : C.muted }}>{o.label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

export type Series = { key: string; label: string; color: string; values: number[] };

/** Barras apiladas por día. Tocar una muestra su detalle arriba (cuánto de cada serie). */
export function StackedBars({ days, series, unit, height = 150 }: { days: string[]; series: Series[]; unit: string; height?: number }) {
  const [sel, setSel] = useState<number | null>(null);
  const totals = days.map((_, i) => series.reduce((a, s) => a + (s.values[i] ?? 0), 0));
  const max = Math.max(...totals, 1);
  const gap = days.length > 45 ? 1 : 2;
  return (
    <View style={{ gap: Space.sm }}>
      <View style={{ minHeight: 36, justifyContent: 'center' }}>
        {sel === null ? (
          <T kind="faint">Tocá una barra para ver ese día.</T>
        ) : (
          <View style={{ gap: 2 }}>
            <T style={{ fontWeight: '800' }}>
              {shortDay(days[sel])} · {compact(totals[sel])} {unit}
            </T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: Space.md, rowGap: 2 }}>
              {series
                .filter((s) => s.values[sel])
                .map((s) => (
                  <Legend key={s.key} color={s.color} label={`${s.label} ${compact(s.values[sel])}`} />
                ))}
            </View>
          </View>
        )}
      </View>
      <View style={{ height, flexDirection: 'row', alignItems: 'flex-end', gap }}>
        {days.map((d, i) => (
          <Pressable
            key={d}
            onPress={() => (tap(), setSel(sel === i ? null : i))}
            accessibilityLabel={`${shortDay(d)}: ${compact(totals[i])} ${unit}`}
            style={{ flex: 1, height: '100%', justifyContent: 'flex-end' }}>
            {totals[i] ? (
              <View style={{ height: `${Math.max(2, (totals[i] / max) * 100)}%`, borderRadius: 3, overflow: 'hidden', flexDirection: 'column-reverse', opacity: sel === null || sel === i ? 1 : 0.4 }}>
                {series.map((s) => (s.values[i] ? <View key={s.key} style={{ flex: s.values[i], backgroundColor: s.color }} /> : null))}
              </View>
            ) : (
              <View style={{ height: 2, borderRadius: 1, backgroundColor: C.glassBorder }} />
            )}
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <T kind="faint">{days.length ? shortDay(days[0]) : ''}</T>
        {days.length > 2 ? <T kind="faint">{shortDay(days[Math.floor(days.length / 2)])}</T> : null}
        <T kind="faint">{days.length ? shortDay(days[days.length - 1]) : ''}</T>
      </View>
    </View>
  );
}

export function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      <View style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: color }} />
      <T kind="faint" style={{ color: C.muted }}>
        {label}
      </T>
    </View>
  );
}

/** Barra horizontal de una fila (proporción de `value` sobre `max`). */
export function HBar({ value, max, color, height = 6 }: { value: number; max: number; color: string; height?: number }) {
  return (
    <View style={{ height, borderRadius: height, backgroundColor: C.glass, overflow: 'hidden' }}>
      <View style={{ width: `${max ? Math.min(100, (value / max) * 100) : 0}%`, height: '100%', backgroundColor: color, borderRadius: height }} />
    </View>
  );
}

/** Barra al 100% partida en partes (composición). */
export function SplitBar({ parts, height = 10 }: { parts: { value: number; color: string }[]; height?: number }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  return (
    <View style={{ height, borderRadius: 4, overflow: 'hidden', flexDirection: 'row', backgroundColor: C.glass }}>
      {total ? parts.filter((p) => p.value > 0).map(({ value: flex, color }, i) => <View key={i} style={{ flex, backgroundColor: color }} />) : null}
    </View>
  );
}

/** Mini curva de barras (ej. 30 días de un proyecto en su tarjeta). */
export function Spark({ values, color, height = 28 }: { values: number[]; color: string; height?: number }) {
  const max = Math.max(...values, 1);
  return (
    <View style={{ height, flexDirection: 'row', alignItems: 'flex-end', gap: 1 }}>
      {values.map((v, i) => (
        <View key={i} style={{ flex: 1, height: v ? `${Math.max(8, (v / max) * 100)}%` : 1, backgroundColor: v ? color : C.glassBorder, borderRadius: 1 }} />
      ))}
    </View>
  );
}

/** Cifra con su rótulo, para las grillas de indicadores. */
export function Metric({ value, label, tone, children }: { value: string; label: string; tone?: string; children?: ReactNode }) {
  return (
    <View style={{ flex: 1, minWidth: '45%', padding: Space.md, borderRadius: Radius.md, backgroundColor: C.glass, borderWidth: 1, borderColor: C.glassBorder, gap: 2 }}>
      <T kind="kicker">{label}</T>
      <T style={{ fontSize: 22, fontWeight: '800', color: tone ?? C.ink, letterSpacing: -0.5 }} numberOfLines={1}>
        {value}
      </T>
      {children}
    </View>
  );
}
