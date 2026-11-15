import { useEffect } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { C, G, Radius, Space } from '@/constants/theme';
import { Appear, Badge, Card, Empty, ErrorBox, Progress, Row, Screen, SectionTitle, Skeleton, T, ToolAvatar, Touch, type Tone } from '@/components/ui';
import { pcStatus, request } from '@/lib/api';
import type { ProjectOverview } from '@/lib/dashboard';
import { boardSummary, buildLevels, pickProject, versionsOf, type Board, type FloorSource, type Level } from '@/lib/floors';
import { useSession } from '@/lib/session';
import { usePoll } from '@/lib/use-poll';

/**
 * **Pisos**: el proyecto como un edificio. Cada PC vinculada a este celular que tiene el mismo proyecto es un piso,
 * con lo que está haciendo su equipo; la planta baja es el tablero del proyecto, el que comparten todas las PCs.
 *
 * Es para mirar todo de un vistazo. Lo de cada PC se lee de esa PC (por el puente); el tablero, de la que se está
 * mirando. Tocar un piso pasa a esa PC, y tocar una sesión de la PC actual la abre.
 *
 * Etapa 1 de «un proyecto, varias oficinas» (docs/es/arquitectura/18-propuesta-varias-oficinas.md).
 */
type Summary = { items?: ProjectOverview[]; salud?: { version?: string | null } };

const STATE: Record<Level['state'], { label: string; tone: Tone }> = {
  offline: { label: 'Sin conexión', tone: 'neutral' },
  waiting: { label: 'Te espera', tone: 'warn' },
  working: { label: 'Trabajando', tone: 'ok' },
  idle: { label: 'Sin sesiones', tone: 'neutral' },
  none: { label: 'Sin este proyecto', tone: 'neutral' },
};

