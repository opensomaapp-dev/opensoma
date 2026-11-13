"use client";

import { useEffect, useState } from "react";
import { setGameLang, type OfficeWorld } from "@/lib/office/engine";
import { startOffice, type OfficeSource, type RunRead } from "@/lib/office/source";
import { leerPiso, type PisoElegido } from "@/lib/floors";
import { textLocale, tr } from "@/i18n/text";

export type { OfficeSource } from "@/lib/office/source";

/** El panel lee la sesión directo de su API (el celular la lee por el puente: ver `source.ts`). */
async function readRun(runId: string, since: number, signal: AbortSignal): Promise<RunRead> {
  const res = await fetch(`/api/runs/${encodeURIComponent(runId)}?since=${since}`, { signal, cache: "no-store" });
  if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { message?: string } | null)?.message ?? tr("No se pudo leer la sesión"));
  return (await res.json()) as RunRead;
}

type Loaded = { key: string; world: OfficeWorld | null; version: number; error: string | null; finished: boolean; waiting?: boolean };

/**
 * La oficina de `source` para React: el mundo y un número que cambia en cada novedad (para volver a dibujar). Con
 * `piso`, la sesión es de otra PC de la cuenta y se lee por opensoma (solo mirar).
 */
export function useOffice(source: OfficeSource | null, piso: PisoElegido | null = null) {
  const key = source ? JSON.stringify({ source, piso }) : "";
  const [st, setSt] = useState<Loaded>({ key: "", world: null, version: 0, error: null, finished: false });

  useEffect(() => {
    if (!source) return;
    // El juego habla en el idioma de la app (lo que dice con sus propias palabras: globos, diario, pizarrón)
    setGameLang(textLocale());
    const read = piso ? (runId: string, since: number) => leerPiso<RunRead>(piso, `/api/runs/${encodeURIComponent(runId)}?since=${since}`) : readRun;
    return startOffice(source, read, (u) => setSt((p) => ({ key, ...u, version: (p.key === key ? p.version : 0) + 1 })));
    // `key` resume la fuente (el objeto cambia en cada render)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const mine = st.key === key;
  return { world: mine ? st.world : null, version: mine ? st.version : 0, error: mine ? st.error : null, finished: mine ? st.finished : false, waiting: mine && Boolean(st.waiting) };
}
