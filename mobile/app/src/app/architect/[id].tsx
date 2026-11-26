import { useState } from 'react';
import { Alert } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Badge, Btn, Card, ErrorBox, Field, Loading, Prose, Row, Screen, T } from '@/components/ui';
import { toolInfo } from '@/constants/theme';
import { useSession } from '@/lib/session';
import { usePoll } from '@/lib/use-poll';
import type { ProposalDetail } from '@/lib/types';
import { PROPOSAL_STATUS } from '@/components/proposal-status';

/** Una propuesta del arquitecto: contestar lo que pregunta antes de armar, ver el equipo que propone, y pedir cambios o instalarla. */
export default function Propuesta() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api } = useSession();
  const p = usePoll(() => api<ProposalDetail>('GET', `/api/architect/${encodeURIComponent(id)}`), 5000);
  const [changes, setChanges] = useState('');
  const [asking, setAsking] = useState(false);
  const [showManual, setShowManual] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  // Lo que se va contestando a las preguntas del arquitecto (por id de pregunta)
  const [answers, setAnswers] = useState<Record<string, string>>({});

  async function act(action: 'changes' | 'retry' | 'install' | 'answers', extra: Record<string, unknown> = {}) {
    setBusy(action);
    try {
      await api('POST', `/api/architect/${encodeURIComponent(id)}`, { action, ...extra });
      if (action === 'changes') {
        setChanges('');
        setAsking(false);
      }
      if (action === 'install') Alert.alert('Equipo instalado', 'El proyecto ya tiene el equipo nuevo. Dale una orden desde la pestaña Nueva orden.');
      p.reload();
    } catch (err) {
      Alert.alert('No se pudo', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  if (p.loading && !p.data) return <Loading />;
  if (!p.data) return <Screen padTop={false}>{p.error ? <ErrorBox text={p.error} /> : null}</Screen>;
  const { state, team, proposal, skills, rules, activity } = p.data;
  const status = PROPOSAL_STATUS[state.status] ?? { label: state.status, tone: 'neutral' as const };
  const roles = Object.entries(team?.roles ?? {});
  const working = state.status === 'trabajando' && !p.data.stale;

  return (
    <Screen padTop={false} onRefresh={p.reload}>
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <Badge label={p.data.stale ? 'Se cortó' : status.label} tone={p.data.stale ? 'danger' : status.tone} />
        </Row>
        <T numberOfLines={4}>{state.input?.company}</T>
        {state.error ? <T kind="muted">{state.error}</T> : null}
        {working ? <T kind="muted">El arquitecto está armando el equipo: {activity.at(-1)?.text?.slice(0, 160) ?? 'pensando…'}</T> : null}
        {state.status === 'fallo' || p.data.stale ? <Btn title="Reintentar" icon="refresh" busy={busy === 'retry'} onPress={() => act('retry')} /> : null}
      </Card>

      {state.status === 'preguntas' && state.access?.length ? (
        <Card glow="warn">
          <T kind="h2">Necesita acceso para leer lo que pasaste</T>
          {state.access.map((a) => (
            <T key={a.service}>
              {a.service}: {a.links.join(', ')}
            </T>
          ))}
          <T kind="muted">Conectalo en opensoma, en la PC (Configuración → Integraciones, una sola vez): el arquitecto sigue solo. O que siga sin leerlo.</T>
          <Btn title="Seguí sin leerlo" variant="ghost" busy={busy === 'answers'} onPress={() => act('answers', { answers: {} })} />
        </Card>
      ) : null}

      {state.status === 'preguntas' && state.questions?.length ? (
        <Card glow="warn">
          <T kind="h2">Antes de armar el equipo</T>
          <T kind="muted">Tocá una opción o escribí la tuya. Lo que no contestes, el arquitecto lo supone y te lo deja anotado.</T>
          {state.questions.map((q, n) => {
            const value = answers[q.id] ?? '';
            return (
              <Card key={q.id}>
                <T style={{ fontWeight: '600' }}>
                  {n + 1}. {q.text}
                </T>
                {q.options.map((o) => (
                  <Btn
                    key={o}
                    title={o === q.suggested ? `${o} (lo que supondría)` : o}
                    variant={value === o ? 'primary' : 'ghost'}
                    onPress={() => setAnswers((a) => ({ ...a, [q.id]: value === o ? '' : o }))}
                  />
                ))}
                <Field value={q.options.includes(value) ? '' : value} onChangeText={(t) => setAnswers((a) => ({ ...a, [q.id]: t }))} placeholder="Otra cosa: contalo con tus palabras" multiline />
              </Card>
            );
          })}
          <Row>
            <Btn
              title="Enviar y armar el equipo"
              icon="send"
              busy={busy === 'answers'}
              disabled={!Object.values(answers).some((v) => v.trim())}
              onPress={() => act('answers', { answers: Object.fromEntries(Object.entries(answers).filter(([, v]) => v.trim())) })}
            />
            <Btn title="Seguí con lo que supongas" variant="ghost" disabled={busy !== null} onPress={() => act('answers', { answers: {} })} />
          </Row>
        </Card>
      ) : null}

      {roles.length ? (
        <Card>
          <T kind="h2">{team?.name ?? 'Equipo propuesto'}</T>
          {roles.map(([rid, r]) => (
            <Row key={rid} style={{ justifyContent: 'space-between' }}>
              <T style={{ fontWeight: '600', flexShrink: 1 }}>{rid}</T>
              {r.tool ? <Badge tone="brand" label={toolInfo(r.tool).name} /> : null}
            </Row>
          ))}
          <T kind="faint">
            {skills.length} skill(s) · {rules.length} regla(s)
          </T>
        </Card>
      ) : null}

      {proposal ? (
        <Card>
          <Prose text={proposal} />
        </Card>
      ) : null}

      {p.data.manual ? (
        <Card>
          <T kind="h2">Manual de uso</T>
          {showManual ? <Prose text={p.data.manual} /> : <T kind="muted">Cómo usar el equipo para tu pedido, y qué hace cada agente, skill y regla.</T>}
          <Btn title={showManual ? 'Ocultar el manual' : 'Ver el manual'} icon="book" variant="ghost" onPress={() => setShowManual((v) => !v)} />
        </Card>
      ) : null}

      {state.status === 'lista' ? (
        <Card glow="warn">
          {asking ? (
            <>
              <Field value={changes} onChangeText={setChanges} placeholder="Qué querés cambiar del equipo" multiline autoFocus />
              <Row>
                <Btn title="Pedir los cambios" icon="send" busy={busy === 'changes'} disabled={changes.trim().length < 5} onPress={() => act('changes', { text: changes })} />
                <Btn title="Cancelar" variant="ghost" onPress={() => setAsking(false)} />
              </Row>
            </>
          ) : (
            <Row>
              <Btn
                title="Instalar el equipo"
                icon="checkmark"
                busy={busy === 'install'}
                onPress={() =>
                  Alert.alert(
                    'Instalar el equipo',
                    p.data?.hasCurrentTeam ? 'Reemplaza el equipo actual del proyecto (queda una copia del anterior).' : 'El proyecto queda con este equipo.',
                    [
                      { text: 'Cancelar', style: 'cancel' },
                      { text: 'Instalar', onPress: () => act('install') },
                    ],
                  )
                }
              />
              <Btn title="Pedir cambios" variant="secondary" icon="create" onPress={() => setAsking(true)} />
            </Row>
          )}
        </Card>
      ) : null}
    </Screen>
  );
}
