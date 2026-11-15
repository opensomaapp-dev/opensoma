"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2, UsersRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Pager, usePaged } from "@/components/ui/pager";
import { studioOrganizacion, type Organizacion, type Permiso } from "@/lib/studio";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n/text";

/**
 * **La organización**: varias personas trabajando el mismo proyecto, cada una con su cuenta de opensoma y sus PCs.
 * Quien la crea suma a las demás por su email y les da un **permiso** sobre las PCs de los otros:
 * mirar · lanzar (retomar, detener, destrabar y lanzar sesiones) · aprobar (además aprobar, pedir cambios y responder
 * consultas) · administrar (además sumar y quitar gente). Las PCs de los miembros aparecen como pisos.
 *
 * La lista vive en el puente; qué se le deja a cada uno lo controla la PC que recibe el pedido
 * (`desktop/lib/mobile.cjs`). Sin opensoma (el panel abierto con `next dev`) esta sección no aparece.
 *
 * Etapa 6 de «un proyecto, varias oficinas» (docs/es/arquitectura/18-propuesta-varias-oficinas.md).
 */
const card = "rounded-container border border-line bg-panel";
const select = "h-control rounded border border-line-strong bg-surface px-2 text-ui text-ink";
const PERMISOS: Permiso[] = ["mirar", "lanzar", "aprobar", "administrar"];

const permisoLabel = (p: Permiso) => (p === "mirar" ? tr("Mirar") : p === "lanzar" ? tr("Lanzar y detener") : p === "aprobar" ? tr("Aprobar") : tr("Administrar"));
const permisoHelp = (p: Permiso) =>
  p === "mirar"
    ? tr("Ve las sesiones de las otras PCs.")
    : p === "lanzar"
      ? tr("Además retoma, detiene y destraba sesiones de otras PCs, y les lanza órdenes.")
      : p === "aprobar"
        ? tr("Además aprueba, pide cambios y responde consultas del equipo en otras PCs.")
        : tr("Además suma y quita personas, y cambia sus permisos.");

