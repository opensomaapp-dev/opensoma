import { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { C, G, Radius, Space, toolInfo } from '@/constants/theme';
import { Appear, Badge, Btn, Card, Row, Screen, SectionTitle, T, ToolAvatar, Touch, type IconName } from '@/components/ui';
import { registerPush } from '@/lib/push';
import { loadAccount, type Account } from '@/lib/account';
import { useSession } from '@/lib/session';
import { PcPicker } from '@/components/pc-picker';
import { usePoll } from '@/lib/use-poll';

type TeamData = {
  exists: boolean;
  team: {
    name?: string;
    roles?: Record<string, { tool?: string; description?: string; replicas?: number; mcp?: string[] }>;
  } | null;
  order: string[];
  stages: Record<string, 'plan' | 'task' | 'close' | 'publish'>;
};
type Limits = {
  exhausted: Record<string, { until: number; message?: string }>;
};

const STAGE: Record<string, string> = {
  plan: 'Planificación',
  task: 'Por tarea',
  close: 'Cierre',
  publish: 'Entrega',
};

/** El equipo, las herramientas, el arquitecto, los avisos y el vínculo con la PC. */
export default function Mas() {
  const { api, link, links, forget } = useSession();
  const [pickingPc, setPickingPc] = useState(false);
  const team = usePoll(() => api<TeamData>('GET', '/api/team'), 60_000);
  const limits = usePoll(() => api<Limits>('GET', '/api/tools/limits'), 60_000);
  const [pushNote, setPushNote] = useState<string | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [account, setAccount] = useState<Account | null>(null);
  useEffect(() => {
    loadAccount().then(setAccount);
  }, []);

  const roles = team.data?.team?.roles ?? {};
  const order = team.data?.order?.length ? team.data.order : Object.keys(roles);
  const exhausted = Object.entries(limits.data?.exhausted ?? {});

  return (
    <Screen onRefresh={() => (team.reload(), limits.reload())}>
      <PcPicker visible={pickingPc} onClose={() => setPickingPc(false)} />
      <Appear>
        <View style={{ gap: 6, marginBottom: Space.sm }}>
          <T kind="kicker">{account?.email ?? 'opensoma'}</T>
          <T kind="hero">Más</T>
        </View>
      </Appear>

      {/* Tu PC */}
      <Appear index={1}>
        <LinearGradient
          colors={['rgba(124,108,255,0.28)', 'rgba(34,211,238,0.10)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{
            borderRadius: Radius.lg,
            padding: Space.lg,
            gap: Space.sm,
            borderWidth: 1,
            borderColor: C.glassBorderStrong,
          }}>
          <Row style={{ flexWrap: 'nowrap', gap: Space.md }}>
            <View
              style={{
                width: 46,
                height: 46,
                borderRadius: 15,
                backgroundColor: 'rgba(0,0,0,0.25)',
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <Ionicons name="desktop" size={22} color="#fff" />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T kind="h2">{link?.pcNombre ?? 'Tu PC'}</T>
              <T kind="muted" numberOfLines={1}>
                {links.length > 1 ? `${links.length} PCs vinculadas · te avisan todas` : (link?.proyecto ?? '')}
              </T>
            </View>
          </Row>
          <Row>
            <Btn title={links.length > 1 ? 'Cambiar de PC' : 'Vincular otra PC'} variant="secondary" icon="swap-horizontal" onPress={() => setPickingPc(true)} style={{ flex: 1 }} />
            <Btn
              title="Desvincular"
              variant="ghost"
              icon="unlink"
              style={{ flex: 1 }}
              onPress={() =>
                Alert.alert(
                  `¿Desvincular ${link?.pcNombre ?? 'esta PC'}?`,
                  (links.length > 1 ? 'Las otras PCs siguen vinculadas. ' : '') +
                    (account
                      ? 'Dejás de ver esta PC y de recibir sus avisos. Para volver, elegila de nuevo con tu cuenta.'
                      : 'Dejás de ver esta PC y de recibir sus avisos. Para volver, escaneá un código nuevo desde opensoma.'),
                  [
                    { text: 'Cancelar', style: 'cancel' },
                    {
                      text: 'Desvincular',
                      style: 'destructive',
                      onPress: () => forget(),
                    },
                  ],
                )
              }
            />
          </Row>
        </LinearGradient>
      </Appear>

      {/* Atajos */}
      <Appear index={2}>
        <View style={{ flexDirection: 'row', gap: Space.md }}>
          <Shortcut icon="sparkles" title="Armar equipo con IA" colors={G.aurora} onPress={() => router.push('/architect')} />
          <Shortcut icon="chatbubbles" title="Chatear con un agente" colors={G.sunset} onPress={() => router.push('/chat/new')} />
        </View>
      </Appear>
      <Appear index={2}>
        <View style={{ flexDirection: 'row', gap: Space.md }}>
          <Shortcut icon="analytics" title="Consumo de IA" colors={G.ok} onPress={() => router.push('/consumption')} />
          <Shortcut icon="hardware-chip" title="Herramientas de IA" colors={G.brand} onPress={() => router.push('/tools')} />
        </View>
      </Appear>
      <Appear index={2}>
        <View style={{ flexDirection: 'row', gap: Space.md }}>
          {/* Tu equipo trabajando como robots: el celular se pone de costado */}
          <Shortcut icon="business" title="Oficina" colors={[C.cyan, C.brand]} onPress={() => router.push('/office')} />
          {/* El proyecto en todas tus PCs, como un edificio, con el tablero que comparten */}
          <Shortcut icon="layers" title="Pisos" colors={G.attention} onPress={() => router.push('/floors')} />
        </View>
      </Appear>

      {/* El equipo */}
      <SectionTitle>{team.data?.team?.name ? `Equipo · ${team.data.team.name}` : 'Equipo'}</SectionTitle>
      <Appear index={3}>
        <Card>
          {team.data && !team.data.exists ? <T kind="muted">Este proyecto todavía no tiene equipo. Armalo con IA desde el atajo de arriba.</T> : null}
          {order.map((id, i) => (
            <View
              key={id}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: Space.md,
                paddingVertical: 6,
                borderTopWidth: i ? 1 : 0,
                borderTopColor: C.glassBorder,
              }}>
              <ToolAvatar tool={roles[id]?.tool} size={34} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T style={{ fontWeight: '700' }} numberOfLines={1}>
                  {id}
                  {roles[id]?.replicas && roles[id].replicas! > 1 ? `  ×${roles[id].replicas}` : ''}
                </T>
                <T kind="faint" numberOfLines={1}>
                  {toolInfo(roles[id]?.tool).name}
                  {roles[id]?.mcp?.length ? ` · ${roles[id].mcp!.length} integraci${roles[id].mcp!.length === 1 ? 'ón' : 'ones'}` : ''}
                </T>
              </View>
              {team.data?.stages[id] ? <Badge label={STAGE[team.data.stages[id]]} /> : null}
            </View>
          ))}
          {team.data?.exists ? (
            <Touch onPress={() => router.push('/integrations')} accessibilityLabel="Ver las integraciones de cada agente">
              <Row style={{ flexWrap: 'nowrap', gap: Space.sm, paddingTop: Space.sm, marginTop: 4, borderTopWidth: 1, borderTopColor: C.glassBorder }}>
                <Ionicons name="extension-puzzle" size={18} color={C.cyan} />
                <T style={{ flex: 1, fontWeight: '700', color: C.cyan }}>Ver las integraciones de cada agente</T>
                <Ionicons name="chevron-forward" size={16} color={C.faint} />
              </Row>
            </Touch>
          ) : null}
        </Card>
      </Appear>

      {/* Herramientas */}
      <SectionTitle
        action={
          <Touch onPress={() => router.push('/tools')} accessibilityLabel="Ver todas las herramientas">
            <T style={{ color: C.cyan, fontWeight: '700' }}>Ver todas</T>
          </Touch>
        }>
        Herramientas
      </SectionTitle>
      <Card glow={exhausted.length ? 'warn' : undefined}>
        {exhausted.length ? (
          exhausted.map(([tool, v]) => (
            <Row key={tool}>
              <Ionicons name="battery-dead" size={16} color={C.warn} />
              <T kind="muted">
                {toolInfo(tool).name}: sin uso hasta las{' '}
                {new Date(v.until).toLocaleTimeString('es-AR', {
                  hourCycle: 'h23',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </T>
            </Row>
          ))
        ) : (
          <Row>
            <Ionicons name="battery-full" size={16} color={C.ok} />
            <T kind="muted">Todas con uso disponible.</T>
          </Row>
        )}
      </Card>

      {/* Avisos */}
      <SectionTitle>Avisos</SectionTitle>
      <Card>
        <T kind="muted">Te avisamos cuando el equipo necesita tu aprobación, tiene una consulta o termina.</T>
        {pushNote ? (
          <T kind="muted" style={{ color: C.ink }}>
            {pushNote}
          </T>
        ) : null}
        <Btn
          title="Activar los avisos"
          variant="secondary"
          icon="notifications"
          busy={pushBusy}
          onPress={async () => {
            setPushBusy(true);
            const why = await registerPush(link!);
            setPushNote(why ?? 'Listo: los avisos están activos en este celular.');
            setPushBusy(false);
          }}
        />
      </Card>
    </Screen>
  );
}

function Shortcut({ icon, title, colors, onPress }: { icon: IconName; title: string; colors: readonly [string, string]; onPress: () => void }) {
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <Touch onPress={onPress} accessibilityLabel={title}>
        <Card style={{ minHeight: 120 }}>
          <LinearGradient
            colors={colors}
            style={{
              width: 40,
              height: 40,
              borderRadius: 13,
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Ionicons name={icon} size={20} color="#fff" />
          </LinearGradient>
          <T style={{ fontWeight: '700', marginTop: Space.xs }}>{title}</T>
          <Ionicons name="arrow-forward" size={16} color={C.faint} />
        </Card>
      </Touch>
    </View>
  );
}
