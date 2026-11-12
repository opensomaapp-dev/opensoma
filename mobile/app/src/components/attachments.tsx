import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { C, Radius, Space } from '@/constants/theme';
import { formatBytes, pasteImage, pickDocument, pickFromGallery, takePhoto, type Adjunto, type AttachmentsState } from '@/lib/attachments';
import { T, Touch, hexAlpha, tap } from './ui';

type Api = <T>(metodo: 'GET' | 'POST' | 'DELETE', ruta: string, cuerpo?: unknown) => Promise<T>;

/** Los chats también se abren en la Oficina, que va de costado: en iOS, un Modal sin esto gira la pantalla. */
const ORIENTATIONS: ('portrait' | 'landscape' | 'landscape-left' | 'landscape-right')[] = ['portrait', 'landscape', 'landscape-left', 'landscape-right'];

/** Botón 📎: abre las opciones (galería, cámara, archivo, pegar). */
export function AttachMenu({ state, disabled }: { state: AttachmentsState; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const full = state.count >= 5;
  const pick = (fn: () => Promise<Parameters<AttachmentsState['add']>[0]>) => async () => {
    setOpen(false);
    try {
      await state.add(await fn());
    } catch {
      /* se canceló o no hubo permiso */
    }
  };
  return (
    <>
      <Pressable
        onPress={() => (tap(), setOpen(true))}
        disabled={disabled || full}
        accessibilityRole="button"
        accessibilityLabel="Adjuntar archivos"
        style={{ width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', opacity: disabled || full ? 0.4 : 1 }}>
        <Ionicons name="attach" size={24} color={C.muted} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)} supportedOrientations={ORIENTATIONS}>
        <Pressable onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' }}>
          <Pressable onPress={() => {}} style={{ backgroundColor: C.bgSoft, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: Space.lg, paddingBottom: 36, gap: Space.sm, borderWidth: 1, borderColor: C.glassBorder }}>
            <T style={{ fontWeight: '800', fontSize: 17, marginBottom: 4 }}>Adjuntar</T>
            <Option icon="images" title="Galería" text="Fotos y capturas de pantalla" onPress={pick(pickFromGallery)} />
            <Option icon="camera" title="Cámara" text="Sacar una foto ahora" onPress={pick(takePhoto)} />
            <Option icon="document" title="Archivo" text="PDF, planillas, documentos, ZIP…" onPress={pick(pickDocument)} />
            <Option icon="clipboard" title="Pegar imagen" text="La que copiaste en el celular" onPress={pick(pasteImage)} />
            <T kind="faint" style={{ marginTop: 4 }}>
              Hasta 5 archivos de 20 MB por mensaje. Las fotos se achican antes de enviarse.
            </T>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

function Option({ icon, title, text, onPress }: { icon: 'images' | 'camera' | 'document' | 'clipboard'; title: string; text: string; onPress: () => void }) {
  return (
    <Touch onPress={onPress} accessibilityLabel={title}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Space.md, padding: Space.md, borderRadius: Radius.md, backgroundColor: C.glass, borderWidth: 1, borderColor: C.glassBorder }}>
        <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: hexAlpha(C.cyan, 0.14), alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={icon} size={20} color={C.cyan} />
        </View>
        <View style={{ flex: 1 }}>
          <T style={{ fontWeight: '700' }}>{title}</T>
          <T kind="faint">{text}</T>
        </View>
      </View>
    </Touch>
  );
}

/** Lo adjuntado al mensaje que se está escribiendo: miniaturas o chips, con avance y ✕. */
export function AttachTray({ state }: { state: AttachmentsState }) {
  if (!state.items.length) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 8 }}>
      {state.items.map((p) => (
        <View
          key={p.key}
          style={{
            width: p.image ? 64 : 170,
            height: 64,
            borderRadius: 12,
            overflow: 'hidden',
            backgroundColor: C.glassStrong,
            borderWidth: 1,
            borderColor: p.error ? C.danger : C.glassBorder,
            justifyContent: 'center',
          }}>
          {p.image ? (
            <Image source={{ uri: p.uri }} style={{ width: '100%', height: '100%' }} />
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingRight: 24 }}>
              <Ionicons name="document-text" size={18} color={C.muted} />
              <View style={{ flex: 1 }}>
                <T numberOfLines={1} style={{ fontSize: 12, fontWeight: '600' }}>
                  {p.name}
                </T>
                <T kind="faint" style={{ fontSize: 10 }}>
                  {p.error ? 'falló' : p.size ? formatBytes(p.size) : ''}
                </T>
              </View>
            </View>
          )}
          {!p.done && !p.error ? (
            <>
              <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.25)' }}>
                <ActivityIndicator color="#fff" size="small" />
              </View>
              <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, backgroundColor: 'rgba(0,0,0,0.4)' }}>
                <View style={{ width: `${Math.round(p.progress * 100)}%`, height: 3, backgroundColor: C.cyan }} />
              </View>
            </>
          ) : null}
          {p.error ? (
            <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: hexAlpha(C.danger, 0.85), paddingHorizontal: 4 }}>
              <T numberOfLines={1} style={{ fontSize: 9, color: '#fff' }}>
                {p.error}
              </T>
            </View>
          ) : null}
          <Pressable
            onPress={() => state.remove(p.key)}
            accessibilityLabel={`Quitar ${p.name}`}
            hitSlop={8}
            style={{ position: 'absolute', top: 3, right: 3, width: 20, height: 20, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.65)', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="close" size={13} color="#fff" />
          </Pressable>
        </View>
      ))}
    </ScrollView>
  );
}

