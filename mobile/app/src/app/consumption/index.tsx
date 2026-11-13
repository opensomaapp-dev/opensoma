import { useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { C, Radius, Space, toolInfo } from '@/constants/theme';
import { TOOL_CATALOG } from '@/constants/tool-catalog';
import { Appear, Badge, Card, Empty, ErrorBox, Loading, Row, Screen, SectionTitle, T, ToolAvatar, Touch, ago } from '@/components/ui';
import { HBar, Legend, Metric, Segmented, Spark, SplitBar, StackedBars, compact, creditText, duration, int, type Series } from '@/components/charts';
import { useSession } from '@/lib/session';
import { usePoll } from '@/lib/use-poll';

type Tokens = { input: number; cacheRead: number; cacheWrite: number; output: number; reasoning: number; total: number };
type Credit = { unit: string; amount: number };
type Group = { key: string; calls: number; tokens: Tokens; credits: Credit[]; durationMs: number; withTokens: number };
type Obs = {
  summary: {
    calls: number;
    tokens: Tokens;
    cacheHitRate: number | null;
    credits: Credit[];
    aiTimeMs: number;
    failed: number;
    byDay: { day: string; tokens: number; calls: number; byTool: Record<string, number> }[];
    byTool: Group[];
    byRole: Group[];
    bySession: (Group & { label: string; team: string | null; from: string | null; to: string | null })[];
  };
  totalCalls: number;
};
type ProjectSummary = {
  id: string;
  name: string;
  consumption: { tokens: number; calls: number; byDay: number[] };
  sessions: { total: number; active: number };
  tasks: { done: number; total: number };
  lastAt: string | null;
};

type Period = '7' | '30' | '90' | 'todo';
const PERIODS: { value: Period; label: string }[] = [
  { value: '7', label: '7 días' },
  { value: '30', label: '30 días' },
  { value: '90', label: '90 días' },
  { value: 'todo', label: 'Todo' },
];
const PALETTE = ['#8b7bff', '#fb923c', '#2dd4bf', '#fb7185', '#60a5fa', '#facc15', '#f472b6', '#4ade80'];
const PARTS = [
  { key: 'input', label: 'Entrada', color: '#60a5fa' },
  { key: 'output', label: 'Salida', color: '#f472b6' },
  { key: 'cacheRead', label: 'Caché leída', color: '#34d399' },
  { key: 'cacheWrite', label: 'Caché escrita', color: '#fbbf24' },
] as const;

const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** Días del período hasta hoy («Todo»: desde el primer día con consumo). */
function periodDays(period: Period, first: string | null) {
  const today = new Date();
  let n = Number(period);
  if (!n) n = first ? Math.max(7, Math.round((Date.parse(dayKey(today)) - Date.parse(first)) / 864e5) + 1) : 30;
  return Array.from({ length: n }, (_, i) => dayKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() - (n - 1 - i))));
}
const toolColor = (id: string) => TOOL_CATALOG[id]?.color ?? toolInfo(id).colors[0];

/**
 * Consumo de IA: de todos los proyectos (arriba), del proyecto que se mira y, con ?sesion=<id>, de una sesión.
 * Tocar una herramienta muestra su detalle (tokens por tipo, créditos, tiempo); tocar una sesión, el suyo.
 */
