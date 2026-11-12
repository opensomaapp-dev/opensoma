import { versionDe, type Tema } from "./watcher";

/**
 * Recuerda un cálculo del servidor junto con la **versión de los temas que lee** (ver `watcher.ts`). Mientras ninguno
 * cambie, lo devuelve al instante; cuando cambia uno, se vuelve a calcular (una sola vez aunque lo pidan varias
 * pantallas a la vez). `maxAgeMs` es el tope por si algo cambia sin dejar rastro en un archivo (una sesión cuyo
 * proceso se cortó, el día que pasa a otro): pasado ese tiempo se recalcula igual. Con una sesión trabajando los
 * temas cambian varias veces por segundo: el freno está en el navegador (`VivoProvider`), que pide de nuevo a lo sumo
 * cada 1,5 s.
 */

type Entrada = { version: string; at: number; value?: unknown; pending?: Promise<unknown> };

const g = globalThis as unknown as { __opensomaMemo?: Map<string, Entrada> };
const memo = (g.__opensomaMemo ??= new Map());

export async function porTemas<T>(
  key: string,
  root: string,
  temas: readonly Tema[],
  calcular: () => Promise<T> | T,
  { maxAgeMs = 60_000 }: { maxAgeMs?: number } = {},
): Promise<T> {
  const version = versionDe(root, temas);
  const e = memo.get(key);
  const age = e ? Date.now() - e.at : Infinity;
  if (e && e.version === version && age < maxAgeMs) {
    if ("value" in e && e.value !== undefined) return e.value as T;
    if (e.pending) return e.pending as Promise<T>;
  }
  // Ya se está calculando para esta misma versión: se comparte
  if (e?.pending && e.version === version) return e.pending as Promise<T>;
  const pending = Promise.resolve()
    .then(calcular)
    .then((value) => {
      // Se guarda con la versión con la que se empezó (si mientras tanto cambió algo, el próximo pedido recalcula); si
      // ya arrancó otro cálculo más nuevo, manda ese
      if (memo.get(key)?.pending === pending) memo.set(key, { version, at: Date.now(), value });
      return value;
    })
    .catch((err) => {
      if (memo.get(key)?.pending === pending) memo.delete(key);
      throw err;
    });
  memo.set(key, { version, at: Date.now(), pending });
  return pending;
}

/** Olvida lo recordado que empieza con `prefix`. */
export function olvidar(prefix: string) {
  for (const k of [...memo.keys()]) if (k.startsWith(prefix)) memo.delete(k);
}
