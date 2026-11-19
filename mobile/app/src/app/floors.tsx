import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { C, G, Radius, Space } from '@/constants/theme';
import { Appear, Badge, Card, Empty, ErrorBox, Progress, Row, Screen, SectionTitle, Skeleton, T, ToolAvatar, Touch, type Tone } from '@/components/ui';
import { teamTitle } from '@/lib/api';
import { boardSummary, buildLevels, pickProject, pulseSummary, quotaText, spentText, tokensText, versionsOf, type Board, type Level } from '@/lib/floors';
import { loadFloorSources, officeColor, officeLook, rememberOfficeLooks } from '@/lib/office-colors';
import Edificio from '@/office/building';
import type { BuildingFront, BuildingOffice } from '@/office/game/building';
import { OfficeRequests } from '@/components/office-requests';
import type { PersonQuestion } from '@/lib/types';
import { useSession } from '@/lib/session';
import type { Look } from '@/office/game/people';
import { usePoll } from '@/lib/use-poll';

/**
 * **Pisos**: el proyecto como un edificio. Cada PC vinculada a este celular que tiene el mismo proyecto es un piso,
 * con lo que está haciendo su equipo; la planta baja es el tablero del proyecto, el que comparten todas las PCs.
 *
 * Es para mirar todo de un vistazo. Lo de cada PC se lee de esa PC (por el puente); el tablero, de la que se está
 * mirando. Tocar un piso pasa a esa PC, y tocar una sesión de la PC actual la abre.
 *
 * Con el proyecto en dos o más PCs, arriba va **el edificio del juego** (`office/building.tsx`, el mismo de la PC):
 * cada PC es una oficina con su equipo adentro, y en la vereda de la planta baja están los frentes del tablero.
 * Tocando una oficina se pasa a esa PC; tocando un frente se ve qué es. Se mueve con un dedo y se acerca con dos.
 *
 * Etapa 1 de «un proyecto, varias oficinas» (docs/es/arquitectura/18-propuesta-varias-oficinas.md).
 */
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
  const floors = usePoll(() => loadFloorSources(links), 20_000);
  // El tablero del proyecto (lo comparten todas las PCs por el repositorio: alcanza con leerlo de una)
  const board = usePoll(() => api<Board>('GET', '/api/shared-board'), 30_000);
  // Cómo vistió la persona a su equipo en esta PC (para su sala en el edificio)
  const dressed = usePoll(() => api<{ roles?: Record<string, Partial<Look>> }>('GET', '/api/office/looks').catch(() => null), 60_000);
  // Las consultas sin responder de esa PC: un pedido a otra oficina puede ir atado a una
  const questions = usePoll(() => api<{ items: PersonQuestion[] }>('GET', '/api/questions'), 30_000);

  const sources = floors.data ?? [];
  const mine = pickProject(sources.find((s) => s.pc === link?.pc)?.items ?? null, project?.id ?? null);
  const levels = link ? buildLevels(link.pc, mine, sources, board.data?.shared ? board.data.tasks : []) : [];
  const ground = boardSummary(board.data);
  const pulse = pulseSummary(board.data ?? null);
  const versions = versionsOf(levels);
  const withProject = levels.filter((l) => l.project);
  // El color de cada oficina (el traje de su Vos, su cartel, su punto en la lista): el mismo que en las PCs
  rememberOfficeLooks(levels);

  // El edificio del juego: las PCs que tienen el proyecto, la que se mira primero y las demás por nombre (siempre en
  // el mismo lugar), y los frentes del tablero para la planta baja (primero los que se pueden empezar)
  // (la lista se arma de nuevo en cada lectura: para no rehacer el edificio, se mira solo lo que la cambia)
  const changes = JSON.stringify(withProject.map((l) => [l.pc, l.name, l.team, l.state, l.sessions[0]?.id, l.sessions[0]?.status, l.sessions[0]?.working.map((w) => w.role), l.sessions[0]?.roles?.map((r) => r.id), l.tasks[0]?.id]));
  const inBuilding = useMemo(() => {
    const mineFirst = withProject.filter((l) => l.pc === link?.pc);
    const rest = withProject.filter((l) => l.pc !== link?.pc).sort((a, b) => a.name.localeCompare(b.name));
    return [...mineFirst, ...rest];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [changes, link?.pc]);
  const offices = useMemo<BuildingOffice[]>(
    () =>
      inBuilding.map((l) => {
        const session = l.sessions[0] ?? null;
        const roles = session?.roles?.length ? session.roles : (session?.working ?? []).map((w) => ({ id: w.role, tool: w.tool }));
        return {
          key: l.pc,
          name: l.name,
          // El cartel de su Vos (su equipo por defecto, que dice qué hace) y su color
          person: officeLook(l.pc)?.label ?? l.name,
          hue: officeLook(l.pc)?.hue ?? null,
          mine: l.pc === link?.pc,
          offline: l.state === 'offline',
          team: {
            roles,
            working: (session?.working ?? []).map((w) => w.role),
            title: session?.title ?? null,
            status: session?.status ?? null,
            waiting: l.state === 'waiting',
            tasksDone: session?.tasksDone ?? 0,
            tasksTotal: session?.tasksTotal ?? 0,
            front: session?.projectTask ?? (l.tasks[0] ? { id: l.tasks[0].id, title: l.tasks[0].title } : null),
          },
        };
      }),
    [inBuilding, link?.pc],
  );
  // Los pedidos entre oficinas que se respondieron: en el edificio, la persona de la oficina que respondió cruza a
  // entregarlo (cada oficina por su nombre en el tablero; la PC que se mira, por el suyo)
  const answered = JSON.stringify((board.data?.requests ?? []).filter((r) => r.status === 'answered' && r.answer).map((r) => [r.id, r.answer?.by.floor, r.from.floor, r.answer?.at ?? null]));
  const handovers = useMemo(() => {
    const myFloor = board.data?.floor ?? null;
    const indexOf = (floor: string | null) => (floor ? offices.findIndex((o) => o.name === floor || (o.mine && floor === myFloor)) : -1);
    return (JSON.parse(answered) as [string, string | null, string | null, string | null][])
      .map(([key, by, from, at]) => ({ key, from: indexOf(by), to: indexOf(from), at }))
      .filter((h) => h.from >= 0 && h.to >= 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answered, offices]);
  const boardTasks = board.data?.shared ? board.data.tasks : null;
  const fronts = useMemo<BuildingFront[]>(() => {
    const rank = { ready: 0, doing: 1, blocked: 2, done: 3 } as const;
    return (boardTasks ?? [])
      .map((t): BuildingFront => {
        const waitingFor = t.waitingFor ?? [];
        return { id: t.id, title: t.title, state: t.status === 'done' ? 'done' : t.status === 'doing' ? 'doing' : waitingFor.length ? 'blocked' : 'ready', office: t.claim?.floor ?? t.assignedTo ?? null, waitingFor, deliverables: null };
      })
      .sort((a, b) => rank[a.state] - rank[b.state]);
  }, [boardTasks]);
  // El frente que se tocó en la planta baja (se muestra debajo del edificio)
  const [front, setFront] = useState<string | null>(null);
  const picked = front ? (fronts.find((f) => f.id === front) ?? null) : null;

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

      {/* El edificio del juego: cada PC, una oficina; en la vereda, los frentes del proyecto */}
      {offices.length >= 2 ? (
        <Appear index={1}>
          <View style={{ height: 380, borderRadius: Radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: C.glassBorder, backgroundColor: '#dcebfa' }}>
            <Edificio
              looks={dressed.data?.roles ?? null}
              offices={offices}
              fronts={fronts}
              handovers={handovers}
              onOpen={async (i) => {
                const l = inBuilding[i];
                if (!l) return;
                if (l.pc !== link?.pc) return void switchPc(l.pc);
                // La que se está mirando: a su Oficina
                router.push('/office');
              }}
              onFront={async (i) => setFront(fronts[i]?.id ?? null)}
              dom={{ scrollEnabled: false, bounces: false, overScrollMode: 'never', style: { flex: 1, backgroundColor: '#050b14' }, containerStyle: { flex: 1 } }}
            />
          </View>
          <T kind="faint" style={{ marginTop: Space.xs }}>
            Tocá una oficina para pasar a esa PC, o un cubo de la vereda para ver ese frente. Con dos dedos se acerca.
          </T>
          {picked ? (
            <Card style={{ marginTop: Space.sm }}>
              <Row style={{ flexWrap: 'nowrap', gap: Space.sm }}>
                <T kind="faint">{picked.id}</T>
                <T style={{ flex: 1, fontWeight: '700' }} numberOfLines={2}>
                  {picked.title}
                </T>
                <Touch onPress={() => setFront(null)} accessibilityLabel="Cerrar">
                  <Ionicons name="close" size={18} color={C.faint} />
                </Touch>
              </Row>
              <Row style={{ gap: Space.xs, marginTop: Space.xs }}>
                <Badge
                  label={picked.state === 'ready' ? 'Se puede empezar' : picked.state === 'doing' ? 'En curso' : picked.state === 'done' ? 'Terminado' : 'Espera a otro frente'}
                  tone={picked.state === 'ready' ? 'brand' : picked.state === 'doing' ? 'warn' : picked.state === 'done' ? 'ok' : 'neutral'}
                />
                {picked.office ? <Badge label={picked.office} icon="desktop-outline" /> : null}
              </Row>
              {picked.state === 'blocked' && picked.waitingFor.length ? <T kind="muted" style={{ marginTop: Space.xs }}>Espera a {picked.waitingFor.join(', ')}</T> : null}
              <T kind="faint" style={{ marginTop: Space.xs }}>
                Las tareas del proyecto se toman y se lanzan desde la PC.
              </T>
            </Card>
          ) : null}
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

      {/* Si el proyecto llega y dónde está trabado */}
      {pulse ? (
        <Appear index={2}>
          <SectionTitle>Marcha del proyecto</SectionTitle>
          <Card>
            <View style={{ gap: Space.sm }}>
              <T style={{ fontWeight: '600' }}>{pulse.progress}</T>
              <T kind="muted">{pulse.eta}</T>
              {pulse.deadline ? (
                <Row style={{ gap: Space.sm }}>
                  <T kind="muted" style={{ flex: 1 }}>
                    {pulse.deadline}
                  </T>
                  {pulse.late !== null ? <Badge label={pulse.late ? 'no llega' : 'llega'} /> : null}
                </Row>
              ) : null}
              {pulse.attention.slice(0, 5).map((f) => (
                <View key={f.id} style={{ gap: 2 }}>
                  <Row style={{ flexWrap: 'nowrap', gap: Space.sm }}>
                    <T kind="faint" style={{ width: 40 }}>
                      {f.id}
                    </T>
                    <T style={{ flex: 1 }} numberOfLines={1}>
                      {f.title}
                    </T>
                  </Row>
                  <T kind="faint" style={{ paddingLeft: 48 }}>
                    {f.floor ? `${f.floor} · ` : ''}
                    {f.text}
                  </T>
                </View>
              ))}
              {pulse.attention.length > 5 ? <T kind="faint">y {pulse.attention.length - 5} más para mirar</T> : null}
              {!pulse.attention.length ? <T kind="faint">Ningún frente trabado.</T> : null}
              {pulse.clashes.slice(0, 4).map((c) => (
                <T key={c} kind="muted">
                  Choque: {c}
                </T>
              ))}
              {pulse.clashes.length > 4 ? <T kind="faint">y {pulse.clashes.length - 4} choques más</T> : null}
              {pulse.efficiency ? <T kind="faint">{pulse.efficiency}</T> : null}
              {pulse.closing ? <T kind="muted">{pulse.closing}</T> : null}
            </View>
          </Card>
        </Appear>
      ) : null}

      {/* Los pedidos entre oficinas: lo que le piden a esta PC y lo que ella pidió */}
      {board.data?.shared && board.data.requests !== undefined ? (
        <Appear index={2}>
          <SectionTitle>Pedidos entre oficinas</SectionTitle>
          <OfficeRequests board={board.data} questions={questions.data?.items ?? []} onChanged={() => void board.reload()} />
        </Appear>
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
                    {spentText(t) ? ` · ${spentText(t)}` : ''}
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
              {ground.tokens > 0 ? (
                <T kind="faint">
                  Consumo de los frentes, entre todas las PCs: {tokensText(ground.tokens)} tokens{ground.usd > 0 ? ` (USD ${ground.usd.toFixed(2)} informados)` : ''}
                </T>
              ) : ground.usd > 0 ? (
                <T kind="faint">Gasto de los frentes, entre todas las PCs: USD {ground.usd.toFixed(2)}</T>
              ) : null}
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
    <Touch onPress={onPress} accessibilityLabel={active ? `Piso ${level.number}: ${level.team ? `equipo ${level.team}, ` : ''}${level.name}, la PC que estás viendo` : `Piso ${level.number}: ${level.team ? `equipo ${level.team}, ` : ''}${level.name}. Tocá para pasar a esa PC`}>
      <View style={{ borderTopWidth: 1, borderTopColor: C.glassBorder, padding: Space.md, gap: Space.sm, opacity: dim ? 0.55 : 1, backgroundColor: active ? 'rgba(34,211,238,0.06)' : 'transparent' }}>
        <Row style={{ flexWrap: 'nowrap', gap: Space.sm }}>
          <View style={{ width: 28, height: 28, borderRadius: 9, backgroundColor: C.glassStrong, borderWidth: 1, borderColor: active ? C.cyan : C.glassBorder, alignItems: 'center', justifyContent: 'center' }}>
            <T style={{ fontWeight: '800', fontSize: 13 }}>{level.number}</T>
          </View>
          {/* El color de esta oficina: el del traje de su Vos en la Oficina y en el edificio */}
          {officeColor(level.pc) ? <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: officeColor(level.pc)! }} /> : null}
          {/* Por lo que hace (su equipo por defecto) y, más chico, su nombre de red */}
          <View style={{ flexShrink: 1 }}>
            <T style={{ fontWeight: '800' }} numberOfLines={1}>
              {level.team ? `Equipo ${teamTitle(level.team)}` : level.name}
            </T>
            {level.team ? (
              <T kind="faint" numberOfLines={1}>
                {level.name}
              </T>
            ) : null}
          </View>
          {level.state === 'waiting' ? <Pulse /> : null}
          <Badge label={st.label} tone={st.tone} />
          <View style={{ flex: 1 }} />
          {active ? <T kind="faint">esta</T> : <Ionicons name="swap-horizontal" size={16} color={C.faint} />}
        </Row>

        {/* Su cupo: qué herramienta tiene con el plan agotado */}
        {level.outOfQuota.length ? (
          <T kind="faint" style={{ paddingLeft: 36, color: C.warn }}>
            Sin cupo: {quotaText(level.outOfQuota)}
          </T>
        ) : null}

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
