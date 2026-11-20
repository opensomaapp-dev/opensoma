import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { C, G, Radius, Space, toolInfo } from '@/constants/theme';
import { TOOL_CATALOG } from '@/constants/tool-catalog';
import { Appear, Badge, Btn, Card, LiveDot, Row, Screen, SectionTitle, Skeleton, T, ToolAvatar, Touch, ago, plain, tap } from '@/components/ui';
import { HBar, Legend, Metric, Segmented, Spark, SplitBar, StackedBars, compact, creditText, duration, int, shortDay, type Series } from '@/components/charts';
import { pcStatus } from '@/lib/api';
import { PcPicker, PcSwitcher } from '@/components/pc-picker';
import { useSession } from '@/lib/session';
import { usePoll } from '@/lib/use-poll';
import {
  PALETTE,
  allRows,
  filterRows,
  groupBy,
  perDay,
  periodDays,
  periodLabel,
  periodShort,
  projectVisible,
  sum,
  type CurrentRun,
  type Filters,
  type Period,
  type ProjectOverview,
} from '@/lib/dashboard';
import type { PersonQuestion, RunSummary } from '@/lib/types';

const PERIODS: { value: Period; label: string }[] = [
  { value: '7', label: '7 días' },
  { value: '30', label: '30 días' },
  { value: '90', label: '90 días' },
  { value: 'todo', label: 'Todo' },
];
const PARTS = [
  { key: 'in', label: 'Entrada', color: '#60a5fa' },
  { key: 'out', label: 'Salida', color: '#f472b6' },
  { key: 'cr', label: 'Caché leída', color: '#34d399' },
  { key: 'cw', label: 'Caché escrita', color: '#fbbf24' },
] as const;
const SESSION_STATE: Record<string, [string, string]> = {
  done: ['Terminada', C.ok],
  running: ['Trabajando', C.cyan],
  starting: ['Arrancando', C.cyan],
  waiting_approval: ['Espera tu aprobación', C.warn],
  blocked: ['Bloqueada', C.warn],
  stopped: ['Detenida', C.faint],
  failed: ['Con error', C.danger],
};
const toolColor = (id: string) => TOOL_CATALOG[id]?.color ?? toolInfo(id).colors[0];
const toolName = (id: string) => toolInfo(id).name;
const pct = (v: number) => `${v > 0 && v < 10 ? v.toFixed(1).replace('.', ',') : Math.round(v)}%`;
const greeting = () => {
  const h = new Date().getHours();
  return h < 6 ? 'Buenas noches' : h < 13 ? 'Buen día' : h < 20 ? 'Buenas tardes' : 'Buenas noches';
};

type ToolOverview = { id: string; name: string; status: 'lista' | 'sin-sesion' | 'no-instalada' };

/**
 * Inicio: el tablero de todos los proyectos (el mismo de la pantalla de inicio de opensoma) con filtros por período,
 * proyecto y herramienta. Arriba, lo que necesita tu atención; abajo, los proyectos (tocar uno abre sus sesiones).
 */
