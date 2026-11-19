"use client";

import { useSyncExternalStore } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/api/client";
import type { Look } from "@/lib/office/people";
import { tr } from "@/i18n/text";

/**
 * El **estilo de la Oficina**: la **clara** (una oficina de día, con personas que se visten: la del juego, la que se
 * ve si nadie eligió otra cosa) o la futurista de antes, con robots, para quien la elija. Es una preferencia de este
 * navegador (localStorage): cambia cómo se dibuja, no la sesión. Y el
 * **aspecto de cada agente** en la clara, que se guarda en el proyecto (`/api/office/looks`): lo ven la PC y el celular.
 */
const KEY = "opensoma.oficina.estilo";
const EVENT = "opensoma-oficina-estilo";

function read(): boolean {
  try {
    return window.localStorage.getItem(KEY) !== "clasica";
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

/** ¿La Oficina se ve en el estilo claro? Y cómo cambiarlo. */
export function useOfficeLight(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(subscribe, read, () => true);
  const set = (value: boolean) => {
    try {
      window.localStorage.setItem(KEY, value ? "clara" : "clasica");
    } catch {
      // Sin almacenamiento: queda solo para esta vista
    }
    window.dispatchEvent(new Event(EVENT));
  };
  return [on, set];
}

export type OfficeLooks = Record<string, Partial<Look>>;

async function parse(res: Response): Promise<{ roles: OfficeLooks }> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(typeof data?.message === "string" ? data.message : tr("Error {status}", { status: res.status }), res.status);
  return data as { roles: OfficeLooks };
}

const LOOKS_KEY = ["oficina", "aspectos"];

/** Cómo está vestido cada rol (lo que eligió la persona) y cómo guardarlo (con `null`, vuelve al que le toca). */
export function useOfficeLooks(enabled = true): { looks: OfficeLooks; save: (role: string, look: Partial<Look> | null) => Promise<void> } {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: LOOKS_KEY, queryFn: async () => parse(await fetch("/api/office/looks")), enabled, staleTime: 60_000 });
  const save = async (role: string, look: Partial<Look> | null) => {
    const data = await parse(await fetch("/api/office/looks", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role, look }) }));
    qc.setQueryData(LOOKS_KEY, data);
  };
  return { looks: q.data?.roles ?? {}, save };
}