export default function Pisos() {
  const { api, link, links, project, switchPc } = useSession();

  // Cada PC vinculada: si está conectada y el resumen de sus proyectos (las que no contestan quedan con su motivo)
  const floors = usePoll(
    () =>
      Promise.all(
        links.map(async (l): Promise<FloorSource> => {
          const base = { pc: l.pc, name: l.pcNombre ?? 'PC' };
          try {
            const st = await pcStatus(l);
            if (!st.enLinea) return { ...base, name: st.pc ?? base.name, online: false, items: null };
            const s = await request<Summary>(l, 'GET', '/api/mobile/summary');
            return { ...base, name: st.pc ?? base.name, online: true, items: s.items ?? [], health: s.salud ?? null };
          } catch (err) {
            return { ...base, online: false, items: null, error: err instanceof Error ? err.message : String(err) };
          }
        }),
      ),
    20_000,
  );
  // El tablero del proyecto (lo comparten todas las PCs por el repositorio: alcanza con leerlo de una)
  const board = usePoll(() => api<Board>('GET', '/api/shared-board'), 30_000);

  const sources = floors.data ?? [];
  const mine = pickProject(sources.find((s) => s.pc === link?.pc)?.items ?? null, project?.id ?? null);
  const levels = link ? buildLevels(link.pc, mine, sources, board.data?.shared ? board.data.tasks : []) : [];
  const ground = boardSummary(board.data);
  const versions = versionsOf(levels);
  const withProject = levels.filter((l) => l.project);

  return (
    <Screen padTop={false} onRefresh={() => (floors.reload(), board.reload())}>
      <Appear>
        <View style={{ gap: 4, marginBottom: Space.sm }}>
          <T kind="kicker">{mine?.shared?.repo ?? 'Este proyecto'}</T>
          <T kind="hero" numberOfLines={1}>
            {mine?.name ?? project?.nombre ?? 'Pisos'}
          </T>
          <T kind="muted">
            {withProject.length > 1 ? `En ${withProject.length} PCs` : 'En una PC'} · {levels.filter((l) => l.state === 'working' || l.state === 'waiting').length} con sesiones
          </T>
        </View>
      </Appear>

      {floors.error ? <ErrorBox text={floors.error} /> : null}
      {floors.loading && !floors.data ? <Skeleton height={320} /> : null}
      {mine && !mine.shared ? (
        <Appear>
          <Card glow="warn">
            <T kind="muted">Este proyecto no tiene un repositorio remoto (por ejemplo, en GitHub): opensoma no lo puede reconocer en otra PC, así que se ve solo en esta.</T>
          </Card>
        </Appear>
      ) : null}
      {versions.length > 1 ? (
        <Appear>
          <Card glow="warn">
            <T kind="muted">Tus PCs tienen versiones distintas de opensoma ({versions.join(', ')}). Conviene que todas tengan la misma.</T>
          </Card>
        </Appear>
      ) : null}

      {/* El edificio: el piso más alto arriba, la planta baja (el tablero) al pie */}
      {levels.length ? (
        <Appear index={1}>
          <View style={{ borderRadius: Radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: C.glassBorder }}>
            <LinearGradient colors={['#141a33', '#0c0e16']} style={{ paddingTop: Space.md }}>
              {/* La azotea */}
              <View style={{ alignItems: 'center', marginBottom: Space.xs }}>
                <View style={{ width: 2, height: 14, backgroundColor: C.glassBorderStrong }} />
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.cyan, position: 'absolute', top: -4 }} />
              </View>
              {[...levels].reverse().map((l) => (
                <Floor
                  key={l.pc}
                  level={l}
                  active={l.pc === link?.pc}
                  onPress={() => {
                    if (l.pc !== link?.pc) return void switchPc(l.pc);
                    const first = l.sessions[0];
                    if (first) router.push({ pathname: '/run/[id]', params: { id: first.id } });
                    else router.push('/sessions');
                  }}
                />
              ))}
              {/* Planta baja: el tablero del proyecto */}
              <View style={{ borderTopWidth: 1, borderTopColor: C.glassBorderStrong, backgroundColor: 'rgba(124,108,255,0.10)', padding: Space.md, gap: Space.xs }}>
                <Row style={{ flexWrap: 'nowrap', gap: Space.sm }}>
                  <View style={{ width: 28, alignItems: 'center' }}>
                    <Ionicons name="grid" size={16} color="#b9b0ff" />
                  </View>
                  <T style={{ fontWeight: '800', flex: 1 }}>Planta baja · el tablero del proyecto</T>
                </Row>
                {board.error ? (
                  <T kind="faint">{board.error}</T>
                ) : !board.data ? (
                  <T kind="faint">Leyendo el tablero…</T>
                ) : !board.data.shared ? (
                  <T kind="faint">Sin repositorio remoto no hay tablero compartido.</T>
                ) : (
                  <Row style={{ gap: Space.sm, paddingLeft: 36 }}>
                    <Badge label={`${ground.todo} por hacer`} />
                    <Badge label={`${ground.doing.length} en curso`} tone={ground.doing.length ? 'ok' : 'neutral'} />
                    <Badge label={`${ground.done} terminadas`} tone="brand" />
                    {board.data.offline ? <Badge label="última copia" tone="warn" icon="cloud-offline" /> : null}
                  </Row>
                )}
              </View>
            </LinearGradient>
          </View>
        </Appear>
      ) : !floors.loading ? (
        <Empty icon="business" title="Sin PCs" text="Vinculá una PC para ver su proyecto acá." />
      ) : null}

      {/* Lo que está en curso en el tablero, y lo que se puede empezar */}
      {board.data?.shared && (ground.doing.length || ground.ready.length || ground.stalled.length) ? (
        <Appear index={2}>
          <SectionTitle>El trabajo del proyecto</SectionTitle>
          <Card>
            <View style={{ gap: Space.sm }}>
              {ground.doing.map((t) => (
                <View key={t.id} style={{ gap: 2 }}>
                  <Row style={{ flexWrap: 'nowrap', gap: Space.sm }}>
                    <T kind="faint" style={{ width: 40 }}>
                      {t.id}
                    </T>
                    <T style={{ flex: 1, fontWeight: '600' }} numberOfLines={1}>
                      {t.title}
                    </T>
                  </Row>
                  <T kind="faint" style={{ paddingLeft: 48 }}>
                    {t.claim?.floor ?? 'una PC'}
                    {t.stalled ? ` · ${t.stalled.text ?? 'sin cupo'}` : ''}
                    {t.spent?.usd ? ` · gastó USD ${t.spent.usd.toFixed(2)}${t.budgetUsd ? ` de ${t.budgetUsd.toFixed(2)}` : ''}` : ''}
                  </T>
                </View>
              ))}
              {ground.ready.slice(0, 6).map((t) => (
                <Row key={t.id} style={{ flexWrap: 'nowrap', gap: Space.sm }}>
                  <T kind="faint" style={{ width: 40 }}>
                    {t.id}
                  </T>
                  <T kind="muted" style={{ flex: 1 }} numberOfLines={1}>
                    {t.title}
                  </T>
                  <Badge label={t.assignedTo ? `para ${t.assignedTo}` : 'libre'} />
                </Row>
              ))}
              {ground.ready.length > 6 ? <T kind="faint">y {ground.ready.length - 6} más para empezar</T> : null}
              {ground.usd > 0 ? <T kind="faint">Gasto de los frentes, entre todas las PCs: USD {ground.usd.toFixed(2)}</T> : null}
              <T kind="faint">Las tareas del proyecto se toman y se lanzan desde la PC.</T>
            </View>
          </Card>
        </Appear>
      ) : null}
    </Screen>
  );
}

