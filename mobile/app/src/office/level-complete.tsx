import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import Ionicons from '@expo/vector-icons/Ionicons';
import { T } from '@/components/ui';
import { compact, duration, type LevelResult } from './game/stats';
import { HOLO, HoloBox, HoloModal, HoloText, RobotImg } from './holo';
import { Logros } from './cards';
import type { Avatars, OfficeSnap } from './types';

/*
 * La pantalla de fin de nivel (la misma del panel, `LevelComplete.tsx`): cuando la sesión termina bien, como en un juego,
 * aparece el resultado con estrellas, el equipo festejando, las tareas, el tiempo, el consumo, la calidad y quién más
 * trabajó. Solo muestra lo que ya se sabe (`levelResult`, calculado en la escena); los botones llevan al informe final,
 * a una sesión nueva o a la sesión.
 */

const GOLD = '#f6c945';
const STARS_TEXT = { 3: 'Todo hecho a la primera', 2: 'Todo hecho, con algunas correcciones', 1: 'Quedaron tareas trabadas o salteadas' } as const;

export function FinNivel({
  snap,
  avatars,
  open,
  onClose,
  onReport,
  onNew,
  onSession,
}: {
  snap: OfficeSnap;
  avatars: Avatars;
  open: boolean;
  onClose: () => void;
  /** Abre el informe final (`null`: no hay, o es la demo). */
  onReport: (() => void) | null;
  /** Lanza una sesión nueva (`null`: en la demo no). */
  onNew: (() => void) | null;
  onSession: (() => void) | null;
}) {
  const r = snap.level;
  return (
    <HoloModal visible={open && Boolean(r)} onClose={onClose} icon="trophy" title="¡Nivel completado!" subtitle={snap.title}>
      {r ? <Contenido snap={snap} avatars={avatars} r={r} onClose={onClose} onReport={onReport} onNew={onNew} onSession={onSession} /> : null}
    </HoloModal>
  );
}

function Contenido({
  snap,
  avatars,
  r,
  onClose,
  onReport,
  onNew,
  onSession,
}: {
  snap: OfficeSnap;
  avatars: Avatars;
  r: LevelResult;
  onClose: () => void;
  onReport: (() => void) | null;
  onNew: (() => void) | null;
  onSession: (() => void) | null;
}) {
  const roles = [...new Set(snap.actors.map((a) => a.role))];
  const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
  return (
    // Apaisado: las estrellas y el equipo a la izquierda, los números a la derecha
    <View style={{ flexDirection: 'row', gap: 18 }}>
      <View style={{ width: 220, alignItems: 'center', gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }} accessible accessibilityLabel={`${r.stars} de 3 estrellas: ${STARS_TEXT[r.stars]}`}>
          {[1, 2, 3].map((i) => (
            <StarIn key={i} index={i} on={i <= r.stars} size={i === 2 ? 50 : 38} />
          ))}
        </View>
        <T style={{ color: HOLO.muted, fontSize: 12, textAlign: 'center' }}>{STARS_TEXT[r.stars]}</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 2 }}>
          {roles.map((role, i) => (
            <Jump key={role} delay={i * 120}>
              <RobotImg avatars={avatars} role={role} size={38} />
            </Jump>
          ))}
        </View>
        {r.mvp ? (
          <HoloBox style={{ flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'stretch', borderColor: `${GOLD}66` }}>
            <RobotImg avatars={avatars} role={r.mvp.role} size={42} active />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T style={{ color: GOLD, fontSize: 11 }}>Quien más trabajó</T>
              <T style={{ color: HOLO.text, fontWeight: '800' }} numberOfLines={1}>
                {r.mvp.role}
              </T>
              <T style={{ color: HOLO.muted, fontSize: 11 }}>
                {r.mvp.count} {r.mvp.unit === 'pasos' ? plural(r.mvp.count, 'paso', 'pasos') : plural(r.mvp.count, 'tarea', 'tareas')}
              </T>
            </View>
          </HoloBox>
        ) : null}
      </View>

      <View style={{ flex: 1, minWidth: 0, gap: 10 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Tile icon="checkbox" label="Tareas hechas" value={r.done} suffix={` de ${r.total}`}>
            {[r.skipped && `${r.skipped} ${plural(r.skipped, 'salteada', 'salteadas')}`, r.blocked && `${r.blocked} ${plural(r.blocked, 'trabada', 'trabadas')}`].filter(Boolean).join(' · ') || 'Ninguna quedó afuera'}
          </Tile>
          <Tile icon="time" label="Tiempo" text={r.durationMs !== null ? duration(r.durationMs) : '—'}>
            Del primer al último paso
          </Tile>
          <Tile icon="hardware-chip" label="Consumo" text={r.tokens !== null ? `${compact(r.tokens)} tokens` : '—'}>
            {r.calls !== null ? `${r.calls} llamadas a la IA` : 'Leyendo el consumo…'}
          </Tile>
          <Tile icon="refresh" label="Correcciones" value={r.returns}>
            {r.returns === 0 ? 'Ninguna tarea volvió' : 'Veces que una tarea volvió para corregir'}
          </Tile>
          <Tile icon="shield-checkmark" label="Verificaciones" value={r.checks.ok} suffix={r.checks.fail ? ` · ${r.checks.fail} fallaron` : ' pasaron'}>
            {r.failed ? `${r.failed} pasos con error` : 'Ningún paso con error'}
          </Tile>
        </View>
        {/* Las cartas que ganó cada uno, que entran de a una */}
        <Logros logros={snap.achievements} avatars={avatars} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {onReport ? <Btn icon="document-text" label="Leer el informe final" gold onPress={onReport} /> : null}
          {onNew ? <Btn icon="add" label="Nueva sesión" onPress={onNew} /> : null}
          {onSession ? <Btn icon="open-outline" label="Ir a la sesión" onPress={onSession} /> : null}
          <Btn label="Seguir mirando" onPress={onClose} plain />
        </View>
      </View>
    </View>
  );
}

