import { useEffect, useState } from 'react';
import { safetyCode } from '@/lib/e2e';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { C, G, Radius, Space } from '@/constants/theme';
import { Badge, Row, T, Touch, tap } from '@/components/ui';
import { pcStatus, teamTitle } from '@/lib/api';
import { useSession } from '@/lib/session';

type Status = { enLinea: boolean; pc: string | null; proyecto: string | null; equipo?: string | null } | 'error';

/**
 * Hoja para elegir qué PC mirar. El celular puede tener varias PCs vinculadas a la vez (cada una con su token): todas
 * le mandan avisos y se pasa de una a otra sin volver a vincular. "Vincular otra PC" abre la pantalla de vincular.
 */
export function PcPicker({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { link, links, switchPc, forget, setAdding } = useSession();
  const [status, setStatus] = useState<Record<string, Status>>({});

  // Estado de cada PC al abrir la hoja (opensoma abierto o no)
  useEffect(() => {
    if (!visible) return;
    let alive = true;
    for (const l of links) {
      pcStatus(l)
        .then((s) => alive && setStatus((x) => ({ ...x, [l.pc]: s })))
        .catch(() => alive && setStatus((x) => ({ ...x, [l.pc]: 'error' })));
    }
    return () => {
      alive = false;
    };
  }, [visible, links]);

  async function pick(pc: string) {
    tap('success');
    await switchPc(pc);
    onClose();
  }

  function unlink(pc: string, nombre: string) {
    Alert.alert(`¿Desvincular ${nombre}?`, 'Este celular deja de ver esa PC y de recibir sus avisos. Las otras PCs siguen vinculadas.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Desvincular', style: 'destructive', onPress: () => forget(pc) },
    ]);
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="Cerrar" />
      <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, Space.lg) }]}>
        <LinearGradient colors={['#161827', '#0c0e16']} style={StyleSheet.absoluteFill} />
        <View style={styles.handle} />
        <T kind="kicker">Tus PCs</T>
        <T kind="title" style={{ marginBottom: Space.sm }}>
          ¿Qué PC querés ver?
        </T>
        <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: Space.sm }}>
          {links.map((l) => {
            const s = status[l.pc];
            const nombre = (s && s !== 'error' ? s.pc : null) ?? l.pcNombre ?? 'PC';
            const equipo = s && s !== 'error' ? (s.equipo ?? null) : null;
            const selected = l.pc === link?.pc;
            return (
              <Touch key={l.pc} onPress={() => pick(l.pc)} accessibilityLabel={`Ver ${equipo ? `equipo ${equipo}, ` : ''}${nombre}`}>
                <View style={[styles.option, selected && { borderColor: 'rgba(124,108,255,0.6)', backgroundColor: 'rgba(124,108,255,0.12)' }]}>
                  <LinearGradient colors={selected ? G.aurora : ['#3a3f55', '#22263a']} style={styles.icon}>
                    <Ionicons name="desktop" size={18} color="#fff" />
                  </LinearGradient>
                  <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
                    <Row style={{ flexWrap: 'nowrap' }}>
                      <T style={{ fontWeight: '700', flexShrink: 1 }} numberOfLines={1}>
                        {equipo ? `Equipo ${teamTitle(equipo)}` : nombre}
                      </T>
                      {s === undefined ? (
                        <ActivityIndicator size="small" color={C.faint} />
                      ) : (
                        <Badge label={s !== 'error' && s.enLinea ? 'Conectada' : s === 'error' ? 'Sin respuesta' : 'opensoma cerrado'} tone={s !== 'error' && s.enLinea ? 'ok' : 'neutral'} />
                      )}
                    </Row>
                    <T kind="faint" numberOfLines={1}>
                      {(s && s !== 'error' ? s.proyecto : null) ?? l.proyecto ?? 'Sin proyecto abierto'}
                    </T>
                    {/* El cifrado de punta a punta de este vínculo: comprobado por QR, o su código para comparar con opensoma */}
                    <T kind="faint" numberOfLines={1}>
                      {l.claves && l.clavePc
                        ? l.comprobado
                          ? 'Cifrado de punta a punta · comprobado'
                          : `Cifrado de punta a punta · código ${safetyCode(l.claves.pub, l.clavePc) ?? '—'}`
                        : 'Sin cifrar todavía (esa PC tiene una versión anterior)'}
                    </T>
                  </View>
                  {selected ? <Ionicons name="checkmark-circle" size={22} color="#b9b0ff" /> : null}
                  <Touch onPress={() => unlink(l.pc, nombre)} accessibilityLabel={`Desvincular ${nombre}`}>
                    <Ionicons name="close-circle-outline" size={22} color={C.faint} />
                  </Touch>
                </View>
              </Touch>
            );
          })}
        </ScrollView>
        <Touch onPress={() => (onClose(), setAdding(true))} accessibilityLabel="Vincular otra PC">
          <View style={styles.newBtn}>
            <Ionicons name="add-circle" size={20} color="#b9b0ff" />
            <T style={{ fontWeight: '700', color: '#c9c2ff' }}>Vincular otra PC</T>
          </View>
        </Touch>
        <T kind="faint" style={{ textAlign: 'center', marginTop: Space.sm }}>
          Te llegan los avisos de todas las PCs vinculadas.
        </T>
      </View>
    </Modal>
  );
}

/** Botón chico al lado del nombre de la PC: abre la hoja de PCs. Con varias, dice cuántas hay. */
export function PcChip({ count, onPress }: { count: number; onPress: () => void }) {
  return (
    <Touch onPress={onPress} accessibilityLabel={count > 1 ? `Cambiar de PC (${count} vinculadas)` : 'Cambiar de PC o vincular otra'}>
      <View style={styles.chip}>
        <Ionicons name="swap-horizontal" size={14} color={C.ink} />
        <T style={{ fontWeight: '700', fontSize: 13 }}>{count > 1 ? `${count} PCs` : 'PCs'}</T>
      </View>
    </Touch>
  );
}

const styles = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: C.glassStrong, borderWidth: 1, borderColor: C.glassBorder },
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: { borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl, padding: Space.lg, gap: Space.xs, overflow: 'hidden', borderWidth: 1, borderColor: C.glassBorderStrong },
  handle: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: C.glassBorderStrong, marginBottom: Space.md },
  option: { flexDirection: 'row', alignItems: 'center', gap: Space.md, padding: Space.md, borderRadius: Radius.md, borderWidth: 1, borderColor: C.glassBorder, backgroundColor: C.glass },
  icon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  newBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Space.sm, padding: Space.md, marginTop: Space.sm, borderRadius: Radius.md, borderWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(124,108,255,0.55)', backgroundColor: 'rgba(124,108,255,0.08)' },
});
