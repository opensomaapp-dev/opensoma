import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Ionicons from '@expo/vector-icons/Ionicons';
import { C, G, Radius, Space } from '@/constants/theme';
import { Appear, Badge, Card, Progress, Prose, Row, T, hexAlpha, stripLinks, toneColor, type IconName, type Tone } from '@/components/ui';
import { useSession } from '@/lib/session';
import { usePoll } from '@/lib/use-poll';

type Criterion = { index: number; text: string; checked: boolean };
type HistoryItem = { at: string; kind: 'step' | 'handoff' | 'question' | 'answer' | 'verify' | 'status'; role?: string; ok?: boolean; result?: string | null; costUsd?: number | null; durationMs?: number | null; text: string };
export type TaskDetail = {
  board: {
    id: string;
    title: string;
    status: string;
    labels: string[];
    createdAt: string;
    updatedAt: string;
    description: string | null;
    acceptanceCriteria: Criterion[];
    implementationNotes: string | null;
    dependencies: { id: string; title: string; status: string }[];
  } | null;
  boardError: string | null;
  run: { id: string; title: string; status: 'pending' | 'running' | 'done' | 'blocked'; reason?: string; role?: string; attempts?: Record<string, number>; close?: boolean } | null;
  history: HistoryItem[];
  costUsd: number;
};

const STATUS: Record<string, { label: string; tone: Tone; icon: IconName; colors: readonly [string, string] }> = {
  pending: { label: 'Pendiente', tone: 'neutral', icon: 'ellipse-outline', colors: ['#3a3f55', '#1b1e2b'] },
  running: { label: 'En curso', tone: 'cyan', icon: 'sync', colors: G.aurora },
  done: { label: 'Hecha', tone: 'ok', icon: 'checkmark-circle', colors: G.ok },
  blocked: { label: 'Bloqueada', tone: 'danger', icon: 'close-circle', colors: G.danger },
};

/** Lee el detalle de una tarea de una sesión (cada 5 s, mientras se mira). */
export function useTaskDetail(run: string, task: string) {
  const { api } = useSession();
  return usePoll(() => api<TaskDetail>('GET', `/api/runs/${encodeURIComponent(run)}?view=task&task=${encodeURIComponent(task)}`), 5000);
}

/**
 * El detalle de una tarea del tablero: qué hay que hacer, los criterios, de qué depende y qué hizo el equipo. Lo usan
 * la pantalla de la tarea y el pizarrón de la Oficina (que muestra el robot de cada agente con `renderAgent`).
 */
