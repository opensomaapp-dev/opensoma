"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/api/client";
import type { Look } from "@/lib/office/people";
import { tr } from "@/i18n/text";

/**
 * El **aspecto de cada agente** de la Oficina (cómo lo vistió la persona), que se guarda en el proyecto
 * (`/api/office/looks`): lo ven la PC y el celular.
 */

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
