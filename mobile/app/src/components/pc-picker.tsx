import { useEffect, useMemo, useState } from 'react';
import { safetyCode } from '@/lib/e2e';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { C, G, Radius, Space } from '@/constants/theme';
import { Badge, Row, T, Touch, tap } from '@/components/ui';
import { pcStatus, request, teamTitle } from '@/lib/api';
import type { ProjectOverview } from '@/lib/dashboard';
import type { Link } from '@/lib/link';
import { useSession } from '@/lib/session';
import { hueRgb, officeHues } from '@/lib/office-colors';

type Status = { enLinea: boolean; pc: string | null; proyecto: string | null; equipo?: string | null } | 'error';

/**
 * El estado de una PC con **su equipo**, de donde lo saca Pisos: el equipo por defecto de su proyecto abierto, del
 * resumen de sus proyectos (`/api/mobile/summary`, `defaultTeam`). El que la PC le anuncia al puente (`equipo`) queda
 * de respaldo: un opensoma o un puente anteriores no lo mandan, y entonces la ficha mostraba solo el nombre de la PC.
 */
async function pcState(l: Link): Promise<Exclude<Status, 'error'>> {
  const s = await pcStatus(l);
  if (!s.enLinea) return s;
  try {
    const sum = await request<{ items?: ProjectOverview[] }>(l, 'GET', '/api/mobile/summary');
    const items = sum.items ?? [];
    const open = items.find((p) => p.name === s.proyecto) ?? items[0] ?? null;
    const team = open?.defaultTeam ?? items.find((p) => p.defaultTeam)?.defaultTeam ?? null;
    return { ...s, equipo: team ?? s.equipo ?? null };
  } catch {
    return s;
  }
}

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
      pcState(l)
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

/**
 * Las PCs vinculadas, **todas a la vista** en el encabezado: una ficha por PC (su nombre, si opensoma está abierto y
 * su proyecto), de a dos por fila, y se cambia con **un toque**, sin abrir ninguna hoja. La última ficha abre la hoja
 * de PCs, para vincular otra o desvincular. Nada se desliza para el costado: con una fila que se deslizaba, la
 * tercera PC y el botón de vincular quedaban fuera de la pantalla. (Antes había un botón chico «PCs» que abría la
 * hoja: eran dos pasos y no se veía qué PCs había.)
 */