function Tile({ icon, label, value, text, suffix = '', children }: { icon: keyof typeof Ionicons.glyphMap; label: string; value?: number; text?: string; suffix?: string; children: ReactNode }) {
  const shown = useCountUp(value ?? 0);
  return (
    <HoloBox style={{ flexGrow: 1, flexBasis: 150, gap: 2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
        <Ionicons name={icon} size={12} color={HOLO.muted} />
        <T style={{ color: HOLO.muted, fontSize: 11 }}>{label}</T>
      </View>
      <HoloText style={{ fontSize: 19, fontWeight: '800' }}>
        {value !== undefined ? shown : text}
        {suffix ? <T style={{ color: HOLO.muted, fontSize: 11, fontWeight: '400' }}>{suffix}</T> : null}
      </HoloText>
      <T style={{ color: HOLO.muted, fontSize: 11 }}>{children}</T>
    </HoloBox>
  );
}

function Btn({ icon, label, onPress, gold, plain }: { icon?: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; gold?: boolean; plain?: boolean }) {
  const color = gold ? '#ffe9a8' : HOLO.text;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: gold ? GOLD : HOLO.line,
        backgroundColor: pressed ? 'rgba(110,160,255,0.28)' : plain ? 'transparent' : gold ? 'rgba(246,201,69,0.16)' : 'rgba(110,160,255,0.16)',
        paddingHorizontal: 14,
        paddingVertical: 8,
      })}>
      {icon ? <Ionicons name={icon} size={15} color={color} /> : null}
      <T style={{ color, fontWeight: '800', fontSize: 13 }}>{label}</T>
    </Pressable>
  );
}

/** Una estrella que entra girando, de a una. */
function StarIn({ index, on, size }: { index: number; on: boolean; size: number }) {
  const still = useReducedMotion();
  const s = useSharedValue(still ? 1 : 0);
  useEffect(() => {
    if (!still) s.set(withDelay(250 + index * 220, withTiming(1, { duration: 500, easing: Easing.out(Easing.back(2.2)) })));
  }, [s, index, still]);
  const anim = useAnimatedStyle(() => ({ opacity: Math.min(1, s.value * 1.5), transform: [{ scale: s.value }, { rotate: `${(1 - s.value) * -40}deg` }] }));
  return (
    <Animated.View style={[anim, on ? { shadowColor: GOLD, shadowOpacity: 0.8, shadowRadius: 10, shadowOffset: { width: 0, height: 0 } } : null]}>
      <Ionicons name={on ? 'star' : 'star-outline'} size={size} color={on ? GOLD : 'rgba(178,192,226,0.25)'} />
    </Animated.View>
  );
}

/** El equipo festejando: cada robot salta, un poco después del anterior. */
function Jump({ delay, children }: { delay: number; children: ReactNode }) {
  const still = useReducedMotion();
  const y = useSharedValue(0);
  useEffect(() => {
    if (!still) y.set(withDelay(delay, withRepeat(withSequence(withTiming(-8, { duration: 440, easing: Easing.out(Easing.quad) }), withTiming(0, { duration: 660, easing: Easing.in(Easing.quad) })), -1)));
  }, [y, delay, still]);
  const anim = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return <Animated.View style={anim}>{children}</Animated.View>;
}

/** Un número que sube desde cero (como el puntaje al final de un nivel); sin animación si se pidió menos movimiento. */
function useCountUp(target: number, ms = 900) {
  const still = useReducedMotion();
  const [shown, setShown] = useState(0);
  useEffect(() => {
    let raf = 0;
    const start = Date.now();
    const frame = () => {
      const k = still ? 1 : Math.min(1, (Date.now() - start) / ms);
      setShown(Math.round(target * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [target, ms, still]);
  return shown;
}
