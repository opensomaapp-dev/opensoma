import { useEffect, useState } from 'react';
import * as SecureStore from 'expo-secure-store';

/**
 * El **estilo de la Oficina** en el celular: la **clara** (una oficina de día, con personas que se visten: la del
 * juego, la que se ve si nadie eligió otra cosa) o la futurista de antes, con robots. Es una preferencia de este teléfono; cómo está vestido cada agente se lee de la PC
 * (`/api/office/looks`). Es la versión del celular de `panel/src/lib/hooks/office-style.ts`.
 */
const KEY = 'opensoma.oficina.estilo';
let light: boolean | null = null;
const listeners = new Set<(on: boolean) => void>();

async function read(): Promise<boolean> {
  if (light !== null) return light;
  try {
    light = (await SecureStore.getItemAsync(KEY)) !== 'clasica';
  } catch {
    light = true;
  }
  return light;
}

/** ¿La Oficina se ve en el estilo claro? Y cómo cambiarlo (queda guardado en el teléfono). */
export function useOfficeLight(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(light ?? true);
  useEffect(() => {
    let alive = true;
    void read().then((v) => alive && setOn(v));
    listeners.add(setOn);
    return () => {
      alive = false;
      listeners.delete(setOn);
    };
  }, []);
  const set = (value: boolean) => {
    light = value;
    for (const l of listeners) l(value);
    void SecureStore.setItemAsync(KEY, value ? 'clara' : 'clasica').catch(() => undefined);
  };
  return [on, set];
}
