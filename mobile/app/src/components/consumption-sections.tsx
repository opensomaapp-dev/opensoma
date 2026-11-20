import { useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { C, Radius, Space, toolInfo } from '@/constants/theme';
import { Badge, Card, Row, SectionTitle, T, ToolAvatar, Touch, ago } from '@/components/ui';
import { HBar, Metric, SplitBar, compact, creditText, duration, int } from '@/components/charts';

/**
 * Las partes de la pantalla de Consumo de IA que completan lo que muestra Observabilidad en la PC: el desglose (por
 * equipo, rol, modelo y sesión), el rendimiento (lo que cuesta una tarea, el retrabajo, las etapas, la tendencia, las
 * lecturas de archivos y las salidas gigantes) y cada llamada con su detalle. Los datos son los mismos de la PC
 * (`/api/observability`): acá solo se acomodan para una pantalla angosta, en listas con paginador en vez de tablas.
 */

export type Tokens = { input: number; cacheRead: number; cacheWrite: number; output: number; reasoning: number; total: number };
export type Credit = { unit: string; amount: number };
export type Group = { key: string; calls: number; tokens: Tokens; credits: Credit[]; durationMs: number; withTokens: number };
export type SessionGroup = Group & { label: string; team: string | null; from: string | null; to: string | null };
type PerfRow = { key: string; steps: number; failed: number; errorRate: number; avgMs: number | null; fallback: number; rework: number; tokensPerStep: number | null; tokens: number };
type TaskRow = { run: string; runLabel: string | null; team: string | null; task: string; title: string | null; done: boolean; steps: number; reworkSteps: number; tokens: number; durationMs: number; failed: number; tools: string[] };
export type Performance = {
  steps: number;
  tasks: TaskRow[];
  tasksDone: number;
  perDone: { tokens: number | null; durationMs: number | null; steps: number | null };
  byStage: { key: string; steps: number; tokens: number; durationMs: number; share: number }[];
  rework: { steps: number; tokens: number; share: number; durationMs: number };
  byTool: PerfRow[];
  byRole: PerfRow[];
};
export type BigOutputs = { outputs: number; chars: number; calls: number; top: { label: string; count: number; chars: number; max: number; roles: string[]; calls: number }[] };
export type Reads = {
  reads: number;
  files: number;
  rereads: number;
  rereadTokens: number;
  instructionReads: number;
  searches: number;
  edits: number;
  byRole: { role: string; reads: number; files: number; rereads: number; instructions: number; searches: number; edits: number }[];
  top: { path: string; count: number; roles: string[]; runs: number; size: number }[];
};
export type Trend = { unit: 'semana' | 'dia'; rows: { week: string; tokens: number; steps: number; tasksDone: number; tokensPerDone: number | null; reworkShare: number | null; rereadShare: number | null; bigOutputs: number }[] };
export type Call = {
  id: string;
  at: string;
  source: string;
  ref: string | null;
  refLabel: string | null;
  role: string | null;
  task: string | null;
  tool: string;
  model: string | null;
  models: { model: string; tokens: Tokens }[];
  tokens: Tokens;
  hasTokens: boolean;
  credits: Credit[];
  auth: string | null;
  durationMs: number | null;
  apiDurationMs: number | null;
  contextPct: number | null;
  lines: { added: number; removed: number } | null;
  ok: boolean | null;
  fallback?: boolean;
};
export type Capability = { tokens: string; cache: string; reasoning: string; credits: string; model: string; planUsage: string; note: string };
export type Headline = { calls: number; tokens: number; cacheHitRate: number | null; aiTimeMs: number; failed: number; tasksDone: number; tokensPerDone: number | null; reworkShare: number | null };
export type Obs = {
  summary: {
    calls: number;
    tokens: Tokens;
    cacheHitRate: number | null;
    credits: Credit[];
    aiTimeMs: number;
    failed: number;
    coverage: { tokens: number | null; cost: number | null; model: number | null };
    byDay: { day: string; tokens: number; calls: number; byTool: Record<string, number> }[];
    byTool: Group[];
    byRole: Group[];
    byModel: Group[];
    byTeam: Group[];
    bySession: SessionGroup[];
    performance: Performance;
    bigOutputs?: BigOutputs;
  };
  previous: (Headline & { from: string; to: string; days: number }) | null;
  current: Headline;
  trend: Trend;
  reads: Reads;
  calls: Call[];
  totalCalls: number;
  page: number;
  pages: number;
  capabilities: Record<string, Capability>;
};

const pct = (x: number) => `${Math.round(x * 100)}%`;
const SOURCE: Record<string, string> = { sesion: 'Sesión', chat: 'Chat', 'chat-rol': 'Chat con un rol', arquitecto: 'Arquitecto', despacho: 'Despacho de pedidos' };
const STAGE: Record<string, { label: string; color: string; hint: string }> = {
  plan: { label: 'Planificación', color: C.brand, hint: 'análisis, arquitectura y plan, antes de la primera tarea' },
  tarea: { label: 'Tareas', color: C.ok, hint: 'hacer, probar y revisar cada tarea' },
  cierre: { label: 'Cierre y entrega', color: C.warn, hint: 'documentar, publicar y el PR' },
  general: { label: 'Sesiones sin tareas', color: C.muted, hint: 'un solo pedido, sin tablero de tareas' },
};
const modelLabel = (k: string) => (k === '—' ? 'no lo informa (Codex, Kiro)' : k === 'auto' ? 'auto (Cursor no dice cuál)' : k);
const kb = (chars: number) => (chars >= 1024 * 1024 ? `${(chars / 1024 / 1024).toFixed(1).replace('.', ',')} MB` : `${Math.round(chars / 1024)} KB`);
const when = (iso: string) => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

// ─── Paginador ───────────────────────────────────────────────────────────────

/** Página de una lista que puede crecer: ninguna queda cortada ni hace la pantalla interminable. */
export function usePaged<T>(items: T[], size = 6) {
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(page, pages);
  return { rows: items.slice((current - 1) * size, current * size), page: current, pages, setPage, total: items.length };
}

export function Pager({ page, pages, total, onPage, busy }: { page: number; pages: number; total?: number; onPage: (p: number) => void; busy?: boolean }) {
  if (pages <= 1) return null;
  const btn = (icon: 'chevron-back' | 'chevron-forward', to: number, label: string) => {
    const off = to < 1 || to > pages || busy;
    return (
      <Touch onPress={() => onPage(to)} disabled={off} accessibilityLabel={label}>
        <View style={styles.pageBtn}>
          <Ionicons name={icon} size={16} color={C.ink} />
        </View>
      </Touch>
    );
  };
  return (
    <Row style={{ justifyContent: 'space-between', paddingTop: Space.sm, marginTop: Space.xs, borderTopWidth: 1, borderTopColor: C.glassBorder }}>
      {btn('chevron-back', page - 1, 'Página anterior')}
      <T kind="faint">
        Página {page} de {pages}
        {total !== undefined ? ` · ${int(total)} en total` : ''}
      </T>
      {btn('chevron-forward', page + 1, 'Página siguiente')}
    </Row>
  );
}

function Block({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <Card>
      <T kind="h2">{title}</T>
      {hint ? <T kind="faint">{hint}</T> : null}
      {children}
    </Card>
  );
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap', gap: Space.md }}>
      <T kind="muted" style={{ flexShrink: 1 }}>
        {label}
      </T>
      <T style={{ fontWeight: strong ? '800' : '600' }}>{value}</T>
    </Row>
  );
}

