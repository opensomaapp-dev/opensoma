import type { Link } from './link';

/**
 * Pedidos al panel de opensoma a través del puente: el celular nunca habla directo con la PC. opensoma decide qué se
 * permite (lista cerrada) y contesta con lo mismo que contestaría el panel.
 */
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
  try {
    res = await fetch(`${link.puente}/celular/pedido?pc=${encodeURIComponent(link.pc)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${link.token}` },
      body: JSON.stringify({ metodo, ruta, cuerpo: cuerpo ?? null }),
    });
  } catch {
    throw new ApiError('Sin conexión a internet', 0);
  }
  const data = await res.json().catch(() => null);
  // Una consulta que falló por un corte momentáneo del puente se reintenta una vez (las acciones no: podrían repetirse)
  if (res.status === 500 && retry) {
    await new Promise((r) => setTimeout(r, 600));
    return request<T>(link, metodo, ruta, cuerpo, false);
  }
  if (!res.ok) {
    if (res.status === 401) throw new ApiError('Este celular ya no está vinculado. Vinculalo de nuevo desde opensoma.', 401);
    throw new ApiError(data?.message ?? data?.error ?? `Error ${res.status}`, res.status);
  }
  return data as T;
}

/** ¿La PC está conectada al puente? (opensoma abierto). */
export async function pcStatus(link: Link): Promise<{ enLinea: boolean; pc: string | null; proyecto: string | null }> {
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