export function Organization() {
  const api = studioOrganizacion();
  const queryClient = useQueryClient();
  const view = useQuery({ queryKey: ["pisos", "organizacion"], queryFn: () => api!.ver(), enabled: Boolean(api), staleTime: 60_000 });
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [draft, setDraft] = useState<{ email: string; permiso: Permiso; oficina: string }>({ email: "", permiso: "mirar", oficina: "" });
  const org: Organizacion | null = view.data?.organizacion ?? null;
  const members = [...(org?.miembros ?? [])].sort((a, b) => Number(b.email === org?.admin) - Number(a.email === org?.admin) || a.email.localeCompare(b.email));
  const paged = usePaged(members, 8);
  if (!api || view.isLoading) return null;
  // Sin cuenta no hay con quién armarla: Pisos ya explica cómo entrar
  if (!view.data?.cuenta) return null;

  const admin = org?.yo.permiso === "administrar";
  async function change(accion: "crear" | "miembro" | "quitar", datos: Record<string, string>, ok: string) {
    setBusy(true);
    try {
      const r = await api!.cambiar(accion, datos);
      queryClient.setQueryData(["pisos", "organizacion"], { cuenta: view.data?.cuenta ?? null, organizacion: r.organizacion });
      void queryClient.invalidateQueries({ queryKey: ["pisos", "otros"] });
      toast.success(ok);
      return true;
    } catch (err) {
      // El proceso principal antepone su propio texto al error: se muestra solo el motivo
      toast.error((err instanceof Error ? err.message : String(err)).replace(/^Error invoking remote method '[^']+': (Error: )?/, ""));
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={cn(card)} aria-label={tr("La organización")}>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <span className="text-ink-muted">
          <UsersRound size={16} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold text-ink">{org ? org.nombre : tr("Trabajar con más personas")}</h2>
          <p className="text-meta text-ink-muted">
            {org
              ? tr("Cada persona entra con su cuenta. Sus PCs aparecen como pisos, y su permiso dice qué puede hacer sobre las sesiones de las otras. Tu permiso: {permiso}.", { permiso: permisoLabel(org.yo.permiso) })
              : tr("Hoy ves las PCs de tu cuenta. Con una organización sumás a otras personas, cada una con su cuenta y sus PCs, y decidís qué puede hacer cada una.")}
          </p>
        </div>
      </div>

      {!org ? (
        <form
          className="flex flex-wrap items-center gap-2 px-4 py-3"
          onSubmit={(e) => {
            e.preventDefault();
            void change("crear", { nombre: name.trim() }, tr("Organización creada"));
          }}
        >
          <Input className="max-w-xs" value={name} onChange={(e) => setName(e.target.value)} placeholder={tr("Nombre de la organización")} maxLength={80} aria-label={tr("Nombre de la organización")} />
          <Button type="submit" disabled={busy || name.trim().length < 2}>
            {tr("Crear organización")}
          </Button>
        </form>
      ) : (
        <>
          <ul>
            {paged.rows.map((m) => {
              const me = m.email === org.yo.email;
              const owner = m.email === org.admin;
              return (
                <li key={m.email} className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2 text-ui">
                  <span className="min-w-0 flex-1 truncate text-ink">
                    {m.email}
                    {me ? <span className="text-ink-faint"> · {tr("vos")}</span> : null}
                    {owner ? <span className="text-ink-faint"> · {tr("la creó")}</span> : null}
                    {m.oficina ? <span className="text-ink-muted"> · {m.oficina}</span> : null}
                  </span>
                  {admin && !owner ? (
                    <select className={select} value={m.permiso} disabled={busy} aria-label={tr("Permiso de {email}", { email: m.email })} onChange={(e) => void change("miembro", { email: m.email, permiso: e.target.value, oficina: m.oficina ?? "" }, tr("Permiso cambiado"))}>
                      {PERMISOS.map((p) => (
                        <option key={p} value={p}>
                          {permisoLabel(p)}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-meta text-ink-muted" title={permisoHelp(m.permiso)}>
                      {permisoLabel(m.permiso)}
                    </span>
                  )}
                  {(admin && !owner) || (me && !owner) ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={busy}
                      title={me ? tr("Salir de la organización") : tr("Quitar de la organización")}
                      aria-label={me ? tr("Salir de la organización") : tr("Quitar de la organización")}
                      onClick={() => {
                        if (window.confirm(me ? tr("¿Salir de {org}? Dejás de ver las PCs de los demás.", { org: org.nombre }) : tr("¿Quitar a {email}? Deja de ver y de dirigir las PCs de los demás.", { email: m.email }))) void change("quitar", { email: m.email }, me ? tr("Saliste de la organización") : tr("Persona quitada"));
                      }}
                    >
                      <Trash2 size={14} aria-hidden />
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
          <Pager {...paged.pager} label={tr("Páginas de personas de la organización")} className="px-4 py-2" />

          {admin ? (
            <form
              className="flex flex-col gap-2 px-4 py-3"
              onSubmit={async (e) => {
                e.preventDefault();
                if (await change("miembro", { email: draft.email.trim(), permiso: draft.permiso, oficina: draft.oficina.trim() }, tr("Persona sumada: cuando entre con ese email va a ver las PCs de la organización"))) setDraft({ email: "", permiso: "mirar", oficina: "" });
              }}
            >
              <div className="flex flex-wrap items-center gap-2">
                <Input className="max-w-xs" type="email" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} placeholder={tr("Email de la persona")} maxLength={254} aria-label={tr("Email de la persona")} />
                <Input className="max-w-40" value={draft.oficina} onChange={(e) => setDraft({ ...draft, oficina: e.target.value })} placeholder={tr("Oficina (opcional)")} maxLength={80} aria-label={tr("Oficina (opcional)")} />
                <select className={select} value={draft.permiso} onChange={(e) => setDraft({ ...draft, permiso: e.target.value as Permiso })} aria-label={tr("Permiso")}>
                  {PERMISOS.map((p) => (
                    <option key={p} value={p}>
                      {permisoLabel(p)}
                    </option>
                  ))}
                </select>
                <Button type="submit" variant="secondary" disabled={busy || !/^\S+@\S+\.\S+$/.test(draft.email.trim())}>
                  {tr("Sumar persona")}
                </Button>
              </div>
              <p className="text-meta text-ink-faint">{permisoHelp(draft.permiso)}</p>
            </form>
          ) : null}
          {org.yo.email === org.admin ? (
            <p className="border-t border-line px-4 py-2 text-meta text-ink-faint">
              {tr("Creaste esta organización.")}{" "}
              <button
                type="button"
                className="text-danger hover:underline"
                disabled={busy}
                onClick={() => {
                  if (window.confirm(tr("¿Disolver {org}? Todas las personas dejan de ver las PCs de las demás. Los proyectos y las sesiones no se tocan.", { org: org.nombre }))) void change("quitar", { email: org.admin }, tr("Organización disuelta"));
                }}
              >
                {tr("Disolverla")}
              </button>
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
