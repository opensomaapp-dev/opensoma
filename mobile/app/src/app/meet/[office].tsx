import { useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { C, G, Radius, Space } from '@/constants/theme';
import { Appear, Backdrop, Badge, IconBtn, Loading, Row, T, Touch, tap } from '@/components/ui';
import type { Board } from '@/lib/floors';
import { meetLines, openWith, waitingForMe, type MeetLine } from '@/lib/meet';
import { useSession } from '@/lib/session';
import { usePoll } from '@/lib/use-poll';

/** Preguntas de un toque: las contesta sola la oficina con su tablero, aunque no haya nadie en esa PC. */
const QUICK = ['¿Cómo vienen?', '¿Llegan con la fecha?', '¿En qué está cada frente?'];
const NOTE: Record<NonNullable<MeetLine['note']>, string> = {
  accepted: 'Atendió la llamada',
  busy: 'No pudo atender',
  ended: 'Cortó la llamada',
  auto: 'Respondió sola, sin una persona',
  waiting: 'En espera',
};
const hour = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('es-AR', { hourCycle: 'h23', hour: '2-digit', minute: '2-digit' }) : '');

/**
 * **La charla con el Vos de una oficina.** Arriba, todo lo que se dijeron (lo que se pidieron, los mensajes y las
 * respuestas); abajo, el campo para escribir. Qué hace «Enviar» depende de cómo está la charla:
 *
 * - si esa oficina **te pidió algo** y está sin responder, lo que mandás es **la respuesta** (cierra su pedido);
 * - si tenés **algo abierto** con ella, es un mensaje más en esa charla;
 * - si no, es una **pregunta nueva**: su Vos la contesta solo si ya lo sabe (cómo viene, lo que su equipo ya hizo) o
 *   queda para la persona de esa PC.
 *
 * El celular actúa por la PC que estás mirando. Se actualiza solo cada pocos segundos.
 */
