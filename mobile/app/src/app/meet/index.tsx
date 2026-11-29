import { View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { C, Radius, Space } from '@/constants/theme';
import { Appear, Badge, Card, Empty, Row, Screen, SectionTitle, T, Touch } from '@/components/ui';
import { pcLabel } from '@/lib/api';
import { waitingForMe } from '@/lib/meet';
import { officeColor } from '@/lib/office-colors';
import { useFloors } from '@/lib/use-floors';
import { useSession } from '@/lib/session';

/**
 * **Meet**: hablar desde el celular con el Vos de cada una de tus PCs, para saber cómo viene su trabajo y para
 * contestarle lo que necesite cuando no estás frente a ella. Arriba, lo que te espera (las consultas de tus agentes y
 * lo que otra oficina te pidió); abajo, tus PCs: tocás una y la llamás.
 *
 * La llamada va por la línea directa con esa PC (`lib/meet.ts`): llega en el momento. Si en la PC no hay nadie,
 * atiende su Vos y contesta con lo que sabe esa oficina.
 */
export default function Meet() {
  const { links } = useSession();
  const { floors, board, questions, sources } = useFloors();
  const pending = questions.data?.items ?? [];
  const asked = waitingForMe(board.data ?? null);

  return (
    <Screen padTop={false} onRefresh={() => (floors.reload(), board.reload(), questions.reload())}>
      <Appear>
        <View style={{ gap: 4, marginBottom: Space.sm }}>
          <T kind="hero">Meet</T>
          <T kind="muted">Llamá al Vos de cada PC: preguntale cómo viene y contestale lo que necesite. Si no hay nadie frente a esa PC, atiende él.</T>
        </View>
      </Appear>

      {/* Lo que te espera */}
      {pending.length || asked.length ? (
        <Appear index={1}>
          <Card glow="warn">
            <T kind="h2">Te necesitan</T>
            {pending.length ? (
              <Touch onPress={() => router.push('/questions')} accessibilityLabel="Ver las consultas de tus agentes">
                <Row style={{ flexWrap: 'nowrap', gap: Space.sm }}>
                  <Ionicons name="help-circle" size={20} color={C.warn} />
                  <T style={{ flex: 1 }}>{pending.length === 1 ? 'Un agente te hizo una consulta' : `Tus agentes te hicieron ${pending.length} consultas`}</T>
                  <Ionicons name="chevron-forward" size={18} color={C.muted} />
                </Row>
              </Touch>
            ) : null}
            {asked.length ? (
              <Touch onPress={() => router.push('/floors')} accessibilityLabel="Ver lo que te pidieron otras oficinas">
                <Row style={{ flexWrap: 'nowrap', gap: Space.sm }}>
                  <Ionicons name="chatbubble-ellipses" size={20} color={C.warn} />
                  <T style={{ flex: 1 }}>{asked.length === 1 ? `${asked[0].from.floor ?? 'Otra oficina'} te pidió algo` : `Otras oficinas te pidieron ${asked.length} cosas`}</T>
                  <Ionicons name="chevron-forward" size={18} color={C.muted} />
                </Row>
              </Touch>
            ) : null}
          </Card>
        </Appear>
      ) : null}

      <Appear index={2}>
        <SectionTitle>Tus PCs</SectionTitle>
        {links.length ? (
          <View style={{ gap: Space.sm }}>
            {links.map((l) => {
              const src = sources.find((s) => s.pc === l.pc);
              const name = src?.name ?? l.pcNombre ?? 'PC';
              const online = src ? src.online : null;
              const team = src?.items?.find((p) => p.defaultTeam)?.defaultTeam ?? null;
              const color = officeColor(l.pc) ?? C.cyan;
              return (
                <Touch key={l.pc} onPress={() => router.push({ pathname: '/meet/[office]', params: { office: l.pc } })} accessibilityLabel={`Llamar a ${name}`}>
                  <Card padded={false} style={{ padding: Space.md }}>
                    <Row style={{ flexWrap: 'nowrap', gap: Space.md }}>
                      <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: color }}>
                        <T style={{ color: '#fff', fontWeight: '800', fontSize: 17 }}>{name.slice(0, 1).toUpperCase()}</T>
                      </View>
                      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                        <T style={{ fontWeight: '700' }} numberOfLines={2}>
                          {pcLabel(name, team)}
                        </T>
                        <Row style={{ gap: Space.xs }}>
                          <Badge label={online === null ? 'Consultando…' : online ? 'Conectada' : 'Sin conexión'} tone={online ? 'ok' : 'neutral'} />
                        </Row>
                      </View>
                      <View style={{ width: 40, height: 40, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(52,211,153,0.16)' }}>
                        <Ionicons name="videocam" size={20} color={C.ok} />
                      </View>
                    </Row>
                  </Card>
                </Touch>
              );
            })}
          </View>
        ) : (
          <Empty icon="desktop-outline" text="Todavía no vinculaste ninguna PC." />
        )}
      </Appear>
    </Screen>
  );
}