export default function Inicio() {
  const { api, link, links, project, setProject } = useSession();
  const [pickingPc, setPickingPc] = useState(false);
  const pc = usePoll(() => pcStatus(link!), 30_000);
  // Cada 15 s mientras alguna sesión trabaja (para seguir su avance); cada minuto si no
  const [live, setLive] = useState(false);
  const resumen = usePoll(async () => {
    const r = await api<{ items: ProjectOverview[] }>('GET', '/api/mobile/summary');
    setLive(r.items.some((p) => p.sessions.active > 0));
    return r;
  }, live ? 15_000 : 60_000);
  const runs = usePoll(() => api<{ items: RunSummary[] }>('GET', '/api/runs'), 10_000);
  const questions = usePoll(() => api<{ items: PersonQuestion[] }>('GET', '/api/questions'), 15_000);
  const tools = usePoll(() => api<{ tools: ToolOverview[] }>('GET', '/api/onboarding'), 300_000);
  const [f, setF] = useState<Filters>({ period: '30', projects: [], tools: [] });
  const [stack, setStack] = useState<'proyecto' | 'herramienta'>('proyecto');
  const change = (c: Partial<Filters>) => setF((x) => ({ ...x, ...c }));
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const projects = useMemo(() => resumen.data?.items ?? [], [resumen.data]);
  const color = (p: ProjectOverview) => PALETTE[Math.max(0, projects.indexOf(p)) % PALETTE.length];
  const rows = useMemo(() => allRows(projects), [projects]);
  const days = useMemo(() => periodDays(f.period, rows), [f.period, rows]);
  const fr = useMemo(() => filterRows(rows, f, days), [rows, f, days]);
  const total = sum(fr);
  const byTool = groupBy(filterRows(rows, f, days, { allTools: true }), (r) => r.t);
  const chosen = f.tools.length === 1 ? f.tools[0] : null;
  const visible = projects.filter((p) => projectVisible(f, p));
  const runsInPeriod = visible.flatMap((p) => p.runs.filter((r) => r.day && r.day >= days[0]));
  const tasksDone = runsInPeriod.reduce((a, r) => a + r.tasksDone, 0);
  const tasksTotal = runsInPeriod.reduce((a, r) => a + r.tasksTotal, 0);
  const active = visible.reduce((a, p) => a + p.sessions.active, 0);
  const offline = pc.data && !pc.data.enLinea;

  // Lo que necesita tu atención (del proyecto que mirás)
  const pending = questions.data?.items ?? [];
  const waiting = (runs.data?.items ?? []).filter((r) => r.status === 'waiting_approval');
  const attention = [
    ...pending.map((q) => ({ key: `q-${q.id}`, kind: 'consulta' as const, title: `${q.from} te pregunta`, text: plain(q.question), run: q.run })),
    ...waiting.map((r) => ({ key: `g-${r.id}`, kind: 'aprobacion' as const, title: 'Espera tu aprobación', text: plain(r.order), run: r.id })),
  ];
  const currentName = project?.nombre ?? pc.data?.proyecto ?? link?.proyecto ?? 'el proyecto abierto';
  const openProject = async (p: ProjectOverview) => {
    if (project?.id !== p.id) await setProject({ id: p.id, nombre: p.name });
    router.push('/sessions');
  };

  return (
    <Screen onRefresh={() => (pc.reload(), resumen.reload(), runs.reload(), questions.reload(), tools.reload())}>
      <PcPicker visible={pickingPc} onClose={() => setPickingPc(false)} />
      {/* Encabezado */}
      <Appear>
        <View style={{ gap: 6, marginBottom: Space.xs }}>
          <T kind="kicker">{greeting()}</T>
          <T kind="hero">opensoma</T>
          <PcSwitcher onManage={() => setPickingPc(true)} />
        </View>
      </Appear>

      {offline ? (
        <Card glow="danger">
          <T kind="h2">La PC no está conectada</T>
          <T kind="muted">Abrí opensoma en tu PC: se reconecta solo. Si esta no es la PC que querés ver, cambiala.</T>
          <Btn title="Cambiar de PC" variant="secondary" icon="swap-horizontal" onPress={() => setPickingPc(true)} />
        </Card>
      ) : null}

      {/* El juego, a un toque: con varias PCs, el edificio (cada oficina es un piso; tocás una y entrás); con una, su oficina */}
      <Touch onPress={() => router.push(links.length > 1 ? '/building' : '/office')} accessibilityLabel={links.length > 1 ? 'Entrar al edificio' : 'Entrar a la oficina'}>
        <LinearGradient colors={['#3b2fa8', '#155e75']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: Radius.lg, padding: Space.lg, borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)' }}>
          <Row style={{ flexWrap: 'nowrap', gap: Space.md }}>
            <View style={{ width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.16)' }}>
              <Ionicons name="business" size={24} color="#fff" />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T style={{ fontWeight: '800', fontSize: 17, color: '#fff' }} numberOfLines={1}>
                {links.length > 1 ? 'Entrar al edificio' : 'Entrar a la oficina'}
              </T>
              <T style={{ fontSize: 13, color: 'rgba(255,255,255,0.78)' }} numberOfLines={2}>
                {links.length > 1 ? `Las oficinas de tus ${links.length} PCs, una por piso. Tocá una para entrar y ver a su equipo trabajar.` : 'Mirá a tu equipo trabajar, como en un juego.'}
              </T>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#fff" />
          </Row>
        </LinearGradient>
      </Touch>

      {/* Sesiones del proyecto que mirás */}
      <Touch onPress={() => router.push('/sessions')} accessibilityLabel={`Ver las sesiones de ${currentName}`}>
        <Card>
          <Row style={{ flexWrap: 'nowrap', gap: Space.sm }}>
            <Ionicons name="layers" size={18} color={C.cyan} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T style={{ fontWeight: '800' }} numberOfLines={1}>
                Sesiones de {currentName}
              </T>
              <T kind="faint">{runs.data ? `${runs.data.items.length} sesiones · ${runs.data.items.filter((r) => r.status === 'running').length} trabajando` : 'Cargando…'}</T>
            </View>
            <Ionicons name="chevron-forward" size={16} color={C.faint} />
          </Row>
        </Card>
      </Touch>

      {/* Lo que necesita tu atención */}
      {attention.length ? (
        <>
          <SectionTitle>Necesita tu atención</SectionTitle>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Space.md, paddingRight: Space.lg }} style={{ marginHorizontal: -Space.lg, paddingLeft: Space.lg }}>
            {attention.map((a, i) => (
              <Appear key={a.key} index={i}>
                <Touch onPress={() => (a.kind === 'consulta' ? router.push('/questions') : router.push({ pathname: '/run/[id]', params: { id: a.run } }))}>
                  <LinearGradient colors={a.kind === 'consulta' ? G.aurora : G.attention} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 260, minHeight: 130, borderRadius: Radius.lg, padding: Space.lg, gap: Space.sm }}>
                    <T style={{ color: '#fff', fontWeight: '800' }} numberOfLines={1}>
                      {a.title}
                    </T>
                    <T style={{ color: 'rgba(255,255,255,0.92)' }} numberOfLines={3}>
                      {a.text}
                    </T>
                    <Row style={{ marginTop: 'auto' }}>
                      <T style={{ color: '#fff', fontWeight: '800', fontSize: 13 }}>{a.kind === 'consulta' ? 'Responder' : 'Revisar'}</T>
                      <Ionicons name="arrow-forward" size={14} color="#fff" />
                    </Row>
                  </LinearGradient>
                </Touch>
              </Appear>
            ))}
          </ScrollView>
        </>
      ) : null}

      {resumen.loading && !resumen.data ? (
        <>
          <Skeleton height={120} />
          <Skeleton height={220} />
        </>
      ) : resumen.error && !resumen.data ? (
        <Card glow="warn">
          <T kind="h2">No se pudo leer el resumen</T>
          <T kind="muted">{/50[01]|no tiene el resumen/.test(resumen.error) ? 'Actualizá opensoma en tu PC y reinicialo: el tablero necesita la versión nueva.' : resumen.error}</T>
        </Card>
      ) : (
        <>
          {/* Filtros */}
          <Card>
            <T kind="kicker">Período</T>
            <Segmented value={f.period} options={PERIODS} onChange={(v) => change({ period: v })} />
            {projects.length > 1 ? (
              <>
                <T kind="kicker" style={{ marginTop: Space.xs }}>
                  Proyectos
                </T>
                <Chips>
                  {projects.map((p) => (
                    <Chip key={p.id} on={f.projects.includes(p.id)} onPress={() => change({ projects: toggle(f.projects, p.id) })}>
                      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color(p) }} />
                      <T style={{ fontSize: 12, fontWeight: '600' }}>{p.name}</T>
                    </Chip>
                  ))}
                </Chips>
              </>
            ) : null}
            {byTool.length ? (
              <>
                <T kind="kicker" style={{ marginTop: Space.xs }}>
                  Herramientas
                </T>
                <Chips>
                  {byTool.map(([t]) => (
                    <Chip key={t} on={f.tools.includes(t)} onPress={() => change({ tools: toggle(f.tools, t) })}>
                      <ToolAvatar tool={t} size={16} />
                      <T style={{ fontSize: 12, fontWeight: '600' }}>{toolName(t)}</T>
                    </Chip>
                  ))}
                </Chips>
              </>
            ) : null}
            {f.projects.length || f.tools.length ? (
              <Touch onPress={() => change({ projects: [], tools: [] })} accessibilityLabel="Limpiar filtros">
                <T style={{ color: C.cyan, fontWeight: '700', marginTop: 4 }}>Limpiar filtros</T>
              </Touch>
            ) : null}
          </Card>

          {/* Indicadores */}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm }}>
            <Metric label="Proyectos" value={int(visible.length)}>
              <T kind="faint">{projects.length} en esta PC</T>
            </Metric>
            <Metric label={`Sesiones · ${periodShort(f.period)}`} value={int(runsInPeriod.length)}>
              <T kind="faint">{active ? `${active} trabajando ahora` : 'ninguna trabajando'}</T>
            </Metric>
            <Metric label="Tareas hechas" value={tasksTotal ? pct((tasksDone / tasksTotal) * 100) : '—'}>
              <T kind="faint">
                {int(tasksDone)} de {int(tasksTotal)}
              </T>
            </Metric>
            <Metric label={`Tokens · ${periodShort(f.period)}`} value={total.tok ? compact(total.tok) : '0'}>
              <T kind="faint">{int(total.calls)} llamadas a la IA</T>
            </Metric>
            <Metric label="Tiempo de IA" value={duration(total.ms)}>
              <T kind="faint">lo que trabajaron los agentes</T>
            </Metric>
            <Metric label="Llamadas con error" value={int(total.fail)} tone={total.calls && total.fail / total.calls > 0.1 ? C.warn : undefined}>
              <T kind="faint">{total.calls ? `${pct((total.fail / total.calls) * 100)} del total` : 'sin llamadas'}</T>
            </Metric>
          </View>

          {/* Por herramienta: tocar una filtra todo por ella y muestra su detalle */}
          <SectionTitle>Por herramienta</SectionTitle>
          {byTool.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Space.sm, paddingRight: Space.lg }} style={{ marginHorizontal: -Space.lg, paddingLeft: Space.lg }}>
              {byTool.map(([t, s]) => {
                const on = f.tools.includes(t);
                return (
                  <Touch key={t} onPress={() => change({ tools: on && f.tools.length === 1 ? [] : [t] })} accessibilityLabel={`Ver el consumo de ${toolName(t)}`}>
                    <View
                      style={{
                        width: 150,
                        padding: Space.md,
                        gap: 4,
                        borderRadius: Radius.md,
                        backgroundColor: on ? 'rgba(124,108,255,0.14)' : C.glass,
                        borderWidth: 1,
                        borderColor: on ? C.brand : C.glassBorder,
                        borderBottomWidth: 3,
                        borderBottomColor: toolColor(t),
                        opacity: f.tools.length && !on ? 0.5 : 1,
                      }}>
                      <Row style={{ flexWrap: 'nowrap', gap: 6 }}>
                        <ToolAvatar tool={t} size={22} />
                        <T style={{ fontWeight: '700', flex: 1 }} numberOfLines={1}>
                          {toolName(t)}
                        </T>
                      </Row>
                      <T style={{ fontSize: 19, fontWeight: '800' }}>{s.tok ? compact(s.tok) : '—'}</T>
                      <T kind="faint" numberOfLines={1}>
                        {s.tok ? `tokens · ${int(s.calls)} llamadas` : `${int(s.calls)} llamadas`}
                      </T>
                      <T kind="faint" numberOfLines={1} style={{ color: Object.keys(s.cred).length ? C.ink : C.faint }}>
                        {Object.keys(s.cred).length ? Object.entries(s.cred).map(([unit, amount]) => creditText({ unit, amount })).join(' · ') : 'sin créditos'}
                      </T>
                    </View>
                  </Touch>
                );
              })}
            </ScrollView>
          ) : (
            <T kind="muted">Sin consumo de IA en el período.</T>
          )}
          {chosen ? <ToolDetail tool={chosen} rows={fr} color={color} onClose={() => change({ tools: [] })} period={f.period} /> : null}

          {/* Consumo por día */}
          <Card>
            <Row style={{ justifyContent: 'space-between' }}>
              <T kind="h2">Consumo por día</T>
            </Row>
            <Segmented
              value={stack}
              options={[
                { value: 'proyecto', label: 'Por proyecto' },
                { value: 'herramienta', label: 'Por herramienta' },
              ]}
              onChange={setStack}
            />
            <DayChart rows={fr} days={days} stack={stack} color={color} />
          </Card>

          {/* Reparto por herramienta y por proyecto */}
          <Card>
            <T kind="h2">Reparto por herramienta</T>
            <T kind="faint">Tokens · {periodLabel(f.period)}</T>
            <Share items={groupBy(fr, (r) => r.t).map(([t, s]) => ({ key: t, label: toolName(t), color: toolColor(t), tok: s.tok, calls: s.calls }))} />
          </Card>
          <Card>
            <T kind="h2">Por proyecto</T>
            <T kind="faint">Tokens y créditos · {periodLabel(f.period)}</T>
            <ByProject rows={fr} color={color} days={days} />
          </Card>

          {/* Estadísticas */}
          <SectionTitle>Estadísticas</SectionTitle>
          <Performance rows={fr} />
          <Composition rows={fr} />
          <SessionStates runs={runsInPeriod} />
          <CallsChart rows={fr} days={days} />
          <ActivityMap rows={fr} days={days} />

          {/* Proyectos */}
          <SectionTitle>Proyectos</SectionTitle>
          {projects.map((p, i) => (
            <Appear key={p.id} index={i}>
              <ProjectCard p={p} color={color(p)} current={project ? project.id === p.id : p.name === (pc.data?.proyecto ?? link?.proyecto)} onPress={() => openProject(p)} />
            </Appear>
          ))}
        </>
      )}

      {/* Herramientas instaladas en la PC */}
      <SectionTitle
        action={
          <Touch onPress={() => router.push('/tools')} accessibilityLabel="Ver todas las herramientas">
            <T style={{ color: C.cyan, fontWeight: '700' }}>Ver todas</T>
          </Touch>
        }>
        Agentes en tu PC
      </SectionTitle>
      <Card>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Space.md }}>
          {(tools.data?.tools ?? [])
            .filter((t) => t.status !== 'no-instalada')
            .map((t) => (
              <View key={t.id} style={{ alignItems: 'center', width: 64, gap: 4 }}>
                <View>
                  <ToolAvatar tool={t.id} size={40} />
                  {t.status === 'sin-sesion' ? <View style={{ position: 'absolute', right: -2, top: -2, width: 12, height: 12, borderRadius: 6, backgroundColor: C.warn, borderWidth: 2, borderColor: C.bg }} /> : null}
                </View>
                <T kind="faint" numberOfLines={1} style={{ textAlign: 'center' }}>
                  {toolInfo(t.id).short}
                </T>
              </View>
            ))}
        </View>
        {(tools.data?.tools ?? []).some((t) => t.status === 'sin-sesion') ? <T kind="faint">El punto amarillo: falta iniciar sesión en la PC.</T> : null}
      </Card>
    </Screen>
  );
}

