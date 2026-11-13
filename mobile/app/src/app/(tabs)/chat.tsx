import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { C, Space, toolInfo } from '@/constants/theme';
import { Appear, Btn, Card, Empty, ErrorBox, LiveDot, Row, Screen, SectionTitle, Skeleton, T, ToolAvatar, Touch, ago } from '@/components/ui';
import { useSession } from '@/lib/session';
import { usePoll } from '@/lib/use-poll';
import type { ChatSummary, ChatTool } from '@/lib/types';

/** Chat: conversaciones con las herramientas instaladas en tu PC (Claude Code, Codex, Cursor…). */
export default function Chat() {
  const { api } = useSession();
  const data = usePoll(() => api<{ tools: ChatTool[]; items: ChatSummary[] }>('GET', '/api/agent-chats'), 6000);
  const tools = data.data?.tools ?? [];
  const ready = tools.filter((t) => t.ready);

  return (
    <Screen onRefresh={data.reload}>
      <Appear>
        <View style={{ gap: 6, marginBottom: Space.sm }}>
          <T kind="kicker">Agentes de tu PC</T>
          <T kind="hero">Chat</T>
          <T kind="muted">Hablá con cualquiera de las herramientas instaladas en tu PC. Trabajan sobre el proyecto abierto en opensoma.</T>
        </View>
      </Appear>

      {/* Atajos: una burbuja por herramienta lista */}
      {ready.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Space.lg, paddingRight: Space.lg }} style={{ marginHorizontal: -Space.lg, paddingLeft: Space.lg }}>
          {ready.map((t, i) => (
            <Appear key={t.id} index={i}>
              <Touch onPress={() => router.push({ pathname: '/chat/new', params: { tool: t.id } })} accessibilityLabel={`Nuevo chat con ${t.name}`}>
                <View style={{ alignItems: 'center', gap: 6, width: 68 }}>
                  <ToolAvatar tool={t.id} size={58} />
                  <T kind="faint" numberOfLines={1} style={{ color: C.muted, fontWeight: '600' }}>
                    {toolInfo(t.id).short}
                  </T>
                </View>
              </Touch>
            </Appear>
          ))}
        </ScrollView>
      ) : null}

      <Btn title="Nuevo chat" icon="sparkles" size="lg" onPress={() => router.push('/chat/new')} />

      <SectionTitle>Conversaciones</SectionTitle>
      {data.error ? <ErrorBox text={data.error} /> : null}
      {data.loading && !data.data ? (
        <>
          <Skeleton height={76} />
          <Skeleton height={76} />
        </>
      ) : null}
      {data.data && !data.data.items.length ? <Empty icon="chatbubbles" title="Sin conversaciones" text="Elegí una herramienta arriba y preguntale lo que quieras sobre tu proyecto." /> : null}
      {data.data?.items.map((c, i) => (
        <Appear key={c.id} index={i + 1}>
          <Touch onPress={() => router.push({ pathname: '/chat/[id]', params: { id: c.id } })}>
            <Card>
              <Row style={{ flexWrap: 'nowrap', gap: Space.md }}>
                <ToolAvatar tool={c.tool} size={44} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
                    <T style={{ fontWeight: '700', flex: 1 }} numberOfLines={1}>
                      {c.title}
                    </T>
                    <T kind="faint">{ago(c.updatedAt)}</T>
                  </Row>
                  <Row style={{ flexWrap: 'nowrap', gap: 6 }}>
                    {c.status === 'trabajando' || c.status === 'pendiente' ? <LiveDot size={5} /> : c.status === 'fallo' ? <Ionicons name="alert-circle" size={13} color={C.danger} /> : null}
                    <T kind="muted" numberOfLines={1} style={{ flex: 1 }}>
                      {c.status === 'trabajando' || c.status === 'pendiente'
                        ? `${toolInfo(c.tool).short} está escribiendo…`
                        : c.last
                          ? `${c.last.from === 'persona' ? 'Vos: ' : ''}${c.last.text}`
                          : ''}
                    </T>
                    {c.access === 'write' ? <Ionicons name="create" size={13} color={C.warn} /> : null}
                  </Row>
                </View>
              </Row>
            </Card>
          </Touch>
        </Appear>
      ))}
    </Screen>
  );
}
