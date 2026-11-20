import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Badge, Row, T, tap } from '@/components/ui';
import { useBuilding } from '@/lib/use-building';
import { useSession } from '@/lib/session';
import { DOM_WEBVIEW } from '@/office/available';
import Edificio from '@/office/building';
import { HOLO } from '@/office/holo';
import { Cargando } from '@/office/loading';

/**
 * El edificio del juego a pantalla completa, con el celular de costado (como la Oficina): cada PC que tiene el
 * proyecto es una oficina, con su equipo adentro, y en la vereda de la planta baja están los frentes del tablero.
 * Se mueve con un dedo y se acerca con dos. **Tocar una oficina entra a esa oficina** (si es de otra PC, pasa a
 * mirarla primero); tocar un frente muestra qué es, abajo.
 *
 * Antes el edificio iba en un recuadro dentro de Pisos: quedaba chico y, adentro de una pantalla que se desplaza,
 * arrastrarlo movía la pantalla y no el edificio.
 */
export default function Building() {
  const insets = useSafeAreaInsets();
  const { link, switchPc } = useSession();
  const { floors, dressed, inBuilding, offices, fronts, handovers } = useBuilding();
  const [ready, setReady] = useState(false);
  const [front, setFront] = useState<string | null>(null);
  const picked = front ? (fronts.find((f) => f.id === front) ?? null) : null;
  const left = Math.max(insets.left, 8);
  const top = Math.max(insets.top, 6);

  return (
    <View style={{ flex: 1, backgroundColor: '#dcebfa' }}>
      {offices.length ? (
        <Edificio
          looks={dressed.data?.roles ?? null}
          offices={offices}
          fronts={fronts}
          handovers={handovers}
          onOpen={async (i) => {
            const l = inBuilding[i];
            if (!l) return;
            // La oficina de otra PC: primero se pasa a mirar esa PC, y se entra
            if (l.pc !== link?.pc) await switchPc(l.pc);
            router.push('/office');
          }}
          onFront={async (i) => setFront(fronts[i]?.id ?? null)}
          onReady={async () => setReady(true)}
          dom={{ ...DOM_WEBVIEW, scrollEnabled: false, bounces: false, overScrollMode: 'never', style: { flex: 1, backgroundColor: '#dcebfa' }, containerStyle: { flex: 1 } }}
        />
      ) : null}

      {!ready ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {!floors.loading && !offices.length ? (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: '#eef3fb' }}>
              <T style={{ color: HOLO.text, fontWeight: '700', textAlign: 'center' }}>{floors.error ?? 'Ninguna de tus PCs tiene este proyecto abierto.'}</T>
            </View>
          ) : (
            <Cargando label="Abriendo el edificio" />
          )}
        </View>
      ) : null}

      {/* Volver, y qué se puede hacer */}
      <View pointerEvents="box-none" style={{ position: 'absolute', top, left, right: Math.max(insets.right, 8), flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Pressable onPress={() => (tap(), router.back())} hitSlop={8} accessibilityRole="button" accessibilityLabel="Volver" style={styles.chip}>
          <Ionicons name="chevron-back" size={18} color={HOLO.text} />
        </Pressable>
        {ready ? (
          <View style={[styles.chip, { paddingHorizontal: 12, flexShrink: 1 }]}>
            <T style={{ color: HOLO.text, fontSize: 12, fontWeight: '600' }} numberOfLines={1}>
              Tocá una oficina para entrar · un cubo de la vereda para ver ese frente · con dos dedos se acerca
            </T>
          </View>
        ) : null}
      </View>

      {/* El frente que se tocó en la vereda */}
      {picked ? (
        <View style={[styles.front, { left, bottom: Math.max(insets.bottom, 8) }]}>
          <Row style={{ flexWrap: 'nowrap', gap: 8 }}>
            <T style={{ color: HOLO.muted, fontSize: 12 }}>{picked.id}</T>
            <T style={{ flex: 1, color: HOLO.text, fontWeight: '700' }} numberOfLines={2}>
              {picked.title}
            </T>
            <Pressable onPress={() => setFront(null)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Cerrar">
              <Ionicons name="close" size={18} color={HOLO.text} />
            </Pressable>
          </Row>
          <Row style={{ gap: 6, marginTop: 6 }}>
            <Badge
              label={picked.state === 'ready' ? 'Se puede empezar' : picked.state === 'doing' ? 'En curso' : picked.state === 'done' ? 'Terminado' : 'Espera a otro frente'}
              tone={picked.state === 'ready' ? 'brand' : picked.state === 'doing' ? 'warn' : picked.state === 'done' ? 'ok' : 'neutral'}
            />
            {picked.office ? <Badge label={picked.office} icon="desktop-outline" /> : null}
          </Row>
          {picked.state === 'blocked' && picked.waitingFor.length ? <T style={{ color: HOLO.muted, fontSize: 12, marginTop: 6 }}>Espera a {picked.waitingFor.join(', ')}</T> : null}
          <T style={{ color: HOLO.muted, fontSize: 12, marginTop: 6 }}>Las tareas del proyecto se toman y se lanzan desde la PC.</T>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  chip: { height: 34, minWidth: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: HOLO.line, backgroundColor: HOLO.chip },
  front: { position: 'absolute', width: 360, maxWidth: '60%', padding: 12, borderRadius: 12, borderWidth: 1, borderColor: HOLO.line, backgroundColor: HOLO.chip },
});
