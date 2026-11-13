import { useCallback, useRef, useState } from 'react';
import { Alert, Platform } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

/**
 * Adjuntos de los chats desde el celular: galería, cámara, archivo o pegar una imagen. Las fotos se achican antes de
 * subirlas (hasta 2048 px, JPEG) para que viajen rápido por datos. Cada archivo se sube en partes a opensoma
 * (/api/attachments a través del puente, que no deja pasar mensajes de más de ~1 MB) apenas se agrega.
 */

export const MAX_FILES = 5;
export const MAX_BYTES = 20 * 1024 * 1024;
/** Partes de ~512 KB en base64 (múltiplo de 4 caracteres: cada parte se decodifica sola). */
const PART_B64 = 4 * 174_762;

export type Adjunto = { id: string; nombre: string; tipo: string; bytes: number };
export type Picked = { uri: string; name: string; mime: string; size: number | null; image: boolean };
type Pending = Picked & { key: string; progress: number; done: Adjunto | null; error: string | null };
type Api = <T>(metodo: 'GET' | 'POST' | 'DELETE', ruta: string, cuerpo?: unknown) => Promise<T>;

export const formatBytes = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);

const stamp = () => new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');

/** Fotos y capturas: se achican y se pasan a JPEG (los GIF quedan como están). */
async function shrink(p: Picked): Promise<Picked> {
  if (!p.image || /gif/i.test(p.mime) || Platform.OS === 'web') return p;
  try {
    const ctx = ImageManipulator.manipulate(p.uri);
    ctx.resize({ width: 2048 });
    const img = await ctx.renderAsync();
    const out = await img.saveAsync({ compress: 0.8, format: SaveFormat.JPEG });
    // Solo si achicó (una imagen chica ya estaba bien)
    const width = (img as unknown as { width?: number }).width ?? 0;
    const size = new File(out.uri).size ?? null;
    if (size && p.size && size >= p.size && width <= 2048) return p;
    return { ...p, uri: out.uri, mime: 'image/jpeg', name: p.name.replace(/\.[^.]+$/, '') + '.jpg', size };
  } catch {
    return p;
  }
}

async function readBase64(uri: string): Promise<string> {
  if (Platform.OS === 'web') {
    const blob = await (await fetch(uri)).blob();
    return await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''));
      r.onerror = () => reject(new Error('No se pudo leer el archivo'));
      r.readAsDataURL(blob);
    });
  }
  return new File(uri).base64();
}

async function upload(api: Api, p: Picked, onProgress: (n: number) => void): Promise<Adjunto> {
  const b64 = await readBase64(p.uri);
  const bytes = Math.floor((b64.length * 3) / 4) - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0);
  if (bytes > MAX_BYTES) throw new Error(`${p.name} pesa más de 20 MB`);
  const partes = Math.max(1, Math.ceil(b64.length / PART_B64));
  let id: string | undefined;
  let last: (Adjunto & { completo: boolean }) | null = null;
  for (let i = 0; i < partes; i++) {
    last = await api<Adjunto & { completo: boolean }>('POST', '/api/attachments', {
      id,
      nombre: p.name,
      tipo: p.mime,
      bytes,
      parte: i,
      partes,
      datos: b64.slice(i * PART_B64, (i + 1) * PART_B64),
    });
    id = last.id;
    onProgress((i + 1) / partes);
  }
  if (!last?.completo) throw new Error('La subida no terminó');
  return { id: last.id, nombre: last.nombre, tipo: last.tipo, bytes: last.bytes };
}

// ─── De dónde salen ──────────────────────────────────────────────────────────

export async function pickFromGallery(): Promise<Picked[]> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) return void Alert.alert('Sin permiso', 'Permití el acceso a las fotos en la configuración del celular.'), [];
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: MAX_FILES, quality: 1 });
  if (r.canceled) return [];
  return r.assets.map((a) => ({ uri: a.uri, name: a.fileName ?? `foto-${stamp()}.jpg`, mime: a.mimeType ?? 'image/jpeg', size: a.fileSize ?? null, image: true }));
}