export default function Consumo() {
  const { sesion, titulo } = useLocalSearchParams<{ sesion?: string; titulo?: string }>();
  const { api, project, setProject, link } = useSession();
  const [period, setPeriod] = useState<Period>(sesion ? 'todo' : '30');
  const [tool, setTool] = useState<string | null>(null);

  const from = period === 'todo' ? null : periodDays(period, null)[0];
  const query = `/api/observability?pagina=1${from ? `&desde=${from}` : ''}${sesion ? `&sesiones=${encodeURIComponent(sesion)}` : ''}`;
  const obs = usePoll(() => api<Obs>('GET', query), 60_000);
  // Todos los proyectos: lo contesta opensoma (solo en el nivel proyecto)
  const all = usePoll(() => (sesion ? Promise.resolve(null) : api<{ items: ProjectSummary[] }>('GET', '/api/mobile/summary').catch(() => null)), 120_000);
  useEffect(() => {
    obs.reload();
  }, [query, project?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const s = obs.data?.summary;
  const days = useMemo(() => periodDays(period, s?.byDay[0]?.day ?? null), [period, s]);
  const tools = useMemo(() => [...(s?.byTool ?? [])].sort((a, b) => b.tokens.total - a.tokens.total || b.calls - a.calls), [s]);
  const chosen = tool ? tools.find((t) => t.key === tool) ?? null : null;

  // Lo que se muestra: todo, o solo la herramienta elegida
  const view = chosen
    ? { tokens: chosen.tokens, calls: chosen.calls, ms: chosen.durationMs, credits: chosen.credits, failed: null as number | null }
    : s
      ? { tokens: s.tokens, calls: s.calls, ms: s.aiTimeMs, credits: s.credits, failed: s.failed }
      : null;
  const cache = view ? (view.tokens.input + view.tokens.cacheRead + view.tokens.cacheWrite ? view.tokens.cacheRead / (view.tokens.input + view.tokens.cacheRead + view.tokens.cacheWrite) : null) : null;

  const series: Series[] = useMemo(() => {
    if (!s) return [];
    const byDay = new Map(s.byDay.map((d) => [d.day, d.byTool]));
    return tools
      .filter((t) => !tool || t.key === tool)
      .map((t) => ({ key: t.key, label: toolInfo(t.key).name, color: toolColor(t.key), values: days.map((d) => byDay.get(d)?.[t.key] ?? 0) }))
      .filter((x) => x.values.some(Boolean));
  }, [s, tools, tool, days]);

  if (obs.loading && !obs.data) return <Loading />;
  if (obs.error && !obs.data) return <Screen padTop={false}><ErrorBox text={obs.error} /></Screen>;

  const currentName = project?.nombre ?? link?.proyecto ?? 'este proyecto';
  const projects = all.data?.items ?? [];
  const isCurrent = (p: ProjectSummary) => (project ? project.id === p.id : p.name === link?.proyecto);

  return (
    <Screen padTop={false} onRefresh={() => (obs.reload(), all.reload())}>
      <Stack.Screen options={{ title: sesion ? 'Consumo de la sesión' : 'Consumo de IA' }} />

      {sesion ? (
        <Appear>
          <Card>
            <T kind="kicker">Sesión</T>
            <T style={{ fontWeight: '700' }} numberOfLines={3}>
              {titulo || sesion}
            </T>
          </Card>
        </Appear>
      ) : projects.length ? (
        <>
          <SectionTitle>Todos los proyectos · 30 días</SectionTitle>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Space.md, paddingRight: Space.lg }}>
            {projects.map((p, i) => {
              const color = PALETTE[i % PALETTE.length];
              const on = isCurrent(p);
              return (
                <Touch key={p.id} onPress={() => !on && setProject({ id: p.id, nombre: p.name })} accessibilityLabel={`Ver el consumo de ${p.name}`}>
                  <View style={{ width: 210, padding: Space.md, gap: 6, borderRadius: Radius.lg, backgroundColor: on ? 'rgba(124,108,255,0.14)' : C.glass, borderWidth: 1, borderColor: on ? C.brand : C.glassBorder }}>
                    <Row style={{ flexWrap: 'nowrap', gap: 6 }}>
                      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
                      <T style={{ fontWeight: '800', flex: 1 }} numberOfLines={1}>
                        {p.name}
                      </T>
                      {p.sessions.active ? <Badge label="Trabaja" tone="cyan" /> : null}
                    </Row>
                    <T style={{ fontSize: 20, fontWeight: '800' }}>{compact(p.consumption.tokens)}</T>
                    <T kind="faint">
                      tokens · {p.sessions.total} sesiones · {p.tasks.done}/{p.tasks.total} tareas
                    </T>
                    <Spark values={p.consumption.byDay} color={color} />
                  </View>
                </Touch>
              );
            })}
          </ScrollView>
        </>
      ) : null}

      {!sesion ? <SectionTitle>{currentName}</SectionTitle> : null}
      <Segmented value={period} options={PERIODS} onChange={(v) => setPeriod(v)} />

      {!s?.calls ? (
        <Empty icon="analytics" title="Sin consumo" text={sesion ? 'Esta sesión no tiene llamadas a la IA en el período.' : 'No hay llamadas a la IA en el período.'} />
      ) : (
        <>
          {/* Herramientas: tocar una filtra todo por ella */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Space.sm, paddingRight: Space.lg }}>
            {tools.map((t) => {
              const on = tool === t.key;
              return (
                <Touch key={t.key} onPress={() => setTool(on ? null : t.key)} accessibilityLabel={`Ver el consumo de ${toolInfo(t.key).name}`}>
                  <View
                    style={{
                      width: 150,
                      padding: Space.md,
                      gap: 4,
                      borderRadius: Radius.md,
                      backgroundColor: on ? 'rgba(124,108,255,0.14)' : C.glass,
                      borderWidth: 1,
                      borderColor: on ? C.brand : C.glassBorder,
                      opacity: tool && !on ? 0.5 : 1,
                      borderBottomWidth: 3,
                      borderBottomColor: toolColor(t.key),
                    }}>
                    <Row style={{ flexWrap: 'nowrap', gap: 6 }}>
                      <ToolAvatar tool={t.key} size={22} />
                      <T style={{ fontWeight: '700', flex: 1 }} numberOfLines={1}>
                        {toolInfo(t.key).name}
                      </T>
                    </Row>
                    <T style={{ fontSize: 18, fontWeight: '800' }}>{t.tokens.total ? compact(t.tokens.total) : '—'}</T>
                    <T kind="faint" numberOfLines={1}>
                      {t.tokens.total ? `tokens · ${int(t.calls)} llamadas` : `${int(t.calls)} llamadas`}
                    </T>
                    <T kind="faint" numberOfLines={1} style={{ color: t.credits.length ? C.ink : C.faint }}>
                      {t.credits.length ? t.credits.map(creditText).join(' · ') : 'sin créditos'}
                    </T>
                  </View>
                </Touch>
              );
            })}
          </ScrollView>

          {/* Indicadores (de todo, o de la herramienta elegida) */}
          {view ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm }}>
              <Metric label="Tokens" value={view.tokens.total ? compact(view.tokens.total) : '—'} />
              <Metric label="Llamadas" value={int(view.calls)} tone={view.failed ? undefined : undefined}>
                {view.failed !== null ? <T kind="faint">{view.failed ? `${view.failed} con error (${Math.round((view.failed / view.calls) * 100)}%)` : 'ninguna con error'}</T> : null}
              </Metric>
              <Metric label="Tiempo de IA" value={duration(view.ms)}>
                <T kind="faint">{view.calls ? `${duration(view.ms / view.calls)} por llamada` : ''}</T>
              </Metric>
              <Metric label="Caché aprovechada" value={cache === null ? '—' : `${Math.round(cache * 100)}%`} tone={cache !== null && cache > 0.7 ? C.ok : undefined} />
            </View>
          ) : null}

          {/* Detalle de la herramienta elegida */}
          {chosen ? (
            <Appear>
              <Card glow="brand">
                <Row style={{ flexWrap: 'nowrap', gap: Space.md }}>
                  <ToolAvatar tool={chosen.key} size={34} />
                  <View style={{ flex: 1 }}>
                    <T kind="h2">{toolInfo(chosen.key).name}</T>
                    <T kind="faint">{chosen.calls ? `${compact(chosen.tokens.total / chosen.calls)} tokens por llamada` : ''}</T>
                  </View>
                  <Touch onPress={() => setTool(null)} accessibilityLabel="Ver todas las herramientas">
                    <Ionicons name="close-circle" size={24} color={C.faint} />
                  </Touch>
                </Row>
                <T kind="kicker" style={{ marginTop: Space.sm }}>
                  Tokens por tipo
                </T>
                {chosen.tokens.total ? (
                  <>
                    <SplitBar parts={PARTS.map((p) => ({ value: chosen.tokens[p.key], color: p.color }))} />
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: Space.md, rowGap: 4 }}>
                      {PARTS.map((p) => (
                        <Legend key={p.key} color={p.color} label={`${p.label} ${compact(chosen.tokens[p.key])}`} />
                      ))}
                    </View>
                  </>
                ) : (
                  <T kind="faint">Esta herramienta no informa tokens: su uso se ve en llamadas y créditos.</T>
                )}
                <T kind="kicker" style={{ marginTop: Space.sm }}>
                  Créditos
                </T>
                {chosen.credits.length ? (
                  chosen.credits.map((c) => (
                    <Row key={c.unit} style={{ justifyContent: 'space-between' }}>
                      <T kind="muted">{c.unit}</T>
                      <T style={{ fontWeight: '800' }}>{creditText(c).split(' ')[0]}</T>
                    </Row>
                  ))
                ) : (
                  <T kind="faint">Sin créditos en el período (o la herramienta no los informa).</T>
                )}
              </Card>
            </Appear>
          ) : null}

          {/* Por día */}
          <Card>
            <T kind="h2">{series.length ? 'Tokens por día' : 'Llamadas por día'}</T>
            {series.length ? (
              <StackedBars days={days} series={series} unit="tokens" />
            ) : (
              <StackedBars
                days={days}
                unit="llamadas"
                series={[{ key: 'calls', label: 'Llamadas', color: C.brand, values: days.map((d) => s.byDay.find((x) => x.day === d)?.calls ?? 0) }]}
              />
            )}
          </Card>

          {/* Rendimiento por herramienta */}
          {!tool && tools.length > 1 ? (
            <Card>
              <T kind="h2">Rendimiento por herramienta</T>
              <T kind="faint">Promedios por llamada</T>
              {tools.map((t, i) => {
                const read = t.tokens.input + t.tokens.cacheRead + t.tokens.cacheWrite;
                return (
                  <Row key={t.key} style={{ flexWrap: 'nowrap', gap: Space.sm, paddingTop: 8, borderTopWidth: i ? 1 : 0, borderTopColor: C.glassBorder }}>
                    <ToolAvatar tool={t.key} size={26} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <T style={{ fontWeight: '700' }} numberOfLines={1}>
                        {toolInfo(t.key).name}
                      </T>
                      <T kind="faint" numberOfLines={1}>
                        {t.tokens.total ? `${compact(t.tokens.total / t.calls)} tokens` : 'sin tokens'} · {t.durationMs ? duration(t.durationMs / t.calls) : '—'}
                      </T>
                    </View>
                    {read ? <Badge label={`caché ${Math.round((t.tokens.cacheRead / read) * 100)}%`} tone="ok" /> : null}
                  </Row>
                );
              })}
            </Card>
          ) : null}

          {/* Por rol */}
          {s.byRole.length ? (
            <Card>
              <T kind="h2">Por rol</T>
              <T kind="faint">Todas las herramientas</T>
              {s.byRole.slice(0, 10).map((r) => {
                const max = Math.max(...s.byRole.map((x) => x.tokens.total || x.calls), 1);
                const v = r.tokens.total || r.calls;
                return (
                  <View key={r.key} style={{ gap: 4, paddingTop: 6 }}>
                    <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
                      <T style={{ fontWeight: '600', flex: 1 }} numberOfLines={1}>
                        {r.key}
                      </T>
                      <T kind="faint">{r.tokens.total ? `${compact(r.tokens.total)} · ${r.calls} llam.` : `${r.calls} llamadas`}</T>
                    </Row>
                    <HBar value={v} max={max} color={C.cyan} />
                  </View>
                );
              })}
            </Card>
          ) : null}

          {/* Por sesión (solo a nivel proyecto): tocar una abre su consumo */}
          {!sesion && s.bySession.length ? (
            <>
              <SectionTitle>Por sesión</SectionTitle>
              {s.bySession.map((x, i) => (
                <Appear key={x.key} index={i}>
                  <Touch onPress={() => router.push({ pathname: '/consumption', params: { sesion: x.key, titulo: x.label } })} accessibilityLabel={`Consumo de la sesión ${x.label}`}>
                    <Card>
                      <Row style={{ flexWrap: 'nowrap', gap: Space.sm }}>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <T style={{ fontWeight: '700' }} numberOfLines={2}>
                            {x.label}
                          </T>
                          <T kind="faint" numberOfLines={1}>
                            {[x.team, x.to ? ago(x.to) : null].filter(Boolean).join(' · ')}
                          </T>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <T style={{ fontWeight: '800' }}>{x.tokens.total ? compact(x.tokens.total) : '—'}</T>
                          <T kind="faint">{int(x.calls)} llamadas</T>
                        </View>
                        <Ionicons name="chevron-forward" size={16} color={C.faint} />
                      </Row>
                      {x.credits.length ? <T kind="faint">{x.credits.map(creditText).join(' · ')}</T> : null}
                    </Card>
                  </Touch>
                </Appear>
              ))}
            </>
          ) : null}
        </>
      )}
    </Screen>
  );
}
