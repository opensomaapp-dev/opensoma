import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Prose, T, tap } from '@/components/ui';
import { QuestionCard } from '@/components/question-card';
import { useSession } from '@/lib/session';
import { usePoll } from '@/lib/use-poll';
import type { PersonQuestion, RunDetail } from '@/lib/types';
import { HOLO, HoloBox, HoloLabel, HoloModal } from './holo';
import type { OfficeSnap } from './types';

/*
 * FR · Sesión frenada o esperándote, en el celular: la barra «Cómo seguir» sobre la escena y su ventana holográfica,
 * con lo mismo que la sesión: aprobar o pedir cambios, responder consultas, reanudar, detener y destrabarla
 * (indicación, saltear una tarea, otra herramienta). Usa las mismas rutas que la pantalla de la sesión del panel
 * (opensoma las deja pasar desde el celular: ver `allowed()` en desktop/lib/mobile.cjs).
 */

type Recovery = {
  kind: string;
  title: string;
  explanation: string;
  role: string | null;
  stage: string | null;
  tasks: { id: string; title: string; reason: string | null; owner: string | null }[];
  actions: string[];
  integration?: string | null;
};
type ToolOverview = { id: string; name: string; status: 'lista' | 'sin-sesion' | 'no-instalada' };

/** ¿La sesión te necesita? Y qué decir en la barra. */
export function needsYou(snap: OfficeSnap): { text: string; bad: boolean } | null {
  if (snap.gate) return { text: `Espera tu aprobación: ${snap.gate.message}`, bad: false };
  if (snap.questions > 0) return { text: snap.questions === 1 ? 'Un agente tiene una consulta para vos' : `${snap.questions} consultas para vos`, bad: false };
  if (snap.status === 'stopped') return { text: 'La sesión está detenida', bad: false };
  if (snap.status === 'failed' || snap.status === 'blocked') return { text: 'La sesión se frenó', bad: true };
  return null;
}

/** La barra de arriba de la escena con el botón para resolverlo. */
export function BarraComoSeguir({ snap, onOpen }: { snap: OfficeSnap; onOpen: () => void }) {
  const need = needsYou(snap);
  if (!need) return null;
  const color = need.bad ? '#ff7a7a' : '#f6c945';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 99, borderWidth: 1, borderColor: color, backgroundColor: 'rgba(4,10,16,0.92)', paddingLeft: 12, paddingRight: 4, paddingVertical: 4, maxWidth: '100%' }}>
      <Ionicons name={snap.gate ? 'hand-left' : snap.questions > 0 ? 'help-circle' : 'warning'} size={15} color={color} />
      <T style={{ color: HOLO.text, fontSize: 12, flexShrink: 1 }} numberOfLines={1}>
        {need.text}
      </T>
      <Pressable onPress={onOpen} accessibilityRole="button" style={{ borderRadius: 99, backgroundColor: color, paddingHorizontal: 10, paddingVertical: 4 }}>
        <T style={{ color: '#14161b', fontSize: 12, fontWeight: '800' }}>{snap.gate ? 'Aprobar' : snap.questions > 0 ? 'Responder' : 'Cómo seguir'}</T>
      </Pressable>
    </View>
  );
}

/** La ventana de «Cómo seguir». */
/**
 * `onActed`: aprobaste, pediste cambios, retomaste, detuviste o destrabaste (salió bien): la Oficina cierra la ventana y
 * muestra que se está aplicando, así no queda abierta con los botones como si no hubiera pasado nada.
 */
export function ComoSeguir({ runId, open, onClose, onActed }: { runId: string; open: boolean; onClose: () => void; onActed?: () => void }) {
  return (
    <HoloModal visible={open} onClose={onClose} icon="medkit" title="Cómo seguir" subtitle="Lo mismo que en la pantalla de la sesión">
      {open ? <Contenido runId={runId} onActed={onActed} /> : null}
    </HoloModal>
  );
}