function Chips({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{children}</View>;
}

function Chip({ on, onPress, children }: { on: boolean; onPress: () => void; children: ReactNode }) {
  return (
    <Pressable
      onPress={() => (tap(), onPress())}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: Radius.pill,
        borderWidth: 1,
        borderColor: on ? C.brand : C.glassBorder,
        backgroundColor: on ? 'rgba(124,108,255,0.16)' : C.glass,
      }}>
      {children}
    </Pressable>
  );
}

type Rows = ReturnType<typeof filterRows>;
type ColorOf = (p: ProjectOverview) => string;

/** Barras por día apiladas por proyecto o por herramienta (llamadas si nadie informa tokens). */
function DayChart({ rows, days, stack, color }: { rows: Rows; days: string[]; stack: 'proyecto' | 'herramienta'; color: ColorOf }) {
  const field = rows.some((r) => r.tok > 0) ? 'tok' : 'calls';
  const series: Series[] =
    stack === 'herramienta'
      ? perDay(rows, days, (r) => r.t, field).map(([t, v]) => ({ key: t, label: toolName(t), color: toolColor(t), values: v }))
      : perDay(rows, days, (r) => r.project, field).map(([p, v]) => ({ key: p.id, label: p.name, color: color(p), values: v }));
  if (!series.length) return <T kind="muted">Sin consumo con estos filtros.</T>;
  return (
    <View style={{ gap: Space.sm }}>
      {field === 'calls' ? <T style={{ color: C.warn, fontSize: 12 }}>Llamadas por día: estas herramientas no informan tokens.</T> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: Space.md, rowGap: 4 }}>
        {series.map((s) => (
          <Legend key={s.key} color={s.color} label={s.label} />
        ))}
      </View>
      <StackedBars days={days} series={series} unit={field === 'tok' ? 'tokens' : 'llamadas'} />
    </View>
  );
}