/** Un piso: la PC, cómo está, sus ventanas (una por agente del equipo: encendida si trabaja) y su sesión. */
function Floor({ level, active, onPress }: { level: Level; active: boolean; onPress: () => void }) {
  const st = STATE[level.state];
  const session = level.sessions[0] ?? null;
  const pct = session?.tasksTotal ? session.tasksDone / session.tasksTotal : 0;
  // Las ventanas: el equipo de la sesión (o lo que haya trabajando); sin sesión, apagadas
  const working = new Set((session?.working ?? []).map((w) => w.role));
  const roles = session?.roles?.length ? session.roles : (session?.working ?? []).map((w) => ({ id: w.role, tool: w.tool }));
  const dim = level.state === 'offline' || level.state === 'none';
  return (
    <Touch onPress={onPress} accessibilityLabel={active ? `Piso ${level.number}: ${level.name}, la PC que estás viendo` : `Piso ${level.number}: ${level.name}. Tocá para pasar a esa PC`}>
      <View style={{ borderTopWidth: 1, borderTopColor: C.glassBorder, padding: Space.md, gap: Space.sm, opacity: dim ? 0.55 : 1, backgroundColor: active ? 'rgba(34,211,238,0.06)' : 'transparent' }}>
        <Row style={{ flexWrap: 'nowrap', gap: Space.sm }}>
          <View style={{ width: 28, height: 28, borderRadius: 9, backgroundColor: C.glassStrong, borderWidth: 1, borderColor: active ? C.cyan : C.glassBorder, alignItems: 'center', justifyContent: 'center' }}>
            <T style={{ fontWeight: '800', fontSize: 13 }}>{level.number}</T>
          </View>
          <T style={{ fontWeight: '800', flexShrink: 1 }} numberOfLines={1}>
            {level.name}
          </T>
          {level.state === 'waiting' ? <Pulse /> : null}
          <Badge label={st.label} tone={st.tone} />
          <View style={{ flex: 1 }} />
          {active ? <T kind="faint">esta</T> : <Ionicons name="swap-horizontal" size={16} color={C.faint} />}
        </Row>

        {/* Las ventanas */}
        {roles.length ? (
          <Row style={{ gap: Space.sm, paddingLeft: 36 }}>
            {roles.slice(0, 8).map((r) => (
              <View key={r.id} style={{ alignItems: 'center', gap: 2, width: 44 }}>
                <View style={{ padding: 3, borderRadius: 12, borderWidth: 1, borderColor: working.has(r.id) ? C.ok : C.glassBorder, backgroundColor: working.has(r.id) ? C.okSoft : 'transparent' }}>
                  <ToolAvatar tool={r.tool} size={30} dim={!working.has(r.id)} />
                </View>
                <T kind="faint" numberOfLines={1} style={{ fontSize: 10 }}>
                  {r.id}
                </T>
              </View>
            ))}
          </Row>
        ) : null}

        {session ? (
          <View style={{ paddingLeft: 36, gap: 4 }}>
            <T kind="muted" numberOfLines={1}>
              {session.title}
            </T>
            <Row style={{ flexWrap: 'nowrap', gap: Space.sm }}>
              <View style={{ flex: 1 }}>
                <Progress value={pct} colors={level.state === 'waiting' ? G.attention : G.aurora} height={5} />
              </View>
              <T kind="faint">{session.tasksTotal ? `${session.tasksDone} de ${session.tasksTotal}` : 'Planificando'}</T>
            </Row>
            {level.sessions.length > 1 ? <T kind="faint">y {level.sessions.length - 1} sesión(es) más</T> : null}
          </View>
        ) : level.error ? (
          <T kind="faint" style={{ paddingLeft: 36 }} numberOfLines={2}>
            {level.error}
          </T>
        ) : null}

        {/* Las tareas del proyecto que tiene tomadas esa PC */}
        {level.tasks.length ? (
          <Row style={{ gap: Space.xs, paddingLeft: 36 }}>
            {level.tasks.slice(0, 3).map((t) => (
              <Badge key={t.id} label={`${t.id} ${t.title}`.slice(0, 34)} tone="brand" icon="flag" />
            ))}
          </Row>
        ) : null}
      </View>
    </Touch>
  );
}

/** El piso que espera a una persona late. */
function Pulse() {
  const v = useSharedValue(0.35);
  useEffect(() => {
    v.value = withRepeat(withTiming(1, { duration: 900 }), -1, true);
  }, [v]);
  const style = useAnimatedStyle(() => ({ opacity: v.value }));
  return <Animated.View style={[{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.warn }, style]} />;
}