export function PcSwitcher({ onManage }: { onManage: () => void }) {
  const { link, links, switchPc } = useSession();
  const [status, setStatus] = useState<Record<string, Status>>({});
  const { width } = useWindowDimensions();

  // El estado de cada PC, al entrar y cada 30 s
  useEffect(() => {
    let alive = true;
    const load = () => {
      for (const l of links) {
        pcState(l)
          .then((s) => alive && setStatus((x) => ({ ...x, [l.pc]: s })))
          .catch(() => alive && setStatus((x) => ({ ...x, [l.pc]: 'error' })));
      }
    };
    load();
    const timer = setInterval(load, 30_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [links]);

  // El color de cada oficina, el mismo que en Pisos: sale del nombre de cada PC que tiene el mismo proyecto que la que
  // estás viendo (con una sola, no hay nada que distinguir)
  const hues = useMemo(() => {
    const cur = status[link?.pc ?? ''];
    const project = cur && cur !== 'error' ? cur.proyecto : null;
    const names = links.flatMap((l) => {
      const s = status[l.pc];
      return s && s !== 'error' && s.pc && project && s.proyecto === project ? [s.pc] : [];
    });
    return names.length >= 2 ? officeHues(names) : new Map<string, number>();
  }, [links, status, link?.pc]);

  // De a dos por fila. La ficha de vincular completa la fila si queda un lugar; si no, va abajo, a lo ancho y más baja
  const full = width - Space.lg * 2;
  const half = (full - Space.sm) / 2;
  const addWide = links.length % 2 === 0;

  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm }}>
      {links.map((l) => {
        const s = status[l.pc];
        const ok = s && s !== 'error' ? s : null;
        const nombre = ok?.pc ?? l.pcNombre ?? 'PC';
        const selected = l.pc === link?.pc;
        const online = !!ok?.enLinea;
        const sub = s === undefined ? 'Conectando…' : s === 'error' ? 'Sin respuesta' : !online ? 'opensoma cerrado' : (ok?.proyecto ?? l.proyecto ?? 'Sin proyecto abierto');
        // Como en Pisos: por lo que hace (su equipo) y, debajo, el nombre de la PC; así dos PCs con el mismo equipo se distinguen
        const team = ok?.equipo ? teamTitle(ok.equipo) : null;
        const hue = ok?.pc ? (hues.get(ok.pc) ?? null) : null;
        return (
          <Touch
            key={l.pc}
            onPress={() => {
              if (selected) return;
              tap('success');
              switchPc(l.pc);
            }}
            haptic={false}
            accessibilityLabel={`${selected ? 'Estás viendo' : 'Ver'} ${team ? `${team}, ` : ''}${nombre}, ${sub}`}>
            <View style={[styles.pc, { width: half }, selected && styles.pcOn]}>
              <LinearGradient colors={selected ? G.aurora : ['#3a3f55', '#22263a']} style={styles.pcIcon}>
                <Ionicons name="desktop" size={16} color="#fff" />
                <View style={[styles.pcDot, { backgroundColor: s === undefined ? C.faint : online ? C.ok : C.danger }]} />
              </LinearGradient>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Row style={{ flexWrap: 'nowrap', gap: 6 }}>
                  {hue !== null ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: `rgb(${hueRgb(hue)})` }} /> : null}
                  <T style={{ flexShrink: 1, fontWeight: '800', fontSize: 14, color: selected ? C.ink : C.muted }} numberOfLines={1}>
                    {team ? `Equipo ${team}` : nombre}
                  </T>
                </Row>
                {team ? (
                  <T numberOfLines={1} style={{ fontSize: 12, color: selected ? C.ink : C.muted }}>
                    {nombre}
                  </T>
                ) : null}
                <T kind="faint" numberOfLines={1} style={{ fontSize: 12 }}>
                  {sub}
                </T>
              </View>
            </View>
          </Touch>
        );
      })}
      <Touch onPress={onManage} accessibilityLabel="Vincular otra PC o desvincular">
        <View style={[styles.pcAdd, { width: addWide ? full : half, height: addWide ? 42 : 54 }]}>
          <Ionicons name="add-circle" size={18} color="#b9b0ff" />
          <T style={{ fontWeight: '700', fontSize: 13, color: '#c9c2ff' }} numberOfLines={1}>
            Vincular otra PC
          </T>
        </View>
      </Touch>
    </View>
  );
}

const styles = StyleSheet.create({
  pc: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 54, paddingVertical: 8, paddingHorizontal: 10, borderRadius: Radius.md, borderWidth: 1, borderColor: C.glassBorder, backgroundColor: C.glass },
  pcOn: { borderColor: 'rgba(124,108,255,0.7)', backgroundColor: 'rgba(124,108,255,0.16)' },
  pcIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  pcDot: { position: 'absolute', right: -3, bottom: -3, width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: C.bgSoft },
  pcAdd: { flexDirection: 'row', gap: 6, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(124,108,255,0.55)', backgroundColor: 'rgba(124,108,255,0.08)' },
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: { borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl, padding: Space.lg, gap: Space.xs, overflow: 'hidden', borderWidth: 1, borderColor: C.glassBorderStrong },
  handle: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: C.glassBorderStrong, marginBottom: Space.md },
  option: { flexDirection: 'row', alignItems: 'center', gap: Space.md, padding: Space.md, borderRadius: Radius.md, borderWidth: 1, borderColor: C.glassBorder, backgroundColor: C.glass },
  icon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  newBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Space.sm, padding: Space.md, marginTop: Space.sm, borderRadius: Radius.md, borderWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(124,108,255,0.55)', backgroundColor: 'rgba(124,108,255,0.08)' },
});