// ─── Desglose ────────────────────────────────────────────────────────────────

function GroupList({ title, hint, groups, total, label, color }: { title: string; hint?: string; groups: Group[]; total: number; label: (k: string) => string; color: string }) {
  const sorted = [...groups].sort((a, b) => b.tokens.total - a.tokens.total || b.calls - a.calls);
  const p = usePaged(sorted, 6);
  if (!groups.length) return null;
  const max = Math.max(...sorted.map((x) => x.tokens.total || x.calls), 1);
  return (
    <Block title={title} hint={hint}>
      {p.rows.map((g) => (
        <View key={g.key} style={{ gap: 4, paddingTop: 6 }}>
          <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap', gap: Space.sm }}>
            <T style={{ fontWeight: '600', flex: 1 }} numberOfLines={1}>
              {label(g.key)}
            </T>
            <T style={{ fontWeight: '800' }}>{g.tokens.total ? compact(g.tokens.total) : '—'}</T>
          </Row>
          <HBar value={g.tokens.total || g.calls} max={max} color={color} />
          <T kind="faint" numberOfLines={1}>
            {[g.tokens.total && total ? `${pct(g.tokens.total / total)} de los tokens` : null, `${int(g.calls)} llamadas`, g.durationMs ? duration(g.durationMs) : null, ...g.credits.map(creditText)].filter(Boolean).join(' · ')}
          </T>
        </View>
      ))}
      <Pager page={p.page} pages={p.pages} total={p.total} onPage={p.setPage} />
    </Block>
  );
}

