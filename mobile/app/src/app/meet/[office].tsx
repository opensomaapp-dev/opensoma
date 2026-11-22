import { useCallback, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { C, G, Radius, Space } from '@/constants/theme';
import { Appear, Backdrop, Btn, IconBtn, Row, T, Touch, tap } from '@/components/ui';
import { VoiceButton } from '@/components/voice';
import { DOING_LASTS_MS, meetApply, newCallId, sendMeet, takeMeet, type MeetState } from '@/lib/meet';
import { useSession } from '@/lib/session';

/** Preguntas de un toque: las contesta el Vos de esa PC con su tablero, aunque no haya nadie. */
const QUICK = ['¿Cómo vienen?', '¿En qué está cada tarea?', '¿Hay algo frenado?'];
/** Cada cuánto se recoge lo que la PC dejó dicho, y cuánto se espera a que atiendan. */
const POLL_MS = 1500;
const RING_MS = 45_000;
/** Cada cuánto se le repite a la PC que estás escribiendo. */
const TYPING_EVERY_MS = 3000;
const hour = (ms: number) => new Date(ms).toLocaleTimeString('es-AR', { hourCycle: 'h23', hour: '2-digit', minute: '2-digit' });

/**
 * **Una llamada con el Vos de una PC.** Al abrirse llama a esa PC por la línea directa (`lib/meet.ts`); cuando
 * atienden (la persona que está frente a la PC, o su Vos si no hay nadie), se escribe y la respuesta llega en el
 * momento. El micrófono dicta: hablás y queda escrito. Al salir o tocar «Cortar», la llamada termina.
 */
export default function MeetLlamada() {
  const { office: pc } = useLocalSearchParams<{ office: string }>();
  const { links } = useSession();
  const link = links.find((l) => l.pc === pc) ?? null;
  const insets = useSafeAreaInsets();
  const [call, setCall] = useState(() => newCallId());
  const [state, setState] = useState<MeetState>({ stage: 'ringing', lines: [] });
  const [text, setText] = useState('');
  const scroll = useRef<ScrollView>(null);
  const stage = useRef(state.stage);
  useEffect(() => {
    stage.current = state.stage;
  }, [state.stage]);
  const name = link?.pcNombre ?? 'PC';
  const count = state.lines.length;
  const doingNow = state.doing?.kind ?? null;
  useEffect(() => {
    const t = setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 80);
    return () => clearTimeout(t);
  }, [count, doingNow]);

  // Llamar, y recoger lo que la PC va dejando dicho mientras la pantalla está abierta. Al salir, se corta.
  useEffect(() => {
    if (!link) return;
    let alive = true;
    const since = Date.now();
    sendMeet(link, { tipo: 'ring', llamada: call }).catch((err) => {
      if (alive) setState((s) => ({ ...s, stage: 'unreachable', detail: err instanceof Error ? err.message : String(err) }));
    });
    const id = setInterval(() => {
      if (stage.current !== 'ringing' && stage.current !== 'live') return;
      // (nadie atendió a tiempo)
      if (stage.current === 'ringing' && Date.now() - since > RING_MS) {
        setState((s) => (s.stage === 'ringing' ? { ...s, stage: 'busy' } : s));
        void sendMeet(link, { tipo: 'end', llamada: call }).catch(() => {});
        return;
      }
      takeMeet(link)
        .then((wires) => {
          if (!alive) return;
          if (wires.length) setState((s) => meetApply(s, call, wires));
          // (dejó de avisar que escribe: se da por terminado)
          else setState((s) => (s.doing && Date.now() - s.doing.at > DOING_LASTS_MS ? { ...s, doing: null } : s));
        })
        .catch(() => {
          /* se intenta en la próxima vuelta */
        });
    }, POLL_MS);
    return () => {
      alive = false;
      clearInterval(id);
      if (stage.current === 'ringing' || stage.current === 'live') void sendMeet(link, { tipo: 'end', llamada: call }).catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [call, link?.pc]);

  // Avisarle a la PC que estás escribiendo (solo el aviso, cada tanto) o que dejaste
  const typing = useRef(0);
  const write = useCallback(
    (value: string) => {
      setText(value);
      if (!link || stage.current !== 'live') return;
      const now = Date.now();
      if (value.trim()) {
        if (now - typing.current < TYPING_EVERY_MS) return;
        typing.current = now;
        void sendMeet(link, { tipo: 'typing', llamada: call }).catch(() => {});
      } else if (typing.current) {
        typing.current = 0;
        void sendMeet(link, { tipo: 'idle', llamada: call }).catch(() => {});
      }
    },
    [call, link],
  );

  const send = useCallback(
    (value: string) => {
      const t = value.trim();
      if (!link || t.length < 1 || stage.current !== 'live') return;
      const id = `m${Date.now()}`;
      typing.current = 0;
      setText('');
      setState((s) => ({ ...s, lines: [...s.lines, { id, mine: true, text: t, at: Date.now(), pending: true }] }));
      sendMeet(link, { tipo: 'say', llamada: call, texto: t.slice(0, 2000) })
        .then(() => {
          tap('light');
          setState((s) => ({ ...s, lines: s.lines.map((l) => (l.id === id ? { ...l, pending: false } : l)) }));
        })
        .catch(() => setState((s) => ({ ...s, lines: s.lines.map((l) => (l.id === id ? { ...l, pending: false, failed: true } : l)) })));
    },
    [call, link],
  );

  if (!link) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg, padding: Space.lg, justifyContent: 'center', gap: Space.md }}>
        <T kind="h2">Esa PC ya no está vinculada</T>
        <Btn title="Volver" variant="secondary" onPress={() => router.back()} />
      </View>
    );
  }
  const over = state.stage === 'busy' || state.stage === 'ended' || state.stage === 'unreachable';
  const status = state.stage === 'ringing' ? 'llamando…' : state.stage === 'live' ? (state.doing?.kind === 'typing' ? 'está escribiendo…' : state.doing?.kind === 'recording' ? 'está grabando…' : 'en la llamada') : state.stage === 'busy' ? 'no atendieron' : state.stage === 'unreachable' ? 'no se pudo llamar' : 'la llamada terminó';

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}>
      <Stack.Screen
        options={{
          headerTitle: () => (
            <View style={{ maxWidth: 220 }}>
              <T style={{ fontWeight: '800' }} numberOfLines={1}>
                {name}
              </T>
              <T kind="faint" numberOfLines={1}>
                {status}
              </T>
            </View>
          ),
          headerRight: () =>
            over ? null : (
              <Touch onPress={() => router.back()} accessibilityLabel="Cortar la llamada">
                <View style={styles.hang}>
                  <Ionicons name="call" size={15} color="#fff" style={{ transform: [{ rotate: '135deg' }] }} />
                  <T style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>Cortar</T>
                </View>
              </Touch>
            ),
        }}
      />
      <Backdrop />
      <ScrollView ref={scroll} contentContainerStyle={{ padding: Space.lg, gap: Space.md, paddingBottom: Space.xl, flexGrow: 1 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {state.stage === 'ringing' ? (
          <View style={styles.center}>
            <View style={styles.ring}>
              <Ionicons name="videocam" size={34} color={C.ok} />
            </View>
            <T kind="h2" style={{ textAlign: 'center' }}>
              Llamando a {name}…
            </T>
            <T kind="muted" style={{ textAlign: 'center' }}>
              Si no hay nadie frente a esa PC, atiende su Vos en unos segundos.
            </T>
          </View>
        ) : null}
        {over && !count ? (
          <View style={styles.center}>
            <Ionicons name={state.stage === 'unreachable' ? 'cloud-offline' : 'call'} size={34} color={C.muted} />
            <T kind="h2" style={{ textAlign: 'center' }}>
              {state.stage === 'unreachable' ? `No se pudo llamar a ${name}` : state.stage === 'busy' ? `${name} no atendió` : 'La llamada terminó'}
            </T>
            <T kind="muted" style={{ textAlign: 'center' }}>
              {state.stage === 'unreachable' ? (state.detail ?? 'Revisá que opensoma esté abierto en esa PC, con el proyecto abierto.') : 'Probá de nuevo en un rato.'}
            </T>
          </View>
        ) : null}
        {state.lines.map((l) =>
          l.mine ? (
            <Appear key={l.id} style={{ alignSelf: 'flex-end', maxWidth: '85%', opacity: l.pending ? 0.65 : 1 }}>
              <LinearGradient colors={G.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.bubble, { borderBottomRightRadius: 6 }]}>
                <T style={{ color: '#fff' }} selectable>
                  {l.text}
                </T>
                <T style={{ color: 'rgba(255,255,255,0.7)', fontSize: 11 }}>{l.failed ? 'no se envió' : l.pending ? 'enviando…' : hour(l.at)}</T>
              </LinearGradient>
            </Appear>
          ) : (
            <Appear key={l.id} style={{ alignSelf: 'flex-start', maxWidth: '88%' }}>
              <View style={[styles.bubble, styles.other]}>
                {l.voice !== undefined ? (
                  <Row style={{ flexWrap: 'nowrap', gap: Space.sm }}>
                    <Ionicons name="mic" size={16} color={C.muted} />
                    <T kind="muted" style={{ flex: 1 }}>{`Mensaje de voz de ${Math.round(l.voice)} s: escuchalo en la PC (en el celular todavía no se reproduce).`}</T>
                  </Row>
                ) : (
                  <T selectable>{l.text}</T>
                )}
                <T kind="faint">{[l.auto ? 'Contestó su Vos, sin una persona' : null, hour(l.at)].filter(Boolean).join(' · ')}</T>
              </View>
            </Appear>
          ),
        )}
        {state.doing && state.stage === 'live' ? (
          <Appear style={{ alignSelf: 'flex-start' }}>
            <View style={[styles.bubble, styles.other, { flexDirection: 'row', alignItems: 'center', gap: Space.sm }]} accessibilityRole="text" accessibilityLabel={state.doing.kind === 'typing' ? `${name} está escribiendo` : `${name} está grabando un mensaje de voz`}>
              <Ionicons name={state.doing.kind === 'typing' ? 'ellipsis-horizontal' : 'mic'} size={18} color={state.doing.kind === 'typing' ? C.muted : C.danger} />
              <T kind="muted">{state.doing.kind === 'typing' ? 'está escribiendo…' : 'está grabando un mensaje de voz…'}</T>
            </View>
          </Appear>
        ) : null}
        {over && count ? (
          <T kind="faint" style={{ textAlign: 'center' }}>
            {state.stage === 'ended' ? `${name} cortó la llamada.` : 'La llamada terminó.'}
          </T>
        ) : null}
        {over ? <Btn title="Llamar de nuevo" icon="videocam" onPress={() => (setState({ stage: 'ringing', lines: [] }), setCall(newCallId()))} /> : null}
      </ScrollView>

      {state.stage === 'live' ? (
        <>
          {!count || state.lines.every((l) => !l.mine) ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: Space.lg, gap: Space.sm, paddingBottom: Space.sm }} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }}>
              {QUICK.map((q) => (
                <Touch key={q} onPress={() => send(q)} accessibilityLabel={`Preguntar: ${q}`}>
                  <View style={styles.chip}>
                    <T style={{ fontSize: 13 }}>{q}</T>
                  </View>
                </Touch>
              ))}
            </ScrollView>
          ) : null}
          <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, Space.md) }]}>
            <Row style={{ flexWrap: 'nowrap', alignItems: 'flex-end', gap: Space.sm }}>
              {/* El micrófono dicta: hablás y queda escrito en el campo */}
              <VoiceButton value={text} onChange={write} />
              <TextInput value={text} onChangeText={write} placeholder={`Escribile a ${name}…`} placeholderTextColor={C.faint} multiline maxLength={2000} style={styles.input} accessibilityLabel={`Mensaje para ${name}`} />
              <IconBtn icon="send" gradient={G.brand} onPress={() => send(text)} disabled={text.trim().length < 1} label="Enviar" />
            </Row>
          </View>
        </>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Space.sm, paddingVertical: Space.xl },
  ring: { width: 84, height: 84, borderRadius: 42, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(52,211,153,0.14)', borderWidth: 2, borderColor: C.ok },
  hang: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.danger, borderRadius: 999, paddingHorizontal: Space.md, paddingVertical: 6 },
  bubble: { borderRadius: Radius.lg, paddingHorizontal: Space.md, paddingVertical: Space.sm + 2, gap: 4 },
  other: { backgroundColor: C.glass, borderWidth: 1, borderColor: C.glassBorder, borderBottomLeftRadius: 6 },
  chip: { borderRadius: 999, paddingHorizontal: Space.md, paddingVertical: Space.sm, backgroundColor: C.glass, borderWidth: 1, borderColor: C.glassBorder },
  composer: { paddingHorizontal: Space.lg, paddingTop: Space.sm, borderTopWidth: 1, borderTopColor: C.glassBorder, backgroundColor: C.bgSoft },
  input: { flex: 1, minHeight: 44, maxHeight: 120, borderRadius: Radius.lg, paddingHorizontal: Space.md, paddingVertical: Space.sm + 2, color: C.ink, backgroundColor: C.glass, borderWidth: 1, borderColor: C.glassBorder, fontSize: 15 },
});
