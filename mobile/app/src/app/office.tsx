import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { T, tap, Touch } from '@/components/ui';
import { useSession } from '@/lib/session';
import type { Board } from '@/lib/floors';
import { loadOfficeLooks, officeLook } from '@/lib/office-colors';
import type { Look } from '@/office/game/people';
import { usePoll } from '@/lib/use-poll';
import Escena from '@/office/scene';
import { DOM_WEBVIEW } from '@/office/available';
import { HOLO, HoloBox, HoloModal, HoloText, TONE_COLOR } from '@/office/holo';
import { Tablero, hour } from '@/office/board';
import { Ficha, toolOf } from '@/office/card';
import type { Deck } from '@/office/cards';
import { demoCards } from '@/office/game/demo';
import { Observabilidad, type Panel } from '@/office/observability';
import { ChatAgente } from '@/office/chat';
import { BarraComoSeguir, ComoSeguir, InformeModal, needsYou } from '@/office/next-steps';
import { NewRunForm } from '@/components/new-run-form';
import { Cargando } from '@/office/loading';
import { Consola } from '@/office/console';
import { Terminal } from '@/office/terminal';
import { FinNivel } from '@/office/level-complete';
import type { RunEvent } from '@/lib/types';
import { boardCounts } from '@/office/game/engine';
import type { OfficeSource, RunRead } from '@/office/game/source';
import type { Avatars, Hit, OfficeSnap } from '@/office/types';

type RunItem = { id: string; order: string; status: string; createdAt: string; working?: boolean };

const STATUS: Record<string, string> = {
  starting: 'Arrancando',
  running: 'Trabajando',
  waiting_approval: 'Espera tu aprobación',
  done: 'Terminada',
  failed: 'Se frenó',
  stopped: 'Detenida',
  blocked: 'Trabada',
};
const MODES = [
  { id: 'vivo', label: 'En vivo', icon: 'radio' },
  { id: 'repetir', label: 'Repetir', icon: 'refresh' },
  { id: 'demo', label: 'Demo', icon: 'play' },
] as const;
type Mode = (typeof MODES)[number]['id'];

/** Lo que dice la pantalla de carga mientras se aplica lo que elegiste en «Cómo seguir». */
const APPLY_TIPS = ['Avisándole al equipo…', 'Guardando tu decisión…', 'El equipo retoma su trabajo…', 'Actualizando la oficina…'];

const title = (order: string) => order.split('\n')[0].slice(0, 90) || 'Sesión';

/**
 * La Oficina en el celular: el equipo de una sesión trabajando como robots, a pantalla completa y con el celular de
 * costado (la pantalla se fija apaisada; el resto de la app sigue vertical). La escena es el mismo juego del panel
 * (`office/scene.tsx`); tocando un robot, el pizarrón, una pantalla de la pared, la puerta o el rack se abren sus
 * ventanas holográficas (un robot abre su terminal, y desde ella su ficha). Cuando la sesión termina bien aparece la
 * pantalla de fin de nivel. Solo lee la sesión: lo único que le habla a un agente es el chat.
 */
