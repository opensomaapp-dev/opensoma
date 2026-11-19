import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { T } from '@/components/ui';
import { HOLO } from './holo';

/** Lo que va diciendo la pantalla de carga, como en un juego (los mismos que en el panel). */
const TIPS = [
  'Encendiendo los robots…',
  'Calibrando los hologramas…',
  'Acomodando el pizarrón…',
  'Cargando las baterías…',
  'Despertando al dron…',
  'Limpiando la mesa holográfica…',
];
const CELLS = 14;
const ROBOT_COLORS = ['#6ea0ff', '#f6d365', '#8be0a4', '#c4a7ff', '#ff9a9a'];

/**
 * La pantalla de carga de la Oficina (la del panel es `Loading.tsx`): robots flotando sobre un piso holográfico,
 * una barra de bloques que se va llenando y un mensaje que cambia. Los robots del arte se dibujan en la escena (el
 * WebView), que todavía no está: acá van como íconos de colores. `waiting`: la sesión todavía no escribió su estado.
 * `glass`: va encima del juego (que la escena muestra borroso), con fondo translúcido; `tips`: otros mensajes.
 */
export function Cargando({ label, waiting = false, glass = false, tips = TIPS }: { label: string; waiting?: boolean; glass?: boolean; tips?: string[] }) {
  const [t] = useState(() => new Animated.Value(0));
  const [tip, setTip] = useState(0);
  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (reduce) return;
      loop = Animated.loop(Animated.timing(t, { toValue: 1, duration: 1600, easing: Easing.linear, useNativeDriver: true }));
      loop.start();
    });
    const id = setInterval(() => setTip((x) => (x + 1) % tips.length), 1800);
    return () => {
      loop?.stop();
      clearInterval(id);
    };
  }, [t, tips.length]);

  return (
    <View accessibilityRole="progressbar" accessibilityLabel={waiting ? 'Arrancando la sesión' : label} style={[StyleSheet.absoluteFill, styles.root, glass && { backgroundColor: 'rgba(5,9,15,0.55)' }]}>
      <T style={styles.title}>OFICINA</T>
      <View style={styles.robots}>
        {ROBOT_COLORS.map((c, i) => {
          // Cada robot flota con su desfase
          const phase = i / ROBOT_COLORS.length;
          const steps = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1];
          const y = t.interpolate({ inputRange: steps, outputRange: steps.map((k) => -8 * Math.sin(Math.PI * (k + phase)) ** 2) });
          return (
            <Animated.View key={c} style={{ transform: [{ translateY: y }] }}>
              <Ionicons name="hardware-chip" size={34} color={c} />
            </Animated.View>
          );
        })}
        <View style={styles.floor} />
      </View>
      <View style={styles.bar}>
        {Array.from({ length: CELLS }, (_, i) => {
          const at = i / CELLS;
          const opacity = t.interpolate({ inputRange: [0, at, Math.min(1, at + 0.05), 1], outputRange: [0.15, 0.15, 1, 1] });
          return <Animated.View key={i} style={[styles.cell, { opacity }]} />;
        })}
      </View>
      <T style={styles.label}>{(waiting ? 'Arrancando la sesión' : label).toUpperCase()}_</T>
      <T style={styles.tip}>{tips[tip % tips.length]}</T>
      {waiting ? <T style={[styles.tip, { maxWidth: 360, textAlign: 'center' }]}>opensoma está preparando la sesión; la oficina aparece sola apenas el equipo empieza.</T> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: '#05090f', alignItems: 'center', justifyContent: 'center', gap: 14 },
  title: { color: HOLO.text, fontSize: 26, fontWeight: '800', letterSpacing: 8, fontFamily: 'monospace', textShadowColor: HOLO.cyan, textShadowRadius: 10 },
  robots: { flexDirection: 'row', alignItems: 'flex-end', gap: 16, paddingHorizontal: 18, paddingBottom: 8 },
  floor: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 4, borderRadius: 4, backgroundColor: 'rgba(110,160,255,0.35)' },
  bar: { flexDirection: 'row', gap: 3, padding: 5, borderRadius: 4, borderWidth: 1, borderColor: HOLO.line },
  cell: { width: 10, height: 14, backgroundColor: HOLO.cyan },
  label: { color: HOLO.text, fontSize: 13, fontWeight: '700', letterSpacing: 2, fontFamily: 'monospace' },
  tip: { color: HOLO.muted, fontSize: 12, fontFamily: 'monospace' },
});