/** Reparto en una barra al 100% y la lista con el porcentaje de cada uno. */
function Share({ items }: { items: { key: string; label: string; color: string; tok: number; calls: number }[] }) {
  const field = items.some((x) => x.tok > 0) ? 'tok' : 'calls';
  const list = items.filter((x) => x[field] > 0);
  const totalV = list.reduce((a, x) => a + x[field], 0);
  if (!totalV) return <T kind="muted">Sin consumo con estos filtros.</T>;
  return (
    <View style={{ gap: Space.sm }}>
      <T style={{ fontSize: 24, fontWeight: '800' }}>
        {compact(totalV)} <T kind="faint">{field === 'tok' ? 'tokens' : 'llamadas'}</T>
      </T>
      <SplitBar parts={list.map((x) => ({ value: x[field], color: x.color }))} height={14} />
      {list.map((x) => (
        <Row key={x.key} style={{ flexWrap: 'nowrap', gap: Space.sm }}>
          <View style={{ width: 9, height: 9, borderRadius: 3, backgroundColor: x.color }} />
          <T style={{ flex: 1 }} numberOfLines={1}>
            {x.label}
          </T>
          <T kind="faint">{compact(x[field])}</T>
          <T style={{ width: 44, textAlign: 'right', fontWeight: '700' }}>{pct((x[field] / totalV) * 100)}</T>
        </Row>
      ))}
    </View>
  );
}

