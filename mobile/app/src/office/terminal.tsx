import { useEffect, useRef } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import Ionicons from '@expo/vector-icons/Ionicons';
import { T } from '@/components/ui';
import type { TermLine } from './game/engine';
import { HOLO, RobotImg } from './holo';
import { hour } from './board';
import type { Avatars, OfficeSnap } from './types';

/*
 * La terminal holográfica de un robot (la misma del panel, `Terminal.tsx`): al tocarlo se abre al costado, del lado
 * contrario a donde está (así no lo tapa), con lo que hace en vivo: cada acción de su herramienta, lo que escribe,
 * cuándo empieza y termina cada paso. Es de vidrio transparente: la escena se sigue viendo detrás. En el celular hay una
 * sola abierta a la vez (en la PC, hasta tres que siguen al robot): la pantalla es chica.
 *
 * Solo lee: las líneas las guarda el motor (`Actor.term`) y llegan con la foto del mundo.
 */

const MARK: Record<TermLine['kind'], { mark: string; color: string }> = {
  tool: { mark: '$', color: '#2f6fed' },
  text: { mark: '›', color: HOLO.muted },
  start: { mark: '▶', color: '#1d74d6' },
  ok: { mark: '✔', color: '#1f9d57' },
  fail: { mark: '✖', color: '#d64545' },
};

const STATE_COLOR: Record<string, string> = { work: '#1d74d6', idle: 'rgba(72,88,120,0.75)', blocked: '#d64545', sleep: '#b7791f', door: '#b7791f', party: '#1f9d57' };

export function Terminal({
  snap,
  avatars,
  actorKey,
  left,
  top,
  bottom,
  side,
  onClose,
  onFicha,
  onFix,
}: {
  snap: OfficeSnap;
  avatars: Avatars;
  actorKey: string;
  /** Márgenes de la pantalla (las zonas seguras del celular). */
  left: number;
  top: number;
  bottom: number;
  /** De qué lado se abre (el contrario al robot). */
  side: 'left' | 'right';
  onClose: () => void;
  onFicha: () => void;
  /** «Cómo seguir», si este robot te necesita (te consulta, se trabó o espera tu aprobación). */
  onFix: (() => void) | null;
}) {
  const actor = snap.actors.find((a) => a.key === actorKey) ?? null;
  const lines = actor?.term ?? [];
  const list = useRef<ScrollView>(null);
  // Lo nuevo aparece abajo y baja sola, salvo que hayas subido a leer algo anterior
  const stick = useRef(true);
  const last = lines.at(-1);
  const lastKey = last ? `${lines.length}|${last.at}|${last.text.length}` : '';
  useEffect(() => {
    if (stick.current) list.current?.scrollToEnd({ animated: true });
  }, [lastKey]);

  if (!actor) return null;
  const working = actor.state === 'work';
  const needs = onFix && (actor.asking > 0 || actor.state === 'blocked' || actor.state === 'door');
  return (
    <View
      style={{
        position: 'absolute',
        top,
        bottom,
        [side]: left,
        width: 340,
        maxWidth: '46%',
        overflow: 'hidden',
        borderRadius: 12,
        borderWidth: 1,
        borderColor: HOLO.line,
        // Vidrio: se ve la escena detrás
        backgroundColor: 'rgba(255,255,255,0.55)',
        shadowColor: HOLO.cyan,
        shadowOpacity: 0.4,
        shadowRadius: 14,
        shadowOffset: { width: 0, height: 0 },
      }}>
      <LinearGradient colors={['rgba(47,111,237,0.10)', 'rgba(47,111,237,0)']} style={{ position: 'absolute', inset: 0 }} pointerEvents="none" />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: HOLO.soft }}>
        <RobotImg avatars={avatars} role={actor.role} size={26} active={working} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <T style={{ color: HOLO.text, fontSize: 13, fontWeight: '800', flexShrink: 1 }} numberOfLines={1}>
              {actor.key}
            </T>
            <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: STATE_COLOR[actor.state] ?? HOLO.muted }} />
          </View>
          <T style={{ color: HOLO.muted, fontSize: 10, fontFamily: 'monospace' }} numberOfLines={1}>
            {[actor.tool, actor.task].filter(Boolean).join(' · ') || 'Libre'}
          </T>
        </View>
        {needs ? (
          <Pressable onPress={onFix} accessibilityRole="button" hitSlop={6} style={{ borderRadius: 6, borderWidth: 1, borderColor: 'rgba(183,121,31,0.5)', backgroundColor: 'rgba(183,121,31,0.18)', paddingHorizontal: 8, paddingVertical: 3 }}>
            <T style={{ color: '#b7791f', fontSize: 11, fontWeight: '800' }}>{actor.asking > 0 ? 'Responder' : actor.state === 'door' ? 'Aprobar' : 'Cómo seguir'}</T>
          </Pressable>
        ) : null}
        <Pressable onPress={onFicha} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Ver la ficha de ${actor.key}`} style={{ padding: 4 }}>
          <Ionicons name="id-card" size={17} color={HOLO.text} />
        </Pressable>
        <Pressable onPress={onClose} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Cerrar la terminal de ${actor.key}`} style={{ padding: 4 }}>
          <Ionicons name="close" size={17} color={HOLO.text} />
        </Pressable>
      </View>
      <ScrollView
        ref={list}
        accessibilityLabel={`Terminal de ${actor.key}`}
        indicatorStyle="white"
        onScroll={(e) => {
          const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
          stick.current = contentSize.height - contentOffset.y - layoutMeasurement.height < 24;
        }}
        scrollEventThrottle={100}
        onContentSizeChange={() => stick.current && list.current?.scrollToEnd({ animated: false })}
        contentContainerStyle={{ paddingHorizontal: 10, paddingVertical: 6, gap: 2 }}>
        {lines.length === 0 ? <T style={{ color: HOLO.muted, fontSize: 12 }}>Todavía no hizo nada en esta sesión.</T> : null}
        {lines.map((l, i) => {
          const m = MARK[l.kind];
          return (
            <View key={`${i}-${l.text.length}`} style={{ flexDirection: 'row', gap: 6 }}>
              <T style={{ color: HOLO.muted, opacity: 0.7, fontSize: 10, fontFamily: 'monospace', marginTop: 1 }}>{l.at ? hour(l.at) : ''}</T>
              <T style={{ color: m.color, fontSize: 11, fontFamily: 'monospace' }}>{m.mark}</T>
              <T style={{ flex: 1, color: l.kind === 'text' ? HOLO.muted : l.kind === 'tool' ? HOLO.text : m.color, fontSize: 11, fontFamily: 'monospace', textShadowColor: 'rgba(0,0,0,0.9)', textShadowRadius: 2 }}>{l.text}</T>
            </View>
          );
        })}
        {working ? <Cursor /> : null}
      </ScrollView>
    </View>
  );
}

/** El cursor que titila mientras trabaja. */
function Cursor() {
  const o = useSharedValue(1);
  useEffect(() => {
    o.set(withRepeat(withSequence(withTiming(1, { duration: 500, easing: Easing.steps(1) }), withTiming(0, { duration: 500, easing: Easing.steps(1) })), -1));
  }, [o]);
  const anim = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[{ width: 6, height: 12, backgroundColor: HOLO.cyan, marginTop: 2 }, anim]} />;
}
