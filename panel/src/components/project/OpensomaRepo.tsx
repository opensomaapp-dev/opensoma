"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { tr } from "@/i18n/text";
import type { RepoProject, RepoStatus } from "@/lib/fs/opensoma-repo-fs";

/**
 * **El repositorio de opensoma de este proyecto** (Configuración): el repositorio de git, aparte del trabajo, donde van
 * el backlog, los sprints, las decisiones y la memoria. Los repositorios se conectan en el inicio de opensoma; acá el
 * proyecto elige cuál usa, y si es un proyecto nuevo ahí o uno que ya anotó otra PC.
 *
 * Esta pantalla no hace falta para empezar: con un repositorio conectado en la PC, cada proyecto lo usa solo (`autoLink`
 * en el motor). Acá se ve a cuál fue, se cambia o se desconecta. Sin ninguno conectado, el proyecto comparte por su
 * remoto de trabajo; y con una sola PC, sin nada conectado, no comparte nada.
 */
const select = "h-control w-full rounded border border-line-strong bg-surface px-2 text-ui text-ink";
const NEW = "";

async function call<T>(init?: RequestInit, query = ""): Promise<T> {
  const res = await fetch(`/api/project/repo${query}`, init);
  const data = (await res.json()) as T & { message?: string };
  if (!res.ok) throw new Error(data.message ?? tr("No se pudo completar la operación. Reintentar"));
  return data;
}
const post = (body: unknown) => call<RepoStatus & { moved?: string[] }>({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export function OpensomaRepo() {
  const queryClient = useQueryClient();
  const status = useQuery({ queryKey: ["proyecto", "repositorio"], queryFn: () => call<RepoStatus>() });
  const [repo, setRepo] = useState("");
  // Sin tocar (`null`), opensoma propone: el proyecto que ya anotó otra PC con ese nombre, o uno nuevo con el nombre
  // del repositorio del trabajo. Así, en el caso común, alcanza con tocar el botón
  const [picked, setPicked] = useState<string | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const chosen = repo || status.data?.repos[0]?.id || "";
  // Lee el repositorio remoto: solo cuando hay uno elegido y el proyecto todavía no está conectado
  const projects = useQuery({
    queryKey: ["proyecto", "repositorio", "proyectos", chosen],
    queryFn: async () => (await call<{ projects: RepoProject[] }>(undefined, `?projects=${chosen}`)).projects,
    enabled: Boolean(chosen) && status.data?.link === null,
  });

  async function run(body: unknown, done: (r: RepoStatus & { moved?: string[] }) => string) {
    setBusy(true);
    try {
      const r = await post(body);
      queryClient.setQueryData(["proyecto", "repositorio"], r);
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["pisos"] }), queryClient.invalidateQueries({ queryKey: ["proyecto", "repositorio", "proyectos"] })]);
      toast.success(done(r));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const data = status.data;
  const suggested = (data?.work ?? "").split("/").filter(Boolean).at(-1) ?? "";
  const listed = projects.data ?? [];
  const project = picked ?? listed.find((p) => p.name.toLowerCase() === suggested.toLowerCase())?.id ?? NEW;
  const name = typed ?? suggested;
  return (
    <section className="space-y-3">
      <h2 className="text-[18px] font-semibold leading-[26px] text-ink">{tr("Repositorio de opensoma")}</h2>
      <div className="h-px bg-line" />
      <p className="text-ui text-ink-muted">{tr("Dónde va lo que opensoma comparte entre las PCs de este proyecto: el backlog, los sprints, las decisiones y la memoria. Es un repositorio de git privado, aparte de donde está el trabajo.")}</p>
      {status.isError ? <p className="text-ui text-danger">{status.error instanceof Error ? status.error.message : String(status.error)}</p> : null}
      {data?.movedTo ? (
        <p role="alert" className="rounded border border-warn bg-warn-tint px-3 py-2 text-ui text-ink">
          <b>{tr("Otra PC ya llevó el backlog de este proyecto a un repositorio de opensoma.")}</b>{" "}
          {data.movedTo.where ? tr("Está en «{where}».", { where: data.movedTo.where }) : null} {tr("Conectá ese repositorio en esta PC desde el inicio de opensoma y elegí acá el mismo proyecto. Hasta entonces esta PC no ve lo nuevo del backlog, y lo que hagas queda guardado acá y se sube cuando lo conectes.")}
        </p>
      ) : null}
      {!data ? null : data.link ? (
        <div className="space-y-2">
          <p className="text-ui text-ink">
            {tr("Conectado a «{repo}» como el proyecto «{project}».", { repo: data.repos.find((r) => r.id === data.link?.repo)?.name ?? data.link.where ?? data.link.repo, project: data.link.name ?? data.link.project })}
          </p>
          {data.connected ? null : <p className="text-ui text-danger">{tr("Ese repositorio ya no está conectado en esta PC: conectalo de nuevo desde el inicio de opensoma. Mientras tanto este proyecto no comparte.")}</p>}
          {data.repos.find((r) => r.id === data.link?.repo)?.visibility === "public" ? <p className="text-ui text-danger">{tr("Ese repositorio quedó público: opensoma no sube nada ahí hasta que vuelva a ser privado. Lo que hagas queda guardado en esta PC y se sube solo después.")}</p> : null}
          <Button type="button" variant="ghost" disabled={busy} onClick={() => void run({ op: "unlink" }, () => tr("Proyecto desconectado del repositorio de opensoma"))}>
            {tr("Desconectar este proyecto")}
          </Button>
          <p className="text-meta text-ink-faint">{tr("Desconectarlo no borra nada del repositorio: las otras PCs siguen viendo el backlog.")}</p>
        </div>
      ) : data.repos.length === 0 ? (
        <p className="text-ui text-ink-muted">{tr("Esta PC todavía no tiene ningún repositorio de opensoma. Se conecta desde el inicio de opensoma, con el botón «Repositorio de opensoma…». Con una sola PC no hace falta.")}</p>
      ) : (
        <div className="space-y-3">
          {data.work ? <p className="text-meta text-ink-faint">{tr("El trabajo de este proyecto está en {work}. Si ya compartía su backlog por ahí, al conectarlo se lleva al repositorio de opensoma.", { work: data.work })}</p> : null}
          {/* Lo que no hay que elegir no se pregunta: con un solo repositorio no hay lista, y si ninguna PC anotó
              todavía un proyecto ahí, es uno nuevo */}
          {data.repos.length > 1 ? (
            <label className="block space-y-1">
              <span className="text-ui text-ink-muted">{tr("Repositorio")}</span>
              <select className={select} value={chosen} disabled={busy} onChange={(e) => (setRepo(e.target.value), setPicked(null))}>
                {data.repos.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} — {r.where}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p className="text-ui text-ink">{tr("Se va a guardar en «{repo}».", { repo: data.repos[0].name })}</p>
          )}
          {listed.length > 0 ? (
            <label className="block space-y-1">
              <span className="text-ui text-ink-muted">{tr("Qué proyecto es")}</span>
              <select className={select} value={project} disabled={busy || projects.isLoading} onChange={(e) => setPicked(e.target.value)}>
                <option value={NEW}>{tr("Uno nuevo (esta es la primera PC que lo conecta)")}</option>
                {listed.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {projects.isError ? <p className="text-ui text-danger">{projects.error instanceof Error ? projects.error.message : String(projects.error)}</p> : null}
          {project === NEW ? (
            <label className="block space-y-1">
              <span className="text-ui text-ink-muted">{tr("Nombre del proyecto")}</span>
              <Input value={name} maxLength={120} disabled={busy} onChange={(e) => setTyped(e.target.value)} placeholder={tr("Como lo van a ver las otras PCs")} />
            </label>
          ) : (
            <p className="text-meta text-ink-faint">{tr("Elegí el mismo proyecto que conectó la otra PC: así las dos ven el mismo backlog.")}</p>
          )}
          <Button
            type="button"
            disabled={busy || !chosen || projects.isLoading}
            onClick={() =>
              void run({ op: "link", repo: chosen, project: project || null, name: name.trim() || null }, (r) =>
                r.moved?.length ? tr("Proyecto conectado. El backlog que ya compartía se llevó al repositorio de opensoma.") : tr("Proyecto conectado al repositorio de opensoma"),
              )
            }
          >
            {busy ? tr("Conectando…") : tr("Conectar este proyecto")}
          </Button>
        </div>
      )}
    </section>
  );
}
