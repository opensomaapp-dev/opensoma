"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { tr } from "@/i18n/text";
import type { RepoStatus } from "@/lib/fs/opensoma-repo-fs";

/**
 * **El backlog está en el repositorio del código, y esta PC tiene un repositorio de opensoma conectado.**
 *
 * Lo de opensoma (backlog, sprints, decisiones, memoria) va en el repositorio privado de la organización, no junto al
 * trabajo. Pero conectar ese repositorio en el inicio no alcanza: cada proyecto tiene que usarlo, y hasta que lo hace
 * sigue compartiendo por el remoto del trabajo, callado. Acá se dice, con un botón que lo pasa (lleva el backlog y la
 * memoria con su historia, y deja el aviso para las otras PCs).
 *
 * No se muestra si el proyecto ya lo usa, si la PC no conectó ninguno (una sola PC, o un equipo que comparte por el
 * remoto del trabajo) ni desde el celular u otra PC, que no pueden pedir esto.
 */
export function RepoHint() {
  const queryClient = useQueryClient();
  const status = useQuery({
    queryKey: ["proyecto", "repositorio"],
    queryFn: async () => {
      const r = await fetch("/api/project/repo", { cache: "no-store" });
      return r.ok ? ((await r.json()) as RepoStatus) : null;
    },
  });
  const [busy, setBusy] = useState(false);
  const data = status.data;
  if (!data || data.link || !data.repos.length) return null;
  const only = data.repos.length === 1 ? data.repos[0] : null;

  async function move(repo: string) {
    setBusy(true);
    try {
      const r = await fetch("/api/project/repo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "link", repo }) });
      const body = (await r.json().catch(() => null)) as (RepoStatus & { message?: string }) | null;
      if (!r.ok || !body) throw new Error(body?.message ?? tr("No se pudo completar la operación. Reintentar"));
      queryClient.setQueryData(["proyecto", "repositorio"], body);
      await queryClient.invalidateQueries({ queryKey: ["pisos"] });
      toast.success(tr("El backlog de este proyecto ya está en el repositorio de opensoma"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-start gap-3 border-b border-line bg-warn-tint px-4 py-3" role="alert">
      <div className="min-w-0 flex-1">
        <p className="text-ui font-medium text-ink">{tr("El backlog de este proyecto está en el repositorio del código, no en el repositorio de opensoma")}</p>
        <p className="text-meta text-ink-muted">
          {tr("Pasalo: se llevan el backlog y la memoria con su historia, y en el repositorio del código no queda nada de opensoma. Las otras PCs ven el aviso y lo pasan igual; lo que hagan mientras tanto no se pierde.")}
        </p>
      </div>
      {only ? (
        <Button type="button" disabled={busy} onClick={() => void move(only.id)}>
          {busy ? tr("Pasando…") : tr("Pasarlo a «{name}»", { name: only.name })}
        </Button>
      ) : (
        <Link href="/settings" className="text-ui font-medium text-accent-text underline">
          {tr("Elegir a cuál, en Configuración")}
        </Link>
      )}
    </div>
  );
}