export function TaskDetailContent({ data, task, renderAgent }: { data: TaskDetail; task: string; renderAgent?: (role: string) => ReactNode }) {
  const { board, run: rt, history } = data;
  const st = STATUS[rt?.status ?? ''] ?? STATUS[board?.status === 'Done' ? 'done' : 'pending'];
  const criteria = board?.acceptanceCriteria ?? [];
  const checked = criteria.filter((c) => c.checked).length;
  const attempts = Object.values(rt?.attempts ?? {}).reduce((a, b) => a + b, 0);
  const steps = history.filter((h) => h.kind === 'step').length;

  return (
    <Fragment>
      {/* Encabezado con el color del estado */}
      <Hero colors={st.colors}>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: Radius.pill, backgroundColor: 'rgba(0,0,0,0.25)' }}>
            <T style={{ color: '#fff', fontWeight: '800', fontSize: 12, letterSpacing: 0.5 }}>{task}</T>
          </View>
          <Row style={{ gap: 5 }}>
            <Ionicons name={st.icon} size={16} color="#fff" />
            <T style={{ color: '#fff', fontWeight: '800', fontSize: 13 }}>{st.label}</T>
          </Row>
        </Row>
        <T style={{ color: '#fff', fontSize: 23, fontWeight: '800', lineHeight: 29, letterSpacing: -0.4 }}>{board?.title ?? rt?.title ?? task}</T>
        <Row style={{ gap: Space.md }}>
          {rt?.role ? <Meta icon="person" text={rt.role} /> : null}
          {steps ? <Meta icon="footsteps" text={`${steps} paso${steps === 1 ? '' : 's'}`} /> : null}
          {attempts > 0 ? <Meta icon="refresh" text={`${attempts} vuelta${attempts === 1 ? '' : 's'}`} /> : null}
        </Row>
      </Hero>

      {rt?.status === 'blocked' && rt.reason ? (
        <Appear index={1}>
          <Card glow="danger">
            <Row style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
              <Ionicons name="alert-circle" size={20} color={C.danger} />
              <View style={{ flex: 1 }}>
                <T style={{ fontWeight: '800' }}>Por qué se bloqueó</T>
                <T kind="muted">{rt.reason}</T>
              </View>
            </Row>
          </Card>
        </Appear>
      ) : null}

      {/* Criterios de aceptación */}
      {criteria.length ? (
        <Section index={2} icon="checkbox" title="Criterios de aceptación" right={`${checked}/${criteria.length}`}>
          <Progress value={checked / criteria.length} colors={G.ok} height={8} />
          <View style={{ gap: Space.sm, marginTop: Space.sm }}>
            {criteria.map((c, i) => (
              <CriterionRow key={c.index} c={c} index={i} />
            ))}
          </View>
        </Section>
      ) : null}

      {/* Descripción */}
      {board?.description ? (
        <Section index={3} icon="document-text" title="Qué hay que hacer">
          <Prose text={board.description} />
        </Section>
      ) : null}

      {/* Dependencias */}
      {board?.dependencies.length ? (
        <Section index={4} icon="git-network" title="Depende de">
          {board.dependencies.map((dep) => {
            const done = /done|hecha/i.test(dep.status);
            return (
              <Row key={dep.id} style={{ flexWrap: 'nowrap', paddingVertical: 4 }}>
                <Ionicons name={done ? 'checkmark-circle' : 'time'} size={18} color={done ? C.ok : C.warn} />
                <T kind="faint" style={{ fontWeight: '800' }}>
                  {dep.id}
                </T>
                <T style={{ flex: 1 }} numberOfLines={2}>
                  {dep.title}
                </T>
              </Row>
            );
          })}
        </Section>
      ) : null}

      {/* Historial del equipo */}
      {history.length ? (
        <Section index={5} icon="time" title="Lo que hizo el equipo" right={`${history.length}`}>
          {history.map((h, i) => (
            <HistoryRow key={`${h.at}-${i}`} h={h} last={i === history.length - 1} index={i} renderAgent={renderAgent} />
          ))}
        </Section>
      ) : null}

      {/* Notas */}
      {board?.implementationNotes ? (
        <Section index={6} icon="create" title="Notas del equipo" collapsible>
          <Prose text={board.implementationNotes} />
        </Section>
      ) : null}

      {board?.labels.length ? (
        <Appear index={7}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {board.labels.map((l) => (
              <Badge key={l} label={l} />
            ))}
          </View>
        </Appear>
      ) : null}
      {board ? (
        <T kind="faint" style={{ textAlign: 'center' }}>
          Creada {new Date(board.createdAt).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23' })} · actualizada{' '}
          {new Date(board.updatedAt).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23' })}
        </T>
      ) : data.boardError ? (
        <T kind="faint">{data.boardError}</T>
      ) : null}
    </Fragment>
  );
}

/** Encabezado que entra con un leve zoom. */
function Hero({ children, colors }: { children: ReactNode; colors: readonly [string, string] }) {
  const s = useSharedValue(0);
  useEffect(() => {
    s.set(withTiming(1, { duration: 520, easing: Easing.out(Easing.back(1.4)) }));
  }, [s]);
  const anim = useAnimatedStyle(() => ({ opacity: Math.min(1, s.value), transform: [{ scale: 0.94 + s.value * 0.06 }] }));
  return (
    <Animated.View style={anim}>
      <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: Radius.xl, padding: Space.lg, gap: Space.md, shadowColor: colors[0], shadowOpacity: 0.45, shadowRadius: 20 }}>
        {children}
      </LinearGradient>
    </Animated.View>
  );
}

function Meta({ icon, text }: { icon: IconName; text: string }) {
  return (
    <Row style={{ gap: 4 }}>
      <Ionicons name={icon} size={13} color="rgba(255,255,255,0.85)" />
      <T style={{ color: 'rgba(255,255,255,0.92)', fontSize: 13, fontWeight: '600' }}>{text}</T>
    </Row>
  );
}