export default function Oficina() {
  const params = useLocalSearchParams<{ run?: string }>();
  const { api, link, links, project } = useSession();
  // El Vos de esta oficina (con el proyecto en varias PCs): el color de su traje y su cartel, los mismos que en el
  // edificio. Si Pisos ya leyó las PCs, sale de ahí; si no, se leen una vez
  // Cómo vistió la persona a cada agente: se lee de la PC (se los viste allá)
  const dressed = usePoll(() => api<{ roles?: Record<string, Partial<Look>> }>('GET', '/api/office/looks').catch(() => null), 60_000);
  // La videollamada con otra oficina (lo mismo que en la PC): mientras otra oficina te pide algo, o le pediste algo a
  // otra, y sigue abierto, se ve en la pantalla de la sala de reuniones; al responderse, se dicen la respuesta y se corta
  const shared = usePoll(() => api<Board>('GET', '/api/shared-board').catch(() => null), 30_000);
  const me = shared.data?.floor ?? '';
  const reqs = shared.data?.requests ?? [];
  const pendingVisit = reqs.find((r) => r.status === 'open' && r.from.floor !== me && (!r.to || r.to === me)) ?? reqs.find((r) => r.status === 'open' && r.from.floor === me && r.to) ?? null;
  const callOut = Boolean(pendingVisit && pendingVisit.from.floor === me);
  const callLast = pendingVisit?.messages?.at(-1) ?? null;
  // (sin llamada abierta: la respuesta más nueva de un pedido de esta oficina o para ella, que es lo que se dicen al
  // cortar la que estaba; si no había llamada, no se usa)
  const visitAnswer = pendingVisit
    ? null
    : (reqs
        .filter((r) => r.answer && (r.from.floor === me || r.to === me || r.answer.by.floor === me))
        .sort((x, y) => String(y.answer?.at ?? '').localeCompare(String(x.answer?.at ?? '')))[0]?.answer?.text ?? null);
  const visit = useMemo(
    () =>
      pendingVisit
        ? {
            key: pendingVisit.id,
            from: (callOut ? pendingVisit.to : pendingVisit.from.floor) ?? 'Otra oficina',
            text: pendingVisit.text,
            look: callOut ? null : (pendingVisit.look ?? null),
            dir: callOut ? ('out' as const) : ('in' as const),
            roles: callOut && pendingVisit.role ? [pendingVisit.role] : undefined,
            last: callLast ? { text: callLast.text, mine: callLast.by.floor === me } : null,
          }
        : null,
    [pendingVisit?.id, callLast?.text], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const [, looksRead] = useState(0);
  const vos = officeLook(link?.pc);
  useEffect(() => {
    const pc = link?.pc;
    if (!pc || officeLook(pc) || links.length < 2) return;
    let alive = true;
    void loadOfficeLooks(links, pc, project?.id ?? null)
      .then(() => alive && looksRead((n) => n + 1))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [link?.pc, links.length, project?.id]);
  const insets = useSafeAreaInsets();
  const runs = usePoll(async () => {
    const d = await api<{ items?: RunItem[] }>('GET', '/api/runs');
    return [...(d.items ?? [])].filter((r) => r.status).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, 5000);
  const list = runs.data ?? [];
  const [picked, setPicked] = useState<string | null>(params.run ?? null);
  const [mode, setMode] = useState<Mode>('vivo');
  const [speed, setSpeed] = useState(1);
  // La demo con un equipo grande (unos 50 agentes): la cámara que se mueve, el minimapa y los avisos al borde
  const [big, setBig] = useState(false);
  // Ir a un robot desde la ficha (la escena mueve la cámara)
  const [locate, setLocate] = useState<{ key: string; n: number } | null>(null);
  const [round, setRound] = useState(0);

  // FA · Al entrar, la oficina se pone sola en el estado de la sesión: la que está trabajando; si no, la última (frenada,
  // esperándote o terminada). La pantalla de «Nueva sesión» aparece sola solo si no hay ninguna sesión; si no, cuando la
  // pedís. Antes aparecía también cuando la última había terminado, y al terminar la que mirabas tapaba el festejo y
  // la pantalla de fin de nivel. Elegir otra sesión, o la demo, manda sobre eso.
  const working = list.find((r) => r.working);
  const latest = list[0];
  const runId = picked ?? working?.id ?? latest?.id ?? null;
  const noRuns = runs.data !== null && !list.length;
  const [screen, setScreen] = useState<'auto' | 'nueva' | 'juego'>('auto');
  const autoNew = noRuns && mode !== 'demo';
  const showNew = screen === 'nueva' || (screen === 'auto' && autoNew);
  const effective: Mode = mode;
  const source: OfficeSource | null = showNew
    ? null
    : effective === 'demo'
      ? { kind: 'demo', speed, round, big }
      : runId
        ? effective === 'vivo'
          ? { kind: 'vivo', runId, round }
          : { kind: 'repetir', runId, speed, round }
        : null;
  const realRun = effective !== 'demo' ? runId : null;

  // El consumo de la sesión para las pantallas de la pared (desde el celular se pide por páginas: la primera alcanza)
  const obs = usePoll(async () => (realRun ? api<unknown>('GET', `/api/observability?sesiones=${encodeURIComponent(realRun)}&pagina=1`) : null), 15_000);

  // Las cartas de cada agente (su ficha y la carta que salta cuando usa una): cambian poco, se leen cada tanto
  const cards = usePoll(async () => (realRun ? api<{ roles: Record<string, Deck> }>('GET', `/api/runs/${encodeURIComponent(realRun)}/cards`) : null), 15_000);

  // Lo que cuenta la escena
  const [snap, setSnap] = useState<OfficeSnap | null>(null);
  const [avatars, setAvatars] = useState<Avatars>({});
  const [error, setError] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);

  // El mazo de cada rol: el de la sesión (leído por el puente) o, en la demo, uno inventado para los roles que haya
  const demoRoles = effective === 'demo' && snap ? snap.actors.filter((a) => a.key === a.role).map((a) => `${a.role}:${a.tool ?? ''}`).join('|') : '';
  const decks = useMemo<Record<string, Deck> | null>(
    () => (demoRoles ? demoCards(demoRoles.split('|').map((r) => ({ id: r.split(':')[0], tool: r.split(':')[1] || null }))) : (cards.data?.roles ?? null)),
    [demoRoles, cards.data],
  );
  // Para el juego alcanza con los ids y los nombres (la carta que salta sobre el robot)
  const deckNames = useMemo(
    () => (decks ? Object.fromEntries(Object.entries(decks).map(([id, d]) => [id, { skills: d.skills.map((x) => ({ id: x.id, name: x.name })), mcp: d.mcp.map((x) => ({ id: x.id, name: x.title })) }])) : null),
    [decks],
  );

  // Lo que se abre encima del juego
  const [hit, setHit] = useState<Hit | null>(null);
  const [task, setTask] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'sesion' | 'diario' | 'sesiones' | null>(null);
  const [chats, setChats] = useState<{ role: string; minimized: boolean }[]>([]);
  const [chatting, setChattingRoles] = useState<string[]>([]);
  // FR · «Cómo seguir» (aprobar, responder, destrabar, retomar) y el informe final (la mesa)
  const [help, setHelp] = useState(false);
  const [consola, setConsola] = useState(false);
  const [report, setReport] = useState(false);
  // La terminal holográfica del robot que tocaste (una sola en el celular), del lado contrario a él
  const [term, setTerm] = useState<{ key: string; side: 'left' | 'right' } | null>(null);
  // La pantalla de fin de nivel: aparece sola cuando la sesión que estás mirando termina bien (en vivo, al repetirla o
  // en la demo); una que ya había terminado al abrirla no la muestra, pero queda el botón «Resultado» arriba
  const [level, setLevel] = useState(false);
  const runPrefix = `${effective}:${effective === 'demo' ? 'demo' : (runId ?? '')}`;
  const statusKey = snap ? `${runPrefix}:${snap.status}` : '';
  const [lastStatus, setLastStatus] = useState(statusKey);
  if (statusKey !== lastStatus) {
    setLastStatus(statusKey);
    if (snap?.status === 'done' && lastStatus.startsWith(`${runPrefix}:`)) setLevel(true);
  }
  // Ya respondiste o aprobaste y la sesión siguió: «Cómo seguir» se cierra sola (no queda abierta sin nada que hacer)
  const need = snap ? (needsYou(snap)?.text ?? '') : '';
  const [lastNeed, setLastNeed] = useState(need);
  if (need !== lastNeed) {
    setLastNeed(need);
    if (lastNeed && !need && help) setHelp(false);
  }
  // Elegiste algo en «Cómo seguir»: la ventana se cierra y el juego se ve borroso con la pantalla de carga hasta que la
  // oficina se entera (llega algo nuevo de la sesión, o cambia lo que espera); por las dudas, a los 15 s se saca igual
  const [applying, setApplying] = useState<{ need: string; version: number } | null>(null);
  const events = snap?.version ?? 0;
  // Hasta que cambia lo que la sesión espera (no alcanza con un evento: «retomó la sesión» se anota al instante y el
  // equipo arranca segundos después; en ese rato volvía «Cómo seguir» y se podía retomar dos veces). A los 40 s, igual
  if (applying && need !== applying.need) setApplying(null);
  useEffect(() => {
    if (!applying) return;
    const id = setTimeout(() => setApplying(null), 40_000);
    return () => clearTimeout(id);
  }, [applying]);

  /** Otra sesión u otro modo: lo abierto era de la anterior. */
  const reset = () => {
    setHit(null);
    setTerm(null);
    setLevel(false);
    setTask(null);
    setSheet(null);
    setChats([]);
    setChattingRoles([]);
    setSnap(null);
    setError(null);
    setWaiting(false);
  };
  const openChat = (role: string) => (
    setTerm(null),
    setChats((l) => [{ role, minimized: false }, ...l.filter((c) => c.role !== role).map((c) => ({ ...c, minimized: true }))])
  );
  const openTask = (id: string) => {
    setTask(id);
    setHit({ kind: 'board' });
  };
  const goSession = () => {
    if (realRun) router.push({ pathname: '/run/[id]', params: { id: realRun } });
  };
  // Lo que cada agente va haciendo para responder y, al terminar, lo que respondió: su robot lo dice en la escena
  const [chatSay, setChatSay] = useState<Record<string, { doing: string | null; answer: string | null }>>({});
  const setBusy = useCallback((role: string, on: boolean, answer?: string | null) => {
    // Primero lo que respondió, así la escena ya lo tiene cuando el agente deja de responder
    setChatSay((m) => ({ ...m, [role]: { doing: on ? (m[role]?.doing ?? null) : null, answer: on ? null : (answer ?? null) } }));
    setChattingRoles((l) => (on ? (l.includes(role) ? l : [...l, role]) : l.filter((r) => r !== role)));
  }, []);
  const setDoing = useCallback((role: string, text: string) => setChatSay((m) => (m[role]?.doing === text ? m : { ...m, [role]: { doing: text, answer: null } })), []);

  const read = useCallback((id: string, since: number) => api<RunRead>('GET', `/api/runs/${encodeURIComponent(id)}?since=${since}`), [api]);
  const current = list.find((r) => r.id === runId);

  return (
    <View style={{ flex: 1, backgroundColor: '#0b1220' }}>
      {/* La escena, a pantalla completa */}
      <View style={StyleSheet.absoluteFill}>
        <Escena
          source={source}
          vos={vos}
          looks={effective === 'demo' ? null : (dressed.data?.roles ?? null)}
          visit={effective === 'demo' ? undefined : visit}
          visitAnswer={visitAnswer}
          obs={obs.data ?? null}
          decks={deckNames}
          chatting={chatting}
          chatSay={chatSay}
          selected={term?.key ?? (hit?.kind === 'actor' ? hit.key : null)}
          blur={applying !== null}
          read={read}
          onSnap={async (s) => setSnap(s)}
          onAvatars={async (a) => setAvatars(a)}
          onError={async (e) => setError(e)}
          onWaiting={async (w) => setWaiting(w)}
          onHit={async (h, x) => {
            if (!h) return;
            tap();
            // El puesto de un agente: su consola (tocándolo de nuevo se cierra), del lado contrario para no taparlo.
            // El agente mismo abre su ficha (más abajo, como el resto de lo que se toca)
            if (h.kind === 'desk') {
              if (term?.key === h.key) return setTerm(null);
              const side = x > 0.5 ? 'left' : 'right';
              if (side === 'left') setConsola(false);
              setChats((l) => l.map((c) => ({ ...c, minimized: true })));
              return setTerm({ key: h.key, side });
            }
            // La mesa con el informe, o Vos y tu puerta cuando te necesitan: sus ventanas
            if (h.kind === 'table') return snap?.report && realRun ? setReport(true) : undefined;
            if (h.kind === 'boss' || (h.kind === 'door' && snap && (snap.gate || snap.questions > 0))) return realRun ? setHelp(true) : undefined;
            setTask(null);
            setHit(h);
          }}
          pad={{ top: Math.max(insets.top, 6) + 46, right: Math.max(insets.right, 8), bottom: Math.max(insets.bottom, 8), left: Math.max(insets.left, 8) }}
          locate={locate}
          dom={{ ...DOM_WEBVIEW, scrollEnabled: false, bounces: false, overScrollMode: 'never', style: { flex: 1, backgroundColor: '#0b1220' }, containerStyle: { flex: 1 } }}
        />
      </View>

      {showNew ? (
        <NuevaSesion
          top={Math.max(insets.top, 6) + 46}
          onStarted={(id) => {
            setPicked(id);
            setMode('vivo');
            setScreen('juego');
            setRound((r) => r + 1);
            reset();
            runs.reload();
          }}
          onPrevious={list.length ? () => (setPicked(list[0].id), setScreen('juego')) : null}
          onDemo={() => (setMode('demo'), setScreen('juego'), setRound((r) => r + 1))}
        />
      ) : null}

      {snap && applying ? (
        <View pointerEvents="auto" style={StyleSheet.absoluteFill}>
          <Cargando glass label="Aplicando tu decisión" tips={APPLY_TIPS} />
        </View>
      ) : null}

      {!snap && !showNew ? (
        error ? (
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', backgroundColor: '#05090f' }]}>
            <T style={{ color: '#d64545', textAlign: 'center', paddingHorizontal: 40 }}>{error}</T>
          </View>
        ) : (
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Cargando label={runs.loading ? 'Buscando sesiones' : 'Abriendo la oficina'} waiting={waiting} />
          </View>
        )
      ) : null}

      {/* Una sola barra arriba, sobre la escena */}
      <View style={[styles.bar, { top: Math.max(insets.top, 6), left: Math.max(insets.left, 8), right: Math.max(insets.right, 8) }]}>
        <BarBtn icon="chevron-back" label="Volver" onPress={() => router.back()} />
        <Pressable
          onPress={() => setSheet('sesiones')}
          accessibilityRole="button"
          accessibilityLabel="Elegir la sesión"
          style={{ flexShrink: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, height: 32, borderRadius: 8, borderWidth: 1, borderColor: HOLO.soft }}>
          <Ionicons name="business" size={14} color={HOLO.cyan} />
          <T style={{ color: HOLO.text, fontSize: 13, fontWeight: '700', flexShrink: 1 }} numberOfLines={1}>
            {showNew ? 'Nueva sesión' : effective === 'demo' ? 'Demo' : current ? `${current.working ? '● ' : ''}${title(current.order)}` : 'Oficina'}
          </T>
          <Ionicons name="chevron-down" size={13} color={HOLO.muted} />
        </Pressable>
        <View style={styles.group}>
          {MODES.map((m) => (
            <Pressable
              key={m.id}
              disabled={noRuns && m.id === 'repetir'}
              onPress={() => {
                setMode(m.id);
                setRound((r) => r + 1);
                setScreen('juego');
                reset();
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: effective === m.id }}
              style={[styles.seg, effective === m.id && !showNew && styles.segOn, noRuns && m.id === 'repetir' && { opacity: 0.4 }]}>
              <Ionicons name={m.icon} size={12} color={HOLO.text} />
              <T style={{ color: HOLO.text, fontSize: 12, fontWeight: effective === m.id ? '800' : '400' }}>{m.label}</T>
            </Pressable>
          ))}
        </View>
        {effective !== 'vivo' ? (
          <View style={styles.group}>
            {[1, 3].map((sp) => (
              <Pressable key={sp} onPress={() => setSpeed(sp)} accessibilityRole="button" accessibilityState={{ selected: speed === sp }} style={[styles.seg, speed === sp && styles.segOn]}>
                <T style={{ color: HOLO.text, fontSize: 12, fontWeight: speed === sp ? '800' : '400' }}>×{sp}</T>
              </Pressable>
            ))}
          </View>
        ) : null}
        {effective === 'demo' ? (
          <View style={styles.group} accessibilityLabel="Equipo de la demo">
            {(
              [
                [false, 'Chico'],
                [true, 'Grande'],
              ] as const
            ).map(([b, text]) => (
              <Pressable
                key={text}
                onPress={() => (setBig(b), setRound((r) => r + 1), reset())}
                accessibilityRole="button"
                accessibilityState={{ selected: big === b }}
                style={[styles.seg, big === b && styles.segOn]}>
                <T style={{ color: HOLO.text, fontSize: 12, fontWeight: big === b ? '800' : '400' }}>{text}</T>
              </Pressable>
            ))}
          </View>
        ) : null}
        {snap?.level ? <BarBtn icon="trophy" label="Resultado" text onPress={() => setLevel(true)} /> : null}
        {effective !== 'vivo' && snap?.finished ? <BarBtn icon="refresh" label="Ver de nuevo" text onPress={() => (setRound((r) => r + 1), reset())} /> : null}
        <View style={{ flex: 1 }} />
        <BarBtn icon="information-circle" label="La sesión" onPress={() => setSheet('sesion')} disabled={!snap} />
        <BarBtn icon="book" label="Diario" onPress={() => setSheet('diario')} disabled={!snap} badge={snap?.feed.length || undefined} />
        {realRun && !showNew && snap && (snap.status === 'running' || snap.status === 'waiting_approval') ? (
          <BarBtn
            icon="stop-circle"
            label="Detener"
            onPress={() =>
              Alert.alert('¿Detener la sesión?', 'Lo terminado queda guardado; el paso en curso se corta y se rehace si la retomás.', [
                { text: 'Cancelar', style: 'cancel' },
                {
                  text: 'Detener',
                  style: 'destructive',
                  onPress: () => api('POST', `/api/runs/${encodeURIComponent(realRun)}`, { action: 'stop' }).catch((e) => Alert.alert('No se pudo', e instanceof Error ? e.message : String(e))),
                },
              ])
            }
          />
        ) : null}
        {realRun && !showNew ? <BarBtn icon="open" label="Ir a la sesión" onPress={goSession} /> : null}
      </View>

      {snap && realRun && !showNew ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', top: Math.max(insets.top, 6) + 44, left: 0, right: 0, alignItems: 'center', paddingHorizontal: 60 }}>
          <BarraComoSeguir snap={snap} onOpen={() => setHelp(true)} />
        </View>
      ) : null}

      {/* La videollamada con otra oficina: la charla (leer y escribir) está en Pisos → Pedidos entre oficinas */}
      {pendingVisit && !showNew ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', bottom: Math.max(insets.bottom, 8) + 56, left: 0, right: 0, alignItems: 'center' }}>
          <Touch onPress={() => router.push('/floors')} accessibilityLabel={`Videollamada con ${visit?.from ?? 'otra oficina'}: ver la charla`}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.96)', borderWidth: 1, borderColor: HOLO.line }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#e53935' }} />
              <T style={{ color: HOLO.text, fontWeight: '600' }}>{`Videollamada con ${visit?.from ?? 'otra oficina'}`}</T>
            </View>
          </Touch>
        </View>
      ) : null}

      {/* La consola holográfica: la actividad, las consultas entre agentes y las devoluciones (en el celular arranca
          minimizada, para no tapar la escena) */}
      {snap && realRun && !showNew ? (
        <Consola
          key={realRun}
          runId={realRun}
          read={(since) => read(realRun, since) as unknown as Promise<{ events: RunEvent[]; next: number }>}
          open={consola}
          onOpenChange={setConsola}
          top={Math.max(insets.top, 6) + 44}
          left={Math.max(insets.left, 8)}
          bottom={Math.max(insets.bottom, 8)}
        />
      ) : null}

      {/* La terminal del robot que tocaste: lo que hace en vivo */}
      {snap && term && !showNew ? (
        <Terminal
          snap={snap}
          avatars={avatars}
          actorKey={term.key}
          side={term.side}
          left={term.side === 'left' ? Math.max(insets.left, 8) : Math.max(insets.right, 8)}
          top={Math.max(insets.top, 6) + 44}
          bottom={Math.max(insets.bottom, 8)}
          onClose={() => setTerm(null)}
          onFicha={() => setHit({ kind: 'actor', key: term.key })}
          onFix={realRun && needsYou(snap) ? () => setHelp(true) : null}
        />
      ) : null}

      {/* Los chats con los agentes: el desplegado al costado, a la derecha, y los minimizados como pastillas abajo */}
      {snap && realRun && chats.length ? (
        <View pointerEvents="box-none" style={[styles.chats, { top: Math.max(insets.top, 6) + 44, left: Math.max(insets.left, 10), right: Math.max(insets.right, 10), bottom: Math.max(insets.bottom, 8) }]}>
          {chats.map((c) => {
            const actor = snap.actors.find((a) => a.role === c.role);
            const t = actor ? toolOf(actor, snap) : { tool: null, model: null };
            return (
              <ChatAgente
                key={c.role}
                runId={realRun}
                role={c.role}
                tool={t.tool}
                model={t.model}
                avatars={avatars}
                minimized={c.minimized}
                onMinimize={() => setChats((l) => l.map((x) => (x.role === c.role ? { ...x, minimized: true } : x)))}
                onRestore={() => openChat(c.role)}
                onClose={() => setChats((l) => l.filter((x) => x.role !== c.role))}
                // Con el chat minimizado la respuesta va en su globo: el robot solo avisa
                onBusy={(b, answer) => setBusy(c.role, b, c.minimized ? null : answer)}
                onDoing={(text) => setDoing(c.role, text)}
                occupied={actor && actor.state === 'work' && !actor.chatWork ? { task: actor.task } : null}
              />
            );
          })}
        </View>
      ) : null}

      {snap ? (
        <>
          <Tablero snap={snap} avatars={avatars} runId={realRun} open={hit?.kind === 'board'} zone={hit?.kind === 'board' ? (hit.zone ?? null) : null} picked={task} onPick={setTask} onClose={() => (setHit(null), setTask(null))} />
          <Ficha
            snap={snap}
            avatars={avatars}
            runId={realRun}
            actorKey={hit?.kind === 'actor' ? hit.key : null}
            decks={decks}
            decksLoading={Boolean(realRun) && cards.loading}
            onClose={() => setHit(null)}
            onOpenTask={openTask}
            onLocate={(key) => {
              setHit(null);
              setLocate({ key, n: Date.now() });
              setChats((l) => l.map((c) => ({ ...c, minimized: true })));
              setTerm({ key, side: 'right' });
            }}
            onFix={
              realRun && needsYou(snap)
                ? () => {
                    setHit(null);
                    setHelp(true);
                  }
                : null
            }
            onChat={
              realRun
                ? (role) => {
                    setHit(null);
                    openChat(role);
                  }
                : null
            }
          />
          <FinNivel
            snap={snap}
            avatars={avatars}
            open={level}
            onClose={() => setLevel(false)}
            onReport={realRun && snap.report ? () => (setLevel(false), setReport(true)) : null}
            onNew={realRun ? () => (setScreen('nueva'), reset()) : null}
            onSession={realRun ? () => (setLevel(false), goSession()) : null}
          />
          <Observabilidad snap={snap} avatars={avatars} panel={hit?.kind === 'stats' ? (hit.panel as Panel) : null} onClose={() => setHit(null)} onOpenTask={openTask} />
          <HoloModal visible={hit?.kind === 'door' || hit?.kind === 'rack'} onClose={() => setHit(null)} icon={hit?.kind === 'rack' ? 'server' : 'business'} title={hit?.kind === 'rack' ? 'Verificación' : 'Tu puerta'}>
            {hit?.kind === 'rack' ? (
              <T style={{ color: HOLO.text }}>
                {snap.rack === 'busy' ? 'Está corriendo la verificación.' : snap.rack === 'ok' ? 'La última verificación pasó.' : snap.rack === 'fail' ? 'La última verificación falló.' : 'Sin verificaciones en curso.'}
              </T>
            ) : (
              <>
                <T style={{ color: HOLO.text }}>{snap.gate ? `${snap.gate.role ?? 'El equipo'} espera tu aprobación: ${snap.gate.message}` : 'Nadie espera tu aprobación.'}</T>
                {snap.gate && realRun ? <LinkBtn label="Ir a la sesión para aprobar" onPress={goSession} /> : null}
              </>
            )}
          </HoloModal>
          <HoloModal visible={sheet === 'sesion'} onClose={() => setSheet(null)} icon="information-circle" title="La sesión" subtitle={snap.title}>
            <SessionInfo snap={snap} />
            {realRun ? <LinkBtn label="Ir a la sesión" onPress={goSession} /> : null}
          </HoloModal>
          <HoloModal visible={sheet === 'diario'} onClose={() => setSheet(null)} icon="book" title="Diario de la oficina" subtitle="Lo más nuevo arriba">
            {snap.feed.length === 0 ? (
              <T style={{ color: HOLO.muted }}>Todavía no pasó nada.</T>
            ) : (
              snap.feed.map((f, i) => (
                <View key={i} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
                  <View style={{ width: 6, height: 6, borderRadius: 3, marginTop: 7, backgroundColor: TONE_COLOR[f.tone] ?? HOLO.muted }} />
                  <T style={{ color: HOLO.text, flex: 1, fontSize: 13 }}>{f.text}</T>
                  {f.at ? <T style={{ color: HOLO.muted, fontSize: 11 }}>{hour(f.at)}</T> : null}
                </View>
              ))
            )}
          </HoloModal>
        </>
      ) : null}
      {realRun ? (
        <ComoSeguir
          runId={realRun}
          open={help}
          onClose={() => setHelp(false)}
          onActed={() => {
            setHelp(false);
            // (Si la oficina ya se enteró, no hay nada que esperar)
            if (need) setApplying({ need, version: events });
          }}
        />
      ) : null}
      {realRun ? <InformeModal runId={realRun} open={report} onClose={() => setReport(false)} /> : null}
      <HoloModal visible={sheet === 'sesiones'} onClose={() => setSheet(null)} icon="layers" title="Elegí la sesión">
        <Pressable
          onPress={() => {
            setScreen('nueva');
            reset();
          }}
          accessibilityRole="button"
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 8, borderWidth: 1, borderColor: HOLO.line, backgroundColor: pressed ? 'rgba(47,111,237,0.1)' : 'transparent' })}>
          <Ionicons name="add-circle" size={16} color={HOLO.cyan} />
          <T style={{ color: HOLO.text, fontWeight: '800' }}>Nueva sesión</T>
        </Pressable>
        {list.map((r) => (
          <Pressable
            key={r.id}
            onPress={() => {
              setPicked(r.id);
              setScreen('juego');
              setRound((x) => x + 1);
              reset();
            }}
            accessibilityRole="button"
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 8, borderWidth: 1, borderColor: r.id === runId ? HOLO.line : HOLO.soft, backgroundColor: pressed || r.id === runId ? 'rgba(47,111,237,0.1)' : 'transparent' })}>
            {r.working ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#16a34a' }} /> : null}
            <T style={{ color: HOLO.text, flex: 1 }} numberOfLines={1}>
              {title(r.order)}
            </T>
            <T style={{ color: HOLO.muted, fontSize: 12 }}>{STATUS[r.status] ?? r.status}</T>
          </Pressable>
        ))}
      </HoloModal>
    </View>
  );
}

