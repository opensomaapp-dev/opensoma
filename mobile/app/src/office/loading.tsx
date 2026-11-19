import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';
import { T } from '@/components/ui';
import { HOLO } from './holo';

/** Lo que va diciendo la pantalla de carga, como en un juego (los mismos que en el panel). */
const TIPS = ['Prendiendo las luces…', 'Subiendo las persianas…', 'Haciendo el café…', 'Ordenando el archivador…', 'Acomodando el pizarrón…', 'Regando las plantas…'];
/** La ropa de cada uno (el equipo todavía no se cargó: el dibujo de las personas está en la escena). */
const PEOPLE = [
  { top: '#2f6fed', skin: '#eebd98', hair: '#1d1b22' },
  { top: '#e0563f', skin: '#d9a37c', hair: '#6b4226' },
  { top: '#2fa36b', skin: '#f6d3b8', hair: '#a8703a' },
  { top: '#8a5cf0', skin: '#b9825a', hair: '#1d1b22' },
  { top: '#f2b233', skin: '#8f5d3d', hair: '#3b2a20' },
];

/**
 * La pantalla de carga de la Oficina, de día (la del panel es `Loading.tsx`): unas personas sobre un piso claro, una
 * barra que avanza y un mensaje que cambia. Las personas del arte se dibujan en la escena (el WebView), que todavía no
 * está: acá van como figuritas simples (cabeza, pelo y cuerpo) de colores. `waiting`: la sesión todavía no escribió su estado.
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
    <View accessibilityRole="progressbar" accessibilityLabel={waiting ? 'Arrancando la sesión' : label} style={[StyleSheet.absoluteFill, styles.root, glass && { backgroundColor: 'rgba(236,242,251,0.78)' }]}>
      <T style={styles.brand}>OPENSOMA</T>
      <T style={styles.title}>OFICINA</T>
      <View style={styles.people}>
        <View style={styles.floor} />
        {PEOPLE.map((p, i) => {
          // Cada uno se mece con su desfase, como caminando en el lugar
          const phase = i / PEOPLE.length;
          const steps = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1];
          const y = t.interpolate({ inputRange: steps, outputRange: steps.map((k) => -4 * Math.sin(Math.PI * 2 * (k + phase)) ** 2) });
          return (
            <Animated.View key={i} style={[styles.person, { transform: [{ translateY: y }] }]}>
              <View style={[styles.hair, { backgroundColor: p.hair }]} />
              <View style={[styles.head, { backgroundColor: p.skin }]} />
              <View style={[styles.body, { backgroundColor: p.top }]} />
              <View style={styles.legs} />
            </Animated.View>
          );
        })}
      </View>
      <View style={styles.bar}>
        <Animated.View style={[styles.fill, { transform: [{ translateX: t.interpolate({ inputRange: [0, 1], outputRange: [-110, 260] }) }] }]} />
      </View>
      <T style={styles.label}>{waiting ? 'Arrancando la sesión' : label}…</T>
      <T style={styles.tip}>{tips[tip % tips.length]}</T>
      {waiting ? <T style={[styles.tip, { maxWidth: 360, textAlign: 'center' }]}>opensoma está preparando la sesión; la oficina aparece sola apenas el equipo empieza.</T> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: '#eef3fa', alignItems: 'center', justifyContent: 'center', gap: 14 },
  brand: { color: HOLO.muted, fontSize: 11, fontWeight: '700', letterSpacing: 5 },
  title: { color: '#1c2540', fontSize: 28, fontWeight: '700', letterSpacing: 5, marginTop: -8 },
  people: { flexDirection: 'row', alignItems: 'flex-end', gap: 14, paddingHorizontal: 22, paddingBottom: 10 },
  floor: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 22, borderRadius: 60, backgroundColor: '#e3e9f2', borderBottomWidth: 2, borderBottomColor: '#ccd5e2' },
  person: { alignItems: 'center', width: 24 },
  hair: { width: 18, height: 10, borderTopLeftRadius: 9, borderTopRightRadius: 9, marginBottom: -6, zIndex: 1 },
  head: { width: 16, height: 16, borderRadius: 8 },
  body: { width: 22, height: 22, borderTopLeftRadius: 9, borderTopRightRadius: 9, marginTop: 2 },
  legs: { width: 14, height: 12, backgroundColor: '#3a4150', borderBottomLeftRadius: 3, borderBottomRightRadius: 3 },
  bar: { width: 240, height: 8, borderRadius: 8, backgroundColor: '#d6e0ee', overflow: 'hidden' },
  fill: { position: 'absolute', top: 0, bottom: 0, width: 96, borderRadius: 8, backgroundColor: '#2f6fed' },
  label: { color: '#1c2540', fontSize: 14, fontWeight: '600' },
  tip: { color: HOLO.muted, fontSize: 12 },
});
