import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

/**
 * Vínculo del celular con una PC (opensoma) a través del puente. El token se guarda cifrado en el celular
 * (SecureStore); el puente solo guarda su hash.
 */
export type Link = {
  puente: string;
  pc: string;
  token: string;
  /** Nombre de la PC y proyecto abierto en opensoma, para mostrarlos. */
  pcNombre: string | null;
  proyecto: string | null;
  celular: string;
};

/** Varias PCs vinculadas a la vez (cada una con su token) y cuál se está mirando. */
const KEY = 'opensoma.vinculos';
/** Versión vieja: un solo vínculo. Se pasa a la lista nueva la primera vez. */
const OLD_KEY = 'opensoma.vinculo';

// En la versión web (pruebas en el navegador) no hay almacenamiento cifrado: queda en el navegador
export const secure =
  Platform.OS === 'web'
    ? {
        get: async (key: string) => globalThis.localStorage?.getItem(key) ?? null,
        set: async (key: string, v: string) => globalThis.localStorage?.setItem(key, v),
        del: async (key: string) => globalThis.localStorage?.removeItem(key),
      }
    : {
        get: (key: string) => SecureStore.getItemAsync(key),
        set: (key: string, v: string) => SecureStore.setItemAsync(key, v),
        del: (key: string) => SecureStore.deleteItemAsync(key),
      };

export type Links = { items: Link[]; activa: string | null };

export async function loadLinks(): Promise<Links> {
  try {
    const raw = await secure.get(KEY);
    if (raw) {
      const d = JSON.parse(raw) as Links;
      return { items: Array.isArray(d.items) ? d.items : [], activa: d.activa ?? null };
    }
    const old = await secure.get(OLD_KEY);
    if (old) {
      const l = JSON.parse(old) as Link;
      const links = { items: [l], activa: l.pc };
      await saveLinks(links);
      await secure.del(OLD_KEY).catch(() => {});
      return links;
    }
  } catch {
    /* sin vínculos guardados */
  }
  return { items: [], activa: null };
}

export async function saveLinks(links: Links) {
  if (links.items.length) await secure.set(KEY, JSON.stringify(links));
  else await secure.del(KEY).catch(() => {});
}

/** Lo que trae el código QR de opensoma: { v: 1, u: puente, p: pc, c: código }. */
export type Pairing = { puente: string; pc: string; codigo: string };

export function parsePairing(text: string): Pairing | null {
  try {
    const d = JSON.parse(text.trim());
    if (d?.v !== 1 || typeof d.u !== 'string' || typeof d.p !== 'string' || typeof d.c !== 'string') return null;
    if (!/^https?:\/\/[^\s]+$/.test(d.u) || !/^[a-z0-9]{16,64}$/.test(d.p)) return null;
    return { puente: d.u.replace(/\/+$/, ''), pc: d.p, codigo: d.c.trim().toUpperCase() };
  } catch {
    return null;
  }
}

/** Se vincula con el código de un solo uso y devuelve el vínculo listo para guardar. */
export async function pair(p: Pairing, nombre: string): Promise<Link> {
  const res = await fetch(`${p.puente}/celular/vincular?pc=${encodeURIComponent(p.pc)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ codigo: p.codigo, nombre }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.token) throw new Error(data.error ?? `No se pudo vincular (${res.status})`);
  return { puente: p.puente, pc: p.pc, token: data.token, pcNombre: data.pc ?? null, proyecto: data.proyecto ?? null, celular: data.celular };
}
