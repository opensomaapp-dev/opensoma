import { useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { C, G, Radius, Space, toolInfo } from '@/constants/theme';
import { Appear, Backdrop, Badge, IconBtn, Loading, Prose, Row, T, ToolAvatar, tap } from '@/components/ui';
import { useSession } from '@/lib/session';
import { usePoll } from '@/lib/use-poll';
import type { ChatDetail } from '@/lib/types';
import { useAttachments } from '@/lib/attachments';
import { AttachMenu, AttachTray, MessageAttachments } from '@/components/attachments';
import { VoiceButton } from '@/components/voice';

/** Una conversación con una herramienta: burbujas, "está escribiendo…" con lo que hace en vivo, y el campo para escribir. */
export default function ChatConversacion() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api } = useSession();
  const insets = useSafeAreaInsets();
  const chat = usePoll(() => api<ChatDetail>('GET', `/api/agent-chats/${encodeURIComponent(id)}`), 2500);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const att = useAttachments(api);
  const scroll = useRef<ScrollView>(null);
  const d = chat.data;
  const busy = d ? (d.status === 'trabajando' || d.status === 'pendiente') && !d.stale : false;
  const count = d?.messages.length ?? 0;

  // Al llegar un mensaje nuevo, baja hasta el final
  useEffect(() => {
    const t = setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 120);
    return () => clearTimeout(t);
  }, [count, busy]);

  const canSend = Boolean((text.trim() || att.ids.length) && !busy && !sending && !att.uploading && !att.failed);
  async function send() {
    const t = text.trim();
    if (!canSend) return;
    setSending(true);
    setSendError(null);
    try {
      await api('POST', `/api/agent-chats/${encodeURIComponent(id)}`, { text: t, adjuntos: att.ids });
      setText('');
      att.clear();
      tap('success');
      chat.reload();
    } catch (err) {
      setSendError(err instanceof Error ? err.message : String(err));
    } finally {
      setSending(false);
    }
  }

  function remove() {
    Alert.alert('¿Eliminar este chat?', 'Se borra con sus mensajes y los archivos adjuntos, también en la PC. Lo que haya cambiado en el proyecto no se toca.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: async () => {
          try {
            await api('DELETE', `/api/agent-chats/${encodeURIComponent(id)}`);
            tap('success');
            router.back();
          } catch (err) {
            Alert.alert('No se pudo', err instanceof Error ? err.message : String(err));
          }
        },
      },
    ]);
  }

  if (!d) return chat.error ? <Loading /> : <Loading />;
  const info = toolInfo(d.tool);
  const turn = d.messages.length;
  const live = d.activity.filter((a) => a.turn === turn && a.type === 'actividad').at(-1);

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}>
      <Stack.Screen
        options={{
          headerTitle: () => (
            <Row style={{ flexWrap: 'nowrap' }}>
              <ToolAvatar tool={d.tool} size={30} />
              <View>
                <T style={{ fontWeight: '800' }}>{info.name}</T>
                <T kind="faint">{busy ? 'escribiendo…' : d.access === 'write' ? 'puede modificar el proyecto' : 'solo lee el proyecto'}</T>
              </View>
            </Row>
          ),
          headerRight: () => (
            <Pressable onPress={remove} disabled={busy} hitSlop={10} accessibilityRole="button" accessibilityLabel="Eliminar el chat" style={{ padding: 6, opacity: busy ? 0.35 : 1 }}>
              <Ionicons name="trash-outline" size={20} color={C.muted} />
            </Pressable>
          ),
        }}
      />
      <Backdrop />
      <ScrollView ref={scroll} contentContainerStyle={{ padding: Space.lg, gap: Space.md, paddingBottom: Space.xl }} showsVerticalScrollIndicator={false}>
        {d.access === 'write' ? (
          <View style={{ alignSelf: 'center' }}>
            <Badge tone="warn" icon="create" label="Este chat puede modificar archivos en tu PC" />
          </View>
        ) : null}
        {d.messages.map((m, i) =>
          m.from === 'persona' ? (
            <Appear key={i} style={{ alignSelf: 'flex-end', maxWidth: '85%' }}>
              <LinearGradient colors={G.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.bubble, { borderBottomRightRadius: 6 }]}>
                {m.text ? (
                  <T style={{ color: '#fff' }} selectable>
                    {m.text}
                  </T>
                ) : null}
                <MessageAttachments api={api} adjuntos={m.adjuntos} />
              </LinearGradient>
            </Appear>
          ) : (
            <Appear key={i} style={{ flexDirection: 'row', gap: Space.sm, maxWidth: '92%' }}>
              <ToolAvatar tool={m.tool ?? d.tool} size={28} />
              <View style={[styles.bubble, styles.agent, { flex: 1 }]}>
                <Prose text={m.text} />
                {m.durationMs ? <T kind="faint">{Math.max(1, Math.round(m.durationMs / 1000))} s</T> : null}
              </View>
            </Appear>
          ),
        )}
        {busy ? (
          <View style={{ flexDirection: 'row', gap: Space.sm, maxWidth: '92%' }}>
            <ToolAvatar tool={d.tool} size={28} />
            <View style={[styles.bubble, styles.agent, { gap: 6 }]}>
              <Typing />
              {live ? (
                <T kind="faint" numberOfLines={2}>
                  {live.text}
                </T>
              ) : null}
            </View>
          </View>
        ) : null}
        {d.status === 'fallo' || d.stale ? (
          <View style={[styles.bubble, { backgroundColor: C.dangerSoft, borderWidth: 1, borderColor: 'rgba(251,113,133,0.35)' }]}>
            <Row style={{ flexWrap: 'nowrap' }}>
              <Ionicons name="alert-circle" size={18} color={C.danger} />
              <T style={{ flex: 1 }}>{d.stale ? 'Se cortó mientras respondía. Mandá el mensaje de nuevo.' : d.error}</T>
            </Row>
          </View>
        ) : null}
      </ScrollView>

      {/* Campo para escribir */}
      <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, Space.md) }]}>
        {sendError ? <T style={{ color: C.danger, marginBottom: 6 }}>{sendError}</T> : null}
        <AttachTray state={att} />
        {att.failed ? <T style={{ color: C.danger, marginBottom: 6, fontSize: 12 }}>Un archivo no se pudo subir: quitalo para enviar.</T> : null}
        <View style={styles.inputWrap}>
          <AttachMenu state={att} disabled={busy} />
          <VoiceButton value={text} onChange={setText} disabled={busy} />
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={busy ? `${info.short} está respondiendo…` : `Escribile a ${info.short}…`}
            placeholderTextColor={C.faint}
            selectionColor={C.brand}
            multiline
            editable={!busy}
            style={styles.input}
          />
          <IconBtn icon="arrow-up" label="Enviar" gradient={canSend ? G.brand : undefined} size={40} disabled={!canSend} onPress={send} />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

