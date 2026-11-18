import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { C, G, Radius, Space } from '@/constants/theme';
import { Appear, Btn, Card, Empty, ErrorBox, LiveDot, Progress, Row, Screen, SectionTitle, Skeleton, Stat, StatusBadge, T, Touch, ago, plain, statusTone, toneColor } from '@/components/ui';
import { pcLabel, pcStatus } from '@/lib/api';
import { ProjectPicker } from '@/components/project-picker';
import { PcChip, PcPicker } from '@/components/pc-picker';
import { useSession } from '@/lib/session';
import { usePoll } from '@/lib/use-poll';
import type { PersonQuestion, RunSummary } from '@/lib/types';

const greeting = () => {
  const h = new Date().getHours();
  return h < 6 ? 'Buenas noches' : h < 13 ? 'Buen día' : h < 20 ? 'Buenas tardes' : 'Buenas noches';
};

/**
 * Sesiones de un proyecto: lo que necesita tu atención, un resumen y sus corridas. Era el inicio de la app; el inicio
 * ahora es el tablero de todos los proyectos (como el de opensoma) y abre esta pantalla al tocar un proyecto.
 */
export default function Sesiones() {
  const { api, link, links, project } = useSession();
  const [picking, setPicking] = useState(false);
  const [pickingPc, setPickingPc] = useState(false);
  const pc = usePoll(() => pcStatus(link!), 30_000);
  const runs = usePoll(() => api<{ items: RunSummary[] }>('GET', '/api/runs'), 6000);
  const questions = usePoll(() => api<{ items: PersonQuestion[] }>('GET', '/api/questions'), 10_000);
  const team = usePoll(() => api<{ exists: boolean }>('GET', '/api/team'), 60_000);
  const noTeam = team.data?.exists === false;
  const offline = pc.data && !pc.data.enLinea;
  const items = runs.data?.items ?? [];
  const waiting = items.filter((r) => r.status === 'waiting_approval');
  const working = items.filter((r) => r.status === 'running');
  const pending = questions.data?.items ?? [];
  const attention = [
    ...pending.map((q) => ({ key: `q-${q.id}`, kind: 'consulta' as const, title: `${q.from} te pregunta`, text: plain(q.question), run: q.run })),
    ...waiting.map((r) => ({ key: `g-${r.id}`, kind: 'aprobacion' as const, title: 'Espera tu aprobación', text: plain(r.order), run: r.id })),
  ];

  return (
    <Screen padTop={false} onRefresh={() => (pc.reload(), runs.reload(), questions.reload())}>
      <ProjectPicker visible={picking} onClose={() => setPicking(false)} />
      <PcPicker visible={pickingPc} onClose={() => setPickingPc(false)} />
      {/* Encabezado */}
      <Appear>
        <View style={{ gap: 6, marginBottom: Space.sm }}>
          <T kind="kicker">{greeting()}</T>
          {/* El proyecto que estás mirando: tocalo para ver otro */}
          <Touch onPress={() => setPicking(true)} accessibilityLabel="Elegir proyecto">
            <Row style={{ flexWrap: 'nowrap', gap: Space.sm }}>
              <T kind="hero" numberOfLines={1} style={{ flexShrink: 1 }}>
                {project?.nombre ?? pc.data?.proyecto ?? link?.proyecto ?? 'Tu equipo'}
              </T>
              <View style={{ width: 30, height: 30, borderRadius: 10, backgroundColor: C.glassStrong, borderWidth: 1, borderColor: C.glassBorder, alignItems: 'center', justifyContent: 'center', marginTop: 4 }}>
                <Ionicons name="chevron-down" size={18} color={C.ink} />
              </View>
            </Row>
          </Touch>
          <Row style={{ gap: 6 }}>
            {offline ? <Ionicons name="cloud-offline" size={14} color={C.danger} /> : <LiveDot color={pc.data ? C.ok : C.faint} size={6} />}
            <T kind="muted" numberOfLines={1} style={{ flex: 1 }}>
              {offline
                ? `${pc.data?.pc ?? 'Tu PC'} está desconectada · abrí opensoma`
                : `${pcLabel(pc.data?.pc ?? link?.pcNombre ?? 'Tu PC', pc.data?.equipo)} · ${project ? 'proyecto elegido' : 'el abierto en opensoma'}`}
            </T>
            <PcChip count={links.length} onPress={() => setPickingPc(true)} />
          </Row>
        </View>
      </Appear>

      {offline ? (
        <Card glow="danger">
          <T kind="h2">La PC no está conectada</T>
          <T kind="muted">Abrí opensoma en tu PC: se reconecta solo. Si esta no es la PC que querés ver, cambiala.</T>
          <Btn title="Cambiar de PC" variant="secondary" icon="swap-horizontal" onPress={() => setPickingPc(true)} />
        </Card>
      ) : null}

      {/* Lo que necesita tu atención */}
      {attention.length ? (
        <>
          <SectionTitle>Necesita tu atención</SectionTitle>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Space.md, paddingRight: Space.lg }} style={{ marginHorizontal: -Space.lg, paddingLeft: Space.lg }}>
            {attention.map((a, i) => (
              <Appear key={a.key} index={i}>
                <Touch onPress={() => (a.kind === 'consulta' ? router.push('/questions') : router.push({ pathname: '/run/[id]', params: { id: a.run } }))}>
                  <LinearGradient colors={a.kind === 'consulta' ? G.aurora : G.attention} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 270, minHeight: 150, borderRadius: Radius.lg, padding: Space.lg, gap: Space.sm }}>
                    <Row>
                      <View style={{ width: 32, height: 32, borderRadius: 11, backgroundColor: 'rgba(0,0,0,0.22)', alignItems: 'center', justifyContent: 'center' }}>
                        <Ionicons name={a.kind === 'consulta' ? 'chatbubble-ellipses' : 'pause'} size={17} color="#fff" />
                      </View>
                      <T style={{ color: '#fff', fontWeight: '800', flex: 1 }} numberOfLines={1}>
                        {a.title}
                      </T>
                    </Row>
                    <T style={{ color: 'rgba(255,255,255,0.92)' }} numberOfLines={3}>
                      {a.text}
                    </T>
                    <Row style={{ marginTop: 'auto' }}>
                      <T style={{ color: '#fff', fontWeight: '800', fontSize: 13 }}>{a.kind === 'consulta' ? 'Responder' : 'Revisar'}</T>
                      <Ionicons name="arrow-forward" size={14} color="#fff" />
                    </Row>
                  </LinearGradient>
                </Touch>
              </Appear>
            ))}
          </ScrollView>
        </>
      ) : null}

      {/* Resumen */}
      <Appear index={1}>
        <View style={{ flexDirection: 'row', gap: Space.md }}>
          <Stat value={working.length} label="trabajando" icon="flash" colors={G.aurora} />
          <Stat value={attention.length} label="para vos" icon="hand-left" colors={G.attention} />
          <Stat value={items.filter((r) => r.status === 'done').length} label="terminadas" icon="checkmark-done" colors={G.ok} />
        </View>
      </Appear>

      {/* Corridas */}
      <SectionTitle>Sesiones</SectionTitle>
      {runs.error && !offline ? <ErrorBox text={runs.error} /> : null}
      {runs.loading && !runs.data ? (
        <>
          <Skeleton />
          <Skeleton />
        </>
      ) : null}
      {noTeam ? (
        <Card glow="brand">
          <T kind="h2">Este proyecto todavía no tiene equipo</T>
          <T kind="muted">Contale al arquitecto a qué se dedica y qué querés automatizar: arma los agentes, sus skills y reglas.</T>
          <Btn title="Armar el equipo con IA" icon="sparkles" onPress={() => router.push('/architect')} />
        </Card>
      ) : runs.data && !items.length ? (
        <Empty icon="rocket" title="Todavía no hay sesiones" text="Dale una orden al equipo con el botón + de abajo: trabaja en tu PC y te avisa si necesita algo." />
      ) : null}
      {items.map((r, i) => {
        const tone = statusTone(r.status);
        const progress = r.tasksTotal ? r.tasksDone / r.tasksTotal : r.status === 'done' ? 1 : 0;
        return (
          <Appear key={r.id} index={i + 2}>
            <Touch onPress={() => router.push({ pathname: '/run/[id]', params: { id: r.id } })}>
              <Card glow={r.pendingQuestions ? 'brand' : r.status === 'waiting_approval' ? 'warn' : undefined}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <StatusBadge status={r.status} />
                  <T kind="faint">{ago(r.createdAt)}</T>
                </Row>
                <T numberOfLines={2} style={{ fontWeight: '700', fontSize: 16 }}>
                  {plain(r.order) || r.id}
                </T>
                {r.tasksTotal ? <Progress value={progress} colors={tone === 'ok' ? G.ok : tone === 'danger' ? G.danger : tone === 'warn' ? G.attention : G.aurora} /> : null}
                <Row style={{ justifyContent: 'space-between' }}>
                  <T kind="faint">
                    {r.tasksDone}/{r.tasksTotal} tareas
                  </T>
                  {r.pendingQuestions ? (
                    <Row style={{ gap: 4 }}>
                      <Ionicons name="chatbubble-ellipses" size={13} color={toneColor('brand')} />
                      <T style={{ color: toneColor('brand'), fontSize: 12, fontWeight: '700' }}>{r.pendingQuestions === 1 ? '1 consulta' : `${r.pendingQuestions} consultas`}</T>
                    </Row>
                  ) : (
                    <Ionicons name="chevron-forward" size={16} color={C.faint} />
                  )}
                </Row>
              </Card>
            </Touch>
          </Appear>
        );
      })}
    </Screen>
  );
}