export function Breakdown({ s, sesion, onSession }: { s: Obs['summary']; sesion: boolean; onSession: (g: SessionGroup) => void }) {
  const sessions = usePaged(s.bySession, 6);
  const tools = [...s.byTool].sort((a, b) => b.tokens.total - a.tokens.total || b.calls - a.calls);
  return (
    <>
      {tools.length ? (
        <Block title="Por herramienta" hint="Lo que consumió cada una y sus promedios por llamada">
          {tools.map((t, i) => {
            const read = t.tokens.input + t.tokens.cacheRead + t.tokens.cacheWrite;
            return (
              <Row key={t.key} style={{ flexWrap: 'nowrap', gap: Space.sm, paddingTop: 8, borderTopWidth: i ? 1 : 0, borderTopColor: C.glassBorder }}>
                <ToolAvatar tool={t.key} size={28} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
                    <T style={{ fontWeight: '700', flexShrink: 1 }} numberOfLines={1}>
                      {toolInfo(t.key).name}
                    </T>
                    <T style={{ fontWeight: '800' }}>{t.tokens.total ? compact(t.tokens.total) : '—'}</T>
                  </Row>
                  <T kind="faint" numberOfLines={1}>
                    {int(t.calls)} llamadas · {t.tokens.total ? `${compact(t.tokens.total / t.calls)} tokens c/u` : 'sin tokens'} · {t.durationMs ? `${duration(t.durationMs / t.calls)} c/u` : '—'}
                  </T>
                  <T kind="faint" numberOfLines={1}>
                    {[read ? `caché ${pct(t.tokens.cacheRead / read)}` : null, ...t.credits.map(creditText)].filter(Boolean).join(' · ') || 'sin créditos'}
                  </T>
                </View>
              </Row>
            );
          })}
        </Block>
      ) : null}
      <GroupList title="Por equipo" groups={s.byTeam} total={s.tokens.total} label={(k) => k} color={C.brand} />
      <GroupList title="Por rol" hint="Todas las herramientas" groups={s.byRole} total={s.tokens.total} label={(k) => k} color={C.cyan} />
      <GroupList title="Por modelo" groups={s.byModel} total={s.tokens.total} label={modelLabel} color={C.magenta} />
      {!sesion && s.bySession.length ? (
        <>
          <SectionTitle>Por sesión</SectionTitle>
          {sessions.rows.map((x) => (
            <Touch key={x.key} onPress={() => onSession(x)} accessibilityLabel={`Consumo de la sesión ${x.label}`}>
              <Card>
                <Row style={{ flexWrap: 'nowrap', gap: Space.sm }}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T style={{ fontWeight: '700' }} numberOfLines={2}>
                      {x.label}
                    </T>
                    <T kind="faint" numberOfLines={1}>
                      {[x.team, x.to ? ago(x.to) : null, x.durationMs ? duration(x.durationMs) : null].filter(Boolean).join(' · ')}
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
          ))}
          <Pager page={sessions.page} pages={sessions.pages} total={sessions.total} onPage={sessions.setPage} />
        </>
      ) : null}
    </>
  );
}

// ─── Rendimiento ─────────────────────────────────────────────────────────────