function ByProject({ rows, color, days }: { rows: Rows; color: ColorOf; days: string[] }) {
  const field = rows.some((r) => r.tok > 0) ? 'tok' : 'calls';
  const list = groupBy(rows, (r) => r.project);
  const max = Math.max(...list.map(([, s]) => s[field]), 1);
  const cred = Object.entries(sum(rows).cred);
  if (!list.length) return <T kind="muted">Sin consumo con estos filtros.</T>;
  return (
    <View style={{ gap: Space.sm }}>
      {list.map(([p, s]) => (
        <View key={p.id} style={{ gap: 4 }}>
          <Row style={{ flexWrap: 'nowrap', gap: Space.sm }}>
            <View style={{ width: 9, height: 9, borderRadius: 3, backgroundColor: color(p) }} />
            <T style={{ flex: 1, fontWeight: '700' }} numberOfLines={1}>
              {p.name}
            </T>
            <T kind="faint">
              {compact(s[field])}
              {field === 'calls' ? ' llamadas' : ''} · {p.runs.filter((r) => r.day && r.day >= days[0]).length} ses.
            </T>
          </Row>
          <HBar value={s[field]} max={max} color={color(p)} />
        </View>
      ))}
      {cred.length ? (
        <View style={{ gap: 4, marginTop: Space.xs }}>
          <T style={{ fontWeight: '800' }}>Créditos</T>
          {cred.map(([unit, amount]) => (
            <Row key={unit} style={{ justifyContent: 'space-between' }}>
              <T kind="muted">{unit}</T>
              <T style={{ fontWeight: '800' }}>{creditText({ unit, amount }).split(' ')[0]}</T>
            </Row>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** Detalle de la herramienta elegida: uso, tokens por tipo, créditos y por proyecto. */
function ToolDetail({ tool, rows, color, onClose, period }: { tool: string; rows: Rows; color: ColorOf; onClose: () => void; period: Period }) {
  const s = sum(rows);
  const field = s.tok ? 'tok' : 'calls';
  const byProject = groupBy(rows, (r) => r.project);
  const max = Math.max(...byProject.map(([, x]) => x[field]), 1);
  const cred = Object.entries(s.cred);
  return (
    <Appear>
      <Card glow="brand">
        <Row style={{ flexWrap: 'nowrap', gap: Space.md }}>
          <ToolAvatar tool={tool} size={34} />
          <View style={{ flex: 1 }}>
            <T kind="h2">{toolName(tool)}</T>
            <T kind="faint">{periodLabel(period)}</T>
          </View>
          <Touch onPress={onClose} accessibilityLabel="Ver todas las herramientas">
            <Ionicons name="close-circle" size={24} color={C.faint} />
          </Touch>
        </Row>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm }}>
          <Metric label="Tokens" value={s.tok ? compact(s.tok) : '—'} />
          <Metric label="Llamadas" value={int(s.calls)}>
            <T kind="faint">{s.fail ? `${s.fail} con error` : 'ninguna con error'}</T>
          </Metric>
          <Metric label="Tiempo de IA" value={duration(s.ms)}>
            <T kind="faint">{s.calls ? `${duration(s.ms / s.calls)} por llamada` : ''}</T>
          </Metric>
          <Metric label="Por llamada" value={s.tok && s.calls ? compact(s.tok / s.calls) : '—'}>
            <T kind="faint">tokens</T>
          </Metric>
        </View>
        <T kind="kicker" style={{ marginTop: Space.xs }}>
          Tokens por tipo
        </T>
        {s.tok ? (
          <>
            <SplitBar parts={PARTS.map((p) => ({ value: s[p.key], color: p.color }))} height={12} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: Space.md, rowGap: 4 }}>
              {PARTS.map((p) => (
                <Legend key={p.key} color={p.color} label={`${p.label} ${compact(s[p.key])}`} />
              ))}
            </View>
          </>
        ) : (
          <T kind="faint">Esta herramienta no informa tokens: su uso se ve en llamadas y créditos.</T>
        )}
        <T kind="kicker" style={{ marginTop: Space.xs }}>
          Créditos
        </T>
        {cred.length ? (
          cred.map(([unit, amount]) => (
            <Row key={unit} style={{ justifyContent: 'space-between' }}>
              <T kind="muted">{unit}</T>
              <T style={{ fontWeight: '800' }}>{creditText({ unit, amount }).split(' ')[0]}</T>
            </Row>
          ))
        ) : (
          <T kind="faint">Sin créditos en el período (o la herramienta no los informa).</T>
        )}
        <T kind="kicker" style={{ marginTop: Space.xs }}>
          Por proyecto
        </T>
        {byProject.map(([p, x]) => (
          <View key={p.id} style={{ gap: 4 }}>
            <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
              <T style={{ fontWeight: '600', flex: 1 }} numberOfLines={1}>
                {p.name}
              </T>
              <T kind="faint">
                {compact(x[field])} {field === 'tok' ? 'tokens' : 'llamadas'}
              </T>
            </Row>
            <HBar value={x[field]} max={max} color={color(p)} />
          </View>
        ))}
      </Card>
    </Appear>
  );
}

/** Rendimiento por herramienta: tokens y tiempo por llamada, errores y caché aprovechada. */
function Performance({ rows }: { rows: Rows }) {
  const list = groupBy(rows, (r) => r.t).sort((a, b) => b[1].calls - a[1].calls);
  if (!list.length) return null;
  return (
    <Card>
      <T kind="h2">Rendimiento por herramienta</T>
      <T kind="faint">Promedios por llamada</T>
      {list.map(([t, s], i) => {
        const read = s.in + s.cr + s.cw;
        const errors = s.calls ? (s.fail / s.calls) * 100 : 0;
        return (
          <View key={t} style={{ gap: 6, paddingTop: Space.sm, borderTopWidth: i ? 1 : 0, borderTopColor: C.glassBorder }}>
            <Row style={{ flexWrap: 'nowrap', gap: Space.sm }}>
              <ToolAvatar tool={t} size={24} />
              <T style={{ fontWeight: '700', flex: 1 }} numberOfLines={1}>
                {toolName(t)}
              </T>
              <T kind="faint">
                {s.tok ? `${compact(s.tok / s.calls)} tok` : '—'} · {s.ms ? duration(s.ms / s.calls) : '—'}
              </T>
            </Row>
            <Row style={{ flexWrap: 'nowrap', gap: Space.md }}>
              <View style={{ flex: 1, gap: 3 }}>
                <T kind="faint">Errores {pct(errors)}</T>
                <HBar value={errors} max={100} color={errors > 15 ? C.danger : errors > 5 ? C.warn : C.ok} />
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <T kind="faint">Caché {read ? pct((s.cr / read) * 100) : '—'}</T>
                <HBar value={read ? (s.cr / read) * 100 : 0} max={100} color="#34d399" />
              </View>
            </Row>
          </View>
        );
      })}
    </Card>
  );
}

/** De qué están hechos los tokens de cada herramienta (entrada, salida y caché). */
function Composition({ rows }: { rows: Rows }) {
  const list = groupBy(rows, (r) => r.t).filter(([, s]) => s.in + s.out + s.cr + s.cw > 0);
  if (!list.length) return null;
  return (
    <Card>
      <T kind="h2">Composición de los tokens</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: Space.md, rowGap: 4 }}>
        {PARTS.map((p) => (
          <Legend key={p.key} color={p.color} label={p.label} />
        ))}
      </View>
      {list.map(([t, s]) => (
        <View key={t} style={{ gap: 4 }}>
          <Row style={{ flexWrap: 'nowrap', gap: 6 }}>
            <ToolAvatar tool={t} size={18} />
            <T style={{ fontWeight: '600' }}>{toolName(t)}</T>
          </Row>
          <SplitBar parts={PARTS.map((p) => ({ value: s[p.key], color: p.color }))} height={10} />
        </View>
      ))}
    </Card>
  );
}

function SessionStates({ runs }: { runs: { status: string; active: boolean }[] }) {
  if (!runs.length) return null;
  const m = new Map<string, number>();
  for (const r of runs) {
    const k = r.active ? 'running' : r.status;
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  const list = [...m].sort((a, b) => b[1] - a[1]);
  return (
    <Card>
      <T kind="h2">Sesiones por estado</T>
      <T style={{ fontSize: 24, fontWeight: '800' }}>
        {runs.length} <T kind="faint">sesiones</T>
      </T>
      <SplitBar parts={list.map(([k, v]) => ({ value: v, color: SESSION_STATE[k]?.[1] ?? C.faint }))} height={14} />
      {list.map(([k, v]) => (
        <Row key={k} style={{ flexWrap: 'nowrap', gap: Space.sm }}>
          <View style={{ width: 9, height: 9, borderRadius: 3, backgroundColor: SESSION_STATE[k]?.[1] ?? C.faint }} />
          <T style={{ flex: 1 }}>{SESSION_STATE[k]?.[0] ?? k}</T>
          <T style={{ fontWeight: '700' }}>
            {v} · {pct((v / runs.length) * 100)}
          </T>
        </Row>
      ))}
    </Card>
  );
}

/** Llamadas por día (en rojo, las que fallaron) con promedio, día pico, días activos y tasa de error. */
function CallsChart({ rows, days }: { rows: Rows; days: string[] }) {
  const idx = new Map(days.map((d, i) => [d, i]));
  const ok = days.map(() => 0);
  const bad = days.map(() => 0);
  for (const r of rows) {
    const i = idx.get(r.d);
    if (i === undefined) continue;
    ok[i] += r.calls - r.fail;
    bad[i] += r.fail;
  }
  const tot = days.map((_, i) => ok[i] + bad[i]);
  const all = tot.reduce((a, v) => a + v, 0);
  if (!all) return null;
  const activeDays = tot.filter(Boolean).length;
  const peak = tot.reduce((m, v, i) => (v > tot[m] ? i : m), 0);
  const errors = bad.reduce((a, v) => a + v, 0);
  return (
    <Card>
      <T kind="h2">Llamadas y errores por día</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm }}>
        <Metric label="Promedio por día activo" value={int(all / activeDays)} />
        <Metric label="Día pico" value={int(tot[peak])}>
          <T kind="faint">{shortDay(days[peak])}</T>
        </Metric>
        <Metric label="Días con actividad" value={`${activeDays}/${days.length}`} />
        <Metric label="Con error" value={pct((errors / all) * 100)} tone={errors / all > 0.1 ? C.warn : undefined} />
      </View>
      <StackedBars
        days={days}
        unit="llamadas"
        height={120}
        series={[
          { key: 'ok', label: 'bien', color: C.brand, values: ok },
          { key: 'err', label: 'con error', color: C.danger, values: bad },
        ]}
      />
    </Card>
  );
}

