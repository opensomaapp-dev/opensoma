import { open, seal } from './e2e';
import type { Link } from './link';

/**
 * Pedidos al panel de opensoma a través del puente: el celular nunca habla directo con la PC. opensoma decide qué se
 * permite (lista cerrada) y contesta con lo mismo que contestaría el panel.
 *
 * Si el vínculo tiene claves (`link.claves` y `link.clavePc`), el pedido y la respuesta van **cifrados de punta a
 * punta**: el puente los pasa sin leerlos. Cada pedido lleva su hora (la PC no acepta uno viejo ni repetido) y la
 * respuesta nombra el pedido que contesta.
 */
/**
 * Cómo ponerle claves a un vínculo que la PC ya quiere cifrado (lo da `SessionProvider`, que es quien lo guarda).
 * Pasa cuando la PC se actualizó después que el celular: contesta 426 hasta que el celular trae su clave.
 */
let upgrader: ((link: Link) => Promise<Link | null>) | null = null;
export function setLinkUpgrader(fn: typeof upgrader) {
  upgrader = fn;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export async function request<T>(link: Link, metodo: 'GET' | 'POST' | 'DELETE', ruta: string, cuerpo?: unknown, retry = metodo === 'GET'): Promise<T> {
  let res: Response;
  const sealed = link.claves && link.clavePc ? seal({ t: Date.now(), metodo, ruta, cuerpo: cuerpo ?? null }, link.clavePc, link.claves.sec) : null;
  try {
    res = await fetch(`${link.puente}/celular/pedido?pc=${encodeURIComponent(link.pc)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${link.token}` },
      body: JSON.stringify(sealed ? { cifrado: sealed } : { metodo, ruta, cuerpo: cuerpo ?? null }),
    });
  } catch {
    throw new ApiError('Sin conexión a internet', 0);
  }
  let data = await res.json().catch(() => null);
  let status = res.status;
  // La respuesta cifrada trae adentro el estado y el cuerpo de verdad (lo que viene sin cifrar es del puente: la PC
  // desconectada, el vínculo vencido)
  if (sealed && res.ok && data?.cifrado && link.claves && link.clavePc) {
    const plain = open<{ status: number; cuerpo: unknown; re: string }>(data.cifrado, link.clavePc, link.claves.sec);
    if (!plain || plain.re !== sealed.n) throw new ApiError('No se pudo abrir la respuesta de la PC. Desvinculá esta PC y vinculala de nuevo.', 0);
    status = Number(plain.status) || 200;
    data = plain.cuerpo as typeof data;
  }
  const ok = status >= 200 && status < 300;
  // Una consulta que falló por un corte momentáneo del puente se reintenta una vez (las acciones no: podrían repetirse)
  if (status === 500 && retry) {
    await new Promise((r) => setTimeout(r, 600));
    return request<T>(link, metodo, ruta, cuerpo, false);
  }
  if (status === 426 && !sealed && upgrader) {
    // La PC ya cifra y este vínculo todavía no tenía su clave: se la trae y se repite el pedido, una vez
    const better = await upgrader(link).catch(() => null);
    if (better?.claves && better.clavePc) return request<T>(better, metodo, ruta, cuerpo, false);
  }
  if (!ok) {
    if (status === 401) throw new ApiError('Este celular ya no está vinculado. Vinculalo de nuevo desde opensoma.', 401);
    throw new ApiError(data?.message ?? data?.error ?? `Error ${status}`, status);
  }
  return data as T;
}

/** Cómo se nombra una PC: por su equipo por defecto («Equipo backend · DESKTOP-…») si lo informa; si no, por su nombre. */
export const pcLabel = (name: string, team?: string | null) => (team ? `Equipo ${teamTitle(team)} · ${name}` : name);

/** El nombre de un equipo, para leer: `backend-java` → «Backend Java». */
export const teamTitle = (team: string) =>
  team
    .split(/[-_]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');

/** ¿La PC está conectada al puente? (opensoma abierto). `equipo`: el equipo por defecto de su proyecto abierto. */
export async function pcStatus(link: Link): Promise<{ enLinea: boolean; pc: string | null; proyecto: string | null; equipo?: string | null }> {
  const res = await fetch(`${link.puente}/celular/estado?pc=${encodeURIComponent(link.pc)}`, {
    headers: { Authorization: `Bearer ${link.token}` },
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) throw new ApiError('Este celular ya no está vinculado. Vinculalo de nuevo desde opensoma.', 401);
  if (!res.ok) throw new ApiError(data.error ?? `Error ${res.status}`, res.status);
  return data;
}

/** A dónde mandar los avisos (token de Expo Push de este celular). */
export async function sendPushToken(link: Link, push: string) {
  await fetch(`${link.puente}/celular/push?pc=${encodeURIComponent(link.pc)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${link.token}` },
    body: JSON.stringify({ push }),
  });
}

/** El celular se desvincula solo (el puente borra su token). */
export async function unpair(link: Link) {
  await fetch(`${link.puente}/celular/desvincular?pc=${encodeURIComponent(link.pc)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${link.token}` },
  }).catch(() => {});
}
