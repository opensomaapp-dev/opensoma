import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSession } from './session';

/**
 * Pide datos cada `everyMs` mientras la pantalla está a la vista y la app en primer plano (no gasta batería ni datos
 * cuando no se mira). `reload()` fuerza una lectura (ej. al tirar para refrescar o después de una acción).
 */
export function usePoll<T>(load: () => Promise<T>, everyMs: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });

  const reload = useCallback(async () => {
    try {
      const d = await loadRef.current();
      setData(d);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      let timer: ReturnType<typeof setInterval> | null = null;
      const start = () => {
        if (timer) return;
        reload();
        timer = setInterval(reload, everyMs);
      };
      const stop = () => {
        if (timer) clearInterval(timer);
        timer = null;
      };
      start();
      const sub = AppState.addEventListener('change', (s) => (s === 'active' ? start() : stop()));
      return () => {
        stop();
        sub.remove();
      };
    }, [reload, everyMs]),
  );

  // Otra PC u otro proyecto: lo que se mostraba era de los anteriores, se vuelve a leer ya
  const { link, project } = useSession();
  const scope = `${link?.pc ?? ''}|${project?.id ?? ''}`;
  const lastScope = useRef(scope);
  useEffect(() => {
    if (lastScope.current === scope) return;
    lastScope.current = scope;
    setData(null);
    setError(null);
    setLoading(true);
    reload();
  }, [scope, reload]);

  return { data, setData, error, loading, reload };
}
