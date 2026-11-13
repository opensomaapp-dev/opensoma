import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { C, G, Radius, Space } from '@/constants/theme';
import { Badge, Btn, Field, Row, T, Touch, tap } from '@/components/ui';
import { useSession } from '@/lib/session';

type StudioProject = { id: string; nombre: string; ruta: string; abierto: boolean; equipo: boolean };

/**
 * Hoja para elegir qué proyecto mirar: los recientes de opensoma. "El abierto en opensoma" sigue al que tengas abierto en
 * la PC; uno elegido se ve aunque en la PC estés en otro (opensoma lo atiende en segundo plano).
 */
export function ProjectPicker({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { api, project, setProject } = useSession();
  const [items, setItems] = useState<StudioProject[] | null>(null);
  const [folder, setFolder] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Proyecto nuevo: el celular manda solo el nombre; opensoma lo crea en su carpeta de proyectos
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    api<{ items: StudioProject[]; carpeta?: string | null }>('GET', '/api/mobile/projects')
      .then((r) => alive && (setItems(r.items), setFolder(r.carpeta ?? null), setError(null)))
      .catch((err) => alive && setError(err instanceof Error ? err.message : String(err)));
    return () => {
      alive = false;
    };
  }, [visible, api]);

  async function pick(p: StudioProject | null) {
    tap('success');
    await setProject(p ? { id: p.id, nombre: p.nombre } : null);
    onClose();
  }

  async function create() {
    setBusy(true);
    setCreateError(null);
    try {
      const r = await api<{ proyecto: StudioProject }>('POST', '/api/mobile/projects', { nombre: name.trim() });
      tap('success');
      await setProject({ id: r.proyecto.id, nombre: r.proyecto.nombre });
      setCreating(false);
      setName('');
      onClose();
      // Recién creado no tiene equipo: el paso siguiente es armarlo
      router.push('/architect');
    } catch (err) {
      tap('warning');
      setCreateError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const open = items?.find((p) => p.abierto);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="Cerrar" />
      <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, Space.lg) }]}>
        <LinearGradient colors={['#161827', '#0c0e16']} style={StyleSheet.absoluteFill} />
        <View style={styles.handle} />
        <T kind="kicker">Proyectos de tu PC</T>
        <T kind="title" style={{ marginBottom: Space.sm }}>
          ¿Qué querés ver?
        </T>
        {error ? <T style={{ color: C.danger }}>{error}</T> : null}
        {!items && !error ? <ActivityIndicator color={C.brand} style={{ marginVertical: Space.xl }} /> : null}
        <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ gap: Space.sm }}>
          {items ? (
            <Option
              icon="desktop"
              title="El que esté abierto en opensoma"
              subtitle={open ? `Ahora: ${open.nombre}` : 'opensoma no tiene un proyecto abierto'}
              selected={!project}
              onPress={() => pick(null)}
            />
          ) : null}
          {items?.map((p) => (
            <Option
              key={p.id}
              icon="folder"
              title={p.nombre}
              subtitle={p.ruta}
              badge={p.abierto ? 'Abierto en opensoma' : !p.equipo ? 'Sin equipo' : undefined}
              selected={project?.id === p.id}
              onPress={() => pick(p)}
            />
          ))}
        </ScrollView>
        {items ? (
          creating ? (
            <View style={styles.create}>
              <T kind="h2">Nuevo proyecto</T>
              <Field value={name} onChangeText={setName} placeholder="Ej.: Panadería La Espiga" icon="folder-open" autoFocus />
              <T kind="faint">Se crea en {folder ?? 'la carpeta de proyectos de opensoma'}{name.trim() ? `\\${name.trim()}` : ''}</T>
              {createError ? <T style={{ color: C.danger }}>{createError}</T> : null}
              <Row style={{ flexWrap: 'nowrap' }}>
                <Btn title="Cancelar" variant="ghost" onPress={() => (setCreating(false), setCreateError(null))} style={{ flex: 1 }} />
                <Btn title="Crear" icon="sparkles" busy={busy} disabled={name.trim().length < 2} onPress={create} style={{ flex: 1 }} />
              </Row>
            </View>
          ) : (
            <Touch onPress={() => setCreating(true)} accessibilityLabel="Nuevo proyecto">
              <View style={styles.newBtn}>
                <Ionicons name="add-circle" size={20} color="#b9b0ff" />
                <T style={{ fontWeight: '700', color: '#c9c2ff' }}>Nuevo proyecto</T>
              </View>
            </Touch>
          )
        ) : null}
        <T kind="faint" style={{ textAlign: 'center', marginTop: Space.sm }}>
          Ver otro proyecto no cambia lo que tenés abierto en la PC.
        </T>
      </View>
    </Modal>
  );
}

function Option({ icon, title, subtitle, badge, selected, onPress }: { icon: 'desktop' | 'folder'; title: string; subtitle: string; badge?: string; selected: boolean; onPress: () => void }) {
  return (
    <Touch onPress={onPress} accessibilityLabel={title}>
      <View style={[styles.option, selected && { borderColor: 'rgba(124,108,255,0.6)', backgroundColor: 'rgba(124,108,255,0.12)' }]}>
        <LinearGradient colors={icon === 'desktop' ? G.aurora : ['#3a3f55', '#22263a']} style={styles.icon}>
          <Ionicons name={icon} size={18} color="#fff" />
        </LinearGradient>
        <View style={{ flex: 1, gap: 2 }}>
          <Row style={{ flexWrap: 'nowrap' }}>
            <T style={{ fontWeight: '700', flexShrink: 1 }} numberOfLines={1}>
              {title}
            </T>
            {badge ? <Badge label={badge} tone={badge.startsWith('Abierto') ? 'ok' : 'neutral'} /> : null}
          </Row>
          <T kind="faint" numberOfLines={1}>
            {subtitle}
          </T>
        </View>
        {selected ? <Ionicons name="checkmark-circle" size={22} color="#b9b0ff" /> : null}
      </View>
    </Touch>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: { borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl, padding: Space.lg, gap: Space.xs, overflow: 'hidden', borderWidth: 1, borderColor: C.glassBorderStrong },
  handle: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: C.glassBorderStrong, marginBottom: Space.md },
  option: { flexDirection: 'row', alignItems: 'center', gap: Space.md, padding: Space.md, borderRadius: Radius.md, borderWidth: 1, borderColor: C.glassBorder, backgroundColor: C.glass },
  icon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  newBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Space.sm, padding: Space.md, marginTop: Space.sm, borderRadius: Radius.md, borderWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(124,108,255,0.55)', backgroundColor: 'rgba(124,108,255,0.08)' },
  create: { gap: Space.sm, padding: Space.md, marginTop: Space.sm, borderRadius: Radius.md, borderWidth: 1, borderColor: 'rgba(124,108,255,0.45)', backgroundColor: 'rgba(124,108,255,0.08)' },
});