export async function takePhoto(): Promise<Picked[]> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) return void Alert.alert('Sin permiso', 'Permití el uso de la cámara en la configuración del celular.'), [];
  const r = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 });
  if (r.canceled) return [];
  return r.assets.map((a) => ({ uri: a.uri, name: `foto-${stamp()}.jpg`, mime: a.mimeType ?? 'image/jpeg', size: a.fileSize ?? null, image: true }));
}

export async function pickDocument(): Promise<Picked[]> {
  const r = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true, type: '*/*' });
  if (r.canceled) return [];
  return r.assets.map((a) => ({ uri: a.uri, name: a.name, mime: a.mimeType ?? 'application/octet-stream', size: a.size ?? null, image: /^image\//.test(a.mimeType ?? '') }));
}

/** La imagen copiada en el celular (una captura, por ejemplo), si hay. */
export async function pasteImage(): Promise<Picked[]> {
  if (!(await Clipboard.hasImageAsync())) return void Alert.alert('Nada para pegar', 'No hay una imagen copiada en el celular.'), [];
  const img = await Clipboard.getImageAsync({ format: 'png' });
  if (!img) return [];
  const data = img.data.replace(/^data:[^,]*,/, '');
  if (Platform.OS === 'web') return [{ uri: img.data, name: `captura-${stamp()}.png`, mime: 'image/png', size: null, image: true }];
  const f = new File(Paths.cache, `captura-${stamp()}.png`);
  f.write(data, { encoding: 'base64' });
  return [{ uri: f.uri, name: f.name, mime: 'image/png', size: f.size ?? null, image: true }];
}

// ─── Estado del mensaje que se está escribiendo ──────────────────────────────

export function useAttachments(api: Api) {
  const [items, setItems] = useState<Pending[]>([]);
  const ref = useRef(items);
  ref.current = items;

  const add = useCallback(
    async (picked: Picked[]) => {
      const room = MAX_FILES - ref.current.length;
      if (!picked.length) return;
      if (room <= 0) return void Alert.alert('Límite', `Hasta ${MAX_FILES} archivos por mensaje.`);
      if (picked.length > room) Alert.alert('Límite', `Hasta ${MAX_FILES} archivos por mensaje: se agregan los primeros ${room}.`);
      for (const raw of picked.slice(0, room)) {
        const key = `${Date.now()}-${Math.random()}`;
        setItems((s) => [...s, { ...raw, key, progress: 0, done: null, error: null }]);
        (async () => {
          try {
            const p = await shrink(raw);
            if (p.size && p.size > MAX_BYTES) throw new Error(`${p.name} pesa más de 20 MB`);
            setItems((s) => s.map((x) => (x.key === key ? { ...x, uri: p.uri, name: p.name, mime: p.mime, size: p.size } : x)));
            const done = await upload(api, p, (progress) => setItems((s) => s.map((x) => (x.key === key ? { ...x, progress } : x))));
            setItems((s) => s.map((x) => (x.key === key ? { ...x, done, progress: 1 } : x)));
          } catch (err) {
            setItems((s) => s.map((x) => (x.key === key ? { ...x, error: err instanceof Error ? err.message : String(err) } : x)));
          }
        })();
      }
    },
    [api],
  );

  const remove = useCallback((key: string) => setItems((s) => s.filter((x) => x.key !== key)), []);
  const clear = useCallback(() => setItems([]), []);
  const uploading = items.some((x) => !x.done && !x.error);
  const failed = items.some((x) => x.error);
  return { items, add, remove, clear, uploading, failed, ids: items.filter((x) => x.done).map((x) => x.done!.id), count: items.length };
}

export type AttachmentsState = ReturnType<typeof useAttachments>;