/**
 * FA · La pantalla de «Nueva sesión» de la Oficina (cuando no hay ninguna en marcha): el mismo formulario de la
 * pestaña Nueva, holográfico. Al lanzarla, se entra al juego con esa sesión.
 */
function NuevaSesion({ top, onStarted, onPrevious, onDemo }: { top: number; onStarted: (id: string) => void; onPrevious: (() => void) | null; onDemo: () => void }) {
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[StyleSheet.absoluteFill, { top, backgroundColor: 'rgba(255,255,255,0.9)' }]}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, alignItems: 'center' }} keyboardShouldPersistTaps="handled">
        <View style={{ width: '100%', maxWidth: 720, gap: 12, borderRadius: 16, borderWidth: 1, borderColor: HOLO.line, backgroundColor: HOLO.glass, padding: 16 }}>
          <HoloText style={{ fontSize: 18, fontWeight: '800' }}>Nueva sesión</HoloText>
          <T style={{ color: HOLO.muted, fontSize: 13 }}>No hay ninguna sesión en marcha. Dale una orden al equipo y entrás a la oficina a verlo trabajar.</T>
          <NewRunForm onStarted={onStarted} ideas={false} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {onPrevious ? <BarBtn icon="time" label="Ver una sesión anterior" text onPress={onPrevious} /> : null}
            <BarBtn icon="play" label="Ver la demo" text onPress={onDemo} />
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function SessionInfo({ snap }: { snap: OfficeSnap }) {
  const c = boardCounts({ tasks: snap.tasks } as Parameters<typeof boardCounts>[0]);
  const total = c.pending + c.running + c.done + c.blocked;
  return (
    <HoloBox>
      <T style={{ color: HOLO.muted, fontSize: 13 }}>
        {STATUS[snap.status] ?? snap.status} · {snap.actors.length} en el equipo
        {snap.questions > 0 ? ` · ${snap.questions === 1 ? '1 consulta' : `${snap.questions} consultas`} para vos` : ''}
      </T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
        <T style={{ color: HOLO.muted }}>
          Por hacer: <T style={{ color: HOLO.text }}>{c.pending}</T>
        </T>
        <T style={{ color: HOLO.muted }}>
          En curso: <T style={{ color: HOLO.text }}>{c.running}</T>
        </T>
        <T style={{ color: HOLO.muted }}>
          Hechas: <T style={{ color: HOLO.text }}>{c.done}</T>
        </T>
        <T style={{ color: HOLO.muted }}>
          Trabadas: <T style={{ color: HOLO.text }}>{c.blocked}</T>
        </T>
      </View>
      {total === 0 ? <T style={{ color: HOLO.muted, fontSize: 12 }}>Todavía no hay tareas en el pizarrón.</T> : null}
    </HoloBox>
  );
}

