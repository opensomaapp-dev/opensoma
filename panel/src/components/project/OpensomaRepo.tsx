"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { tr } from "@/i18n/text";
import type { RepoStatus } from "@/lib/fs/opensoma-repo-fs";

/**
 * **El repositorio de opensoma de este proyecto** (Configuración → Repositorio): el repositorio de git, aparte del
 * trabajo, donde van el backlog, los sprints, las decisiones y la memoria.
 *
 * Acá **no se configura nada**: el repositorio se conecta una vez en el inicio de opensoma y cada proyecto lo usa solo
 * (`autoLink` en el motor; abrir esta pantalla también lo conecta). Sin ninguno conectado, el proyecto comparte por su
 * repositorio de trabajo; y con una sola PC, sin nada conectado, no comparte nada. Lo único que se puede hacer es
 * desconectar este proyecto a mano, y volver a conectarlo.
 */
async function call(init?: RequestInit): Promise<RepoStatus> {
  const res = await fetch("/api/project/repo", init);
  const data = (await res.json()) as RepoStatus & { message?: string };
  if (!res.ok) throw new Error(data.message ?? tr("No se pudo completar la operación. Reintentar"));
  return data;
}

export function OpensomaRepo() {
  const queryClient = useQueryClient();
  const status = useQuery({ queryKey: ["proyecto", "repositorio"], queryFn: () => call() });
  const [busy, setBusy] = useState(false);

  async function run(op: "unlink" | "again", done: string) {
    setBusy(true);
    try {
      const r = await call({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op }) });
      queryClient.setQueryData(["proyecto", "repositorio"], r);
      await queryClient.invalidateQueries({ queryKey: ["pisos"] });
      if (r.pending) toast.error(r.pending);
      else toast.success(done);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const data = status.data;
  const repo = data?.repos.find((r) => r.id === data.link?.repo);
  return (
    <section className="space-y-3">
      <h2 className="text-[18px] font-semibold leading-[26px] text-ink">{tr("Repositorio de opensoma")}</h2>
      <div className="h-px bg-line" />
      <p className="text-ui text-ink-muted">{tr("Dónde va lo que opensoma comparte entre las PCs de este proyecto: el backlog, los sprints, las decisiones y la memoria. No hay nada que configurar acá: se conecta solo.")}</p>
      {status.isLoading ? <p className="text-ui text-ink-muted">{tr("Mirando dónde se guarda…")}</p> : null}
      {status.isError ? <p className="text-ui text-danger">{status.error instanceof Error ? status.error.message : String(status.error)}</p> : null}
      {!data ? null : data.link ? (
        <div className="space-y-2">
          <p className="text-ui text-ink">{tr("Conectado a «{repo}» como el proyecto «{project}».", { repo: repo?.name ?? data.link.where ?? data.link.repo, project: data.link.name ?? data.link.project })}</p>
          {data.connected ? null : <p className="text-ui text-danger">{tr("Ese repositorio ya no está conectado en esta PC: conectalo de nuevo desde el inicio de opensoma. Mientras tanto este proyecto no comparte.")}</p>}
          {repo?.visibility === "public" ? <p className="text-ui text-danger">{tr("Ese repositorio quedó público: opensoma no sube nada ahí hasta que vuelva a ser privado. Lo que hagas queda guardado en esta PC y se sube solo después.")}</p> : null}
          <Button type="button" variant="ghost" disabled={busy} onClick={() => void run("unlink", tr("Proyecto desconectado del repositorio de opensoma"))}>
            {tr("Desconectar este proyecto")}
          </Button>
          <p className="text-meta text-ink-faint">{tr("Desconectarlo no borra nada del repositorio: las otras PCs siguen viendo el backlog.")}</p>
        </div>
      ) : data.repos.length === 0 ? (
        <div className="space-y-2">
          <p className="text-ui text-ink">{data.work ? tr("Esta PC no tiene un repositorio de opensoma: este proyecto comparte por su repositorio de trabajo ({work}).", { work: data.work }) : tr("Esta PC no tiene un repositorio de opensoma y este proyecto no tiene un repositorio en un servidor: no comparte nada. Con una sola PC no hace falta.")}</p>
          <p className="text-meta text-ink-faint">{tr("Para que lo de opensoma vaya aparte del trabajo, conectá un repositorio desde el inicio de opensoma, con el botón «Repositorio de opensoma…». Los proyectos lo usan solos.")}</p>
          {data.movedTo ? (
            <p role="alert" className="rounded border border-warn bg-warn-tint px-3 py-2 text-ui text-ink">
              <b>{tr("Otra PC ya llevó el backlog de este proyecto a un repositorio de opensoma.")}</b> {data.movedTo.where ? tr("Está en «{where}».", { where: data.movedTo.where }) : null} {tr("Conectá ese repositorio en esta PC desde el inicio de opensoma: este proyecto lo usa solo. Hasta entonces esta PC no ve lo nuevo del backlog, y lo que hagas queda guardado acá y se sube después.")}
            </p>
          ) : null}
        </div>
      ) : data.off ? (
        <div className="space-y-2">
          <p className="text-ui text-ink">{tr("Desconectaste este proyecto del repositorio de opensoma: no comparte por ahí.")}</p>
          <Button type="button" disabled={busy} onClick={() => void run("again", tr("Proyecto conectado al repositorio de opensoma"))}>
            {busy ? tr("Conectando…") : tr("Volver a conectarlo")}
          </Button>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-ui text-ink">{tr("Todavía no se pudo conectar con «{repo}». Se conecta solo cuando se llegue al repositorio; lo que hagas mientras tanto queda guardado en esta PC.", { repo: data.repos[0].name })}</p>
          {data.pending ? <p className="text-meta text-danger">{data.pending}</p> : null}
        </div>
      )}
    </section>
  );
}
