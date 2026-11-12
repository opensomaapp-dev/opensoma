import { useEffect, useRef, useState } from 'react';
import { Alert, Linking, Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { C, G, Radius, Space } from '@/constants/theme';
import { Appear, Badge, Btn, Card, ErrorBox, Field, LiveDot, Loading, Progress, Prose, Row, Screen, SectionTitle, StatusBadge, T, Touch, ago, statusTone, tap, toneColor, hexAlpha, plain, type Tone } from '@/components/ui';
import { QuestionCard } from '@/components/question-card';
import { describe } from '@/components/events';
import { GateChip, RoleCard } from '@/components/role-card';
import { Exchanges } from '@/components/exchanges';
import { computeRoles } from '@/lib/roles';
import { useSession } from '@/lib/session';
import { usePoll } from '@/lib/use-poll';
import type { PersonQuestion, RunDetail, RunEvent, RunTask } from '@/lib/types';

const TASK: Record<RunTask['status'], { label: string; tone: Tone; icon: 'ellipse-outline' | 'sync' | 'checkmark-circle' | 'close-circle' }> = {
  pending: { label: 'Pendiente', tone: 'neutral', icon: 'ellipse-outline' },
  running: { label: 'En curso', tone: 'cyan', icon: 'sync' },
  done: { label: 'Hecha', tone: 'ok', icon: 'checkmark-circle' },
  blocked: { label: 'Bloqueada', tone: 'danger', icon: 'close-circle' },
};
const EVENT_TONE: Record<string, Tone> = { accent: 'cyan', warn: 'warn', ok: 'ok', danger: 'danger', neutral: 'neutral' };
const HERO: Record<Tone, readonly [string, string]> = { cyan: G.aurora, brand: G.brand, ok: G.ok, warn: G.attention, danger: G.danger, neutral: ['#3a3f55', '#1b1e2b'] };

/** Una corrida en vivo: estado, aprobación, consultas, tareas, actividad y entrega. Sin el Revisor (eso es en la PC). */
export default function Corrida() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api } = useSession();
  // Los eventos se piden de a poco (solo los nuevos) y se juntan acá
  const acc = useRef<{ next: number; events: RunEvent[] }>({ next: 0, events: [] });
  const run = usePoll(async () => {
    const d = await api<RunDetail>('GET', `/api/runs/${encodeURIComponent(id)}?since=${acc.current.next}`);
    acc.current = { next: d.next, events: [...acc.current.events, ...d.events].slice(-3000) };
    return { ...d, events: acc.current.events };
  }, 4000);
  const questions = usePoll(() => api<{ items: PersonQuestion[] }>('GET', `/api/questions?run=${encodeURIComponent(id)}`), 8000);
  const [busy, setBusy] = useState<string | null>(null);
  // Acción enviada y aceptada (aprobar, pedir cambios, retomar): los botones se ocultan hasta que la sesión cambie de
  // estado, así no se puede volver a tocar mientras arranca. Si en 90 s no cambió nada, vuelven (para reintentar).
  const [sent, setSent] = useState<{ action: string; key: string } | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [showOrder, setShowOrder] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [allActivity, setAllActivity] = useState(false);
  // Actividad: tarjetas de los agentes; la línea de tiempo completa, a pedido
  const [timeline, setTimeline] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const isRunning = run.data?.state?.status === 'running' && !run.data?.stale;
  useEffect(() => {
    if (!isRunning) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [isRunning]);

  async function act(action: 'approve' | 'reject' | 'resume' | 'stop', extra: Record<string, unknown> = {}) {
    setBusy(action);
    try {
      await api('POST', `/api/runs/${encodeURIComponent(id)}`, { action, ...extra });
      tap(action === 'approve' ? 'success' : 'light');
      if (action !== 'stop') {
        setSent({ action, key: stateKey });
        setTimeout(() => setSent(null), 90_000);
      }
      if (action === 'reject') {
        setRejecting(false);
        setFeedback('');
      }
      setTimeout(run.reload, 800);
    } catch (err) {
      Alert.alert('No se pudo', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  function remove() {
    Alert.alert('¿Eliminar esta sesión?', 'Se borra su historial, consultas y tareas del tablero. Los cambios del equipo quedan en tu PC (en su rama de git). No se puede deshacer.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: async () => {
          setBusy('delete');
          try {
            await api('DELETE', `/api/runs/${encodeURIComponent(id)}`);
            tap('success');
            router.back();
          } catch (err) {
            Alert.alert('No se pudo', err instanceof Error ? err.message : String(err));
            setBusy(null);
          }
        },
      },
    ]);
  }

  const stateKey = `${run.data?.state?.status ?? ''}|${run.data?.state?.gate?.at ?? ''}|${run.data?.state?.pid ?? ''}`;
  if (run.loading && !run.data) return <Loading />;
  const d = run.data;
  const s = d?.state;
  if (!s) {
    return (
      <Screen padTop={false} onRefresh={run.reload}>
        {run.error ? <ErrorBox text={run.error} /> : <T kind="muted">La sesión está arrancando…</T>}
        {d?.cliLog ? <T kind="mono">{d.cliLog.trim().split('\n').slice(-15).join('\n')}</T> : null}
      </Screen>
    );
  }

  const pending = (questions.data?.items ?? []).filter((q) => q.answer === null);
  const tasks = [...Object.values(s.tasks ?? {}), ...Object.values(s.closeTaskInfo ?? {})];
  const doneTasks = tasks.filter((t) => t.status === 'done').length;
  const lines = d.events
    .map((e) => ({ e, l: describe(e) }))
    .filter((x) => x.l)
    .reverse();
  const shown = allActivity ? lines : lines.slice(0, 20);
  const groups = computeRoles(s, d.events, d.stale);
  const working = s.status === 'running' && !d.stale;
  const canResume = ['failed', 'stopped', 'blocked'].includes(s.status) || d.stale;
  const tone = d.stale ? 'danger' : statusTone(s.status);
  const isFinal = s.gate?.key.startsWith('final');
  // Mientras la acción enviada no se refleje en el estado (misma aprobación pendiente o misma sesión frenada)
  const pendingAction = sent && sent.key === stateKey ? sent.action : null;
  const anyBusy = Boolean(busy);

  return (
    <Screen padTop={false} onRefresh={() => (run.reload(), questions.reload())}>
      {/* Encabezado con el color del estado */}
      <Appear>
        <LinearGradient colors={[hexAlpha(HERO[tone][0], 0.35), hexAlpha(HERO[tone][1], 0.08)]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: Radius.xl, padding: Space.lg, gap: Space.md, borderWidth: 1, borderColor: C.glassBorderStrong }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <StatusBadge status={s.status} stale={d.stale} />
            <T kind="faint">{ago(s.createdAt)}</T>
          </Row>
          <Pressable onPress={() => setShowOrder(!showOrder)}>
            <T style={{ fontSize: 20, fontWeight: '800', lineHeight: 27, letterSpacing: -0.3 }} numberOfLines={showOrder ? undefined : 4}>
              {showOrder ? s.order : plain(s.order)}
            </T>
            {s.order.length > 160 ? <T kind="faint" style={{ marginTop: 4 }}>{showOrder ? 'Ver menos' : 'Ver la orden completa'}</T> : null}
          </Pressable>
          {tasks.length ? (
            <View style={{ gap: 6 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T kind="label">
                  {doneTasks} de {tasks.length} tareas
                </T>
              </Row>
              <Progress value={doneTasks / tasks.length} colors={HERO[tone]} height={8} />
            </View>
          ) : null}
          {d.stale ? <T style={{ color: C.danger }}>Se cortó: figura trabajando, pero el proceso ya no existe. Retomala y sigue desde el último paso terminado.</T> : null}
          {s.reason && !working && s.status !== 'waiting_approval' ? <T style={{ color: s.status === 'done' ? C.ok : C.danger }}>{s.reason}</T> : null}
          {working || canResume ? (
            <Row>
              {working ? (
                <Btn
                  title="Detener"
                  variant="secondary"
                  icon="stop"
                  busy={busy === 'stop'}
                  style={{ flex: 1 }}
                  onPress={() =>
                    Alert.alert('¿Detener la sesión?', 'Lo terminado queda guardado; el paso en curso se corta y se rehace si la retomás.', [
                      { text: 'Cancelar', style: 'cancel' },
                      { text: 'Detener', style: 'destructive', onPress: () => act('stop') },
                    ])
                  }
                />
              ) : null}
              {canResume ? (
                <Btn
                  title={pendingAction === 'resume' ? 'Retomando…' : 'Retomar'}
                  icon="play"
                  busy={busy === 'resume' || pendingAction === 'resume'}
                  disabled={anyBusy || pendingAction === 'resume'}
                  onPress={() => act('resume')}
                  style={{ flex: 1 }}
                />
              ) : null}
            </Row>
          ) : null}
          {/* El equipo de esta sesión como robots, en la Oficina (de costado y a pantalla completa) */}
          <Btn title="Ver en la Oficina" variant="secondary" icon="business" onPress={() => router.push({ pathname: '/office', params: { run: id } })} />
          {!working && s.status !== 'waiting_approval' ? <Btn title="Eliminar la sesión" variant="secondary" icon="trash-outline" busy={busy === 'delete'} onPress={remove} /> : null}
        </LinearGradient>
      </Appear>

      {/* Aprobación */}
      {s.status === 'waiting_approval' && s.gate ? (
        <Appear index={1}>
          <Card glow="warn">
            <Row style={{ flexWrap: 'nowrap', gap: Space.md }}>
              <LinearGradient colors={G.attention} style={{ width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="hand-left" size={19} color="#fff" />
              </LinearGradient>
              <T kind="h2" style={{ flex: 1 }}>
                {isFinal ? 'Revisión final' : 'El equipo espera tu aprobación'}
              </T>
            </Row>
            <T>{s.gate.message}</T>
            <T kind="faint">Para revisar archivo por archivo, usá el Revisor en la PC.</T>
            {pendingAction === 'approve' || pendingAction === 'reject' ? (
              <Row style={{ gap: Space.sm }}>
                <LiveDot color={C.ok} size={8} />
                <T style={{ color: C.ok, fontWeight: '700', flex: 1 }}>
                  {pendingAction === 'approve' ? (isFinal ? 'Listo: la sesión se da por terminada…' : 'Aprobado: el equipo sigue trabajando…') : 'Enviado: el equipo está aplicando los cambios…'}
                </T>
              </Row>
            ) : rejecting ? (
              <>
                <Field value={feedback} onChangeText={setFeedback} placeholder="Qué tiene que cambiar" multiline autoFocus />
                <Row style={{ flexWrap: 'nowrap' }}>
                  <Btn title="Cancelar" variant="ghost" disabled={anyBusy} onPress={() => setRejecting(false)} style={{ flex: 1 }} />
                  <Btn title="Enviar" icon="send" busy={busy === 'reject'} disabled={anyBusy || feedback.trim().length < 5} onPress={() => act('reject', { feedback })} style={{ flex: 1 }} />
                </Row>
              </>
            ) : (
              <Row style={{ flexWrap: 'nowrap' }}>
                {!isFinal ? <Btn title="Pedir cambios" variant="secondary" icon="refresh" disabled={anyBusy} onPress={() => setRejecting(true)} style={{ flex: 1 }} /> : null}
                <Btn
                  title={busy === 'approve' ? 'Aprobando…' : isFinal ? 'Dar por terminada' : 'Aprobar'}
                  variant="success"
                  icon="checkmark"
                  busy={busy === 'approve'}
                  disabled={anyBusy}
                  onPress={() => act('approve')}
                  style={{ flex: 1 }}
                />
              </Row>
            )}
          </Card>
        </Appear>
      ) : null}

      {pending.map((q, i) => (
        <Appear key={q.id} index={i + 1}>
          <QuestionCard q={q} onAnswered={() => (questions.reload(), run.reload())} />
        </Appear>
      ))}

      {(s.deliverables ?? []).length ? (
        <Card glow="ok">
          <T kind="h2">Entregado</T>
          {s.deliverables!.map((x) =>
            /^https?:\/\//.test(x.value) ? (
              <Btn key={x.value} title={/\/pull\/\d+/.test(x.value) ? 'Ver pull request' : 'Ver entrega'} variant="secondary" icon="open-outline" onPress={() => Linking.openURL(x.value)} />
            ) : (
              <T key={x.value} selectable>
                {x.role}: {x.value}
              </T>
            ),
          )}
        </Card>
      ) : null}

      {/* Tareas */}
      {tasks.length ? (
        <>
          <SectionTitle>Tareas</SectionTitle>
          <Card>
            {tasks.map((t, i) => (
              <Touch key={t.id} onPress={() => router.push({ pathname: '/task/[task]', params: { task: t.id, run: id } })} accessibilityLabel={`Ver ${t.id}`}>
              <View style={{ flexDirection: 'row', gap: Space.md, paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: C.glassBorder }}>
                <Ionicons name={TASK[t.status]?.icon ?? 'ellipse-outline'} size={20} color={toneColor(TASK[t.status]?.tone ?? 'neutral')} style={{ marginTop: 1 }} />
                <View style={{ flex: 1, gap: 2 }}>
                  <T style={{ fontWeight: '600' }}>{t.title}</T>
                  <T kind="faint">
                    {t.id}
                    {t.role ? ` · ${t.role}` : ''}
                  </T>
                  {t.status === 'blocked' && t.reason ? <T style={{ color: C.danger, fontSize: 13 }}>{t.reason}</T> : null}
                </View>
                <View style={{ alignItems: 'flex-end', gap: 6 }}>
                  <Badge label={TASK[t.status]?.label ?? t.status} tone={TASK[t.status]?.tone ?? 'neutral'} />
                  <Ionicons name="chevron-forward" size={16} color={C.faint} />
                </View>
              </View>
              </Touch>
            ))}
          </Card>
        </>
      ) : null}

      {d.report ? (
        <Card>
          <Pressable onPress={() => setShowReport(!showReport)}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Row>
                <Ionicons name="document-text" size={18} color={C.cyan} />
                <T kind="h2">Informe de la entrega</T>
              </Row>
              <Ionicons name={showReport ? 'chevron-up' : 'chevron-down'} size={18} color={C.faint} />
            </Row>
          </Pressable>
          {showReport ? <Prose text={d.report} /> : null}
        </Card>
      ) : null}

      {/* Consumo de IA de esta sesión (tokens, créditos y tiempo, por herramienta y por rol) */}
      <Touch onPress={() => router.push({ pathname: '/consumption', params: { sesion: id, titulo: plain(s.order).split('\n')[0] } })} accessibilityLabel="Ver el consumo de esta sesión">
        <Card>
          <Row style={{ flexWrap: 'nowrap', gap: Space.sm }}>
            <Ionicons name="analytics" size={18} color={C.ok} />
            <T style={{ flex: 1, fontWeight: '700' }}>Consumo de IA de esta sesión</T>
            <Ionicons name="chevron-forward" size={16} color={C.faint} />
          </Row>
        </Card>
      </Touch>

      {/* Actividad: una tarjeta por agente (como el tablero del panel); tocarla abre lo que hizo */}
      <SectionTitle>Actividad</SectionTitle>
      {groups.map(({ stage, roles }) => (
        <View key={stage.key} style={{ gap: Space.sm }}>
          <Row style={{ flexWrap: 'nowrap', gap: Space.sm }}>
            <T style={{ fontWeight: '800' }}>{stage.label}</T>
            <T kind="faint" style={{ flex: 1 }} numberOfLines={1}>
              {stage.hint}
            </T>
            <T kind="faint">
              {roles.filter((r) => r.status === 'done').length}/{roles.length}
            </T>
          </Row>
          {roles.map((r) => (
            <View key={r.id} style={{ gap: Space.sm }}>
              <RoleCard role={r} now={now} onPress={() => router.push({ pathname: '/run/agent', params: { id, role: r.id } })} />
              <GateChip gate={r.gate} />
            </View>
          ))}
        </View>
      ))}
      {/* Entre agentes: devoluciones y preguntas */}
      <Exchanges events={d.events} toolOf={(role) => s.teamSnapshot?.roles.find((r) => r.id === role)?.tool} />
      {groups.length ? (
        <Btn title={timeline ? 'Ocultar la línea de tiempo' : 'Ver la línea de tiempo completa'} variant="ghost" icon="list" onPress={() => setTimeline(!timeline)} />
      ) : null}
      {!groups.length || timeline ? (
        <Card>
        {shown.map(({ e, l }, i) => {
          const tt = EVENT_TONE[l!.tone] ?? 'neutral';
          return (
            <View key={`${e.at}-${i}`} style={{ flexDirection: 'row', gap: Space.md }}>
              <View style={{ alignItems: 'center', width: 26 }}>
                <View style={{ width: 26, height: 26, borderRadius: 9, backgroundColor: hexAlpha(toneColor(tt), 0.16), alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={l!.icon} size={13} color={toneColor(tt)} />
                </View>
                {i < shown.length - 1 ? <View style={{ flex: 1, width: 1, backgroundColor: C.glassBorder, marginVertical: 2 }} /> : null}
              </View>
              <View style={{ flex: 1, paddingBottom: Space.md }}>
                <T>
                  <T style={{ fontWeight: '800' }}>{l!.who}</T> <T kind="muted">{l!.text}</T>
                </T>
                {l!.detail ? (
                  <T kind="muted" numberOfLines={4} style={{ marginTop: 2 }}>
                    {l!.detail}
                  </T>
                ) : null}
                <T kind="faint" style={{ marginTop: 2 }}>
                  {new Date(e.at).toLocaleTimeString('es-AR', { hourCycle: 'h23', hour: '2-digit', minute: '2-digit' })}
                </T>
              </View>
            </View>
          );
        })}
        {!lines.length ? <T kind="muted">Todavía no hay actividad.</T> : null}
        {lines.length > 20 ? <Btn title={allActivity ? 'Ver menos' : `Ver toda la actividad (${lines.length})`} variant="ghost" onPress={() => setAllActivity(!allActivity)} /> : null}
        </Card>
      ) : null}
    </Screen>
  );
}