function BarBtn({ icon, label, onPress, disabled, text, badge }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; disabled?: boolean; text?: boolean; badge?: number }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 4, height: 32, minWidth: 32, justifyContent: 'center', paddingHorizontal: text ? 8 : 0, borderRadius: 8, borderWidth: 1, borderColor: HOLO.soft, backgroundColor: pressed ? 'rgba(47,111,237,0.16)' : 'transparent', opacity: disabled ? 0.4 : 1 })}>
      <Ionicons name={icon} size={16} color={HOLO.text} />
      {text ? <T style={{ color: HOLO.text, fontSize: 12 }}>{label}</T> : null}
      {badge ? (
        <View style={{ position: 'absolute', top: -5, right: -5, minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 3, backgroundColor: '#1d3b52', alignItems: 'center', justifyContent: 'center' }}>
          <T style={{ color: HOLO.text, fontSize: 9, fontWeight: '800' }}>{badge > 99 ? '99+' : badge}</T>
        </View>
      ) : null}
    </Pressable>
  );
}

function LinkBtn({ label, onPress }: { label: string; onPress: () => void }): ReactNode {
  return (
    <Pressable onPress={onPress} accessibilityRole="link" style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' }}>
      <T style={{ color: HOLO.text, textDecorationLine: 'underline' }}>{label}</T>
      <Ionicons name="open-outline" size={13} color={HOLO.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: { position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: 6, padding: 4, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.78)', borderWidth: 1, borderColor: HOLO.soft },
  group: { flexDirection: 'row', borderRadius: 8, borderWidth: 1, borderColor: HOLO.soft, padding: 2 },
  seg: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, height: 26, borderRadius: 6 },
  segOn: { backgroundColor: 'rgba(47,111,237,0.18)' },
  chats: { position: 'absolute', flexDirection: 'row-reverse', alignItems: 'flex-end', gap: 8 },
});