function Contenido({ runId, onActed }: { runId: string; onActed?: () => void }) {
  const { api } = useSession();
  const base = `/api/runs/${encodeURIComponent(runId)}`;
  // El estado de la sesión (sin sus eventos: se piden desde el último, así viene liviano)
  const run = usePoll(() => api<RunDetail>('GET', `${base}?since=1000000`), 3000);
  const questions = usePoll(() => api<{ items: PersonQuestion[] }>('GET', `/api/questions?run=${encodeURIComponent(runId)}`), 4000);
  const s = run.data?.state ?? null;
  const stopped = Boolean(s && (['failed', 'stopped', 'blocked'].includes(s.status) || run.data?.stale));
  const recovery = usePoll(async () => (stopped ? (await api<{ recovery: Recovery | null }>('GET', `${base}?view=recovery`)).recovery : null), 8000);
  // El diagnóstico se pide apenas se sabe que está frenada (sin esperar la próxima vuelta)
  const reloadRecovery = recovery.reload;
  useEffect(() => {
    if (stopped) void reloadRecovery();
  }, [stopped, reloadRecovery]);
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');
  const [rejecting, setRejecting] = useState(false);

  async function act(action: string, extra: Record<string, unknown> = {}, ok?: string) {
    setBusy(action);
    try {
      await api('POST', base, { action, ...extra });
      tap('success');
      if (ok) Alert.alert(ok);
      setRejecting(false);
      setFeedback('');
      run.reload();
      recovery.reload();
      // Solo si cambia la marcha de la sesión (saltear una tarea o cambiar una herramienta no: falta retomar)
      if (['approve', 'reject', 'resume', 'stop'].includes(action) || (action === 'guide' && (extra.resume || extra.rerun))) onActed?.();
    } catch (err) {
      Alert.alert('No se pudo', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  if (!s) return run.error ? <T style={{ color: '#ff9a9a' }}>{run.error}</T> : <ActivityIndicator color={HOLO.muted} />;
  const pending = (questions.data?.items ?? []).filter((q) => !q.answer);
  const working = s.status === 'running' && !run.data?.stale;
  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {stopped ? <Action icon="play" label="Reanudar" busy={busy === 'resume'} onPress={() => act('resume', {}, 'Retomando la sesión')} /> : null}
        {working || s.status === 'waiting_approval' ? (
          <Action
            icon="stop"
            label="Detener"
            busy={busy === 'stop'}
            tone="bad"
            onPress={() =>
              Alert.alert('¿Detener la sesión?', 'Lo terminado queda guardado; el paso en curso se corta y se rehace si la retomás.', [
                { text: 'Cancelar', style: 'cancel' },
                { text: 'Detener', style: 'destructive', onPress: () => act('stop') },
              ])
            }
          />
        ) : null}
      </View>

      {/* Tu aprobación */}
      {s.status === 'waiting_approval' && s.gate ? (
        <HoloBox>
          <HoloLabel>Espera tu aprobación</HoloLabel>
          <Prose text={s.gate.message} />
          {rejecting ? (
            <>
              <TextInput value={feedback} onChangeText={setFeedback} placeholder="Qué hay que cambiar…" placeholderTextColor={HOLO.muted} multiline style={{ color: HOLO.text, borderWidth: 1, borderColor: HOLO.soft, borderRadius: 8, padding: 8, minHeight: 70 }} />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Action icon="close" label="Cancelar" onPress={() => setRejecting(false)} />
                <Action icon="send" label="Enviar" busy={busy === 'reject'} disabled={feedback.trim().length < 5} onPress={() => act('reject', { feedback })} />
              </View>
            </>
          ) : (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Action icon="refresh" label="Pedir cambios" onPress={() => setRejecting(true)} />
              <Action icon="checkmark" label="Aprobar" tone="ok" busy={busy === 'approve'} onPress={() => act('approve')} />
            </View>
          )}
        </HoloBox>
      ) : null}

      {/* Las consultas */}
      {pending.map((q) => (
        <QuestionCard key={q.id} q={q} onAnswered={() => questions.reload()} />
      ))}

      {/* Destrabarla */}
      {stopped && recovery.data ? <Destrabar runId={runId} r={recovery.data} reason={s.reason} act={act} busy={busy} /> : null}

      {!stopped && s.status !== 'waiting_approval' && !pending.length ? <T style={{ color: HOLO.muted }}>La sesión está trabajando: no hay nada para resolver ahora.</T> : null}
    </>
  );
}

/** Lo que la destraba según el diagnóstico del motor: indicación, saltear una tarea u otra herramienta. */
function Destrabar({ runId, r, reason, act, busy }: { runId: string; r: Recovery; reason: string | null; act: (a: string, extra?: Record<string, unknown>, ok?: string) => Promise<void>; busy: string | null }) {
  const { api } = useSession();
  const [guide, setGuide] = useState<{ task: string | null } | null>(null);
  const [text, setText] = useState('');
  const [changing, setChanging] = useState<string | null>(null);
  const tools = usePoll(async () => (changing ? (await api<{ tools: ToolOverview[] }>('GET', '/api/onboarding')).tools : null), 120_000);
  // Las herramientas se piden apenas se elige cambiar (sin esperar la próxima vuelta)
  const reloadTools = tools.reload;
  useEffect(() => {
    if (changing) void reloadTools();
  }, [changing, reloadTools]);
  const ready = (tools.data ?? []).filter((t) => t.status === 'lista');
  const rerun = r.actions.includes('rerun');
  return (
    <HoloBox style={{ borderColor: '#ff7a7a' }}>
      <HoloLabel>{r.title}</HoloLabel>
      <T style={{ color: HOLO.text }}>{r.explanation}</T>
      <T style={{ color: HOLO.muted, fontSize: 12 }}>Lo hecho hasta ahora está guardado: nada se pierde.</T>
      {reason ? (
        <T style={{ color: HOLO.muted, fontSize: 12 }} numberOfLines={4}>
          {reason}
        </T>
      ) : null}
      {r.tasks.map((t) => (
        <View key={t.id} style={{ gap: 6, borderWidth: 1, borderColor: HOLO.soft, borderRadius: 8, padding: 8 }}>
          <T style={{ color: HOLO.text, fontWeight: '700' }}>
            {t.id} · {t.title}
          </T>
          {t.reason ? (
            <T style={{ color: HOLO.muted, fontSize: 12 }} numberOfLines={3}>
              {t.reason}
            </T>
          ) : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            <Action icon="chatbox-ellipses" label="Indicación" onPress={() => setGuide({ task: t.id })} />
            <Action
              icon="play-skip-forward"
              label="Saltear"
              busy={busy === 'skip'}
              onPress={() =>
                Alert.alert(`¿Saltear ${t.id}?`, 'Cuenta como terminada (ya no hace falta, o la resolviste a mano) y la sesión puede seguir. Queda anotado.', [
                  { text: 'Cancelar', style: 'cancel' },
                  { text: 'Saltear', onPress: () => act('skip', { task: t.id, reason: 'ya no hace falta' }, `${t.id} salteada. Reanudá para seguir.`) },
                ])
              }
            />
            {t.owner ? <Action icon="swap-horizontal" label={`Otra herramienta para ${t.owner}`} onPress={() => setChanging(t.owner)} /> : null}
          </View>
        </View>
      ))}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {r.actions.includes('guide') && !r.tasks.length && r.role ? <Action icon="chatbox-ellipses" label={rerun ? `Indicarle a ${r.role} y volver a correr` : `Indicación para ${r.role}`} onPress={() => setGuide({ task: null })} /> : null}
        {r.actions.includes('guide') && r.tasks.length > 1 ? <Action icon="chatbox-ellipses" label="Indicación para todas" onPress={() => setGuide({ task: null })} /> : null}
        {r.actions.includes('change_tool') && r.role ? <Action icon="swap-horizontal" label={`Otra herramienta para ${r.role}`} onPress={() => setChanging(r.role)} /> : null}
        {r.actions.includes('reconnect') || r.actions.includes('login') || r.actions.includes('budget') ? (
          <T style={{ color: HOLO.muted, fontSize: 12 }}>{r.actions.includes('reconnect') ? `Reconectá ${r.integration ?? 'la integración'} desde opensoma.` : r.actions.includes('login') ? 'Iniciá sesión en la herramienta desde opensoma (Consolas).' : 'Subí el tope de pasos desde opensoma (Equipo → Límites).'}</T>
        ) : null}
      </View>

      {guide ? (
        <View style={{ gap: 6 }}>
          <T style={{ color: HOLO.muted, fontSize: 12 }}>{guide.task ? `Indicación para ${guide.task}` : r.tasks.length ? 'Indicación para todas las tareas sin terminar' : `Indicación para ${r.role}`}</T>
          <TextInput value={text} onChangeText={setText} autoFocus multiline placeholder="Lo que le falta para seguir: un dato, una decisión, qué hacer distinto…" placeholderTextColor={HOLO.muted} style={{ color: HOLO.text, borderWidth: 1, borderColor: HOLO.soft, borderRadius: 8, padding: 8, minHeight: 70 }} />
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <Action icon="close" label="Cancelar" onPress={() => setGuide(null)} />
            <Action
              icon="send"
              label={rerun ? 'Enviar y volver a correr' : 'Enviar y reanudar'}
              busy={busy === 'guide'}
              disabled={text.trim().length < 3}
              onPress={() => act('guide', { text, task: guide.task, role: guide.task || r.tasks.length ? null : r.role, resume: !rerun, rerun }, rerun ? `Vuelve a correr desde ${r.role}` : 'Indicación enviada: retomando').then(() => setGuide(null))}
            />
          </View>
        </View>
      ) : null}

      {changing ? (
        <View style={{ gap: 6 }}>
          <T style={{ color: HOLO.muted, fontSize: 12 }}>Herramienta para {changing}, solo en esta sesión:</T>
          {!tools.data ? (
            <ActivityIndicator color={HOLO.muted} />
          ) : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {!ready.length ? <T style={{ color: HOLO.muted, fontSize: 12 }}>No hay otra herramienta lista en tu PC: instalala o iniciá sesión desde opensoma.</T> : null}
              {ready.map((t) => (
                  <Action key={t.id} icon="hardware-chip" label={t.name} busy={busy === 'role'} onPress={() => act('role', { role: changing, tool: t.id, model: null, rerun: r.stage === 'planificacion' && changing === r.role }, `${changing} ahora usa ${t.name}`).then(() => setChanging(null))} />
                ))}
              <Action icon="close" label="Cancelar" onPress={() => setChanging(null)} />
            </View>
          )}
        </View>
      ) : null}
      <T style={{ color: HOLO.muted, fontSize: 11 }}>Sesión {runId}</T>
    </HoloBox>
  );
}

function Action({ icon, label, onPress, busy, disabled, tone }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; busy?: boolean; disabled?: boolean; tone?: 'ok' | 'bad' }) {
  const color = tone === 'ok' ? '#4ade80' : tone === 'bad' ? '#ff7a7a' : HOLO.text;
  return (
    <Pressable onPress={onPress} disabled={disabled || busy} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 8, borderWidth: 1, borderColor: tone ? color : HOLO.line, backgroundColor: pressed ? 'rgba(110,160,255,0.2)' : 'rgba(110,160,255,0.08)', paddingHorizontal: 12, paddingVertical: 7, opacity: disabled ? 0.4 : 1 })}>
      {busy ? <ActivityIndicator size="small" color={color} /> : <Ionicons name={icon} size={14} color={color} />}
      <T style={{ color, fontSize: 13, fontWeight: '700' }}>{label}</T>
    </Pressable>
  );
}

/** F18 · El informe final, como holograma (tocando la mesa). */
export function InformeModal({ runId, open, onClose }: { runId: string; open: boolean; onClose: () => void }) {
  const { api } = useSession();
  const run = usePoll(async () => (open ? api<RunDetail>('GET', `/api/runs/${encodeURIComponent(runId)}?since=1000000`) : null), 30_000);
  return (
    <HoloModal visible={open} onClose={onClose} icon="document-text" title="Informe final de la sesión">
      {run.data?.report ? <Prose text={run.data.report} /> : <ActivityIndicator color={HOLO.muted} />}
    </HoloModal>
  );
}