/** Mapa de calor herramienta × día (más intenso = más llamadas). */
function ActivityMap({ rows, days }: { rows: Rows; days: string[] }) {
  const list = perDay(rows, days, (r) => r.t, 'calls');
  if (!list.length) return null;
  const max = Math.max(...list.flatMap(([, v]) => v), 1);
  return (
    <Card>
      <T kind="h2">Mapa de actividad</T>
      <T kind="faint">Llamadas por herramienta y día</T>
      {list.map(([t, v]) => (
        <Row key={t} style={{ flexWrap: 'nowrap', gap: Space.sm }}>
          <ToolAvatar tool={t} size={18} />
          <View style={{ flex: 1, flexDirection: 'row', gap: days.length > 45 ? 1 : 2 }}>
            {v.map((n, i) => (
              <View key={i} style={{ flex: 1, height: 14, borderRadius: 2, backgroundColor: n ? toolColor(t) : C.glass, opacity: n ? 0.25 + 0.75 * (n / max) : 1 }} />
            ))}
          </View>
        </Row>
      ))}
      <Row style={{ justifyContent: 'space-between', paddingLeft: 26 }}>
        <T kind="faint">{shortDay(days[0])}</T>
        <T kind="faint">{shortDay(days[days.length - 1])}</T>
      </Row>
    </Card>
  );
}

