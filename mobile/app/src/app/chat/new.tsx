import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Switch, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { C, G, Radius, Space, toolInfo } from '@/constants/theme';
import { Appear, Btn, Card, ErrorBox, Field, Row, Screen, Skeleton, T, ToolAvatar, Touch, tap } from '@/components/ui';
import { useSession } from '@/lib/session';
import { usePoll } from '@/lib/use-poll';
import type { ChatTool } from '@/lib/types';
import { useAttachments } from '@/lib/attachments';
import { AttachMenu, AttachTray } from '@/components/attachments';
import { VoiceButton } from '@/components/voice';

const SUGGESTIONS = ['¿Qué hace este proyecto?', 'Resumime lo último que cambió', '¿Qué está trabajando el equipo ahora?', 'Revisá si hay errores evidentes'];

/** Nuevo chat: elegís la herramienta (las instaladas en tu PC), si puede modificar archivos, y tu primer mensaje. */
export default function NuevoChat() {
  const params = useLocalSearchParams<{ tool?: string }>();
  const { api } = useSession();
  const data = usePoll(() => api<{ tools: ChatTool[] }>('GET', '/api/agent-chats'), 60_000);
  const tools = data.data?.tools ?? [];
  const [picked, setPicked] = useState<string | null>(params.tool ?? null);
  const tool = picked ?? tools.find((t) => t.ready)?.id ?? null;
  const [write, setWrite] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const att = useAttachments(api);
  const canStart = Boolean(tool && (text.trim() || att.ids.length) && !att.uploading && !att.failed);

  async function start() {
    if (!tool || !canStart) return;
    setBusy(true);
    setError(null);
    try {
      const { id } = await api<{ id: string }>('POST', '/api/agent-chats', { tool, text: text.trim(), access: write ? 'write' : 'read-only', adjuntos: att.ids });
      tap('success');
      router.replace({ pathname: '/chat/[id]', params: { id } });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen padTop={false}>
        <T kind="kicker">1 · Elegí el agente</T>
        {data.loading && !data.data ? <Skeleton height={180} /> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Space.md }}>
          {tools.map((t, i) => {
            const on = tool === t.id;
            return (
              <Appear key={t.id} index={i} style={{ width: '47%' }}>
                <Touch disabled={!t.ready} onPress={() => setPicked(t.id)} accessibilityLabel={t.name}>
                  <View style={{ borderRadius: Radius.lg, padding: 2, overflow: 'hidden' }}>
                    {on ? <LinearGradient colors={toolInfo(t.id).colors} style={{ position: 'absolute', inset: 0 } as never} /> : null}
                    <View style={{ borderRadius: Radius.lg - 2, padding: Space.md, gap: Space.sm, backgroundColor: on ? 'rgba(12,14,22,0.88)' : C.glass, borderWidth: on ? 0 : 1, borderColor: C.glassBorder }}>
                      <Row style={{ justifyContent: 'space-between' }}>
                        <ToolAvatar tool={t.id} size={40} dim={!t.ready} />
                        {on ? <Ionicons name="checkmark-circle" size={20} color="#fff" /> : null}
                      </Row>
                      <T style={{ fontWeight: '700' }} numberOfLines={1}>
                        {t.name}
                      </T>
                      <T kind="faint" numberOfLines={1}>
                        {t.ready ? 'Lista' : t.installed ? 'Sin sesión iniciada' : 'No instalada'}
                      </T>
                    </View>
                  </View>
                </Touch>
              </Appear>
            );
          })}
        </View>

        <T kind="kicker" style={{ marginTop: Space.md }}>
          2 · Qué puede hacer
        </T>
        <Card glow={write ? 'warn' : undefined}>
          <Row style={{ flexWrap: 'nowrap', gap: Space.md }}>
            <Ionicons name={write ? 'create' : 'eye'} size={22} color={write ? C.warn : C.cyan} />
            <View style={{ flex: 1 }}>
              <T style={{ fontWeight: '700' }}>{write ? 'Puede modificar el proyecto' : 'Solo lee el proyecto'}</T>
              <T kind="muted">{write ? 'Cambia archivos y corre comandos en tu PC si hace falta.' : 'Explica, busca y revisa, sin cambiar nada. Lo más seguro.'}</T>
            </View>
            <Switch
              value={write}
              onValueChange={(v) => {
                tap(v ? 'warning' : 'light');
                setWrite(v);
              }}
              trackColor={{ false: C.glassStrong, true: 'rgba(251,191,36,0.5)' }}
              thumbColor={write ? C.warn : '#d4d6e4'}
            />
          </Row>
        </Card>

        <T kind="kicker" style={{ marginTop: Space.md }}>
          3 · Tu mensaje
        </T>
        <Field value={text} onChangeText={setText} placeholder={tool ? `Escribile a ${toolInfo(tool).short}…` : 'Elegí un agente'} multiline />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Space.sm }}>
          <AttachMenu state={att} />
          <VoiceButton value={text} onChange={setText} />
          <T kind="faint" style={{ flex: 1 }}>
            {att.uploading ? 'Subiendo archivos…' : att.failed ? 'Un archivo no se pudo subir: quitalo para enviar.' : 'Podés dictar por voz o adjuntar capturas, fotos y archivos.'}
          </T>
        </View>
        <AttachTray state={att} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm }}>
          {SUGGESTIONS.map((s) => (
            <Touch key={s} onPress={() => setText(s)}>
              <View style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: Radius.pill, backgroundColor: C.glass, borderWidth: 1, borderColor: C.glassBorder }}>
                <T style={{ fontSize: 13, color: C.muted }}>{s}</T>
              </View>
            </Touch>
          ))}
        </View>
        {error ? <ErrorBox text={error} /> : null}
        <Btn title={tool ? `Hablar con ${toolInfo(tool).short}` : 'Elegí un agente'} icon="send" size="lg" busy={busy} disabled={!canStart} onPress={start} />
        <LinearGradient colors={G.card} style={{ height: 1, marginTop: Space.md }} />
        <T kind="faint" style={{ textAlign: 'center' }}>
          Cada respuesta la genera la herramienta en tu PC y usa tu plan de esa herramienta.
        </T>
      </Screen>
    </KeyboardAvoidingView>
  );
}