function PerfList({ title, rows, label, avatar }: { title: string; rows: PerfRow[]; label: (k: string) => string; avatar?: boolean }) {
  const p = usePaged(rows, 6);
  if (!rows.length) return null;
  return (
    <Block title={title} hint="De los pasos de las sesiones">
      {p.rows.map((r, i) => (
        <Row key={r.key} style={{ flexWrap: 'nowrap', gap: Space.sm, paddingTop: 8, borderTopWidth: i ? 1 : 0, borderTopColor: C.glassBorder }}>
          {avatar ? <ToolAvatar tool={r.key} size={26} /> : null}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
              <T style={{ fontWeight: '700', flexShrink: 1 }} numberOfLines={1}>
                {label(r.key)}
              </T>
              <T kind="faint">{int(r.steps)} pasos</T>
            </Row>
            <T kind="faint" numberOfLines={1}>
              {r.avgMs ? `${duration(r.avgMs)} por paso` : 'sin tiempo'} · {r.tokensPerStep ? `${compact(r.tokensPerStep)} tokens por paso` : 'sin tokens'}
            </T>
            <Row style={{ gap: 6, marginTop: 2 }}>
              {r.failed ? <Badge label={`${r.failed} con error (${pct(r.errorRate)})`} tone="danger" /> : <Badge label="sin errores" tone="ok" />}
              {r.rework ? <Badge label={`${r.rework} de retrabajo`} tone="warn" /> : null}
              {r.fallback ? <Badge label={`${r.fallback} de respaldo`} tone="neutral" /> : null}
            </Row>
          </View>
        </Row>
      ))}
      <Pager page={p.page} pages={p.pages} total={p.total} onPage={p.setPage} />
    </Block>
  );
}

const weekLabel = (w: string) => `${w.slice(8)}/${w.slice(5, 7)}`;