/** La sesión en curso en la tarjeta de su proyecto: avance de sus tareas y quién trabaja ahora. */
function RunningNow({ c }: { c: CurrentRun }) {
  const waiting = c.status === 'waiting_approval';
  const tint = waiting ? C.warn : C.cyan;
  return (
    <View style={{ gap: 6, padding: Space.md, borderRadius: Radius.md, backgroundColor: waiting ? C.warnSoft : C.cyanSoft, borderWidth: 1, borderColor: tint }}>
      <Row style={{ flexWrap: 'nowrap', gap: 6 }}>
        {waiting ? <Ionicons name="pause-circle" size={14} color={tint} /> : <LiveDot color={tint} size={7} />}
        <T style={{ fontWeight: '800', color: tint, flex: 1 }}>{waiting ? 'Espera tu aprobación' : 'Sesión en curso'}</T>
        <T kind="faint">empezó {ago(c.startedAt)}</T>
      </Row>
      <T style={{ fontWeight: '700' }} numberOfLines={2}>
        {plain(c.title)}
      </T>
      {c.tasksTotal ? (
        <>
          <SplitBar
            height={8}
            parts={[
              { value: c.tasksDone, color: C.ok },
              { value: c.tasksRunning, color: C.cyan },
              { value: Math.max(0, c.tasksTotal - c.tasksDone - c.tasksRunning), color: 'rgba(255,255,255,0.08)' },
            ]}
          />
          <T kind="faint">
            {c.tasksDone} de {c.tasksTotal} tareas hechas{c.tasksRunning ? ` · ${c.tasksRunning} en curso` : ''}
          </T>
        </>
      ) : (
        <T kind="faint">{waiting ? 'Entrá a la sesión para aprobar y que siga.' : 'Todavía armando las tareas…'}</T>
      )}
      {c.working.map((w, i) => (
        <Row key={`${w.role}-${i}`} style={{ flexWrap: 'nowrap', gap: 6 }}>
          <ToolAvatar tool={w.tool} size={20} />
          <T style={{ fontWeight: '700' }} numberOfLines={1}>
            {w.role}
          </T>
          {w.task ? <T kind="mono">{w.task}</T> : null}
          <T kind="faint" style={{ marginLeft: 'auto' }}>
            {ago(w.since)}
          </T>
        </Row>
      ))}
    </View>
  );
}

