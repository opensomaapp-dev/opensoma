import { useEffect, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import Ionicons from '@expo/vector-icons/Ionicons';
import { T } from '@/components/ui';
import { columnOf, type ActorState } from './game/engine';
import { COLUMN_COLOR, HOLO, HoloBox, HoloLabel, HoloModal, RobotImg, TONE_COLOR } from './holo';
import { hour } from './board';
import type { Avatars, OfficeSnap } from './types';
import { Mazo, type Deck } from './cards';
import { CambiarHerramienta } from './change-tool';

/*
 * La ficha de un agente, como un holograma (la misma del panel): se abre al tocar un robot o su puesto. Su robot
 * grande flotando, qué está haciendo, con qué herramienta y modelo, en qué tarea, sus tareas (al tocar una se abre en
 * el pizarrón), su mazo de cartas (`cards.tsx`: clase, arma, poderes, objetos y logros), su historial y el botón Chat.
 * El chat le habla al agente; lo único que cambia de la sesión es su herramienta (`change-tool.tsx`).
 */

const STATE: Record<ActorState, { label: string; color: string }> = {
  work: { label: 'Trabajando', color: '#7cc4ff' },
  idle: { label: 'Libre', color: 'rgba(178,192,226,0.75)' },
  blocked: { label: 'Trabado: no pudo con su último paso', color: '#ff7a7a' },
  sleep: { label: 'Sin cupo: espera que se renueve su plan', color: '#f6c945' },
  door: { label: 'En tu puerta: espera tu aprobación', color: '#f6c945' },
  party: { label: 'Festejando', color: '#8be0a4' },
};

type Actor = OfficeSnap['actors'][number];

/** Con qué herramienta y modelo trabaja: lo del evento o, si no lo dijo, lo último que informó su herramienta. */
export function toolOf(actor: Actor, snap: OfficeSnap) {
  const seen = snap.stats?.agents[actor.role];
  return { tool: actor.tool ?? seen?.tool ?? null, model: actor.model ?? seen?.model ?? null };
}

export function Ficha({
  snap,
  avatars,
  actorKey,
  onClose,
  onOpenTask,
  onChat,
  onFix = null,
  onLocate = null,
  decks = null,
  decksLoading = false,
  runId = null,
}: {
  snap: OfficeSnap;
  avatars: Avatars;
  /** La sesión de verdad (`null`: la demo): con ella se le puede cambiar la herramienta al agente. */
  runId?: string | null;
  /** El mazo de cada rol (`null`: todavía no llegó, o no se pudo leer). */
  decks?: Record<string, Deck> | null;
  decksLoading?: boolean;
  /** El agente de la ficha (`null`: cerrada). */
  actorKey: string | null;
  onClose: () => void;
  onOpenTask: (id: string) => void;
  /** Abre el chat con el agente (`null`: no se puede, en la demo). */
  onChat: ((role: string) => void) | null;
  /** «Cómo seguir»: responder su consulta, aprobar o destrabar (`null`: no hace falta). */
  onFix?: (() => void) | null;
  /** Llevar la cámara a este robot (cierra la ficha). */
  onLocate?: ((key: string) => void) | null;
}) {
  const actor = snap.actors.find((a) => a.key === actorKey) ?? null;
  return (
    <HoloModal visible={Boolean(actor)} onClose={onClose} icon="hardware-chip" title={actor?.key ?? ''} subtitle={actor && actor.key !== actor.role ? `Rol ${actor.role} · trabaja en paralelo` : 'Integrante del equipo'}>
      {actor ? <Body snap={snap} avatars={avatars} actor={actor} onOpenTask={onOpenTask} onChat={onChat} onFix={onFix} onLocate={onLocate} deck={decks?.[actor.role] ?? null} decksLoading={decksLoading} runId={runId} onChanged={onClose} /> : null}
    </HoloModal>
  );
}

function Body({
  snap,
  avatars,
  actor,
  onOpenTask,
  onChat,
  onFix,
  onLocate,
  deck,
  decksLoading,
  runId,
  onChanged,
}: {
  snap: OfficeSnap;
  avatars: Avatars;
  actor: Actor;
  runId: string | null;
  /** Le cambiaste la herramienta: se cierra la ficha para ver al robot ir al ascensor. */
  onChanged: () => void;
  deck: Deck | null;
  decksLoading: boolean;
  onOpenTask: (id: string) => void;
  onChat: ((role: string) => void) | null;
  onFix: (() => void) | null;
  onLocate: ((key: string) => void) | null;
}) {
  const { tool, model } = toolOf(actor, snap);
  const state = STATE[actor.state];
  const current = actor.task ? snap.taskInfo[actor.task] : null;
  const tasks = Object.keys(snap.tasks).filter((id) => snap.taskInfo[id]?.workers.includes(actor.role) || snap.taskInfo[id]?.role === actor.role);
  const done = tasks.filter((id) => columnOf(snap.tasks[id]) === 'done').length;
  const feed = snap.feed.filter((f) => f.role === actor.role);
  return (
    // Apaisado: el robot a la izquierda y los datos a la derecha
    <View style={{ flexDirection: 'row', gap: 18 }}>
      <View style={{ width: 170, alignItems: 'center', gap: 10 }}>
        <View style={{ width: 160, height: 160, alignItems: 'center', justifyContent: 'flex-end' }}>
          <View style={{ position: 'absolute', bottom: 8, width: 110, height: 18, borderRadius: 60, backgroundColor: 'rgba(110,160,255,0.25)', shadowColor: HOLO.cyan, shadowOpacity: 0.9, shadowRadius: 14 }} />
          <Float>
            <RobotImg avatars={avatars} role={actor.role} size={140} />
          </Float>
        </View>
        <T style={{ color: state.color, borderWidth: 1, borderColor: state.color, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 4, fontSize: 12, fontWeight: '700', textAlign: 'center' }}>{state.label}</T>
        <Pressable
          onPress={() => onChat?.(actor.role)}
          disabled={!onChat}
          accessibilityRole="button"
          accessibilityLabel={onChat ? `Chatear con ${actor.role}` : 'En la demo no se puede chatear'}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 8, borderWidth: 1, borderColor: HOLO.line, backgroundColor: pressed ? 'rgba(110,160,255,0.28)' : 'rgba(110,160,255,0.16)', paddingHorizontal: 18, paddingVertical: 9, opacity: onChat ? 1 : 0.4 })}>
          <Ionicons name="chatbubbles" size={16} color={HOLO.text} />
          <T style={{ color: HOLO.text, fontWeight: '800' }}>Chat</T>
        </Pressable>
        {!onChat ? <T style={{ color: HOLO.muted, fontSize: 11, textAlign: 'center' }}>En la demo no se puede chatear</T> : null}
        {/* Dónde está: la cámara va a su robot y lo sigue (con un equipo grande) y se abre su terminal */}
        {onLocate ? (
          <Pressable
            onPress={() => onLocate(actor.key)}
            accessibilityRole="button"
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 8, borderWidth: 1, borderColor: HOLO.soft, backgroundColor: pressed ? 'rgba(110,160,255,0.16)' : 'transparent', paddingHorizontal: 14, paddingVertical: 8 })}>
            <Ionicons name="locate" size={15} color={HOLO.text} />
            <T style={{ color: HOLO.text, fontWeight: '700' }}>Ver en la oficina</T>
          </Pressable>
        ) : null}
        {/* Su consulta para vos, tu aprobación o la sesión frenada: se resuelve acá mismo (FR) */}
        {onFix && (actor.asking > 0 || actor.state === 'blocked' || actor.state === 'door' || snap.status !== 'running') ? (
          <Pressable onPress={onFix} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 8, borderWidth: 1, borderColor: '#f6c945', backgroundColor: 'rgba(246,201,69,0.16)', paddingHorizontal: 14, paddingVertical: 8 }}>
            <Ionicons name="help-circle" size={15} color="#ffe9a8" />
            <T style={{ color: '#ffe9a8', fontWeight: '800', fontSize: 13 }}>{actor.asking > 0 ? 'Responder su consulta' : actor.state === 'door' ? 'Aprobar' : 'Cómo seguir'}</T>
          </Pressable>
        ) : null}
      </View>

      <View style={{ flex: 1, minWidth: 0, gap: 12 }}>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Stat label="Herramienta y modelo">
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="construct" size={13} color={HOLO.text} />
              <T style={{ color: HOLO.text }}>{tool ?? '—'}</T>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="hardware-chip" size={13} color={model ? HOLO.text : HOLO.muted} />
              <T style={{ color: model ? HOLO.text : HOLO.muted, fontSize: 13, flexShrink: 1 }}>{model ?? 'la herramienta no informa el modelo'}</T>
            </View>
            {runId ? <CambiarHerramienta key={`${actor.role}:${tool ?? ''}`} runId={runId} role={actor.role} tool={tool} model={model} onChanged={onChanged} /> : null}
          </Stat>
          <Stat label="Tarea ahora">
            {actor.task ? (
              <Pressable onPress={() => onOpenTask(actor.task!)} accessibilityRole="button">
                <T style={{ color: COLUMN_COLOR[columnOf(snap.tasks[actor.task] ?? 'pending')], fontFamily: 'monospace', fontSize: 12 }}>{actor.task}</T>
                <T style={{ color: HOLO.text, fontSize: 13 }} numberOfLines={2}>
                  {current?.title ?? ''}
                </T>
              </Pressable>
            ) : (
              <T style={{ color: HOLO.text }}>—</T>
            )}
          </Stat>
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Stat label="Tareas en las que trabajó">
            <T style={{ color: HOLO.text, fontSize: 20, fontWeight: '800' }}>
              {tasks.length} <T style={{ color: HOLO.muted, fontSize: 12, fontWeight: '400' }}>{done === 1 ? '1 hecha' : `${done} hechas`}</T>
            </T>
          </Stat>
          <Stat label="Consultas para vos">
            <T style={{ color: actor.asking > 0 ? '#f6c945' : HOLO.text }}>{actor.asking > 0 ? (actor.asking === 1 ? '1 sin responder' : `${actor.asking} sin responder`) : 'Ninguna'}</T>
          </Stat>
        </View>
        <Mazo role={actor.role} deck={deck} tool={tool} model={model} logros={snap.achievements.filter((a) => a.role === actor.role)} loading={decksLoading} />
        <HoloBox>
          <HoloLabel>Lo último que hizo</HoloLabel>
          <T style={{ color: HOLO.text }}>{actor.last ?? 'Todavía nada.'}</T>
        </HoloBox>
        {tasks.length ? (
          <View style={{ gap: 6 }}>
            <HoloLabel>Sus tareas</HoloLabel>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {tasks.map((id) => {
                const c = COLUMN_COLOR[columnOf(snap.tasks[id])];
                return (
                  <Pressable key={id} onPress={() => onOpenTask(id)} accessibilityRole="button" style={{ maxWidth: 260, borderRadius: 8, borderWidth: 1, borderColor: `${c}55`, borderLeftWidth: 3, borderLeftColor: c, paddingHorizontal: 8, paddingVertical: 5 }}>
                    <T style={{ color: HOLO.text, fontSize: 12 }} numberOfLines={1}>
                      <T style={{ color: c, fontFamily: 'monospace', fontSize: 12 }}>{id}</T> {snap.taskInfo[id]?.title ?? ''}
                    </T>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}
        <HoloBox>
          <HoloLabel>Su historial</HoloLabel>
          {feed.length === 0 ? (
            <T style={{ color: HOLO.muted }}>Todavía no pasó nada.</T>
          ) : (
            // Lo más nuevo primero (así viene del motor)
            feed.slice(0, 40).map((f, i) => (
                <View key={i} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
                  <View style={{ width: 6, height: 6, borderRadius: 3, marginTop: 7, backgroundColor: TONE_COLOR[f.tone] ?? HOLO.muted }} />
                  <T style={{ color: HOLO.text, flex: 1, fontSize: 13 }}>{f.text}</T>
                  {f.at ? <T style={{ color: HOLO.muted, fontSize: 11 }}>{hour(f.at)}</T> : null}
                </View>
              ))
          )}
        </HoloBox>
      </View>
    </View>
  );
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <HoloBox style={{ flex: 1, gap: 2 }}>
      <T style={{ color: HOLO.muted, fontSize: 12 }}>{label}</T>
      {children}
    </HoloBox>
  );
}

/** El robot flota (sube y baja despacio). */
function Float({ children }: { children: ReactNode }) {
  const y = useSharedValue(0);
  useEffect(() => {
    y.set(withRepeat(withSequence(withTiming(-6, { duration: 1400, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: 1400, easing: Easing.inOut(Easing.sin) })), -1));
  }, [y]);
  const anim = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return <Animated.View style={[{ paddingBottom: 14 }, anim]}>{children}</Animated.View>;
}
