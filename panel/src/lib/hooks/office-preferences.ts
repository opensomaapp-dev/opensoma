"use client";

import { useSyncExternalStore } from "react";

/**
 * «Abrir la oficina sola al iniciar una sesión»: preferencia de este navegador (localStorage). Si el navegador no
 * deja guardar (modo privado), vale lo de siempre: abrirla.
 */
const KEY = "opensoma.oficina.abrirSola";
const EVENT = "opensoma-oficina-pref";

function read(): boolean {
  try {
    return window.localStorage.getItem(KEY) !== "0";
  } catch {
    return true;
  }
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

export function useAutoOpen(): [boolean, (on: boolean) => void] {
  // En el servidor no hay preferencia: no se abre nada hasta estar en el navegador
  const on = useSyncExternalStore(subscribe, read, () => false);
  const set = (value: boolean) => {
    try {
      window.localStorage.setItem(KEY, value ? "1" : "0");
    } catch {
      // Sin almacenamiento: queda solo para esta vista
    }
    window.dispatchEvent(new Event(EVENT));
  };
  return [on, set];
}
