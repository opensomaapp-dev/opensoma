"use client";

import { useEffect, useRef } from "react";

/**
 * **Novedades entre las PCs de la cuenta**: cuando una PC cambia algo que las otras muestran (el tablero del
 * proyecto), les avisa por el puente y ellas lo vuelven a leer en el momento, sin esperar a su próxima consulta. El
 * aviso no lleva contenido: solo el tema («tablero») y qué proyecto es. El contenido cada PC lo lee del repositorio.
 *
 * Es de opensoma (`window.studio`): abierto con `next dev` no hay avisos y las pantallas siguen preguntando cada tanto.
 */
export type FloorTopic = "tablero";

type NewsApi = { avisar?: (tema: string) => void; alCambiar?: (cb: (n: { tema: string }) => void) => () => void };
const api = (): NewsApi | undefined => (typeof window === "undefined" ? undefined : (window as unknown as { studio?: { pisos?: NewsApi } }).studio?.pisos);

/** Les avisa a las otras PCs de la cuenta que algo cambió. */
export function announceFloorNews(topic: FloorTopic) {
  try {
    api()?.avisar?.(topic);
  } catch {
    /* informativo: las otras PCs lo ven igual en su próxima consulta */
  }
}

/** Corre `onNews` cuando otra PC de la cuenta avisa que cambió ese tema. */
export function useFloorNews(topic: FloorTopic, onNews: () => void) {
  const ref = useRef(onNews);
  useEffect(() => {
    ref.current = onNews;
  });
  useEffect(() => {
    const off = api()?.alCambiar?.((n) => {
      if (n?.tema === topic) ref.current();
    });
    return () => off?.();
  }, [topic]);
}