// Las imágenes achicadas que ya se pidieron (no se vuelven a pedir al puente)
const previews = new Map<string, string>();

function usePreview(api: Api, id: string, ancho: number, enabled = true) {
  const key = `${id}:${ancho}`;
  const [uri, setUri] = useState<string | null>(previews.get(key) ?? null);
  useEffect(() => {
    if (!enabled || previews.has(key)) return;
    let alive = true;
    api<{ tipo: string; datos: string }>('GET', `/api/attachments/${id}?ancho=${ancho}`)
      .then((r) => {
        const u = `data:${r.tipo};base64,${r.datos}`;
        previews.set(key, u);
        if (alive) setUri(u);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [api, id, ancho, key, enabled]);
  return uri;
}

/** Adjuntos de un mensaje ya enviado: imágenes en miniatura (tocar → grande) y archivos como chip. */
export function MessageAttachments({ api, adjuntos }: { api: Api; adjuntos?: Adjunto[] }) {
  const [big, setBig] = useState<Adjunto | null>(null);
  if (!adjuntos?.length) return null;
  return (
    <View style={{ gap: 6, marginTop: 6 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {adjuntos.map((a) => (a.tipo.startsWith('image/') ? <Thumb key={a.id} api={api} a={a} onPress={() => setBig(a)} /> : <FileChip key={a.id} a={a} />))}
      </View>
      {big ? <Viewer api={api} a={big} onClose={() => setBig(null)} /> : null}
    </View>
  );
}

function Thumb({ api, a, onPress }: { api: Api; a: Adjunto; onPress: () => void }) {
  const uri = usePreview(api, a.id, 320);
  return (
    <Pressable onPress={onPress} accessibilityLabel={`Ver ${a.nombre}`} style={{ width: 120, height: 120, borderRadius: 12, overflow: 'hidden', backgroundColor: C.glassStrong, alignItems: 'center', justifyContent: 'center' }}>
      {uri ? <Image source={{ uri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" /> : <ActivityIndicator color={C.muted} />}
    </Pressable>
  );
}

function FileChip({ a }: { a: Adjunto }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 12, backgroundColor: C.glassStrong, maxWidth: 230 }}>
      <Ionicons name={/pdf/.test(a.tipo) ? 'document-text' : 'document'} size={16} color={C.muted} />
      <View style={{ flexShrink: 1 }}>
        <T numberOfLines={1} style={{ fontSize: 12, fontWeight: '600' }}>
          {a.nombre}
        </T>
        <T kind="faint" style={{ fontSize: 10 }}>
          {formatBytes(a.bytes)} · en la PC
        </T>
      </View>
    </View>
  );
}

function Viewer({ api, a, onClose }: { api: Api; a: Adjunto; onClose: () => void }) {
  const uri = usePreview(api, a.id, 1280);
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} supportedOrientations={ORIENTATIONS}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', alignItems: 'center', justifyContent: 'center', padding: 12 }}>
        {uri ? <Image source={{ uri }} style={{ width: '100%', height: '80%' }} resizeMode="contain" /> : <ActivityIndicator color="#fff" />}
        <T style={{ color: '#fff', marginTop: 12 }}>{a.nombre}</T>
        <T kind="faint">Tocá para cerrar</T>
      </Pressable>
    </Modal>
  );
}