export function PerformanceTab({ perf, trend, reads, big }: { perf: Performance; trend: Trend; reads: Reads; big?: BigOutputs }) {
  const tasks = usePaged(perf.tasks, 5);
  const files = usePaged(reads.top, 6);
  const readRoles = usePaged(reads.byRole, 6);
  const outputs = usePaged(big?.top ?? [], 5);
  const fallback = perf.byTool.reduce((a, t) => a + t.fallback, 0);
  if (!perf.steps && !reads.reads && !big?.outputs) {
    return (
      <Card>
        <T kind="muted">El rendimiento sale de los pasos de las sesiones, y en el período no hay ninguno (solo chats o propuestas).</T>
      </Card>
    );
  }
  const maxStage = Math.max(...perf.byStage.map((x) => x.tokens), 1);
  return (
    <>
      {perf.steps ? (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm }}>
            <Metric label="Tareas terminadas" value={int(perf.tasksDone)}>
              <T kind="faint">de {perf.tasks.length} con consumo en el período</T>
            </Metric>
            <Metric label="Por tarea terminada" value={perf.perDone.tokens ? compact(perf.perDone.tokens) : '—'}>
              <T kind="faint">
                {perf.perDone.tokens ? `tokens · ${duration(perf.perDone.durationMs ?? 0)} de IA · ${Math.round(perf.perDone.steps ?? 0)} pasos` : 'todavía no terminó ninguna'}
              </T>
            </Metric>
            <Metric label="Retrabajo" value={pct(perf.rework.share)} tone={perf.rework.share > 0.25 ? C.warn : undefined}>
              <T kind="faint">
                {compact(perf.rework.tokens)} tokens en {perf.rework.steps} pasos que repitieron un rol
              </T>
            </Metric>
            <Metric label="Pasos" value={int(perf.steps)}>
              <T kind="faint">{fallback ? `${fallback} hechos por una herramienta de respaldo` : 'ninguno de respaldo'}</T>
            </Metric>
          </View>
          {perf.rework.share > 0.25 ? (
            <Card glow="warn">
              <T kind="muted">Más de un cuarto del consumo fue repetir. Mirá en las tareas más caras qué se repite: verificaciones que fallan o devoluciones del revisor.</T>
            </Card>
          ) : null}

          <Block title="Consumo por etapa" hint="En qué parte del trabajo se va el consumo">
            {perf.byStage.map((g) => {
              const st = STAGE[g.key] ?? { label: g.key, color: C.muted, hint: '' };
              return (
                <View key={g.key} style={{ gap: 4, paddingTop: 6 }}>
                  <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
                    <T style={{ fontWeight: '600', flex: 1 }} numberOfLines={1}>
                      {st.label}
                    </T>
                    <T style={{ fontWeight: '800' }}>{pct(g.share)}</T>
                  </Row>
                  <HBar value={g.tokens} max={maxStage} color={st.color} />
                  <T kind="faint" numberOfLines={2}>
                    {compact(g.tokens)} tokens · {g.steps} pasos · {duration(g.durationMs)} · {st.hint}
                  </T>
                </View>
              );
            })}
          </Block>

          <Block title="¿Funcionan los ahorros?" hint={`Por ${trend.unit === 'dia' ? 'día' : 'semana'}: si después de un cambio estos números bajan, el cambio sirvió`}>
            {trend.rows.length >= 2 ? (
              trend.rows.map((w, i) => (
                <View key={w.week} style={{ gap: 2, paddingTop: 8, borderTopWidth: i ? 1 : 0, borderTopColor: C.glassBorder }}>
                  <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
                    <T style={{ fontWeight: '700' }}>
                      {trend.unit === 'dia' ? '' : 'Semana del '}
                      {weekLabel(w.week)}
                    </T>
                    <T kind="faint">
                      {w.tasksDone} tareas · {compact(w.tokens)} tokens
                    </T>
                  </Row>
                  <Line label="Por tarea terminada" value={w.tokensPerDone ? `${compact(w.tokensPerDone)} tokens` : '—'} />
                  <Line label="Consumo que fue repetir" value={w.reworkShare === null ? '—' : pct(w.reworkShare)} />
                  <Line label="Lecturas de algo ya leído" value={w.rereadShare === null ? '—' : pct(w.rereadShare)} />
                  <Line label="Salidas gigantes" value={int(w.bigOutputs)} />
                </View>
              ))
            ) : (
              <T kind="muted">{trend.rows.length ? 'Todas las sesiones del período son del mismo día: la tendencia aparece cuando haya sesiones en al menos dos días distintos.' : 'No hay sesiones en el período.'}</T>
            )}
          </Block>

          <PerfList title="Rendimiento por herramienta" rows={perf.byTool} label={(k) => toolInfo(k).name} avatar />
          <PerfList title="Rendimiento por rol" rows={perf.byRole} label={(k) => k} />

          {perf.tasks.length ? (
            <Block title="Tareas" hint="Cuánto costó cada una y cuánto de eso fue repetir">
              {tasks.rows.map((t, i) => (
                <View key={`${t.run}|${t.task}`} style={{ gap: 3, paddingTop: 8, borderTopWidth: i ? 1 : 0, borderTopColor: C.glassBorder }}>
                  <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap', gap: Space.sm }}>
                    <T style={{ fontWeight: '700', flex: 1 }} numberOfLines={2}>
                      {t.task}
                      {t.title ? ` · ${t.title}` : ''}
                    </T>
                    <T style={{ fontWeight: '800' }}>{compact(t.tokens)}</T>
                  </Row>
                  <T kind="faint" numberOfLines={1}>
                    {[t.runLabel, t.team].filter(Boolean).join(' · ')}
                  </T>
                  <Row style={{ gap: 6 }}>
                    <Badge label={t.done ? 'terminada' : 'en curso o sin terminar'} tone={t.done ? 'ok' : 'neutral'} />
                    <Badge label={`${t.steps} pasos · ${duration(t.durationMs)}`} tone="neutral" />
                    {t.reworkSteps ? <Badge label={`${t.reworkSteps} de retrabajo`} tone="warn" /> : null}
                    {t.failed ? <Badge label={`${t.failed} con error`} tone="danger" /> : null}
                  </Row>
                </View>
              ))}
              <Pager page={tasks.page} pages={tasks.pages} total={tasks.total} onPage={tasks.setPage} />
            </Block>
          ) : null}
        </>
      ) : null}

      {reads.reads ? (
        <Block title="Lecturas de archivos" hint="Cuánto vuelven a leer los agentes lo mismo: contexto que se paga de nuevo">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm, marginTop: Space.xs }}>
            <Metric label="Lecturas" value={int(reads.reads)}>
              <T kind="faint">{int(reads.files)} archivos distintos</T>
            </Metric>
            <Metric label="Relecturas" value={int(reads.rereads)} tone={reads.reads && reads.rereads / reads.reads > 0.3 ? C.warn : undefined}>
              <T kind="faint">{reads.reads ? `${pct(reads.rereads / reads.reads)} de las lecturas` : ''}</T>
            </Metric>
            <Metric label="Tokens releídos" value={`~${compact(reads.rereadTokens)}`}>
              <T kind="faint">estimado por el tamaño de cada archivo</T>
            </Metric>
            <Metric label="Instrucciones" value={int(reads.instructionReads)}>
              <T kind="faint">
                lecturas del rol, skills y prompt · {int(reads.searches)} búsquedas · {int(reads.edits)} ediciones
              </T>
            </Metric>
          </View>
          <T kind="kicker" style={{ marginTop: Space.sm }}>
            Por rol
          </T>
          {readRoles.rows.map((r) => (
            <Line key={r.role} label={r.role} value={`${int(r.reads)} lecturas · ${int(r.files)} distintos · relee ${int(r.rereads)}`} />
          ))}
          <Pager page={readRoles.page} pages={readRoles.pages} total={readRoles.total} onPage={readRoles.setPage} />
          <T kind="kicker" style={{ marginTop: Space.sm }}>
            Los más leídos
          </T>
          {files.rows.map((f) => (
            <View key={f.path} style={{ paddingTop: 4 }}>
              <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap', gap: Space.sm }}>
                <T style={{ flex: 1, fontSize: 13, fontFamily: 'monospace' }} numberOfLines={1}>
                  {f.path}
                </T>
                <T style={{ fontWeight: '800' }}>{f.count}×</T>
              </Row>
              <T kind="faint" numberOfLines={1}>
                {f.roles.length} {f.roles.length === 1 ? 'rol' : 'roles'} · {f.runs} {f.runs === 1 ? 'sesión' : 'sesiones'}
                {f.size ? ` · ${kb(f.size)}` : ''}
              </T>
            </View>
          ))}
          <Pager page={files.page} pages={files.pages} total={files.total} onPage={files.setPage} />
        </Block>
      ) : null}

      {big?.outputs ? (
        <Block title="Salidas gigantes" hint="Comandos que le devolvieron al agente más de 100 KB: todo eso queda en su contexto y se paga en cada vuelta">
          <T kind="muted" style={{ marginTop: Space.xs }}>
            {int(big.outputs)} salidas en {int(big.calls)} llamadas · {kb(big.chars)} de texto que entró al contexto de los agentes.
          </T>
          {outputs.rows.map((o, i) => (
            <View key={o.label + i} style={{ paddingTop: 6 }}>
              <T style={{ fontSize: 13, fontFamily: 'monospace' }} numberOfLines={2}>
                {o.label}
              </T>
              <T kind="faint" numberOfLines={1}>
                {o.count}× · {kb(o.chars)} · hasta {kb(o.max)}
                {o.roles.length ? ` · ${o.roles.join(', ')}` : ''}
              </T>
            </View>
          ))}
          <Pager page={outputs.page} pages={outputs.pages} total={outputs.total} onPage={outputs.setPage} />
          <T kind="faint" style={{ marginTop: Space.xs }}>
            Conviene que el comando muestre solo el resumen y los errores, o mande el resto a un archivo.
          </T>
        </Block>
      ) : null}
    </>
  );
}

