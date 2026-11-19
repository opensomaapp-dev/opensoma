import Constants from 'expo-constants';
import { isKey, newKeys } from './e2e';
import { secure, type Link } from './link';

/**
 * Cuenta de opensoma en el celular: se entra con el email y un código que llega por email (sin contraseñas). Con la
 * cuenta, el celular ve las PCs donde se entró con el mismo email en opensoma y se vincula a una sin escanear nada.
 */

/**
 * El puente de opensoma (lo trae la app en app.json → extra.puente; para probar contra otro: EXPO_PUBLIC_PUENTE).
 * Vacío = solo se puede vincular con código QR.
 */
export const DEFAULT_PUENTE: string = String(process.env.EXPO_PUBLIC_PUENTE || Constants.expoConfig?.extra?.puente || '').replace(/\/+$/, '');

export type Account = { puente: string; email: string; sesion: string };
/** `equipo`: el equipo por defecto del proyecto que tiene abierto (un puente o un opensoma anterior no lo mandan). */
export type AccountPc = { id: string; nombre: string; proyecto: string | null; equipo?: string | null; enLinea: boolean; desde?: string };

const KEY = 'opensoma.cuenta';

export async function loadAccount(): Promise<Account | null> {
  try {
    const raw = await secure.get(KEY);
    return raw ? (JSON.parse(raw) as Account) : null;
  } catch {
    return null;
  }
}

export async function saveAccount(a: Account | null) {
  if (a) await secure.set(KEY, JSON.stringify(a));
  else await secure.del(KEY);
}

async function call<T>(puente: string, path: string, body?: unknown, sesion?: string, method = 'POST'): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${puente}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(sesion ? { Authorization: `Bearer ${sesion}` } : {}) },
      body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
    });
  } catch {
    throw new Error('Sin conexión a internet');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Error ${res.status}`);
  return data as T;
}

export const requestCode = (puente: string, email: string) => call<{ ok: boolean; vence: number }>(puente, '/cuenta/codigo', { email });

export async function signIn(puente: string, email: string, codigo: string, nombre: string) {
  const r = await call<{ sesion: string; email: string; pcs: AccountPc[] }>(puente, '/cuenta/entrar', { email, codigo, tipo: 'celular', nombre });
  return { account: { puente, email: r.email, sesion: r.sesion } as Account, pcs: r.pcs };
}

export const listPcs = (a: Account) => call<{ pcs: AccountPc[] }>(a.puente, '/cuenta/pcs', undefined, a.sesion, 'GET').then((r) => r.pcs);

/** Se vincula a una PC de la cuenta: la PC le da un token propio (como con el código QR). */
export async function linkPc(a: Account, pc: AccountPc): Promise<Link> {
  // Con su par de claves para esa PC (cifrado de punta a punta). Acá la clave de la PC llega por el puente: el código
  // de seguridad del vínculo sirve para comprobar que no la cambiaron
  const claves = newKeys();
  const r = await call<{ token: string; celular: string; pc: string | null; proyecto: string | null; clavePc?: string | null }>(a.puente, '/cuenta/vincular', { pc: pc.id, clave: claves.pub }, a.sesion);
  return { puente: a.puente, pc: pc.id, token: r.token, pcNombre: r.pc ?? pc.nombre, proyecto: r.proyecto ?? pc.proyecto, celular: r.celular, ...(isKey(r.clavePc) ? { claves, clavePc: r.clavePc, comprobado: false } : {}) };
}

export async function signOutAccount(a: Account) {
  await call(a.puente, '/cuenta/salir', {}, a.sesion).catch(() => {});
  await saveAccount(null);
}