function ProjectCard({ p, color, current, onPress }: { p: ProjectOverview; color: string; current: boolean; onPress: () => void }) {
  const last = p.sessions.last;
  const [txt, c] = last ? (SESSION_STATE[last.status] ?? [last.status, C.faint]) : ['', C.faint];
  const running = p.current ?? [];
  const working = running.some((r) => r.status !== 'waiting_approval');
  return (
    <Touch onPress={onPress} accessibilityLabel={`Ver las sesiones de ${p.name}`}>
      <Card glow={running.length ? (working ? 'cyan' : 'warn') : undefined} style={{ borderLeftWidth: 4, borderLeftColor: color }}>
        <Row style={{ flexWrap: 'nowrap', gap: Space.sm }}>
          <T kind="h2" style={{ flex: 1 }} numberOfLines={1}>
            {p.name}
          </T>
          {running.length ? <Badge label={working ? 'Trabajando' : 'Espera aprobación'} tone={working ? 'cyan' : 'warn'} /> : current ? <Badge label="Mirando" tone="brand" /> : null}
          <Ionicons name="chevron-forward" size={16} color={C.faint} />
        </Row>
        <View style={{ flexDirection: 'row', gap: Space.md }}>
          <Mini value={compact(p.consumption.tokens)} label="tokens · 30 días" />
          <Mini value={int(p.sessions.total)} label={p.sessions.withProblems ? `sesiones · ${p.sessions.withProblems} con problemas` : 'sesiones'} />
          <Mini value={`${p.tasks.done}/${p.tasks.total}`} label="tareas" />
        </View>
        <Spark values={p.consumption.byDay} color={color} height={30} />
        <HBar value={p.tasks.done} max={p.tasks.total || 1} color={p.tasks.total && p.tasks.done === p.tasks.total ? C.ok : C.brand} />
        {running.map((r) => (
          <RunningNow key={r.id} c={r} />
        ))}
        {running.length ? null : last ? (
          <Row style={{ flexWrap: 'nowrap', gap: Space.sm }}>
            <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: Radius.pill, borderWidth: 1, borderColor: c }}>
              <T style={{ fontSize: 11, color: c, fontWeight: '700' }}>{txt}</T>
            </View>
            <T kind="faint" style={{ flex: 1 }} numberOfLines={1}>
              {plain(last.title)}
            </T>
            <T kind="faint">{ago(last.updatedAt)}</T>
          </Row>
        ) : (
          <T kind="faint">Todavía sin sesiones.</T>
        )}
      </Card>
    </Touch>
  );
}

function Mini({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <T style={{ fontSize: 17, fontWeight: '800' }} numberOfLines={1}>
        {value}
      </T>
      <T kind="faint" numberOfLines={1}>
        {label}
      </T>
    </View>
  );
}
