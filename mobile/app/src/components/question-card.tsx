import { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { C, G, Space } from '@/constants/theme';
import { Badge, Btn, Card, Field, Row, T, Touch, tap } from '@/components/ui';
import { useSession } from '@/lib/session';
import type { Board } from '@/lib/floors';
import type { PersonQuestion } from '@/lib/types';

/**
 * Consulta de un agente a la persona: la pregunta y la caja para responder.
 *
 * Si el proyecto se trabaja entre varias oficinas, también se le puede **pedir a otra oficina** (un pedido entre
 * oficinas atado a esta consulta: `board/shared.mjs` del motor). Cuando esa oficina responde —o termina el frente que
 * lo iba a entregar—, la consulta se contesta sola y la sesión sigue, sin volver a la PC. Mientras tanto la tarjeta
 * muestra en qué está el pedido.
 */
export function QuestionCard({ q, onAnswered, showRun }: { q: PersonQuestion; onAnswered: () => void; showRun?: string }) {
  const { api } = useSession();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  // El tablero del proyecto: a qué oficinas se les puede pedir, y si esta consulta ya tiene un pedido en curso
  const [board, setBoard] = useState<Board | null>(null);
  const [asking, setAsking] = useState(false);
  const [ask, setAsk] = useState(q.question.slice(0, 2000));
  const [to, setTo] = useState<string | null>(null);

  const loadBoard = () =>
    api<Board>('GET', '/api/shared-board')
      .then(setBoard)
      .catch(() => {});
  useEffect(() => {
    void loadBoard();
    // (una sola vez por consulta: el tablero se vuelve a leer al pedir)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.id]);

  async function send(answer = text) {
    setBusy(true);
    try {
      await api('POST', '/api/questions', { run: q.run, id: q.id, answer });
      tap('success');
      setText('');
      onAnswered();
    } catch (err) {
      Alert.alert('No se pudo enviar', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function askOffice() {
    setBusy(true);
    try {
      await api('POST', '/api/shared-board', { op: 'ask', text: ask, to, run: q.run, question: q.id });
      tap('success');
      setAsking(false);
      await loadBoard();
    } catch (err) {
      Alert.alert('No se pudo pedir', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const me = board?.floor ?? '';
  const requests = board?.shared ? (board.requests ?? null) : null;
  // El pedido de esta consulta, si ya se hizo
  const mine = requests?.find((r) => r.run === q.run && r.question === q.id) ?? null;
  const offices = board ? [...new Set([...board.tasks.flatMap((t) => [t.claim?.floor, t.assignedTo]), ...(requests ?? []).flatMap((r) => [r.from.floor, r.to])])].filter((f): f is string => Boolean(f) && f !== me) : [];

  return (
    <Card glow="brand">
      <Row style={{ flexWrap: 'nowrap', gap: Space.md }}>
        <LinearGradient colors={G.aurora} style={{ width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="chatbubble-ellipses" size={19} color="#fff" />
        </LinearGradient>
        <View style={{ flex: 1 }}>
          <T kind="h2">{q.from} te pregunta</T>
          <T kind="faint" numberOfLines={1}>
            {[q.task, showRun].filter(Boolean).join(' · ') || 'Solo esta parte espera: el resto del equipo sigue'}
          </T>
        </View>
      </Row>
      <T selectable style={{ fontSize: 16, lineHeight: 23, marginVertical: Space.xs }}>
        {q.question}
      </T>

      {mine ? (
        <View style={{ gap: Space.xs }}>
          <Row style={{ flexWrap: 'nowrap', gap: Space.sm }}>
            <T kind="muted" style={{ flex: 1 }}>
              Se lo pediste a {mine.to ?? 'las otras oficinas'} ({mine.id})
            </T>
            <Badge label={mine.status === 'waiting' && mine.waitingFor ? `Espera a ${mine.waitingFor}` : mine.status === 'answered' ? 'Respondido' : 'Sin responder'} tone={mine.status === 'answered' ? 'ok' : mine.status === 'waiting' ? 'warn' : 'neutral'} />
          </Row>
          <T kind="faint">
            {mine.status === 'waiting' ? `${mine.hold?.by.floor ?? 'La otra oficina'} todavía no lo tiene: cuando termine ${mine.waitingFor ?? 'ese frente'}, esta consulta se contesta sola.` : 'Cuando llegue la respuesta, esta consulta se contesta sola y la sesión sigue. También podés responderla vos acá abajo.'}
          </T>
        </View>
      ) : null}

      {asking ? (
        <View style={{ gap: Space.sm }}>
          <T kind="faint">Qué necesitás de la otra oficina (podés ajustar lo que preguntó el agente):</T>
          <Field value={ask} onChangeText={setAsk} multiline accessibilityLabel="Qué necesitás de la otra oficina" style={{ minHeight: 80 }} />
          <Row style={{ gap: Space.xs }}>
            <Touch onPress={() => setTo(null)} accessibilityLabel="A cualquier oficina">
              <Badge label="Cualquiera" tone={to === null ? 'ok' : 'neutral'} />
            </Touch>
            {offices.slice(0, 6).map((f) => (
              <Touch key={f} onPress={() => setTo(f)} accessibilityLabel={`A ${f}`}>
                <Badge label={f} tone={to === f ? 'ok' : 'neutral'} />
              </Touch>
            ))}
          </Row>
          <Row style={{ flexWrap: 'nowrap' }}>
            <Btn title="Cancelar" variant="secondary" onPress={() => setAsking(false)} disabled={busy} style={{ flex: 1 }} />
            <Btn title="Pedir" icon="send" busy={busy} disabled={ask.trim().length < 3} onPress={askOffice} style={{ flex: 1 }} />
          </Row>
        </View>
      ) : (
        <>
          <Field value={text} onChangeText={setText} placeholder="Tu respuesta…" multiline accessibilityLabel={`Respuesta para ${q.from}`} style={{ minHeight: 80 }} />
          <Row style={{ flexWrap: 'nowrap' }}>
            <Btn title="Decidí vos" variant="secondary" onPress={() => send('No tengo preferencia: decidí vos lo mejor.')} disabled={busy} style={{ flex: 1 }} />
            <Btn title="Responder" icon="send" busy={busy} disabled={!text.trim()} onPress={() => send()} style={{ flex: 1 }} />
          </Row>
          {requests && !mine ? <Btn title="Pedírselo a otra oficina" variant="secondary" icon="swap-horizontal" disabled={busy} onPress={() => setAsking(true)} /> : null}
        </>
      )}
      <T kind="faint" style={{ color: C.faint }}>
        Solo esta parte de la sesión espera tu respuesta; el resto del equipo sigue trabajando.
      </T>
    </Card>
  );
}