// ─── Llamadas ────────────────────────────────────────────────────────────────

const MARK: Record<string, { text: string; tone: 'ok' | 'warn' | 'neutral' }> = { si: { text: 'sí', tone: 'ok' }, parcial: { text: 'en parte', tone: 'warn' }, no: { text: 'no', tone: 'neutral' } };
const CAPS: { key: keyof Omit<Capability, 'note'>; label: string }[] = [
  { key: 'tokens', label: 'Tokens' },
  { key: 'cache', label: 'Caché' },
  { key: 'reasoning', label: 'Razonamiento' },
  { key: 'credits', label: 'Créditos' },
  { key: 'model', label: 'Modelo real' },
  { key: 'planUsage', label: 'Uso del plan' },
];

export function CallsTab({ d, busy, onPage, onRun }: { d: Obs; busy: boolean; onPage: (p: number) => void; onRun: (run: string) => void }) {
  const [open, setOpen] = useState<Call | null>(null);
  const [caps, setCaps] = useState(false);
  return (
    <>
      <CallSheet call={open} onClose={() => setOpen(null)} onRun={onRun} />
      <Block title={`Llamadas (${int(d.totalCalls)})`} hint="Las más nuevas primero. Tocá una para ver su detalle">
        {d.calls.map((c, i) => (
          <Touch key={c.id} onPress={() => setOpen(c)} accessibilityLabel={`Detalle de la llamada de ${c.role ?? c.refLabel ?? toolInfo(c.tool).name}`}>
            <Row style={{ flexWrap: 'nowrap', gap: Space.sm, paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: C.glassBorder }}>
              <ToolAvatar tool={c.tool} size={28} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Row style={{ flexWrap: 'nowrap', gap: 4 }}>
                  <T style={{ fontWeight: '700', flexShrink: 1 }} numberOfLines={1}>
                    {c.role ?? c.refLabel ?? SOURCE[c.source] ?? c.source}
                    {c.role && c.task ? ` · ${c.task}` : ''}
                  </T>
                  {c.ok === false ? <Ionicons name="warning" size={13} color={C.danger} accessibilityLabel="terminó con error" /> : null}
                </Row>
                <T kind="faint" numberOfLines={1}>
                  {when(c.at)} · {SOURCE[c.source] ?? c.source} · {toolInfo(c.tool).name}
                  {c.model ? ` · ${c.model}` : ''}
                </T>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <T style={{ fontWeight: '800' }}>{c.hasTokens ? compact(c.tokens.total) : '—'}</T>
                <T kind="faint">{c.durationMs ? duration(c.durationMs) : c.apiDurationMs ? duration(c.apiDurationMs) : c.credits.length ? creditText(c.credits[0]) : ''}</T>
              </View>
            </Row>
          </Touch>
        ))}
        <Pager page={d.page} pages={d.pages} total={d.totalCalls} onPage={onPage} busy={busy} />
      </Block>

      <Card>
        <Touch onPress={() => setCaps((v) => !v)} accessibilityLabel="Qué informa cada herramienta">
          <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
            <View style={{ flex: 1 }}>
              <T kind="h2">Qué informa cada herramienta</T>
              <T kind="faint">Por qué algunas llamadas no traen tokens, créditos o modelo</T>
            </View>
            <Ionicons name={caps ? 'chevron-up' : 'chevron-down'} size={18} color={C.muted} />
          </Row>
        </Touch>
        {caps
          ? Object.entries(d.capabilities).map(([tool, c]) => (
              <View key={tool} style={{ gap: 4, paddingTop: 10, marginTop: 6, borderTopWidth: 1, borderTopColor: C.glassBorder }}>
                <Row style={{ gap: 6, flexWrap: 'nowrap' }}>
                  <ToolAvatar tool={tool} size={22} />
                  <T style={{ fontWeight: '700' }}>{toolInfo(tool).name}</T>
                </Row>
                <Row style={{ gap: 6 }}>
                  {CAPS.map((k) => {
                    const m = MARK[c[k.key]] ?? MARK.no;
                    return <Badge key={k.key} label={`${k.label}: ${m.text}`} tone={m.tone} />;
                  })}
                </Row>
                <T kind="faint">{c.note}</T>
              </View>
            ))
          : null}
      </Card>
    </>
  );
}