export default function MeetCharla() {
  const { office } = useLocalSearchParams<{ office: string }>();
  const { api } = useSession();
  const insets = useSafeAreaInsets();
  const board = usePoll(() => api<Board>('GET', '/api/shared-board'), 6000);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const scroll = useRef<ScrollView>(null);
  const b = board.data ?? null;
  const lines = meetLines(b, office);
  const toAnswer = waitingForMe(b, office)[0] ?? null;
  const open = openWith(b, office);
  const count = lines.length;
  useEffect(() => {
    const t = setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 80);
    return () => clearTimeout(t);
  }, [count]);

  async function send(body: Record<string, unknown>) {
    setBusy(true);
    try {
      await api('POST', '/api/shared-board', body);
      tap('success');
      setText('');
      await board.reload();
    } catch (err) {
      Alert.alert('No se pudo enviar', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }
  function submit(value = text) {
    const t = value.trim();
    if (t.length < 2 || busy) return;
    if (toAnswer) void send({ op: 'answer', request: toAnswer.id, text: t });
    else if (open) void send({ op: 'say', request: open.id, text: t });
    else void send({ op: 'ask', text: t, to: office, run: null, question: null });
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}>
      <Stack.Screen
        options={{
          headerTitle: () => (
            <View style={{ maxWidth: 240 }}>
              <T style={{ fontWeight: '800' }} numberOfLines={1}>
                {office}
              </T>
              <T kind="faint" numberOfLines={1}>
                {toAnswer ? 'te pidió algo' : open ? (open.status === 'waiting' ? 'en espera' : 'esperando su respuesta') : 'Meet'}
              </T>
            </View>
          ),
        }}
      />
      <Backdrop />
      <ScrollView ref={scroll} contentContainerStyle={{ padding: Space.lg, gap: Space.md, paddingBottom: Space.xl }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {board.loading && !b ? <Loading /> : null}
        {b && !lines.length ? (
          <View style={{ alignItems: 'center', gap: Space.sm, paddingVertical: Space.xl }}>
            <Ionicons name="videocam" size={34} color={C.ok} />
            <T kind="h2" style={{ textAlign: 'center' }}>
              Hablá con {office}
            </T>
            <T kind="muted" style={{ textAlign: 'center' }}>
              Preguntale cómo viene o pedile lo que necesites. Si ya lo sabe, su Vos contesta solo; si no, queda para la persona de esa PC.
            </T>
          </View>
        ) : null}
        {lines.map((l) =>
          l.mine ? (
            <Appear key={l.key} style={{ alignSelf: 'flex-end', maxWidth: '85%' }}>
              <LinearGradient colors={G.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.bubble, { borderBottomRightRadius: 6 }]}>
                <T style={{ color: '#fff' }} selectable>
                  {l.text}
                </T>
                {l.note || l.at ? <T style={{ color: 'rgba(255,255,255,0.7)', fontSize: 11 }}>{[l.note ? NOTE[l.note] : null, hour(l.at)].filter(Boolean).join(' · ')}</T> : null}
              </LinearGradient>
            </Appear>
          ) : (
            <Appear key={l.key} style={{ alignSelf: 'flex-start', maxWidth: '88%' }}>
              <View style={[styles.bubble, styles.other]}>
                <T selectable>{l.text}</T>
                {l.files?.length ? <T kind="faint">{l.files.join(' · ')}</T> : null}
                {l.note || l.at ? <T kind="faint">{[l.note ? NOTE[l.note] : null, hour(l.at)].filter(Boolean).join(' · ')}</T> : null}
              </View>
            </Appear>
          ),
        )}
        {toAnswer ? (
          <View style={{ alignSelf: 'center' }}>
            <Badge tone="warn" icon="alert-circle" label="Lo que mandes es la respuesta a su pedido" />
          </View>
        ) : null}
      </ScrollView>

      {/* Preguntas de un toque (solo para empezar una charla o una pregunta nueva) */}
      {!toAnswer && !open ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: Space.lg, gap: Space.sm, paddingBottom: Space.sm }} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }}>
          {QUICK.map((q) => (
            <Touch key={q} onPress={() => submit(q)} disabled={busy} accessibilityLabel={`Preguntar: ${q}`}>
              <View style={styles.chip}>
                <T style={{ fontSize: 13 }}>{q}</T>
              </View>
            </Touch>
          ))}
        </ScrollView>
      ) : null}

      <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, Space.md) }]}>
        <Row style={{ flexWrap: 'nowrap', alignItems: 'flex-end', gap: Space.sm }}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={toAnswer ? 'Escribí la respuesta…' : open ? 'Escribí un mensaje…' : `Preguntale algo a ${office}…`}
            placeholderTextColor={C.faint}
            multiline
            maxLength={1000}
            style={styles.input}
            accessibilityLabel={`Mensaje para ${office}`}
          />
          <IconBtn icon="send" gradient={G.brand} onPress={() => submit()} disabled={busy || text.trim().length < 2} label="Enviar" />
        </Row>
        {open && !toAnswer ? (
          <Touch onPress={() => void send({ op: 'cancel', request: open.id })} disabled={busy} accessibilityLabel="Retirar lo que pediste">
            <T kind="faint" style={{ textAlign: 'center', marginTop: Space.sm }}>
              Retirar lo que pediste
            </T>
          </Touch>
        ) : null}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  bubble: { borderRadius: Radius.lg, paddingHorizontal: Space.md, paddingVertical: Space.sm + 2, gap: 4 },
  other: { backgroundColor: C.glass, borderWidth: 1, borderColor: C.glassBorder, borderBottomLeftRadius: 6 },
  chip: { borderRadius: 999, paddingHorizontal: Space.md, paddingVertical: Space.sm, backgroundColor: C.glass, borderWidth: 1, borderColor: C.glassBorder },
  composer: { paddingHorizontal: Space.lg, paddingTop: Space.sm, borderTopWidth: 1, borderTopColor: C.glassBorder, backgroundColor: C.bgSoft },
  input: { flex: 1, minHeight: 44, maxHeight: 120, borderRadius: Radius.lg, paddingHorizontal: Space.md, paddingVertical: Space.sm + 2, color: C.ink, backgroundColor: C.glass, borderWidth: 1, borderColor: C.glassBorder, fontSize: 15 },
});