/** Sección con título; las largas se pueden plegar (la flecha gira). */
function Section({ index, icon, title, right, children, collapsible }: { index: number; icon: IconName; title: string; right?: string; children: ReactNode; collapsible?: boolean }) {
  const [open, setOpen] = useState(!collapsible);
  const rot = useSharedValue(open ? 1 : 0);
  const chevron = useAnimatedStyle(() => ({ transform: [{ rotate: `${rot.value * 180}deg` }] }));
  return (
    <Appear index={index}>
      <Card>
        <Pressable
          disabled={!collapsible}
          onPress={() => {
            rot.set(withTiming(open ? 0 : 1, { duration: 220 }));
            setOpen(!open);
          }}>
          <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
            <Row style={{ flexWrap: 'nowrap' }}>
              <View style={{ width: 30, height: 30, borderRadius: 10, backgroundColor: C.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={icon} size={16} color="#b9b0ff" />
              </View>
              <T kind="h2">{title}</T>
            </Row>
            <Row>
              {right ? <T kind="label">{right}</T> : null}
              {collapsible ? (
                <Animated.View style={chevron}>
                  <Ionicons name="chevron-down" size={18} color={C.faint} />
                </Animated.View>
              ) : null}
            </Row>
          </Row>
        </Pressable>
        {open ? <View style={{ marginTop: Space.xs }}>{children}</View> : null}
      </Card>
    </Appear>
  );
}

/** Un criterio: el tilde aparece con un rebote, uno tras otro. */
function CriterionRow({ c, index }: { c: Criterion; index: number }) {
  const s = useSharedValue(0);
  useEffect(() => {
    s.set(withDelay(250 + index * 90, withTiming(1, { duration: 420, easing: Easing.out(Easing.back(2.2)) })));
  }, [index, s]);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: s.value }], opacity: Math.min(1, s.value) }));
  return (
    <View style={{ flexDirection: 'row', gap: Space.md, alignItems: 'flex-start' }}>
      <Animated.View style={[{ width: 24, height: 24, borderRadius: 8, alignItems: 'center', justifyContent: 'center', marginTop: 1 }, anim]}>
        {c.checked ? (
          <LinearGradient colors={G.ok} style={{ width: 24, height: 24, borderRadius: 8, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="checkmark" size={16} color="#fff" />
          </LinearGradient>
        ) : (
          <View style={{ width: 24, height: 24, borderRadius: 8, borderWidth: 2, borderColor: C.glassBorderStrong }} />
        )}
      </Animated.View>
      <T style={[{ flex: 1 }, c.checked ? { color: C.ink } : { color: C.muted }]}>{c.text}</T>
    </View>
  );
}

const KIND: Record<HistoryItem['kind'], { icon: IconName; tone: Tone; label: (h: HistoryItem) => string }> = {
  step: { icon: 'play', tone: 'cyan', label: (h) => `${h.role} ${h.ok ? `terminó${h.result ? ` → ${h.result}` : ''}` : 'falló'}` },
  handoff: { icon: 'return-down-back', tone: 'warn', label: (h) => `${h.role} (${h.result})` },
  question: { icon: 'help-circle', tone: 'brand', label: (h) => `Pregunta · ${h.role}` },
  answer: { icon: 'chatbubble', tone: 'brand', label: (h) => `Respuesta · ${h.role}` },
  verify: { icon: 'shield-checkmark', tone: 'ok', label: (h) => (h.ok ? 'La verificación pasó' : 'La verificación falló') },
  status: { icon: 'flag', tone: 'neutral', label: (h) => (h.result === 'done' ? 'Tarea terminada' : 'Tarea bloqueada') },
};

/** Un momento del historial, en línea de tiempo. */
function HistoryRow({ h, last, index, renderAgent }: { h: HistoryItem; last: boolean; index: number; renderAgent?: (role: string) => ReactNode }) {
  const k = KIND[h.kind];
  const tone: Tone = h.kind === 'step' && h.ok === false ? 'danger' : h.kind === 'verify' && !h.ok ? 'danger' : h.kind === 'status' && h.result === 'done' ? 'ok' : k.tone;
  const t = useSharedValue(0);
  useEffect(() => {
    t.set(withDelay(150 + index * 60, withTiming(1, { duration: 380, easing: Easing.out(Easing.cubic) })));
  }, [index, t]);
  const anim = useAnimatedStyle(() => ({ opacity: t.value, transform: [{ translateX: (1 - t.value) * -12 }] }));
  return (
    <Animated.View style={[{ flexDirection: 'row', gap: Space.md }, anim]}>
      <View style={{ alignItems: 'center', width: 28 }}>
        {/* En la Oficina, el robot del agente que hizo el paso; si no, el ícono de lo que pasó */}
        {renderAgent && h.role ? (
          renderAgent(h.role)
        ) : (
          <View style={{ width: 28, height: 28, borderRadius: 10, backgroundColor: hexAlpha(toneColor(tone), 0.16), alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={k.icon} size={14} color={toneColor(tone)} />
          </View>
        )}
        {!last ? <View style={{ flex: 1, width: 1, backgroundColor: C.glassBorder, marginVertical: 2 }} /> : null}
      </View>
      <View style={{ flex: 1, paddingBottom: Space.md, gap: 2 }}>
        <T style={{ fontWeight: '700' }}>{k.label(h)}</T>
        {h.text ? (
          <T kind="muted" numberOfLines={5}>
            {stripLinks(h.text).replace(/\*\*|`/g, '')}
          </T>
        ) : null}
        <T kind="faint">
          {new Date(h.at).toLocaleTimeString('es-AR', { hourCycle: 'h23', hour: '2-digit', minute: '2-digit' })}
          {h.durationMs ? ` · ${Math.max(1, Math.round(h.durationMs / 1000))} s` : ''}
        </T>
      </View>
    </Animated.View>
  );
}