function CallSheet({ call: c, onClose, onRun }: { call: Call | null; onClose: () => void; onRun: (run: string) => void }) {
  const insets = useSafeAreaInsets();
  const ofSession = c && ['sesion', 'chat-rol', 'despacho'].includes(c.source) && c.ref;
  return (
    <Modal visible={Boolean(c)} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="Cerrar" />
      {c ? (
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, Space.lg) }]}>
          <LinearGradient colors={['#161827', '#0c0e16']} style={StyleSheet.absoluteFill} />
          <View style={styles.handle} />
          <ScrollView style={{ maxHeight: 560 }} contentContainerStyle={{ gap: Space.sm }}>
            <Row style={{ flexWrap: 'nowrap', gap: Space.md }}>
              <ToolAvatar tool={c.tool} size={36} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T kind="h2">{toolInfo(c.tool).name}</T>
                {c.model ? (
                  <T kind="faint" numberOfLines={1} style={{ fontFamily: 'monospace' }}>
                    {c.model}
                  </T>
                ) : null}
              </View>
            </Row>
            <T kind="muted">
              {[SOURCE[c.source] ?? c.source, c.role, c.task, new Date(c.at).toLocaleString()].filter(Boolean).join(' · ')}
            </T>
            <Row style={{ gap: 6 }}>
              {c.ok === false ? <Badge label="terminó con error" tone="danger" /> : null}
              {c.fallback ? <Badge label="respaldo de otra herramienta" tone="warn" /> : null}
            </Row>
            {c.refLabel ? (
              <T kind="faint" numberOfLines={2}>
                {c.refLabel}
              </T>
            ) : null}

            <T kind="kicker" style={{ marginTop: Space.xs }}>
              Tokens
            </T>
            {c.hasTokens ? (
              <>
                <SplitBar
                  parts={[
                    { value: c.tokens.input, color: '#60a5fa' },
                    { value: c.tokens.cacheRead, color: '#34d399' },
                    { value: c.tokens.cacheWrite, color: '#fbbf24' },
                    { value: c.tokens.output, color: '#f472b6' },
                  ]}
                />
                <Line label="Entrada (sin caché)" value={int(c.tokens.input)} />
                <Line label="Caché leída" value={int(c.tokens.cacheRead)} />
                <Line label="Caché escrita" value={int(c.tokens.cacheWrite)} />
                <Line label="Salida" value={int(c.tokens.output)} />
                <Line label="   de eso, razonamiento" value={int(c.tokens.reasoning)} />
                <Line label="Total" value={int(c.tokens.total)} strong />
              </>
            ) : (
              <T kind="faint">{toolInfo(c.tool).name} no informa tokens.</T>
            )}

            <T kind="kicker" style={{ marginTop: Space.xs }}>
              Créditos y tiempo
            </T>
            {c.credits.map((x) => (
              <Line key={x.unit} label={x.unit} value={x.amount.toFixed(3).replace('.', ',')} />
            ))}
            <Line label="Cómo paga" value={c.auth === 'plan' ? 'con el plan' : c.auth === 'api' ? 'por uso (API)' : c.auth === 'local' ? 'local (gratis)' : 'no lo informa'} />
            {c.durationMs ? <Line label="Duración del paso" value={duration(c.durationMs)} /> : null}
            {c.apiDurationMs ? <Line label="Tiempo del modelo" value={duration(c.apiDurationMs)} /> : null}
            {c.contextPct !== null && c.contextPct !== undefined ? <Line label="Contexto usado" value={`${c.contextPct.toFixed(1).replace('.', ',')}%`} /> : null}
            {c.lines ? <Line label="Líneas de código" value={`+${c.lines.added} −${c.lines.removed}`} /> : null}

            {c.models?.length > 1 ? (
              <>
                <T kind="kicker" style={{ marginTop: Space.xs }}>
                  Por modelo
                </T>
                {c.models.map((m) => (
                  <Line key={m.model} label={m.model} value={`${int(m.tokens.input + m.tokens.cacheRead + m.tokens.cacheWrite + m.tokens.output)} tokens`} />
                ))}
              </>
            ) : null}

            {ofSession ? (
              <Touch onPress={() => (onClose(), onRun(String(c.ref)))} accessibilityLabel="Ver la sesión">
                <View style={styles.link}>
                  <Ionicons name="open-outline" size={16} color="#c9c2ff" />
                  <T style={{ fontWeight: '700', color: '#c9c2ff' }}>Ver la sesión</T>
                </View>
              </Touch>
            ) : null}
          </ScrollView>
        </View>
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  pageBtn: { width: 36, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: C.glassStrong, borderWidth: 1, borderColor: C.glassBorder },
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: { borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl, padding: Space.lg, gap: Space.xs, overflow: 'hidden', borderWidth: 1, borderColor: C.glassBorderStrong },
  handle: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: C.glassBorderStrong, marginBottom: Space.md },
  link: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Space.sm, padding: Space.md, marginTop: Space.sm, borderRadius: Radius.md, borderWidth: 1, borderColor: 'rgba(124,108,255,0.55)', backgroundColor: 'rgba(124,108,255,0.08)' },
});
