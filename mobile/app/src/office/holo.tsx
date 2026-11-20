import { useEffect, type ReactNode } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { T } from '@/components/ui';
import type { Avatars } from './types';

/**
 * El estilo de holograma de la Oficina (el mismo del panel, en `panel/src/components/office/holo.tsx`): paneles
 * claros (vidrio blanco, letras oscuras) con el azul de la oficina como acento; `cyan` es ese azul (antes era cian). Lo usan todas las ventanas que se abren encima del juego.
 */
export const HOLO = {
  line: 'rgba(47,111,237,0.42)',
  soft: 'rgba(47,111,237,0.18)',
  tint: 'rgba(47,111,237,0.05)',
  text: '#1c2540',
  muted: 'rgba(72,88,120,0.92)',
  glass: 'rgba(246,250,255,0.9)',
  /** Fondo de las pastillas y los paneles que flotan sobre la escena (la consola, los avisos): claro, como `glass`, para que las letras oscuras se lean. */
  chip: 'rgba(246,250,255,0.95)',
  panel: 'rgba(246,250,255,0.9)',
  cyan: '#2f6fed',
} as const;

/** Colores de cada columna del pizarrón (los mismos del juego). */
export const COLUMN_COLOR = { pending: '#b7791f', running: '#1d74d6', done: '#1f9d57', blocked: '#d64545' } as const;
export const TONE_COLOR: Record<string, string> = { ok: '#16a34a', bad: '#d64545', warn: '#b7791f', info: HOLO.muted };

/** Las ventanas tienen que poder abrirse con el celular de costado (en iOS, un Modal sin esto gira la pantalla). */
export const ORIENTATIONS = ['landscape', 'landscape-left', 'landscape-right', 'portrait'] as const;

/**
 * Ventana holográfica encima del juego: entra con un leve zoom, ocupa casi toda la pantalla (apaisada) y se cierra con
 * la ✕, tocando afuera o con «atrás» de Android.
 */
export function HoloModal({
  visible,
  onClose,
  title,
  subtitle,
  icon,
  right,
  children,
  scroll = true,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  right?: ReactNode;
  children: ReactNode;
  /** `false` si el contenido ya se desplaza solo (las columnas del pizarrón). */
  scroll?: boolean;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} supportedOrientations={[...ORIENTATIONS]} statusBarTranslucent>
      <Pressable
        onPress={onClose}
        accessibilityLabel="Cerrar"
        style={[styles.backdrop, { paddingLeft: Math.max(insets.left, 16), paddingRight: Math.max(insets.right, 16), paddingTop: Math.max(insets.top, 10), paddingBottom: Math.max(insets.bottom, 10) }]}>
        <Pop>
          {/* Lo de adentro no cierra */}
          <Pressable onPress={() => {}} style={styles.panel}>
            <LinearGradient colors={['rgba(47,111,237,0.10)', 'rgba(47,111,237,0)']} style={StyleSheet.absoluteFill} pointerEvents="none" />
            <Sweep />
            <View style={styles.header}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  {icon ? <Ionicons name={icon} size={16} color={HOLO.text} /> : null}
                  <HoloText style={styles.title} numberOfLines={1}>
                    {title}
                  </HoloText>
                </View>
                {subtitle ? (
                  <T style={{ color: HOLO.muted, fontSize: 12 }} numberOfLines={1}>
                    {subtitle}
                  </T>
                ) : null}
              </View>
              {right}
              <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Cerrar" style={styles.close}>
                <Ionicons name="close" size={18} color={HOLO.text} />
              </Pressable>
            </View>
            {scroll ? (
              <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, gap: 14 }} indicatorStyle="white">
                {children}
              </ScrollView>
            ) : (
              <View style={{ flex: 1 }}>{children}</View>
            )}
          </Pressable>
        </Pop>
      </Pressable>
    </Modal>
  );
}

/** Texto con brillo cian (los títulos del holograma). */
export function HoloText({ children, style, numberOfLines }: { children: ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number }) {
  return (
    <T style={[{ color: HOLO.text, textShadowColor: 'rgba(47,111,237,0.7)', textShadowRadius: 8 }, style]} numberOfLines={numberOfLines}>
      {children}
    </T>
  );
}

/** Caja del holograma (una tarjeta o una sección). */
export function HoloBox({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.box, style]}>{children}</View>;
}

/** Título chico en mayúsculas de una sección. */
export function HoloLabel({ children }: { children: ReactNode }) {
  return <T style={{ color: HOLO.muted, fontSize: 11, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase' }}>{children}</T>;
}

/** El robot de un rol (o el tuyo, con `role="vos"`), como lo dibuja la escena; si todavía no llegó, un punto. */
export function RobotImg({ avatars, role, size, active = false }: { avatars: Avatars; role: string; size: number; active?: boolean }) {
  const uri = avatars[role];
  const pulse = useSharedValue(1);
  useEffect(() => {
    pulse.set(active ? withRepeat(withSequence(withTiming(0.45, { duration: 700 }), withTiming(1, { duration: 700 })), -1) : withTiming(1));
  }, [active, pulse]);
  const anim = useAnimatedStyle(() => ({ opacity: pulse.value }));
  // La imagen es de 96 × 112: se encaja en el cuadrado sin deformarla
  return (
    <Animated.View style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'flex-end' }, anim]} accessibilityLabel={role === 'vos' ? 'Vos' : `Robot de ${role}`}>
      {uri ? (
        <Image source={{ uri }} style={{ width: (size * 96) / 112, height: size }} resizeMode="contain" />
      ) : (
        <View style={{ width: size * 0.5, height: size * 0.5, borderRadius: size, backgroundColor: HOLO.soft, marginBottom: size * 0.2 }} />
      )}
    </Animated.View>
  );
}

/** Entrada de la ventana: un leve zoom con desvanecido. */
function Pop({ children }: { children: ReactNode }) {
  const s = useSharedValue(0);
  useEffect(() => {
    s.set(withTiming(1, { duration: 260, easing: Easing.out(Easing.cubic) }));
  }, [s]);
  const anim = useAnimatedStyle(() => ({ opacity: s.value, transform: [{ scale: 0.96 + s.value * 0.04 }] }));
  return <Animated.View style={[{ flex: 1, width: '100%', maxWidth: 1100 }, anim]}>{children}</Animated.View>;
}

/** La línea de luz que recorre el holograma de arriba a abajo. */
function Sweep() {
  const y = useSharedValue(0);
  useEffect(() => {
    y.set(withRepeat(withTiming(1, { duration: 4200, easing: Easing.linear }), -1));
  }, [y]);
  const anim = useAnimatedStyle(() => ({ top: `${y.value * 100}%` }));
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0, height: 2, backgroundColor: 'rgba(47,111,237,0.10)' }, anim]} />;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(30,50,100,0.55)', alignItems: 'center', justifyContent: 'center' },
  panel: {
    flex: 1,
    overflow: 'hidden',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: HOLO.line,
    backgroundColor: HOLO.glass,
    shadowColor: HOLO.cyan,
    shadowOpacity: 0.45,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 0 },
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: HOLO.soft },
  title: { fontSize: 16, fontWeight: '800', letterSpacing: 0.4 },
  close: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: HOLO.soft },
  box: { borderRadius: 10, borderWidth: 1, borderColor: HOLO.soft, backgroundColor: HOLO.tint, padding: 12, gap: 6 },
});
