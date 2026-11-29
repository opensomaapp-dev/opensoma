"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Lo que muestra un editor (Integraciones, Editar equipo) mientras la persona escribe. Antes el editor se volvía a
 * armar con cada relectura de su consulta (`key={dataUpdatedAt}`), y con una sesión trabajando el equipo se relee
 * solo cada pocos segundos (el aviso de cambios: `team.lock.json`, `library/`): lo que la persona estaba escribiendo
 * se borraba y «Guardar» se apagaba.
 *
 * Ahora el editor se vuelve a armar solo si **el contenido** cambió (React Query mantiene la misma referencia si los
 * datos son iguales) y **no hay cambios sin guardar**. Al guardar, `reload` suelta los cambios y relee: el editor
 * arranca de lo guardado.
 */
export function useEditorSnapshot<T>(data: T | undefined, refetch: () => Promise<{ data?: T }>) {
  const dirty = useRef(false);
  const [snap, setSnap] = useState<{ data: T | undefined; version: number }>({ data, version: 0 });

  useEffect(() => {
    if (data === undefined || data === snap.data) return;
    if (dirty.current && snap.data !== undefined) return;
    setSnap((s) => ({ data, version: s.version + 1 }));
  }, [data, snap.data]);

  return {
    data: snap.data,
    key: snap.version,
    /** El editor avisa si tiene cambios sin guardar (mientras tanto no se le cambia nada). */
    dirty,
    /** Después de guardar: relee y vuelve a armar el editor con lo guardado (aunque sea igual a lo de antes). */
    reload: async () => {
      dirty.current = false;
      const r = await refetch();
      setSnap((s) => ({ data: r.data ?? s.data, version: s.version + 1 }));
    },
  };
}
