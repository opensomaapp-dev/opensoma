import { useState } from 'react';
import { Alert, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { C, G, Space } from '@/constants/theme';
import { Btn, Card, Field, Row, T, tap } from '@/components/ui';
import { useSession } from '@/lib/session';
import type { PersonQuestion } from '@/lib/types';

/** Consulta de un agente a la persona: la pregunta y la caja para responder. */
export function QuestionCard({ q, onAnswered, showRun }: { q: PersonQuestion; onAnswered: () => void; showRun?: string }) {
  const { api } = useSession();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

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
      <Field value={text} onChangeText={setText} placeholder="Tu respuesta…" multiline accessibilityLabel={`Respuesta para ${q.from}`} style={{ minHeight: 80 }} />
      <Row style={{ flexWrap: 'nowrap' }}>
        <Btn title="Decidí vos" variant="secondary" onPress={() => send('No tengo preferencia: decidí vos lo mejor.')} disabled={busy} style={{ flex: 1 }} />
        <Btn title="Responder" icon="send" busy={busy} disabled={!text.trim()} onPress={() => send()} style={{ flex: 1 }} />
      </Row>
      <T kind="faint" style={{ color: C.faint }}>
        Solo esta parte de la sesión espera tu respuesta; el resto del equipo sigue trabajando.
      </T>
    </Card>
  );
}
