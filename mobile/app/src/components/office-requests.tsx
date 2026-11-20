import { useState } from 'react';
import { Alert, View } from 'react-native';
import { Space } from '@/constants/theme';
import { Badge, Btn, Card, Field, Row, T, Touch, tap, type Tone } from '@/components/ui';
import { useSession } from '@/lib/session';
import type { Board, OfficeRequest } from '@/lib/floors';
import type { PersonQuestion } from '@/lib/types';

/**
 * **Pedidos entre oficinas**, desde el celular: lo que la PC que estás mirando necesita de otra oficina, y lo que le
 * piden a ella. Es lo mismo que Pisos → Pedidos entre oficinas en la PC (`board/shared.mjs` del motor): se pide, se
 * responde, o se dice que todavía no está y qué frente lo va a entregar (queda en espera y se responde solo cuando
 * ese frente termina).
 *
 * El celular actúa por la PC a la que está vinculado: lo que pide o responde sale con el nombre de esa PC.
 */
const STATE: Record<OfficeRequest['status'], { label: string; tone: Tone }> = {
  open: { label: 'Sin responder', tone: 'neutral' },
  waiting: { label: 'En espera', tone: 'warn' },
  answered: { label: 'Respondido', tone: 'ok' },
};

export function OfficeRequests({ board, questions, onChanged }: { board: Board; questions: PersonQuestion[]; onChanged: () => void }) {
  const { api } = useSession();
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('');
  const [to, setTo] = useState<string | null>(null);
  const [forQuestion, setForQuestion] = useState<string | null>(null);
  const [reply, setReply] = useState<{ id: string; mode: 'answer' | 'hold' | 'say'; text: string; front: string | null } | null>(null);

  const me = board.floor ?? '';
  const requests = board.requests ?? [];
  const forMe = requests.filter((r) => r.from.floor !== me && r.status !== 'answered' && (!r.to || r.to === me));
  const mine = requests.filter((r) => r.from.floor === me);
  const shown = [...forMe, ...[...mine].reverse()].slice(0, 12);
  const offices = [...new Set([...board.tasks.flatMap((t) => [t.claim?.floor, t.assignedTo]), ...requests.flatMap((r) => [r.from.floor, r.to])])].filter((f): f is string => Boolean(f) && f !== me);
  const openFronts = board.tasks.filter((t) => t.status !== 'done');
  const asked = new Set(mine.filter((r) => r.status !== 'answered').map((r) => `${r.run}:${r.question}`));
  const pending = questions.filter((q) => !asked.has(`${q.run}:${q.id}`));

  async function send(body: Record<string, unknown>, done: () => void) {
    setBusy(true);
    try {
      await api('POST', '/api/shared-board', body);
      tap('success');
      done();
      onChanged();
    } catch (err) {
      Alert.alert('No se pudo', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function ask() {
    const q = pending.find((x) => `${x.run}:${x.id}` === forQuestion);
    void send({ op: 'ask', text, to, run: q?.run ?? null, question: q?.id ?? null }, () => {
      setText('');
      setForQuestion(null);
    });
  }

  return (
    <Card>
      <View style={{ gap: Space.md }}>
        <T kind="faint">Lo que una oficina necesita de otra para seguir. Si todavía no está, espera al frente que lo entrega y llega solo.</T>
        <Touch onPress={() => void send({ op: 'auto', on: board.autoAnswer === false }, () => {})} disabled={busy} accessibilityLabel="Que esta oficina conteste sola lo que ya tiene">
          <Row style={{ flexWrap: 'nowrap', gap: Space.sm }}>
            <Badge label={board.autoAnswer === false ? 'Apagado' : 'Prendido'} tone={board.autoAnswer === false ? 'neutral' : 'ok'} />
            <T kind="muted" style={{ flex: 1 }}>
              Esta oficina contesta sola lo que ya tiene (su IA mira lo que el equipo hizo; una vez por pedido)
            </T>
          </Row>
        </Touch>

        {shown.map((r) => {
          const toMe = forMe.includes(r);
          const editing = reply?.id === r.id ? reply : null;
          return (
            <View key={r.id} style={{ gap: Space.xs }}>
              <Row style={{ flexWrap: 'nowrap', gap: Space.sm }}>
                <T kind="faint" style={{ flex: 1 }} numberOfLines={1}>
                  {r.id} · {r.from.floor === me ? `pedido a ${r.to ?? 'cualquier oficina'}` : `${r.from.floor ?? 'Alguien'} pide`}
                </T>
                <Badge label={r.status === 'waiting' && r.waitingFor ? `Espera a ${r.waitingFor}` : STATE[r.status].label} tone={toMe && r.status === 'open' ? 'warn' : STATE[r.status].tone} />
              </Row>
              <T selectable>{r.text}</T>
              {r.status === 'waiting' && r.hold ? <T kind="muted">{`${r.hold.by.floor ?? 'La otra oficina'} todavía no lo tiene: lo entrega ${r.waitingFor ?? ''}.${r.hold.text ? ` ${r.hold.text}` : ''}`}</T> : null}
              {/* La charla de la videollamada entre las dos oficinas */}
              {(r.messages ?? []).map((m, i) => (
                <View key={`${m.at ?? ''}-${i}`} style={{ gap: 0, marginLeft: m.by.floor === me ? Space.lg : 0, marginRight: m.by.floor === me ? 0 : Space.lg }}>
                  <T kind="faint">{m.by.floor === me ? 'Vos' : (m.by.floor ?? 'Otra oficina')}</T>
                  <T selectable>{m.text}</T>
                </View>
              ))}
              {r.answer ? (
                <View style={{ gap: 2 }}>
                  <T kind="faint">{r.answer.auto && r.answer.front ? `Llegó sola al terminar ${r.answer.front}` : r.answer.auto ? `Respondió sola ${r.answer.by.floor ?? 'otra oficina'} (sin una persona)` : `Respondió ${r.answer.by.floor ?? 'otra oficina'}`}</T>
                  <T selectable>{r.answer.text}</T>
                  {r.answer.files.length ? <T kind="faint">{r.answer.files.join(' · ')}</T> : null}
                </View>
              ) : null}

              {editing ? (
                <View style={{ gap: Space.sm }}>
                  {editing.mode === 'hold' ? (
                    <Row style={{ gap: Space.xs }}>
                      {openFronts.slice(0, 8).map((t) => (
                        <Touch key={t.id} onPress={() => setReply({ ...editing, front: t.id })} accessibilityLabel={`Lo entrega ${t.id} ${t.title}`}>
                          <Badge label={`${t.id} ${t.title}`.slice(0, 28)} tone={editing.front === t.id ? 'ok' : 'neutral'} />
                        </Touch>
                      ))}
                    </Row>
                  ) : null}
                  <Field value={editing.text} onChangeText={(v) => setReply({ ...editing, text: v })} placeholder={editing.mode === 'answer' ? 'La respuesta…' : editing.mode === 'say' ? 'Un mensaje para la otra oficina…' : 'Algo para quien espera (opcional)'} multiline accessibilityLabel={editing.mode === 'answer' ? 'La respuesta' : editing.mode === 'say' ? 'Mensaje para la otra oficina' : 'Algo para quien espera'} style={{ minHeight: 64 }} />
                  <Row style={{ flexWrap: 'nowrap' }}>
                    <Btn title="Cancelar" variant="secondary" onPress={() => setReply(null)} style={{ flex: 1 }} />
                    <Btn
                      title={editing.mode === 'answer' ? 'Responder' : editing.mode === 'say' ? 'Enviar' : 'Dejar en espera'}
                      icon="send"
                      busy={busy}
                      disabled={editing.mode === 'hold' ? !editing.front : !editing.text.trim()}
                      onPress={() => void send(editing.mode === 'answer' ? { op: 'answer', request: r.id, text: editing.text } : editing.mode === 'say' ? { op: 'say', request: r.id, text: editing.text } : { op: 'hold', request: r.id, front: editing.front, text: editing.text || null }, () => setReply(null))}
                      style={{ flex: 1 }}
                    />
                  </Row>
                </View>
              ) : toMe ? (
                <Row style={{ flexWrap: 'nowrap' }}>
                  {openFronts.length ? <Btn title="Todavía no está" variant="secondary" disabled={busy} onPress={() => setReply({ id: r.id, mode: 'hold', text: '', front: r.waitingFor ?? openFronts[0].id })} style={{ flex: 1 }} /> : null}
                  <Btn title="Mensaje" variant="secondary" disabled={busy} onPress={() => setReply({ id: r.id, mode: 'say', text: '', front: null })} style={{ flex: 1 }} />
                  <Btn title="Responder" disabled={busy} onPress={() => setReply({ id: r.id, mode: 'answer', text: '', front: null })} style={{ flex: 1 }} />
                </Row>
              ) : r.from.floor === me && r.status !== 'answered' ? (
                <Row style={{ flexWrap: 'nowrap' }}>
                  <Btn title="Mensaje" variant="secondary" disabled={busy} onPress={() => setReply({ id: r.id, mode: 'say', text: '', front: null })} style={{ flex: 1 }} />
                  <Btn title="Retirar el pedido" variant="secondary" disabled={busy} onPress={() => void send({ op: 'cancel', request: r.id }, () => {})} style={{ flex: 1 }} />
                </Row>
              ) : null}
            </View>
          );
        })}
        {!shown.length ? <T kind="faint">Todavía no hay pedidos entre las oficinas de este proyecto.</T> : null}

        {/* Pedir */}
        <View style={{ gap: Space.sm }}>
          <T style={{ fontWeight: '600' }}>Pedirle algo a otra oficina</T>
          <Field value={text} onChangeText={setText} placeholder="Qué necesitás (un dato, un archivo, una decisión…)" multiline accessibilityLabel="Qué necesitás de la otra oficina" style={{ minHeight: 64 }} />
          {offices.length ? (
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
          ) : null}
          {pending.length ? (
            <View style={{ gap: Space.xs }}>
              <T kind="faint">¿Es para una consulta que frena a una sesión? Al llegar la respuesta se contesta sola.</T>
              <Row style={{ gap: Space.xs }}>
                {pending.slice(0, 4).map((q) => {
                  const key = `${q.run}:${q.id}`;
                  return (
                    <Touch
                      key={key}
                      onPress={() => {
                        setForQuestion(forQuestion === key ? null : key);
                        if (!text.trim()) setText(q.question.slice(0, 2000));
                      }}
                      accessibilityLabel={`Para la consulta de ${q.from}`}
                    >
                      <Badge label={`${q.from}${q.task ? ` · ${q.task}` : ''}`} tone={forQuestion === key ? 'ok' : 'neutral'} />
                    </Touch>
                  );
                })}
              </Row>
            </View>
          ) : null}
          <Btn title="Pedir" icon="send" busy={busy} disabled={text.trim().length < 3} onPress={ask} />
        </View>
      </View>
    </Card>
  );
}