/** Tres puntos que saltan: "está escribiendo". */
function Typing() {
  return (
    <Row style={{ gap: 5, height: 18 }}>
      {[0, 1, 2].map((i) => (
        <Dot key={i} delay={i * 160} />
      ))}
    </Row>
  );
}

function Dot({ delay }: { delay: number }) {
  const y = useSharedValue(0);
  useEffect(() => {
    y.set(withDelay(delay, withRepeat(withSequence(withTiming(-5, { duration: 280 }), withTiming(0, { duration: 280 })), -1, false)));
  }, [delay, y]);
  const anim = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return <Animated.View style={[{ width: 7, height: 7, borderRadius: 4, backgroundColor: C.muted }, anim]} />;
}

const styles = StyleSheet.create({
  bubble: { borderRadius: Radius.lg, paddingHorizontal: Space.md, paddingVertical: Space.md - 2, gap: 4 },
  agent: { backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: C.glassBorder, borderTopLeftRadius: 6 },
  composer: { paddingHorizontal: Space.md, paddingTop: Space.sm, borderTopWidth: 1, borderTopColor: C.glassBorder, backgroundColor: 'rgba(7,8,13,0.96)' },
  inputWrap: { flexDirection: 'row', alignItems: 'flex-end', gap: Space.sm, borderRadius: Radius.xl, borderWidth: 1, borderColor: C.glassBorderStrong, backgroundColor: C.glass, paddingLeft: Space.lg, paddingRight: 5, paddingVertical: 5 },
  input: { flex: 1, color: C.ink, fontSize: 15, maxHeight: 140, paddingVertical: 10 },
});
