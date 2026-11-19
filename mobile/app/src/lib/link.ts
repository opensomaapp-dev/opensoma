import { Platform } from 'react-native';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { isKey, newKeys, setRandomSource, sign, type Keys } from './e2e';

// Los números al azar del cifrado salen del sistema (tweetnacl no los tiene en React Native)
setRandomSource((bytes) => Crypto.getRandomValues(bytes));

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
  /**
   * Cifrado de punta a punta: el par de claves de este celular para esa PC y la clave pública de la PC. Con las dos,
   * lo que se pide y lo que se contesta va cifrado y el puente no lo lee. Un vínculo de antes no las tiene hasta que
   * la app las sube (`upgradeLink`).
   */
  claves?: Keys;
  clavePc?: string | null;
  /** La clave de la PC vino en el código QR (no por el puente): nadie pudo cambiarla en el camino */
  comprobado?: boolean;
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

/** Un vínculo de antes del cifrado, con su par de claves recién creado (todavía sin subir: ver `upgradeLink`). */
export const withKeys = (link: Link): Link => (link.claves ? link : { ...link, claves: newKeys() });

/**
 * Lo que trae el código QR de opensoma: { v: 1, u: puente, p: pc, c: código } y, para el cifrado de punta a punta,
 * { k: la clave pública de la PC, s: un secreto de un solo uso que no pasa por el puente }.
 */
export type Pairing = { puente: string; pc: string; codigo: string; clavePc?: string; secreto?: string };

export function parsePairing(text: string): Pairing | null {
  try {
    const d = JSON.parse(text.trim());
    if (d?.v !== 1 || typeof d.u !== 'string' || typeof d.p !== 'string' || typeof d.c !== 'string') return null;
    if (!/^https?:\/\/[^\s]+$/.test(d.u) || !/^[a-z0-9]{16,64}$/.test(d.p)) return null;
    const e2e = isKey(d.k) && isKey(d.s) ? { clavePc: d.k as string, secreto: d.s as string } : {};
    return { puente: d.u.replace(/\/+$/, ''), pc: d.p, codigo: d.c.trim().toUpperCase(), ...e2e };
  } catch {
    return null;
  }
}

/** Se vincula con el código de un solo uso y devuelve el vínculo listo para guardar. */
export async function pair(p: Pairing, nombre: string): Promise<Link> {
  // Un par de claves de este celular para esa PC. Si el QR trajo el secreto, con él se prueba que la clave es de este
  // celular (la PC lo comprueba: el puente no puede poner otra)
  const claves = newKeys();
  const res = await fetch(`${p.puente}/celular/vincular?pc=${encodeURIComponent(p.pc)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ codigo: p.codigo, nombre, clave: claves.pub, ...(p.secreto ? { firma: sign(p.secreto, claves.pub) } : {}) }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.token) throw new Error(data.error ?? `No se pudo vincular (${res.status})`);
  // La clave de la PC que vale es la del QR; si el puente informa otra, alguien la cambió en el camino
  if (p.clavePc && isKey(data.clavePc) && data.clavePc !== p.clavePc) throw new Error('La clave de la PC no coincide con la del código QR: no se vinculó. Generá un código nuevo en opensoma.');
  // Solo se cifra si el puente también informa la clave de la PC: uno anterior no sabe pasar pedidos cifrados (ahí el
  // vínculo queda sin cifrar, y opensoma lo muestra así)
  const clavePc = isKey(data.clavePc) ? (p.clavePc ?? data.clavePc) : null;
  return { puente: p.puente, pc: p.pc, token: data.token, pcNombre: data.pc ?? null, proyecto: data.proyecto ?? null, celular: data.celular, ...(clavePc ? { claves, clavePc, comprobado: Boolean(p.clavePc) } : {}) };
}

/**
 * Un vínculo de antes del cifrado: el celular crea sus claves, sube la pública y trae la de la PC. Devuelve el vínculo
 * con las claves, o el mismo si no se pudo (la PC todavía no cifra, o no hay conexión): sigue andando como estaba.
 */
export async function upgradeLink(link: Link): Promise<Link> {
  if (link.claves && link.clavePc) return link;
  // Las claves tienen que estar guardadas antes de subir la pública (`withKeys`): si la app se cierra justo después
  // de subirla, la PC ya espera pedidos cifrados y el celular tiene que poder hacerlos
  if (!link.claves) return link;
  try {
    const claves = link.claves;
    const res = await fetch(`${link.puente}/celular/clave?pc=${encodeURIComponent(link.pc)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${link.token}` },
      body: JSON.stringify({ clave: claves.pub }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !isKey(data.clavePc)) return link;
    return { ...link, claves, clavePc: data.clavePc, comprobado: false };
  } catch {
    return link;
  }
}
